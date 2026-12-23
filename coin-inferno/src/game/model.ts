// The book → the view model. `interpretBook` is PURE: it folds the book's ordered event list
// (the payload the platform hands over untouched as `spinResult.payload`) into a structured round
// the Present phases walk: a base stage, its wins and an optional feature.
// The credited round win is the platform's (`info.totalWin`).
//
// Versioned Coin Inferno books use explicit credits and validated events. Legacy books accept
// the template and Stake Engine event shapes for saved rounds and imported math.

import type { RoundInfo } from '@artubeplate/core';
import type { SlotConfig } from '@artubeplate/core/rules';

export type Board = string[][]; // [reel][row]
export interface Cell {
  reel: number;
  row: number;
}
export interface WildPos extends Cell {
  mult: number;
}
export interface WinLine {
  line: number;
  symbol: string;
  count: number;
  /** × TOTAL bet. */
  win: number;
  mult: number;
  cells: Cell[];
}
export interface Stage {
  board: Board;
  wilds: WildPos[];
  wins: WinLine[];
}
export interface ScatterHit {
  count: number;
  win: number;
  cells: Cell[];
}
export interface FreeSpin extends Stage {
  /** Spins this spin added (a retrigger), 0 otherwise. */
  retrigger: number;
}
export interface FreeRound {
  totalSpins: number;
  spins: FreeSpin[];
}
export interface HoldAndWinCell extends Cell {
  kind: 'coin' | 'collect';
  /** × total bet. */
  win: number;
}
export interface HoldAndWinTransfer extends HoldAndWinCell {
  kind: 'coin';
  source: Cell;
  added: boolean;
}
export interface HoldAndWinColumnWin {
  reel: number;
  /** × total bet. */
  win: number;
}
export interface HoldAndWinStep {
  newCells: HoldAndWinCell[];
  attemptsLeft: number;
  columnWins: HoldAndWinColumnWin[];
}
export interface HoldAndWinRound {
  columnHeights: number[];
  initialAttempts: number;
  coins: HoldAndWinTransfer[];
  initialColumnWins: HoldAndWinColumnWin[];
  steps: HoldAndWinStep[];
  endReason: 'attemptsExhausted' | 'boardFull';
  /** Feature win as × total bet, before the platform cap. */
  win: number;
}
export interface SpinModel {
  base: Stage;
  respins: Stage[];
  scatter: ScatterHit | null;
  free: FreeRound | null;
  holdAndWin: HoldAndWinRound | null;
  /** The platform's credited win (after any cap) — for the big-win beat. */
  totalWin: number;
  /** × base bet. */
  multiplier: number;
}

/** The current and legacy payload shapes. */
export type Book = { schema?: string; betCredit?: number; payoutMultiplier?: number; events?: unknown[]; state?: unknown[] } | unknown[];

type Ev = Record<string, unknown> & { type?: string };
const num = (v: unknown, d = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v !== '' && Number.isFinite(Number(v)) ? Number(v) : d);

/** A board cell may be `"H1"` or `{ name: "H1", … }` (math-sdk). */
const cellId = (c: unknown): string => (typeof c === 'string' ? c : c && typeof c === 'object' && 'name' in c ? String((c as { name: unknown }).name) : String(c));

/** Normalize a board to [reel][row] ids, dropping math-sdk padding rows when present. */
export function normalizeBoard(raw: unknown, rows: number): Board {
  if (!Array.isArray(raw)) return [];
  return raw.map((col) => {
    const ids = Array.isArray(col) ? col.map(cellId) : [];
    return ids.length === rows + 2 ? ids.slice(1, rows + 1) : ids.slice(0, rows);
  });
}

const cells = (raw: unknown): Cell[] =>
  Array.isArray(raw) ? raw.filter((p) => p && typeof p === 'object').map((p) => ({ reel: num((p as Ev).reel), row: num((p as Ev).row) })) : [];

function toWins(raw: unknown): WinLine[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((w): w is Ev => !!w && typeof w === 'object')
    .map((w) => {
      const meta = (w.meta && typeof w.meta === 'object' ? w.meta : {}) as Ev;
      return {
        line: num(w.line ?? meta.lineIndex, -1),
        symbol: String(w.symbol ?? ''),
        count: num(w.count ?? w.kind),
        win: num(w.win),
        mult: num(w.mult ?? meta.multiplier ?? meta.globalMult, 1),
        cells: cells(w.positions),
      };
    });
}

