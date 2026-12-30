import { cp, mkdir } from "node:fs/promises";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const copy = async (from, to) => {
  const destination = resolve(root, "dist", to);
  await mkdir(resolve(destination, ".."), { recursive: true });
  await cp(resolve(root, from), destination, { recursive: true });
};

await copy("index.html", "index.html");
await copy("src/karo-board.mjs", "src/karo-board.mjs");
for (const file of ["style.css", "app.mjs", "dashboard-ui.mjs", "time-control.mjs", "path-visuals.mjs", "play-hub-ui.mjs", "chess-audio.mjs", "chess-board-fx.mjs", "board-keyboard.mjs", "chess-ui.mjs", "chess-rules.mjs", "stockfish-config.mjs", "stockfish-worker-client.mjs", "chess-bot.mjs", "daily-chess.mjs", "learning-content.mjs", "learning-progress.mjs", "learning-ui.mjs", "openings-content.mjs", "openings-data.mjs", "openings-ui.mjs", "puzzle-content.mjs", "puzzle-expansion.mjs", "puzzle-lines.mjs", "puzzle-progress.mjs", "puzzle-ui.mjs", "analysis-tree.mjs", "analysis-pgn.mjs", "analysis-search.mjs", "analysis-engine.mjs", "analysis-worker.mjs", "analysis-ui.mjs", "move-classification.mjs", "board-overlays.mjs", "coach-voice.mjs", "profile-history.mjs", "profile-history-ui.mjs", "local-profiles.mjs", "local-profiles-ui.mjs", "social-ui.mjs", "local-matches.mjs", "local-match-ui.mjs", "online-game-state.mjs", "online-protocol.mjs", "online-ui.mjs", "local-tournaments.mjs", "tournament-ui.mjs", "local-battle.mjs", "local-battle-ui.mjs", "preferences.mjs", "preferences-ui.mjs", "local-backup.mjs"]) {
  await copy(`src/${file}`, `src/${file}`);
}
await copy("src/assets/images/karo_coach_avatar_1798491945103.jpg", "src/assets/images/karo_coach_avatar_1798491945103.jpg");
await copy("src/assets/images/karo-home-knight.jpg", "src/assets/images/karo-home-knight.jpg");
await copy("node_modules/chess.js/dist/esm/chess.js", "vendor/chess.js/chess.js");
await copy("node_modules/chess.js/LICENSE", "vendor/chess.js/LICENSE");
for (const entry of ["src", "assets", "LICENSE"]) {
  await copy(`node_modules/cm-chessboard/${entry}`, `vendor/cm-chessboard/${entry}`);
}
for (const sfFile of ["bin/stockfish-19-lite-single.js", "bin/stockfish-19-lite-single.wasm", "Copying.txt"]) {
  const destName = sfFile.replace(/^bin\//, "");
  await copy(`node_modules/stockfish/${sfFile}`, `vendor/stockfish/${destName}`);
}
console.log("Browser-Dateien nach dist/ kopiert.");
