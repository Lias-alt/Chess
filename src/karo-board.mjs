import { Chessboard } from "cm-chessboard/src/Chessboard.js";
import { createJadeFrame, finishKaroBoard } from "./chess-board-fx.mjs";
import { defaults, readSettings, boardThemes, pieceSets } from "./preferences.mjs";

const assetsUrl = "/vendor/cm-chessboard/assets/";
const pieceFile = (name) => `pieces/${name}.svg`;

export class KaroBoard extends Chessboard {
  constructor(container, options = {}) {
    const doc = container.ownerDocument;
    let settings = defaults;
    try { settings = readSettings(doc.defaultView.localStorage); } catch { /* Storage can be blocked. */ }
    const shell = doc.createElement("div");
    shell.className = "karo-board-shell";
    shell.dataset.boardTheme = settings.boardTheme;
    const mount = doc.createElement("div");
    shell.append(mount, createJadeFrame(doc));
    container.append(shell);
    super(mount, {
      ...options,
      assetsUrl,
      // Each board references its own sprite. The library's shared cache uses
      // identical symbol IDs for both sets.
      assetsCache: false,
      style: { ...options.style, cssClass: "karo", pieces: { file: pieceFile(settings.pieceSet) } },
    });
    this.shell = shell;
    finishKaroBoard(mount);
    this.view.svg.dataset.boardTheme = settings.boardTheme;
    this.onAppearanceChange = ({ detail }) => {
      const { boardTheme, pieceSet } = detail;
      if (Object.hasOwn(boardThemes, boardTheme)) {
        this.shell.dataset.boardTheme = boardTheme;
        this.view.svg.dataset.boardTheme = boardTheme;
      }
      if (!Object.hasOwn(pieceSets, pieceSet)) return;
      const file = pieceFile(pieceSet);
      if (this.props.style.pieces.file === file) return;
      this.props.style.pieces.file = file;
      for (const piece of this.view.svg.querySelectorAll("use.piece")) {
        const symbol = piece.getAttribute("href")?.split("#")[1];
        if (!symbol) continue;
        const href = `${assetsUrl}${file}#${symbol}`;
        piece.setAttribute("href", href);
        piece.setAttributeNS("http://www.w3.org/1999/xlink", "xlink:href", href);
      }
    };
    doc.addEventListener("karo-preferences-changed", this.onAppearanceChange);
  }

  destroy() {
    this.context.ownerDocument.removeEventListener("karo-preferences-changed", this.onAppearanceChange);
    super.destroy();
    this.shell.remove();
  }
}
