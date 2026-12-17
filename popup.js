// Kim's Memory Game: a visual memory game that runs as a browser-extension popup.
"use strict";

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

const WIDTH = 800;
const HEIGHT = 600;
const OBJECT_COUNT = 8;
const MIN_OBJECT_COUNT = 3;
const MAX_OBJECT_COUNT = 10;
const OBJECT_SIZE = 54;
const CHOICE_COUNT = 4;

// Progressive mode: one stage per object count, from the minimum to the maximum.
const PROGRESSIVE_STAGES = Array.from(
  { length: MAX_OBJECT_COUNT - MIN_OBJECT_COUNT + 1 },
  (_, index) => MIN_OBJECT_COUNT + index
);
const CORRECT_PER_STAGE = 5;

// Progressive-mode scoring: a correct answer is worth MAX_POINTS, minus
// POINTS_LOST_PER_SECOND for every whole second the answer took (never below 0).
const MAX_POINTS = 1000;
const POINTS_LOST_PER_SECOND = 50;

// Leaderboard: the best LEADERBOARD_SIZE progressive runs, kept in localStorage.
const LEADERBOARD_KEY = "kimsGame.leaderboard";
const LEADERBOARD_SIZE = 5;

// Palette
const BG_TOP = "#161d2b";
const BG_BOTTOM = "#0c101a";
const SURFACE = "#1e2637";
const SURFACE_RAISED = "#273145";
const SURFACE_HOVER = "#2f3b52";
const BORDER = "#37445c";
const BORDER_STRONG = "#4e5e7a";
const BOARD = "#181f2e";
const BOARD_DOT = "#283246";
const TEXT = "#f1f5f9";
const MUTED = "#94a3b8";
const SUBTLE = "#64748b";
const ACCENT = "#2dd4bf";
const ACCENT_HOVER = "#5eead4";
const ACCENT_TEXT = "#062226";
const SUCCESS = "#34d399";
const DANGER = "#f87171";

const OBJECT_COLORS = ["#f4605c", "#4e96ff", "#34c980"]; // red, blue, green
const OBJECT_SHAPES = ["circle", "square", "triangle", "diamond", "star"];

const FONT_FAMILY =
  '"Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif';

function font(size, weight = 400) {
  return `${weight} ${size}px ${FONT_FAMILY}`;
}

const FONTS = {
  title: font(46, 600),
  heading: font(24, 600),
  result: font(36, 600),
  body: font(15),
  small: font(13),
  label: font(11, 600),
  button: font(15, 600),
  count: font(36, 600),
  stepper: font(24, 600),
  badge: font(12, 600),
};

// ---------------------------------------------------------------------------
// Game logic
// ---------------------------------------------------------------------------

function randInt(min, max) {
  // Inclusive of both ends.
  return min + Math.floor(Math.random() * (max - min + 1));
}

function shuffle(items) {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function styleKey(item) {
  return `${item.shape}|${item.color}`;
}

function sameStyle(a, b) {
  return a.shape === b.shape && a.color === b.color;
}

function allStyles() {
  const styles = [];
  for (const shape of OBJECT_SHAPES) {
    for (const color of OBJECT_COLORS) styles.push({ shape, color });
  }
  return styles;
}

/**
 * Create randomly styled objects in non-overlapping positions inside area.
 * The area is divided into cells so each object gets its own position slot.
 */
function spawnRandomObjects(count, area, size = OBJECT_SIZE) {
  const maxColumns = Math.floor(area.w / size);
  const maxRows = Math.floor(area.h / size);
  const grids = [];
  for (let columns = 1; columns <= Math.min(maxColumns, count); columns++) {
    const rows = Math.ceil(count / columns);
    if (rows <= maxRows) grids.push([columns, rows]);
  }
  if (grids.length === 0) throw new Error("not enough room for the requested objects");

  const score = ([c, r]) => Math.abs(area.w / c - area.h / r);
  const [columns, rows] = grids.reduce((best, grid) => (score(grid) < score(best) ? grid : best));
  const cellWidth = Math.floor(area.w / columns);
  const cellHeight = Math.floor(area.h / rows);

  const slots = [];
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) slots.push([column, row]);
  }
  const shuffledSlots = shuffle(slots);
  const styles = shuffle(allStyles()).slice(0, count);

  return styles.map((style, index) => {
    const [column, row] = shuffledSlots[index];
    const cellLeft = area.x + column * cellWidth;
    const cellTop = area.y + row * cellHeight;
    const x = randInt(cellLeft, cellLeft + cellWidth - size);
    const y = randInt(cellTop, cellTop + cellHeight - size);
    return { ...style, x: x + size / 2, y: y + size / 2, size };
  });
}

/** Remove one random object; return the visible objects and the missing one. */
function createTestRound(objects) {
  const missingIndex = Math.floor(Math.random() * objects.length);
  return {
    visible: objects.filter((_, index) => index !== missingIndex),
    missing: objects[missingIndex],
  };
}

/**
 * Make shuffled answer choices, including the removed object.
 *
 * The wrong answers are look-alikes of the missing object: at least one has
 * the same shape in a different colour, and at least one has the same colour
 * with a different shape. Styles that are not on the board are preferred.
 */
