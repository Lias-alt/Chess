/**
 * Reusable interactive 3D hardcover Book UI engine for Karo.
 * Supports:
 * - Closed embossed leather cover with drag-to-open (or click / Enter)
 * - Aged parchment two-page spread with central spine crease & silk ribbon bookmark
 * - True two-sided 3D turning leaf cloning live page content (including SVG boards)
 *   with dynamic lighting, cast spine shadows, and zero blank-flash snapping
 * - Drag-to-flip & outer-margin click turning while strictly excluding board/controls
 * - Minimal antique folio numerals with zero cluttered corner arrow buttons
 * - Responsive single-page mobile mode with Erklärung / Brett switcher
 */

import { clampSpreadIndex } from "./book-model.mjs";

const MOBILE_QUERY = "(max-width: 860px)";
const FLIP_MS = 560;
const FLIP_EASE = "cubic-bezier(0.28, 0.72, 0.22, 1)";

function el(doc, tag, text = "", className = "") {
  const node = doc.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function isInteractiveOrBoard(target) {
  if (!target || typeof target.closest !== "function") return false;
  return Boolean(
    target.closest("[data-book-no-flip]")
      || target.closest(".cm-chessboard")
      || target.closest(".karo-book-board-frame")
      || target.closest(".learning-board")
      || target.closest("button")
      || target.closest("a")
      || target.closest("input")
      || target.closest("select")
      || target.closest("textarea")
      || target.closest("form")
      || target.closest("label"),
  );
}

/**
 * Clone a parchment page element for use inside a temporary 3D turning leaf
 * or anchored hold-page. Strips duplicate IDs, tabIndex, and interactive events
 * while preserving real typography, framed plates, and rendered SVG chessboards.
 */
function clonePageSnapshot(sourcePage) {
  if (!sourcePage) return null;
  const clone = sourcePage.cloneNode(true);
  clone.removeAttribute("id");
  clone.setAttribute("aria-hidden", "true");
  clone.classList.add("is-snapshot");
  clone.style.pointerEvents = "none";

  clone.querySelectorAll("[id]").forEach((node) => node.removeAttribute("id"));
  clone.querySelectorAll("button, a, input, select, textarea, [tabindex]").forEach((ctrl) => {
    ctrl.setAttribute("tabindex", "-1");
    ctrl.setAttribute("disabled", "");
  });
  clone.querySelectorAll("img").forEach((img) => {
    img.draggable = false;
    img.loading = "eager";
  });
  return clone;
}

export function createBookController(doc, root, options) {
  const {
    volumeLabel = "Band I",
    title = "Das Buch",
    subtitle = "",
    coverImage = "",
    coverAlt = "",
    coverClass = "",
    coverHint = "Aufklappen oder nach links ziehen",
    getProgressText = () => "",
    getSpreads = () => [],
    getChapters = () => [],
    getNextSpreadIndex = () => 0,
    canAdvanceSpread = () => true,
    onRenderSpread = () => {},
    onBeforeLeave = () => {},
    onBookOpen = () => {},
    onBookClose = () => {},
    onFlipSound = () => {},
    getExtraToolbarButtons = () => [],
    getCoverActions = () => [],
    initialIndex = 0,
    initialOpen = false,
  } = options;

  let lockNoteTimer = null;

  function ensureClipDefs() {
    if (doc.getElementById("karo-book-wear-clips")) return;
    const ns = "http://www.w3.org/2000/svg";
    const svg = doc.createElementNS(ns, "svg");
    svg.setAttribute("id", "karo-book-wear-clips");
    svg.setAttribute("width", "0");
    svg.setAttribute("height", "0");
    svg.setAttribute("aria-hidden", "true");
    svg.style.cssText = "position:absolute;width:0;height:0;pointer-events:none;overflow:hidden";
    const defs = doc.createElementNS(ns, "defs");

    const rightPaths = [
      // 0: Subtle chewed top-right corner + tiny mid-right nibble
      "M 0,0 L 0.962,0 L 0.975,0.022 L 0.994,0.028 L 0.998,0.14 L 0.986,0.165 L 0.997,0.188 L 1,0.44 L 0.99,0.468 L 0.998,0.49 L 0.995,0.79 L 0.985,0.82 L 0.992,0.975 L 0.972,0.995 L 0.80,0.998 L 0.77,0.989 L 0.74,0.998 L 0,1 Z",
      // 1: Burned-away lower-right corner bite + gentle top wear
      "M 0,0 L 0.72,0.002 L 0.74,0.011 L 0.76,0.002 L 0.985,0.005 L 0.998,0.04 L 0.994,0.34 L 0.985,0.36 L 0.996,0.38 L 0.998,0.85 L 0.978,0.885 L 0.966,0.925 L 0.946,0.948 L 0.924,0.972 L 0.892,0.982 L 0.865,0.996 L 0.38,0.999 L 0.35,0.991 L 0.33,0.998 L 0,1 Z",
      // 2: Nibbled right margin notch + jagged top-right edge
      "M 0,0 L 0.88,0.003 L 0.90,0.014 L 0.92,0.004 L 0.982,0.012 L 0.996,0.032 L 0.992,0.28 L 0.974,0.305 L 0.976,0.325 L 0.993,0.348 L 0.998,0.62 L 0.987,0.648 L 0.997,0.672 L 0.993,0.968 L 0.975,0.992 L 0.64,0.997 L 0.615,0.988 L 0.59,0.998 L 0,1 Z",
      // 3: Torn upper-right ear + subtle bottom nibbles
      "M 0,0 L 0.92,0.002 L 0.94,0.022 L 0.965,0.030 L 0.982,0.056 L 0.997,0.072 L 0.994,0.52 L 0.984,0.545 L 0.995,0.57 L 0.997,0.945 L 0.978,0.978 L 0.955,0.994 L 0.72,0.998 L 0.695,0.986 L 0.672,0.995 L 0.24,0.998 L 0.21,0.990 L 0.19,0.998 L 0,1 Z",
      // 4: Deckled wavering right border + chewed bottom notch
      "M 0,0 L 0.978,0.003 L 0.996,0.018 L 0.992,0.22 L 0.984,0.25 L 0.995,0.29 L 0.990,0.48 L 0.981,0.51 L 0.994,0.54 L 0.990,0.74 L 0.982,0.78 L 0.994,0.82 L 0.988,0.972 L 0.964,0.994 L 0.84,0.997 L 0.818,0.978 L 0.794,0.984 L 0.772,0.996 L 0,1 Z",
      // 5: Two small edge bites (high & low) + worn corner
      "M 0,0 L 0.66,0.002 L 0.68,0.012 L 0.705,0.002 L 0.98,0.008 L 0.995,0.025 L 0.992,0.18 L 0.976,0.205 L 0.980,0.226 L 0.996,0.246 L 0.997,0.68 L 0.974,0.708 L 0.978,0.736 L 0.994,0.758 L 0.992,0.962 L 0.970,0.988 L 0.945,0.995 L 0,1 Z",
    ];

    const leftPaths = rightPaths.map((p) =>
      p.replace(/([0-9.]+),([0-9.]+)/g, (_, x, y) => `${(1 - Number(x)).toFixed(3)},${y}`),
    );

    rightPaths.forEach((d, idx) => {
      const cp = doc.createElementNS(ns, "clipPath");
      cp.setAttribute("id", `karo-wear-r-${idx}`);
      cp.setAttribute("clipPathUnits", "objectBoundingBox");
      const path = doc.createElementNS(ns, "path");
      path.setAttribute("d", d);
      cp.append(path);
      defs.append(cp);
    });
    leftPaths.forEach((d, idx) => {
      const cp = doc.createElementNS(ns, "clipPath");
      cp.setAttribute("id", `karo-wear-l-${idx}`);
      cp.setAttribute("clipPathUnits", "objectBoundingBox");
      const path = doc.createElementNS(ns, "path");
      path.setAttribute("d", d);
      cp.append(path);
      defs.append(cp);
    });
    svg.append(defs);
    doc.body?.append(svg);
  }
  ensureClipDefs();

  function notifyLockedNext() {
    if (!stageEl) return;
    const book = stageEl.querySelector(".karo-open-book");
    if (book) {
      book.classList.remove("is-locked-nudge");
      void book.offsetWidth;
      book.classList.add("is-locked-nudge");
      win?.setTimeout?.(() => book.classList.remove("is-locked-nudge"), 360);
    }
    const posEl = stageEl.querySelector(".karo-book-pager-pos");
    if (posEl) {
      const orig = posEl.dataset.origText || posEl.textContent;
      posEl.dataset.origText = orig;
      posEl.textContent = "Löse zuerst diesen Zug, um weiterzublättern.";
      posEl.classList.add("is-lock-msg");
      if (lockNoteTimer) win?.clearTimeout?.(lockNoteTimer);
      lockNoteTimer = win?.setTimeout?.(() => {
        posEl.textContent = orig;
        posEl.classList.remove("is-lock-msg");
      }, 2200) ?? null;
    }
  }

  let isOpen = Boolean(initialOpen);
  let isAnimating = false;
  let spreadIndex = clampSpreadIndex(initialIndex, getSpreads().length);
  let mobileSide = "right"; // "left" (Erklärung) | "right" (Brett)
  let currentHasBoard = false;
  let activeCleanupFns = [];
  let keydownHandler = null;
  let mediaHandler = null;
  let activeTimer = null;
  let stageEl = null;

  const win = doc.defaultView;
  const mobileMedia = win?.matchMedia?.(MOBILE_QUERY);

  const reducedMotion = () => {
    if (doc.documentElement?.dataset?.reducedMotion === "true") return true;
    return Boolean(win?.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
  };

  const clearTimer = () => {
    if (activeTimer !== null) {
      win?.clearTimeout?.(activeTimer);
      activeTimer = null;
    }
  };

  const clearSpreadListeners = () => {
    activeCleanupFns.forEach((fn) => { try { fn(); } catch {} });
    activeCleanupFns = [];
  };

  const teardownGlobal = () => {
    clearTimer();
    clearSpreadListeners();
    if (keydownHandler) {
      doc.removeEventListener("keydown", keydownHandler);
      keydownHandler = null;
    }
    if (mediaHandler && mobileMedia?.removeEventListener) {
      mobileMedia.removeEventListener("change", mediaHandler);
      mediaHandler = null;
    }
  };

  function renderClosed() {
    teardownGlobal();
    try { onBeforeLeave(); } catch {}
    isOpen = false;
    isAnimating = false;
    root.replaceChildren();

    const wrap = el(doc, "div", "", `karo-book-stage is-closed ${coverClass}`.trim());
    const pedestal = el(doc, "div", "", "karo-book-pedestal");

    const book = el(doc, "div", "", "karo-closed-book");
    book.setAttribute("role", "region");
    book.setAttribute("aria-label", `${title} – geschlossen`);

    const pageEdge = el(doc, "div", "", "karo-closed-pages");
    pageEdge.setAttribute("aria-hidden", "true");
    const ribbon = el(doc, "span", "", "karo-book-ribbon is-closed-ribbon");
    ribbon.setAttribute("aria-hidden", "true");
    const backBoard = el(doc, "div", "", "karo-closed-backboard");
    backBoard.setAttribute("aria-hidden", "true");

    const front = el(doc, "button", "", "karo-closed-cover");
    front.type = "button";
    front.setAttribute("aria-label", `${title} aufklappen`);

    const imgWrap = el(doc, "div", "", "karo-closed-cover-media");
    if (coverImage) {
      const img = doc.createElement("img");
      img.src = coverImage;
      img.alt = coverAlt;
      img.className = "karo-closed-cover-img";
      img.loading = "eager";
      img.decoding = "async";
      img.setAttribute("referrerpolicy", "no-referrer");
      img.draggable = false;
      img.onerror = () => img.remove();
      imgWrap.append(img);
    }
    const scrim = el(doc, "div", "", "karo-closed-cover-scrim");
    scrim.setAttribute("aria-hidden", "true");

    const spineSheen = el(doc, "div", "", "karo-closed-spine-sheen");
    spineSheen.setAttribute("aria-hidden", "true");

    const topPlate = el(doc, "div", "", "karo-closed-cover-top");
    topPlate.append(el(doc, "span", volumeLabel, "karo-closed-volume"));

    const bottomPlate = el(doc, "div", "", "karo-closed-cover-bottom");
    bottomPlate.append(
      el(doc, "h2", title, "karo-closed-title"),
      el(doc, "p", getProgressText() || subtitle, "karo-closed-progress"),
    );

    const dynamicShadow = el(doc, "div", "", "karo-closed-drag-shadow");
    dynamicShadow.setAttribute("aria-hidden", "true");

    front.append(imgWrap, scrim, spineSheen, topPlate, bottomPlate, dynamicShadow);

    const insidePeek = el(doc, "div", "", "karo-closed-peek");
    insidePeek.setAttribute("aria-hidden", "true");
    insidePeek.append(
      el(doc, "span", volumeLabel, "karo-closed-peek-vol"),
      el(doc, "p", title, "karo-closed-peek-title"),
      el(doc, "p", "Inhaltsverzeichnis", "karo-closed-peek-sub"),
    );

    book.append(backBoard, pageEdge, insidePeek, ribbon, front);
    pedestal.append(book);

    const hint = el(doc, "p", coverHint, "karo-book-open-hint");
    const actionsRow = el(doc, "div", "", "karo-book-cover-actions");
    const extras = getCoverActions({
      openAt: (targetIdx) => openAt(targetIdx),
      openNext: () => openAt(getNextSpreadIndex()),
      openToc: () => openAt(0),
    });
    extras.forEach((btn) => actionsRow.append(btn));

    wrap.append(pedestal, hint, actionsRow);
    root.append(wrap);
    stageEl = wrap;

    let dragging = false;
    let moved = false;
    let startX = 0;
    let lastX = 0;
    let lastAngle = 0;
    let dragStartTime = 0;

    const handlePointerDown = (e) => {
      if (isAnimating) return;
      if (e.button !== undefined && e.button !== 0) return;
      dragging = true;
      moved = false;
      startX = e.clientX;
      lastX = e.clientX;
      lastAngle = 0;
      dragStartTime = Date.now();
      front.style.transition = "none";
      front.setPointerCapture?.(e.pointerId);
    };

    const handlePointerMove = (e) => {
      if (!dragging) return;
      const dx = e.clientX - startX;
      lastX = e.clientX;
      if (Math.abs(dx) > 6) moved = true;
      if (!moved || reducedMotion()) return;
      const width = Math.max(220, front.getBoundingClientRect().width || 320);
      const progress = Math.max(0, Math.min(1, -dx / (width * 0.92)));
      const angle = -progress * 155;
      lastAngle = angle;
      front.style.transform = `rotateY(${angle.toFixed(1)}deg)`;
      dynamicShadow.style.opacity = String((0.1 + progress * 0.55).toFixed(2));
    };

    const finishDrag = (e) => {
      if (!dragging) return;
      dragging = false;
      try { front.releasePointerCapture?.(e.pointerId); } catch {}
      const elapsed = Math.max(1, Date.now() - dragStartTime);
      const velocity = (startX - lastX) / elapsed;
      if (!moved) {
        openAt(spreadIndex);
        return;
      }
      if (lastAngle <= -40 || velocity > 0.42) {
        openAt(spreadIndex, lastAngle);
      } else {
        front.style.transition = "transform 340ms cubic-bezier(0.22, 1, 0.36, 1)";
        front.style.transform = "rotateY(0deg)";
        dynamicShadow.style.opacity = "0";
        activeTimer = win?.setTimeout?.(() => {
          front.style.transition = "";
          front.style.transform = "";
        }, 350) ?? null;
      }
    };

    front.addEventListener("pointerdown", handlePointerDown);
    front.addEventListener("pointermove", handlePointerMove);
    front.addEventListener("pointerup", finishDrag);
    front.addEventListener("pointercancel", finishDrag);
    front.addEventListener("click", (e) => {
      if (e.detail === 0 && !isAnimating) openAt(spreadIndex);
    });
  }

  function openAt(targetIndex, startAngle = 0) {
    const spreads = getSpreads();
    const clamped = clampSpreadIndex(targetIndex, spreads.length);
    spreadIndex = clamped;
    const targetSpread = spreads[clamped];
    if (targetSpread?.hasBoard) mobileSide = "right";

    if (isOpen) {
      renderOpenSpread();
      return;
    }

    onFlipSound("open");
    if (reducedMotion() || !stageEl) {
      isOpen = true;
      onBookOpen(spreadIndex);
      renderOpenSpread();
      return;
    }

    const front = stageEl.querySelector(".karo-closed-cover");
    const book = stageEl.querySelector(".karo-closed-book");
    if (!front || !book) {
      isOpen = true;
      onBookOpen(spreadIndex);
      renderOpenSpread();
      return;
    }

    isAnimating = true;
    book.classList.add("is-opening");
    front.style.transition = "transform 520ms cubic-bezier(0.26, 0.82, 0.25, 1), opacity 220ms ease 310ms";
    if (startAngle < 0) front.style.transform = `rotateY(${startAngle.toFixed(1)}deg)`;
    void front.offsetWidth;
    front.style.transform = "rotateY(-170deg)";
    front.style.opacity = "0";

    clearTimer();
    activeTimer = win?.setTimeout?.(() => {
      isAnimating = false;
      isOpen = true;
      onBookOpen(spreadIndex);
      renderOpenSpread();
      const fresh = stageEl?.querySelector?.(".karo-open-book");
      if (fresh) {
        fresh.classList.add("is-entering-open");
        win?.setTimeout?.(() => fresh.classList.remove("is-entering-open"), 420);
      }
    }, 510) ?? null;
  }

  function closeBook() {
    if (!isOpen || isAnimating) return;
    onFlipSound("close");
    onBookClose();
    renderClosed();
  }

  /**
   * True two-sided 3D page turn:
   * - Clones the current spread's real DOM (left & right pages including SVG chessboards)
   * - Mounts the destination spread underneath immediately so the revealed side is real
   * - Holds the stationary side of the previous spread via a temporary snapshot overlay
   * - Rotates a real two-sided turning leaf containing [old moving page] on front and
   *   [new arriving page] on back, with dynamic spine cast shadow & curved lighting sheen.
   */
  function flipTo(targetIndex, direction = null, startAngle = 0) {
    const spreads = getSpreads();
    const clamped = clampSpreadIndex(targetIndex, spreads.length);
    if (clamped === spreadIndex && isOpen) return;
    if (isAnimating) return;

    const dir = direction ?? (clamped > spreadIndex ? "next" : "prev");
    const currentSpread = spreads[spreadIndex];
    const nextSpread = spreads[clamped];

    // Enforce sequential puzzle/lesson lock: cannot advance past an unsolved move
    if (dir === "next" && clamped === spreadIndex + 1 && isOpen && !canAdvanceSpread(currentSpread)) {
      notifyLockedNext();
      return;
    }

    onFlipSound("flip");
    spreadIndex = clamped;
    if (nextSpread?.hasBoard) mobileSide = "right";

    if (reducedMotion() || !stageEl) {
      renderOpenSpread();
      return;
    }

    const oldBookEl = stageEl.querySelector(".karo-open-book");
    if (!oldBookEl || mobileMedia?.matches) {
      renderOpenSpread();
      if (mobileMedia?.matches && stageEl) {
        const inner = stageEl.querySelector(".karo-open-book");
        inner?.classList.add(dir === "next" ? "is-mobile-enter-next" : "is-mobile-enter-prev");
      }
      return;
    }

    // 1. Capture live snapshots of the outgoing spread before tearing down its board
    const oldLeftSnap = clonePageSnapshot(oldBookEl.querySelector(".karo-book-page-left"));
    const oldRightSnap = clonePageSnapshot(oldBookEl.querySelector(".karo-book-page-right"));

    // 2. Mount the live destination spread underneath immediately
    isAnimating = true;
    renderOpenSpread();
    const freshBook = stageEl?.querySelector?.(".karo-open-book");
    if (!freshBook) { isAnimating = false; return; }
    freshBook.classList.add("is-flipping");

    // 3. Snapshot the arriving inner page from the freshly rendered spread
    const newLeftSnap = clonePageSnapshot(freshBook.querySelector(".karo-book-page-left"));
    const newRightSnap = clonePageSnapshot(freshBook.querySelector(".karo-book-page-right"));

    // 4. Anchor the non-moving half of the outgoing spread until the leaf lands on it
    const holdOverlay = el(doc, "div", "", `karo-book-hold-page is-${dir === "next" ? "left" : "right"}`);
    holdOverlay.setAttribute("aria-hidden", "true");
    const holdContent = dir === "next" ? oldLeftSnap : oldRightSnap;
    if (holdContent) holdOverlay.append(holdContent);

    // 5. Cast shadow falling on the newly uncovered page underneath
    const underShade = el(doc, "div", "", `karo-book-under-shade is-${dir}`);
    underShade.setAttribute("aria-hidden", "true");

    // 6. Real two-sided 3D turning leaf carrying real content on both faces
    const leaf = el(doc, "div", "", `karo-book-turning-leaf is-${dir}`);
    leaf.setAttribute("aria-hidden", "true");

    const leafFront = el(doc, "div", "", "karo-turning-face is-front");
    const frontContent = dir === "next" ? oldRightSnap : oldLeftSnap;
    if (frontContent) leafFront.append(frontContent);
    const frontSheen = el(doc, "div", "", "karo-turning-sheen is-front");
    leafFront.append(frontSheen);

    const leafBack = el(doc, "div", "", "karo-turning-face is-back");
    const backContent = dir === "next" ? newLeftSnap : newRightSnap;
    if (backContent) leafBack.append(backContent);
    const backSheen = el(doc, "div", "", "karo-turning-sheen is-back");
    leafBack.append(backSheen);

    leaf.append(leafFront, leafBack);
    freshBook.append(holdOverlay, underShade, leaf);

    const initAngle = dir === "next"
      ? Math.min(0, Math.max(-175, startAngle))
      : Math.max(0, Math.min(175, startAngle));
    const endAngle = dir === "next" ? -180 : 180;
    const remainRatio = Math.max(0.32, Math.abs(endAngle - initAngle) / 180);
    const animMs = Math.round(FLIP_MS * remainRatio);

    // Initial state (no transition)
    leaf.style.transition = "none";
    leaf.style.transform = `rotateY(${initAngle.toFixed(1)}deg)`;
    underShade.style.transition = "none";
    underShade.style.opacity = String((0.55 * (1 - Math.abs(initAngle) / 180)).toFixed(2));
    frontSheen.style.transition = "none";
    backSheen.style.transition = "none";

    // Commit frame & launch smooth physical flip
    void leaf.offsetWidth;
    leaf.style.transition = `transform ${animMs}ms ${FLIP_EASE}`;
    leaf.style.transform = `rotateY(${endAngle}deg)`;
    underShade.style.transition = `opacity ${animMs}ms ease-out`;
    underShade.style.opacity = "0";
    frontSheen.style.transition = `opacity ${Math.round(animMs * 0.55)}ms ease-in`;
    frontSheen.style.opacity = "1";
    backSheen.style.transition = `opacity ${Math.round(animMs * 0.55)}ms ease-out ${Math.round(animMs * 0.35)}ms`;
    backSheen.style.opacity = "0";

    clearTimer();
    activeTimer = win?.setTimeout?.(() => {
      leaf.remove();
      holdOverlay.remove();
      underShade.remove();
      freshBook.classList.remove("is-flipping");
      isAnimating = false;
    }, animMs + 24) ?? null;
  }

  function renderOpenSpread() {
    teardownGlobal();
    try { onBeforeLeave(); } catch {}

    const spreads = getSpreads();
    const chapters = getChapters();
    spreadIndex = clampSpreadIndex(spreadIndex, spreads.length);
    const spread = spreads[spreadIndex];
    if (!spread) { renderClosed(); return; }
    const isMobile = Boolean(mobileMedia?.matches);
    currentHasBoard = Boolean(spread.hasBoard);

    root.replaceChildren();
    const stage = el(doc, "div", "", `karo-book-stage is-open ${coverClass}`.trim());
    stageEl = stage;

    // 1. Minimal serene single-row book toolbar (only essential controls)
    const toolbar = el(doc, "div", "", "karo-book-toolbar");
    toolbar.setAttribute("role", "toolbar");
    toolbar.setAttribute("aria-label", `${title} Steuerung`);

    const leftTools = el(doc, "div", "", "karo-book-toolbar-group");
    const closeBtn = el(doc, "button", "Schließen", "button button-secondary karo-book-tool-btn");
    closeBtn.type = "button";
    closeBtn.onclick = closeBook;

    const chapterSelect = doc.createElement("select");
    chapterSelect.className = "karo-book-chapter-select";
    chapterSelect.setAttribute("aria-label", "Kapitel oder Inhaltsverzeichnis");
    const tocOpt = doc.createElement("option");
    tocOpt.value = "0";
    tocOpt.textContent = "Inhaltsverzeichnis";
    chapterSelect.append(tocOpt);
    chapters.forEach((ch, idx) => {
      const opt = doc.createElement("option");
      opt.value = String(ch.openerIndex);
      opt.textContent = `Kap. ${idx + 1}: ${ch.title}`;
      chapterSelect.append(opt);
    });
    chapterSelect.value = spread.chapterIndex >= 0 ? String(chapters[spread.chapterIndex]?.openerIndex ?? 0) : "0";
    chapterSelect.onchange = () => flipTo(Number(chapterSelect.value));

    leftTools.append(closeBtn, chapterSelect);

    const rightTools = el(doc, "div", "", "karo-book-toolbar-group");
    const extras = getExtraToolbarButtons({
      spread,
      spreadIndex,
      flipTo,
      closeBook,
      refresh: () => renderOpenSpread(),
    });
    extras.forEach((btn) => rightTools.append(btn));

    toolbar.append(leftTools, rightTools);
    stage.append(toolbar);

    // Mobile single-page switcher for interactive board spreads
    if (isMobile && currentHasBoard) {
      const switcher = el(doc, "div", "", "karo-book-mobile-switch");
      switcher.setAttribute("role", "tablist");
      switcher.setAttribute("aria-label", "Buchseite wählen");
      const explainTab = el(doc, "button", "Erklärung & Hinweise", "karo-book-mobile-tab");
      explainTab.type = "button";
      explainTab.setAttribute("role", "tab");
      explainTab.setAttribute("aria-selected", String(mobileSide === "left"));
      explainTab.classList.toggle("is-active", mobileSide === "left");
      explainTab.onclick = () => { mobileSide = "left"; updateMobileSide(); };

      const boardTab = el(doc, "button", "Brett spielen", "karo-book-mobile-tab");
      boardTab.type = "button";
      boardTab.setAttribute("role", "tab");
      boardTab.setAttribute("aria-selected", String(mobileSide === "right"));
      boardTab.classList.toggle("is-active", mobileSide === "right");
      boardTab.onclick = () => { mobileSide = "right"; updateMobileSide(); };

      switcher.append(explainTab, boardTab);
      stage.append(switcher);
    }

    // 2. Open Aged Hardcover Book Frame (unique wear/burn/nibbled edge per spread!)
    const canGoNext = spreadIndex < spreads.length - 1 && canAdvanceSpread(spread);
    const leftWear = (spreadIndex * 5 + 1) % 6;
    const rightWear = (spreadIndex * 7 + (spread.chapterIndex + 3)) % 6;

    const bookWrap = el(doc, "div", "", "karo-open-book-shell");
    const book = el(doc, "article", "", "karo-open-book");
    book.setAttribute("aria-label", `${title} · Doppelseite ${spread.pageLeft}–${spread.pageRight}`);
    book.dataset.spreadType = spread.type;
    book.dataset.spreadIndex = String(spreadIndex);
    book.dataset.nextLocked = String(spreadIndex < spreads.length - 1 && !canGoNext);
    if (isMobile) book.classList.add("is-mobile");

    // Silk ribbon bookmark peeking down top center spine
    const ribbon = el(doc, "button", "", "karo-book-ribbon is-open-ribbon");
    ribbon.type = "button";
    ribbon.title = "Zur nächsten offenen Aufgabe springen";
    ribbon.setAttribute("aria-label", "Lesezeichen: Zur nächsten offenen Aufgabe");
    ribbon.onclick = () => flipTo(getNextSpreadIndex());

    const gutter = el(doc, "div", "", "karo-book-gutter");
    gutter.setAttribute("aria-hidden", "true");

    // Left aged parchment page (unique torn/burned wear variant)
    const leftPage = el(doc, "section", "", "karo-book-page karo-book-page-left");
    leftPage.dataset.wear = String(leftWear);
    if (spreadIndex > 0) leftPage.classList.add("can-flip-prev");
    const leftHead = el(doc, "header", "", "karo-book-running-head");
    leftHead.append(el(doc, "span", spread.runningLeft || title));
    const leftBody = el(doc, "div", "", "karo-book-page-body");
    const leftFoot = el(doc, "footer", "", "karo-book-folio-foot");
    leftFoot.append(el(doc, "span", `— ${spread.pageLeft} —`, "karo-book-folio-num"));
    leftPage.append(leftHead, leftBody, leftFoot);

    // Right aged parchment page (unique torn/burned wear variant)
    const rightPage = el(doc, "section", "", "karo-book-page karo-book-page-right");
    rightPage.dataset.wear = String(rightWear);
    if (canGoNext) rightPage.classList.add("can-flip-next");
    const rightHead = el(doc, "header", "", "karo-book-running-head is-right");
    rightHead.append(el(doc, "span", spread.runningRight || ""));
    const rightBody = el(doc, "div", "", "karo-book-page-body");
    const rightFoot = el(doc, "footer", "", "karo-book-folio-foot is-right");
    rightFoot.append(el(doc, "span", `— ${spread.pageRight} —`, "karo-book-folio-num"));
    rightPage.append(rightHead, rightBody, rightFoot);

    book.append(leftPage, rightPage, gutter, ribbon);
    bookWrap.append(book);
    stage.append(bookWrap);

    // 3. Minimal quiet footer navigation beneath book (no heavy buttons)
    const pager = el(doc, "nav", "", "karo-book-pager");
    pager.setAttribute("aria-label", "Seitennavigation");

    const prevBtn = el(doc, "button", "Zurück", "karo-book-pager-link");
    prevBtn.type = "button";
    prevBtn.disabled = spreadIndex <= 0;
    prevBtn.onclick = () => flipTo(spreadIndex - 1, "prev");

    const posText = el(
      doc,
      "span",
      `Seite ${spread.pageLeft}–${spread.pageRight}  ·  ${spreadIndex + 1} / ${spreads.length}`,
      "karo-book-pager-pos",
    );

    const nextBtn = el(doc, "button", canGoNext || spreadIndex >= spreads.length - 1 ? "Weiter" : "Weiter (gesperrt)", "karo-book-pager-link");
    nextBtn.type = "button";
    nextBtn.disabled = spreadIndex >= spreads.length - 1;
    nextBtn.setAttribute("aria-disabled", String(!canGoNext));
    if (!canGoNext && spreadIndex < spreads.length - 1) nextBtn.classList.add("is-locked");
    nextBtn.onclick = () => flipTo(spreadIndex + 1, "next");

    pager.append(prevBtn, posText, nextBtn);
    stage.append(pager);

    root.append(stage);

    function updateMobileSide() {
      if (!isMobile || !currentHasBoard) {
        leftPage.hidden = false;
        rightPage.hidden = false;
        return;
      }
      leftPage.hidden = mobileSide !== "left";
      rightPage.hidden = mobileSide !== "right";
      const tabs = stage.querySelectorAll(".karo-book-mobile-tab");
      if (tabs[0]) {
        tabs[0].classList.toggle("is-active", mobileSide === "left");
        tabs[0].setAttribute("aria-selected", String(mobileSide === "left"));
      }
      if (tabs[1]) {
        tabs[1].classList.toggle("is-active", mobileSide === "right");
        tabs[1].setAttribute("aria-selected", String(mobileSide === "right"));
      }
    }
    updateMobileSide();

    // Render adapter content directly into leftBody & rightBody
    onRenderSpread({
      spread,
      spreadIndex,
      leftPage,
      rightPage,
      leftBody,
      rightBody,
      isMobile,
      setMobileSide: (side) => { mobileSide = side; updateMobileSide(); },
      flipTo,
      closeBook,
      refresh: () => renderOpenSpread(),
    });

    // Prevent native image dragging inside the book so blue selection never appears
    book.querySelectorAll("img").forEach((img) => { img.draggable = false; });

    // Natural drag-to-flip & outer-margin click turning across non-board surfaces
    let pDown = false;
    let pStartX = 0;
    let pStartY = 0;
    let pLastX = 0;
    let pDelta = 0;
    let pDir = null;
    let pTime = 0;
    let dragLeaf = null;
    let dragShade = null;
    let dragAngle = 0;

    const cleanupDragLeaf = () => {
      dragLeaf?.remove(); dragLeaf = null;
      dragShade?.remove(); dragShade = null;
      book.classList.remove("is-dragging-page");
    };

    const onPointerDown = (e) => {
      if (isAnimating || (e.button !== undefined && e.button !== 0)) return;
      if (isInteractiveOrBoard(e.target)) return;
      pDown = true;
      pStartX = e.clientX;
      pLastX = e.clientX;
      pStartY = e.clientY;
      pDelta = 0;
      pDir = null;
      dragAngle = 0;
      pTime = Date.now();
    };

    const onPointerMove = (e) => {
      if (!pDown) return;
      const dx = e.clientX - pStartX;
      const dy = e.clientY - pStartY;
      pLastX = e.clientX;

      if (!pDir && Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 10) {
        pDown = false;
        cleanupDragLeaf();
        return;
      }
      if (!pDir && Math.abs(dx) > 12) {
        const candidateDir = dx < 0 ? "next" : "prev";
        if ((candidateDir === "next" && spreadIndex >= spreads.length - 1)
          || (candidateDir === "prev" && spreadIndex <= 0)) {
          return;
        }
        if (candidateDir === "next" && !canAdvanceSpread(spread)) {
          pDown = false;
          notifyLockedNext();
          return;
        }
        pDir = candidateDir;
        book.classList.add("is-dragging-page");
        if (!reducedMotion() && !isMobile) {
          dragLeaf = el(doc, "div", "", `karo-book-turning-leaf is-${pDir} is-dragging`);
          dragLeaf.setAttribute("aria-hidden", "true");
          const frontFace = el(doc, "div", "", "karo-turning-face is-front");
          const snap = clonePageSnapshot(pDir === "next" ? rightPage : leftPage);
          if (snap) frontFace.append(snap);
          frontFace.append(el(doc, "div", "", "karo-turning-sheen is-front"));

          const backFace = el(doc, "div", "", "karo-turning-face is-back is-vellum-blank");
          dragLeaf.append(frontFace, backFace);

          dragShade = el(doc, "div", "", `karo-book-under-shade is-${pDir} is-dragging`);
          dragShade.setAttribute("aria-hidden", "true");
          book.append(dragShade, dragLeaf);
        }
      }
      if (!pDir) return;
      pDelta = dx;
      if (dragLeaf && dragShade) {
        const pageW = Math.max(240, book.getBoundingClientRect().width / 2);
        const pct = Math.max(0, Math.min(1, (pDir === "next" ? -dx : dx) / pageW));
        dragAngle = pDir === "next" ? -pct * 165 : pct * 165;
        dragLeaf.style.transform = `rotateY(${dragAngle.toFixed(1)}deg)`;
        dragShade.style.opacity = String((pct * 0.5).toFixed(2));
      }
    };

    const onPointerUp = (e) => {
      if (!pDown) return;
      const activeDir = pDir;
      const dx = pDelta;
      const currentAngle = dragAngle;
      const elapsed = Math.max(1, Date.now() - pTime);
      const velocity = Math.abs(pLastX - pStartX) / elapsed;
      pDown = false;
      pDir = null;
      dragAngle = 0;

      // Short clean click near outer left/right margin turns the page naturally
      if (!activeDir && !isMobile && Math.abs(e.clientX - pStartX) < 10 && Math.abs(e.clientY - pStartY) < 10) {
        const rect = book.getBoundingClientRect();
        const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
        if (relX >= 0.78 && spreadIndex < spreads.length - 1) {
          cleanupDragLeaf();
          flipTo(spreadIndex + 1, "next");
          return;
        }
        if (relX <= 0.22 && spreadIndex > 0) {
          cleanupDragLeaf();
          flipTo(spreadIndex - 1, "prev");
          return;
        }
        cleanupDragLeaf();
        return;
      }

      if (!activeDir) {
        cleanupDragLeaf();
        return;
      }

      const shouldCommit = (activeDir === "next" && (dx < -58 || (dx < -20 && velocity > 0.36)))
        || (activeDir === "prev" && (dx > 58 || (dx > 20 && velocity > 0.36)));

      if (shouldCommit) {
        const target = activeDir === "next" ? spreadIndex + 1 : spreadIndex - 1;
        cleanupDragLeaf();
        flipTo(target, activeDir, currentAngle);
      } else if (dragLeaf) {
        const leafToReset = dragLeaf;
        const shadeToReset = dragShade;
        dragLeaf = null;
        dragShade = null;
        leafToReset.style.transition = "transform 280ms cubic-bezier(0.22, 1, 0.36, 1)";
        leafToReset.style.transform = "rotateY(0deg)";
        if (shadeToReset) {
          shadeToReset.style.transition = "opacity 260ms ease";
          shadeToReset.style.opacity = "0";
        }
        win?.setTimeout?.(() => {
          leafToReset.remove();
          shadeToReset?.remove();
          book.classList.remove("is-dragging-page");
        }, 290);
      } else {
        cleanupDragLeaf();
      }
    };

    book.addEventListener("pointerdown", onPointerDown);
    book.addEventListener("pointermove", onPointerMove);
    book.addEventListener("pointerup", onPointerUp);
    book.addEventListener("pointercancel", onPointerUp);
    activeCleanupFns.push(() => {
      book.removeEventListener("pointerdown", onPointerDown);
      book.removeEventListener("pointermove", onPointerMove);
      book.removeEventListener("pointerup", onPointerUp);
      book.removeEventListener("pointercancel", onPointerUp);
      cleanupDragLeaf();
    });

    // Keyboard page turning (ignores inputs/selects/board focus)
    keydownHandler = (e) => {
      if (!isOpen || !root.isConnected || root.closest("[hidden]")) return;
      const tag = e.target?.tagName?.toLowerCase?.() || "";
      if (["input", "select", "textarea"].includes(tag)) return;
      if (e.target?.closest?.(".cm-chessboard")) return;
      if (e.key === "ArrowRight" && spreadIndex < spreads.length - 1) {
        e.preventDefault();
        flipTo(spreadIndex + 1, "next");
      } else if (e.key === "ArrowLeft" && spreadIndex > 0) {
        e.preventDefault();
        flipTo(spreadIndex - 1, "prev");
      } else if (e.key === "Escape") {
        e.preventDefault();
        closeBook();
      }
    };
    doc.addEventListener("keydown", keydownHandler);

    mediaHandler = () => { if (isOpen) renderOpenSpread(); };
    mobileMedia?.addEventListener?.("change", mediaHandler);
  }

  if (isOpen) renderOpenSpread();
  else renderClosed();

  return {
    openAt,
    closeBook,
    flipTo,
    refresh: () => { if (isOpen) renderOpenSpread(); else renderClosed(); },
    setSpreadIndex: (idx) => { spreadIndex = clampSpreadIndex(idx, getSpreads().length); },
    getState: () => ({ isOpen, spreadIndex }),
    destroy: () => { teardownGlobal(); try { onBeforeLeave(); } catch {} },
  };
}
