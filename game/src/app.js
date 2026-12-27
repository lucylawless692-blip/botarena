// BotArena single-page app: Arena, Replay, Leaderboard, Version
// comparison and Developer screens, all driven by the real duel engine.
// Screenshot scenes: ?shot=arena&seed=42, ?shot=replay&seed=42&step=17,
// ?shot=leaderboard, ?shot=compare — final state, no timers.
import { runDuel, explainRecord, ORDERS_PER_DUEL, START_CAPACITY } from './duel-engine.js';
import { BOTS, botById } from './bots.js';
import { runLeague, compareVersions, LEAGUE_SEEDS, COMPARE_SEEDS } from './league-and-compare.js';
import { exportLogJson, importLogJson } from './duel-log-export-import.js';

const screen = document.getElementById('screen');
const params = new URLSearchParams(location.search);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

document.getElementById('rules').innerHTML =
  `<b>Rules:</b> 30 delivery orders from a seed · each bot starts with <b>24 capacity</b> · ` +
  `cost <b>3 points per capacity unit</b> · hidden integer bids · valid only if ` +
  `<b>cost &lt; bid ≤ ceiling</b> and capacity ≥ size · <b>lowest valid bid wins</b> · ` +
  `equal bids: <span class="a">Seat A wins ties</span> (fixed seat priority) · winner spends capacity, ` +
  `earns <b>bid − cost</b> · orders played twice with <b>seats swapped</b> · higher total wins, equal is a draw.`;

function botOptions(selectedId) {
  return BOTS.map((b) =>
    `<option value="${b.id}"${b.id === selectedId ? ' selected' : ''}>${esc(b.name)}</option>`).join('');
}

function seedHashBanner(log) {
  return `<div class="seedhash">
    <div><div class="lab">Seed</div><div class="big">${log.seed}</div></div>
    <div><div class="lab">Log hash (FNV-1a)</div><div class="big hash">${log.hash}</div></div>
    <div><div class="lab">Duel</div><div style="font-size:20px;font-weight:700">
      ${esc(log.bots[0].name)} vs ${esc(log.bots[1].name)}</div>
      <div class="note">Totals ${log.totals[log.bots[0].id]} : ${log.totals[log.bots[1].id]}` +
      `${log.winnerId ? ` — ${esc(log.bots.find((b) => b.id === log.winnerId).name)} wins` : ' — draw'}</div></div>
  </div>`;
}

// Flatten both playings into 60 steps; step k shows state after k orders.
function flatSteps(log) {
  const steps = [];
  for (const playing of log.playings) {
    const seatNames = [playing.seatA, playing.seatB].map(
      (id) => (log.bots.find((b) => b.id === id) || {}).name || id);
    for (const record of playing.records) steps.push({ playing, record, seatNames });
  }
  return steps;
}

function verdictLabel(record, seat) {
  const v = record.verdicts[seat];
  const bid = record.bids[seat];
  switch (v) {
    case 'valid': return [`valid bid`, 'good'];
    case 'pass': return ['passed', ''];
    case 'at-or-below-cost': return [`invalid — at or below cost ${record.cost}`, 'bad'];
    case 'above-ceiling': return [`invalid — above ceiling ${record.ceiling}`, 'bad'];
    case 'no-capacity': return [`invalid — not enough capacity`, 'bad'];
    default: return [v, ''];
  }
}

