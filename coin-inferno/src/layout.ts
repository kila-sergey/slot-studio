// Where everything sits — the one file to edit to move or resize the logo, the board, the win
// box and the announcements, separately for a phone held upright and for everything else.
//
// The game draws in the PLAY AREA: the screen above the HUD bar and its message line. Each
// orientation has a design CANVAS that is fitted into the play area (contain, centred), and every
// object is a SmartContainer pin in that canvas's units (`@artubeplate/core/scenes`):
//   align / valign   the point of the canvas it hangs from (default: the centre)
//   offsetX/offsetY  design units from that point
//   scale            its size in design units
//   portrait / landscape   overrides for one orientation
// So a number here means the same on every screen of that orientation: 100 units is 36 px on a
// 390 px-wide phone and 65 px on a 1280×800 desktop.
//
// On a phone held sideways the HUD's controls stand over the play area (the SPIN lane at the right
// edge, ☰ and the coin at the left). There the scene (`Scene.pins()`) slides the board into the
// free middle beside the lane and moves the win box and the banner with it; everywhere else these
// numbers are the layout.

import type { PinChildArgs } from '@artubeplate/core/scenes';

/** The design canvases [width, height]: portrait ≈ a phone's play area, landscape ≈ a desktop's. */
export const CANVAS: { portrait: [number, number]; landscape: [number, number] } = {
  portrait: [1080, 1830],
  landscape: [1920, 1000],
};

export const CELL_HEIGHT = 132;
export const COIN_INFERNO_CELL_WIDTH = 201;
export const COIN_INFERNO_CELL_HEIGHT = 182;
export const HOLD_AND_WIN_CELL_WIDTH = 212;
export const HOLD_AND_WIN_CELL_HEIGHT = 144;
export const HOLD_AND_WIN_ENTRY_UPPER_HEIGHT = 110;
/** Bottom of the expanded grid, in base grid coordinates. */
export const HOLD_AND_WIN_BOTTOM = 607;
/** Room above the tallest column for its prize. */
export const HOLD_AND_WIN_HEADER = 30;
export const GAP = 8;
export const HOLD_AND_WIN_MAX_ROWS = 6;

/** Leave room for Hold & Win above the base reels in both orientations. */
export const HOLD_AND_WIN_PIN = {
  portrait: { offsetY: 215, scale: 0.90 },
  landscape: { offsetY: 207, scale: 1.03 },
} satisfies PinChildArgs;

/** Match the wide phone's reel proportions, leaving space for the HUD on shorter screens. */
export function holdAndWinPortraitPins(width: number, height: number, board: { above: number; below: number; baseBelow: number }) {
  const orientation = height > width ? 'portrait' : 'landscape';
  const [canvasWidth, canvasHeight] = CANVAS[orientation];
  const fit = Math.min(width / canvasWidth, height / canvasHeight);
  const top = 32; // compliance line
  const bottom = height - 12;
  const portrait = HOLD_AND_WIN_PIN.portrait;
  const widthScale = width / CANVAS.portrait[0] * portrait.scale;
  const scale = Math.min(widthScale, Math.max(1, bottom - top) / (board.above + board.below));
  const center = height / 2;
  const anchor = Math.max(top + board.above * scale, Math.min(center + portrait.offsetY * fit, bottom - board.below * scale));
  const winY = Math.max(center + 550 * fit, anchor + board.baseBelow * scale + 24);
  return {
    orientation,
    board: { offsetY: (anchor - center) / fit, scale: scale / fit },
    winBox: { offsetY: (Math.min(height - 24, winY) - center) / fit, scale: PINS.winBox.portrait.scale },
  };
}

export const PINS = {
  /** The game's name (the logo), hanging from the top edge. */
  logo: { valign: 'top', portrait: { offsetY: 230, scale: 1 }, landscape: { offsetY: 220, scale: 1 } },
  /** The board (frame + reels + the FREE SPINS plaque), by the centre of the reel grid. */
  board: { portrait: { offsetY: 15, scale: 1.36 }, landscape: { offsetY: 100, scale: 1.34 } },
  /** The win box: under the board on a phone, over the middle of the board elsewhere. */
  winBox: { portrait: { offsetY: 585, scale: 1.4 }, landscape: { offsetY: 100, scale: 1.3 } },
  /** FREE SPINS / BIG WIN / TOTAL WIN over the board. */
  banner: { portrait: { offsetY: 15, scale: 1 }, landscape: { offsetY: 60, scale: 1 } },
} satisfies Record<string, PinChildArgs>;

/** The widest the logo may be, in design units (a long title shrinks to fit). */
export const LOGO_MAX_WIDTH = 980;

/** Line-win amounts floating over the cells: their size per orientation, and how far they rise (canvas units). */
export const LINE_WIN = { scale: { portrait: 1.7, landscape: 1.3 }, rise: 40 };
