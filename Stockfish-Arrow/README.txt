STOCKFISH ARROW — Chrome extension, version 1.2.0

INSTALL (no Node, Python, API key, or subscription needed)
1. Extract this ZIP into a permanent folder. Keep all files together.
2. Open chrome://extensions in Google Chrome.
3. Turn on Developer mode in the upper-right corner.
4. Click Load unpacked and choose THIS folder (the one containing manifest.json).
5. Refresh any Chess.com tab that was already open.
6. Open a board and click Enable arrow in the floating Stockfish Arrow panel.
   You can also pin the extension and click its icon, or press Alt+Shift+S.

USE
- Open before the first move for automatic position tracking. The extension
  reads the rendered board, tracks legal moves, and draws Stockfish's suggestion.
- The arrow supports either board orientation and follows scrolling/resizing.
- Drag the panel by its header; use the minus button to collapse it.
- Think time ranges from 0.5 to 10 seconds. More time can improve the result.
  The displayed move is the engine's best result for that search, not a proof
  of a mathematically perfect move. The engine is Stockfish 17.1 Lite, single
  threaded, with its smaller bundled neural network.
- The score uses White's perspective; +1.00 favors White by about one pawn.
- Nothing moves automatically. Click your own moves.
- Pause arrow stops analysis and removes the arrow.

HUMAN MOVES (switch in the panel, off by default)
Keeps the suggestion to moves a person would actually find. The engine's first
choice stands unless it looks like a "computer move": it gives up material, it
only works because of something deep in the calculation, or it is an
odd-looking retreat, king move or flank pawn lunge. In that case the most
natural of the engine's five best moves is shown instead, and the panel says
which engine move was passed over and why.
- "Deep in the calculation" is measured, not guessed: the engine first takes a
  quick shallow look at every move, then a full search. A move that looks
  clearly bad in the quick look but good in the full search hides its point.
- The replacement is never much worse. It may give up at most 5 points of
  winning chance (about half a pawn in a level position), or 12 points when
  the engine's choice only works by deep calculation. If nothing natural is
  that close, the engine's move stays. Forced mates in three or fewer are
  always shown.
- This is a set of rules of thumb, not a model of human play. Expect it to
  agree with the engine most of the time.
- Comparing five candidate moves makes each search a little shallower than
  the plain arrow at the same think time.

SACRIFICE FINDER (switch in the panel, off by default)
Checks every move that gives up material (two pawns' worth or more: a piece
for a pawn, the exchange, a piece, the queen) and asks the engine to judge
them. If one holds up, it gets an orange arrow and a verdict:
- Forced mate / Winning: the engine sees mate or a decisive advantage.
- Wins material: the engine's line gets the material back with interest.
- Sound: the engine sees full compensation.
- Speculative: playable, but a little below the engine's safest move.
A sacrifice is only shown if the engine rates the position at least level
afterwards and it costs no more than 8 points of winning chance against the
best move; it never replaces a forced mate. The panel also names the engine's
safest move so you can compare. When no sacrifice passes, you get the normal
arrow and "No sound sacrifice found".
- When the best move is not itself a sacrifice, the candidates get a second
  search, so the arrow takes up to twice the think time.
- The verdict is the engine's at that think time. Use Deep or Maximum before
  trusting a speculative sacrifice.
With both switches on, a sacrifice that passes is shown first; otherwise the
human-style move is.

TOP 3 MOVES (switch in the panel, off by default)
Draws the engine's three best moves at once, each with its number (1, 2, 3)
on the arrow, and lists them with their scores in the panel.
- Green is an ordinary move.
- Orange is a sacrifice the engine backs (the same test as the Sacrifice
  finder, so it shows even when that switch is off).
- Gray is a move only an engine would find: it looks clearly worse in the
  quick shallow look but holds up in the full search.
- The thick arrow is the move the panel recommends; the other two are thinner.
  A move far behind the first choice (15 points of winning chance or more) is
  faded and marked "much worse": in some positions there are not three good
  moves.
- Numbers follow the engine's order. With Human moves on, the thick green
  arrow may be number 2 or 3, and the engine move it passed over turns gray.
  If the recommended move is outside the best three, it is drawn as an extra
  arrow with its own number, or "!" for a sacrifice found by the second search.