function createAnswerChoices(missing, visible, choiceCount = CHOICE_COUNT) {
  const visibleKeys = new Set(visible.map(styleKey));
  const onBoard = (style) => (visibleKeys.has(styleKey(style)) ? 1 : 0);
  // Shuffle, then put styles that are not on the board first (sort is stable).
  const preferOffBoard = (styles) => shuffle(styles).sort((a, b) => onBoard(a) - onBoard(b));

  const styles = allStyles();
  const sameShape = preferOffBoard(
    styles.filter((s) => s.shape === missing.shape && s.color !== missing.color)
  );
  const sameColor = preferOffBoard(
    styles.filter((s) => s.color === missing.color && s.shape !== missing.shape)
  );
  const others = preferOffBoard(
    styles.filter((s) => s.shape !== missing.shape && s.color !== missing.color)
  );

  const distractors = [];
  for (const pool of [sameShape, sameColor]) {
    if (pool.length && distractors.length < choiceCount - 1) distractors.push(pool.shift());
  }
  for (const style of [...preferOffBoard([...sameShape, ...sameColor]), ...others]) {
    if (distractors.length === choiceCount - 1) break;
    distractors.push(style);
  }

  const choice = (s) => ({ shape: s.shape, color: s.color, x: 0, y: 0, size: OBJECT_SIZE });
  return shuffle([missing, ...distractors]).map(choice);
}

/**
 * Progress through progressive mode. Each stage uses one more object than the
 * last. CORRECT_PER_STAGE correct answers clear a stage; a single wrong
 * answer ends the run.
 */
function newProgressiveRun() {
  return { stage: 0, correctInStage: 0, totalCorrect: 0, score: 0 };
}

/** Points for a correct answer that took the given number of seconds. */
function pointsForTime(seconds) {
  return Math.max(0, MAX_POINTS - POINTS_LOST_PER_SECOND * Math.floor(seconds));
}

/** The saved leaderboard, best score first. Bad or missing data gives []. */
function loadLeaderboard() {
  try {
    const entries = JSON.parse(localStorage.getItem(LEADERBOARD_KEY));
    if (!Array.isArray(entries)) return [];
    return entries
      .filter((e) => e && Number.isFinite(e.score) && Number.isFinite(e.date))
      .slice(0, LEADERBOARD_SIZE);
  } catch {
    return [];
  }
}

/**
 * Add a finished run to the leaderboard. Returns its rank (1 = best), or 0 if
 * it did not make the top LEADERBOARD_SIZE. Runs that scored nothing are not saved.
 */
function addToLeaderboard(entry) {
  if (entry.score <= 0) return 0;
  // Stable sort: an equal score that was set earlier stays ahead.
  const entries = [...loadLeaderboard(), entry].sort((a, b) => b.score - a.score);
  const rank = entries.indexOf(entry) + 1;
  if (rank > LEADERBOARD_SIZE) return 0;
  try {
    localStorage.setItem(LEADERBOARD_KEY, JSON.stringify(entries.slice(0, LEADERBOARD_SIZE)));
  } catch {
    return 0; // storage unavailable: the score just isn't kept
  }
  return rank;
}

const formatScore = (n) => n.toLocaleString();

const stageObjectCount = (run) => PROGRESSIVE_STAGES[run.stage];
const isLastStage = (run) => run.stage === PROGRESSIVE_STAGES.length - 1;

/** Record an answer: returns "game_over", "correct", "stage_cleared" or "complete". */
function recordAnswer(run, correct) {
  if (!correct) return "game_over";
  run.totalCorrect++;
  run.correctInStage++;
  if (run.correctInStage < CORRECT_PER_STAGE) return "correct";
  return isLastStage(run) ? "complete" : "stage_cleared";
}

/** Move on to the next stage after one has been cleared. */
function advanceStage(run) {
  if (isLastStage(run)) return;
  run.stage++;
  run.correctInStage = 0;
}

// ---------------------------------------------------------------------------
// Canvas setup
// ---------------------------------------------------------------------------

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const pixelRatio = window.devicePixelRatio || 1;
canvas.width = WIDTH * pixelRatio;
canvas.height = HEIGHT * pixelRatio;
ctx.scale(pixelRatio, pixelRatio);

const rect = (x, y, w, h) => ({ x, y, w, h });
const contains = (r, p) => p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h;
const centerOf = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

// ---------------------------------------------------------------------------
// Drawing helpers
// ---------------------------------------------------------------------------

function roundRectPath(x, y, w, h, radius) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.max(0, Math.min(radius, w / 2, h / 2)));
}

/** Draw a rounded, optionally bordered and shadowed panel. */
function drawPanel(r, fill, { radius = 16, border = null, borderWidth = 1, shadow = 0 } = {}) {
  ctx.save();
  if (shadow) {
    ctx.shadowColor = "rgba(0, 0, 0, 0.45)";
    ctx.shadowBlur = shadow;
    ctx.shadowOffsetY = shadow / 2;
  }
  roundRectPath(r.x, r.y, r.w, r.h, radius);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.restore();

  if (border) {
    const inset = borderWidth / 2;
    roundRectPath(r.x + inset, r.y + inset, r.w - borderWidth, r.h - borderWidth, radius - inset);
    ctx.lineWidth = borderWidth;
    ctx.strokeStyle = border;
    ctx.stroke();
  }
}

