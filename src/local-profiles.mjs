import { historyStats } from "./profile-history.mjs";

const KEY = "karo.local-profiles.v1";
export const avatars = ["♞", "♜", "♝", "♛", "♚", "♟"];
export const emptyProfiles = () => ({ own: null, players: [], friendships: [], incoming: [], outgoing: [] });
export function readProfiles(storage) {
  try {
    const data = JSON.parse(storage.getItem(KEY) ?? "null");
    if (!data || !Array.isArray(data.players)) return emptyProfiles();
    return { own: data.own ?? null, players: data.players, friendships: [], incoming: [], outgoing: [] };
  } catch { return emptyProfiles(); }
}
export function saveProfiles(storage, data) {
  try { storage.setItem(KEY, JSON.stringify(data)); return true; } catch { return false; }
}
export function putProfile(data, profile, own = false) {
  const handle = profile.handle.trim().toLowerCase(), name = profile.name.trim();
  if (!/^[a-z0-9_]{3,24}$/.test(handle) || !name || name.length > 60 || (profile.bio ?? "").length > 280 || !avatars.includes(profile.avatar)) throw new Error("Bitte prüfe Name, Kennung und Avatar.");
  const duplicate = [data.own, ...data.players].find((p) => p?.handle === handle);
  if (duplicate && !(own && data.own?.handle === handle)) throw new Error("Diese lokale Kennung ist bereits vergeben.");
  if (own && data.own && data.own.handle !== handle) throw new Error("Die lokale Kennung kann nach dem Anlegen nicht geändert werden.");
  const next = { ...profile, handle, name, bio: (profile.bio ?? "").trim() };
  return own ? { ...data, own: next } : { ...data, players: [...data.players, next] };
}
export function findPlayers(data, query = "") {
  const q = query.trim().toLowerCase();
  return [data.own, ...data.players].filter(Boolean).filter((p) => `${p.name} ${p.handle}`.toLowerCase().includes(q))
    .map((p) => ({ ...p, own: p.handle === data.own?.handle }));
}
export function importedStats(games) {
  const counts = historyStats(games), byTime = {};
  for (const game of games) { const key = game.timeControl ?? "Unbekannt"; byTime[key] = (byTime[key] ?? 0) + 1; }
  return { ...counts, success: counts.total ? Math.round(counts.win / counts.total * 100) : null, byTime };
}
