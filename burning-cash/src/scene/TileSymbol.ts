// A placeholder symbol with a rounded tile and a centred label.

import { Graphics, Text } from 'pixi.js';
import { ReelSymbol } from 'pixi-reels';
import { drawPanel, textStyle } from '@artubeplate/core/ui';

export interface TileSymbolOptions {
  /** Tile colour. */
  color: number;
  /** A glyph, letters or an emoji. */
  label: string;
}

const luminance = (c: number): number => (0.299 * ((c >> 16) & 255) + 0.587 * ((c >> 8) & 255) + 0.114 * (c & 255)) / 255;

export class TileSymbol extends ReelSymbol {
  private readonly tile = new Graphics();
  private readonly text: Text;
  private readonly light: boolean;

  constructor(private readonly opts: TileSymbolOptions) {
    super();
    this.light = luminance(opts.color) > 0.62;
    this.text = new Text({
      text: opts.label,
      style: textStyle('counter', this.light ? { fill: 0x12151b, stroke: { color: 0xffffff, width: 0 }, dropShadow: false } : {}),
    });
    this.text.anchor.set(0.5);
    this.view.addChild(this.tile, this.text);
  }

  protected onActivate(): void {}
  protected onDeactivate(): void {}
  async playWin(): Promise<void> {}
  stopAnimation(): void {}

  resize(width: number, height: number): void {
    const inset = 3;
    const r = Math.min(width, height) * 0.14;
    const w = width - inset * 2;
    const h = height - inset * 2;
    drawPanel(this.tile.clear(), inset, inset, w, h, { fill: this.opts.color, fillAlpha: 1, border: this.light ? 0x000000 : 0xffffff, borderAlpha: this.light ? 0.12 : 0.14, borderWidth: 2, radius: r, sheen: 0.16, shadowAlpha: 0, shadowOffset: 0 });
    const chars = Math.max(1, [...this.opts.label].length);
    const size = Math.max(8, Math.floor(Math.min(height * 0.4, (width * 0.74) / (chars * 0.64))));
    this.text.style.fontSize = size;
    if (!this.light) this.text.style.stroke = { color: 0x07090c, width: Math.max(2, Math.round(size * 0.12)), join: 'round' };
    this.text.position.set(width / 2, height / 2);
  }
}