function drawText(str, x, y, { font: f, color, align = "center", baseline = "middle", tracking = 0 }) {
  ctx.font = f;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  ctx.letterSpacing = `${tracking}px`;
  // Letter spacing adds space after the last glyph too; nudge centred text back.
  const nudge = align === "center" ? tracking / 2 : 0;
  ctx.fillText(str, x + nudge, y);
  ctx.letterSpacing = "0px";
}

/** Small uppercase label with wide letter spacing. */
function drawLabel(str, x, y, color, baseline = "middle") {
  drawText(str, x, y, { font: FONTS.label, color, tracking: 2, baseline });
}

/** A polygon whose corners are rounded with arcs; radii[i] applies to points[i]. */
function roundedPolygonPath(points, radii) {
  const n = points.length;
  const last = points[n - 1];
  ctx.beginPath();
  ctx.moveTo((last.x + points[0].x) / 2, (last.y + points[0].y) / 2);
  for (let i = 0; i < n; i++) {
    const point = points[i];
    const next = points[(i + 1) % n];
    ctx.arcTo(point.x, point.y, next.x, next.y, radii[i]);
  }
  ctx.closePath();
}

/** Build the path for a shape. Proportions are tuned so shapes look equal in weight. */
function shapePath(shape, cx, cy, size) {
  if (shape === "circle") {
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.46, 0, Math.PI * 2);
  } else if (shape === "square") {
    const side = size * 0.8;
    roundRectPath(cx - side / 2, cy - side / 2, side, side, side * 0.2);
  } else if (shape === "triangle") {
    const w = size;
    const h = w * 0.866;
    const offset = h * 0.06;
    const points = [
      { x: cx, y: cy - h / 2 + offset },
      { x: cx + w / 2, y: cy + h / 2 + offset },
      { x: cx - w / 2, y: cy + h / 2 + offset },
    ];
    roundedPolygonPath(points, [size * 0.09, size * 0.09, size * 0.09]);
  } else if (shape === "diamond") {
    const half = size * 0.54;
    const points = [
      { x: cx, y: cy - half },
      { x: cx + half * 0.86, y: cy },
      { x: cx, y: cy + half },
      { x: cx - half * 0.86, y: cy },
    ];
    roundedPolygonPath(points, points.map(() => size * 0.08));
  } else if (shape === "star") {
    const outer = size * 0.54;
    const inner = outer * 0.48;
    const points = [];
    const radii = [];
    for (let i = 0; i < 10; i++) {
      const angle = -Math.PI / 2 + (i * Math.PI) / 5;
      const r = i % 2 === 0 ? outer : inner;
      points.push({ x: cx + Math.cos(angle) * r, y: cy + Math.sin(angle) * r + size * 0.03 });
      radii.push(i % 2 === 0 ? size * 0.05 : 0); // round the tips, keep inner corners crisp
    }
    roundedPolygonPath(points, radii);
  }
}

/** Draw one object (centred on item.x, item.y) with a soft drop shadow. */
function drawObject(item) {
  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.42)";
  ctx.shadowBlur = item.size * 0.14;
  ctx.shadowOffsetY = item.size * 0.07;
  shapePath(item.shape, item.x, item.y, item.size);
  ctx.fillStyle = item.color;
  ctx.fill();
  ctx.restore();
}

function drawBackground() {
  const gradient = ctx.createLinearGradient(0, 0, 0, HEIGHT);
  gradient.addColorStop(0, BG_TOP);
  gradient.addColorStop(1, BG_BOTTOM);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // Soft teal glow at the top centre.
  ctx.save();
  ctx.translate(WIDTH / 2, -60);
  ctx.scale(1, 0.65);
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 520);
  glow.addColorStop(0, "rgba(45, 212, 191, 0.14)");
  glow.addColorStop(1, "rgba(45, 212, 191, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(-WIDTH, -HEIGHT, WIDTH * 2, HEIGHT * 3);
  ctx.restore();
}

/** The study board: a rounded, bordered panel with a faint dot grid. */
function drawBoard(frame, objects) {
  drawPanel(frame, BOARD, { radius: 20, border: BORDER, shadow: 18 });
  const spacing = 28;
  const startX = frame.x + Math.floor((frame.w % spacing) / 2) + spacing / 2;
  const startY = frame.y + Math.floor((frame.h % spacing) / 2) + spacing / 2;
  ctx.beginPath();
  for (let x = startX; x < frame.x + frame.w - 8; x += spacing) {
    for (let y = startY; y < frame.y + frame.h - 8; y += spacing) {
      ctx.moveTo(x + 1.4, y);
      ctx.arc(x, y, 1.4, 0, Math.PI * 2);
    }
  }
  ctx.fillStyle = BOARD_DOT;
  ctx.fill();
  objects.forEach(drawObject);
}

