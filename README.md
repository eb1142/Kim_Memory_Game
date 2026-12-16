# Kim's Memory Game

A small Python + pygame-ce starter for a visual memory game. pygame-ce is a
pygame-compatible package and still uses `import pygame` in the code.

## Setup

1. Activate the project's Python environment.
2. Install the dependency with `pip install -r requirements.txt`.
3. Run `python main.py`.

## How to play

- In the menu, use **- / +** or the arrow keys to choose 3–10 objects.
- Click **Start game** or press Enter/Space, then study the objects.
- Click **Begin test** or press Enter. One object is removed; click an option or press its number key (1–4, including the numpad).
  The wrong options are look-alikes: always one with the same shape in another colour and one with the same colour but another shape.
- Press Esc to return to the menu. After an answer, choose **Play again** or **Main menu** (Enter also plays again).

### Progressive mode

Click **Progressive mode** in the menu (or press P). You start with 3 objects;
5 correct answers clear a stage and the next stage adds one more object, up to
10. One wrong answer ends the run: a Game over screen shows what you picked
and how far you got, then takes you back to the main menu. The dots at the top
right show progress through the current stage. Clearing the 10-object stage
ends the game and shows your totals. The stages and the
answers needed are set by `PROGRESSIVE_STAGES` and `CORRECT_PER_STAGE` (the
same names are used in both versions).

Object generation lives in `spawn_random_objects()`. The test round is prepared by `create_test_round()` and its choices by `create_answer_choices()`.

## Browser extension (Chrome, Edge and other Chromium browsers)

The `chrome-extension/` folder holds a JavaScript version of the game that opens
as an 800×600 toolbar popup. It needs no build step and no permissions.

1. Open `chrome://extensions` (or `edge://extensions`).
2. Turn on **Developer mode**.
3. Click **Load unpacked** and choose the `chrome-extension` folder.
4. Pin the extension and click its toolbar icon to play.

The rules match the Python version. The game is in `popup.js`: the logic is at
the top (`spawnRandomObjects`, `createTestRound`, `createAnswerChoices`), and the
canvas drawing comes after it. After editing, click the reload icon on the
extension's card in `chrome://extensions`.
