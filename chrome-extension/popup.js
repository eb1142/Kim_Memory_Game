// Kim's Memory Game: a browser-extension popup version of the pygame game.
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

const menuCard = rect(160, 60, 480, 490);
const decreaseButton = button("−", rect(290, 312, 52, 52), "round");
const increaseButton = button("+", rect(458, 312, 52, 52), "round");
const playButton = button("Start game", rect(240, 416, 320, 52), "primary");
const quitButton = button("Quit", rect(240, 480, 320, 46));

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

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

let state = "menu"; // menu | study | test | correct | incorrect
let objectCount = OBJECT_COUNT;
let objects = [];
let visibleObjects = [];
let missingObject = null;
let selectedChoice = null;
let answerChoices = [];
const mouse = { x: -1, y: -1 };

function startGame() {
  objects = spawnRandomObjects(objectCount, gameArea);
  state = "study";
}

function beginTest() {
  const round = createTestRound(objects);
  visibleObjects = round.visible;
  missingObject = round.missing;
  answerChoices = createAnswerChoices(missingObject, visibleObjects);
  state = "test";
}

function choose(index) {
  if (!missingObject || index >= answerChoices.length) return;
  selectedChoice = answerChoices[index];
  state = sameStyle(selectedChoice, missingObject) ? "correct" : "incorrect";
}

function changeCount(delta) {
  objectCount = Math.min(MAX_OBJECT_COUNT, Math.max(MIN_OBJECT_COUNT, objectCount + delta));
}

function clickableRects() {
  if (state === "menu") return [decreaseButton, increaseButton, playButton, quitButton].map((b) => b.rect);
  if (state === "study") return [menuButton, beginTestButton].map((b) => b.rect);
  if (state === "test") return choiceCards;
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
  drawLabel("MEMORY TRAINING", cx, 118, ACCENT);
  drawText("Kim's Game", cx, 162, { font: FONTS.title, color: TEXT });
  drawText("Study the board, then spot what's missing.", cx, 210, { font: FONTS.body, color: MUTED });

  ctx.beginPath();
  ctx.moveTo(220, 248.5);
  ctx.lineTo(580, 248.5);
  ctx.lineWidth = 1;
  ctx.strokeStyle = BORDER;
  ctx.stroke();

  drawLabel("NUMBER OF OBJECTS", cx, 282, SUBTLE);
  drawButton(decreaseButton, FONTS.stepper);
  drawButton(increaseButton, FONTS.stepper);
  drawText(String(objectCount), cx, 338, { font: FONTS.count, color: TEXT });
  drawText(`Choose between ${MIN_OBJECT_COUNT} and ${MAX_OBJECT_COUNT}`, cx, 384, {
    font: FONTS.small,
    color: SUBTLE,
  });
  drawButton(playButton);
  drawButton(quitButton);
  drawText("← →  adjust     ·     Enter  start", cx, 576, {
    font: FONTS.small,
    color: SUBTLE,
  });
}

function drawStudy() {
  drawHeader("STEP 1 OF 2  ·  STUDY", `Memorize all ${objectCount} objects`);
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
  drawHeader("STEP 2 OF 2  ·  TEST", "Which object is missing?");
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

function drawResult() {
  const correct = state === "correct";
  const cx = WIDTH / 2;
  drawPanel(resultCard, SURFACE, { radius: 24, border: BORDER, shadow: 28 });
  drawResultIcon(correct, cx, 122, 72);
  drawText(correct ? "Correct!" : "Not quite", cx, 196, {
    font: FONTS.result,
    color: correct ? SUCCESS : DANGER,
  });
  drawText(
    correct
      ? "Great memory — you found the missing object."
      : "Here's what you picked and what was missing.",
    cx,
    236,
    { font: FONTS.body, color: MUTED }
  );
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
    else if (hit(quitButton)) window.close();
  } else if (state === "study") {
    if (hit(beginTestButton)) beginTest();
    else if (hit(menuButton)) state = "menu";
  } else if (state === "test") {
    const index = choiceCards.findIndex((card) => contains(card, point));
    if (index !== -1) choose(index);
  } else {
    if (hit(playAgainButton)) startGame();
    else if (hit(resultMenuButton)) state = "menu";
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
    else state = "menu";
  } else if (state === "menu" && (key === "Enter" || key === " ")) {
    startGame();
  } else if (state === "menu" && (key === "ArrowLeft" || key === "ArrowDown")) {
    changeCount(-1);
  } else if (state === "menu" && (key === "ArrowRight" || key === "ArrowUp")) {
    changeCount(1);
  } else if (state === "study" && key === "Enter") {
    beginTest();
  } else if (state === "test" && code in ANSWER_KEYS) {
    choose(ANSWER_KEYS[code]);
  } else {
    handled = false;
  }

  if (handled) {
    event.preventDefault();
    render();
  }
});

// Draw once fonts are ready so the first frame uses the right typeface.
render();
document.fonts.ready.then(render);
canvas.focus();
