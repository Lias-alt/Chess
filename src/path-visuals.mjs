/**
 * Pure geometry, dark studio media mapping, and SVG glowing path helpers
 * for Karo's Learning Path (Studio Academy) and Puzzle Path (Serpentine Route).
 */

export const PUZZLE_HERO_IMAGE = "/src/assets/images/puzzle_path_hero_1798844640010.jpg";

export const STUDIO_MEDIA = Object.freeze({
  homeHero: "/src/assets/images/studio_home_hero_1798893592372.jpg",
  playHero: "/src/assets/images/studio_play_hero_1798893593716.jpg",
  analysisHero: "/src/assets/images/studio_analysis_hero_1798893594626.jpg",
  profileHero: "/src/assets/images/studio_profile_hero_1798893595137.jpg",
  settingsHero: "/src/assets/images/studio_settings_hero_1798893594938.jpg",
  tournamentsCard: "/src/assets/images/studio_tournaments_card_1798893594686.jpg",
  puzzleHero: "/src/assets/images/puzzle_path_hero_1798844640010.jpg",
  openingsHero: "/src/assets/images/learn_openings_pieces_1798844639645.jpg",
  foundationsCard: "/src/assets/images/learn_foundations_knight_1798844637381.jpg",
  botsCard: "/src/assets/images/learn_tactics_rook_1798844638050.jpg",
  strategyCard: "/src/assets/images/learn_strategy_queen_1798844638837.jpg",
  endgamesCard: "/src/assets/images/learn_endgames_king_1798844639393.jpg",
  coachAvatar: "/src/assets/images/karo_coach_avatar_1798491945103.jpg",
  puzzleFork: "/src/assets/images/puzzle_stage_fork_1798894868986.jpg",
  puzzlePin: "/src/assets/images/puzzle_stage_pin_1798894870212.jpg",
  puzzleEndgameRook: "/src/assets/images/puzzle_stage_endgame_rook_1798894868946.jpg",
  puzzleSacrifice: "/src/assets/images/puzzle_stage_sacrifice_1798894869110.jpg",
  puzzleAttack: "/src/assets/images/puzzle_stage_attack_1798894870168.jpg",
  puzzleFinale: "/src/assets/images/puzzle_stage_finale_1798894871057.jpg",
  puzzleBookCover: "/src/assets/images/book_cover_puzzles_1798905353999.jpg",
  learnBookCover: "/src/assets/images/book_cover_learn_1798905353173.jpg",
});

export const PUZZLE_STAGE_THEMES = Object.freeze([
  { title: "Taktikmix zum Einstieg", subtitle: "Erste Schachmatts, Gabeln, Fesselungen und Verteidigung", image: STUDIO_MEDIA.foundationsCard, pos: "76% 42%" },
  { title: "Präzise Mattbilder", subtitle: "Entscheidende einzügige Mattmotive sicher erkennen", image: STUDIO_MEDIA.botsCard, pos: "76% 36%" },
  { title: "Gabeln & Doppelangriffe", subtitle: "Mit einem einzigen Zug zwei Ziele gleichzeitig bedrohen", image: STUDIO_MEDIA.puzzleFork, pos: "76% 42%" },
  { title: "Abschluss · Einfach", subtitle: "Zwei letzte Springergabeln vor dem nächsten Schwierigkeitsgrad", image: STUDIO_MEDIA.playHero, pos: "78% 48%", compact: true },
  { title: "Spieße & Abzugsschach", subtitle: "Verborgene Linien öffnen und wertvolle Figuren gewinnen", image: STUDIO_MEDIA.puzzlePin, pos: "76% 38%" },
  { title: "Matt in zwei Zügen", subtitle: "Die erste Antwort erzwingen und ruhig zum Matt schließen", image: STUDIO_MEDIA.puzzleEndgameRook, pos: "76% 44%" },
  { title: "Taktische Muster", subtitle: "Mattdrohungen und Gabeln flüssig miteinander verbinden", image: STUDIO_MEDIA.strategyCard, pos: "76% 38%" },
  { title: "Abschluss · Mittel", subtitle: "Zwei präzise Gabeln als Brücke in die Meisteretappen", image: STUDIO_MEDIA.analysisHero, pos: "78% 48%", compact: true },
  { title: "Kombinationen & Opfer", subtitle: "Überraschende Wendungen mit dreizügiger Konsequenz", image: STUDIO_MEDIA.puzzleSacrifice, pos: "74% 46%" },
  { title: "Königsangriff im Detail", subtitle: "Exakte Berechnung bis zum erzwungenen Matt in drei Zügen", image: STUDIO_MEDIA.puzzleAttack, pos: "76% 42%" },
  { title: "Großmeister-Finale", subtitle: "Die letzte Prüfung des gesamten Taktikpfads", image: STUDIO_MEDIA.puzzleFinale, pos: "76% 38%", finale: true },
]);

