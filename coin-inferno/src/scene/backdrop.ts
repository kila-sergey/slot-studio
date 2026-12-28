import { Spine } from '@esotericsoftware/spine-pixi-v8';
import { Assets } from 'pixi.js';
import skeleton from '../../raw-assets/background{ignore}/spine/base.json?url';
import atlas from '../../raw-assets/background{ignore}/spine/base.atlas?url&no-inline';
import page from '../../raw-assets/background{ignore}/spine/base.png';

export async function loadBackdrop(): Promise<void> {
  // The atlas names base.png. Vite gives the page a content hash for the CDN.
  await Promise.all([Assets.load(skeleton), Assets.load({ src: atlas, data: { images: page } })]);
}

export function makeBackdrop(): Spine {
  const backdrop = Spine.from({ skeleton, atlas, autoUpdate: false });
  backdrop.state.setAnimation(0, 'idle', true);
  backdrop.update(0);
  return backdrop;
}
