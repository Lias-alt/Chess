import test from "node:test";
import assert from "node:assert/strict";
import { StandardGame } from "../../src/chess-rules.mjs";
import { computeSquareFx } from "../../src/chess-board-fx.mjs";
import { LocalMatchGame } from "../../src/local-matches.mjs";
import { DRAW_REASONS, isDrawReason, describeGameOutcome } from "../../src/post-game-modal.mjs";

const memoryStorage = () => {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
};

test("isDrawReason marks all draw terminations without winner as draws", () => {
  for (const reason of DRAW_REASONS) {
    assert.equal(isDrawReason(reason, null), true, `${reason} should be draw`);
    assert.equal(isDrawReason(reason, "w"), false, `${reason} with winner should not be draw`);
  }
  assert.equal(isDrawReason("timeout", null), true);
  assert.equal(isDrawReason("timeout", "b"), false);
  assert.equal(isDrawReason("aborted", null), false);
  assert.equal(isDrawReason("checkmate", "w"), false);
});

test("describeGameOutcome returns German ½ draw screen copy for stalemate and all draws", () => {
  const patt = describeGameOutcome({ reason: "stalemate", winner: null, playerColor: "w", mode: "ai-bot" });
  assert.equal(patt.outcome, "draw");
  assert.equal(patt.badge, "½");
  assert.equal(patt.badgeClass, "is-draw");
  assert.match(patt.title, /Patt/i);

  for (const reason of ["material", "threefold", "fivefold", "fifty", "seventyfive", "agreement", "timeout"]) {
    const out = describeGameOutcome({ reason, winner: null, playerColor: "b", mode: "online" });
    assert.equal(out.outcome, "draw");
    assert.equal(out.badge, "½");
    assert.equal(out.badgeClass, "is-draw");
    assert.ok(out.title.length > 0 && out.subtitle.length > 0);
  }
});

test("describeGameOutcome handles win/loss perspective in bot/online vs local modes", () => {
  const botWin = describeGameOutcome({ reason: "checkmate", winner: "w", playerColor: "w", mode: "ai-bot" });
  assert.equal(botWin.outcome, "win");
  assert.equal(botWin.badge, "🏆");
  assert.match(botWin.title, /gewonnen/i);

  const botLoss = describeGameOutcome({ reason: "resignation", winner: "b", playerColor: "w", mode: "ai-bot" });
  assert.equal(botLoss.outcome, "loss");
  assert.equal(botLoss.badge, "🏳");
  assert.match(botLoss.title, /verloren/i);

  const onlineLoss = describeGameOutcome({ reason: "timeout", winner: "w", playerColor: "b", mode: "online" });
  assert.equal(onlineLoss.outcome, "loss");
  assert.match(onlineLoss.subtitle, /Zeitablauf/i);

  const localWin = describeGameOutcome({ reason: "checkmate", winner: "b", playerColor: "w", mode: "local" });
  assert.equal(localWin.outcome, "win");
  assert.equal(localWin.badge, "🏆");
  assert.match(localWin.title, /Schwarz gewinnt/i);

  const aborted = describeGameOutcome({ reason: "aborted", winner: null });
  assert.equal(aborted.outcome, "aborted");
  assert.equal(aborted.badge, "—");
});

test("computeSquareFx marks both kings for stalemate and agreed draws, and winner/loser for checkmate/resign", () => {
  const stalemate = new StandardGame("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1");
  const sStatus = stalemate.status();
  assert.equal(sStatus.ended, true);
  assert.equal(sStatus.reason, "stalemate");
  const sFx = computeSquareFx(stalemate, sStatus);
  assert.deepEqual([...sFx.drawKingSqs].sort(), ["g6", "h8"]);
  assert.equal(sFx.mateWinnerSq, null);
  assert.equal(sFx.mateLoserSq, null);
  assert.equal(sFx.kingCheckSq, null);

  const mate = new StandardGame("7k/6Q1/6K1/8/8/8/8/8 b - - 0 1");
  const mStatus = mate.status();
  assert.equal(mStatus.ended, true);
  assert.equal(mStatus.reason, "checkmate");
  const mFx = computeSquareFx(mate, mStatus);
  assert.deepEqual(mFx.drawKingSqs, []);
  assert.equal(mFx.mateWinnerSq, "g6");
  assert.equal(mFx.mateLoserSq, "h8");
  assert.equal(mFx.kingCheckSq, "h8");

  const start = new StandardGame();
  const drawFx = computeSquareFx(start, { ended: true, reason: "agreement", winner: null, turn: "w" });
  assert.deepEqual([...drawFx.drawKingSqs].sort(), ["e1", "e8"]);

  const resignFx = computeSquareFx(start, { ended: true, reason: "resignation", winner: "b", turn: "w" });
  assert.deepEqual(resignFx.drawKingSqs, []);
  assert.equal(resignFx.mateWinnerSq, "e8");
  assert.equal(resignFx.mateLoserSq, "e1");

  const abortFx = computeSquareFx(start, { ended: true, reason: "aborted", winner: null, turn: "w" });
  assert.deepEqual(abortFx.drawKingSqs, []);
  assert.equal(abortFx.mateWinnerSq, null);
  assert.equal(abortFx.mateLoserSq, null);
  assert.equal(abortFx.kingCheckSq, null);
});

test("LocalMatchGame.newGame preserves ai-bot mode and bot profile on rematch", () => {
  const storage = memoryStorage();
  const game = new LocalMatchGame(storage);
  const bot = { id: "stockfish-1200", name: "Karo 1200", elo: 1200, color: "b" };
  game.start({ mode: "ai-bot", bot, orientation: "w", control: { baseMs: 180000, incrementMs: 2000 } });
  assert.equal(game.match.mode, "ai-bot");
  assert.equal(game.match.bot.id, "stockfish-1200");
  assert.ok(storage.getItem("karo.local-matches.v1"));

  game.action("resign", "w");
  assert.equal(game.status().ended, true);
  assert.equal(game.status().reason, "resignation");
  assert.equal(game.status().winner, "b");

  game.newGame();
  assert.equal(game.status().ended, false);
  assert.equal(game.match.mode, "ai-bot");
  assert.equal(game.match.bot.id, "stockfish-1200");
  assert.equal(game.match.bot.elo, 1200);
  assert.notEqual(game.match.bot, bot);

  game.agreeDraw();
  assert.equal(game.status().ended, true);
  assert.equal(game.status().reason, "agreement");
  assert.equal(game.status().winner, null);
});