- A book move from a ticked opening is still shown alone, in blue.
- Comparing three moves makes each search a little shallower than the plain
  arrow at the same think time.

OPENINGS (in the panel, all off by default)
Tick the openings you want to play. While the game follows a ticked opening,
the arrow is blue and shows the book move at once, without an engine search.
When the opponent leaves the book, or the line ends, the engine takes over.
- When you are White: Vienna Game (with the Vienna Gambit), King's Gambit,
  Evans Gambit, Fried Liver Attack, Danish Gambit, Smith-Morra Gambit,
  Alien Gambit (against the Caro-Kann), Queen's Gambit.
- When you are Black: Caro-Kann, French, Dutch, Stafford Gambit, Englund
  Gambit, Budapest Gambit, Albin Countergambit, Benko Gambit.
- You can tick several, for example Vienna and Smith-Morra as White with
  Caro-Kann and Dutch as Black. If two ticked openings fit the same position,
  the one higher in the list is used.
- An opening only speaks for its own side: with only Black openings ticked,
  White's moves still come from the engine.
- Book moves follow the opening, not the engine. Gambits such as the Alien,
  Stafford and Englund are objectively worse than the engine's choice by
  design; that is the price of the opening.
- The lines are in src/openings.js in ordinary notation and are easy to
  extend. Run "node build.mjs" afterwards.

IF YOU OPEN AN EXISTING POSITION
Piece locations alone do not reveal side to move, castling rights, en passant,
or move counters. Open Position setup and paste the current full FEN. The FEN
must match the board on screen. Alternatively, choose White/Black to move,
check the castling rights still available, and specify an en passant target
square if one exists, then click Use board + these settings. Unchecked rights
mean no castling; '-' means no en passant. That alternative starts counters
at 0 and 1, so use a full FEN when move counters matter.

The extension tracks subsequent single legal moves. If it misses multiple
moves, you switch variations, or return after the tab was hidden, resynchronize
using FEN if requested. Multiple visible boards: the largest visible supported
board is used. Standard chess only; Chess960 and other variants are unsupported.

PRACTICE / QUICK CHECK
Click the extension icon on a non-Chess.com tab to open the bundled practice
board. Select Mate in one, then Enable arrow: the expected move is Rd8#.
Flip the board and the arrow should remain on d1–d8.
- Sacrifice test: turn on Sacrifice finder; the orange arrow should show Bxh7+.
- Human moves test: the plain arrow shows Nxe5, which leaves the queen to be
  taken. Turn on Human moves and it should change to a quiet move such as d4.
- Starting position: tick an opening and the blue arrow follows it.

FAIR PLAY
Use for analysis, finished games, and bot practice. Chess.com prohibits engine
help in games against other users, including Daily games, and may close an
account for violations. Bot games are exempt under its published policy:
https://www.chess.com/legal/fair-play
The extension does not determine whether a board belongs to a permitted game.
You are responsible for choosing where to enable it.

PRIVACY / PERMISSIONS
All analysis runs locally in the bundled engine. No API keys, account access,
screen capture, analytics, or remote engine service. Only your panel choices
(think time, the two switches, ticked openings) are stored locally. It reads board elements on chess.com and www.chess.com.
The offscreen permission runs Stockfish in a worker; storage saves the panel choices.
No cookies, passwords, browsing history, or chess positions are uploaded.

TROUBLESHOOTING
- No panel: confirm the extension is enabled, allow it on Chess.com, and refresh.
- Position setup needed: follow the FEN/setup instructions above.
- Analysis unavailable: pause/enable again; if extension was reloaded, refresh
  Chess.com. Check chrome://extensions > Stockfish Arrow > Errors.
- Engine startup can take a moment on slower machines.
- Only the largest DOM-based Chess.com board is supported; site updates may
  require a board-reader update. It cannot read screenshots or canvas boards.
- Keep the extracted folder: Chrome loads files from that exact location.

SOURCE AND DEVELOPMENT
Source is included under src/. content.bundle.js is the generated content script
and src/book-data.js is the generated opening book; both come from
node build.mjs (Node 20+). Rebuild after changing anything under src/.
Run unit tests: node --test tests/*.test.mjs
Read licenses/SOURCES.txt for upstream dependency provenance and source code.
The extension's original code is licensed GPL-3.0-or-later; the bundled Stockfish
and chess.js retain their respective notices. Not affiliated with Chess.com.
