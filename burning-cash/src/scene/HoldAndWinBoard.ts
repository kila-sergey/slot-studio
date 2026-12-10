import { Container, Graphics, Text } from 'pixi.js';
import { gsap } from 'gsap';
import type { HoldAndWinCell, HoldAndWinColumnWin } from '../game/model';

const WIDTH = 116;
const HEIGHT = 88;

function caption(value: string, size: number, color: number): Text {
  return new Text({ text: value, anchor: 0.5, style: { fontFamily: 'Montserrat', fontWeight: '800', fontSize: size, fill: color } });
}

export function makeHoldAndWinCoin(cell: HoldAndWinCell, money: (win: number) => string): Container {
  const coin = new Container({ label: cell.kind });
  const collect = cell.kind === 'collect';
  const edge = collect ? 0x95ead9 : 0xffda86;
  coin.addChild(new Graphics().roundRect(-51, -36, 102, 72, 22)
    .fill(collect ? 0x174e49 : 0x71431d).stroke({ width: 3, color: edge }));
  if (collect) coin.addChild(caption('COLLECT', 13, edge)).y = -18;
  const amount = coin.addChild(caption(money(cell.win), 24, 0xfff3d9));
  amount.label = 'amount';
  amount.y = collect ? 8 : 0;
  amount.scale.set(Math.min(1, 92 / amount.width));
  return coin;
}

/** Coordinates within each column start at its top. All columns share the same baseline. */
export class HoldAndWinBoard extends Container {
  private readonly cells: Container[][];
  private readonly attempts = caption('', 26, 0xffdd98);
  private readonly gridWidth: number;
  private readonly gridHeight: number;
  private readonly flights = gsap.timeline();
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
    amount.scale.set(Math.min(1, 92 / amount.width));
  }

  /** Only unoccupied cells scroll. The recorded result is applied after all motion stops. */
  async spin(wait: (ms: number) => Promise<void>, speed: number): Promise<void> {
    const rollers: Container[] = [];
    const motion: gsap.core.Tween[] = [];
    for (const [reel, column] of this.cells.entries()) {
      for (const [row, target] of column.entries()) {
        if (this.occupied.has(`${reel}:${row}`)) continue;
        const roller = target.addChild(new Container({ label: 'rolling' }));
        const mask = roller.addChild(new Graphics().rect(-52, -37, 104, 74).fill(0xffffff));
        const strip = roller.addChild(new Container());
        strip.mask = mask;
        for (let i = -1; i <= 1; i++) {
          const ghost = strip.addChild(new Graphics()
            .circle(0, i * HEIGHT, 26).stroke({ width: 4, color: 0xcda668, alpha: 0.65 })
            .circle(0, i * HEIGHT, 16).stroke({ width: 2, color: 0xcda668, alpha: 0.3 }));
          ghost.scale.x = 0.8;
        }
        motion.push(this.animate(strip, { y: HEIGHT, duration: 0.22 * speed, repeat: -1, ease: 'none' }));
        rollers.push(roller);
      }
    }
    try {
      await wait(720);
    } finally {
      for (const tween of motion) {
        tween.kill();
        this.tweens.delete(tween);
      }
      for (const roller of rollers) if (!roller.destroyed) roller.destroy({ children: true });
    }
  }

  async reveal(cell: HoldAndWinCell, wait: (ms: number) => Promise<void>, speed: number): Promise<void> {
    this.place(cell);
    const symbol = this.occupied.get(`${cell.reel}:${cell.row}`)!.symbol;
    if (cell.kind === 'collect') this.showAmount(symbol, 0);
    symbol.scale.set(0.65);
    const pop = this.animate(symbol.scale, { x: 1, y: 1, duration: 0.22 * speed, ease: 'back.out(1.6)' });
    await wait(240);
    pop.kill();
    this.tweens.delete(pop);
    if (this.destroyed) return;
    symbol.scale.set(1);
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
    for (const target of this.cells[prize.reel]!) {
      light.roundRect(target.x - WIDTH / 2 + 2, target.y - HEIGHT / 2 + 2, WIDTH - 4, HEIGHT - 4, 9);
    }
    light.fill({ color: 0xffdc83, alpha: 0.45 });
    const flash = this.animate(light, { alpha: 0, duration: 0.45 * speed });
    await wait(480);
    flash.kill();
    this.tweens.delete(flash);
    if (!light.destroyed) light.destroy();
  }

  constructor(heights: number[], private readonly money: (win: number) => string) {
    super({ label: 'hold-and-win' });
    this.gridWidth = heights.length * WIDTH;
    this.gridHeight = Math.max(...heights) * HEIGHT;
    const frame = this.addChild(new Graphics());
    this.cells = heights.map((height, reel) => Array.from({ length: height }, (_, row) => {
      const cell = this.addChild(new Container({ label: `cell-${reel}-${row}` }));
      cell.position.set((reel + 0.5) * WIDTH, this.gridHeight - (height - row - 0.5) * HEIGHT);
      frame.roundRect(cell.x - WIDTH / 2 + 2, cell.y - HEIGHT / 2 + 2, WIDTH - 4, HEIGHT - 4, 9)
        .fill(0x282522).stroke({ width: 2, color: 0x876b40 });
      return cell;
    }));
    const title = this.addChild(caption('HOLD & WIN', 32, 0xffe6ac));
    title.position.set(this.gridWidth / 2, -48);
    this.addChild(this.attempts).position.set(this.gridWidth / 2, this.gridHeight + 28);
  }

  fit(area: { x: number; y: number; width: number; height: number }): void {
    this.pivot.set(this.gridWidth / 2, this.gridHeight / 2 - 12);
    this.position.set(area.x + area.width / 2, area.y + area.height / 2);
    this.scale.set(Math.min(area.width * 0.88 / this.gridWidth, area.height * 0.84 / (this.gridHeight + 120)));
  }

  attemptsLeft = 0;

  setAttempts(left: number): void {
    this.attemptsLeft = left;
    this.attempts.text = `ATTEMPTS  ${left}`;
  }

  place(cell: HoldAndWinCell, from?: { x: number; y: number }, duration = 0): void {
    const target = this.cells[cell.reel]![cell.row]!;
    const coin = target.addChild(makeHoldAndWinCoin(cell, this.money));
    this.occupied.set(`${cell.reel}:${cell.row}`, { cell, symbol: coin });
    if (from && duration > 0) {
      const start = target.toLocal(from);
      this.flights.from(coin, { x: start.x, y: start.y, duration, ease: 'power2.inOut' }, 0);
    }
  }

  award(prize: HoldAndWinColumnWin): void {
    const top = this.cells[prize.reel]![0]!;
    const badge = this.addChild(caption(`+${this.money(prize.win)}`, 20, 0xffdc83));
    badge.scale.set(Math.min(1, (WIDTH - 6) / badge.width));
    badge.position.set(top.x, top.y - HEIGHT / 2 - 14);
  }

  close(): void {
    this.flights.kill();
    for (const tween of this.tweens) tween.kill();
    this.tweens.clear();
    this.occupied.clear();
    this.destroy({ children: true });
  }
}
