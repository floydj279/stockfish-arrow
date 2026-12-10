// GPL-3.0-or-later. Move selection for the "Human moves" and "Sacrifice finder" modes.
//
// Everything here is a pure function of a position and engine output, so it
// can be unit-tested without a browser or an engine.
import {Chess} from '../vendor/chess.mjs';

export const PIECE_VALUE = {p: 1, n: 3, b: 3, r: 5, q: 9, k: 0};
const PIECE_NAME = {p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king'};
const FILES = 'abcdefgh';

/** Smallest material offer (in pawns) that counts as a real sacrifice. */
export const SACRIFICE_MIN = 2;
/** How many win-chance points a human-style move may give up to the engine's top choice. */
export const HUMAN_TOLERANCE = 5;
/** The same allowance when the top choice only works deep in the calculation. */
export const HUMAN_TOLERANCE_DEEP = 12;
/** How many win-chance points a sacrifice may give up and still be suggested. */
export const SACRIFICE_TOLERANCE = 8;
/** Search depth that stands in for "what a quick look at the board shows". */
export const GLANCE_DEPTH = 6;
/** A move this many win-chance points behind the best-looking one at a glance hides its point. */
export const GLANCE_GAP = 6;

/** Engine score (side to move's view) as a 0-100 chance of winning. */
export function winPercent(score) {
  if (!score) return 50;
  if (score.type === 'mate') return score.value > 0 ? 100 : 0;
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * score.value)) - 1);
}

/** Orders scores from best to worst for the side to move; quicker mates rank higher. */
export function scoreRank(score) {
  if (!score) return 0;
  if (score.type === 'mate') return score.value > 0 ? 1e6 - score.value : -1e6 - score.value;
  return score.value;
}

// ---- A small board model for static exchange evaluation -------------------

const index = square => FILES.indexOf(square[0]) + 8 * (Number(square[1]) - 1);
const squareName = i => FILES[i % 8] + (Math.floor(i / 8) + 1);
const colorOf = piece => (piece === piece.toUpperCase() ? 'w' : 'b');
const typeOf = piece => piece.toLowerCase();

/** FEN placement -> array of 64 piece letters (a1 = 0, h8 = 63) or null. */
export function parsePlacement(fen) {
  const board = new Array(64).fill(null);
  const ranks = fen.split(' ')[0].split('/');
  for (let r = 0; r < 8; r++) {
    let file = 0;
    for (const char of ranks[r]) {
      if (/\d/.test(char)) file += Number(char);
      else board[(7 - r) * 8 + file++] = char;
    }
  }
  return board;
}

const KNIGHT_STEPS = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
const KING_STEPS = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
const ROOK_RAYS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const BISHOP_RAYS = [[1, 1], [1, -1], [-1, 1], [-1, -1]];

/** Squares of `color` pieces that attack `target` (pins are not considered). */
function attackersOf(board, target, color) {
  const found = [];
  const file = target % 8, rank = Math.floor(target / 8);
  const at = (f, r) => (f < 0 || f > 7 || r < 0 || r > 7 ? undefined : board[r * 8 + f]);
  const mine = (piece, type) => piece && colorOf(piece) === color && typeOf(piece) === type;
  const pawnRank = rank + (color === 'w' ? -1 : 1);
  for (const df of [-1, 1]) if (mine(at(file + df, pawnRank), 'p')) found.push(pawnRank * 8 + file + df);
  for (const [df, dr] of KNIGHT_STEPS) if (mine(at(file + df, rank + dr), 'n')) found.push((rank + dr) * 8 + file + df);
  for (const [df, dr] of KING_STEPS) if (mine(at(file + df, rank + dr), 'k')) found.push((rank + dr) * 8 + file + df);
  const slide = (rays, types) => {
    for (const [df, dr] of rays) {
      let f = file + df, r = rank + dr;
      while (f >= 0 && f <= 7 && r >= 0 && r <= 7) {
        const piece = board[r * 8 + f];
        if (piece) {
          if (colorOf(piece) === color && types.includes(typeOf(piece))) found.push(r * 8 + f);
          break;
        }
        f += df; r += dr;
      }
    }
  };
  slide(ROOK_RAYS, 'rq');
  slide(BISHOP_RAYS, 'bq');
  return found;
}

