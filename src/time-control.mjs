export const TIME_CONTROL_KEY = "karo.selected-time.v1";

export const TIME_GROUPS = Object.freeze([
  {
    id: "bullet",
    label: "Bullet",
    icon: "rocket",
    color: "#e6a64c",
    options: [
      { id: "1+0", label: "1 min", baseSec: 60, incSec: 0, category: "Bullet" },
      { id: "1+1", label: "1+1", baseSec: 60, incSec: 1, category: "Bullet" },
      { id: "2+1", label: "2+1", baseSec: 120, incSec: 1, category: "Bullet" },
    ],
  },
  {
    id: "blitz",
    label: "Blitz",
    icon: "bolt",
    color: "#f0c419",
    options: [
      { id: "3+0", label: "3 min", baseSec: 180, incSec: 0, category: "Blitz" },
      { id: "3+2", label: "3+2", baseSec: 180, incSec: 2, category: "Blitz" },
      { id: "5+0", label: "5 min", baseSec: 300, incSec: 0, category: "Blitz" },
    ],
  },
  {
    id: "rapid",
    label: "Schnellschach",
    icon: "clock",
    color: "#81b64c",
    options: [
      { id: "10+0", label: "10 min", baseSec: 600, incSec: 0, category: "Rapid" },
      { id: "10+5", label: "10+5", baseSec: 600, incSec: 5, category: "Rapid" },
      { id: "15+10", label: "15+10", baseSec: 900, incSec: 10, category: "Rapid" },
    ],
  },
  {
    id: "daily",
    label: "Täglich",
    icon: "sun",
    color: "#d6a46b",
    hint: "Maximale Zeit pro Zug",
    options: [
      { id: "daily-1", label: "1 Tag", days: 1, category: "Daily" },
      { id: "daily-3", label: "3 Tage", days: 3, category: "Daily" },
      { id: "daily-7", label: "7 Tage", days: 7, category: "Daily" },
    ],
  },
]);

export const EXTRA_TIME_OPTIONS = Object.freeze([
  { id: "5+3", label: "5+3", baseSec: 300, incSec: 3, category: "Blitz" },
  { id: "15+0", label: "15 min", baseSec: 900, incSec: 0, category: "Rapid" },
  { id: "30+0", label: "30 min", baseSec: 1800, incSec: 0, category: "Classical" },
]);

export const DEFAULT_TIME_OPTION = Object.freeze({
  id: "5+0",
  label: "5 min",
  baseSec: 300,
  incSec: 0,
  category: "Blitz",
});

export function allTimeOptions() {
  return [...TIME_GROUPS.flatMap((g) => g.options), ...EXTRA_TIME_OPTIONS];
}

export function findTimeOption(id) {
  return allTimeOptions().find((opt) => opt.id === id) ?? DEFAULT_TIME_OPTION;
}

export function readSelectedTime(storage) {
  try {
    const raw = JSON.parse(storage?.getItem(TIME_CONTROL_KEY) ?? "null");
    if (raw && typeof raw.id === "string") {
      if (raw.id === "custom" && Number.isInteger(raw.baseSec) && raw.baseSec >= 30 && raw.baseSec <= 10800) {
        const inc = Number.isInteger(raw.incSec) && raw.incSec >= 0 && raw.incSec <= 60 ? raw.incSec : 0;
        const mins = Math.round(raw.baseSec / 60);
        return {
          id: "custom",
          label: inc > 0 ? `${mins}+${inc}` : raw.baseSec % 60 === 0 ? `${mins} min` : `${raw.baseSec} s`,
          baseSec: raw.baseSec,
          incSec: inc,
          category: "Custom",
        };
      }
      return findTimeOption(raw.id);
    }
  } catch { /* ignore storage errors */ }
  return { ...DEFAULT_TIME_OPTION };
}

export function saveSelectedTime(storage, option, doc = null) {
  try { storage?.setItem(TIME_CONTROL_KEY, JSON.stringify(option)); } catch { /* ignore */ }
  if (doc) {
    const EventCtor = doc.defaultView?.CustomEvent ?? globalThis.CustomEvent;
    if (EventCtor) doc.dispatchEvent(new EventCtor("karo-time-changed", { detail: option }));
  }
  return option;
}

