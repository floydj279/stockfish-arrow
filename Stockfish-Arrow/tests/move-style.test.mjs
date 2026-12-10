import test from 'node:test';
import assert from 'node:assert/strict';
import {
  winPercent, scoreRank, parsePlacement, exchangeGain, materialOffers, confirmOffer, sacrificeCandidates,
  materialSwing, pickSacrifice, describeSacrifice, pickHumanMove, glanceFrom, rankMoves, SACRIFICE_MIN,
} from '../src/move-style.js';

const cp = value => ({type: 'cp', value});
const mate = value => ({type: 'mate', value});
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
// 1.e4 e6 2.d4 d5 3.Nc3 Nf6 4.e5 Nfd7 5.Nf3 Bb4 6.Bd3 O-O: the classic Bxh7+ position.
const GREEK_GIFT = 'rnbq1rk1/pppn1ppp/4p3/3pP3/1b1P4/2NB1N2/PPP2PPP/R1BQK2R w KQ - 5 7';
// 1.e4 e5 2.Nf3 d6 3.Bc4 Bg4 4.Nc3 g6: Nxe5 leaves the queen en prise (Legal's mate).
const LEGAL_TRAP = 'rn1qkbnr/ppp2p1p/3p2p1/4p3/2B1P1b1/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 0 5';
const sq = name => 'abcdefgh'.indexOf(name[0]) + 8 * (Number(name[1]) - 1);

test('win chance is symmetric, monotonic and saturates at mate', () => {
  assert.equal(winPercent(cp(0)), 50);
  assert.ok(Math.abs(winPercent(cp(100)) + winPercent(cp(-100)) - 100) < 1e-9);
  assert.ok(winPercent(cp(300)) > winPercent(cp(100)));
  assert.equal(winPercent(mate(3)), 100);
  assert.equal(winPercent(mate(-2)), 0);
  assert.equal(winPercent(undefined), 50);
});

test('score ranking prefers quicker mates and slower losses', () => {
  assert.ok(scoreRank(mate(1)) > scoreRank(mate(4)));
  assert.ok(scoreRank(mate(4)) > scoreRank(cp(900)));
  assert.ok(scoreRank(cp(-900)) > scoreRank(mate(-6)));
  assert.ok(scoreRank(mate(-6)) > scoreRank(mate(-1)));
});

test('static exchange counts defenders, x-rays and the right to stop', () => {
  // Pawn takes an undefended knight.
  assert.equal(exchangeGain(parsePlacement('4k3/8/8/3n4/4P3/8/8/4K3 w - - 0 1'), sq('d5'), 'w'), 3);
  // Queen takes a pawn that a pawn defends: not worth it, so the gain is zero.
  assert.equal(exchangeGain(parsePlacement('4k3/2p5/3p4/8/8/8/3Q4/4K3 w - - 0 1'), sq('d6'), 'w'), 0);
  // Doubled rooks win a pawn defended once: RxP, RxR, RxR.
  assert.equal(exchangeGain(parsePlacement('3rk3/8/8/3p4/8/8/3R4/3RK3 w - - 0 1'), sq('d5'), 'w'), 1);
  // A king cannot recapture on a square that stays attacked.
  assert.equal(exchangeGain(parsePlacement('8/8/8/8/8/2k5/3p4/3RK3 w - - 0 1'), sq('d2'), 'w'), 1);
  assert.equal(exchangeGain(parsePlacement('8/8/8/8/8/2k5/3r4/3RK3 b - - 0 1'), sq('d1'), 'b'), 0);
});

test('quiet positions contain no sacrifices', () => {
  assert.deepEqual(sacrificeCandidates(START), []);
  assert.ok(materialOffers(START).every(move => move.offered === 0));
});

test('the Greek gift and a queen offer are recognised as sacrifices', () => {
  const gift = sacrificeCandidates(GREEK_GIFT).find(move => move.san === 'Bxh7+');
  assert.ok(gift, 'Bxh7+ should be a candidate');
  assert.equal(gift.offered, 2);            // bishop for a pawn
  const legal = sacrificeCandidates(LEGAL_TRAP).find(move => move.san === 'Nxe5');
  assert.equal(legal.offered, 5);           // queen for a bishop and a pawn
  assert.equal(legal.lostPiece, 'q');
  // Ordinary developing moves are not on the list.
  assert.ok(!sacrificeCandidates(GREEK_GIFT).some(move => move.san === 'O-O'));
});

