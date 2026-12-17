import { SpeedPresets, StandardMode, StartPhase, StopPhase, type SpeedProfile, type StartPhaseConfig } from 'pixi-reels';

export const BASE_REEL_SPEED = 'baseNormal';
export const BASE_TURBO_REEL_SPEED = 'baseTurbo';
export const BASE_SUPER_TURBO_REEL_SPEED = 'baseSuperTurbo';

const SUPER_TURBO_TRAVEL_MULTIPLIER = 1.6;

export function baseReelSpeed(cellPitch: number): SpeedProfile {
  return {
    ...SpeedPresets.NORMAL,
    name: BASE_REEL_SPEED,
    spinDelay: 0,
    spinSpeed: cellPitch * 0.2,
    accelerationDuration: 100,
    accelerationEase: 'power1.out',
    minimumSpinTime: 270,
    stopDelay: 350,
    bounceDistance: cellPitch * 0.09,
    bounceDuration: 100,
    start: { bounceDistance: 0 },
  };
}

export function baseTurboReelSpeed(cellPitch: number): SpeedProfile {
  return {
    ...baseReelSpeed(cellPitch),
    name: BASE_TURBO_REEL_SPEED,
    stopDelay: 0,
    anticipationDelay: 0,
    bounceDistance: cellPitch * 0.24,
  };
}

export function baseSuperTurboReelSpeed(cellPitch: number): SpeedProfile {
  return {
    name: BASE_SUPER_TURBO_REEL_SPEED,
    spinDelay: 0,
    spinSpeed: cellPitch * 0.48,
    accelerationDuration: 22.5,
    accelerationEase: 'power1.out',
    minimumSpinTime: 365,
    stopDelay: 0,
    anticipationDelay: 0,
    bounceDistance: cellPitch * 0.24,
    bounceDuration: 50,
    start: { bounceDistance: 0 },
  };
}

class SuperTurboMode extends StandardMode {
  override computeDelta(cellPitch: number, speed: number, deltaMs: number): number {
    // Raise the standard half-cell-per-tick travel cap while keeping each tick below one cell.
    return SUPER_TURBO_TRAVEL_MULTIPLIER * super.computeDelta(cellPitch, speed / SUPER_TURBO_TRAVEL_MULTIPLIER, deltaMs);
  }
}

const superTurboMode = new SuperTurboMode();

export class BaseSuperTurboStartPhase extends StartPhase {
  protected override onEnter(config: StartPhaseConfig): void {
    super.onEnter({ ...config, spinningMode: superTurboMode });
  }
}

/** Brake while the result strip rolls into view, then let pixi-reels land and bounce it. */
export class BaseReelStopPhase extends StopPhase {
  private braking: { from: number; cells: number; speed: number } | null = null;

  protected override _beginSpinOut(): void {
    super._beginSpinOut();
    const cells = this._config?.targetFrame.length;
    if (!cells || this.anticipated || this.quickened) return;

    this.braking = {
      from: this.reel.travelledCells,
      cells,
      speed: this.reel.speed * 0.85,
    };
    this.reel.forceSpeed(this.braking.speed);
  }

  override update(deltaMs: number): void {
    if (this.braking && this.reel.isStopping && !this.quickened) {
      const { from, cells, speed } = this.braking;
      const progress = Math.min(1, (this.reel.travelledCells - from) / cells);
      this.reel.forceSpeed(speed * (1 - 0.68 * progress ** 2));
    }
    super.update(deltaMs);
  }
}
