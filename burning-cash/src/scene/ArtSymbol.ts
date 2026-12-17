// The tile and glyph share a canvas so they line up as drawn. A glyph without a tile is the whole art.

import { Sprite, type Texture } from 'pixi.js';
import { ReelSymbol } from 'pixi-reels';

export interface ArtSymbolOptions {
  /** The optional frame and background. */
  tile?: Texture | null;
  /** The icon, letter or complete symbol artwork. */
  glyph: Texture;
}

export class ArtSymbol extends ReelSymbol {
  private readonly tile: Sprite | null;
  private readonly glyph: Sprite;

  constructor(opts: ArtSymbolOptions) {
    super();
    this.tile = opts.tile ? new Sprite(opts.tile) : null;
    this.tile?.anchor.set(0.5);
    this.glyph = new Sprite(opts.glyph);
    this.glyph.anchor.set(0.5);
    if (this.tile) this.view.addChild(this.tile);
    this.view.addChild(this.glyph);
  }

  protected onActivate(): void {}
  protected onDeactivate(): void {}
  async playWin(): Promise<void> {}
  stopAnimation(): void {}

  /** The sprite the win lines hide under. */
  get artSprite(): Sprite {
    return this.tile ?? this.glyph;
  }

  resize(width: number, height: number): void {
    const tex = this.glyph.texture;
    const k = Math.min(width / tex.width, height / tex.height);
    this.tile?.scale.set(k);
    this.tile?.position.set(width / 2, height / 2);
    this.glyph.scale.set(k);
    this.glyph.position.set(width / 2, height / 2);
  }
}