/** A round badge with a tick or a cross. */
function drawResultIcon(correct, cx, cy, diameter) {
  const color = correct ? SUCCESS : DANGER;
  const halo = correct ? "rgba(52, 211, 153, 0.16)" : "rgba(248, 113, 113, 0.16)";
  ctx.beginPath();
  ctx.arc(cx, cy, diameter / 2, 0, Math.PI * 2);
  ctx.fillStyle = halo;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy, diameter * 0.36, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();

  const left = cx - diameter / 2;
  const top = cy - diameter / 2;
  const at = ([x, y]) => [left + x * diameter, top + y * diameter];
  const lines = correct
    ? [[[0.36, 0.51], [0.46, 0.61], [0.65, 0.41]]]
    : [[[0.4, 0.4], [0.6, 0.6]], [[0.6, 0.4], [0.4, 0.6]]];
  ctx.lineWidth = diameter * 0.075;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = BG_BOTTOM;
  for (const line of lines) {
    ctx.beginPath();
    line.map(at).forEach(([x, y], index) => (index ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke();
  }
}

function drawObjectTile(item, cx, cy, caption, accent) {
  const tile = rect(cx - 58, cy - 50, 116, 100);
  drawPanel(tile, BOARD, { radius: 14, border: accent, borderWidth: 2 });
  drawObject({ ...item, x: cx, y: cy, size: OBJECT_SIZE });
  drawLabel(caption, cx, tile.y + tile.h + 12, accent, "top");
}

/** "CORRECT" and a row of pips, right-aligned, for the current stage. */
function drawStageProgress(filled, right, cy) {
  const radius = 5.5;
  const gap = 17;
  const firstX = right - (CORRECT_PER_STAGE - 1) * gap - radius;
  for (let i = 0; i < CORRECT_PER_STAGE; i++) {
    ctx.beginPath();
    if (i < filled) {
      ctx.arc(firstX + i * gap, cy, radius, 0, Math.PI * 2);
      ctx.fillStyle = ACCENT;
      ctx.fill();
    } else {
      ctx.arc(firstX + i * gap, cy, radius - 1, 0, Math.PI * 2);
      ctx.lineWidth = 2;
      ctx.strokeStyle = BORDER_STRONG;
      ctx.stroke();
    }
  }
  drawText("CORRECT", firstX - radius - 10, cy, {
    font: FONTS.label,
    color: SUBTLE,
    align: "right",
    tracking: 2,
  });
}

/** "SCORE" and the run's score, left-aligned; plus the points on offer, if given. */
function drawScore(score, left, cy, pointsOnOffer = null) {
  ctx.font = FONTS.label;
  ctx.letterSpacing = "2px";
  const labelWidth = ctx.measureText("SCORE").width;
  ctx.letterSpacing = "0px";
  drawText("SCORE", left, cy, { font: FONTS.label, color: SUBTLE, align: "left", tracking: 2 });

  const value = formatScore(score);
  const valueLeft = left + labelWidth + 8;
  drawText(value, valueLeft, cy, { font: FONTS.button, color: TEXT, align: "left" });
  if (pointsOnOffer === null) return;

  ctx.font = FONTS.button;
  const offerLeft = valueLeft + ctx.measureText(value).width + 12;
  drawText(`+${formatScore(pointsOnOffer)}`, offerLeft, cy, {
    font: FONTS.button,
    color: pointsOnOffer > 0 ? ACCENT : SUBTLE,
    align: "left",
  });
}

// ---------------------------------------------------------------------------
// Buttons
// ---------------------------------------------------------------------------

function button(label, r, variant = "secondary") {
  return { label, rect: r, variant };
}

function drawButton(b, f = FONTS.button) {
  const hovered = contains(b.rect, mouse);
  const c = centerOf(b.rect);
  if (b.variant === "primary") {
    drawPanel(b.rect, hovered ? ACCENT_HOVER : ACCENT, { radius: 12, shadow: 10 });
    drawText(b.label, c.x, c.y, { font: f, color: ACCENT_TEXT });
  } else {
    drawPanel(b.rect, hovered ? SURFACE_HOVER : SURFACE_RAISED, {
      radius: b.variant === "round" ? b.rect.h / 2 : 12,
      border: hovered ? BORDER_STRONG : BORDER,
    });
    drawText(b.label, c.x, c.y, { font: f, color: TEXT });
  }
}

// ---------------------------------------------------------------------------
// Layout (800 x 600)
// ---------------------------------------------------------------------------

const menuCard = rect(160, 40, 480, 530);
const decreaseButton = button("−", rect(290, 292, 52, 52), "round");
const increaseButton = button("+", rect(458, 292, 52, 52), "round");
const playButton = button("Start game", rect(240, 392, 320, 50), "primary");
const progressiveButton = button("Progressive mode", rect(240, 452, 320, 46));
const leaderboardButton = button("Leaderboard", rect(240, 508, 155, 46));
const quitButton = button("Quit", rect(405, 508, 155, 46));

const boardFrame = rect(40, 86, 720, 356);
const BOARD_PADDING = 18;
const gameArea = rect(
  boardFrame.x + BOARD_PADDING,
  boardFrame.y + BOARD_PADDING,
  boardFrame.w - BOARD_PADDING * 2,
  boardFrame.h - BOARD_PADDING * 2
);
const menuButton = button("Main menu", rect(468, 512, 140, 46));
const beginTestButton = button("Begin test", rect(620, 512, 140, 46), "primary");

const CARD_WIDTH = 140;
const CARD_GAP = 18;
const cardsLeft = (WIDTH - (CARD_WIDTH * CHOICE_COUNT + CARD_GAP * (CHOICE_COUNT - 1))) / 2;
const choiceCards = Array.from({ length: CHOICE_COUNT }, (_, index) =>
  rect(cardsLeft + index * (CARD_WIDTH + CARD_GAP), 466, CARD_WIDTH, 92)
);

const resultCard = rect(150, 50, 500, 500);
const playAgainButton = button("Play again", rect(210, 466, 180, 48), "primary");
const resultMenuButton = button("Main menu", rect(410, 466, 180, 48));
const gameOverLeaderboardButton = button("Leaderboard", rect(210, 466, 180, 48));
const gameOverMenuButton = button("Main menu", rect(410, 466, 180, 48), "primary");
const leaderboardMenuButton = button("Main menu", rect(310, 466, 180, 48), "primary");

const LEADERBOARD_ROW_HEIGHT = 42;
const LEADERBOARD_ROW_GAP = 6;
const leaderboardRows = Array.from({ length: LEADERBOARD_SIZE }, (_, index) =>
  rect(190, 200 + index * (LEADERBOARD_ROW_HEIGHT + LEADERBOARD_ROW_GAP), 420, LEADERBOARD_ROW_HEIGHT)
);

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

let state = "menu"; // menu | study | test | correct | incorrect | complete | game_over | leaderboard
let mode = "classic"; // classic | progressive
let run = newProgressiveRun();
let lastOutcome = "";
let roundStartedAt = 0; // performance.now() when the current board appeared for study
let runActive = false; // a progressive run is in progress and not yet saved
let lastAnswerSeconds = 0;
let lastPoints = 0;
let lastRank = 0; // leaderboard rank of the run that just ended, 0 if none
let lastRunDate = 0; // date of the run that just ended, to highlight it on the leaderboard
let objectCount = OBJECT_COUNT;
let objects = [];
let visibleObjects = [];
let missingObject = null;
let selectedChoice = null;
let answerChoices = [];
const mouse = { x: -1, y: -1 };

function currentCount() {
  return mode === "progressive" ? stageObjectCount(run) : objectCount;
}

function newBoard() {
  objects = spawnRandomObjects(currentCount(), gameArea);
  state = "study";
  roundStartedAt = performance.now();
}

function startGame() {
  mode = "classic";
  newBoard();
}

function startProgressive() {
  mode = "progressive";
  run = newProgressiveRun();
  runActive = true;
  lastOutcome = "";
  newBoard();
}

/** The result screen's main button: next board, or a new run when complete. */
function continuePlaying() {
  if (state === "complete") return startProgressive();
  if (mode === "progressive" && lastOutcome === "stage_cleared") advanceStage(run);
  newBoard();
}

function beginTest() {
  const round = createTestRound(objects);
  visibleObjects = round.visible;
  missingObject = round.missing;
  answerChoices = createAnswerChoices(missingObject, visibleObjects);
  state = "test";
}

/** Time on the current round so far: study time plus test time. */
const secondsSinceRoundStarted = () => (performance.now() - roundStartedAt) / 1000;

function choose(index) {
  if (!missingObject || index >= answerChoices.length) return;
  selectedChoice = answerChoices[index];
  const correct = sameStyle(selectedChoice, missingObject);
  if (mode === "progressive") {
    lastAnswerSeconds = secondsSinceRoundStarted();
    lastPoints = correct ? pointsForTime(lastAnswerSeconds) : 0;
    run.score += lastPoints;
    lastOutcome = recordAnswer(run, correct);
    if (lastOutcome === "complete" || lastOutcome === "game_over") {
      endRun();
      state = lastOutcome;
      return;
    }
  }
  state = correct ? "correct" : "incorrect";
}

/**
 * Save the progressive run to the leaderboard. Called when it ends, and also
 * when it is left early (menu, Esc, or closing the popup). Saves only once.
 */
function endRun() {
  if (!runActive) return;
  runActive = false;
  lastRunDate = Date.now();
  lastRank = addToLeaderboard({
    score: run.score,
    stage: run.stage + 1,
    correct: run.totalCorrect,
    complete: lastOutcome === "complete",
    date: lastRunDate,
  });
}

function openLeaderboard() {
  state = "leaderboard";
}

function returnToMenu() {
  endRun(); // a run left early still counts
  state = "menu";
  lastRunDate = 0; // only highlight a run on the leaderboard straight after it ends
}

function changeCount(delta) {
  objectCount = Math.min(MAX_OBJECT_COUNT, Math.max(MIN_OBJECT_COUNT, objectCount + delta));
}

function clickableRects() {
  if (state === "menu") {
    return [decreaseButton, increaseButton, playButton, progressiveButton, leaderboardButton, quitButton].map(
      (b) => b.rect
    );
  }
  if (state === "study") return [menuButton, beginTestButton].map((b) => b.rect);
  if (state === "test") return choiceCards;
  if (state === "game_over") return [gameOverLeaderboardButton, gameOverMenuButton].map((b) => b.rect);
  if (state === "leaderboard") return [leaderboardMenuButton.rect];
  return [playAgainButton, resultMenuButton].map((b) => b.rect);
}

// ---------------------------------------------------------------------------
// Screens
// ---------------------------------------------------------------------------

function drawHeader(label, heading) {
  drawLabel(label, WIDTH / 2, 26, ACCENT);
  drawText(heading, WIDTH / 2, 56, { font: FONTS.heading, color: TEXT });
}

function drawMenu() {
  drawPanel(menuCard, SURFACE, { radius: 24, border: BORDER, shadow: 28 });
  const cx = WIDTH / 2;
  drawLabel("MEMORY TRAINING", cx, 98, ACCENT);
  drawText("Kim's Game", cx, 142, { font: FONTS.title, color: TEXT });
  drawText("Study the board, then spot what's missing.", cx, 190, { font: FONTS.body, color: MUTED });

  ctx.beginPath();
  ctx.moveTo(220, 228.5);
  ctx.lineTo(580, 228.5);
  ctx.lineWidth = 1;
  ctx.strokeStyle = BORDER;
  ctx.stroke();

  drawLabel("NUMBER OF OBJECTS", cx, 262, SUBTLE);
  drawButton(decreaseButton, FONTS.stepper);
  drawButton(increaseButton, FONTS.stepper);
  drawText(String(objectCount), cx, 318, { font: FONTS.count, color: TEXT });
  drawText(`Choose between ${MIN_OBJECT_COUNT} and ${MAX_OBJECT_COUNT}`, cx, 364, {
    font: FONTS.small,
    color: SUBTLE,
  });
  drawButton(playButton);
  drawButton(progressiveButton);
  drawButton(leaderboardButton);
  drawButton(quitButton);
  drawText("← →  adjust   ·   Enter  start   ·   P  progressive   ·   L  leaderboard", cx, 586, {
    font: FONTS.small,
    color: SUBTLE,
  });
}

/** The small header label: "STEP n OF 2" in classic mode, the stage in progressive. */
function stepLabel(step, name) {
  if (mode !== "progressive") return `STEP ${step} OF 2  ·  ${name}`;
  return `STAGE ${run.stage + 1} OF ${PROGRESSIVE_STAGES.length}  ·  ${name}`;
}

/** Stage pips and score in progressive mode; the points on offer while testing. */
function drawProgressIfProgressive() {
  if (mode !== "progressive") return;
  drawStageProgress(run.correctInStage, boardFrame.x + boardFrame.w, 40);
  const timed = state === "study" || state === "test";
  const offer = timed ? pointsForTime(secondsSinceRoundStarted()) : null;
  drawScore(run.score, boardFrame.x, 40, offer);
}

function drawStudy() {
  drawHeader(stepLabel(1, "STUDY"), `Memorize all ${currentCount()} objects`);
  drawProgressIfProgressive();
  drawBoard(boardFrame, objects);
  const buttonMiddle = beginTestButton.rect.y + beginTestButton.rect.h / 2;
  drawText("Press Enter or click Begin test when you're ready.", 40, buttonMiddle, {
    font: FONTS.body,
    color: MUTED,
    align: "left",
  });
  drawButton(menuButton);
  drawButton(beginTestButton);
}

function drawTest() {
  drawHeader(stepLabel(2, "TEST"), "Which object is missing?");
  drawProgressIfProgressive();
  drawBoard(boardFrame, visibleObjects);
  answerChoices.forEach((item, index) => {
    const card = choiceCards[index];
    const hovered = contains(card, mouse);
    const drawn = hovered ? rect(card.x, card.y - 3, card.w, card.h) : card;
    drawPanel(drawn, hovered ? SURFACE_HOVER : SURFACE_RAISED, {
      radius: 14,
      border: hovered ? ACCENT : BORDER,
      borderWidth: hovered ? 2 : 1,
      shadow: hovered ? 14 : 8,
    });
    const c = centerOf(drawn);
    drawObject({ ...item, x: c.x, y: c.y + 2 });

    const badge = rect(drawn.x + 9, drawn.y + 9, 20, 20);
    drawPanel(badge, hovered ? ACCENT : BORDER, { radius: 10 });
    const b = centerOf(badge);
    drawText(String(index + 1), b.x, b.y + 0.5, {
      font: FONTS.badge,
      color: hovered ? ACCENT_TEXT : TEXT,
    });
  });
  drawText("Click an option or press 1–4   ·   Esc for menu", WIDTH / 2, 582, {
    font: FONTS.small,
    color: SUBTLE,
  });
}

/** Title, message and main-button label for the result screen. */
function resultText(correct) {
  if (mode !== "progressive") {
    return {
      title: correct ? "Correct!" : "Not quite",
      message: correct
        ? "Great memory — you found the missing object."
        : "Here's what you picked and what was missing.",
      button: "Play again",
    };
  }
  const stage = run.stage + 1;
  if (lastOutcome === "stage_cleared") {
    return {
      title: `Stage ${stage} cleared!`,
      message: `Next up: stage ${stage + 1} with ${PROGRESSIVE_STAGES[run.stage + 1]} objects.`,
      button: "Next stage",
    };
  }
  return {
    title: "Correct!",
    message: `${run.correctInStage} of ${CORRECT_PER_STAGE} correct on stage ${stage}.`,
    button: "Continue",
  };
}

function drawComplete() {
  const cx = WIDTH / 2;
  drawPanel(resultCard, SURFACE, { radius: 24, border: BORDER, shadow: 28 });
  drawResultIcon(true, cx, 122, 72);
  drawText("All stages cleared!", cx, 196, { font: FONTS.result, color: SUCCESS });
  const first = PROGRESSIVE_STAGES[0];
  const last = PROGRESSIVE_STAGES[PROGRESSIVE_STAGES.length - 1];
  drawText(`You beat progressive mode, from ${first} to ${last} objects.`, cx, 236, {
    font: FONTS.body,
    color: MUTED,
  });
  const stats = [
    ["STAGES", PROGRESSIVE_STAGES.length],
    ["CORRECT", run.totalCorrect],
    ["SCORE", formatScore(run.score)],
  ];
  const tileWidth = 130;
  const tileGap = 12;
  const tilesLeft = cx - (stats.length * tileWidth + (stats.length - 1) * tileGap) / 2;
  stats.forEach(([caption, value], index) => {
    const tile = rect(tilesLeft + index * (tileWidth + tileGap), 270, tileWidth, 100);
    drawPanel(tile, BOARD, { radius: 14, border: BORDER });
    const c = centerOf(tile);
    drawText(String(value), c.x, c.y - 10, { font: FONTS.count, color: TEXT });
    drawLabel(caption, c.x, tile.y + tile.h - 20, SUBTLE);
  });
  drawRankLine(cx, 412);
  playAgainButton.label = "Play again";
  drawButton(playAgainButton);
  drawButton(resultMenuButton);
}

function drawGameOver() {
  const cx = WIDTH / 2;
  drawPanel(resultCard, SURFACE, { radius: 24, border: BORDER, shadow: 28 });
  drawResultIcon(false, cx, 122, 72);
  drawText("Game over", cx, 196, { font: FONTS.result, color: DANGER });
  drawText(
    `You reached stage ${run.stage + 1} of ${PROGRESSIVE_STAGES.length} with ${run.totalCorrect} correct answers.`,
    cx,
    236,
    { font: FONTS.body, color: MUTED }
  );
  drawObjectTile(selectedChoice, cx - 78, 320, "YOUR PICK", DANGER);
  drawObjectTile(missingObject, cx + 78, 320, "MISSING", SUCCESS);
  drawRankLine(cx, 428);
  drawButton(gameOverLeaderboardButton);
  drawButton(gameOverMenuButton);
}

/** The final score, and where it placed on the leaderboard. */
function drawRankLine(cx, cy) {
  const score = `FINAL SCORE ${formatScore(run.score)}`;
  if (lastRank === 1) drawLabel(`${score}  ·  NEW HIGH SCORE!`, cx, cy, ACCENT);
  else if (lastRank > 1) drawLabel(`${score}  ·  #${lastRank} ON YOUR LEADERBOARD`, cx, cy, ACCENT);
  else drawLabel(score, cx, cy, MUTED);
}

function formatDate(timestamp) {
  return new Date(timestamp).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function drawLeaderboard() {
  const cx = WIDTH / 2;
  drawPanel(resultCard, SURFACE, { radius: 24, border: BORDER, shadow: 28 });
  drawLabel("PROGRESSIVE MODE", cx, 98, ACCENT);
  drawText(`Top ${LEADERBOARD_SIZE} scores`, cx, 136, { font: FONTS.result, color: TEXT });

  const first = leaderboardRows[0];
  const columns = { rank: first.x + 22, score: first.x + 60, reached: first.x + 240, date: first.x + first.w - 18 };
  const headerOptions = { font: FONTS.label, color: SUBTLE, tracking: 2 };
  drawText("SCORE", columns.score, 182, { ...headerOptions, align: "left" });
  drawText("REACHED", columns.reached, 182, { ...headerOptions, align: "left" });
  drawText("DATE", columns.date, 182, { ...headerOptions, align: "right" });

  const entries = loadLeaderboard();
  leaderboardRows.forEach((row, index) => {
    const entry = entries[index];
    const latest = entry && entry.date === lastRunDate;
    drawPanel(row, BOARD, { radius: 12, border: latest ? ACCENT : BORDER, borderWidth: latest ? 2 : 1 });
    const cy = row.y + row.h / 2;
    drawText(String(index + 1), columns.rank, cy, {
      font: FONTS.button,
      color: index === 0 && entry ? ACCENT : SUBTLE,
    });
    if (!entry) {
      drawText("—", columns.score, cy, { font: FONTS.body, color: SUBTLE, align: "left" });
      return;
    }
    drawText(formatScore(entry.score), columns.score, cy, { font: FONTS.button, color: TEXT, align: "left" });
    const reached = entry.complete ? "All stages" : `Stage ${entry.stage}`;
    drawText(reached, columns.reached, cy, { font: FONTS.small, color: MUTED, align: "left" });
    drawText(formatDate(entry.date), columns.date, cy, { font: FONTS.small, color: MUTED, align: "right" });
  });

  if (entries.length === 0) {
    drawText("No scores yet. Play progressive mode to set one.", cx, 450, {
      font: FONTS.small,
      color: SUBTLE,
    });
  }
  drawButton(leaderboardMenuButton);
}

function drawResult() {
  const correct = state === "correct";
  const cx = WIDTH / 2;
  const text = resultText(correct);
  drawPanel(resultCard, SURFACE, { radius: 24, border: BORDER, shadow: 28 });
  drawResultIcon(correct, cx, 122, 72);
  drawText(text.title, cx, 196, {
    font: FONTS.result,
    color: correct ? SUCCESS : DANGER,
  });
  drawText(text.message, cx, 236, { font: FONTS.body, color: MUTED });
  if (mode === "progressive") {
    const points = `+${formatScore(lastPoints)} POINTS IN ${lastAnswerSeconds.toFixed(1)}s`;
    drawLabel(`${points}  ·  SCORE ${formatScore(run.score)}`, cx, 262, lastPoints > 0 ? ACCENT : SUBTLE);
  }
  playAgainButton.label = text.button;
  if (correct || !selectedChoice) {
    drawObjectTile(missingObject, cx, 330, "MISSING", SUCCESS);
  } else {
    drawObjectTile(selectedChoice, cx - 78, 330, "YOUR PICK", DANGER);
    drawObjectTile(missingObject, cx + 78, 330, "MISSING", SUCCESS);
  }
  drawButton(playAgainButton);
  drawButton(resultMenuButton);
}

function render() {
  drawBackground();
  if (state === "menu") drawMenu();
  else if (state === "study") drawStudy();
  else if (state === "test") drawTest();
  else if (state === "complete") drawComplete();
  else if (state === "game_over") drawGameOver();
  else if (state === "leaderboard") drawLeaderboard();
  else drawResult();

  const hovering = clickableRects().some((r) => contains(r, mouse));
  canvas.style.cursor = hovering ? "pointer" : "default";
}

// ---------------------------------------------------------------------------
// Input
// ---------------------------------------------------------------------------

function pointerPosition(event) {
  const bounds = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - bounds.left) / bounds.width) * WIDTH,
    y: ((event.clientY - bounds.top) / bounds.height) * HEIGHT,
  };
}

