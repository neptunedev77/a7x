/**
 * Background scene: a graveyard under a blood moon. A ruined cathedral on the horizon, a bare tree,
 * crooked stones and crosses, black candles on a stone slab. Everything is drawn in code: the still
 * parts once per resize; per frame only fog, bats, embers and flames.
 */

import { Layers } from './layers.ts';

const DPR_MAX = 2;
/** The scene is soft and dark: past this many pixels it only costs time (big and 4K screens). */
const MAX_PIXELS = 2_600_000;
/** At most about 60 drawings a second: faster screens gain nothing from more. */
const STEP = 0.012;

interface Bat {
  x: number;
  y: number;
  v: number;
  s: number;
  p: number;
  wait: number;
}
interface Ember {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  p: number;
}

export class Scene {
  private g: CanvasRenderingContext2D;
  private layers: Layers;
  private waited = 0;
  private dpr = 1;
  private w = 0;
  private h = 0;
  private pending: { w: number; h: number } | null = null;
  private staticLayer: HTMLCanvasElement | null = null;
  private fog: HTMLCanvasElement | null = null;
  private bats: Bat[] = [];
  private embers: Ember[] = [];
  private candles: { x: number; y: number; s: number; flare: number }[] = [];
  private noise = [0, 0, 0];

  constructor(private canvas: HTMLCanvasElement) {
    this.g = canvas.getContext('2d', { alpha: false })!;
    this.layers = new Layers(this.g);
    new ResizeObserver((e) => {
      const r = e[0].contentRect;
      this.pending = { w: r.width, h: r.height };
    }).observe(canvas);
  }

  /** Tap on a candle (home screen easter egg). */
  flareAt(x: number, y: number): boolean {
    for (const c of this.candles) {
      if (Math.hypot(x - c.x, y - (c.y - c.s * 0.6)) < c.s * 0.9) {
        c.flare = 1;
        return true;
      }
    }
    return false;
  }

