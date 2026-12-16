"""A small pygame starter for a Kim-style visual memory game."""

from __future__ import annotations

import math
import random
from dataclasses import dataclass

import pygame


SCREEN_SIZE = (960, 640)
FPS = 60
OBJECT_COUNT = 8
MIN_OBJECT_COUNT = 3
MAX_OBJECT_COUNT = 10
OBJECT_SIZE = 58

# Progressive mode: one stage per object count, from the minimum to the maximum.
PROGRESSIVE_STAGES = tuple(range(MIN_OBJECT_COUNT, MAX_OBJECT_COUNT + 1))
CORRECT_PER_STAGE = 5

# Rendering quality: shapes and rounded panels are drawn this many times larger
# and smoothly scaled down, which gives clean anti-aliased edges.
SUPERSAMPLE = 4

# Palette
BG_TOP = (22, 29, 43)
BG_BOTTOM = (12, 16, 26)
SURFACE = (30, 38, 55)
SURFACE_RAISED = (39, 49, 69)
SURFACE_HOVER = (47, 59, 82)
BORDER = (55, 68, 92)
BORDER_STRONG = (78, 94, 122)
BOARD = (24, 31, 46)
BOARD_DOT = (40, 50, 70)
TEXT = (241, 245, 249)
MUTED = (148, 163, 184)
SUBTLE = (100, 116, 139)
ACCENT = (45, 212, 191)
ACCENT_HOVER = (94, 234, 212)
ACCENT_TEXT = (6, 34, 38)
SUCCESS = (52, 211, 153)
DANGER = (248, 113, 113)

OBJECT_COLORS = [
    (244, 96, 92),   # red
    (78, 150, 255),  # blue
    (52, 201, 128),  # green
]
OBJECT_SHAPES = ("circle", "square", "triangle", "diamond", "star")
ANSWER_KEY_INDEX = {
    pygame.K_1: 0,
    pygame.K_2: 1,
    pygame.K_3: 2,
    pygame.K_4: 3,
    pygame.K_KP1: 0,
    pygame.K_KP2: 1,
    pygame.K_KP3: 2,
    pygame.K_KP4: 3,
}


@dataclass
class GameObject:
    """One randomly generated shape and its position on the play area."""

    shape: str
    color: tuple[int, int, int]
    rect: pygame.Rect


def spawn_random_objects(
    count: int,
    area: pygame.Rect,
    *,
    size: int = OBJECT_SIZE,
) -> list[GameObject]:
    """Create randomly styled objects in non-overlapping positions inside area.

    The area is divided into cells so each object gets its own position slot.
    Raises ValueError when the requested objects cannot fit at the given size.
    """
    if count < 0:
        raise ValueError("count cannot be negative")
    if size <= 0:
        raise ValueError("size must be positive")
    if count == 0:
        return []
    if area.width < size or area.height < size:
        raise ValueError("area must be at least as large as one object")

    max_columns = area.width // size
    max_rows = area.height // size
    possible_grids = [
        (columns, math.ceil(count / columns))
        for columns in range(1, min(max_columns, count) + 1)
        if math.ceil(count / columns) <= max_rows
    ]
    if not possible_grids:
        raise ValueError("not enough room for the requested objects")

    columns, rows = min(
        possible_grids,
        key=lambda grid: abs((area.width / grid[0]) - (area.height / grid[1])),
    )
    cell_width = area.width // columns
    cell_height = area.height // rows
    slots = [(column, row) for row in range(rows) for column in range(columns)]
    random.shuffle(slots)

    styles = [(shape, color) for shape in OBJECT_SHAPES for color in OBJECT_COLORS]
    if count > len(styles):
        raise ValueError(f"count cannot exceed {len(styles)} unique object styles")
    selected_styles = random.sample(styles, count)

    objects: list[GameObject] = []
    for (column, row), (shape, color) in zip(slots[:count], selected_styles):
        cell_left = area.left + column * cell_width
        cell_top = area.top + row * cell_height
        x = random.randint(cell_left, cell_left + cell_width - size)
        y = random.randint(cell_top, cell_top + cell_height - size)
        objects.append(
            GameObject(
                shape=shape,
                color=color,
                rect=pygame.Rect(x, y, size, size),
            )
        )
    return objects


def create_test_round(objects: list[GameObject]) -> tuple[list[GameObject], GameObject]:
    """Remove one random object and return the visible objects and missing one."""
    if len(objects) < 2:
        raise ValueError("a test round needs at least two objects")

    missing_index = random.randrange(len(objects))
    missing_object = objects[missing_index]
    visible_objects = objects[:missing_index] + objects[missing_index + 1 :]
    return visible_objects, missing_object


