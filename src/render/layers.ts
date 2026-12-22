/**
 * Pictures drawn once and kept: they live in graphics memory, and the browser can drop them at any
 * time (driver reset, laptop waking up, low memory). Whatever keeps one has to be able to draw it again.
 */
export class Layers {
  private kept: CanvasRenderingContext2D[] = [];
  private dropped = false;

  /** `screen` is the visible canvas: nothing can be redrawn until it is usable again. */
  constructor(private screen: CanvasRenderingContext2D) {
    this.watch(screen.canvas);
  }

  private watch(c: HTMLCanvasElement) {
    const drop = () => (this.dropped = true);
    c.addEventListener('contextlost', drop);
    c.addEventListener('contextrestored', drop);
  }

  /** Forget the old layers, before drawing a new set. */
  clear() {
    this.kept = [];
    this.dropped = false;
  }

  /** A new offscreen canvas that is watched from now on. */
  make(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    const g = c.getContext('2d')!;
    this.watch(c);
    this.kept.push(g);
    return [c, g];
  }

  /** True once the browser has dropped something and it can be drawn again. */
  needRedraw(): boolean {
    // Older browsers don't have isContextLost; the events above still cover the ones that report it.
    if (this.kept.some((g) => g.isContextLost?.())) this.dropped = true;
    return this.dropped && !this.screen.isContextLost?.();
  }
}