test('material that is lost whatever happens is not called a sacrifice', () => {
  // A knight check forks king and rook: every legal move loses the rook.
  const forked = '4k3/8/8/8/8/8/2n5/R3K3 w - - 0 1';
  const offers = materialOffers(forked);
  assert.ok(offers.length > 0 && offers.every(move => move.lost === 5 && move.offered === 0));
  assert.deepEqual(sacrificeCandidates(forked), []);
});

test('a pinned attacker does not make a move a sacrifice once confirmed', () => {
  // The knight on d5 is pinned to its king by the b3 bishop, so the queen on f4 is safe.
  const fen = '6k1/8/8/3n4/5Q2/1B6/8/6K1 w - - 0 1';
  const quiet = materialOffers(fen).find(move => move.san === 'Kg2');
  assert.equal(quiet.lost, 9);                       // the fast pass ignores the pin
  assert.equal(confirmOffer(quiet).lost, 0);         // the rules say the knight cannot move
});

test('material swing follows the engine line and stops at an illegal move', () => {
  assert.deepEqual(materialSwing(GREEK_GIFT, ['d3h7', 'g8h7', 'f3g5', 'h7g8', 'd1h5']), {swing: -2, plies: 5});
  assert.deepEqual(materialSwing(START, ['e2e4', 'e7e5', 'a1a8']), {swing: 0, plies: 2});
});

test('a winning sacrifice is chosen and described', () => {
  const lines = [
    {move: 'd3h7', score: cp(410), depth: 20, pv: ['d3h7', 'g8h7', 'f3g5', 'h7g8', 'd1h5']},
    {move: 'f3g5', score: cp(160), depth: 20, pv: ['f3g5']},
  ];
  const pick = pickSacrifice({fen: GREEK_GIFT, best: lines[0], lines});
  assert.equal(pick.san, 'Bxh7+');
  assert.equal(pick.verdict, 'winning');
  assert.equal(pick.isBest, true);
  assert.match(describeSacrifice(pick), /^Bishop sacrifice that wins/);
});

test('sacrifices are graded by what the engine says they achieve', () => {
  const best = {move: 'e1g1', score: cp(40)};
  const grade = (score, pv = ['d3h7']) => pickSacrifice({fen: GREEK_GIFT, best, lines: [{move: 'd3h7', score, pv}]})?.verdict;
  assert.equal(grade(mate(5)), 'mate');
  assert.equal(grade(cp(250)), 'winning');
  assert.equal(grade(cp(30)), 'sound');
  assert.equal(grade(cp(-10)), 'speculative');
  assert.equal(grade(cp(-150)), undefined);          // too much worse than the best move
  // Bishop for pawn, then the queen is won back: +9 +1 -3.
  const regains = ['d3h7', 'g8h7', 'f3g5', 'd8g5', 'c1g5'];
  assert.equal(grade(cp(120), regains), 'material');
});

test('a hopeful sacrifice never replaces a forced mate or a losing one a good move', () => {
  const lines = [{move: 'd3h7', score: cp(600), pv: ['d3h7']}];
  assert.equal(pickSacrifice({fen: GREEK_GIFT, best: {move: 'f3g5', score: mate(4)}, lines}), null);
  assert.equal(pickSacrifice({fen: GREEK_GIFT, best: {move: 'f3g5', score: cp(900)}, lines: [{move: 'd3h7', score: cp(150), pv: []}]}), null);
  // Moves that are not sacrifices are ignored even with a great score.
  assert.equal(pickSacrifice({fen: GREEK_GIFT, best: {move: 'e1g1', score: cp(40)}, lines: [{move: 'e1g1', score: cp(40), pv: []}]}), null);
  assert.equal(pickSacrifice({fen: START, best: {move: 'e2e4', score: cp(30)}, lines: []}), null);
});

test('human mode keeps a natural engine move', () => {
  const fen = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';
  const lines = [{move: 'f1b5', score: cp(40)}, {move: 'd2d4', score: cp(38)}, {move: 'f1c4', score: cp(30)}];
  const pick = pickHumanMove({fen, lines, glance: glanceFrom(lines)});
  assert.equal(pick.move, 'f1b5');
  assert.equal(pick.changed, false);
  assert.deepEqual(pick.skipped, []);
});

