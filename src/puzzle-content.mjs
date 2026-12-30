import { extraPuzzles } from "./puzzle-expansion.mjs";

export const themes = ["Matt in 1", "Matt in 2", "Matt in 3", "Gabeln", "Fesselungen", "Spieße", "Abzugsschach", "Doppelangriffe", "Verteidigung", "Kombinationen"];

// The example line is preferred for hints. Mate solutions are generated offline.
export const puzzles = [
  { id: "mate1", mateIn: 1, theme: themes[0], level: "Einfach", fen: "7k/5Q2/6K1/8/8/8/8/8 w - - 0 1", line: ["Qf8#"], hints: ["Der König ist am Brettrand.", "Die Dame kann auf f8 mattsetzen."], explanation: "Die Dame deckt die achte Reihe, der König die Fluchtfelder g7 und h7." },
  { id: "mate2", mateIn: 2, theme: themes[1], level: "Mittel", fen: "7k/8/5K2/4Q3/8/8/8/8 w - - 0 1", line: ["Kf7+", "Kh7", "Qg7#"], hints: ["Nutze den König zur Unterstützung.", "Der König kann nach f7 ziehen."], explanation: "Der König nimmt g8 und g7. Die Dame setzt nach Kh7 auf g7 matt." },
  { id: "mate3", mateIn: 3, theme: themes[2], level: "Schwer", fen: "6k1/8/4K3/8/4Q3/8/8/8 w - - 0 1", line: ["Kf6", "Kf8", "Kg6", "Kg8", "Qa8#"], hints: ["Dränge den König mit deinem König zurück.", "Beginne mit Kf6."], explanation: "In dieser Beispielvariante drängt der König den Gegner zurück, bevor die Dame auf a8 mattsetzt." },
  { id: "fork", goal: "Gib mit dem Springer Schach und greife zugleich die Dame an.", theme: themes[3], level: "Einfach", fen: "8/4k1q1/8/8/3N4/8/K7/8 w - - 0 1", line: ["Nf5+"], hints: ["Suche einen Springerzug mit Schach.", "Der Springer erreicht f5."], explanation: "Der Springer auf f5 greift König e7 und Dame g7 gleichzeitig an." },
  { id: "pin", goal: "Schlage die gefesselte Figur mit Schach.", theme: themes[4], level: "Einfach", fen: "4k3/8/2n5/1B6/8/8/8/4K3 w - - 0 1", line: ["Bxc6+"], hints: ["Der Springer steht vor dem König.", "Der Läufer kann c6 schlagen."], explanation: "Der Springer c6 ist an den König e8 gefesselt. Der Läufer schlägt ihn mit Schach." },
  { id: "skewer", goal: "Spieße König und Dame mit einem gedeckten Läufer auf.", theme: themes[5], level: "Mittel", fen: "8/8/8/8/2B3q1/5k2/3K4/8 w - - 0 1", line: ["Be2+"], hints: ["König und Dame stehen auf derselben Diagonale.", "Ziehe den Läufer nach e2."], explanation: "Der Läufer greift König f3 an. Dahinter steht die Dame g4 auf derselben Diagonale." },
  { id: "discovered", goal: "Öffne mit dem Läufer die Turmlinie und gib Abzugsschach.", alternatives: ["Bd3+", "Bc4+", "Ba6+", "Bf3+", "Bg4+", "Bh5+", "Bf1+", "Bd1+"], theme: themes[6], level: "Mittel", fen: "4k3/8/8/8/8/8/4B3/K3R3 w - - 0 1", line: ["Bb5+"], hints: ["Der Läufer verdeckt den Turm.", "Der Läufer kann nach b5 ziehen."], explanation: "Der Zug öffnet die e-Linie für den Turm. Auch der Läufer auf b5 gibt Schach." },
  { id: "double", goal: "Greife mit der Dame König und Läufer gleichzeitig an.", theme: themes[7], level: "Einfach", fen: "4k2b/8/8/8/8/8/8/1K1Q4 w - - 0 1", line: ["Qh5+"], hints: ["Suche ein Schach mit Angriff auf den Läufer.", "Die Dame erreicht h5."], explanation: "Von h5 greift die Dame den König e8 diagonal und den Läufer h8 auf der h-Linie an." },
  { id: "defense", goal: "Blockiere das Turmschach mit einem gedeckten Läufer.", theme: themes[8], level: "Einfach", fen: "4r1k1/8/8/8/8/8/3B1P2/4K3 w - - 0 1", line: ["Be3"], hints: ["Unterbrich die e-Linie.", "Der Läufer kann auf e3 blockieren."], explanation: "Der Läufer auf e3 unterbricht das Turmschach auf der e-Linie." },
  ...extraPuzzles.map(puzzle => puzzle.mateIn === 3 && puzzle.id.endsWith("-1")
    ? { ...puzzle, theme: themes[9] }
    : puzzle),
];

const levels = ["Einfach", "Mittel", "Schwer"];
export const trainingPuzzles = [...puzzles].sort((a, b) => levels.indexOf(a.level) - levels.indexOf(b.level));