/**
 * Static exchange evaluation: the material `side` wins by starting a capture
 * sequence on `target`, each side recapturing with its cheapest piece and
 * free to stop. Never negative.
 */
export function exchangeGain(board, target, side) {
  const victim = board[target];
  if (!victim || colorOf(victim) === side) return 0;
  const other = side === 'w' ? 'b' : 'w';
  const attackers = attackersOf(board, target, side)
    .sort((a, b) => (PIECE_VALUE[typeOf(board[a])] || 99) - (PIECE_VALUE[typeOf(board[b])] || 99));
  for (const from of attackers) {
    const piece = board[from];
    const promotes = typeOf(piece) === 'p' && (target >= 56 || target < 8);
    board[from] = null;
    board[target] = promotes ? (side === 'w' ? 'Q' : 'q') : piece;
    // A king may not capture onto a defended square.
    const legal = typeOf(piece) !== 'k' || !attackersOf(board, target, other).length;
    const gain = legal
      ? PIECE_VALUE[typeOf(victim)] + (promotes ? 8 : 0) - exchangeGain(board, target, other)
      : null;
    board[from] = piece;
    board[target] = victim;
    if (gain !== null) return Math.max(0, gain);
  }
  return 0;
}

/** The most `side` can win with one capture sequence anywhere on the board. */
function bestCapture(board, side) {
  let gain = 0, square = null;
  for (let i = 0; i < 64; i++) {
    if (!board[i] || colorOf(board[i]) === side) continue;
    const value = exchangeGain(board, i, side);
    if (value > gain) { gain = value; square = i; }
  }
  return {gain, square};
}

/**
 * Describe every legal move's material risk.
 *
 * `offered` is how much material the move leaves for the opponent to win by
 * straightforward captures, beyond what the move itself takes and beyond any
 * loss that no move can avoid. A move with `offered >= SACRIFICE_MIN` is a
 * sacrifice: it only makes sense if something bigger comes back.
 *
 * This pass is fast and ignores pins and checks; confirmOffer() applies the
 * full rules to the few moves that matter.
 */
export function materialOffers(fen) {
  const game = new Chess(fen);
  const opponent = game.turn() === 'w' ? 'b' : 'w';
  const moves = game.moves({verbose: true}).map(move => {
    const board = parsePlacement(move.after);
    const taken = (move.captured ? PIECE_VALUE[move.captured] : 0) + (move.promotion ? PIECE_VALUE[move.promotion] - 1 : 0);
    const reply = bestCapture(board, opponent);
    return {
      uci: move.from + move.to + (move.promotion || ''), san: move.san, from: move.from, to: move.to,
      color: move.color, piece: move.piece, captured: move.captured || null, promotion: move.promotion || null,
      castle: /[kq]/.test(move.flags), check: /[+#]$/.test(move.san), after: move.after,
      taken, lost: reply.gain,
      lostPiece: reply.square === null ? null : typeOf(board[reply.square]),
      lostSquare: reply.square === null ? null : squareName(reply.square),
    };
  });
  const baseline = moves.length ? Math.max(0, Math.min(...moves.map(move => move.lost - move.taken))) : 0;
  return moves.map(move => ({...move, baseline, offered: move.lost - move.taken - baseline}));
}

/**
 * Re-measure one move's offer with the real rules for the opponent's first
 * capture: a pinned piece cannot take, and a check must be answered first.
 */
export function confirmOffer(offer) {
  let lost = 0, lostPiece = null, lostSquare = null;
  for (const reply of new Chess(offer.after).moves({verbose: true})) {
    if (!reply.captured) continue;
    const value = PIECE_VALUE[reply.captured] + (reply.promotion ? PIECE_VALUE[reply.promotion] - 1 : 0)
      - exchangeGain(parsePlacement(reply.after), index(reply.to), offer.color);
    if (value > lost) { lost = value; lostPiece = reply.captured; lostSquare = reply.to; }
  }
  return {...offer, lost, lostPiece, lostSquare, offered: lost - offer.taken - offer.baseline};
}

function sacrificeName(move) {
  if (!move.lostPiece) return 'sacrifice';
  if (move.lostPiece === 'r' && move.offered <= 2 && move.taken >= 3) return 'exchange sacrifice';
  return `${PIECE_NAME[move.lostPiece]} sacrifice`;
}

/** Legal moves that give up at least SACRIFICE_MIN pawns of material, biggest offer first. */
export function sacrificeCandidates(fen, offers = materialOffers(fen)) {
  return offers.filter(move => move.offered >= SACRIFICE_MIN).sort((a, b) => b.offered - a.offered);
}

/** Material balance change for the side to move after playing out `pv` (pawn units). */
export function materialSwing(fen, pv = []) {
  const game = new Chess(fen);
  const mover = game.turn();
  let swing = 0, plies = 0;
  for (const uci of pv) {
    let move;
    try { move = game.move({from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4]}); }
    catch { break; }
    const gain = (move.captured ? PIECE_VALUE[move.captured] : 0) + (move.promotion ? PIECE_VALUE[move.promotion] - 1 : 0);
    swing += move.color === mover ? gain : -gain;
    plies++;
  }
  return {swing, plies};
}

