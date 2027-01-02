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
for (const file of ["style.css", "app.mjs", "dashboard-ui.mjs", "time-control.mjs", "path-visuals.mjs", "book-model.mjs", "book-engine.mjs", "play-hub-ui.mjs", "chess-audio.mjs", "chess-board-fx.mjs", "board-keyboard.mjs", "chess-ui.mjs", "chess-rules.mjs", "stockfish-config.mjs", "stockfish-worker-client.mjs", "chess-bot.mjs", "daily-chess.mjs", "learning-content.mjs", "learning-progress.mjs", "learning-ui.mjs", "openings-content.mjs", "openings-data.mjs", "openings-ui.mjs", "puzzle-content.mjs", "puzzle-expansion.mjs", "puzzle-lines.mjs", "puzzle-progress.mjs", "puzzle-ui.mjs", "analysis-tree.mjs", "analysis-pgn.mjs", "analysis-search.mjs", "analysis-engine.mjs", "analysis-worker.mjs", "analysis-ui.mjs", "move-classification.mjs", "board-overlays.mjs", "coach-voice.mjs", "profile-history.mjs", "profile-history-ui.mjs", "local-profiles.mjs", "local-profiles-ui.mjs", "social-ui.mjs", "local-matches.mjs", "local-match-ui.mjs", "online-game-state.mjs", "online-protocol.mjs", "online-ui.mjs", "local-tournaments.mjs", "tournament-ui.mjs", "local-battle.mjs", "local-battle-ui.mjs", "preferences.mjs", "preferences-ui.mjs", "local-backup.mjs"]) {
  await copy(`src/${file}`, `src/${file}`);
}
for (const img of [
  "karo_coach_avatar_1798491945103.jpg",
  "karo-home-knight.jpg",
  "learn_foundations_knight_1798844637381.jpg",
  "learn_tactics_rook_1798844638050.jpg",
  "learn_strategy_queen_1798844638837.jpg",
  "learn_endgames_king_1798844639393.jpg",
  "learn_openings_pieces_1798844639645.jpg",
  "puzzle_path_hero_1798844640010.jpg",
  "studio_home_hero_1798893592372.jpg",
  "studio_play_hero_1798893593716.jpg",
  "studio_analysis_hero_1798893594626.jpg",
  "studio_profile_hero_1798893595137.jpg",
  "studio_settings_hero_1798893594938.jpg",
  "studio_tournaments_card_1798893594686.jpg",
  "puzzle_stage_fork_1798894868986.jpg",
  "puzzle_stage_pin_1798894870212.jpg",
  "puzzle_stage_endgame_rook_1798894868946.jpg",
  "puzzle_stage_sacrifice_1798894869110.jpg",
  "puzzle_stage_attack_1798894870168.jpg",
  "puzzle_stage_finale_1798894871057.jpg",
  "book_cover_puzzles_1798905353999.jpg",
  "book_cover_learn_1798905353173.jpg",
]) {
  await copy(`src/assets/images/${img}`, `src/assets/images/${img}`);
}
await copy("node_modules/chess.js/dist/esm/chess.js", "vendor/chess.js/chess.js");
await copy("node_modules/chess.js/LICENSE", "vendor/chess.js/LICENSE");
for (const entry of ["src", "assets", "LICENSE"]) {
  await copy(`node_modules/cm-chessboard/${entry}`, `vendor/cm-chessboard/${entry}`);
}
for (const sprite of ["staunton-pro.svg", "wood-sculpt.svg", "modern-geo.svg"]) {
  await copy(`src/assets/pieces/${sprite}`, `src/assets/pieces/${sprite}`);
  await copy(`src/assets/pieces/${sprite}`, `vendor/cm-chessboard/assets/pieces/${sprite}`);
}
for (const sfFile of ["bin/stockfish-19-lite-single.js", "bin/stockfish-19-lite-single.wasm", "Copying.txt"]) {
  const destName = sfFile.replace(/^bin\//, "");
  await copy(`node_modules/stockfish/${sfFile}`, `vendor/stockfish/${destName}`);
}
console.log("Browser-Dateien nach dist/ kopiert.");