export function timeIconGlyph(category) {
  if (category === "Bullet") return "▶";
  if (category === "Blitz") return "⚡";
  if (category === "Rapid") return "⏱";
  if (category === "Daily") return "☀";
  return "◷";
}

export function openTimeControlDialog(doc, storage, onChange) {
  let dlg = doc.querySelector("#time-control-dialog");
  if (dlg) dlg.remove();
  const el = (tag, text = "", cls = "") => {
    const n = doc.createElement(tag);
    n.textContent = text;
    if (cls) n.className = cls;
    return n;
  };
  let current = readSelectedTime(storage);
  dlg = el("dialog", "", "karo-sheet karo-time-sheet");
  dlg.id = "time-control-dialog";
  dlg.setAttribute("aria-labelledby", "time-sheet-title");

  const head = el("div", "", "karo-sheet-head");
  const closeBtn = el("button", "×", "karo-sheet-close");
  closeBtn.type = "button";
  closeBtn.setAttribute("aria-label", "Schließen");
  closeBtn.onclick = () => dlg.close();
  const title = el("h2", "Zeit wählen", "karo-sheet-title");
  title.id = "time-sheet-title";
  head.append(closeBtn, title, el("span", "", "karo-sheet-spacer"));
  dlg.append(head);

  const body = el("div", "", "karo-sheet-body");
  const renderOption = (opt) => {
    const b = el("button", opt.label, `karo-time-option${current.id === opt.id ? " is-active" : ""}`);
    b.type = "button";
    b.setAttribute("aria-pressed", String(current.id === opt.id));
    b.onclick = () => {
      current = { ...opt };
      saveSelectedTime(storage, current, doc);
      dlg.close();
      onChange?.(current);
    };
    return b;
  };

  for (const group of TIME_GROUPS) {
    const sec = el("div", "", "karo-time-group");
    const label = el("div", "", "karo-time-group-head");
    const icon = el("span", timeIconGlyph(group.options[0].category), "karo-time-cat-icon");
    icon.style.color = group.color;
    icon.setAttribute("aria-hidden", "true");
    label.append(icon, el("span", group.label, "karo-time-group-title"));
    if (group.hint) label.append(el("span", `(${group.hint})`, "karo-time-group-hint"));
    const grid = el("div", "", "karo-time-grid");
    for (const opt of group.options) grid.append(renderOption(opt));
    sec.append(label, grid);
    body.append(sec);
  }

  const more = el("details", "", "karo-time-more");
  const sum = el("summary", "Mehr Bedenkzeiten");
  more.append(sum);
  const extraGrid = el("div", "", "karo-time-grid");
  for (const opt of EXTRA_TIME_OPTIONS) extraGrid.append(renderOption(opt));
  more.append(extraGrid);

  const customForm = el("form", "", "karo-time-custom");
  const baseIn = el("input");
  baseIn.type = "number"; baseIn.min = "1"; baseIn.max = "180"; baseIn.value = "10";
  const incIn = el("input");
  incIn.type = "number"; incIn.min = "0"; incIn.max = "60"; incIn.value = "0";
  const baseLbl = el("label", "Minuten"); baseLbl.append(baseIn);
  const incLbl = el("label", "Inkrement (s)"); incLbl.append(incIn);
  const applyCustom = el("button", "Eigene Zeit übernehmen", "button button-secondary");
  applyCustom.type = "submit";
  customForm.append(baseLbl, incLbl, applyCustom);
  customForm.onsubmit = (e) => {
    e.preventDefault();
    const mins = Math.max(1, Math.min(180, Math.round(Number(baseIn.value) || 5)));
    const inc = Math.max(0, Math.min(60, Math.round(Number(incIn.value) || 0)));
    current = { id: "custom", label: inc > 0 ? `${mins}+${inc}` : `${mins} min`, baseSec: mins * 60, incSec: inc, category: "Custom" };
    saveSelectedTime(storage, current, doc);
    dlg.close();
    onChange?.(current);
  };
  more.append(customForm);
  body.append(more);
  dlg.append(body);

  dlg.addEventListener("click", (e) => {
    if (e.target === dlg) dlg.close();
  });
  dlg.addEventListener("close", () => dlg.remove());
  doc.body.append(dlg);
  dlg.showModal();
}