canvas.addEventListener("mousemove", (event) => {
  Object.assign(mouse, pointerPosition(event));
  render();
});

canvas.addEventListener("mouseleave", () => {
  mouse.x = -1;
  mouse.y = -1;
  render();
});

canvas.addEventListener("mousedown", (event) => {
  if (event.button !== 0) return;
  const point = pointerPosition(event);
  const hit = (b) => contains(b.rect, point);

  if (state === "menu") {
    if (hit(decreaseButton)) changeCount(-1);
    else if (hit(increaseButton)) changeCount(1);
    else if (hit(playButton)) startGame();
    else if (hit(progressiveButton)) startProgressive();
    else if (hit(leaderboardButton)) openLeaderboard();
    else if (hit(quitButton)) window.close();
  } else if (state === "study") {
    if (hit(beginTestButton)) beginTest();
    else if (hit(menuButton)) returnToMenu();
  } else if (state === "test") {
    const index = choiceCards.findIndex((card) => contains(card, point));
    if (index !== -1) choose(index);
  } else if (state === "game_over") {
    if (hit(gameOverLeaderboardButton)) openLeaderboard();
    else if (hit(gameOverMenuButton)) returnToMenu();
  } else if (state === "leaderboard") {
    if (hit(leaderboardMenuButton)) returnToMenu();
  } else {
    if (hit(playAgainButton)) continuePlaying();
    else if (hit(resultMenuButton)) returnToMenu();
  }
  render();
});

