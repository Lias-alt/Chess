import { Chess, SQUARES } from "chess.js";

const knightJump = (a, b) => {
  const x = Math.abs(a.charCodeAt(0) - b.charCodeAt(0));
  const y = Math.abs(Number(a[1]) - Number(b[1]));
  return x * y === 2;
};

export function queenForks(fen, target) {
  const board = new Chess(fen);
  const color = board.turn();
  const solutions = [];
  for (const move of board.moves({ verbose: true })) {
    if (move.piece !== "n" || !move.san.endsWith("+") || !knightJump(move.to, target)) continue;
    board.move(move.san);
    const branch = [];
    for (const reply of board.moves()) {
      board.move(reply);
      const capture = board.get(target)?.type === "q" && board.get(target).color !== color
        && board.moves({ square: move.to, verbose: true }).find(next => next.to === target && next.captured === "q");
      board.undo();
      if (!capture) { branch.length = 0; break; }
      branch.push([move.san, reply, capture.san]);
    }
    board.undo();
    solutions.push(...branch);
  }
  return solutions.sort((a, b) => a[0].localeCompare(b[0]));
}

// Compare all board symmetries when there are no pawns. With pawns, respect
// their direction of travel while normalizing the side to move.
export function puzzlePositionKey(fen) {
  const board = new Chess(fen);
  const hasPawns = SQUARES.some(square => board.get(square)?.type === "p");
  const axes = hasPawns ? [false] : [false, true];
  const ranks = hasPawns ? [board.turn() === "b"] : axes;
  const forms = [];
  for (const transpose of axes) {
    for (const flipFile of [false, true]) {
      for (const flipRank of ranks) {
        forms.push(SQUARES.map(square => {
          let file = "abcdefgh".indexOf(square[0]);
          let rank = Number(square[1]) - 1;
          if (transpose) [file, rank] = [rank, file];
          const piece = board.get("abcdefgh"[flipFile ? 7 - file : file] + (flipRank ? 8 - rank : rank + 1));
          if (!piece) return ".";
          return piece.color === board.turn() ? piece.type.toUpperCase() : piece.type;
        }).join(""));
      }
    }
  }
  return forms.sort()[0];
}