// The versus board for one step (shared by Arena and Replay).
function versusBoard(log, stepIndex) {
  const steps = flatSteps(log);
  const { playing, record, seatNames } = steps[stepIndex];
  const card = (seat) => {
    const [label, cls] = verdictLabel(record, seat);
    const cap = record.capacityAfter[seat];
    const isWinner = record.winner === seat;
    return `<div class="card seat-${seat === 0 ? 'a' : 'b'}${isWinner ? ' winner' : ''}">
      <div class="seatlab">Seat ${seat === 0 ? 'A — wins ties' : 'B'}</div>
      <div class="botname">${esc(seatNames[seat])}${isWinner ? ' 🏆' : ''}</div>
      <div class="bid">${record.bids[seat] === null ? 'pass' : record.bids[seat]} <small>points bid</small></div>
      <div class="verdict ${cls}">${label}${isWinner ? ` · +${record.points} points` : ''}</div>
      <div class="capbar"><div class="capfill" style="width:${(cap / START_CAPACITY) * 100}%"></div></div>
      <div class="stats"><span>Capacity <b>${cap}</b> / ${START_CAPACITY}</span>
      <span>Score <b>${record.scoreAfter[seat]}</b></span></div>
    </div>`;
  };
  return `
    <div class="progress">Playing ${playing.playing} of 2 (seats ${playing.playing === 1 ? 'as drawn' : 'swapped — tie priority flipped'})
      · order ${record.orderIndex + 1} of ${ORDERS_PER_DUEL} · step ${stepIndex + 1} of ${steps.length}</div>
    <div class="versus" style="margin-top:10px">
      ${card(0)}
      <div class="orderbox">
        <div class="num">Order #${record.orderIndex + 1}</div>
        <div class="size">size ${record.size}</div>
        <div class="ceil">ceiling <b>${record.ceiling}</b> pts<br>cost <b>${record.cost}</b> pts (3 × ${record.size})</div>
      </div>
      ${card(1)}
    </div>
    <div class="explain">${esc(explainRecord(record, seatNames))}</div>`;
}

// Transport controls wired to a step state object {log, step, timer}.
function transportHtml(state) {
  return `<div class="transport">
    <button class="act" data-act="start">⏮ Start</button>
    <button class="act" data-act="back">◀ Step back</button>
    <button class="act primary" data-act="play">${state.timer ? '⏸ Pause' : '▶ Play'}</button>
    <button class="act" data-act="fwd">Step forward ▶</button>
    <button class="act" data-act="end">End ⏭</button>
    <span class="progress">step ${state.step + 1} / ${flatSteps(state.log).length}</span>
  </div>`;
}

function wireTransport(root, state, rerender) {
  const max = flatSteps(state.log).length - 1;
  root.querySelectorAll('[data-act]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const act = btn.dataset.act;
      if (act === 'start') state.step = 0;
      if (act === 'back') state.step = Math.max(0, state.step - 1);
      if (act === 'fwd') state.step = Math.min(max, state.step + 1);
      if (act === 'end') state.step = max;
      if (act === 'play') {
        if (state.timer) { clearInterval(state.timer); state.timer = null; }
        else {
          if (state.step >= max) state.step = 0;
          state.timer = setInterval(() => {
            if (state.step >= max) { clearInterval(state.timer); state.timer = null; }
            else state.step++;
            rerender();
          }, 900);
        }
      }
      rerender();
    });
  });
}

// ---- Screen 1: Arena / live duel -------------------------------------------
const arenaState = { botA: 'taktik-v2', botB: 'sprint', seed: 42, log: null, step: 0, timer: null };
function renderArena() {
  if (!arenaState.log) arenaState.log = runDuel(arenaState.seed, botById(arenaState.botA), botById(arenaState.botB));
  screen.innerHTML = `
    <h2>Arena — live duel</h2>
    <div class="controls">
      <label>Bot A (Seat A first)<select id="arena-a">${botOptions(arenaState.botA)}</select></label>
      <label>Bot B<select id="arena-b">${botOptions(arenaState.botB)}</select></label>
      <label>Seed<input type="number" id="arena-seed" value="${arenaState.seed}"></label>
      <button class="act primary" id="arena-run">Run duel</button>
      <span class="note">${esc(botById(arenaState.botA).blurb)}<br>${esc(botById(arenaState.botB).blurb)}</span>
    </div>
    ${seedHashBanner(arenaState.log)}
    <div id="arena-board">${versusBoard(arenaState.log, arenaState.step)}</div>
    <div id="arena-transport">${transportHtml(arenaState)}</div>`;
  const rerender = () => {
    document.getElementById('arena-board').innerHTML = versusBoard(arenaState.log, arenaState.step);
    document.getElementById('arena-transport').innerHTML = transportHtml(arenaState);
    wireTransport(document.getElementById('arena-transport'), arenaState, rerender);
  };
  wireTransport(document.getElementById('arena-transport'), arenaState, rerender);
  document.getElementById('arena-run').addEventListener('click', () => {
    arenaState.botA = document.getElementById('arena-a').value;
    arenaState.botB = document.getElementById('arena-b').value;
    arenaState.seed = parseInt(document.getElementById('arena-seed').value, 10) || 0;
    if (arenaState.timer) { clearInterval(arenaState.timer); arenaState.timer = null; }
    arenaState.log = runDuel(arenaState.seed, botById(arenaState.botA), botById(arenaState.botB));
    arenaState.step = 0;
    renderArena();
  });
}

