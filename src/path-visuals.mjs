/**
 * Pure geometry and state helpers for Karo's isometric Puzzle Path
 * (meadow -> cabin -> pond -> wooden/stone stepping stones -> clouds)
 * and Learning Path (themed isometric diamond tiles).
 */

export function computePuzzlePathNodes(puzzles, solvedIds = new Set()) {
  const list = Array.isArray(puzzles) ? puzzles : [];
  // Append upcoming cloud-tier preview slots so the path visibly climbs into the sky
  const cloudCount = 8;
  const totalSlots = list.length + cloudCount;
  const nodes = [];
  let foundCurrent = false;
  for (let i = 0; i < totalSlots; i++) {
    const puzzle = list[i] ?? null;
    const isSolved = puzzle ? solvedIds.has(puzzle.id) : false;
    let state = "cloud";
    if (puzzle) {
      if (isSolved) {
        state = "solved";
      } else if (!foundCurrent) {
        state = "current";
        foundCurrent = true;
      } else {
        state = "open";
      }
    }
    // Winding isometric zig-zag from bottom-right up to top-center
    const t = i % 6;
    const xPct = [60, 44, 28, 38, 56, 70][t];
    nodes.push({
      index: i + 1,
      puzzle,
      state,
      xPct,
      isCloudTier: !puzzle || i >= Math.max(list.length - 1, 8),
    });
  }
  return { nodes, totalReal: list.length };
}

const WORLD_THEMES = {
  foundations: { id: "foundations", title: "Lerne zu spielen", tile: "#12b8a6", tileDark: "#0c8577", bg: "#0f2d2a", icon: "♙" },
  tactics: { id: "tactics", title: "Taktik", tile: "#f08532", tileDark: "#b55d17", bg: "#2f2014", icon: "⚔" },
  strategy: { id: "strategy", title: "Strategie", tile: "#d45542", tileDark: "#963325", bg: "#2d1a18", icon: "♛" },
  endgames: { id: "endgames", title: "Endspiele", tile: "#4f7de8", tileDark: "#3054ab", bg: "#171e35", icon: "♜" },
  openings: { id: "openings", title: "Eröffnungen", tile: "#8e5de6", tileDark: "#6036ad", bg: "#211635", icon: "♞" },
};

