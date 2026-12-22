/**
 * Turntable canvas: black lacquer plinth, cherry vinyl with its label, red sheen,
 * steel tonearm, and the cat in the bottom-left corner.
 * Static layers are pre-rendered offscreen; per frame only the rotated record, sheen,
 * tonearm and cat are drawn. Backing size changes only inside the rAF callback.
 */
import { Cat } from './cat.ts';
import type { CoverImage } from './covers.ts';
import { Layers } from './layers.ts';

const DPR_MAX = 2;
const RPM = 100 / 3;

export interface Geometry {
  w: number;
  h: number;
  /** Plinth rectangle (kept close to square, centred vertically). */
  px: number;
  py: number;
  pw: number;
  ph: number;
  cx: number;
  cy: number;
  r: number;
}

export class Turntable {
  readonly canvas: HTMLCanvasElement;
  private g: CanvasRenderingContext2D;
  private layers: Layers;
  readonly cat = new Cat();
  geo: Geometry = { w: 0, h: 0, px: 0, py: 0, pw: 0, ph: 0, cx: 0, cy: 0, r: 0 };
  private dpr = 1;
  private pendingSize: { w: number; h: number } | null = null;
  private plinth: HTMLCanvasElement | null = null;
  private record: HTMLCanvasElement | null = null;
  private sheen: HTMLCanvasElement | null = null;
  private label: CoverImage | null = null;

