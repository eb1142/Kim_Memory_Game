# Kim's Memory Game

A visual memory game for Chrome, Edge and other Chromium browsers. It opens as
an 800×600 toolbar popup and needs no build step and no permissions.

## Install

1. Open `chrome://extensions` (or `edge://extensions`).
2. Turn on **Developer mode**.
3. Click **Load unpacked** and choose this project's folder.
4. Pin the extension and click its toolbar icon to play.

After editing the code, click the reload icon on the extension's card in
`chrome://extensions`.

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
ends the game and shows your totals.

**Scoring:** each correct answer earns 1000 points, minus 50 for every whole
second the round takes, never below 0. The clock starts when the board
appears, so study time counts too. Your score and the points still on offer
are shown at the top left while you study and answer.

**Leaderboard:** when a run ends, its score is saved if it makes your top 5.
That includes runs left early with Esc or Main menu, or by closing the popup;
they keep the points earned so far. Open the leaderboard from the menu (or
press L) or from the Game over screen. Scores are stored in the browser's
local storage for the extension.

## Code

Everything is in `popup.js`. The settings are at the top, including
`PROGRESSIVE_STAGES` and `CORRECT_PER_STAGE` for progressive mode, and
`MAX_POINTS`, `POINTS_LOST_PER_SECOND` and `LEADERBOARD_SIZE` for scoring. Next comes
the game logic (`spawnRandomObjects`, `createTestRound`, `createAnswerChoices`
and the progressive-run helpers), then the canvas drawing and input handling.