/**
 * Choose a sacrifice worth playing, or null.
 *
 * best:       {move, score} - the engine's top choice in this position.
 * lines:      [{move, score, pv, depth}] - engine verdicts on candidate moves.
 * candidates: output of sacrificeCandidates().
 *
 * A sacrifice is suggested only when the engine's own evaluation backs it:
 * it must keep at least a level game and stay close to the best move.
 */
export function pickSacrifice({fen, best, lines = [], candidates = sacrificeCandidates(fen)}) {
  if (!best?.move || !candidates.length) return null;
  const byMove = new Map(candidates.map(candidate => [candidate.uci, candidate]));
  const bestWin = winPercent(best.score);
  const bestMates = best.score?.type === 'mate' && best.score.value > 0;
  let chosen = null;
  for (const line of lines) {
    const rough = byMove.get(line.move);
    if (!rough || !line.score) continue;
    const mates = line.score.type === 'mate' && line.score.value > 0;
    const win = winPercent(line.score);
    const loss = Math.max(0, bestWin - win);
    if (bestMates && !mates) continue;            // never trade a forced mate for a hope
    if (win < 45 || loss > SACRIFICE_TOLERANCE) continue;
    const candidate = confirmOffer(rough);
    if (candidate.offered < SACRIFICE_MIN) continue;   // the piece was never really en prise
    const {swing, plies} = materialSwing(fen, line.pv);
    let verdict;
    if (mates) verdict = 'mate';
    else if (line.score.value >= 200) verdict = 'winning';
    else if (plies >= 4 && swing >= 1) verdict = 'material';
    else verdict = loss <= 3 ? 'sound' : 'speculative';
    const option = {move: line.move, san: candidate.san, offered: candidate.offered, kind: sacrificeName(candidate),
      score: line.score, pv: line.pv || [], depth: line.depth, verdict, loss, swing, isBest: line.move === best.move};
    if (!chosen || scoreRank(option.score) > scoreRank(chosen.score)
      || (scoreRank(option.score) === scoreRank(chosen.score) && option.offered > chosen.offered)) chosen = option;
  }
  return chosen;
}

/** Plain-language summary of a pickSacrifice() result. */
export function describeSacrifice(pick) {
  const kind = pick.kind[0].toUpperCase() + pick.kind.slice(1);
  switch (pick.verdict) {
    case 'mate': return `${kind} that forces mate in ${pick.score.value}.`;
    case 'winning': return `${kind} that wins: the engine sees a decisive advantage.`;
    case 'material': return `${kind} that wins material back with interest (about +${pick.swing} in the engine's line).`;
    case 'sound': return `Sound ${pick.kind}: the engine sees full compensation.`;
    default: return `Speculative ${pick.kind}: playable, but a little below the engine's safest move.`;
  }
}

// ---- Human-style move choice ----------------------------------------------

const homeRank = color => (color === 'w' ? '1' : '8');
const DEEP = 'only works deep in the calculation';
const UNNATURAL = new Set(['gives up material', DEEP, 'retreats home', 'king walk', 'flank pawn lunge', 'loose pawn']);

