import { Container, Graphics, Text, type Ticker } from 'pixi.js';
import { gsap } from 'gsap';
import { EmptySymbol, ReelSetBuilder, ReelSymbol, StopPhase, type ReelSet } from 'pixi-reels';
import type { HoldAndWinCell, HoldAndWinColumnWin } from '../game/model';
import { BaseReelStopPhase, baseReelSpeed, baseTurboReelSpeed, baseSuperTurboReelSpeed } from './base-reel-speed';
import {
  BURNING_CASH_CELL_HEIGHT as BASE_HEIGHT, BURNING_CASH_CELL_WIDTH as BASE_WIDTH, GAP, HOLD_AND_WIN_BOTTOM,
  HOLD_AND_WIN_CELL_HEIGHT as CELL_HEIGHT, HOLD_AND_WIN_CELL_WIDTH as CELL_WIDTH, HOLD_AND_WIN_ENTRY_UPPER_HEIGHT,
} from '../layout';

const COLUMN_PITCH = CELL_WIDTH + GAP;
const ROW_PITCH = CELL_HEIGHT + GAP;
const COIN_INSET = 4;
const AMOUNT_MAX_WIDTH = CELL_WIDTH - 24;
const BONUS_SPEEDS = [
  { ...baseReelSpeed(CELL_HEIGHT), name: 'holdNormal', minimumSpinTime: 540, stopDelay: 80, anticipationDelay: 0 },
  { ...baseTurboReelSpeed(CELL_HEIGHT), name: 'holdTurbo', minimumSpinTime: 350 },
  { ...baseSuperTurboReelSpeed(CELL_HEIGHT), name: 'holdSuperTurbo', minimumSpinTime: 180 },
] as const;
const EMPTY_FRAME = { visible: ['empty'], bufferStart: ['empty'], bufferEnd: ['empty'] };

function caption(value: string, size: number, color: number): Text {
  return new Text({ text: value, anchor: 0.5, style: { fontFamily: 'Montserrat', fontWeight: '800', fontSize: size, fill: color } });
}

function makeCoinTile(collect: boolean, text: string, cellWidth: number, cellHeight: number): Container {
  const coin = new Container({ label: collect ? 'collect' : 'coin' });
  const edge = collect ? 0x95ead9 : 0xffda86;
  const width = cellWidth - COIN_INSET * 2;
  const height = cellHeight - COIN_INSET * 2;
  coin.addChild(new Graphics().roundRect(-width / 2, -height / 2, width, height, 22)
    .fill(collect ? 0x174e49 : 0x71431d).stroke({ width: 3, color: edge }));
  if (collect) coin.addChild(caption('COLLECT', 16, edge)).y = -22;
  const amount = coin.addChild(caption(text, 32, 0xfff3d9));
  amount.label = 'amount';
  amount.y = collect ? 10 : 0;
  amount.scale.set(Math.min(1, (cellWidth - 24) / amount.width));
  return coin;
}

export function makeHoldAndWinCoin(cell: HoldAndWinCell, money: (win: number) => string): Container {
  return makeCoinTile(cell.kind === 'collect', money(cell.win), BASE_WIDTH, BASE_HEIGHT);
}

/** The base reel uses the same tile as the bonus before the amount is shown. */
export class HoldAndWinCoinSymbol extends ReelSymbol {
  private readonly tile: Container;

  constructor(private readonly options = { collect: false, width: BASE_WIDTH, height: BASE_HEIGHT }) {
    super();
    this.tile = this.view.addChild(makeCoinTile(options.collect, options.collect ? '' : 'COIN', options.width, options.height));
  }

  protected onActivate(): void {}
  protected onDeactivate(): void {}
  async playWin(): Promise<void> {}
  stopAnimation(): void {}

  resize(width: number, height: number): void {
    this.tile.position.set(width / 2, height / 2);
    this.tile.scale.set(Math.min(width / this.options.width, height / this.options.height));
  }
}

class BonusCell extends Container {
  private reelSet?: ReelSet;

  constructor(x: number, y: number, label: string) {
    super({ x, y, label });
    this.addChild(new Graphics().roundRect(-CELL_WIDTH / 2, -CELL_HEIGHT / 2, CELL_WIDTH, CELL_HEIGHT, 9)
      .fill(0x282522).stroke({ width: 2, color: 0x876b40 }));
  }

  trace(graphics: Graphics): Graphics {
    return graphics.roundRect(this.x - CELL_WIDTH / 2, this.y - CELL_HEIGHT / 2, CELL_WIDTH, CELL_HEIGHT, 9);
  }

