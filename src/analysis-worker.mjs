import { searchPosition } from "./analysis-search.mjs";
import { Chess } from "../vendor/chess.js/chess.js";

self.onmessage = async ({ data }) => {
  if (data?.type !== "analyze") return;
  const { id, fen, depth, timeMs } = data;
  try {
    const result = await searchPosition(fen, { depth, timeMs, onProgress: (progress) => self.postMessage({ type: "progress", id, ...progress }) }, Chess);
    self.postMessage({ type: "result", id, result });
  } catch (error) { self.postMessage({ type: "error", id, error: error.message || "Analyse fehlgeschlagen." }); }
};