  /** Record angle in radians. */
  angle = 0;
  /** Visual playback ratio × hidden factor (set by the round). */
  visualRatio = 1;
  /** 0 = stopped, 1 = full speed. Eased on drag release. */
  spin = 1;
  private spinTarget = 1;
  /** Tonearm wobble amount (0..1), symmetric: from change since round start, never from 1×. */
  wobble = 0;
  /** 0 = stylus on the record, 1 = lifted. Eased toward `armLiftTarget`. */
  armLift = 0;
  armLiftTarget = 0;
  /** Show a subtle loading shimmer over the label. */
  loading = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.g = canvas.getContext('2d', { alpha: true })!;
    this.layers = new Layers(this.g);
    new ResizeObserver((entries) => {
      const r = entries[0].contentRect;
      this.pendingSize = { w: r.width, h: r.height };
    }).observe(canvas);
  }

  /** Prepare the label before the round becomes visible. */
  setLabel(img: CoverImage | null) {
    this.label = img;
    if (this.geo.r > 0) this.renderLayers();
  }

  holdSpin(hold: boolean) {
    this.spinTarget = hold ? 0 : 1;
    if (hold) this.spin = 0;
  }

  private applySize() {
    const s = this.pendingSize;
    if (!s) return;
    this.pendingSize = null;
    this.dpr = Math.min(DPR_MAX, window.devicePixelRatio || 1);
    this.canvas.width = Math.max(1, Math.round(s.w * this.dpr));
    this.canvas.height = Math.max(1, Math.round(s.h * this.dpr));
    // Compact rounded base hugging the record; room on the right for the tonearm pivot.
    const r = Math.min(s.w * 0.392, s.h * 0.4);
    const pw = r * 2.5;
    const ph = r * 2.4;
    const px = (s.w - pw) / 2;
    const py = (s.h - ph) / 2;
    this.geo = { w: s.w, h: s.h, px, py, pw, ph, cx: px + r * 1.17, cy: py + r * 1.17, r };
    this.renderLayers();
  }

  private renderLayers() {
    this.layers.clear();
    this.renderPlinth();
    this.renderRecord();
    this.renderSheen();
  }

  private offscreen(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
    const [c, g] = this.layers.make(w * this.dpr, h * this.dpr);
    g.scale(this.dpr, this.dpr);
    return [c, g];
  }

  private renderPlinth() {
    const { w, h, cx, cy, r, px: x0, py: y0, pw, ph } = this.geo;
    const [c, g] = this.offscreen(w, h);
    const rad = r * 0.09;
    // Soft shadow under the base.
    g.save();
    g.shadowColor = 'rgba(6,2,4,0.7)';
    g.shadowBlur = 34;
    g.shadowOffsetY = 14;
    g.beginPath();
    g.roundRect(x0, y0, pw, ph, rad);
    g.fillStyle = '#12060A';
    g.fill();
    g.restore();
    // Black lacquer over cherry, with a long gloss across it.
    const lacquer = g.createLinearGradient(x0, y0, x0 + pw * 0.5, y0 + ph);
    lacquer.addColorStop(0, '#1D070C');
    lacquer.addColorStop(0.4, '#0F0407');
    lacquer.addColorStop(1, '#050203');
    g.save();
    g.beginPath();
    g.roundRect(x0, y0, pw, ph, rad);
    g.clip();
    g.fillStyle = lacquer;
    g.fillRect(x0, y0, pw, ph);
    const gloss = g.createLinearGradient(x0, y0, x0 + pw, y0 + ph * 0.8);
    gloss.addColorStop(0.1, 'rgba(255,170,182,0)');
    gloss.addColorStop(0.22, 'rgba(255,170,182,0.06)');
    gloss.addColorStop(0.235, 'rgba(255,170,182,0.02)');
    gloss.addColorStop(0.5, 'rgba(255,170,182,0)');
    g.fillStyle = gloss;
    g.fillRect(x0, y0, pw, ph);
    g.restore();
    g.beginPath();
    g.roundRect(x0 + 0.5, y0 + 0.5, pw - 1, ph - 1, rad);
    g.strokeStyle = 'rgba(255,150,162,0.13)';
    g.lineWidth = 1;
    g.stroke();
    // A fine inlaid line, notched at the corners like old ironwork.
    const m = r * 0.07;
    const n = r * 0.13;
    const [l, u, e, d] = [x0 + m, y0 + m, x0 + pw - m, y0 + ph - m];
    g.beginPath();
    g.moveTo(l + n, u);
    g.lineTo(e - n, u);
    g.quadraticCurveTo(e - n, u + n, e, u + n);
    g.lineTo(e, d - n);
    g.quadraticCurveTo(e - n, d - n, e - n, d);
    g.lineTo(l + n, d);
    g.quadraticCurveTo(l + n, d - n, l, d - n);
    g.lineTo(l, u + n);
    g.quadraticCurveTo(l + n, u + n, l + n, u);
    g.strokeStyle = 'rgba(150,36,54,0.42)';
    g.stroke();
    // Platter.
    g.beginPath();
    g.arc(cx, cy, r * 1.05, 0, Math.PI * 2);
    g.fillStyle = '#0D0508';
    g.fill();
    g.strokeStyle = 'rgba(168,62,78,0.35)';
    g.lineWidth = 1.2;
    g.stroke();
    // Tonearm base + rest.
    const [ax, ay] = this.pivot();
    g.beginPath();
    g.arc(ax, ay, r * 0.15, 0, Math.PI * 2);
    g.fillStyle = '#14080C';
    g.fill();
    g.strokeStyle = 'rgba(168,62,78,0.6)';
    g.stroke();
    g.beginPath();
    g.roundRect(ax - r * 0.04, ay + r * 0.95, r * 0.08, r * 0.16, r * 0.04);
    g.fillStyle = '#3A3236';
    g.fill();
    // Two little steel knobs (bottom-right).
    for (const k of [0, 1]) {
      const kx = x0 + pw - r * 0.17;
      const ky = y0 + ph - r * 0.2 - k * r * 0.24;
      g.beginPath();
      g.arc(kx, ky, r * 0.07, 0, Math.PI * 2);
      const kg = g.createRadialGradient(kx - 2, ky - 2, 1, kx, ky, r * 0.07);
      kg.addColorStop(0, '#C9C2C5');
      kg.addColorStop(1, '#3C3438');
      g.fillStyle = kg;
      g.fill();
    }
    this.plinth = c;
  }

  private pivot(): [number, number] {
    const { px, py, pw, r } = this.geo;
    return [px + pw - r * 0.17, py + r * 0.2];
  }

  private renderRecord() {
    const { r } = this.geo;
    if (r <= 0) return;
    const size = r * 2;
    const [c, g] = this.offscreen(size, size);
    g.translate(r, r);
    // Vinyl.
    g.beginPath();
    g.arc(0, 0, r, 0, Math.PI * 2);
    const vinyl = g.createRadialGradient(0, 0, r * 0.3, 0, 0, r);
    vinyl.addColorStop(0, '#2C060E');
    vinyl.addColorStop(0.75, '#180308');
    vinyl.addColorStop(1, '#0B0204');
    g.fillStyle = vinyl;
    g.fill();
    // Grooves.
    for (let rr = r * 0.36; rr < r * 0.97; rr += 1.6) {
      g.beginPath();
      g.arc(0, 0, rr, 0, Math.PI * 2);
      const band = Math.sin(rr * 0.21) * 0.5 + 0.5;
      g.strokeStyle = `rgba(255,140,155,${0.025 + band * 0.035})`;
      g.lineWidth = 0.6;
      g.stroke();
    }
    // Track gaps.
    for (const f of [0.52, 0.66, 0.8]) {
      g.beginPath();
      g.arc(0, 0, r * f, 0, Math.PI * 2);
      g.strokeStyle = 'rgba(8,0,3,0.7)';
      g.lineWidth = 1.5;
      g.stroke();
    }
    // Label.
    const lr = r * 0.33;
    g.save();
    g.beginPath();
    g.arc(0, 0, lr, 0, Math.PI * 2);
    g.clip();
    if (this.label) {
      g.drawImage(this.label, -lr, -lr, lr * 2, lr * 2);
    } else {
      g.fillStyle = '#2A0A12';
      g.fillRect(-lr, -lr, lr * 2, lr * 2);
    }
    g.restore();
    g.beginPath();
    g.arc(0, 0, lr, 0, Math.PI * 2);
    g.strokeStyle = 'rgba(168,62,78,0.7)';
    g.lineWidth = 1;
    g.stroke();
    // Spindle.
    g.beginPath();
    g.arc(0, 0, r * 0.025, 0, Math.PI * 2);
    g.fillStyle = '#B9AFB2';
    g.fill();
    this.record = c;
  }

  private renderSheen() {
    const { r } = this.geo;
    const size = r * 2;
    const [c, g] = this.offscreen(size, size);
    g.translate(r, r);
    g.beginPath();
    g.arc(0, 0, r, 0, Math.PI * 2);
    g.arc(0, 0, r * 0.34, 0, Math.PI * 2, true);
    g.clip('evenodd');
    if ('createConicGradient' in g) {
      const cg = g.createConicGradient(-Math.PI / 4, 0, 0);
      cg.addColorStop(0, 'rgba(224,69,90,0)');
      cg.addColorStop(0.06, 'rgba(200,50,70,0.13)');
      cg.addColorStop(0.13, 'rgba(224,69,90,0)');
      cg.addColorStop(0.5, 'rgba(224,69,90,0)');
      cg.addColorStop(0.56, 'rgba(255,120,140,0.08)');
      cg.addColorStop(0.63, 'rgba(224,69,90,0)');
      cg.addColorStop(1, 'rgba(224,69,90,0)');
      g.fillStyle = cg;
      g.fillRect(-r, -r, size, size);
    }
    this.sheen = c;
  }

  /** Advance and draw. dt in seconds. Called from the single rAF loop. */
  frame(dt: number, time: number, reduced: boolean) {
    this.applySize();
    if (this.geo.r > 0 && this.layers.needRedraw()) this.renderLayers();
    const { w, h, cx, cy, r } = this.geo;
    if (!w || !this.plinth || !this.record) return;
    // Ease spin back in over ~200ms after a drag.
    this.spin += (this.spinTarget - this.spin) * (1 - Math.exp(-dt / 0.07));
    this.angle += dt * ((RPM / 60) * Math.PI * 2) * this.visualRatio * this.spin;
    this.angle %= Math.PI * 2;
    this.cat.update(dt, reduced);
    this.armLift += (this.armLiftTarget - this.armLift) * (1 - Math.exp(-dt / 0.12));

    const g = this.g;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    g.drawImage(this.plinth, 0, 0, w, h);

    g.save();
    g.translate(cx, cy);
    g.rotate(this.angle);
    g.drawImage(this.record, -r, -r, r * 2, r * 2);
    g.restore();
    if (this.sheen) {
      g.save();
      g.translate(cx, cy);
      g.rotate(Math.sin(time * 0.3) * 0.04);
      g.drawImage(this.sheen, -r, -r, r * 2, r * 2);
      g.restore();
    }
    if (this.loading) {
      const a = 0.25 + 0.2 * Math.sin(time * 4);
      g.beginPath();
      g.arc(cx, cy, r * 0.4, time * 3, time * 3 + 1.2);
      g.strokeStyle = `rgba(224,69,90,${a})`;
      g.lineWidth = 2;
      g.stroke();
    }

    this.drawTonearm(g, time);
    const { px, py, pw, ph } = this.geo;
    const cs = Math.min(pw * 0.27, ph * 0.3);
    this.cat.draw(g, Math.max(cs * 0.45, px + cs * 0.12), Math.min(h - 2, py + ph + cs * 0.12), cs, time, reduced);
  }

  private drawTonearm(g: CanvasRenderingContext2D, time: number) {
    const { cx, cy, r } = this.geo;
    const [px, py] = this.pivot();
    // Rest angle so the stylus sits on the outer grooves.
    const tx = cx + r * 0.5;
    const ty = cy - r * 0.5;
    const base = Math.atan2(ty - py, tx - px);
    const len = Math.hypot(tx - px, ty - py);
    const wob = this.wobble * (Math.sin(time * 7.3) * 0.006 + Math.sin(time * 3.1) * 0.004);
    const lift = this.armLift;
    g.save();
    g.translate(px, py);
    g.rotate(base + wob - lift * 0.07);
    // Shadow: falls further away as the arm lifts.
    const so = 5 + lift * r * 0.12;
    g.strokeStyle = `rgba(0,0,0,${0.45 - lift * 0.18})`;
    g.lineWidth = r * 0.05;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(4, so);
    g.lineTo(len + 4 + lift * 4, so);
    g.stroke();
    g.scale(1 + lift * 0.03, 1 + lift * 0.03);
    // Arm.
    const steel = g.createLinearGradient(0, -r * 0.03, 0, r * 0.03);
    steel.addColorStop(0, '#C9C2C5');
    steel.addColorStop(0.5, '#746B6F');
    steel.addColorStop(1, '#4B4347');
    g.strokeStyle = steel;
    g.lineWidth = r * 0.035;
    g.beginPath();
    g.moveTo(-r * 0.12, 0);
    g.lineTo(len, 0);
    g.stroke();
    // Counterweight.
    g.beginPath();
    g.roundRect(-r * 0.24, -r * 0.06, r * 0.12, r * 0.12, r * 0.03);
    g.fillStyle = '#2A2327';
    g.fill();
    // Headshell.
    g.save();
    g.translate(len, 0);
    g.rotate(0.45);
    g.beginPath();
    g.roundRect(-r * 0.02, -r * 0.05, r * 0.14, r * 0.1, r * 0.025);
    g.fillStyle = '#B9AFB2';
    g.fill();
    g.beginPath();
    g.roundRect(r * 0.03, -r * 0.03, r * 0.06, r * 0.06, r * 0.015);
    g.fillStyle = '#14080C';
    g.fill();
    g.restore();
    // Pivot cap.
    g.beginPath();
    g.arc(0, 0, r * 0.07, 0, Math.PI * 2);
    const cap = g.createRadialGradient(-2, -2, 1, 0, 0, r * 0.07);
    cap.addColorStop(0, '#D6D0D2');
    cap.addColorStop(1, '#3C3438');
    g.fillStyle = cap;
    g.fill();
    g.restore();
  }
}
