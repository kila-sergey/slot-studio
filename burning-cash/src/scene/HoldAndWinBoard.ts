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

  setAttempts(left: number): void {
    this.attempts.text = `ATTEMPTS  ${left}`;
  }

  place(cell: HoldAndWinCell, from?: { x: number; y: number }, duration = 0): void {
    const target = this.cells[cell.reel]![cell.row]!;
    const coin = target.addChild(makeHoldAndWinCoin(cell, this.money));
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
    this.destroy({ children: true });
  }
}