/**
 * Score how natural a move looks to a human, in win-chance points.
 * Positive is more natural. `glanceGap` is how far behind the best-looking
 * move this one was in a shallow search (null when that is unknown).
 */
export function naturalness({offer, fen, glanceGap, lastTo}) {
  const fields = fen.split(' ');
  const fullmove = Number(fields[5]) || 1;
  const queensOn = /q/i.test(fields[0]);
  const inCheck = new Chess(fen).isCheck();
  const tags = [];
  let score = 0;
  const add = (points, tag) => { score += points; tags.push(tag); };

  if (offer.captured && lastTo && offer.to === lastTo && offer.offered < 1) add(3, 'recapture');
  else if (offer.captured && offer.offered < 1) add(offer.taken - offer.lost >= 1 ? 2 : 1, 'capture');
  if (offer.check) add(0.5, 'check');
  if (offer.castle) add(1.5, 'castles');
  if (fullmove <= 15 && 'nb'.includes(offer.piece) && offer.from[1] === homeRank(fields[1]) && offer.to[1] !== homeRank(fields[1])) add(1, 'develops');
  if (fullmove <= 10 && offer.piece === 'p' && 'de'.includes(offer.from[0]) && 'de'.includes(offer.to[0]) && !offer.captured) add(0.5, 'centre pawn');

  if (offer.offered >= SACRIFICE_MIN) add(-4, 'gives up material');
  else if (offer.offered >= 1) add(-1, 'loose pawn');
  if (!offer.captured && 'nbq'.includes(offer.piece) && offer.to[1] === homeRank(fields[1]) && offer.from[1] !== homeRank(fields[1])) add(-1.5, 'retreats home');
  if (offer.piece === 'k' && !offer.castle && !inCheck && queensOn && !offer.captured) add(-1.5, 'king walk');
  if (offer.piece === 'p' && 'abgh'.includes(offer.from[0]) && !offer.captured && queensOn
    && Math.abs(Number(offer.to[1]) - Number(offer.from[1])) === 2) add(-0.75, 'flank pawn lunge');

  // A move that looks clearly worse at a glance but turns out fine only works
  // because of something deep in the calculation: the classic "computer move".
  if (glanceGap !== null && glanceGap >= GLANCE_GAP) add(-Math.min(4, glanceGap * 0.5), DEEP);
  return {score, tags};
}

/** Shallow-search scores for every move, from engine candidate lines: {best, moves: {uci: score}}. */
export function glanceFrom(lines = []) {
  const scored = lines.filter(line => line?.move && line.score);
  if (!scored.length) return null;
  const best = scored.reduce((top, line) => (scoreRank(line.score) > scoreRank(top.score) ? line : top));
  return {best: best.score, moves: Object.fromEntries(scored.map(line => [line.move, line.score]))};
}

/**
 * Pick the move a strong human would plausibly play.
 *
 * lines:  engine candidates, best first: [{move, score, pv, depth}]
 * glance: glanceFrom() of a shallow search, when available
 * lastTo: destination square of the opponent's last move, when known
 *
 * The engine's first choice stands unless it looks like a "computer move"
 * (see UNNATURAL). Then the most natural candidate replaces it, provided it
 * stays within HUMAN_TOLERANCE win-chance points of the first choice. When
 * the first choice only works deep in the calculation, any candidate without
 * that problem is preferred, up to HUMAN_TOLERANCE_DEEP points.
 * The result is always one of `lines`.
 */