export function worldThemeFor(courseId) {
  return WORLD_THEMES[courseId] ?? WORLD_THEMES.foundations;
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

const SVG_NS = "http://www.w3.org/2000/svg";
function svgEl(doc, tag, attrs = {}) {
  const n = doc.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  return n;
}

/** Decorative isometric meadow scenery (cabin, pond, bench, pine trees, grass tiles) */
export function buildMeadowScenerySvg(doc, heightPx = 1180) {
  const svg = svgEl(doc, "svg", {
    class: "karo-path-scenery",
    viewBox: `0 0 420 ${heightPx}`,
    preserveAspectRatio: "xMidYMax slice",
    "aria-hidden": "true",
  });

  const defs = svgEl(doc, "defs");
  const skyGrad = svgEl(doc, "linearGradient", { id: "karoSkyGrad", x1: "0", y1: "0", x2: "0", y2: "1" });
  skyGrad.append(
    svgEl(doc, "stop", { offset: "0%", "stop-color": "#6ea0cc" }),
    svgEl(doc, "stop", { offset: "34%", "stop-color": "#94b5cb" }),
    svgEl(doc, "stop", { offset: "58%", "stop-color": "#909d97" }),
    svgEl(doc, "stop", { offset: "66%", "stop-color": "#537541" }),
    svgEl(doc, "stop", { offset: "100%", "stop-color": "#3f6930" }),
  );
  defs.append(skyGrad);
  svg.append(defs);

  // Full background sky -> meadow gradient
  svg.append(svgEl(doc, "rect", { x: 0, y: 0, width: 420, height: heightPx, fill: "url(#karoSkyGrad)" }));

  // Subtle checkerboard ground facets on lower meadow
  const meadowTop = heightPx * 0.56;
  for (let row = 0; row < 12; row++) {
    for (let col = 0; col < 7; col++) {
      if ((row + col) % 2 === 0) continue;
      const cx = col * 72 - 18;
      const cy = meadowTop + row * 48;
      svg.append(svgEl(doc, "polygon", {
        points: `${cx},${cy - 22} ${cx + 36},${cy} ${cx},${cy + 22} ${cx - 36},${cy}`,
        fill: "#4a7536",
        opacity: "0.32",
      }));
    }
  }

  // Subtle checker sky pattern behind clouds
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 7; col++) {
      if ((row + col) % 2 === 0) continue;
      const cx = col * 72 - 12;
      const cy = row * 56 + 20;
      svg.append(svgEl(doc, "polygon", {
        points: `${cx},${cy - 26} ${cx + 36},${cy} ${cx},${cy + 26} ${cx - 36},${cy}`,
        fill: "#ffffff",
        opacity: "0.08",
      }));
    }
  }

  // Pond with lily pads (right side, lower-mid meadow)
  const pondY = heightPx - 365;
  svg.append(
    svgEl(doc, "ellipse", { cx: 366, cy: pondY, rx: 56, ry: 30, fill: "#386f8c" }),
    svgEl(doc, "ellipse", { cx: 363, cy: pondY - 3, rx: 47, ry: 23, fill: "#4e97bd" }),
    svgEl(doc, "ellipse", { cx: 352, cy: pondY + 5, rx: 10, ry: 5.5, fill: "#5ca04c" }),
    svgEl(doc, "ellipse", { cx: 378, cy: pondY - 7, rx: 8.5, ry: 4.5, fill: "#69b055" }),
    svgEl(doc, "circle", { cx: 352, cy: pondY + 4, r: 2.8, fill: "#f2bfd2" }),
    svgEl(doc, "circle", { cx: 378, cy: pondY - 8, r: 2.3, fill: "#f2bfd2" }),
  );

  // Wooden bench with tiny chessboard (left side, lower meadow)
  const benchY = heightPx - 285;
  const bench = svgEl(doc, "g", { transform: `translate(10, ${benchY}) scale(0.92)` });
  bench.append(
    svgEl(doc, "polygon", { points: "0,24 58,-6 88,10 30,40", fill: "#6e4628" }),
    svgEl(doc, "polygon", { points: "4,14 62,-16 70,-11 12,19", fill: "#9c683d" }),
    svgEl(doc, "polygon", { points: "12,26 42,10 64,22 34,38", fill: "#7d5130" }),
    // Tiny chessboard on bench
    svgEl(doc, "polygon", { points: "22,22 38,14 52,21 36,29", fill: "#eeeed2" }),
    svgEl(doc, "polygon", { points: "30,18 38,14 45,17.5 37,21.5", fill: "#769656" }),
    svgEl(doc, "polygon", { points: "29,25.5 37,21.5 44,25 36,29", fill: "#769656" }),
    // Legs
    svgEl(doc, "rect", { x: 10, y: 31, width: 5, height: 14, fill: "#4e311a" }),
    svgEl(doc, "rect", { x: 46, y: 23, width: 5, height: 14, fill: "#4e311a" }),
  );
  svg.append(bench);

  // Cozy wooden cabin (right side, bottom)
  const cabinY = heightPx - 205;
  const cabin = svgEl(doc, "g", { transform: `translate(256, ${cabinY})` });
  cabin.append(
    // Shadow
    svgEl(doc, "ellipse", { cx: 68, cy: 112, rx: 64, ry: 22, fill: "#28461e", opacity: "0.45" }),
    // Left wall (wood planks)
    svgEl(doc, "polygon", { points: "14,50 68,78 68,120 14,92", fill: "#8d5b34" }),
    svgEl(doc, "polygon", { points: "14,62 68,90 68,94 14,66", fill: "#6e4324" }),
    svgEl(doc, "polygon", { points: "14,76 68,104 68,108 14,80", fill: "#6e4324" }),
    // Right wall
    svgEl(doc, "polygon", { points: "68,78 122,50 122,92 68,120", fill: "#6e4425" }),
    // Door
    svgEl(doc, "polygon", { points: "30,78 46,86 46,108 30,100", fill: "#3e2311" }),
    svgEl(doc, "circle", { cx: 42, cy: 96, r: 2, fill: "#f0c419" }),
    // Warm lit window
    svgEl(doc, "polygon", { points: "84,78 104,68 104,86 84,96", fill: "#f5c55d" }),
    svgEl(doc, "polygon", { points: "93,73 95,72 95,90 93,91", fill: "#6e4425" }),
    // Pitched roof
    svgEl(doc, "polygon", { points: "6,50 68,10 130,50 68,82", fill: "#5a361d" }),
    svgEl(doc, "polygon", { points: "6,50 68,10 68,38", fill: "#6e4324" }),
    svgEl(doc, "polygon", { points: "68,10 130,50 68,38", fill: "#4a2c16" }),
    // Chimney
    svgEl(doc, "polygon", { points: "86,10 100,4 100,26 86,32", fill: "#7d7973" }),
    svgEl(doc, "circle", { cx: 95, cy: -2, r: 6, fill: "#e8e6e1", opacity: "0.7" }),
  );
  svg.append(cabin);

  // Stylised trees along the meadow banks
  const drawTree = (x, y, scale = 1, conifer = false) => {
    const g = svgEl(doc, "g", { transform: `translate(${x}, ${y}) scale(${scale})` });
    g.append(svgEl(doc, "ellipse", { cx: 0, cy: 36, rx: 22, ry: 9, fill: "#28461e", opacity: "0.35" }));
    g.append(svgEl(doc, "rect", { x: -5, y: 12, width: 10, height: 24, rx: 3, fill: "#6e4628" }));
    if (conifer) {
      g.append(
        svgEl(doc, "polygon", { points: "0,-34 24,6 -24,6", fill: "#2f6b2e" }),
        svgEl(doc, "polygon", { points: "0,-20 28,18 -28,18", fill: "#3c8038" }),
      );
    } else {
      g.append(
        svgEl(doc, "circle", { cx: -12, cy: -4, r: 18, fill: "#3d7a31" }),
        svgEl(doc, "circle", { cx: 12, cy: -2, r: 17, fill: "#346a29" }),
        svgEl(doc, "circle", { cx: 0, cy: -14, r: 22, fill: "#529b3e" }),
      );
    }
    svg.append(g);
  };
  drawTree(56, heightPx - 410, 1.05, false);
  drawTree(34, heightPx - 110, 0.9, true);
  drawTree(205, heightPx - 95, 0.85, true);
  drawTree(374, heightPx - 480, 0.9, false);
  drawTree(82, heightPx - 545, 0.92, true);

  // Fluffy layered cloud banks in the upper sky tiers!
  const drawCloud = (cx, cy, s = 1, tint = "#eef6fc", opacity = 0.92) => {
    const g = svgEl(doc, "g", { transform: `translate(${cx}, ${cy}) scale(${s})`, opacity: String(opacity) });
    g.append(
      svgEl(doc, "ellipse", { cx: 0, cy: 14, rx: 64, ry: 22, fill: "#b8d0e3" }),
      svgEl(doc, "circle", { cx: -32, cy: 4, r: 26, fill: tint }),
      svgEl(doc, "circle", { cx: 2, cy: -6, r: 34, fill: tint }),
      svgEl(doc, "circle", { cx: 36, cy: 4, r: 26, fill: tint }),
    );
    svg.append(g);
  };
  drawCloud(64, 520, 1.25, "#e6f0f7", 0.92);
  drawCloud(365, 480, 1.15, "#dce8f2", 0.9);
  drawCloud(48, 330, 1.35, "#f0f7fc", 0.94);
  drawCloud(376, 260, 1.2, "#e8f3fb", 0.92);
  drawCloud(82, 130, 1.1, "#f4f9fd", 0.92);
  drawCloud(342, 92, 1.18, "#f4f9fd", 0.92);

  return svg;
}