/** 1 when the book's wins are already × bet; 0.01 when they are × 100 (math-sdk). */
export function unitScale(rawTotal: number, multiplier: number): number {
  if (!(rawTotal > 0) || !(multiplier > 0)) return 1;
  return rawTotal / multiplier > 20 ? 0.01 : 1;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isIndex = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const isPositiveInt = (value: unknown): value is number => isIndex(value) && value > 0;
const BASE_EVENT_ORDER = ['reveal', 'winInfo', 'scatterWin'] as const;
export const HOLD_AND_WIN_COIN = 'COIN';
const HOLD_AND_WIN_MIN_COINS = 6;

function cellAt(value: unknown, heights: readonly number[]): Cell {
  if (!isRecord(value) || !isIndex(value.reel) || !isIndex(value.row)
    || value.row >= (heights[value.reel] ?? 0)) {
    throw new Error('Invalid Hold & Win cell position');
  }
  return { reel: value.reel, row: value.row };
}

function readHoldAndWin(events: unknown[], base: Board, betCredit: number): { round: HoldAndWinRound; credits: number } {
  const [start, ...remaining] = events;
  const end = remaining.pop();
  if (!isRecord(start) || start.type !== 'holdAndWinStart' || !Array.isArray(start.columnHeights)
    || start.columnHeights.length !== base.length || !start.columnHeights.every(isPositiveInt)
    || !isPositiveInt(start.attempts) || !Array.isArray(start.coins)) {
    throw new Error('Invalid Hold & Win start');
  }
  if (start.coins.length < HOLD_AND_WIN_MIN_COINS) {
    throw new Error(`Hold & Win requires at least ${HOLD_AND_WIN_MIN_COINS} starting coins`);
  }
  if (!isRecord(end) || end.type !== 'holdAndWinEnd') throw new Error('Missing Hold & Win end');

  const columnHeights: number[] = [...start.columnHeights];
  const initialAttempts = start.attempts;
  const baseHeights = base.map((column) => column.length);
  const occupied = columnHeights.map(() => new Set<number>());
  const awarded = new Set<number>();
  const transferred = new Set<string>();
  let credits = 0;
  let attemptsLeft = initialAttempts;
  const full = () => occupied.every((rows, reel) => rows.size === columnHeights[reel]);

  const placeCell = (value: Record<string, unknown>): Cell & { win: number } => {
    const position = cellAt(value, columnHeights);
    const rows = occupied[position.reel]!;
    if (rows.has(position.row)) throw new Error('Hold & Win cell is already occupied');
    if (!isPositiveInt(value.win)) throw new Error('Invalid Hold & Win cell win');
    rows.add(position.row);
    credits += value.win;
    return { ...position, win: value.win / betCredit };
  };
  const readColumnWins = (values: unknown): HoldAndWinColumnWin[] => {
    if (!Array.isArray(values)) throw new Error('Invalid Hold & Win column awards');
    return values.map((value) => {
      if (!isRecord(value) || !isIndex(value.reel) || value.reel >= columnHeights.length || !isPositiveInt(value.win)
        || occupied[value.reel]?.size !== columnHeights[value.reel]
        || awarded.has(value.reel)) {
        throw new Error('Invalid or duplicate Hold & Win column award');
      }
      awarded.add(value.reel);
      credits += value.win;
      return { reel: value.reel, win: value.win / betCredit };
    });
  };
  const coins: HoldAndWinTransfer[] = start.coins.map((value) => {
    if (!isRecord(value) || (value.added !== undefined && typeof value.added !== 'boolean')) {
      throw new Error('Invalid Hold & Win transfer');
    }
    const source = cellAt(value.source, baseHeights);
    const key = `${source.reel}:${source.row}`;
    const added = value.added === true;
    const revealedCoin = base[source.reel]?.[source.row] === HOLD_AND_WIN_COIN;
    if (transferred.has(key) || added === revealedCoin) throw new Error('Invalid Hold & Win transfer source');
    transferred.add(key);
    return { ...placeCell(value), kind: 'coin', source, added };
  });
  const initialColumnWins = readColumnWins(start.columnWins);

  const steps: HoldAndWinStep[] = remaining.map((step) => {
    if (!isRecord(step) || step.type !== 'holdAndWinStep' || !Array.isArray(step.newCells) || !attemptsLeft || full()) {
      throw new Error('Invalid Hold & Win step order');
    }
    const newCells: HoldAndWinCell[] = step.newCells.map((value) => {
      if (!isRecord(value) || (value.kind !== 'coin' && value.kind !== 'collect')) {
        throw new Error('Invalid Hold & Win cell kind');
      }
      return { ...placeCell(value), kind: value.kind };
    });
    const columnWins = readColumnWins(step.columnWins);
    attemptsLeft = newCells.length ? initialAttempts : attemptsLeft - 1;
    if (step.attemptsLeft !== attemptsLeft) throw new Error('Invalid Hold & Win attempts counter');
    return { newCells, attemptsLeft, columnWins };
  });

  const endReason = full() ? 'boardFull' : 'attemptsExhausted';
  if ((endReason === 'attemptsExhausted' && attemptsLeft !== 0) || end.reason !== endReason) {
    throw new Error('Invalid Hold & Win end reason');
  }
  if (!isIndex(end.win) || end.win !== credits) throw new Error('Hold & Win components do not match the feature win');
  return { credits, round: { columnHeights, initialAttempts, coins, initialColumnWins, steps, endReason, win: credits / betCredit } };
}

/** Validate a versioned book and decode the optional bonus alongside the base events. */
function readVersionedBook(book: Exclude<Book, unknown[]>, slot: SlotConfig | number) {
  const schema = book.schema;
  if (typeof schema !== 'string') return;
  // Saved rounds may still carry the namespace from before the game was renamed.
  const namespace = ['coin-inferno', 'burning-cash'].find((name) => schema.startsWith(`${name}/`));
  if (!namespace) return;
  if (schema !== `${namespace}/book@1`) throw new Error(`Unsupported book schema: ${schema}`);
  if (typeof slot === 'number') throw new Error('Coin Inferno books require the session slot config');
  if (!isPositiveInt(book.betCredit) || !isIndex(book.payoutMultiplier) || !Array.isArray(book.events)) {
    throw new Error('Invalid Coin Inferno book metadata');
  }
  const { reels, rows } = slot.board;
  const bonusIndex = book.events.findIndex((event) => isRecord(event) && event.type === 'holdAndWinStart');
  const baseEvents = bonusIndex < 0 ? book.events : book.events.slice(0, bonusIndex);
  const [reveal, ...pays] = baseEvents;
  const ids = new Set(slot.symbols.map((symbol) => symbol.id));
  const board = isRecord(reveal) ? reveal.board : undefined;
  if (!isRecord(reveal) || reveal.type !== 'reveal' || reveal.gameType !== 'base' || !Array.isArray(board)
    || board.length !== reels || !board.every((reel) => Array.isArray(reel) && reel.length === rows && reel.every((id) => ids.has(id)))) {
    throw new Error('Invalid Coin Inferno base reveal');
  }

  let credits = 0;
  let previousOrder = 0;
  for (const event of pays) {
    const order = BASE_EVENT_ORDER.findIndex((type) => isRecord(event) && event.type === type);
    if (!isRecord(event) || order <= previousOrder) throw new Error('Invalid Coin Inferno event order');
    previousOrder = order;
    const scatter = event.type === 'scatterWin';
    const wins = scatter ? [event] : event.wins;
    if (!Array.isArray(wins) || !wins.length) throw new Error('Missing Coin Inferno wins');
    const paidLines = new Set<number>();
    for (const win of wins) {
      if (!isRecord(win) || !isIndex(win.win) || !win.win || !Array.isArray(win.positions)
        || !isIndex(win.count) || !win.count || win.positions.length !== win.count) {
        throw new Error('Invalid Coin Inferno win');
      }
      const lineId = isIndex(win.line) ? win.line : undefined;
      const line = !scatter && lineId !== undefined ? slot.paylines?.[lineId] : undefined;
      if (!scatter && (lineId === undefined || !line || paidLines.has(lineId) || typeof win.symbol !== 'string' || !ids.has(win.symbol))) {
        throw new Error('Invalid Coin Inferno win line');
      }
      const positions = new Set<number>();
      for (const [index, cell] of win.positions.entries()) {
        if (!isRecord(cell) || !isIndex(cell.reel) || cell.reel >= reels || !isIndex(cell.row) || cell.row >= rows) {
          throw new Error('Invalid Coin Inferno win position');
        }
        const key = cell.reel * rows + cell.row;
        if (positions.has(key) || (line && (cell.reel !== index || line[index] !== cell.row))
          || (scatter && board[cell.reel][cell.row] !== slot.scatter?.symbol)) {
          throw new Error('Invalid Coin Inferno win position');
        }
        positions.add(key);
      }
      if (!scatter && lineId !== undefined) paidLines.add(lineId);
      credits += win.win;
    }
  }
  const bonus = bonusIndex < 0 ? null : readHoldAndWin(book.events.slice(bonusIndex), board, book.betCredit);
  const revealedCoins = board.flat().filter((id) => id === HOLD_AND_WIN_COIN).length;
  if (!bonus && revealedCoins >= HOLD_AND_WIN_MIN_COINS) {
    throw new Error('Missing Hold & Win start for a direct coin trigger');
  }
  if (bonus) {
    const baseTransfers = bonus.round.coins.filter((coin) => !coin.added).length;
    if (baseTransfers !== revealedCoins) throw new Error('Hold & Win must transfer all revealed coins');
    if (revealedCoins >= HOLD_AND_WIN_MIN_COINS && baseTransfers !== bonus.round.coins.length) {
      throw new Error('A direct Hold & Win trigger cannot include added coins');
    }
  }
  if (credits + (bonus?.credits ?? 0) !== book.payoutMultiplier) {
    throw new Error('Coin Inferno win components do not match the book payout');
  }
  return { events: baseEvents, scale: 1 / book.betCredit, holdAndWin: bonus?.round ?? null };
}

export function interpretBook(payload: unknown, info: RoundInfo, slot: SlotConfig | number): SpinModel {
  const book = payload as Book;
  const currentBook = book && !Array.isArray(book) ? readVersionedBook(book, slot) : undefined;
  const events = (currentBook?.events ?? (Array.isArray(book) ? book : Array.isArray(book?.events) ? book.events : Array.isArray(book?.state) ? book.state : [])) as Ev[];
  const rows = typeof slot === 'number' ? slot : slot.board.rows;
  const base: Stage = { board: [], wilds: [], wins: [] };
  const respins: Stage[] = [];
  let scatter = null as ScatterHit | null;
  let free = null as FreeRound | null;
  let current: Stage | null = base;

  for (const ev of events) {
    if (!ev || typeof ev !== 'object') continue;
    switch (ev.type) {
      case 'reveal': {
        const stage: Stage = { board: normalizeBoard(ev.board, rows), wilds: [], wins: [] };
        stage.wilds = Array.isArray(ev.wilds) ? ev.wilds.map((w) => ({ ...cells([w])[0]!, mult: num((w as Ev).mult, 1) })) : [];
        const gt = String(ev.gameType ?? 'base').toLowerCase();
        if (gt === 'respin') {
          respins.push(stage);
          current = stage;
        } else if (gt.startsWith('free')) {
          const spin: FreeSpin = { ...stage, retrigger: 0 };
          (free ??= { totalSpins: 0, spins: [] }).spins.push(spin);
          current = spin;
        } else {
          Object.assign(base, stage);
          current = base;
        }
        break;
      }
      case 'winInfo':
        if (current) current.wins = toWins(ev.wins);
        break;
      case 'scatterWin':
        scatter = { count: num(ev.count), win: num(ev.win), cells: cells(ev.positions) };
        break;
      case 'featureStart':
        free = { totalSpins: num(ev.totalSpins ?? ev.totalFs), spins: free?.spins ?? [] };
        break;
      case 'freeSpinTrigger': {
        if (!free) {
          // math-sdk dialect: the trigger STARTS the feature (its positions are the scatters).
          free = { totalSpins: num(ev.totalFs ?? ev.total ?? ev.add), spins: [] };
          if (!scatter && Array.isArray(ev.positions)) scatter = { count: ev.positions.length, win: 0, cells: cells(ev.positions) };
        } else {
          // A retrigger: attributed to the spin that awarded it (its beat plays after that spin).
          const awarded = free.totalSpins + free.spins.reduce((s, x) => s + x.retrigger, 0);
          const add = num(ev.add, Math.max(0, num(ev.totalFs ?? ev.total) - awarded));
          const spins = free.spins;
          if (spins.length) spins[spins.length - 1]!.retrigger += add;
        }
        break;
      }
      default:
        break; // updateFreeSpin / freeSpinEnd / finalWin / setWin …: the reveals + the platform's win cover these
    }
  }
  // Legacy books use either × total bet or hundredths of that. Versioned books specify the scale.
  const stages: Stage[] = [base, ...respins, ...(free?.spins ?? [])];
  const rawTotal = stages.reduce((s, st) => s + st.wins.reduce((a, w) => a + w.win, 0), 0) + (scatter?.win ?? 0);
  const k = currentBook?.scale ?? unitScale(rawTotal, info.multiplier);
  if (k !== 1) {
    for (const st of stages) for (const w of st.wins) w.win *= k;
    if (scatter) scatter.win *= k;
  }
  // A book whose feature ran longer than its stated award (a cap, a dialect we don't read) still
  // plays every spin it contains.
  if (free) {
    const awarded = free.totalSpins + free.spins.reduce((s, x) => s + x.retrigger, 0);
    if (awarded < free.spins.length) free.totalSpins += free.spins.length - awarded;
  }
  return { base, respins, scatter, free, holdAndWin: currentBook?.holdAndWin ?? null, totalWin: info.totalWin, multiplier: info.multiplier };
}