export function puzzleStageThemeFor(stageIndex) {
  return PUZZLE_STAGE_THEMES[stageIndex % PUZZLE_STAGE_THEMES.length];
}

export const STUDIO_WORLD_THEMES = Object.freeze({
  foundations: {
    id: "foundations",
    title: "Schach sicher spielen",
    subtitle: "Brett, Regeln & Sonderzüge",
    image: "/src/assets/images/learn_foundations_knight_1798844637381.jpg",
    accent: "#7e9e59",
    glow: "rgba(104, 138, 72, 0.34)",
    bg: "#101410",
    tile: "#7e9e59",
    tileDark: "#455e2e",
    icon: "♞",
  },
  tactics: {
    id: "tactics",
    title: "Taktik: Züge mit Wirkung",
    subtitle: "Gabel, Fesselung & Gegenangriff",
    image: "/src/assets/images/learn_tactics_rook_1798844638050.jpg",
    accent: "#658f54",
    glow: "rgba(86, 126, 68, 0.34)",
    bg: "#0f1410",
    tile: "#658f54",
    tileDark: "#37572c",
    icon: "♜",
  },
  strategy: {
    id: "strategy",
    title: "Strategie und gute Pläne",
    subtitle: "Zentrum, Linien & Struktur",
    image: "/src/assets/images/learn_strategy_queen_1798844638837.jpg",
    accent: "#90a85b",
    glow: "rgba(126, 152, 74, 0.32)",
    bg: "#121410",
    tile: "#90a85b",
    tileDark: "#536630",
    icon: "♛",
  },
  endgames: {
    id: "endgames",
    title: "Endspiele verstehen",
    subtitle: "Opposition, Türme & Mattführung",
    image: "/src/assets/images/learn_endgames_king_1798844639393.jpg",
    accent: "#648a72",
    glow: "rgba(88, 124, 100, 0.32)",
    bg: "#0f1412",
    tile: "#648a72",
    tileDark: "#365442",
    icon: "♚",
  },
  openings: {
    id: "openings",
    title: "Eröffnungen mit Ideen",
    subtitle: "Italienisch, Sizilianisch & Pläne",
    image: "/src/assets/images/learn_openings_pieces_1798844639645.jpg",
    accent: "#7c9455",
    glow: "rgba(110, 134, 70, 0.32)",
    bg: "#111410",
    tile: "#7c9455",
    tileDark: "#46592c",
    icon: "♝",
  },
});

export function worldThemeFor(courseId) {
  return STUDIO_WORLD_THEMES[courseId] ?? STUDIO_WORLD_THEMES.foundations;
}

export function computePuzzlePathNodes(puzzles, solvedIds = new Set()) {
  const list = Array.isArray(puzzles) ? puzzles : [];
  const nodes = [];
  let foundCurrent = false;
  for (let i = 0; i < list.length; i++) {
    const puzzle = list[i];
    const isSolved = solvedIds.has(puzzle.id);
    let state = "open";
    if (isSolved) {
      state = "solved";
    } else if (!foundCurrent) {
      state = "current";
      foundCurrent = true;
    }
    const t = i % 6;
    const xPct = [60, 44, 28, 38, 56, 70][t];
    nodes.push({ index: i + 1, puzzle, state, xPct, isCloudTier: false });
  }
  return { nodes, totalReal: list.length };
}

export function computeLearningPathWorlds(courses, lessonStepCountFn, progress) {
  let foundNext = false;
  const worlds = [];
  for (const course of courses) {
    const theme = worldThemeFor(course.id);
    const items = [];
    for (const chapter of course.chapters) {
      for (const lesson of chapter.lessons) {
        const done = lessonStepCountFn(lesson, progress);
        const completed = done >= lesson.steps.length;
        let state = "open";
        if (completed) {
          state = "completed";
        } else if (!foundNext) {
          state = "next";
          foundNext = true;
        }
        items.push({ course, lesson, done, total: lesson.steps.length, state });
      }
    }
    worlds.push({ course, theme, items });
  }
  return worlds;
}

/**
 * Compute smooth serpentine (boustrophedon) coordinates in a 1000-unit wide space.
 * Row 0 runs left→right, Row 1 runs right→left, etc. with gentle organic vertical wave.
 */
