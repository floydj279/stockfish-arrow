import test from 'node:test';
import assert from 'node:assert/strict';
import {Chess} from '../vendor/chess.mjs';
import {OPENINGS, compileBook} from '../src/openings.js';
import {OPENING_LIST, BOOK_DATA} from '../src/book-data.js';
import {bookKey, bookMove} from '../src/book.js';

const after = moves => {
  const game = new Chess();
  for (const san of moves.split(' ').filter(Boolean)) game.move(san);
  return game.fen();
};
const START = new Chess().fen();

test('every opening line is legal and no opening contradicts itself', () => {
  const book = compileBook(Chess);          // throws on an illegal move or a conflict
  assert.equal(Object.keys(book).length, OPENINGS.length);
  for (const opening of OPENINGS) {
    assert.match(opening.id, /^[a-z-]+$/);
    assert.ok(['w', 'b'].includes(opening.side));
    assert.ok(Object.keys(book[opening.id]).length >= 20, `${opening.name} is too thin`);
  }
  assert.equal(new Set(OPENINGS.map(opening => opening.id)).size, OPENINGS.length);
});

test('the generated book matches the readable lines (run node build.mjs after editing)', () => {
  assert.deepEqual(BOOK_DATA, compileBook(Chess));
  assert.deepEqual(OPENING_LIST, OPENINGS.map(({id, name, side}) => ({id, name, side})));
});

test('every book move is legal in its position', () => {
  for (const [id, moves] of Object.entries(BOOK_DATA)) {
    const side = OPENINGS.find(opening => opening.id === id).side;
    for (const [key, uci] of Object.entries(moves)) {
      assert.equal(key.split(' ')[1], side, `${id} stores a move for the wrong side`);
      const game = new Chess(`${key} - 0 1`);
      assert.ok(game.move({from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4]}), `${id}: ${uci} in ${key}`);
    }
  }
});

test('the requested openings are present and start with their defining moves', () => {
  const first = {vienna: 'e2e4', 'kings-gambit': 'e2e4', 'queens-gambit': 'd2d4', 'alien-gambit': 'e2e4'};
  for (const [id, uci] of Object.entries(first)) assert.equal(bookMove(BOOK_DATA, START, [id]).uci, uci);
  assert.equal(bookMove(BOOK_DATA, after('e4'), ['caro-kann']).uci, 'c7c6');
  assert.equal(bookMove(BOOK_DATA, after('e4'), ['french']).uci, 'e7e6');
  assert.equal(bookMove(BOOK_DATA, after('d4'), ['dutch']).uci, 'f7f5');
  assert.equal(bookMove(BOOK_DATA, after('e4 e5'), ['vienna']).uci, 'b1c3');
  assert.equal(bookMove(BOOK_DATA, after('e4 e5 Nc3 Nf6'), ['vienna']).uci, 'f2f4');
  // The Alien Gambit knight sacrifice itself.
  assert.equal(bookMove(BOOK_DATA, after('e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nf6 Ng5 h6'), ['alien-gambit']).uci, 'g5f7');
  for (const id of ['evans-gambit', 'fried-liver', 'danish-gambit', 'smith-morra', 'stafford-gambit', 'englund-gambit', 'budapest-gambit', 'albin', 'benko-gambit']) {
    assert.ok(BOOK_DATA[id], `${id} is missing`);
  }
});

test('the book stays silent outside the opening and for the other side', () => {
  assert.equal(bookMove(BOOK_DATA, after('d4'), ['caro-kann']), null);      // wrong first move
  assert.equal(bookMove(BOOK_DATA, after('e4 c6'), ['caro-kann']), null);   // White to move
  assert.equal(bookMove(BOOK_DATA, START, ['caro-kann', 'french', 'dutch']), null);
  assert.equal(bookMove(BOOK_DATA, START, []), null);
  assert.equal(bookMove(BOOK_DATA, START, ['no-such-opening']), null);
});

test('transpositions are found and move counters do not matter', () => {
  // The Queen's Gambit Declined reached through 1...Nf6 and 1...e6.
  const direct = after('d4 d5 c4 e6 Nc3 Nf6');
  const indirect = after('d4 Nf6 c4 e6 Nc3 d5');
  assert.equal(bookKey(direct), bookKey(indirect));
  assert.equal(bookMove(BOOK_DATA, indirect, ['queens-gambit']).uci, 'c1g5');
  const renumbered = direct.replace(/ \d+ \d+$/, ' 7 31');
  assert.equal(bookMove(BOOK_DATA, renumbered, ['queens-gambit']).uci, 'c1g5');
});

test('when several enabled openings fit, the first in the given order wins', () => {
  assert.deepEqual(bookMove(BOOK_DATA, START, ['vienna', 'queens-gambit']), {uci: 'e2e4', openingId: 'vienna'});
  assert.deepEqual(bookMove(BOOK_DATA, START, ['queens-gambit', 'vienna']), {uci: 'd2d4', openingId: 'queens-gambit'});
  // A full repertoire: one opening answers each first move.
  const repertoire = ['vienna', 'smith-morra', 'alien-gambit', 'caro-kann', 'dutch'];
  assert.equal(bookMove(BOOK_DATA, after('e4 c5'), repertoire).openingId, 'smith-morra');
  assert.equal(bookMove(BOOK_DATA, after('e4 c6'), repertoire).openingId, 'alien-gambit');
  assert.equal(bookMove(BOOK_DATA, after('d4'), repertoire).openingId, 'dutch');
  assert.equal(bookMove(BOOK_DATA, after('e4'), repertoire).openingId, 'caro-kann');
});
