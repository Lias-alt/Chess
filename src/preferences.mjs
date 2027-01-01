export const SETTINGS_KEY = "karo.preferences.v1";
export const NOTICE_KEY = "karo.notices.v1";
export const categories = ["game", "social", "learning", "system"];
export const boardThemes = Object.freeze({
  walnut: "Walnuss & Ahorn",
  slate: "Schiefer & Stein",
  emerald: "Smaragd-Marmor",
  classic: "Klassik Standard",
});
export const pieceSets = Object.freeze({
  "staunton-pro": "Staunton Turnier",
  "wood-sculpt": "Holz Plastisch",
  "modern-geo": "Modern Geometrisch",
});
export const LEGACY_BOARD_THEME_MAP = Object.freeze({ jade: "walnut" });
export const LEGACY_PIECE_SET_MAP = Object.freeze({ staunty: "staunton-pro", standard: "staunton-pro" });
export function normalizeBoardTheme(value) {
  if (typeof value !== "string") return "walnut";
  if (Object.hasOwn(boardThemes, value)) return value;
  return LEGACY_BOARD_THEME_MAP[value] ?? null;
}
export function normalizePieceSet(value) {
  if (typeof value !== "string") return "staunton-pro";
  if (Object.hasOwn(pieceSets, value)) return value;
  return LEGACY_PIECE_SET_MAP[value] ?? null;
}
export const defaults = Object.freeze({ fontScale: 100, contrast: "normal", reducedMotion: false, sound: true, gameVolume: 65, uiVolume: 35,
  boardTheme: "walnut", pieceSet: "staunton-pro",
  boardCoordinates: true, showLegalTargets: true, highlightMoves: true, autoRotate: false, liveMoveBadges: "bots", coachVoice: "Charon", coachAutoSpeak: true, visibility: "group", presence: false,
  notifications: { game: true, social: true, learning: true, system: true } });
const clone = (x) => JSON.parse(JSON.stringify(x));
export function readSettings(storage) {
  try {
    const raw = JSON.parse(storage.getItem(SETTINGS_KEY) ?? "{}");
    const out = clone(defaults);
    if ([100, 110, 125, 150, 200].includes(raw.fontScale)) out.fontScale = raw.fontScale;
    if (["normal", "high"].includes(raw.contrast)) out.contrast = raw.contrast;
    const normalizedTheme = normalizeBoardTheme(raw.boardTheme);
    if (normalizedTheme) out.boardTheme = normalizedTheme;
    const normalizedPiece = normalizePieceSet(raw.pieceSet);
    if (normalizedPiece) out.pieceSet = normalizedPiece;
    for (const k of ["reducedMotion", "sound", "boardCoordinates", "showLegalTargets", "highlightMoves", "autoRotate", "coachAutoSpeak", "presence"]) if (typeof raw[k] === "boolean") out[k] = raw[k];
    for (const key of ["gameVolume", "uiVolume"]) {
      if (Number.isInteger(raw[key]) && raw[key] >= 0 && raw[key] <= 100) out[key] = raw[key];
    }
    if (["bots", "always", "off"].includes(raw.liveMoveBadges)) out.liveMoveBadges = raw.liveMoveBadges;
    if (["Charon", "Fenrir", "Puck", "Kore", "Zephyr"].includes(raw.coachVoice)) out.coachVoice = raw.coachVoice;
    if (["group", "private"].includes(raw.visibility)) out.visibility = raw.visibility;
    for (const category of categories) if (typeof raw.notifications?.[category] === "boolean") out.notifications[category] = raw.notifications[category];
    return out;
  } catch { return clone(defaults); }
}
export function writeSettings(storage, settings) {
  try { storage.setItem(SETTINGS_KEY, JSON.stringify(settings)); return true; } catch { return false; }
}
export function resetSetting(storage, settings, key) {
  if (!Object.hasOwn(defaults, key)) throw new Error("Unbekannte Einstellung.");
  const next = { ...settings, [key]: clone(defaults[key]) }; writeSettings(storage, next); return next;
}
export function createNotice(storage, { category, title, body = "", at = Date.now() }) {
  if (!categories.includes(category) || !title.trim() || !Number.isSafeInteger(at)) throw new Error("Benachrichtigung prüfen.");
  if (!readSettings(storage).notifications[category]) return null;
  const items = readNotices(storage); items.unshift({ id: crypto.randomUUID(), category, title: title.slice(0, 120), body: body.slice(0, 500), at, read: false });
  writeNotices(storage, items.slice(0, 200)); return items[0];
}
export function readNotices(storage) {
  try {
    const data = JSON.parse(storage.getItem(NOTICE_KEY) ?? "[]");
    return Array.isArray(data) ? data.filter((n) => n && typeof n.id === "string" && categories.includes(n.category) && typeof n.title === "string" && Number.isSafeInteger(n.at) && typeof n.read === "boolean") : [];
  } catch { return []; }
}
export function writeNotices(storage, items) {
  try { storage.setItem(NOTICE_KEY, JSON.stringify(items)); return true; } catch { return false; }
}
export function relativeTime(at, now = Date.now()) {
  const minutes = Math.max(0, Math.floor((now - at) / 60000));
  if (minutes < 1) return "Gerade eben";
  if (minutes < 60) return `Vor ${minutes} Min.`;
  const hours = Math.floor(minutes / 60); if (hours < 24) return `Vor ${hours} Std.`;
  const days = Math.floor(hours / 24); return `Vor ${days} Tagen`;
}
