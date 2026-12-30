import { Spine } from '@esotericsoftware/spine-pixi-v8';

export function makeBackdrop(): Spine {
  const backdrop = Spine.from({
    skeleton: 'game/spine/main-game/base.json',
    atlas: 'game/spine/main-game/base.atlas',
    autoUpdate: false,
  });
  backdrop.state.setAnimation(0, 'idle', true);
  backdrop.update(0);
  return backdrop;
}
