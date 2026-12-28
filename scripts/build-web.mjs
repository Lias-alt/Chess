import { cp, mkdir } from "node:fs/promises";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const copy = async (from, to) => {
  const destination = resolve(root, "dist", to);
  await mkdir(resolve(destination, ".."), { recursive: true });
  await cp(resolve(root, from), destination, { recursive: true });
};

await copy("index.html", "index.html");
for (const file of ["style.css", "app.mjs", "dashboard-ui.mjs", "chess-ui.mjs", "chess-rules.mjs", "chess-bot.mjs", "daily-chess.mjs", "learning-content.mjs", "learning-progress.mjs", "learning-ui.mjs", "openings-content.mjs", "openings-data.mjs", "openings-ui.mjs", "puzzle-content.mjs", "puzzle-progress.mjs", "puzzle-ui.mjs", "analysis-tree.mjs", "analysis-pgn.mjs", "analysis-search.mjs", "analysis-engine.mjs", "analysis-worker.mjs", "analysis-ui.mjs", "move-classification.mjs", "board-overlays.mjs", "coach-voice.mjs", "profile-history.mjs", "profile-history-ui.mjs", "local-profiles.mjs", "local-profiles-ui.mjs", "social-ui.mjs", "local-matches.mjs", "local-match-ui.mjs", "online-game-state.mjs", "online-protocol.mjs", "online-ui.mjs", "local-tournaments.mjs", "tournament-ui.mjs", "local-battle.mjs", "local-battle-ui.mjs", "preferences.mjs", "preferences-ui.mjs", "local-backup.mjs"]) {
  await copy(`src/${file}`, `src/${file}`);
}
await copy("src/assets/images/karo_coach_avatar_1798491945103.jpg", "src/assets/images/karo_coach_avatar_1798491945103.jpg");
await copy("node_modules/chess.js/dist/esm/chess.js", "vendor/chess.js/chess.js");
await copy("node_modules/chess.js/LICENSE", "vendor/chess.js/LICENSE");
for (const entry of ["src", "assets", "LICENSE"]) {
  await copy(`node_modules/cm-chessboard/${entry}`, `vendor/cm-chessboard/${entry}`);
}
console.log("Browser-Dateien nach dist/ kopiert.");