export function pickHumanMove({fen, lines, glance = null, lastTo = null, offers = materialOffers(fen)}) {
  const best = lines?.[0];
  if (!best?.move) return null;
  const bestWin = winPercent(best.score);
  const result = (line, extra) => ({move: line.move, score: line.score, pv: line.pv || [], depth: line.depth,
    engineBest: best.move, changed: line.move !== best.move, loss: Math.max(0, bestWin - winPercent(line.score)),
    tags: [], skipped: [], unusual: [], ...extra});
  // Short forced mates: follow the engine exactly.
  if (best.score?.type === 'mate' && best.score.value > 0 && best.score.value <= 3) return result(best, {tags: ['forced mate']});
  const byMove = new Map(offers.map(offer => [offer.uci, offer]));
  const glanceBest = glance?.best ? winPercent(glance.best) : null;
  const rated = [];
  for (const line of lines) {
    const offer = byMove.get(line.move);
    if (!offer || !line.score) continue;
    const loss = Math.max(0, bestWin - winPercent(line.score));
    if (loss > HUMAN_TOLERANCE_DEEP) continue;
    const seen = glanceBest === null ? null : glance.moves?.[line.move];
    const glanceGap = seen ? Math.max(0, glanceBest - winPercent(seen)) : null;
    const natural = naturalness({offer, fen, glanceGap, lastTo});
    rated.push({line, loss, tags: natural.tags, total: natural.score - loss});
  }
  const first = rated.find(entry => entry.line === best);
  const odd = first ? first.tags.filter(tag => UNNATURAL.has(tag)) : [];
  if (!first || !odd.length) return result(best, {tags: first?.tags || []});
  const top = entries => entries.reduce((a, b) => (b.total > a.total ? b : a));
  let chosen;
  if (odd.includes(DEEP)) {
    const visible = rated.filter(entry => !entry.tags.includes(DEEP));
    chosen = visible.length ? top(visible) : first;
  } else {
    chosen = top(rated.filter(entry => entry.loss <= HUMAN_TOLERANCE));
  }
  // `skipped` explains a replaced first choice; `unusual` one that had to stay.
  return result(chosen.line, chosen.line === best ? {tags: chosen.tags, unusual: odd} : {tags: chosen.tags, skipped: odd});
}

// ---- Top moves, colour-coded ----------------------------------------------

/** A move this many win-chance points behind the best one is marked as much worse. */
export const WEAK_LOSS = 15;

/**
 * Classify the engine's best `count` moves for display, numbered from 1.
 *
 * lines:  engine candidates, best first: [{move, score, pv, depth}]
 * glance: glanceFrom() of a shallow search, when available
 *
 * Each result has a `kind`:
 *   'sacrifice' - a real material sacrifice the engine backs (see pickSacrifice)
 *   'engine'    - looks clearly worse at a glance but holds up in the deep
 *                 search: a move only an engine would find
 *   'best'      - an ordinary move
 * `weak` marks a move far behind the first choice, whatever its kind.
 */
export function rankMoves({fen, lines, glance = null, lastTo = null, offers = materialOffers(fen), count = 3}) {
  const best = lines?.[0];
  if (!best?.move) return [];
  const bestWin = winPercent(best.score);
  const byMove = new Map(offers.map(offer => [offer.uci, offer]));
  const candidates = sacrificeCandidates(fen, offers);
  const glanceBest = glance?.best ? winPercent(glance.best) : null;
  const ranked = [];
  // The engine's first choice stays first. The rest go best score first: the
  // engine can report them out of order when its last depth was cut short.
  const rest = lines.slice(1).filter(line => line?.move).sort((a, b) => scoreRank(b.score) - scoreRank(a.score));
  for (const line of [best, ...rest]) {
    if (ranked.length >= count) break;
    if (!line?.move || ranked.some(entry => entry.move === line.move)) continue;
    const offer = byMove.get(line.move);
    const loss = Math.max(0, bestWin - winPercent(line.score));
    const seen = glanceBest === null ? null : glance.moves?.[line.move];
    const glanceGap = seen ? Math.max(0, glanceBest - winPercent(seen)) : null;
    const tags = offer ? naturalness({offer, fen, glanceGap, lastTo}).tags : [];
    const sacrifice = pickSacrifice({fen, best, lines: [line], candidates});
    const shortMate = line.score?.type === 'mate' && line.score.value > 0 && line.score.value <= 3;
    // Hidden point: it looked bad at a glance, and the deep search won most of that back.
    const hidden = glanceGap !== null && glanceGap >= GLANCE_GAP && loss <= HUMAN_TOLERANCE_DEEP && glanceGap - loss >= GLANCE_GAP;
    const kind = sacrifice ? 'sacrifice' : hidden && !shortMate ? 'engine' : 'best';
    ranked.push({rank: ranked.length + 1, move: line.move, score: line.score, pv: line.pv || [], depth: line.depth,
      kind, loss, weak: loss >= WEAK_LOSS, tags, sacrifice});
  }
  return ranked;
}
