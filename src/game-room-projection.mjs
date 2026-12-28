import { restoreRules } from "./online-game-state.mjs";

// D1 is a versioned archive projection. The room remains the source of game state.
export async function projectGame(db, room) {
  if (!room.gameId || !Number.isSafeInteger(room.createdAt)) throw new Error("Missing game archive metadata");
  const { game, gameId, whiteId, blackId, createdAt } = room;
  const result = game.result?.winner === "w" ? "white_win" : game.result?.winner === "b" ? "black_win" : "draw";
  const status = !game.result ? "active" : game.result.reason === "aborted" ? "aborted" : "finished";
  const rules = restoreRules(game);
  rules.game.setHeader("Result", !game.result || status === "aborted" ? "*" : result === "white_win" ? "1-0" : result === "black_win" ? "0-1" : "1/2-1/2");
  const cursor = await db.prepare("SELECT COALESCE(MAX(sequence), 0) AS sequence FROM game_events WHERE game_id=?")
    .bind(gameId).first();
  const pending = game.events.filter((event) => event.sequence > cursor.sequence);
  const statements = [db.prepare(`INSERT INTO games
    (id, white_user_id, black_user_id, mode, base_ms, increment_ms, initial_fen, final_fen, pgn_text,
     room_id, status, result, termination, started_at, ended_at, created_at, room_sequence)
    VALUES (?, ?, ?, 'human', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET final_fen=excluded.final_fen, pgn_text=excluded.pgn_text,
      status=excluded.status, result=excluded.result, termination=excluded.termination,
      ended_at=excluded.ended_at, room_sequence=excluded.room_sequence
    WHERE games.room_id=excluded.room_id AND games.room_sequence < excluded.room_sequence`)
    .bind(gameId, whiteId, blackId, game.baseMs, game.incrementMs, game.initialFen, game.fen, rules.game.pgn(),
      gameId, status, status === "finished" ? result : null, game.result?.reason ?? null,
      createdAt, game.result ? game.since : null, createdAt, game.sequence)];
  for (const event of pending.slice(0, 24)) {
    const actor = event.color === "w" ? whiteId : event.color === "b" ? blackId : null;
    statements.push(db.prepare(`INSERT OR IGNORE INTO game_events
      (game_id, sequence, event_id, actor_id, event_type, payload_json, server_time)
      SELECT id, ?, ?, ?, ?, ?, ? FROM games WHERE id=? AND room_id=? AND room_sequence >= ?`)
      .bind(event.sequence, `${gameId}:${event.sequence}`, actor, event.type, JSON.stringify(event), event.at,
        gameId, gameId, event.sequence));
  }
  await db.batch(statements);
  return pending.length > 24;
}