test('human mode steps around a move that only works deep in the calculation', () => {
  const lines = [{move: 'f3e5', score: cp(180)}, {move: 'd2d4', score: cp(95)}, {move: 'h2h3', score: cp(75)}];
  const glance = glanceFrom([{move: 'f3e5', score: cp(-280)}, {move: 'd2d4', score: cp(115)}, {move: 'h2h3', score: cp(76)}]);
  const pick = pickHumanMove({fen: LEGAL_TRAP, lines, glance});
  assert.equal(pick.move, 'd2d4');
  assert.equal(pick.changed, true);
  assert.equal(pick.engineBest, 'f3e5');
  assert.ok(pick.skipped.includes('only works deep in the calculation'));
  assert.ok(pick.skipped.includes('gives up material'));
});

test('human mode never gives up too much to look natural', () => {
  // The alternatives are far worse, so the sacrifice stays.
  const lines = [{move: 'f3e5', score: cp(400)}, {move: 'd2d4', score: cp(20)}];
  const glance = glanceFrom([{move: 'f3e5', score: cp(-280)}, {move: 'd2d4', score: cp(20)}]);
  const pick = pickHumanMove({fen: LEGAL_TRAP, lines, glance});
  assert.equal(pick.move, 'f3e5');
  assert.equal(pick.changed, false);
  assert.deepEqual(pick.skipped, []);
  assert.ok(pick.unusual.includes('gives up material'));     // kept, and the caller can say why it is unusual
});

test('human mode replaces an odd-looking move only when the alternative costs little', () => {
  const fen = 'r1bq1rk1/ppp2ppp/2np1n2/2b1p3/2B1P3/2PP1N2/PP1N1PPP/R1BQ1RK1 w - - 0 8';
  const near = pickHumanMove({fen, lines: [{move: 'b2b4', score: cp(50)}, {move: 'f1e1', score: cp(48)}]});
  assert.equal(near.move, 'f1e1');
  assert.deepEqual(near.skipped, ['flank pawn lunge']);
  const far = pickHumanMove({fen, lines: [{move: 'b2b4', score: cp(50)}, {move: 'f1e1', score: cp(20)}]});
  assert.equal(far.move, 'b2b4');
});

test('human mode plays short forced mates and prefers the recapture', () => {
  const mateIn1 = '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1';
  const forced = pickHumanMove({fen: mateIn1, lines: [{move: 'd1d8', score: mate(1)}, {move: 'h2h3', score: cp(700)}]});
  assert.equal(forced.move, 'd1d8');
  // After 1.e4 e5 2.Nf3 Nf6 3.Nxe5 Nc6 4.d4?? the knight on e5 can simply be taken.
  const fen = 'r1bqkb1r/pppp1ppp/2n2n2/4N3/4P3/8/PPPP1PPP/RNBQKB1R b KQkq - 0 4';
  const pick = pickHumanMove({fen, lines: [{move: 'c6e5', score: cp(240)}, {move: 'd8e7', score: cp(20)}], lastTo: 'e5'});
  assert.equal(pick.move, 'c6e5');
  assert.ok(pick.tags.includes('recapture'));
});

test('human mode tolerates missing data', () => {
  assert.equal(pickHumanMove({fen: START, lines: []}), null);
  assert.equal(glanceFrom([]), null);
  const pick = pickHumanMove({fen: START, lines: [{move: 'e2e4', score: cp(30)}], glance: null});
  assert.equal(pick.move, 'e2e4');
});

test('top moves are numbered in engine order and colour-coded by kind', () => {
  const lines = [
    {move: 'd3h7', score: cp(393), pv: ['d3h7', 'g8h7', 'f3g5', 'h7g8', 'd1h5'], depth: 18},
    {move: 'f3g5', score: cp(171), pv: ['f3g5'], depth: 18},
    {move: 'h2h4', score: cp(154), pv: ['h2h4'], depth: 18},
    {move: 'a2a3', score: cp(111), pv: ['a2a3'], depth: 18},
  ];
  const ranked = rankMoves({fen: GREEK_GIFT, lines});
  assert.deepEqual(ranked.map(entry => [entry.rank, entry.move]), [[1, 'd3h7'], [2, 'f3g5'], [3, 'h2h4']]);
  assert.equal(ranked[0].kind, 'sacrifice');
  assert.equal(ranked[0].sacrifice.verdict, 'winning');
  assert.equal(ranked[0].weak, false);
  assert.equal(ranked[2].kind, 'best');
  assert.equal(ranked[1].weak, true, 'a move far behind the first choice is flagged');
});

