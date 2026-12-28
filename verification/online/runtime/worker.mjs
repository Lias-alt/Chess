export { GameRoomObject } from "../../../src/game-room-object.mjs";
import gamesSchema from "../../../migrations/0002_games_ratings.sql";
import projectionSchema from "../../../migrations/0008_game_projection_version.sql";

// Local test fixture with fixed synthetic game operations only.
export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    const room = env.GAME_ROOMS.get(env.GAME_ROOMS.idFromName("fixture-game"));
    let result;
    if (path === "/setup") {
      const statements = ["CREATE TABLE app_users (id TEXT PRIMARY KEY)",
        "INSERT INTO app_users VALUES ('fixture-white'), ('fixture-black')",
        ...gamesSchema.split(";").map((sql) => sql.trim()).filter(Boolean), projectionSchema.trim().replace(/;$/, "")];
      await env.DB.batch(statements.map((sql) => env.DB.prepare(sql)));
      result = { ok: true };
    } else if (path === "/archive") {
      result = await env.DB.prepare("SELECT status, final_fen, room_sequence, result FROM games WHERE id = ?")
        .bind("fixture-game").first();
    } else if (path === "/initialize") {
      result = await room.initialize({ gameId: "fixture-game", whiteId: "fixture-white", blackId: "fixture-black", baseMs: 60_000, incrementMs: 1000, now: 1000 });
    } else if (path === "/move") {
      result = await room.apply({ type: "move", color: "w", move: "e4", expectedSequence: 0 }, 2000);
    } else if (path === "/resign") {
      result = await room.apply({ type: "resign", color: "b", expectedSequence: 1 }, 3000);
    } else if (path === "/read") {
      result = await room.load();
    } else {
      return new Response("Not found", { status: 404 });
    }
    return Response.json(result);
  }
};