const ANSWER_KEYS = {
  Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3,
  Numpad1: 0, Numpad2: 1, Numpad3: 2, Numpad4: 3,
};

window.addEventListener("keydown", (event) => {
  const { key, code } = event;
  let handled = true;

  if (key === "Escape") {
    if (state === "menu") window.close();
    else returnToMenu();
  } else if (state === "menu" && (key === "Enter" || key === " ")) {
    startGame();
  } else if (state === "menu" && (key === "p" || key === "P")) {
    startProgressive();
  } else if (["menu", "game_over"].includes(state) && (key === "l" || key === "L")) {
    openLeaderboard();
  } else if (state === "menu" && (key === "ArrowLeft" || key === "ArrowDown")) {
    changeCount(-1);
  } else if (state === "menu" && (key === "ArrowRight" || key === "ArrowUp")) {
    changeCount(1);
  } else if (state === "study" && key === "Enter") {
    beginTest();
  } else if (state === "test" && code in ANSWER_KEYS) {
    choose(ANSWER_KEYS[code]);
  } else if (["correct", "incorrect", "complete"].includes(state) && key === "Enter") {
    continuePlaying();
  } else if (["game_over", "leaderboard"].includes(state) && key === "Enter") {
    returnToMenu();
  } else {
    handled = false;
  }

  if (handled) {
    event.preventDefault();
    render();
  }
});

// Redraw during progressive rounds so the points on offer count down live.
setInterval(() => {
  if ((state === "study" || state === "test") && mode === "progressive") render();
}, 100);

// Closing the popup mid-run (clicking away, Esc from the menu) still saves the score.
window.addEventListener("pagehide", endRun);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") endRun();
});

// Draw once fonts are ready so the first frame uses the right typeface.
render();
document.fonts.ready.then(render);
canvas.focus();
