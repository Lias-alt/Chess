const files = "abcdefgh";
const names = { p: "Bauer", r: "Turm", n: "Springer", b: "Läufer", q: "Dame", k: "König" };

export function bindBoardKeyboard(host, { label, orientation, pieceAt, activate, cancel }) {
  const status = host.ownerDocument.createElement("span");
  status.className = "karo-board-announcement";
  status.setAttribute("role", "status");
  host.append(status);
  host.tabIndex = 0;
  host.setAttribute("role", "group");
  host.setAttribute("aria-label", label);
  host.setAttribute("aria-description", "Pfeiltasten wählen ein Feld. Eingabe oder Leertaste zieht. Escape bricht die Auswahl ab.");

  function sync(announce = false) {
    const square = host.dataset.keyboardSquare || (orientation() === "b" ? "e7" : "e2");
    host.querySelector(".karo-keyboard-square")?.classList.remove("karo-keyboard-square");
    host.querySelector('.square[data-square="' + square + '"]')?.classList.add("karo-keyboard-square");
    if (announce) {
      const piece = pieceAt(square);
      status.textContent = square + (piece ? " · " + names[piece.type] + " " + (piece.color === "w" ? "Weiß" : "Schwarz") : " · frei");
    }
    return square;
  }

  host.addEventListener("focus", () => sync(true));
  host.addEventListener("keydown", event => {
    if (event.target !== host || event.altKey || event.ctrlKey || event.metaKey) return;
    const offsets = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
    const offset = offsets[event.key];
    if (offset) {
      event.preventDefault();
      const direction = orientation() === "b" ? -1 : 1;
      const square = sync();
      const file = Math.max(0, Math.min(7, files.indexOf(square[0]) + direction * offset[0]));
      const rank = Math.max(1, Math.min(8, Number(square[1]) + direction * offset[1]));
      host.dataset.keyboardSquare = files[file] + rank;
      sync(true);
    } else if (event.key === "Escape" || event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (event.repeat) return;
      if (event.key === "Escape") cancel();
      else activate(sync());
    }
  });
  return sync;
}
