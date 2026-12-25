// Keeps a canvas sharp at any size and pixel density, and tells you when it changed.
export class FitCanvas {
  readonly el: HTMLCanvasElement;
  readonly g: CanvasRenderingContext2D;
  w = 0; // device pixels
  h = 0;
  dpr = 1;
  version = 0; // bumps on every resize

  constructor(el: HTMLCanvasElement) {
    this.el = el;
    this.g = el.getContext("2d")!;
    new ResizeObserver(() => this.fit()).observe(el);
    this.fit();
  }

  private fit(): void {
    this.dpr = Math.min(3, window.devicePixelRatio || 1);
    const r = this.el.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width * this.dpr));
    const h = Math.max(1, Math.round(r.height * this.dpr));
    if (w !== this.w || h !== this.h) {
      this.el.width = this.w = w;
      this.el.height = this.h = h;
      this.version++;
    }
  }
}