  showCoin(cell: HoldAndWinCell, money: (win: number) => string): Container {
    this.closeReel();
    return this.addChild(makeCoinTile(cell.kind === 'collect', money(cell.kind === 'collect' ? 0 : cell.win), CELL_WIDTH, CELL_HEIGHT));
  }

  async spin(ticker: Ticker, result: HoldAndWinCell | undefined, column: number, level: number, instant: boolean): Promise<void> {
    if (!this.reelSet) {
      const builder = new ReelSetBuilder()
        .reels(1)
        .visibleCells(1)
        .symbolSize(CELL_WIDTH, CELL_HEIGHT)
        .symbols(registry => {
          registry.register('empty', EmptySymbol, {});
          registry.register('coin', HoldAndWinCoinSymbol, { collect: false, width: CELL_WIDTH, height: CELL_HEIGHT });
          registry.register('collect', HoldAndWinCoinSymbol, { collect: true, width: CELL_WIDTH, height: CELL_HEIGHT });
        })
        .weights({ empty: 4, coin: 3, collect: 1 })
        .initialFrame([EMPTY_FRAME])
        .phases(factory => factory.registerFactory('stop', (reel, speed) =>
          speed.name === BONUS_SPEEDS[2].name ? new StopPhase(reel, speed) : new BaseReelStopPhase(reel, speed),
        ))
        .ticker(ticker)
        .gsap(gsap);
      for (const profile of BONUS_SPEEDS) builder.speed(profile.name, profile);
      this.reelSet = builder.initialSpeed(BONUS_SPEEDS[0].name).build();
      const view = this.addChild(this.reelSet as unknown as Container);
      view.label = 'bonus-reel';
      view.position.set(-CELL_WIDTH / 2, -CELL_HEIGHT / 2);
    }
    const reels = this.reelSet;
    const profile = BONUS_SPEEDS[instant ? 2 : level] ?? BONUS_SPEEDS[0];
    reels.setSpeed(profile.name);
    reels.setMinimumSpinTime(profile.minimumSpinTime + column * profile.stopDelay);
    const landed = reels.spin();
    reels.setResult([{ ...EMPTY_FRAME, visible: [result?.kind ?? 'empty'] }]);
    if (instant) reels.slamStop();
    await landed;
  }

  closeReel(): void {
    const reels = this.reelSet;
    if (!reels) return;
    // Resolve the in-flight spin before destroying its ticker and symbol pool.
    if (reels.isSpinning) reels.slamStop();
    reels.destroy();
    this.reelSet = undefined;
  }
}

/** Coordinates within each column start at its top. All columns share the same baseline. */
export class HoldAndWinBoard extends Container {
  private readonly cells: BonusCell[][];
  private readonly attempts = caption('', 26, 0xffdd98);
  private readonly entry = gsap.timeline({ paused: true, defaults: { ease: 'power2.inOut' } });
  private readonly occupied = new Map<string, { cell: HoldAndWinCell; symbol: Container }>();
  private readonly tweens = new Set<gsap.core.Tween>();

  private animate(target: gsap.TweenTarget, vars: gsap.TweenVars): gsap.core.Tween {
    const tween = gsap.to(target, { ...vars, onComplete: () => this.tweens.delete(tween) });
    this.tweens.add(tween);
    return tween;
  }

  private showAmount(symbol: Container, win: number): void {
    const amount = symbol.getChildByLabel('amount') as Text;
    amount.text = this.money(win);
    amount.scale.set(1);
    amount.scale.set(Math.min(1, AMOUNT_MAX_WIDTH / amount.width));
  }

  /** One independent reel per free cell; the book supplies every landing target. */
  async spin(newCells: HoldAndWinCell[], level: number, instant: boolean): Promise<void> {
    const landings: Promise<void>[] = [];
    for (const [reel, column] of this.cells.entries()) {
      for (const [row, target] of column.entries()) {
        if (this.occupied.has(`${reel}:${row}`)) continue;
        const result = newCells.find(cell => cell.reel === reel && cell.row === row);
        landings.push(target.spin(this.ticker, result, reel, level, instant));
      }
    }
    await Promise.all(landings);
  }

  async reveal(cell: HoldAndWinCell, wait: (ms: number) => Promise<void>, speed: number): Promise<void> {
    this.place(cell);
    const symbol = this.occupied.get(`${cell.reel}:${cell.row}`)!.symbol;
    await wait(240);
    if (this.destroyed) return;
    if (cell.kind !== 'collect') return;

    let running = 0;
    for (const source of this.occupied.values()) {
      if (source.cell.kind !== 'coin') continue;
      const from = this.cells[source.cell.reel]![source.cell.row]!;
      const to = this.cells[cell.reel]![cell.row]!;
      const label = this.addChild(caption(this.money(source.cell.win), 21, 0xffe6ac));
      label.position.copyFrom(from.position);
      const flight = this.animate(label, { x: to.x, y: to.y, duration: 0.18 * speed, ease: 'power2.in' });
      await wait(190);
      flight.kill();
      this.tweens.delete(flight);
      if (this.destroyed) return;
      label.destroy();
      running += source.cell.win;
      this.showAmount(symbol, Math.min(running, cell.win));
    }
    this.showAmount(symbol, cell.win);
    await wait(300);
  }