test('a move that only works deep in the calculation is an engine-only move', () => {
  const lines = [
    {move: 'g1f3', score: cp(40), pv: ['g1f3'], depth: 20},
    {move: 'e2e4', score: cp(35), pv: ['e2e4'], depth: 20},
    {move: 'd2d4', score: cp(30), pv: ['d2d4'], depth: 20},
  ];
  // At a glance Nf3 looked about 20 points worse than e4; the deep search prefers it.
  const glance = glanceFrom([{move: 'e2e4', score: cp(40)}, {move: 'd2d4', score: cp(35)}, {move: 'g1f3', score: cp(-190)}]);
  const ranked = rankMoves({fen: START, lines, glance});
  assert.deepEqual(ranked.map(entry => entry.kind), ['engine', 'best', 'best']);
  // Without a glance nothing can be called engine-only.
  assert.deepEqual(rankMoves({fen: START, lines}).map(entry => entry.kind), ['best', 'best', 'best']);
});

test('a move that looks bad and is bad is ordinary, not engine-only', () => {
  const lines = [{move: 'e2e4', score: cp(40), pv: []}, {move: 'd2d4', score: cp(35), pv: []}, {move: 'g2g4', score: cp(-180), pv: []}];
  const glance = glanceFrom([{move: 'e2e4', score: cp(40)}, {move: 'd2d4', score: cp(35)}, {move: 'g2g4', score: cp(-190)}]);
  const ranked = rankMoves({fen: START, lines, glance});
  assert.equal(ranked[2].kind, 'best');
  assert.equal(ranked[2].weak, true);
});

test('top moves cope with short lists, duplicates and forced mates', () => {
  assert.deepEqual(rankMoves({fen: START, lines: []}), []);
  const two = rankMoves({fen: START, lines: [{move: 'e2e4', score: cp(30)}, {move: 'e2e4', score: cp(30)}, {move: 'd2d4', score: cp(20)}]});
  assert.deepEqual(two.map(entry => [entry.rank, entry.move]), [[1, 'e2e4'], [2, 'd2d4']]);
  // A mate in one is never greyed out, even if a quick look missed it.
  const fen = '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1';
  const glance = glanceFrom([{move: 'd1d8', score: cp(-300)}, {move: 'g1f1', score: cp(300)}]);
  const ranked = rankMoves({fen, lines: [{move: 'd1d8', score: mate(1), pv: ['d1d8']}, {move: 'g1f1', score: cp(300), pv: []}], glance});
  assert.equal(ranked[0].kind, 'best');
  assert.equal(ranked[1].weak, true);
});

test('an unsound sacrifice among the top moves is not painted as a sacrifice', () => {
  // Nxe5 offers the queen; here the engine says it loses, so it is just a bad move.
  const lines = [{move: 'd2d4', score: cp(90), pv: []}, {move: 'h2h3', score: cp(70), pv: []}, {move: 'f3e5', score: cp(-400), pv: ['f3e5', 'g4d1']}];
  const ranked = rankMoves({fen: LEGAL_TRAP, lines});
  assert.equal(ranked[2].kind, 'best');
  assert.equal(ranked[2].sacrifice, null);
  assert.equal(ranked[2].weak, true);
  // With the engine behind it, the same move is a sacrifice.
  const sound = rankMoves({fen: LEGAL_TRAP, lines: [{move: 'f3e5', score: cp(166), pv: ['f3e5', 'g4d1', 'c4f7', 'e8e7', 'c3d5']}, lines[0], lines[1]]});
  assert.equal(sound[0].kind, 'sacrifice');
});

test('top moves keep the engine\'s choice first and order the rest by score', () => {
  const lines = [{move: 'e2e4', score: cp(30)}, {move: 'a2a3', score: cp(-20)}, {move: 'd2d4', score: cp(25)}, {move: 'g1f3', score: cp(28)}];
  assert.deepEqual(rankMoves({fen: START, lines}).map(entry => entry.move), ['e2e4', 'g1f3', 'd2d4']);
  // Black to move: scores are from the mover's side, so the order is the same way round.
  const black = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
  const replies = [{move: 'e7e5', score: cp(-25)}, {move: 'a7a6', score: cp(-60)}, {move: 'c7c5', score: cp(-30)}];
  assert.deepEqual(rankMoves({fen: black, lines: replies}).map(entry => entry.move), ['e7e5', 'c7c5', 'a7a6']);
});
