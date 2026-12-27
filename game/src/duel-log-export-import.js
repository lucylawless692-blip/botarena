// Duel log export / import with hash verification.
// Export is the canonical JSON of the log (hash included). Import parses,
// checks the format tag, and recomputes the FNV-1a hash over the canonical
// form — a tampered or truncated log fails verification loudly.
import { hashLog } from './duel-engine.js';

export function exportLogJson(log) {
  return JSON.stringify(log, null, 2);
}

export function importLogJson(text) {
  let log;
  try {
    log = JSON.parse(text);
  } catch {
    return { ok: false, error: 'Not valid JSON.' };
  }
  if (!log || log.format !== 'botarena-duel-log/v1') {
    return { ok: false, error: 'Missing format tag "botarena-duel-log/v1".' };
  }
  if (!Array.isArray(log.playings) || log.playings.length !== 2) {
    return { ok: false, error: 'Log must contain exactly two playings.' };
  }
  const recomputed = hashLog(log);
  if (recomputed !== log.hash) {
    return {
      ok: false,
      error: `Hash mismatch: log says ${log.hash}, recomputed ${recomputed}. The log was altered.`,
      log,
    };
  }
  return { ok: true, log, hash: recomputed };
}