  async awardPrize(prize: HoldAndWinColumnWin, wait: (ms: number) => Promise<void>, speed: number): Promise<void> {
    this.award(prize);
    const light = this.addChild(new Graphics());
    for (const target of this.cells[prize.reel]!) target.trace(light);
    light.fill({ color: 0xffdc83, alpha: 0.45 });
    const flash = this.animate(light, { alpha: 0, duration: 0.45 * speed });
    await wait(480);
    flash.kill();
    this.tweens.delete(flash);
    if (!light.destroyed) light.destroy();
  }

  constructor(heights: number[], baseRows: number, private readonly money: (win: number) => string, duration: number, private readonly ticker: Ticker) {
    super({ label: 'hold-and-win' });
    const basePitch = BASE_WIDTH + GAP;
    const gridCenter = (heights.length * basePitch - GAP) / 2;
    const bottom = HOLD_AND_WIN_BOTTOM + (baseRows - 3) * (BASE_HEIGHT + GAP);
    const gridTop = bottom - (Math.max(...heights) * ROW_PITCH - GAP);
    this.cells = heights.map((height, reel) => Array.from({ length: height }, (_, row) => {
      const x = gridCenter + (reel - (heights.length - 1) / 2) * COLUMN_PITCH;
      const y = bottom - (height - 1 - row) * ROW_PITCH - CELL_HEIGHT / 2;
      const cell = this.addChild(new BonusCell(x, y, `cell-${reel}-${row}`));
      if (duration > 0) {
        // The first frame shares the base grid. Then the rows ease into the bonus spacing.
        const baseRow = baseRows - height + row;
        const startHeight = baseRow < 0 ? HOLD_AND_WIN_ENTRY_UPPER_HEIGHT : BASE_HEIGHT;
        cell.position.set(reel * basePitch + BASE_WIDTH / 2, baseRow * (startHeight + GAP) + startHeight / 2);
        cell.scale.set(BASE_WIDTH / CELL_WIDTH, startHeight / CELL_HEIGHT);
        this.entry.to(cell.position, { x, y, duration }, 0);
        this.entry.to(cell.scale, { x: 1, y: 1, duration }, 0);
      }
      return cell;
    }));
    const headerY = gridTop + CELL_HEIGHT / 2;
    const title = this.addChild(caption('HOLD & WIN', 32, 0xffe6ac));
    title.position.set(gridCenter - COLUMN_PITCH, headerY);
    this.addChild(this.attempts).position.set(gridCenter + COLUMN_PITCH, headerY);
  }

  startEntry(): void {
    this.entry.play();
  }

  finishEntry(): void {
    this.entry.progress(1).pause();
  }

  attemptsLeft = 0;

  setAttempts(left: number): void {
    this.attemptsLeft = left;
    this.attempts.text = `ATTEMPTS  ${left}`;
  }

  place(cell: HoldAndWinCell, from?: { x: number; y: number }, duration = 0): void {
    const target = this.cells[cell.reel]![cell.row]!;
    const coin = target.showCoin(cell, this.money);
    this.occupied.set(`${cell.reel}:${cell.row}`, { cell, symbol: coin });
    if (from && duration > 0 && (target.x !== from.x || target.y !== from.y)) {
      coin.position.set((from.x - target.x) / target.scale.x, (from.y - target.y) / target.scale.y);
      this.entry.to(coin.position, { x: 0, y: 0, duration }, 0);
    }
  }

  award(prize: HoldAndWinColumnWin): void {
    const top = this.cells[prize.reel]![0]!;
    const badge = this.addChild(caption(`+${this.money(prize.win)}`, 20, 0xffdc83));
    badge.scale.set(Math.min(1, (CELL_WIDTH - 6) / badge.width));
    badge.position.set(top.x, top.y - CELL_HEIGHT / 2 - 14);
  }

  close(): void {
    this.entry.kill();
    for (const column of this.cells) for (const cell of column) cell.closeReel();
    for (const tween of this.tweens) tween.kill();
    this.tweens.clear();
    this.occupied.clear();
    this.destroy({ children: true });
  }
}
