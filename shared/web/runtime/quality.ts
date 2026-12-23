export interface Scalable { setQuality(pixelRatio: number, shadows: boolean): void }

/** Render scale and shadows, best first. */
const LEVELS: [number, boolean][] = [[1, true], [0.8, true], [0.65, true], [0.65, false], [0.5, false]];
const WINDOW = 90; // frames per verdict
const TOO_SLOW = 1.2; // times the screen's own frame time, never under 1/60

/** Steps quality down when the game cannot keep up with the screen (about 50 fps on a 60 Hz one, 25 on 30 Hz). Never back up: flicker is worse than soft. */
export class Quality {
  private level = 0;
  private frames = 0;
  private slow = 0;
  private total = 0;
  private fps = 0;
  private readonly view: Scalable;
  private limit = TOO_SLOW / 60;

  constructor(view: Scalable) {
    this.view = view;
    this.apply();
  }

  /** Frame times seen before the game drew anything: the screen's own pace. */
  calibrate(times: readonly number[]): void {
    const pace = [...times].sort((a, b) => a - b)[times.length >> 1] ?? 1 / 60;
    this.limit = TOO_SLOW * Math.min(Math.max(pace, 1 / 60), 1 / 24);
  }

  sample(dt: number): void {
    if (dt > 0.25) return; // a hidden tab or a breakpoint, not a slow GPU
    this.frames++;
    this.total += dt;
    if (dt > this.limit) this.slow++;
    if (this.frames < WINDOW) return;
    this.fps = this.frames / this.total;
    if (this.slow > WINDOW / 2 && this.level < LEVELS.length - 1) {
      this.level++;
      this.apply();
    }
    this.frames = this.slow = this.total = 0;
  }

  report(): { fps: number; quality: number } {
    return { fps: Math.round(this.fps), quality: this.level };
  }

  private apply(): void {
    this.view.setQuality(...LEVELS[this.level]);
  }
}