// ---- Screen 2: Replay -------------------------------------------------------
const replayState = { botA: 'taktik-v1', botB: 'marge', seed: 42, log: null, step: 0, timer: null, imported: null };
function renderReplay() {
  if (!replayState.log) {
    replayState.log = replayState.imported
      || runDuel(replayState.seed, botById(replayState.botA), botById(replayState.botB));
  }
  screen.innerHTML = `
    <h2>Replay — step through a finished duel</h2>
    <div class="controls">
      <label>Bot A<select id="replay-a">${botOptions(replayState.botA)}</select></label>
      <label>Bot B<select id="replay-b">${botOptions(replayState.botB)}</select></label>
      <label>Seed<input type="number" id="replay-seed" value="${replayState.seed}"></label>
      <button class="act primary" id="replay-open">Open replay</button>
      ${replayState.imported ? '<span class="pill">imported log · hash verified ✓</span>' : ''}
    </div>
    ${seedHashBanner(replayState.log)}
    <div id="replay-board">${versusBoard(replayState.log, replayState.step)}</div>
    <div id="replay-transport">${transportHtml(replayState)}</div>
    <p class="note">Every step explains the outcome: lower bid, tie seat priority, or invalid
    (at-or-below cost, above ceiling, no capacity, both passed). Same seed + same bots always
    reproduces this exact log and hash.</p>`;
  const rerender = () => {
    document.getElementById('replay-board').innerHTML = versusBoard(replayState.log, replayState.step);
    document.getElementById('replay-transport').innerHTML = transportHtml(replayState);
    wireTransport(document.getElementById('replay-transport'), replayState, rerender);
  };
  wireTransport(document.getElementById('replay-transport'), replayState, rerender);
  document.getElementById('replay-open').addEventListener('click', () => {
    replayState.botA = document.getElementById('replay-a').value;
    replayState.botB = document.getElementById('replay-b').value;
    replayState.seed = parseInt(document.getElementById('replay-seed').value, 10) || 0;
    replayState.imported = null;
    if (replayState.timer) { clearInterval(replayState.timer); replayState.timer = null; }
    replayState.log = runDuel(replayState.seed, botById(replayState.botA), botById(replayState.botB));
    replayState.step = 0;
    renderReplay();
  });
}

// ---- Screen 3: Leaderboard --------------------------------------------------
function renderLeaderboard() {
  const rows = runLeague(BOTS, LEAGUE_SEEDS);
  screen.innerHTML = `
    <h2>Leaderboard — round-robin league</h2>
    <div class="controls">
      <span class="pill">seeds: ${LEAGUE_SEEDS.join(', ')}</span>
      <span class="pill">each pair meets on every seed · seats swap inside each duel</span>
      <span class="pill">league points: win 3 · draw 1 · loss 0</span>
      <button class="act" id="league-recompute">Recompute</button>
    </div>
    <table>
      <tr><th>#</th><th>Bot</th><th>Played</th><th>W</th><th>D</th><th>L</th>
          <th>League pts</th><th>Avg score / duel</th><th>Score for</th><th>Against</th></tr>
      ${rows.map((r, i) => `<tr>
        <td>${i + 1}</td><td>${esc(r.name)}</td><td>${r.played}</td><td>${r.won}</td>
        <td>${r.drawn}</td><td>${r.lost}</td><td><b>${r.points}</b></td>
        <td>${r.avgScore.toFixed(1)}</td><td>${r.scoreFor}</td><td>${r.scoreAgainst}</td></tr>`).join('')}
    </table>
    <p class="note">Deterministic: recomputing on the same seeds always yields this table.
    ${BOTS.map((b) => `<b>${esc(b.name)}</b> — ${esc(b.blurb)}`).join(' ')}</p>`;
  document.getElementById('league-recompute').addEventListener('click', renderLeaderboard);
}