def create_answer_choices(
    missing_object: GameObject,
    visible_objects: list[GameObject],
    *,
    choice_count: int = 4,
) -> list[GameObject]:
    """Make shuffled multiple-choice objects, including the removed object.

    To make guessing harder, the wrong answers are look-alikes of the missing
    object: at least one has the same shape in a different colour, and at least
    one has the same colour with a different shape. Any remaining slots are
    filled with more look-alikes. Styles that are not on the board are
    preferred, but a look-alike that is still on the board may be used when
    none is left; it is still a wrong answer because it was not removed.
    """
    if choice_count < 2:
        raise ValueError("choice_count must be at least two")

    visible_styles = {(item.shape, item.color) for item in visible_objects}
    missing_shape, missing_color = missing_object.shape, missing_object.color
    missing_style = (missing_shape, missing_color)

    def prefer_off_board(styles: list[tuple[str, tuple[int, int, int]]]) -> list:
        """Shuffle styles, keeping those not on the board first."""
        styles = list(styles)
        random.shuffle(styles)
        return sorted(styles, key=lambda style: style in visible_styles)

    same_shape = prefer_off_board(
        [(missing_shape, color) for color in OBJECT_COLORS if color != missing_color]
    )
    same_color = prefer_off_board(
        [(shape, missing_color) for shape in OBJECT_SHAPES if shape != missing_shape]
    )
    others = prefer_off_board(
        [
            (shape, color)
            for shape in OBJECT_SHAPES
            for color in OBJECT_COLORS
            if shape != missing_shape and color != missing_color
        ]
    )
    if len(same_shape) + len(same_color) + len(others) < choice_count - 1:
        raise ValueError("not enough unique object styles for the answer choices")

    distractors: list[tuple[str, tuple[int, int, int]]] = []
    # Guarantee one of each kind of look-alike (when there is room for two).
    for pool in (same_shape, same_color):
        if pool and len(distractors) < choice_count - 1:
            distractors.append(pool.pop(0))
    # Fill the rest with further look-alikes, then any other style if needed.
    for style in [*prefer_off_board(same_shape + same_color), *others]:
        if len(distractors) == choice_count - 1:
            break
        distractors.append(style)

    styles = [missing_style, *distractors]
    random.shuffle(styles)
    return [
        GameObject(shape, color, pygame.Rect(0, 0, OBJECT_SIZE, OBJECT_SIZE))
        for shape, color in styles
    ]


def is_same_style(a: GameObject, b: GameObject) -> bool:
    return a.shape == b.shape and a.color == b.color


@dataclass
class ProgressiveRun:
    """Progress through progressive mode.

    Each stage uses one more object than the last. CORRECT_PER_STAGE correct
    answers clear a stage; a single wrong answer ends the run.
    """

    stage: int = 0
    correct_in_stage: int = 0
    total_correct: int = 0

    @property
    def object_count(self) -> int:
        return PROGRESSIVE_STAGES[self.stage]

    @property
    def is_last_stage(self) -> bool:
        return self.stage == len(PROGRESSIVE_STAGES) - 1

    def record_answer(self, correct: bool) -> str:
        """Record an answer: returns "game_over", "correct", "stage_cleared" or "complete"."""
        if not correct:
            return "game_over"
        self.total_correct += 1
        self.correct_in_stage += 1
        if self.correct_in_stage < CORRECT_PER_STAGE:
            return "correct"
        return "complete" if self.is_last_stage else "stage_cleared"

    def advance(self) -> None:
        """Move on to the next stage after one has been cleared."""
        if not self.is_last_stage:
            self.stage += 1
            self.correct_in_stage = 0


# ---------------------------------------------------------------------------
# Rendering helpers
# ---------------------------------------------------------------------------

_surface_cache: dict[tuple, pygame.Surface] = {}