  private layout() {
    const { w, h } = this;
    const cw = Math.min(w, 480);
    const colX = (w - cw) / 2;
    const slab = h * 0.88;
    const cs = Math.min(52, cw * 0.11);
    this.candles =
      w < 600
        ? [
            { x: cs * 0.24, y: h * 0.63, s: cs, flare: 0 },
            { x: w - cs * 0.2, y: h * 0.59, s: cs * 0.8, flare: 0 },
          ]
        : [
            { x: colX - cs * 1.5, y: slab, s: cs, flare: 0 },
            { x: colX - cs * 2.4, y: slab + 5, s: cs * 0.62, flare: 0 },
            { x: colX + cw + cs * 1.5, y: slab + 3, s: cs * 0.8, flare: 0 },
          ];
    this.bats = Array.from({ length: w < 600 ? 3 : 6 }, (_, i) => this.newBat(i * 2.5));
    this.embers = Array.from({ length: 26 }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      vx: (Math.random() - 0.5) * 6,
      vy: -5 - Math.random() * 12,
      r: 0.6 + Math.random() * 1.1,
      p: Math.random() * 10,
    }));
  }

  private newBat(wait: number): Bat {
    const left = Math.random() < 0.5;
    const s = 7 + Math.random() * 9;
    return { x: left ? -30 : this.w + 30, y: this.h * (0.05 + Math.random() * 0.3), v: (left ? 1 : -1) * (24 + s * 2.4), s, p: Math.random() * 6, wait };
  }

  private renderStatic() {
    const { w, h } = this;
    this.layers.clear();
    const [c, g] = this.layers.make(w * this.dpr, h * this.dpr);
    g.scale(this.dpr, this.dpr);
    let seed = 77;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const phone = w < 600;
    const horizon = h * 0.7;

    // Sky: black overhead, dark cherry toward the ground.
    const sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#030102');
    sky.addColorStop(0.45, '#0c0306');
    sky.addColorStop(0.72, '#1f050c');
    sky.addColorStop(1, '#060203');
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) {
      g.fillStyle = `rgba(236,214,210,${0.08 + rnd() * 0.25})`;
      const r = rnd() * 0.9 + 0.2;
      g.fillRect(rnd() * w, rnd() * h * 0.45, r, r);
    }

    // Blood moon.
    const mr = phone ? w * 0.27 : Math.min(w * 0.12, h * 0.2);
    const mx = phone ? w * 0.8 : w * 0.76;
    const my = phone ? h * 0.17 : h * 0.24;
    const halo = g.createRadialGradient(mx, my, mr * 0.8, mx, my, mr * 3.2);
    halo.addColorStop(0, 'rgba(150,14,34,0.26)');
    halo.addColorStop(0.4, 'rgba(110,10,26,0.08)');
    halo.addColorStop(1, 'rgba(120,10,30,0)');
    g.fillStyle = halo;
    g.fillRect(0, 0, w, h);
    g.save();
    g.beginPath();
    g.arc(mx, my, mr, 0, Math.PI * 2);
    g.clip();
    const moon = g.createRadialGradient(mx - mr * 0.35, my - mr * 0.35, mr * 0.1, mx, my, mr * 1.05);
    moon.addColorStop(0, '#741022');
    moon.addColorStop(0.6, '#4f0916');
    moon.addColorStop(1, '#28040b');
    g.fillStyle = moon;
    g.fillRect(mx - mr, my - mr, mr * 2, mr * 2);
    for (let i = 0; i < 16; i++) {
      const a = rnd() * Math.PI * 2;
      const d = Math.sqrt(rnd()) * mr * 0.95;
      const r = mr * (0.05 + rnd() * 0.2);
      const cx = mx + Math.cos(a) * d;
      const cy = my + Math.sin(a) * d;
      const crater = g.createRadialGradient(cx, cy, 0, cx, cy, r);
      crater.addColorStop(0, 'rgba(40,2,10,0.34)');
      crater.addColorStop(1, 'rgba(40,2,10,0)');
      g.fillStyle = crater;
      g.fillRect(cx - r, cy - r, r * 2, r * 2);
    }
    g.restore();
    // Thin clouds cutting across it.
    for (let i = 0; i < 5; i++) {
      const cy = my - mr * 0.5 + i * mr * 0.36;
      const cx = mx + (rnd() - 0.5) * mr * 1.6;
      g.save();
      g.translate(cx, cy);
      g.scale(1, 0.09);
      const r = mr * (0.9 + rnd() * 0.8);
      const cl = g.createRadialGradient(0, 0, 0, 0, 0, r);
      cl.addColorStop(0, 'rgba(10,3,6,0.62)');
      cl.addColorStop(1, 'rgba(10,3,6,0)');
      g.fillStyle = cl;
      g.fillRect(-r, -r, r * 2, r * 2);
      g.restore();
    }

    // The cathedral, far away.
    const far = '#090205';
    const cu = phone ? w * 0.0125 : Math.min(8.5, h * 0.0105);
    this.cathedral(g, phone ? w * 0.02 : w * 0.13, horizon + 8, cu, far);
    // Hill, stones, crosses.
    g.fillStyle = '#070204';
    g.beginPath();
    g.moveTo(0, h);
    g.lineTo(0, horizon + h * 0.015);
    for (let x = 0; x <= w + 20; x += 20) g.lineTo(x, horizon + Math.sin(x * 0.006 + 1) * h * 0.012 + Math.sin(x * 0.023) * 3);
    g.lineTo(w, h);
    g.fill();
    const near = '#040102';
    const step = phone ? 46 : 74;
    for (let x = step * 0.4; x < w; x += step * (0.7 + rnd() * 0.7)) {
      this.grave(g, x, horizon + 16 + rnd() * h * 0.07, 11 + rnd() * 11, rnd, near);
    }
    // A bare tree on the edge.
    g.strokeStyle = near;
    g.lineCap = 'round';
    const branch = (x: number, y: number, a: number, len: number, wd: number) => {
      if (len < 7) return;
      const x2 = x + Math.cos(a) * len;
      const y2 = y + Math.sin(a) * len;
      g.lineWidth = wd;
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + Math.cos(a + 0.25) * len * 0.5, y + Math.sin(a + 0.25) * len * 0.5, x2, y2);
      g.stroke();
      const n = rnd() < 0.35 ? 3 : 2;
      for (let i = 0; i < n; i++) branch(x2, y2, a + (i - (n - 1) / 2) * (0.55 + rnd() * 0.35) + (rnd() - 0.5) * 0.3, len * (0.66 + rnd() * 0.16), wd * 0.64);
    };
    const tl = phone ? h * 0.1 : h * 0.15;
    branch(phone ? w * 1.02 : w * 0.95, horizon + h * 0.06, -Math.PI / 2 - 0.14, tl, tl * 0.13);
    if (!phone) branch(w * 0.03, horizon + h * 0.08, -Math.PI / 2 + 0.16, tl * 0.8, tl * 0.1);

    // Stone slab in front.
    const ty = h * 0.88;
    const slab = g.createLinearGradient(0, ty, 0, h);
    slab.addColorStop(0, '#12060a');
    slab.addColorStop(0.12, '#0b0406');
    slab.addColorStop(1, '#040102');
    g.fillStyle = slab;
    g.fillRect(0, ty, w, h - ty);
    g.fillStyle = 'rgba(170,40,58,0.18)';
    g.fillRect(0, ty, w, 1.2);
    g.strokeStyle = 'rgba(0,0,0,0.55)';
    g.lineWidth = 1;
    for (let i = 0; i < 4; i++) {
      let x = rnd() * w;
      let y = ty + 2;
      g.beginPath();
      g.moveTo(x, y);
      while (y < h) g.lineTo((x += (rnd() - 0.5) * 26), (y += 6 + rnd() * 10));
      g.stroke();
    }

    for (const k of this.candles) this.candleBody(g, k.x, k.y, k.s);

    // Dark edges.
    const v = g.createRadialGradient(w / 2, h * 0.48, Math.min(w, h) * 0.3, w / 2, h * 0.5, Math.max(w, h) * 0.75);
    v.addColorStop(0, 'rgba(5,1,3,0)');
    v.addColorStop(1, 'rgba(3,0,1,0.72)');
    g.fillStyle = v;
    g.fillRect(0, 0, w, h);

    // Grain.
    const img = g.getImageData(0, 0, c.width, c.height);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const n = (Math.random() - 0.5) * 8;
      d[i] += n;
      d[i + 1] += n * 0.7;
      d[i + 2] += n * 0.7;
    }
    g.putImageData(img, 0, 0);
    this.staticLayer = c;

    // One soft bank of fog, drawn twice while it drifts.
    const [f, fg] = this.layers.make(512, 128);
    for (let i = 0; i < 14; i++) {
      const x = 60 + rnd() * 392;
      const y = 50 + rnd() * 30;
      const r = 30 + rnd() * 30;
      const p = fg.createRadialGradient(x, y, 0, x, y, r);
      p.addColorStop(0, 'rgba(130,55,68,0.08)');
      p.addColorStop(1, 'rgba(190,90,105,0)');
      fg.fillStyle = p;
      fg.fillRect(x - r, y - r, r * 2, r * 2);
    }
    this.fog = f;
  }

  /** A ruined cathedral silhouette standing on (x, y); u is its unit of size. */
  private cathedral(g: CanvasRenderingContext2D, x: number, y: number, u: number, color: string) {
    g.fillStyle = color;
    const spire = (sx: number, sw: number, wall: number, tip: number) => {
      g.beginPath();
      g.moveTo(sx, y);
      g.lineTo(sx, y - wall);
      g.lineTo(sx - u * 0.4, y - wall);
      g.lineTo(sx + sw / 2, y - wall - tip);
      g.lineTo(sx + sw + u * 0.4, y - wall);
      g.lineTo(sx + sw, y - wall);
      g.lineTo(sx + sw, y);
      g.fill();
      const cx = sx + sw / 2;
      const top = y - wall - tip;
      g.fillRect(cx - u * 0.09, top - u * 1.5, u * 0.18, u * 1.7);
      g.fillRect(cx - u * 0.45, top - u * 1.05, u * 0.9, u * 0.18);
      for (const k of [0.1, 0.9]) {
        g.beginPath();
        g.moveTo(sx + sw * k - u * 0.35, y - wall);
        g.lineTo(sx + sw * k, y - wall - u * 2.2);
        g.lineTo(sx + sw * k + u * 0.35, y - wall);
        g.fill();
      }
    };
    spire(x + u * 2, u * 5, u * 21, u * 13);
    spire(x + u * 13, u * 5, u * 17, u * 10);
    // Gable between the towers.
    g.beginPath();
    g.moveTo(x + u * 7, y);
    g.lineTo(x + u * 7, y - u * 13);
    g.lineTo(x + u * 10, y - u * 18);
    g.lineTo(x + u * 13, y - u * 13);
    g.lineTo(x + u * 13, y);
    g.fill();
    // Nave, its roof half gone.
    g.beginPath();
    g.moveTo(x + u * 18, y);
    g.lineTo(x + u * 18, y - u * 13);
    for (const [px, py] of [[21, 13.4], [22, 11.2], [24, 12], [25, 9.4], [27.5, 10.4], [28.5, 7.5], [31, 8.2], [32, 5], [33, 0]]) g.lineTo(x + u * px, y - u * py);
    g.fill();
    // Lancet windows with a dying light behind them.
    const lancet = (lx: number, ly: number, lw: number, lh: number, a: number) => {
      g.fillStyle = `rgba(170,24,44,${a})`;
      g.beginPath();
      g.moveTo(lx, ly);
      g.lineTo(lx, ly - lh * 0.6);
      g.quadraticCurveTo(lx, ly - lh * 0.88, lx + lw / 2, ly - lh);
      g.quadraticCurveTo(lx + lw, ly - lh * 0.88, lx + lw, ly - lh * 0.6);
      g.lineTo(lx + lw, ly);
      g.fill();
    };
    lancet(x + u * 3.9, y - u * 13, u * 1.2, u * 5, 0.4);
    lancet(x + u * 14.9, y - u * 10, u * 1.2, u * 4.5, 0.3);
    lancet(x + u * 9.2, y - u * 6, u * 1.6, u * 6, 0.5);
    for (let i = 0; i < 4; i++) lancet(x + u * (19.4 + i * 3), y - u * 2.4, u * 1.1, u * 4.2 - i * u * 0.3, 0.26 - i * 0.05);
  }

  private grave(g: CanvasRenderingContext2D, x: number, y: number, s: number, rnd: () => number, color: string) {
    g.save();
    g.translate(x, y);
    g.rotate((rnd() - 0.5) * 0.3);
    g.fillStyle = color;
    const kind = rnd();
    if (kind < 0.42) {
      g.fillRect(-s * 0.13, -s * 2.1, s * 0.26, s * 2.6);
      g.fillRect(-s * 0.62, -s * 1.6, s * 1.24, s * 0.26);
    } else if (kind < 0.8) {
      g.beginPath();
      g.moveTo(-s * 0.55, s * 0.5);
      g.lineTo(-s * 0.55, -s * 0.8);
      g.arc(0, -s * 0.8, s * 0.55, Math.PI, 0);
      g.lineTo(s * 0.55, s * 0.5);
      g.fill();
    } else {
      g.beginPath();
      g.moveTo(-s * 0.42, s * 0.5);
      g.lineTo(-s * 0.3, -s * 2);
      g.lineTo(0, -s * 2.6);
      g.lineTo(s * 0.3, -s * 2);
      g.lineTo(s * 0.42, s * 0.5);
      g.fill();
    }
    g.restore();
  }

  /** Black wax with cherry drips. */
  private candleBody(g: CanvasRenderingContext2D, x: number, y: number, s: number) {
    const wx = g.createLinearGradient(x - s * 0.22, 0, x + s * 0.22, 0);
    wx.addColorStop(0, '#1a080d');
    wx.addColorStop(0.4, '#3a121c');
    wx.addColorStop(1, '#0d0407');
    g.fillStyle = wx;
    g.fillRect(x - s * 0.22, y - s * 1.1, s * 0.44, s * 1.1);
    g.fillStyle = '#7d1023';
    for (const [dx, len, wd] of [[-0.16, 0.42, 0.1], [-0.03, 0.24, 0.12], [0.11, 0.56, 0.1]]) {
      g.beginPath();
      g.roundRect(x + s * dx - (s * wd) / 2, y - s * 1.13, s * wd, s * len, s * 0.05);
      g.fill();
    }
    g.beginPath();
    g.ellipse(x, y - s * 1.1, s * 0.22, s * 0.05, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#080305';
    g.fillRect(x - 1, y - s * 1.24, 2, s * 0.14);
  }

  private drawBat(g: CanvasRenderingContext2D, b: Bat) {
    const flap = Math.sin(b.p * 11) * 0.75;
    const { s } = b;
    g.save();
    g.translate(b.x, b.y + Math.sin(b.p * 1.7) * 9);
    g.fillStyle = '#020001';
    g.beginPath();
    for (const d of [-1, 1]) {
      const tip = -flap * s * 0.9;
      g.moveTo(0, -s * 0.12);
      g.quadraticCurveTo(d * s * 0.6, -s * 0.5 + tip * 0.6, d * s * 1.5, tip);
      g.quadraticCurveTo(d * s * 1.12, tip * 0.7 + s * 0.08, d * s * 1.02, tip * 0.6 + s * 0.4);
      g.quadraticCurveTo(d * s * 0.75, tip * 0.3 + s * 0.1, d * s * 0.52, tip * 0.25 + s * 0.42);
      g.quadraticCurveTo(d * s * 0.3, s * 0.12, 0, s * 0.3);
    }
    g.ellipse(0, 0, s * 0.15, s * 0.33, 0, 0, Math.PI * 2);
    g.moveTo(-s * 0.14, -s * 0.24);
    g.lineTo(-s * 0.1, -s * 0.5);
    g.lineTo(0, -s * 0.3);
    g.lineTo(s * 0.1, -s * 0.5);
    g.lineTo(s * 0.14, -s * 0.24);
    g.fill();
    g.restore();
  }

  frame(elapsed: number, time: number, reduced: boolean) {
    this.waited += elapsed;
    const p = this.pending;
    if (!p && this.waited < STEP) return;
    const dt = this.waited;
    this.waited = 0;
    if (p) {
      this.pending = null;
      this.dpr = Math.min(DPR_MAX, window.devicePixelRatio || 1, Math.max(1, Math.sqrt(MAX_PIXELS / Math.max(1, p.w * p.h))));
      this.w = p.w;
      this.h = p.h;
      this.canvas.width = Math.max(1, Math.round(p.w * this.dpr));
      this.canvas.height = Math.max(1, Math.round(p.h * this.dpr));
      if (!p.w || !p.h) return;
      this.layout();
      this.renderStatic();
    } else if (this.w && this.h && this.layers.needRedraw()) this.renderStatic();
    if (!this.staticLayer || !this.fog) return;
    const g = this.g;
    const { w, h } = this;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(this.staticLayer, 0, 0);
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // Fog between the stones.
    const t = reduced ? 0 : time;
    const fw = Math.max(w * 1.5, 700);
    g.drawImage(this.fog, w / 2 - fw / 2 + Math.sin(t * 0.05) * w * 0.2, h * 0.63, fw, h * 0.2);
    g.drawImage(this.fog, w / 2 - fw / 2 - Math.sin(t * 0.037 + 2) * w * 0.25, h * 0.7, fw, h * 0.19);

    if (!reduced) {
      this.bats.forEach((b, i) => {
        if (b.wait > 0) {
          b.wait -= dt;
          return;
        }
        b.p += dt;
        b.x += b.v * dt;
        if (b.x < -40 || b.x > w + 40) this.bats[i] = this.newBat(2 + Math.random() * 9);
        else this.drawBat(g, b);
      });
    }

    // Smoothed noise for the flames (never a strobe).
    for (let i = 0; i < this.noise.length; i++) {
      const target = Math.random() * 2 - 1;
      this.noise[i] += (target - this.noise[i]) * Math.min(1, dt * (2 + i * 2));
    }
    this.candles.forEach((c, i) => {
      c.flare = Math.max(0, c.flare - dt * 0.8);
      const n = reduced ? 0 : this.noise[i % 3] * 0.5 + Math.sin(time * (2.1 + i)) * 0.25;
      const f = 1 + c.flare * 0.8;
      const fx = c.x + (reduced ? 0 : this.noise[(i + 1) % 3] * 1.2);
      const fy = c.y - c.s * 1.25;
      const glowR = c.s * (3.2 + n * 0.25) * f;
      const glow = g.createRadialGradient(fx, fy, 0, fx, fy, glowR);
      glow.addColorStop(0, `rgba(210,44,48,${0.18 + n * 0.03 + c.flare * 0.14})`);
      glow.addColorStop(1, 'rgba(200,20,40,0)');
      g.fillStyle = glow;
      g.fillRect(fx - glowR, fy - glowR, glowR * 2, glowR * 2);
      g.beginPath();
      g.ellipse(fx, fy - c.s * 0.12 * f, c.s * 0.09 * f, c.s * (0.24 + n * 0.02) * f, n * 0.08, 0, Math.PI * 2);
      g.fillStyle = '#e8412f';
      g.fill();
      g.beginPath();
      g.ellipse(fx, fy - c.s * 0.05, c.s * 0.045, c.s * 0.11, 0, 0, Math.PI * 2);
      g.fillStyle = '#ffd0a8';
      g.fill();
    });

    // Embers rising.
    if (!reduced) {
      g.fillStyle = '#f0503f';
      for (const m of this.embers) {
        m.p += dt;
        m.x += (m.vx + Math.sin(m.p * 0.9) * 6) * dt;
        m.y += m.vy * dt;
        if (m.y < -5) {
          m.y = h + 5;
          m.x = Math.random() * w;
        }
        g.globalAlpha = (0.3 + 0.3 * Math.sin(m.p * 2.3)) * Math.min(1, m.y / (h * 0.5));
        g.beginPath();
        g.arc(m.x, m.y, m.r, 0, Math.PI * 2);
        g.fill();
      }
      g.globalAlpha = 1;
    }
  }
}