// ---- Screen 4: Version comparison -------------------------------------------
const compareState = { x: 'taktik-v1', y: 'taktik-v2' };
function renderCompare() {
  const botX = botById(compareState.x);
  const botY = botById(compareState.y);
  const opponents = BOTS.filter((b) => b.id !== botX.id && b.id !== botY.id).slice(0, 3);
  const { perOpponent, changedOrders } = compareVersions(botX, botY, opponents, COMPARE_SEEDS);
  const totalDiff = perOpponent.reduce((s, r) => s + r.diff, 0);
  const nameOf = (id) => id === null ? 'nobody'
    : esc((BOTS.find((b) => b.id === id) || {}).name || id);
  screen.innerHTML = `
    <h2>Version comparison — did the change help?</h2>
    <div class="controls">
      <label>Version X (before)<select id="cmp-x">${botOptions(compareState.x)}</select></label>
      <label>Version Y (after)<select id="cmp-y">${botOptions(compareState.y)}</select></label>
      <button class="act primary" id="cmp-run">Compare</button>
      <span class="pill">same 3 opponents · same seeds: ${COMPARE_SEEDS.join(', ')}</span>
    </div>
    <table>
      <tr><th>Opponent</th><th>${esc(botX.name)} score</th><th>${esc(botY.name)} score</th>
          <th>Difference (Y − X)</th><th>Opponent vs X</th><th>Opponent vs Y</th></tr>
      ${perOpponent.map((r) => `<tr><td>${esc(r.opponent)}</td><td>${r.xScore}</td><td>${r.yScore}</td>
        <td class="${r.diff >= 0 ? 'pos' : 'neg'}">${r.diff >= 0 ? '+' : ''}${r.diff}</td>
        <td>${r.oppVsX}</td><td>${r.oppVsY}</td></tr>`).join('')}
      <tr><td>Total</td><td></td><td></td>
        <td class="${totalDiff >= 0 ? 'pos' : 'neg'}">${totalDiff >= 0 ? '+' : ''}${totalDiff}</td><td></td><td></td></tr>
    </table>
    <h2 style="margin-top:22px">Orders where the result changed (${changedOrders.length})</h2>
    <div class="changed"><table>
      <tr><th>Seed</th><th>Opponent</th><th>Playing</th><th>Order</th><th>Size / ceiling</th>
          <th>Before (X)</th><th>After (Y)</th></tr>
      ${changedOrders.slice(0, 40).map((c) => `<tr>
        <td>${c.seed}</td><td>${esc(c.opponent)}</td><td>${c.playing}</td><td>#${c.orderIndex + 1}</td>
        <td>${c.size} / ${c.ceiling}</td>
        <td>${nameOf(c.before.winnerId)} +${c.before.points}</td>
        <td>${nameOf(c.after.winnerId)} +${c.after.points}</td></tr>`).join('')}
    </table></div>
    <p class="note">Identical seeds and opponents for both versions, so every changed order is
    caused by the version change alone — that is what makes the comparison replayable evidence.</p>`;
  document.getElementById('cmp-run').addEventListener('click', () => {
    compareState.x = document.getElementById('cmp-x').value;
    compareState.y = document.getElementById('cmp-y').value;
    renderCompare();
  });
}

