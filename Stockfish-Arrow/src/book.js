// GPL-3.0-or-later. Opening book lookup. The data comes from src/book-data.js,
// which `node build.mjs` generates from the readable lines in src/openings.js.

/** Position identity used by the book: placement, side to move, castling. */
export function bookKey(fen) {
  return String(fen).trim().split(/\s+/).slice(0, 3).join(' ');
}

/**
 * The book move for this position from the first enabled opening that knows
 * it, or null. `enabledIds` is tried in order, so callers decide priority.
 */
export function bookMove(book, fen, enabledIds) {
  const key = bookKey(fen);
  for (const id of enabledIds) {
    const move = book[id]?.[key];
    if (move) return {uci: move, openingId: id};
  }
  return null;
}
