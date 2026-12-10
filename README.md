# Stockfish Arrow

A Chrome extension that shows the next best move on chess.com, powered by a local Stockfish engine.

The extension lives in [`Stockfish-Arrow/`](Stockfish-Arrow/). `STOCKF~1.ZIP` is the same folder packed for download.

## What it does

- **Best-move arrow** from Stockfish 17.1 Lite, running entirely on your computer.
- **Human moves** (switch): keeps suggestions to moves a person would find, and steps around "computer moves" that only work through deep calculation.
- **Top 3 moves** (switch): draws the three best moves with their numbers on the arrows. Green is an ordinary move, orange a sacrifice the engine backs, gray a move only an engine would find.
- **Sacrifice finder** (switch): asks the engine to judge every sacrifice in the position and shows one when it wins the game or material, or at least holds up.
- **Openings** (tick boxes): plays your chosen openings from a built-in book, then hands over to the engine.
  - As White: Vienna Game, King's Gambit, Evans Gambit, Fried Liver Attack, Danish Gambit, Smith-Morra Gambit, Alien Gambit, Queen's Gambit.
  - As Black: Caro-Kann, French, Dutch, Stafford Gambit, Englund Gambit, Budapest Gambit, Albin Countergambit, Benko Gambit.

## Install

1. Download this repository (or just the zip) and extract it to a permanent folder.
2. Open `chrome://extensions`, turn on Developer mode, click **Load unpacked** and choose the `Stockfish-Arrow` folder (the one containing `manifest.json`).
3. Open a chess.com board and click **Enable arrow** in the floating panel.

Full instructions, how each feature decides, and the fair-play note are in [`Stockfish-Arrow/README.txt`](Stockfish-Arrow/README.txt).

## Development

Run these inside `Stockfish-Arrow/` (Node 20 or newer):

```bash
node build.mjs
```

```bash
node --test tests/*.test.mjs
```

`build.mjs` regenerates `content.bundle.js` and the opening book `src/book-data.js`. Opening lines are written in ordinary notation in `src/openings.js`.