// ---- Screen 5: Developer ----------------------------------------------------
function renderDeveloper() {
  const sampleLog = runDuel(42, botById('taktik-v2'), botById('sprint'));
  screen.innerHTML = `
    <h2>Developer — write your own bot</h2>
    <div class="grid2">
      <div>
        <p>A bot is a plain object <code>{ id, name, blurb, bid(state) }</code>.
        <code>bid</code> is called once per order with only your own view (bids are hidden)
        and returns an <b>integer bid</b> or <b>null to pass</b>.</p>
        <p><b>Validity:</b> a bid counts only when <code>cost &lt; bid ≤ ceiling</code> and
        <code>capacity ≥ size</code>. Lowest valid bid wins; equal bids go to Seat A.
        Winner spends <code>size</code> capacity and earns <code>bid − cost</code> points
        (cost = 3 × size). Bots must be deterministic.</p>
        <table>
          <tr><th>state field</th><th>meaning</th></tr>
          ${[
            ['seed', 'duel seed (same both playings)'],
            ['playing', '1 or 2 — seats swap between playings'],
            ['orderIndex / ordersLeft', '0..29 / orders remaining incl. this one'],
            ['size / ceiling / cost', 'capacity needed / max bid / 3 × size'],
            ['capacity / score', 'your remaining capacity (starts 24) / running score'],
            ['seat', "'A' or 'B' — Seat A wins equal bids"],
          ].map(([f, m]) => `<tr><td style="text-align:left">${f}</td><td style="text-align:left">${m}</td></tr>`).join('')}
        </table>
      </div>
      <div>
        <p><b>Example bot</b> (add it to <code>game/src/bots.js</code> and to the
        <code>BOTS</code> list):</p>
        <pre>export const myBot = {
  id: 'my-bot',
  name: 'My Bot',
  blurb: 'Bids halfway between cost and ceiling.',
  bid(state) {
    if (state.capacity &lt; state.size) return null;
    const margin = state.ceiling - state.cost;
    if (margin &lt;= 0) return null;
    return state.cost + Math.max(1, Math.round(margin / 2));
  },
};</pre>
      </div>
    </div>
    <h2 style="margin-top:24px">Duel log export / import</h2>
    <p class="note">Export the full JSON log of a duel (seed ${sampleLog.seed},
    ${esc(sampleLog.bots[0].name)} vs ${esc(sampleLog.bots[1].name)}, hash ${sampleLog.hash}),
    or paste a log to verify its hash and load it into Replay.</p>
    <textarea id="dev-log" spellcheck="false">${esc(exportLogJson(sampleLog))}</textarea>
    <div class="transport">
      <button class="act" id="dev-download">Download log JSON</button>
      <button class="act" id="dev-copy">Copy</button>
      <button class="act primary" id="dev-import">Verify hash &amp; load into Replay</button>
      <span class="progress" id="dev-status"></span>
    </div>`;
  const area = document.getElementById('dev-log');
  const status = document.getElementById('dev-status');
  document.getElementById('dev-download').addEventListener('click', () => {
    const blob = new Blob([area.value], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `botarena-duel-seed-${sampleLog.seed}-${sampleLog.hash}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  });
  document.getElementById('dev-copy').addEventListener('click', async () => {
    await navigator.clipboard.writeText(area.value);
    status.textContent = 'Copied.';
  });
  document.getElementById('dev-import').addEventListener('click', () => {
    const result = importLogJson(area.value);
    if (!result.ok) { status.textContent = `✗ ${result.error}`; return; }
    replayState.imported = result.log;
    replayState.log = result.log;
    replayState.seed = result.log.seed;
    replayState.step = 0;
    switchTab('replay');
  });
}

// ---- Tabs + screenshot scenes ------------------------------------------------
const RENDERERS = {
  arena: renderArena, replay: renderReplay, leaderboard: renderLeaderboard,
  compare: renderCompare, developer: renderDeveloper,
};
function switchTab(tab) {
  document.querySelectorAll('#tabs button').forEach((b) =>
    b.classList.toggle('active', b.dataset.tab === tab));
  RENDERERS[tab]();
}
document.querySelectorAll('#tabs button').forEach((b) =>
  b.addEventListener('click', () => switchTab(b.dataset.tab)));

const shot = params.get('shot');
if (shot === 'arena') {
  arenaState.seed = parseInt(params.get('seed') || '42', 10);
  arenaState.log = runDuel(arenaState.seed, botById(arenaState.botA), botById(arenaState.botB));
  arenaState.step = 13; // mid-duel
  switchTab('arena');
} else if (shot === 'replay') {
  replayState.seed = parseInt(params.get('seed') || '42', 10);
  replayState.log = runDuel(replayState.seed, botById(replayState.botA), botById(replayState.botB));
  replayState.step = Math.min(59, Math.max(0, parseInt(params.get('step') || '17', 10)));
  switchTab('replay');
} else if (shot === 'leaderboard') {
  switchTab('leaderboard');
} else if (shot === 'compare') {
  switchTab('compare');
} else {
  switchTab('arena');
}
