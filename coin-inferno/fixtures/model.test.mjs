import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { zstdDecompressSync } from 'node:zlib';
import { loadArtifact } from '@artubeplate/core/math';
import { MockRgs } from '@artubeplate/core/testing';
import { interpretBook } from '../src/game/model.ts';

const readFixture = (file) => readFileSync(new URL(`./frontend-math/${file}`, import.meta.url));
const manifest = JSON.parse(readFixture('index.json').toString('utf8'));
const { settings: { config: slot }, modes: [{ events, weights: weightsFile }] } = manifest;
const readLines = (file) => zstdDecompressSync(readFixture(file)).toString('utf8').trimEnd().split('\n');
const books = readLines(events).map((line) => JSON.parse(line));
const weights = readLines(weightsFile).map((line) => line.split(',').map(Number));
const round = { multiplier: 1.3, totalWin: 1.3 };
const bonusBook = JSON.parse(readFileSync(new URL('./hold-and-win-direct.json', import.meta.url), 'utf8'));
const bonusRound = { multiplier: 26, totalWin: 26 };

test('recorded outcomes decode to the configured board, wins and payouts', () => {
  const expected = [
    { lines: [], scatter: 0 },
    { lines: [1], scatter: 0 },
    { lines: [0, 1, 5, 15], scatter: 0 },
    { lines: [], scatter: 0.9 },
    { lines: [1], scatter: 0.9 },
    { lines: [], scatter: 0 },
    { lines: [], scatter: 0 },
    { lines: [], scatter: 0 },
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
    assert.equal(model.holdAndWin?.win ?? 0, index >= bonusBook.id ? multiplier : 0);
    const shown = model.base.wins.reduce((total, { win }) => total + win, model.scatter?.win ?? 0);
    assert.ok(Math.abs(shown + (model.holdAndWin?.win ?? 0) - multiplier) < 1e-10);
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

test('a saved versioned book from before the rename decodes identically', () => {
  const saved = { ...bonusBook, schema: 'burning-cash/book@1' };
  assert.deepEqual(interpretBook(saved, bonusRound, slot), interpretBook(bonusBook, bonusRound, slot));
});

test('rejects unsupported, misplaced or inconsistent versioned records', () => {
  const invalidRecords = [
    [(book) => { book.schema = 'coin-inferno/book@2'; }, /unsupported/i],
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

for (const fixture of ['hold-and-win-direct.json', 'hold-and-win-lucky-time.json']) {
  const bonusBook = JSON.parse(readFileSync(new URL('./' + fixture, import.meta.url), 'utf8'));
  test('Mock RGS delivers and restores ' + fixture, async (t) => {
    const math = await loadArtifact('https://fixture.invalid/', {
      fetch: async (url) => new Response(readFixture(new URL(url).pathname.slice(1))),
    });
    const rgs = new MockRgs({ math, balance: 100, allowedBets: [1], latency: 0 });
    t.after(() => rgs.dispose());
    await rgs.connect();
    const session = await rgs.session();
    rgs.forceRow('base', bonusBook.id);
    const response = await rgs.spin({ gameMode: 'base', betIndex: 0 });
    assert.equal(response.totalWin, 26);
    assert.equal(response.balance, 125);
    assert.deepEqual(response.spinResult.payload, bonusBook);

    const model = interpretBook(response.spinResult.payload, {
      multiplier: response.spinResult.winMultiplier,
      totalWin: response.totalWin,
    }, session.gameSettings.config);
    const feature = model.holdAndWin;
    assert.deepEqual(feature.columnHeights, [4, 5, 6, 5, 4]);
    assert.equal(feature.initialAttempts, 3);
    assert.equal(feature.coins.length, 6);
    assert.deepEqual(feature.coins.filter(coin => coin.added).map(coin => coin.source),
      fixture.includes('lucky-time') ? [{ reel: 0, row: 0 }, { reel: 4, row: 0 }] : []);
    assert.deepEqual(feature.coins[3], { kind: 'coin', source: { reel: 2, row: 2 }, reel: 2, row: 5, added: false, win: 1 });
    assert.deepEqual(feature.steps.map(({ attemptsLeft }) => attemptsLeft), [2, 3, 3, 2, 1, 0]);
    assert.deepEqual(feature.steps[1].columnWins, [{ reel: 0, win: 4 }]);
    assert.deepEqual(feature.steps[2].newCells, [{ reel: 4, row: 0, kind: 'collect', win: 11 }]);
    assert.equal(feature.endReason, 'attemptsExhausted');
    assert.equal(feature.win, 26);
    assert.equal(model.totalWin, response.totalWin);

    const restored = await rgs.session();
    assert.equal(restored.balance, 125);
    assert.deepEqual(interpretBook(restored.round.payload, {
      multiplier: restored.round.winMultiplier,
      totalWin: restored.round.totalWin,
    }, restored.gameSettings.config), model);
  });

}

test('full-board fixture preserves Collect sources and awards each completed column', () => {
  const full = JSON.parse(readFileSync(new URL('./hold-and-win-board-full.json', import.meta.url), 'utf8'));
  assert.deepEqual(books[full.id], full);
  const bonus = interpretBook(full, { multiplier: 103, totalWin: 103 }, slot).holdAndWin;
  const cells = [...bonus.coins, ...bonus.steps.flatMap(step => step.newCells)];
  const sum = cells.filter(cell => cell.kind === 'coin').reduce((total, cell) => total + cell.win, 0);
  const collectors = cells.filter(cell => cell.kind === 'collect');
  assert.equal(cells.length, 24);
  assert.equal(collectors.length, 2);
  assert.ok(collectors.every(cell => cell.win === sum));
  assert.deepEqual(bonus.steps.flatMap(step => step.columnWins).map(prize => prize.reel), [0, 1, 2, 3, 4]);
  assert.equal(bonus.endReason, 'boardFull');
  assert.equal(bonus.win, 103);
  assert.equal(bonus.steps.at(-1).attemptsLeft, 3);
});

test('requires at least six revealed coins for direct entry', () => {
  const belowThreshold = structuredClone(bonusBook);
  const [reveal, start] = belowThreshold.events;
  reveal.board[4][0] = 'COIL';
  start.coins.pop();
  assert.throws(() => interpretBook(belowThreshold, bonusRound, slot), /at least 6 starting coins/i);
  const noWin = { multiplier: 0, totalWin: 0 };
  assert.equal(interpretBook({ ...belowThreshold, events: [reveal], payoutMultiplier: 0 }, noWin, slot).holdAndWin, null);
  assert.throws(() => interpretBook({ ...bonusBook, events: [bonusBook.events[0]], payoutMultiplier: 0 }, noWin, slot), /missing Hold & Win start/i);

  const aboveThreshold = structuredClone(bonusBook);
  aboveThreshold.events[0].board[4][2] = 'COIN';
  aboveThreshold.events[1].coins.push({ source: { reel: 4, row: 2 }, reel: 4, row: 3, win: 100 });
  aboveThreshold.events[4].newCells[0].win += 100;
  aboveThreshold.payoutMultiplier = 2800;
  aboveThreshold.events.at(-1).win = 2800;
  assert.equal(interpretBook(aboveThreshold, { multiplier: 28, totalWin: 28 }, slot).holdAndWin.coins.length, 7);
});

test('passes through an added sixth coin and an already credited platform payout', () => {
  const book = structuredClone(bonusBook);
  book.events[0].board[0][0] = 'GEAR';
  book.events[1].coins[0].added = true;
  const model = interpretBook(book, { multiplier: 26, totalWin: 10 }, slot);
  assert.equal(model.holdAndWin.coins[0].added, true);
  assert.equal(model.holdAndWin.win, 26);
  assert.equal(model.totalWin, 10);
});

test('keeps base line and Scatter wins alongside the feature payout', () => {
  const book = structuredClone(bonusBook);
  const { board } = book.events[0];
  const line = [{ reel: 0, row: 1 }, { reel: 1, row: 0 }, { reel: 2, row: 1 }];
  const scatter = [{ reel: 2, row: 0 }, { reel: 3, row: 0 }, { reel: 4, row: 2 }];
  for (const { reel, row } of line) board[reel][row] = 'FUSE';
  for (const { reel, row } of scatter) board[reel][row] = 'SCATTER';
  book.events.splice(1, 0,
    { type: 'winInfo', wins: [{ line: 11, symbol: 'FUSE', count: 3, win: 30, positions: line }] },
    { type: 'scatterWin', count: 3, win: 90, positions: scatter },
  );
  book.payoutMultiplier = 2720;
  const model = interpretBook(book, { multiplier: 27.2, totalWin: 27.2 }, slot);
  assert.equal(model.base.wins[0].win, 0.3);
  assert.equal(model.scatter.win, 0.9);
  assert.equal(model.holdAndWin.win, 26);
});

test('accepts a round that fills the board', () => {
  const book = structuredClone(bonusBook);
  const [reveal, start] = book.events;
  start.columnHeights = [3, 2, 1, 1, 2];
  const startingRows = [0, 2, 1, 0, 0, 0];
  start.coins.forEach((coin, i) => { coin.row = startingRows[i]; });
  const lastStep = {
    type: 'holdAndWinStep', attemptsLeft: 3, columnWins: [{ reel: 0, win: 400 }],
    newCells: [
      { reel: 0, row: 1, kind: 'coin', win: 300 },
      { reel: 1, row: 0, kind: 'coin', win: 100 },
      { reel: 4, row: 1, kind: 'collect', win: 1200 },
    ],
  };
  book.events = [reveal, start, lastStep, { type: 'holdAndWinEnd', reason: 'boardFull', win: 2800 }];
  book.payoutMultiplier = 2800;
  const model = interpretBook(book, { multiplier: 28, totalWin: 28 }, slot);
  assert.equal(model.holdAndWin.endReason, 'boardFull');
  assert.equal(model.holdAndWin.steps.length, 1);
});

test('rejects corrupt Hold & Win sequences and amounts', () => {
  const invalidRecords = [
    [(book) => { book.events[1].coins[1].source.row = 0; }, /transfer source/i],
    [(book) => { book.events[3].newCells[0].row = 1; }, /already occupied/i],
    [(book) => { book.events[3].columnWins[0].reel = 1; }, /column award/i],
    [(book) => { book.events[4].columnWins = book.events[3].columnWins; }, /column award/i],
    [(book) => { book.events[4].attemptsLeft = 1; }, /attempts counter/i],
    [(book) => { book.events.splice(-1, 0, book.events.at(-2)); }, /step order/i],
    [(book) => { book.events.at(-1).reason = 'boardFull'; }, /end reason/i],
    [(book) => { book.events.at(-1).win += 100; }, /feature win/i],
    [(book) => { book.payoutMultiplier += 100; }, /book payout/i],
  ];
  for (const [change, error] of invalidRecords) {
    const book = structuredClone(bonusBook);
    change(book);
    assert.throws(() => interpretBook(book, bonusRound, slot), error);
  }
});
