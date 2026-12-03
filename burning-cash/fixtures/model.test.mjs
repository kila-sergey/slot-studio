import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { zstdDecompressSync } from 'node:zlib';
import { interpretBook } from '../src/game/model.ts';

const readFixture = (file) => readFileSync(new URL(`./frontend-math/${file}`, import.meta.url));
const { settings: { config: slot }, modes: [{ events, weights: weightsFile }] } = JSON.parse(readFixture('index.json').toString('utf8'));
const readLines = (file) => zstdDecompressSync(readFixture(file)).toString('utf8').trimEnd().split('\n');
const books = readLines(events).map((line) => JSON.parse(line));
const weights = readLines(weightsFile).map((line) => line.split(',').map(Number));
const round = { multiplier: 1.3, totalWin: 1.3 };

test('recorded outcomes decode to the configured board, wins and payouts', () => {
  const expected = [
    { lines: [], scatter: 0 },
    { lines: [1], scatter: 0 },
    { lines: [0, 1, 5, 15], scatter: 0 },
    { lines: [], scatter: 0.9 },
    { lines: [1], scatter: 0.9 },
  ];
  assert.equal(books.length, expected.length);
  assert.equal(weights.length, expected.length);
  for (const [index, book] of books.entries()) {
    const [id, , payout] = weights[index];
    const multiplier = payout / book.betCredit;
    const model = interpretBook(book, { multiplier, totalWin: multiplier }, slot);
    assert.equal(book.id, id);
    assert.deepEqual(model.base.board, book.events[0].board);
    assert.deepEqual(model.base.wins.map(({ line }) => line), expected[index].lines);
    assert.equal(model.scatter?.win ?? 0, expected[index].scatter);
    const shown = model.base.wins.reduce((total, { win }) => total + win, model.scatter?.win ?? 0);
    assert.ok(Math.abs(shown - multiplier) < 1e-10);
  }
});

test('explicit credits are independent of the platform payout and cap', () => {
  const book = structuredClone(books[1]);
  book.betCredit = 10;
  book.payoutMultiplier = 4;
  book.events[1].wins[0].win = 4;
  const model = interpretBook(book, { multiplier: 0.4, totalWin: 0.1 }, slot);
  assert.equal(model.base.wins[0].win, 0.4);
  assert.equal(model.totalWin, 0.1);
});

test('a saved legacy book still accepts wins in multiples of the total bet', () => {
  const events = structuredClone(books[1].events);
  events[1].wins[0].win = 0.4;
  assert.equal(interpretBook({ events }, { multiplier: 0.4, totalWin: 0.4 }, 3).base.wins[0].win, 0.4);
});

test('rejects unsupported, misplaced or inconsistent versioned records', () => {
  const invalidRecords = [
    [(book) => { book.schema = 'burning-cash/book@2'; }, /unsupported/i],
    [(book) => { book.events[0].board[0].push('GEAR'); }, /reveal/i],
    [(book) => { book.events[0].board[0][0] = 'UNKNOWN'; }, /reveal/i],
    [(book) => { book.events[1].wins[0].positions[1].row = 3; }, /position/i],
    [(book) => { book.events[1].wins[0].positions[1].row = 1; }, /position/i],
    [(book) => { book.events.push(book.events[1]); }, /event order/i],
    [(book) => { book.payoutMultiplier += 1; }, /payout/i],
  ];
  for (const [change, error] of invalidRecords) {
    const book = structuredClone(books[4]);
    change(book);
    assert.throws(() => interpretBook(book, round, slot), error);
  }
});
