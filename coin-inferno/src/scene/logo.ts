// The intro drops the game's logo into the director's foreground and the board scales in underneath.

import { Assets, Sprite, type Container, type Texture } from 'pixi.js';
import { label } from '@artubeplate/core/ui';
import logoUrl from '../../raw-assets/logo{ignore}/coin-inferno.png';

/** Logo height in design units, for layout. */
export const LOGO_HEIGHT = 200;

export async function loadLogo(): Promise<void> {
  try {
    await Assets.load<Texture>(logoUrl);
  } catch (error) {
    console.warn('[Coin Inferno] logo failed to load', error);
  }
}

export function makeLogo(title: string): Container {
  const texture = Assets.get<Texture>(logoUrl);
  if (texture) {
    const logo = new Sprite({ texture, anchor: 0.5, label: 'logo' });
    logo.scale.set(LOGO_HEIGHT / texture.height);
    return logo;
  }

  const logo = label('display', title);
  logo.label = 'logo';
  return logo;
}