def _blur(surface: pygame.Surface, amount: int) -> pygame.Surface:
    """Cheap soft blur: shrink the surface, then scale it back up smoothly."""
    width, height = surface.get_size()
    factor = max(1, amount)
    small = pygame.transform.smoothscale(
        surface, (max(1, width // factor), max(1, height // factor))
    )
    return pygame.transform.smoothscale(small, (width, height))


def rounded_polygon(
    points: list[tuple[float, float]],
    radius: float,
    steps: int = 10,
) -> list[tuple[float, float]]:
    """Return a polygon whose convex corners are rounded with the given radius.

    The rounded outline stays inside the original one, touching each edge.
    Concave corners (such as the inner points of a star) are left sharp.
    """
    count = len(points)
    area = sum(
        points[i][0] * points[(i + 1) % count][1] - points[(i + 1) % count][0] * points[i][1]
        for i in range(count)
    )
    orientation = 1 if area > 0 else -1

    def outward_normal(p: tuple[float, float], q: tuple[float, float]) -> pygame.Vector2:
        edge = pygame.Vector2(q[0] - p[0], q[1] - p[1])
        return pygame.Vector2(edge.y, -edge.x).normalize() * orientation

    outline: list[tuple[float, float]] = []
    for i in range(count):
        prev_point, point, next_point = points[i - 1], points[i], points[(i + 1) % count]
        incoming = pygame.Vector2(point[0] - prev_point[0], point[1] - prev_point[1])
        outgoing = pygame.Vector2(next_point[0] - point[0], next_point[1] - point[1])
        if incoming.cross(outgoing) * orientation <= 0:
            outline.append(point)
            continue

        n1 = outward_normal(prev_point, point)
        n2 = outward_normal(point, next_point)
        centre = pygame.Vector2(point) - (n1 + n2) * (radius / (1 + n1.dot(n2)))
        start = math.atan2(n1.y, n1.x)
        sweep = (math.atan2(n2.y, n2.x) - start + math.pi) % math.tau - math.pi
        for step in range(steps + 1):
            angle = start + sweep * step / steps
            outline.append(
                (centre.x + math.cos(angle) * radius, centre.y + math.sin(angle) * radius)
            )
    return outline


def _draw_shape_geometry(
    surface: pygame.Surface,
    shape: str,
    color: tuple[int, ...],
    center: tuple[float, float],
    size: float,
) -> None:
    """Draw a shape at any scale. Proportions are tuned so shapes look equal in weight."""
    cx, cy = center
    if shape == "circle":
        pygame.draw.circle(surface, color, (cx, cy), size * 0.46)
    elif shape == "square":
        side = size * 0.80
        rect = pygame.Rect(0, 0, round(side), round(side))
        rect.center = (round(cx), round(cy))
        pygame.draw.rect(surface, color, rect, border_radius=round(side * 0.2))
    else:
        if shape == "triangle":
            width = size * 1.0
            height = width * 0.866
            offset = height * 0.06
            points = [
                (cx, cy - height / 2 + offset),
                (cx + width / 2, cy + height / 2 + offset),
                (cx - width / 2, cy + height / 2 + offset),
            ]
            radius = size * 0.09
        elif shape == "diamond":
            half = size * 0.54
            points = [(cx, cy - half), (cx + half * 0.86, cy), (cx, cy + half), (cx - half * 0.86, cy)]
            radius = size * 0.08
        elif shape == "star":
            outer = size * 0.54
            inner = outer * 0.48
            points = []
            for index in range(10):
                angle = -math.pi / 2 + index * math.pi / 5
                r = outer if index % 2 == 0 else inner
                points.append((cx + math.cos(angle) * r, cy + math.sin(angle) * r + size * 0.03))
            radius = size * 0.05
        else:
            raise ValueError(f"unknown shape: {shape}")
        pygame.draw.polygon(surface, color, rounded_polygon(points, radius))


def shape_surface(shape: str, color: tuple[int, int, int], size: int) -> pygame.Surface:
    """Return a cached, anti-aliased image of a shape with a soft drop shadow."""
    key = ("shape", shape, color, size)
    if key in _surface_cache:
        return _surface_cache[key]

    pad = max(8, size // 3)
    total = size + pad * 2
    center = total / 2

    result = pygame.Surface((total, total), pygame.SRCALPHA)

    shadow = pygame.Surface((total, total), pygame.SRCALPHA)
    _draw_shape_geometry(shadow, shape, (0, 0, 0, 110), (center, center + size * 0.07), size * 0.98)
    result.blit(_blur(shadow, max(2, size // 10)), (0, 0))

    big = pygame.Surface((total * SUPERSAMPLE, total * SUPERSAMPLE), pygame.SRCALPHA)
    _draw_shape_geometry(
        big, shape, color, (center * SUPERSAMPLE, center * SUPERSAMPLE), size * SUPERSAMPLE
    )
    result.blit(pygame.transform.smoothscale(big, (total, total)), (0, 0))

    _surface_cache[key] = result
    return result


def draw_game_object(surface: pygame.Surface, item: GameObject) -> None:
    """Draw one of the supported shapes onto a pygame surface."""
    image = shape_surface(item.shape, item.color, item.rect.width)
    surface.blit(image, image.get_rect(center=item.rect.center))


def rounded_rect_surface(
    size: tuple[int, int],
    radius: int,
    color: tuple[int, ...],
    border: tuple[int, ...] | None = None,
    border_width: int = 1,
) -> pygame.Surface:
    """Return a cached anti-aliased rounded rectangle, optionally with a border.

    Border and fill are drawn on the same supersampled surface so the border
    keeps an even width all the way around after scaling down.
    """
    key = ("rrect", size, radius, color, border, border_width)
    if key not in _surface_cache:
        width, height = size
        big = pygame.Surface((width * SUPERSAMPLE, height * SUPERSAMPLE), pygame.SRCALPHA)
        outer = big.get_rect()
        r = min(radius, width // 2, height // 2) * SUPERSAMPLE
        if border:
            pygame.draw.rect(big, border, outer, border_radius=r)
            inset = border_width * SUPERSAMPLE
            outer = outer.inflate(-inset * 2, -inset * 2)
            r = max(0, r - inset)
        pygame.draw.rect(big, color, outer, border_radius=r)
        _surface_cache[key] = pygame.transform.smoothscale(big, size)
    return _surface_cache[key]


def shadow_surface(size: tuple[int, int], radius: int, blur: int, alpha: int) -> pygame.Surface:
    key = ("shadow", size, radius, blur, alpha)
    if key not in _surface_cache:
        width, height = size
        surface = pygame.Surface((width + blur * 2, height + blur * 2), pygame.SRCALPHA)
        pygame.draw.rect(
            surface, (0, 0, 0, alpha), pygame.Rect(blur, blur, width, height), border_radius=radius
        )
        _surface_cache[key] = _blur(_blur(surface, max(2, blur // 2)), max(2, blur // 3))
    return _surface_cache[key]


def draw_panel(
    surface: pygame.Surface,
    rect: pygame.Rect,
    color: tuple[int, int, int],
    *,
    radius: int = 16,
    border: tuple[int, int, int] | None = None,
    border_width: int = 1,
    shadow: int = 0,
) -> None:
    """Draw a rounded, optionally bordered and shadowed panel."""
    if shadow:
        image = shadow_surface(rect.size, radius, shadow, 120)
        surface.blit(image, (rect.x - shadow, rect.y - shadow + shadow // 2))
    surface.blit(
        rounded_rect_surface(rect.size, radius, color, border, border_width), rect.topleft
    )


def background_surface(size: tuple[int, int]) -> pygame.Surface:
    """A soft vertical gradient with a gentle glow near the top."""
    key = ("background", size)
    if key not in _surface_cache:
        width, height = size
        surface = pygame.Surface(size)
        for y in range(height):
            t = y / (height - 1)
            color = [round(BG_TOP[i] + (BG_BOTTOM[i] - BG_TOP[i]) * t) for i in range(3)]
            pygame.draw.line(surface, color, (0, y), (width, y))
        # Soft radial glow at the top centre, built from stacked faint ellipses.
        layers = 36
        for layer in range(layers):
            t = layer / layers
            glow_rect = pygame.Rect(0, 0, width * (1.1 - t * 0.8), height * (0.9 - t * 0.6))
            glow_rect.center = (width // 2, -height // 10)
            glow = pygame.Surface(glow_rect.size, pygame.SRCALPHA)
            pygame.draw.ellipse(glow, (*ACCENT, 1), glow.get_rect())
            surface.blit(glow, glow_rect)
        _surface_cache[key] = surface
    return _surface_cache[key]


def board_surface(size: tuple[int, int]) -> pygame.Surface:
    """The study board: a rounded, bordered panel with a faint dot grid."""
    key = ("board", size)
    if key not in _surface_cache:
        width, height = size
        surface = pygame.Surface(size, pygame.SRCALPHA)
        draw_panel(surface, surface.get_rect(), BOARD, radius=20, border=BORDER)
        spacing = 28
        start_x = (width % spacing) // 2 + spacing // 2
        start_y = (height % spacing) // 2 + spacing // 2
        for x in range(start_x, width - 8, spacing):
            for y in range(start_y, height - 8, spacing):
                pygame.draw.circle(surface, BOARD_DOT, (x, y), 1.4)
        _surface_cache[key] = surface
    return _surface_cache[key]


def result_icon(correct: bool, diameter: int) -> pygame.Surface:
    """A round badge with a tick or a cross, drawn anti-aliased."""
    key = ("icon", correct, diameter)
    if key not in _surface_cache:
        s = diameter * SUPERSAMPLE
        big = pygame.Surface((s, s), pygame.SRCALPHA)
        color = SUCCESS if correct else DANGER
        pygame.draw.circle(big, (*color, 40), (s / 2, s / 2), s / 2)
        pygame.draw.circle(big, color, (s / 2, s / 2), s * 0.36)
        stroke = round(s * 0.075)
        if correct:
            lines = [[(0.36, 0.51), (0.46, 0.61), (0.65, 0.41)]]
        else:
            lines = [[(0.40, 0.40), (0.60, 0.60)], [(0.60, 0.40), (0.40, 0.60)]]
        for line in lines:
            pts = [(x * s, y * s) for x, y in line]
            pygame.draw.lines(big, BG_BOTTOM, False, pts, stroke)
            for point in pts:
                pygame.draw.circle(big, BG_BOTTOM, point, stroke / 2)
        _surface_cache[key] = pygame.transform.smoothscale(big, (diameter, diameter))
    return _surface_cache[key]


def progress_pip(filled: bool, diameter: int) -> pygame.Surface:
    """A small anti-aliased dot: solid when filled, an outline ring when not."""
    key = ("pip", filled, diameter)
    if key not in _surface_cache:
        s = diameter * SUPERSAMPLE
        big = pygame.Surface((s, s), pygame.SRCALPHA)
        if filled:
            pygame.draw.circle(big, ACCENT, (s / 2, s / 2), s / 2)
        else:
            pygame.draw.circle(big, BORDER_STRONG, (s / 2, s / 2), s / 2, round(s * 0.18))
        _surface_cache[key] = pygame.transform.smoothscale(big, (diameter, diameter))
    return _surface_cache[key]


def draw_stage_progress(
    surface: pygame.Surface,
    fonts: dict[str, pygame.font.Font],
    filled: int,
    right: int,
    centery: int,
) -> None:
    """Draw 'CORRECT' and a row of pips, right-aligned, for the current stage."""
    diameter, gap = 12, 18
    first_x = right - (CORRECT_PER_STAGE - 1) * gap - diameter // 2
    for index in range(CORRECT_PER_STAGE):
        pip = progress_pip(index < filled, diameter)
        surface.blit(pip, pip.get_rect(center=(first_x + index * gap, centery)))
    draw_text(
        surface, "CORRECT", fonts["label"], SUBTLE, tracked=True,
        midright=(first_x - diameter // 2 - 10, centery),
    )


def load_font(size: int, *, bold: bool = False) -> pygame.font.Font:
    """Load a clean system UI font, falling back to pygame's default font."""
    candidates = ["segoeuisemibold"] if bold else []
    candidates += ["segoeui", "helveticaneue", "helvetica", "arial"]
    for name in candidates:
        path = pygame.font.match_font(name, bold=bold and name != "segoeuisemibold")
        if path:
            return pygame.font.Font(path, size)
    font = pygame.font.Font(None, round(size * 1.35))
    font.set_bold(bold)
    return font


def render_tracked(
    font: pygame.font.Font,
    text: str,
    color: tuple[int, int, int],
    spacing: int = 2,
) -> pygame.Surface:
    """Render text with extra letter spacing, used for small uppercase labels."""
    glyphs = [font.render(char, True, color) for char in text]
    width = sum(glyph.get_width() for glyph in glyphs) + spacing * max(0, len(glyphs) - 1)
    surface = pygame.Surface((width, font.get_height()), pygame.SRCALPHA)
    x = 0
    for glyph in glyphs:
        surface.blit(glyph, (x, 0))
        x += glyph.get_width() + spacing
    return surface


def draw_text(
    surface: pygame.Surface,
    text: str,
    font: pygame.font.Font,
    color: tuple[int, int, int],
    *,
    tracked: bool = False,
    **position: tuple[int, int],
) -> pygame.Rect:
    """Draw text positioned by any Rect attribute, e.g. center=(x, y) or midleft=(x, y)."""
    rendered = render_tracked(font, text, color) if tracked else font.render(text, True, color)
    rect = rendered.get_rect(**position)
    surface.blit(rendered, rect)
    return rect


def draw_centered_text(
    surface: pygame.Surface,
    text: str,
    font: pygame.font.Font,
    color: tuple[int, int, int],
    center: tuple[int, int],
) -> None:
    draw_text(surface, text, font, color, center=center)


class Button:
    """A clickable button. Variants: primary, secondary and round (icon) buttons."""

    def __init__(self, label: str, rect: pygame.Rect, variant: str = "secondary") -> None:
        self.label = label
        self.rect = rect
        self.variant = variant

    def is_hovered(self) -> bool:
        return self.rect.collidepoint(pygame.mouse.get_pos())

    def draw(self, surface: pygame.Surface, font: pygame.font.Font) -> None:
        hovered = self.is_hovered()
        if self.variant == "primary":
            fill = ACCENT_HOVER if hovered else ACCENT
            draw_panel(surface, self.rect, fill, radius=12, shadow=10)
            text_color = ACCENT_TEXT
        else:
            radius = self.rect.height // 2 if self.variant == "round" else 12
            fill = SURFACE_HOVER if hovered else SURFACE_RAISED
            border = BORDER_STRONG if hovered else BORDER
            draw_panel(surface, self.rect, fill, radius=radius, border=border)
            text_color = TEXT
        draw_text(surface, self.label, font, text_color, center=self.rect.center)

    def contains(self, point: tuple[int, int]) -> bool:
        return self.rect.collidepoint(point)


def draw_object_board(
    surface: pygame.Surface,
    area: pygame.Rect,
    objects: list[GameObject],
) -> None:
    frame = area.inflate(BOARD_PADDING * 2, BOARD_PADDING * 2)
    image = shadow_surface(frame.size, 20, 18, 110)
    surface.blit(image, (frame.x - 18, frame.y - 18 + 8))
    surface.blit(board_surface(frame.size), frame.topleft)
    for item in objects:
        draw_game_object(surface, item)


def draw_header(
    surface: pygame.Surface,
    fonts: dict[str, pygame.font.Font],
    label: str,
    heading: str,
) -> None:
    draw_text(surface, label, fonts["label"], ACCENT, tracked=True, center=(480, 30))
    draw_text(surface, heading, fonts["heading"], TEXT, center=(480, 62))


def draw_object_tile(
    surface: pygame.Surface,
    fonts: dict[str, pygame.font.Font],
    item: GameObject,
    center: tuple[int, int],
    caption: str,
    accent: tuple[int, int, int],
) -> None:
    tile = pygame.Rect(0, 0, 120, 104)
    tile.center = center
    draw_panel(surface, tile, BOARD, radius=14, border=accent, border_width=2)
    item.rect.center = (tile.centerx, tile.centery)
    draw_game_object(surface, item)
    draw_text(surface, caption, fonts["label"], accent, tracked=True, midtop=(tile.centerx, tile.bottom + 10))


BOARD_PADDING = 18


def main() -> None:
    pygame.init()
    screen = pygame.display.set_mode(SCREEN_SIZE)
    pygame.display.set_caption("Kim's Memory Game")
    clock = pygame.time.Clock()

    fonts = {
        "title": load_font(54, bold=True),
        "heading": load_font(28, bold=True),
        "result": load_font(40, bold=True),
        "body": load_font(17),
        "small": load_font(14),
        "label": load_font(12, bold=True),
        "button": load_font(17, bold=True),
        "count": load_font(40, bold=True),
        "stepper": load_font(26, bold=True),
        "badge": load_font(13, bold=True),
    }

    # Menu
    menu_card = pygame.Rect(240, 60, 480, 540)
    decrease_button = Button("−", pygame.Rect(370, 312, 52, 52), "round")
    increase_button = Button("+", pygame.Rect(538, 312, 52, 52), "round")
    play_button = Button("Start game", pygame.Rect(320, 412, 320, 50), "primary")
    progressive_button = Button("Progressive mode", pygame.Rect(320, 472, 320, 46))
    quit_button = Button("Quit", pygame.Rect(320, 528, 320, 46))

    # Study
    start_test_button = Button("Begin test", pygame.Rect(740, 556, 140, 48), "primary")
    menu_button = Button("Main menu", pygame.Rect(588, 556, 140, 48))

    # Result
    result_card = pygame.Rect(230, 60, 500, 500)
    play_again_button = Button("Play again", pygame.Rect(290, 476, 180, 50), "primary")
    result_menu_button = Button("Main menu", pygame.Rect(490, 476, 180, 50))
    game_over_menu_button = Button("Main menu", pygame.Rect(390, 476, 180, 50), "primary")

    state = "menu"  # menu | study | test | result | incorrect | complete | game_over
    mode = "classic"  # classic | progressive
    run = ProgressiveRun()
    last_outcome = ""
    object_count = OBJECT_COUNT
    game_area = pygame.Rect(98, 118, 764, 344)
    objects: list[GameObject] = []
    visible_objects: list[GameObject] = []
    missing_object: GameObject | None = None
    selected_choice: GameObject | None = None
    answer_choices: list[GameObject] = []
    card_width, card_gap = 150, 20
    cards_left = (SCREEN_SIZE[0] - (card_width * 4 + card_gap * 3)) // 2
    choice_cards = [
        pygame.Rect(cards_left + index * (card_width + card_gap), 504, card_width, 100)
        for index in range(4)
    ]
    current_cursor = None
    running = True

    def current_count() -> int:
        return run.object_count if mode == "progressive" else object_count

    def new_board() -> None:
        nonlocal objects, state
        objects = spawn_random_objects(current_count(), game_area)
        state = "study"

    def start_classic() -> None:
        nonlocal mode
        mode = "classic"
        new_board()

    def start_progressive() -> None:
        nonlocal mode, run, last_outcome
        mode = "progressive"
        run = ProgressiveRun()
        last_outcome = ""
        new_board()

    def begin_test() -> None:
        nonlocal visible_objects, missing_object, answer_choices, state
        visible_objects, missing_object = create_test_round(objects)
        answer_choices = create_answer_choices(missing_object, visible_objects)
        state = "test"

    def answer(index: int) -> None:
        nonlocal selected_choice, state, last_outcome
        if missing_object is None:
            return
        selected_choice = answer_choices[index]
        correct = is_same_style(selected_choice, missing_object)
        if mode == "progressive":
            last_outcome = run.record_answer(correct)
            if last_outcome in ("complete", "game_over"):
                state = last_outcome
                return
        state = "result" if correct else "incorrect"

    def continue_playing() -> None:
        """The result screen's main button: next board, or a new run when complete."""
        if state == "complete":
            start_progressive()
            return
        if mode == "progressive" and last_outcome == "stage_cleared":
            run.advance()
        new_board()

    while running:
        for event in pygame.event.get():
            if event.type == pygame.QUIT:
                running = False
            elif event.type == pygame.KEYDOWN:
                if event.key == pygame.K_ESCAPE:
                    if state == "menu":
                        running = False
                    else:
                        state = "menu"
                elif state == "menu" and event.key in (pygame.K_RETURN, pygame.K_SPACE):
                    start_classic()
                elif state == "menu" and event.key == pygame.K_p:
                    start_progressive()
                elif state == "menu" and event.key in (pygame.K_LEFT, pygame.K_DOWN):
                    object_count = max(MIN_OBJECT_COUNT, object_count - 1)
                elif state == "menu" and event.key in (pygame.K_RIGHT, pygame.K_UP):
                    object_count = min(MAX_OBJECT_COUNT, object_count + 1)
                elif state == "study" and event.key == pygame.K_RETURN:
                    begin_test()
                elif state == "test" and event.key in ANSWER_KEY_INDEX:
                    answer(ANSWER_KEY_INDEX[event.key])
                elif state in ("result", "incorrect", "complete") and event.key == pygame.K_RETURN:
                    continue_playing()
                elif state == "game_over" and event.key == pygame.K_RETURN:
                    state = "menu"
            elif event.type == pygame.MOUSEBUTTONDOWN and event.button == 1:
                if state == "menu":
                    if decrease_button.contains(event.pos):
                        object_count = max(MIN_OBJECT_COUNT, object_count - 1)
                    elif increase_button.contains(event.pos):
                        object_count = min(MAX_OBJECT_COUNT, object_count + 1)
                    elif play_button.contains(event.pos):
                        start_classic()
                    elif progressive_button.contains(event.pos):
                        start_progressive()
                    elif quit_button.contains(event.pos):
                        running = False
                elif state == "study":
                    if start_test_button.contains(event.pos):
                        begin_test()
                    elif menu_button.contains(event.pos):
                        state = "menu"
                elif state == "test":
                    for index, card in enumerate(choice_cards):
                        if card.collidepoint(event.pos):
                            answer(index)
                            break
                elif state in ("result", "incorrect", "complete"):
                    if play_again_button.contains(event.pos):
                        continue_playing()
                    elif result_menu_button.contains(event.pos):
                        state = "menu"
                elif state == "game_over":
                    if game_over_menu_button.contains(event.pos):
                        state = "menu"

        mouse = pygame.mouse.get_pos()
        if state == "menu":
            clickable = [decrease_button, increase_button, play_button, progressive_button, quit_button]
        elif state == "study":
            clickable = [start_test_button, menu_button]
        elif state == "test":
            clickable = []
        elif state == "game_over":
            clickable = [game_over_menu_button]
        else:
            clickable = [play_again_button, result_menu_button]
        hovering = any(button.contains(mouse) for button in clickable) or (
            state == "test" and any(card.collidepoint(mouse) for card in choice_cards)
        )
        wanted_cursor = pygame.SYSTEM_CURSOR_HAND if hovering else pygame.SYSTEM_CURSOR_ARROW
        if wanted_cursor != current_cursor:
            pygame.mouse.set_cursor(wanted_cursor)
            current_cursor = wanted_cursor

        screen.blit(background_surface(SCREEN_SIZE), (0, 0))

        if mode == "progressive":
            step_prefix = f"STAGE {run.stage + 1} OF {len(PROGRESSIVE_STAGES)}"
        else:
            step_prefix = None

        if state == "menu":
            draw_panel(screen, menu_card, SURFACE, radius=24, border=BORDER, shadow=28)
            draw_text(screen, "MEMORY TRAINING", fonts["label"], ACCENT, tracked=True, center=(480, 118))
            draw_text(screen, "Kim's Game", fonts["title"], TEXT, center=(480, 162))
            draw_text(
                screen,
                "Study the board, then spot what's missing.",
                fonts["body"],
                MUTED,
                center=(480, 210),
            )
            pygame.draw.line(screen, BORDER, (300, 248), (660, 248))
            draw_text(screen, "NUMBER OF OBJECTS", fonts["label"], SUBTLE, tracked=True, center=(480, 282))
            decrease_button.draw(screen, fonts["stepper"])
            increase_button.draw(screen, fonts["stepper"])
            draw_text(screen, str(object_count), fonts["count"], TEXT, center=(480, 336))
            draw_text(
                screen,
                f"Choose between {MIN_OBJECT_COUNT} and {MAX_OBJECT_COUNT}",
                fonts["small"],
                SUBTLE,
                center=(480, 384),
            )
            play_button.draw(screen, fonts["button"])
            progressive_button.draw(screen, fonts["button"])
            quit_button.draw(screen, fonts["button"])
            draw_text(
                screen,
                "← →  adjust   ·   Enter  start   ·   P  progressive   ·   Esc  quit",
                fonts["small"],
                SUBTLE,
                center=(480, 620),
            )
        elif state == "study":
            label = f"{step_prefix}  ·  STUDY" if step_prefix else "STEP 1 OF 2  ·  STUDY"
            draw_header(screen, fonts, label, f"Memorize all {current_count()} objects")
            if mode == "progressive":
                draw_stage_progress(screen, fonts, run.correct_in_stage, game_area.right, 46)
            draw_object_board(screen, game_area, objects)
            draw_text(
                screen,
                "Take your time. Press Enter or click Begin test when ready.",
                fonts["body"],
                MUTED,
                midleft=(80, start_test_button.rect.centery),
            )
            menu_button.draw(screen, fonts["button"])
            start_test_button.draw(screen, fonts["button"])
        elif state == "test":
            label = f"{step_prefix}  ·  TEST" if step_prefix else "STEP 2 OF 2  ·  TEST"
            draw_header(screen, fonts, label, "Which object is missing?")
            if mode == "progressive":
                draw_stage_progress(screen, fonts, run.correct_in_stage, game_area.right, 46)
            draw_object_board(screen, game_area, visible_objects)
            for index, (card, item) in enumerate(zip(choice_cards, answer_choices)):
                hovered = card.collidepoint(mouse)
                drawn = card.move(0, -3) if hovered else card
                draw_panel(
                    screen,
                    drawn,
                    SURFACE_HOVER if hovered else SURFACE_RAISED,
                    radius=14,
                    border=ACCENT if hovered else BORDER,
                    border_width=2 if hovered else 1,
                    shadow=14 if hovered else 8,
                )
                item.rect.center = (drawn.centerx, drawn.centery + 2)
                draw_game_object(screen, item)
                badge = pygame.Rect(drawn.left + 10, drawn.top + 10, 22, 22)
                draw_panel(screen, badge, ACCENT if hovered else BORDER, radius=11)
                draw_text(
                    screen,
                    str(index + 1),
                    fonts["badge"],
                    ACCENT_TEXT if hovered else TEXT,
                    center=badge.center,
                )
            draw_text(
                screen,
                "Click an option or press 1–4   ·   Esc for menu",
                fonts["small"],
                SUBTLE,
                center=(480, 624),
            )
        elif state == "complete":
            draw_panel(screen, result_card, SURFACE, radius=24, border=BORDER, shadow=28)
            screen.blit(result_icon(True, 76), result_icon(True, 76).get_rect(center=(480, 132)))
            draw_text(screen, "All stages cleared!", fonts["result"], SUCCESS, center=(480, 208))
            draw_text(
                screen,
                f"You beat progressive mode, from {PROGRESSIVE_STAGES[0]} "
                f"to {PROGRESSIVE_STAGES[-1]} objects.",
                fonts["body"],
                MUTED,
                center=(480, 248),
            )
            stats = [
                ("STAGES", len(PROGRESSIVE_STAGES)),
                ("CORRECT", run.total_correct),
            ]
            for index, (caption, value) in enumerate(stats):
                tile = pygame.Rect(0, 0, 124, 104)
                tile.center = (410 + index * 140, 352)
                draw_panel(screen, tile, BOARD, radius=14, border=BORDER)
                draw_text(screen, str(value), fonts["count"], TEXT, center=(tile.centerx, tile.centery - 10))
                draw_text(
                    screen, caption, fonts["label"], SUBTLE, tracked=True,
                    center=(tile.centerx, tile.bottom - 22),
                )
            play_again_button.label = "Play again"
            play_again_button.draw(screen, fonts["button"])
            result_menu_button.draw(screen, fonts["button"])
        elif state == "game_over":
            draw_panel(screen, result_card, SURFACE, radius=24, border=BORDER, shadow=28)
            screen.blit(result_icon(False, 76), result_icon(False, 76).get_rect(center=(480, 132)))
            draw_text(screen, "Game over", fonts["result"], DANGER, center=(480, 208))
            draw_text(
                screen,
                f"You reached stage {run.stage + 1} of {len(PROGRESSIVE_STAGES)} "
                f"with {run.total_correct} correct answers.",
                fonts["body"],
                MUTED,
                center=(480, 248),
            )
            if missing_object is not None and selected_choice is not None:
                draw_object_tile(screen, fonts, selected_choice, (400, 352), "YOUR PICK", DANGER)
                draw_object_tile(screen, fonts, missing_object, (560, 352), "MISSING", SUCCESS)
            game_over_menu_button.draw(screen, fonts["button"])
        else:
            correct = state == "result"
            if mode == "progressive":
                stage_number = run.stage + 1
                if last_outcome == "stage_cleared":
                    title = f"Stage {stage_number} cleared!"
                    message = (
                        f"Next up: stage {stage_number + 1} with "
                        f"{PROGRESSIVE_STAGES[run.stage + 1]} objects."
                    )
                else:
                    title = "Correct!"
                    message = (
                        f"{run.correct_in_stage} of {CORRECT_PER_STAGE} correct "
                        f"on stage {stage_number}."
                    )
                play_again_button.label = "Next stage" if last_outcome == "stage_cleared" else "Continue"
            else:
                title = "Correct!" if correct else "Not quite"
                message = (
                    "Great memory — you found the missing object."
                    if correct
                    else "Here's what you picked and what was missing."
                )
                play_again_button.label = "Play again"
            draw_panel(screen, result_card, SURFACE, radius=24, border=BORDER, shadow=28)
            screen.blit(result_icon(correct, 76), result_icon(correct, 76).get_rect(center=(480, 132)))
            draw_text(screen, title, fonts["result"], SUCCESS if correct else DANGER, center=(480, 208))
            draw_text(screen, message, fonts["body"], MUTED, center=(480, 248))
            if missing_object is not None:
                if correct or selected_choice is None:
                    draw_object_tile(screen, fonts, missing_object, (480, 352), "MISSING", SUCCESS)
                else:
                    draw_object_tile(screen, fonts, selected_choice, (400, 352), "YOUR PICK", DANGER)
                    draw_object_tile(screen, fonts, missing_object, (560, 352), "MISSING", SUCCESS)
            play_again_button.draw(screen, fonts["button"])
            result_menu_button.draw(screen, fonts["button"])

        pygame.display.flip()
        clock.tick(FPS)

    pygame.quit()


if __name__ == "__main__":
    main()
