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
- Press Esc to return to the menu. After an answer, choose **Play again** or **Main menu**.

Object generation lives in `spawn_random_objects()`. The test round is prepared by `create_test_round()` and its choices by `create_answer_choices()`.
