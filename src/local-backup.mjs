import { StandardGame } from "./chess-rules.mjs";
import { boardThemes, pieceSets } from "./preferences.mjs";

export const BACKUP_FORMAT = "karo-local-backup";
export const BACKUP_VERSION = 1;
export const BACKUP_KEYS = Object.freeze([
  "karo.local-matches.v1", "karo.daily-chess.v1", "karo.local-tournaments.v1",
  "karo.openings.v1", "karo.learning.v1", "karo.puzzles.v1",
  "karo.preferences.v1", "karo.notices.v1", "karo.local-profiles.v1",
]);
const MAX_BYTES = 8 * 1024 * 1024;
const isRecord = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
export function createBackup(storage, now = new Date()) {
  const data = {};
  for (const key of BACKUP_KEYS) {
    const raw = storage.getItem(key);
    if (raw === null) continue;
    let value;
    try { value = JSON.parse(raw); } catch { throw new Error(`Lokale Daten in ${key} sind beschädigt.`); }
    validateEntry(key, value);
    data[key] = value;
  }
  return { format: BACKUP_FORMAT, version: BACKUP_VERSION, createdAt: now.toISOString(), data };
}
function validateEntry(key, value) {
  if (["karo.daily-chess.v1", "karo.local-tournaments.v1"].includes(key) && !Array.isArray(value)) throw new Error(`Ungültige Daten für ${key}.`);
  if (key === "karo.local-matches.v1" && (!isRecord(value) || !Array.isArray(value.matches) || value.active != null && typeof value.active !== "string")) throw new Error("Ungültige lokale Partien.");
  if (["karo.openings.v1", "karo.learning.v1", "karo.puzzles.v1", "karo.preferences.v1", "karo.local-profiles.v1"].includes(key) && !isRecord(value)) throw new Error(`Ungültige Daten für ${key}.`);
  if (key === "karo.notices.v1" && !Array.isArray(value)) throw new Error("Ungültige Benachrichtigungsdaten.");
  if (key === "karo.preferences.v1" && (
    ("boardTheme" in value && (typeof value.boardTheme !== "string" || !Object.hasOwn(boardThemes, value.boardTheme))) ||
    ("pieceSet" in value && (typeof value.pieceSet !== "string" || !Object.hasOwn(pieceSets, value.pieceSet)))
  )) throw new Error("Ungültiges Brettdesign oder ungültiger Figurensatz im Backup.");
  if (key === "karo.preferences.v1" && (["gameVolume","uiVolume"].some(k => k in value && (!Number.isInteger(value[k]) || value[k] < 0 || value[k] > 100)) ||
    ("sound" in value && typeof value.sound !== "boolean") || value.fontScale !== undefined && ![100,110,125,150,200].includes(value.fontScale) || value.contrast !== undefined && !["normal","high"].includes(value.contrast))) throw new Error("Ungültige Einstellung im Backup.");
  if (key === "karo.notices.v1" && value.some((n) => !isRecord(n) || typeof n.id !== "string" || typeof n.title !== "string" || typeof n.read !== "boolean" || !Number.isSafeInteger(n.at))) throw new Error("Ungültige Benachrichtigung im Backup.");
  if (key === "karo.local-matches.v1") for (const match of value.matches) {
    if (!isRecord(match) || typeof match.id !== "string" || !isRecord(match.game) || typeof match.game.fen !== "string") throw new Error("Beschädigte Partie im Backup.");
    try { new StandardGame(match.game.fen); } catch { throw new Error("Ungültige Stellung in einer gesicherten Partie."); }
  }
  if (key === "karo.daily-chess.v1") for (const game of value) {
    if (!isRecord(game) || typeof game.id !== "string" || typeof game.initialFen !== "string" || !Array.isArray(game.moves)) throw new Error("Beschädigte Daily-Chess-Partie im Backup.");
    try { const rules = new StandardGame(game.initialFen); for (const move of game.moves) if (!rules.move(move)) throw new Error(); } catch { throw new Error("Ungültige Zugfolge in einer gesicherten Daily-Chess-Partie."); }
  }
  if (key === "karo.openings.v1" && !Array.isArray(value.collections)) throw new Error("Ungültiges Eröffnungsrepertoire im Backup.");
  if (key === "karo.learning.v1" && (value.lessons !== undefined && !isRecord(value.lessons) || value.started !== undefined && !Array.isArray(value.started))) throw new Error("Ungültiger Lernfortschritt im Backup.");
  if (key === "karo.puzzles.v1" && (value.attempts !== undefined && !Array.isArray(value.attempts))) throw new Error("Ungültiger Rätselstand im Backup.");
  if (key === "karo.local-profiles.v1" && (value.players !== undefined && !Array.isArray(value.players) || value.own != null && !isRecord(value.own))) throw new Error("Ungültiges lokales Profil im Backup.");
  if (JSON.stringify(value).length > MAX_BYTES) throw new Error(`Backup-Eintrag ${key} ist zu groß.`);
}
export function parseBackup(text) {
  if (typeof text !== "string" || new TextEncoder().encode(text).byteLength > MAX_BYTES) throw new Error("Die Backup-Datei ist ungültig oder zu groß.");
  let backup; try { backup = JSON.parse(text); } catch { throw new Error("Die Datei enthält kein gültiges JSON."); }
  if (!isRecord(backup) || backup.format !== BACKUP_FORMAT || backup.version !== BACKUP_VERSION || !Number.isFinite(Date.parse(backup.createdAt)) || !isRecord(backup.data)) throw new Error("Backup-Format oder Version wird nicht unterstützt.");
  for (const [key, value] of Object.entries(backup.data)) {
    if (!BACKUP_KEYS.includes(key)) throw new Error(`Unbekannter Backup-Eintrag: ${key}.`);
    validateEntry(key, value);
  }
  return backup;
}
export function restoreBackup(storage, backup) {
  const validated = parseBackup(JSON.stringify(backup));
  const conflicts = Object.keys(validated.data).filter((key) => storage.getItem(key) !== null);
  if (conflicts.length) return { restored: [], conflicts };
  const written = [];
  try {
    for (const [key, value] of Object.entries(validated.data)) { storage.setItem(key, JSON.stringify(value)); written.push(key); }
  } catch (error) {
    for (const key of written) storage.removeItem(key);
    throw new Error("Wiederherstellung fehlgeschlagen; vorhandene Daten wurden beibehalten.", { cause: error });
  }
  return { restored: written, conflicts: [] };
}