export function computeSerpentineCoords(count, cols = 4, { width = 1000, padX = 128, topY = 78, rowGap = 132 } = {}) {
  const safeCount = Math.max(0, count);
  const safeCols = Math.max(1, cols);
  const usableW = Math.max(1, width - padX * 2);
  const stepX = safeCols > 1 ? usableW / (safeCols - 1) : 0;
  const coords = [];
  for (let i = 0; i < safeCount; i++) {
    const row = Math.floor(i / safeCols);
    const rawCol = i % safeCols;
    const col = row % 2 === 0 ? rawCol : safeCols - 1 - rawCol;
    const x = safeCols === 1 ? width / 2 : padX + col * stepX;
    const wave = safeCols > 1 ? (rawCol % 2 === 0 ? -7 : 7) : 0;
    const y = topY + row * rowGap + wave;
    coords.push({ x, y, row, col, index: i });
  }
  const rows = Math.max(1, Math.ceil(safeCount / safeCols));
  return { coords, width, height: topY * 2 + (rows - 1) * rowGap };
}

/** Build an SVG path `d` attribute connecting points with smooth S-bends at row turns. */
export function buildSerpentinePathD(points) {
  if (!points.length) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (a.row !== b.row) {
      const turnDir = a.x >= 500 ? 1 : -1;
      const pull = 86 * turnDir;
      d += ` C ${(a.x + pull).toFixed(1)} ${a.y.toFixed(1)}, ${(b.x + pull).toFixed(1)} ${b.y.toFixed(1)}, ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
    } else {
      const mx = (a.x + b.x) / 2;
      d += ` C ${mx.toFixed(1)} ${a.y.toFixed(1)}, ${mx.toFixed(1)} ${b.y.toFixed(1)}, ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
    }
  }
  return d;
}

const SVG_NS = "http://www.w3.org/2000/svg";
let glowSvgCounter = 0;

function svgEl(doc, tag, attrs = {}) {
  const n = doc.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  return n;
}

/** Build the glowing serpentine SVG rail for the Puzzle Studio Path. */
export function buildGlowingPathSvg(doc, layout, activeCount = 0) {
  const uid = `karo-route-${++glowSvgCounter}`;
  const svg = svgEl(doc, "svg", {
    class: "karo-glow-route-svg",
    viewBox: `0 0 ${layout.width} ${layout.height}`,
    preserveAspectRatio: "none",
    "aria-hidden": "true",
    focusable: "false",
  });

  const defs = svgEl(doc, "defs");
  const grad = svgEl(doc, "linearGradient", { id: `${uid}-grad`, x1: "0%", y1: "0%", x2: "100%", y2: "100%" });
  grad.append(
    svgEl(doc, "stop", { offset: "0%", "stop-color": "#3c5929" }),
    svgEl(doc, "stop", { offset: "55%", "stop-color": "#658a48" }),
    svgEl(doc, "stop", { offset: "100%", "stop-color": "#9bb874" }),
  );
  const filter = svgEl(doc, "filter", { id: `${uid}-bloom`, x: "-20%", y: "-20%", width: "140%", height: "140%" });
  filter.append(
    svgEl(doc, "feGaussianBlur", { stdDeviation: "4.5", result: "blur" }),
  );
  const merge = svgEl(doc, "feMerge");
  merge.append(svgEl(doc, "feMergeNode", { in: "blur" }), svgEl(doc, "feMergeNode", { in: "SourceGraphic" }));
  filter.append(merge);
  defs.append(grad, filter);
  svg.append(defs);

  const fullD = buildSerpentinePathD(layout.coords);
  if (fullD) {
    svg.append(svgEl(doc, "path", {
      d: fullD,
      class: "karo-glow-route-base",
    }));
    svg.append(svgEl(doc, "path", {
      d: fullD,
      class: "karo-glow-route-dash",
    }));
  }

  const litCount = Math.min(layout.coords.length, Math.max(0, activeCount));
  if (litCount >= 2) {
    const litD = buildSerpentinePathD(layout.coords.slice(0, litCount));
    svg.append(svgEl(doc, "path", {
      d: litD,
      class: "karo-glow-route-halo",
      stroke: `url(#${uid}-grad)`,
    }));
    svg.append(svgEl(doc, "path", {
      d: litD,
      class: "karo-glow-route-lit",
      stroke: `url(#${uid}-grad)`,
      filter: `url(#${uid}-bloom)`,
    }));
  }

  return svg;
}
