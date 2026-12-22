/** /admin: visitors and finished games, in two tabs (Overview, Games). Everything on it comes from GET /api/admin. */
import '@fontsource/special-elite/latin-400.css';
import '@fontsource/grenze/latin-500.css';
import '@fontsource/grenze/latin-600.css';
import './admin.css';
import { rankTitle } from '../../shared/scoring.ts';

interface Stats {
  visits: number;
  visitors: number;
  games: number;
  players: number;
  average: number | null;
  best: number | null;
  daily: { day: string; visitors: number; games: number }[];
  sources: [string, number][];
  countries: [string, number][];
  devices: [string, number][];
}
interface Game {
  id: number;
  created_at: string;
  name: string;
  score: number;
  country: string | null;
  device: string | null;
  ip: string | null;
}

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const num = (n: number | null) => (n === null ? '–' : n.toLocaleString('en-GB'));
const countryNames = new Intl.DisplayNames(['en'], { type: 'region' });
const country = (c: string | null) => {
  try {
    return c ? (countryNames.of(c) ?? c) : 'Unknown';
  } catch {
    return c!;
  }
};
const shortDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const clock = (d: Date) => d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const when = (t: string) => {
  const d = new Date(t);
  const now = new Date();
  const back = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 86_400_000);
  const year = d.getFullYear() === now.getFullYear() ? undefined : 'numeric';
  const day = back === 0 ? 'Today' : back === 1 ? 'Yesterday' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year });
  return `${day}, ${clock(d)}`;
};

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  e.textContent = text; // names come from players: always text, never HTML
  return e;
}

/** Samsung phones give a code instead of a name. The common ones, by the digits after "SM-". */
const GALAXY: Record<string, string> = {
  G991: 'S21', G996: 'S21+', G998: 'S21 Ultra', S901: 'S22', S906: 'S22+', S908: 'S22 Ultra', S911: 'S23', S916: 'S23+', S918: 'S23 Ultra',
  S921: 'S24', S926: 'S24+', S928: 'S24 Ultra', S931: 'S25', S936: 'S25+', S938: 'S25 Ultra',
  A346: 'A34', A356: 'A35', A536: 'A53', A546: 'A54', A556: 'A55',
};
const deviceName = (d: string) => d.replace(/^SM-([A-Z]\d{3})\w*/, (code, k: string) => (GALAXY[k] ? `Galaxy ${GALAXY[k]}` : `Samsung ${code}`));

class SignedOut extends Error {}
async function get<T>(query: string): Promise<T> {
  const res = await fetch(`/api/admin?${query}`);
  if (res.status === 401) throw new SignedOut();
  const b = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((b as { message?: string }).message ?? 'Something went wrong');
  return b as T;
}

let days = 7;
let last = 0;
let statsRun = 0;
let gamesRun = 0;

function show(which: 'login' | 'page') {
  $('login').hidden = which !== 'login';
  $('page').hidden = which !== 'page';
  if (which === 'login') $('password').focus();
}
function problem(e: unknown) {
  if (e instanceof SignedOut) show('login');
  else $('page-error').textContent = e instanceof Error ? e.message : 'Something went wrong';
}

async function loadStats() {
  const run = ++statsRun;
  for (const b of $('periods').querySelectorAll('button')) b.setAttribute('aria-pressed', String(Number(b.dataset.days) === days));
  $('refresh').classList.add('spin');
  try {
    const s = await get<Stats>(`days=${days}`);
    if (run !== statsRun) return;
    $('page-error').textContent = '';
    show('page'); // shown first: the chart measures itself
    drawStats(s);
  } catch (e) {
    if (run === statsRun) {
      if (!(e instanceof SignedOut)) show('page');
      problem(e);
    }
  } finally {
    if (run === statsRun) $('refresh').classList.remove('spin');
  }
}

function drawStats(s: Stats) {
  const many = s.daily.length > 1;
  const visitors = many ? s.daily.map((d) => d.visitors) : null;
  const games = many ? s.daily.map((d) => d.games) : null;
  $('kpis').replaceChildren(
    kpi('Visitors', num(s.visitors), visitors, `${num(s.visits)} visit${s.visits === 1 ? '' : 's'}`),
    kpi('Games finished', num(s.games), games, days === 1 ? 'today' : `last ${days} days`),
    kpi('Players', num(s.players), null, 'who finished a game'),
    kpi('Average score', num(s.average), null, s.best === null ? 'no games yet' : `best ${num(s.best)}`),
  );
  $('ov').classList.toggle('one-day', !many);
  $('activity-card').hidden = !many;
  if (many) {
    const labels = s.daily.map((d) => shortDay(d.day));
    $('activity-sub').textContent = `Per day, last ${days} days`;
    areaChart($('activity'), labels, labels, [
      { name: 'Visitors', color: 'var(--bone)', values: visitors! },
      { name: 'Games', color: 'var(--accent)', values: games! },
    ]);
  }
  bars($('sources'), s.sources.slice(0, 8), 'No visits yet');
  bars($('countries'), s.countries.slice(0, 8).map(([c, n]): [string, number] => [country(c), n]), 'No visits yet');
  bars($('devices'), s.devices.slice(0, 8), 'No visits yet');
  $('updated').textContent = `Updated ${clock(new Date())}`;
}

/** A horizontal bar list: one measure, one hue, the value written beside each bar. */
function bars(target: HTMLElement, rows: [string, number][], empty = 'Nothing yet') {
  target.replaceChildren();
  const max = Math.max(0, ...rows.map((r) => r[1]));
  if (!max) return target.append(el('p', 'sub', empty));
  const total = rows.reduce((n, r) => n + r[1], 0);
  for (const [label, n] of rows) {
    const row = el('div', 'bar-row');
    row.title = `${label}: ${num(n)} (${Math.round((n / total) * 100)}%)`;
    const track = el('div', 'bar-track');
    const fill = el('div', 'bar-fill');
    // Zero draws no bar at all; anything else at least a sliver, so it reads as 'some'.
    fill.style.width = n ? `max(3px, ${(n / max) * 100}%)` : '0';
    track.append(fill);
    row.append(el('span', 'bar-label', label), track, el('span', 'bar-value', num(n)));
    target.append(row);
  }
}


const SVG = 'http://www.w3.org/2000/svg';
function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}) {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
}


/** A smooth line through the points that never overshoots between two of them. */
function smooth(pts: [number, number][]) {
  if (!pts.length) return '';
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    const p = pts[i - 2] ?? pts[i - 1];
    const n = pts[i + 1] ?? pts[i];
    const lo = Math.min(y0, y1);
    const hi = Math.max(y0, y1);
    const c1y = Math.min(hi, Math.max(lo, y0 + (y1 - p[1]) / 6));
    const c2y = Math.min(hi, Math.max(lo, y1 - (n[1] - y0) / 6));
    d += ` C${x0 + (x1 - x0) / 3},${c1y} ${x1 - (x1 - x0) / 3},${c2y} ${x1},${y1}`;
  }
  return d;
}

/** Line + soft fill in a 100×H box stretched to its container. */
let gradN = 0;
function linePlot(values: number[], max: number, color: string, h: number, fill = true) {
  const g = svg('g');
  if (!values.length) return g;
  const step = values.length > 1 ? 100 / (values.length - 1) : 0;
  const pts = values.map((v, i): [number, number] => [values.length > 1 ? i * step : 50, h - (max ? (v / max) * h : 0)]);
  const line = smooth(pts);
  if (fill) {
    const id = `fade${++gradN}`;
    const grad = svg('linearGradient', { id, x1: 0, y1: 0, x2: 0, y2: 1 });
    grad.append(svg('stop', { offset: 0, 'stop-color': color, 'stop-opacity': 0.32 }), svg('stop', { offset: 1, 'stop-color': color, 'stop-opacity': 0 }));
    const defs = svg('defs');
    defs.append(grad);
    g.append(defs, svg('path', { d: `${line} L${pts.at(-1)![0]},${h} L${pts[0][0]},${h} Z`, fill: `url(#${id})` }));
  }
  g.append(svg('path', { d: line, fill: 'none', stroke: color, 'stroke-width': 2, 'vector-effect': 'non-scaling-stroke', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
  return g;
}

function spark(values: number[] | null) {
  const box = el('div', 'spark');
  if (!values || values.length < 2 || !values.some((v) => v > 0)) return box;
  const min = Math.min(...values);
  const lift = min > 0 ? min * 0.8 : 0; // averages hover far above zero: show their movement
  const s = svg('svg', { viewBox: '0 0 100 32', preserveAspectRatio: 'none', 'aria-hidden': 'true' });
  s.append(linePlot(values.map((v) => v - lift), Math.max(...values) - lift, 'var(--accent)', 32));
  box.append(s);
  return box;
}

function niceMax(v: number) {
  if (v <= 4) return 4;
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return v;
}

interface Series {
  name: string;
  color: string;
  values: number[];
}
/** Gridlines, smooth lines, labels, and a hover readout. */
function areaChart(target: HTMLElement, labels: string[], tips: string[], series: Series[]) {
  target.replaceChildren();
  const max = niceMax(Math.max(1, ...series.flatMap((s) => s.values)));
  const plot = el('div', 'plot');
  for (const f of [1, 0.5, 0]) {
    const line = el('div', 'grid-line');
    line.style.bottom = `${f * 100}%`;
    if (!f) line.classList.add('base');
    line.append(el('span', '', num(Math.round(max * f))));
    plot.append(line);
  }
  const H = 100;
  const s = svg('svg', { viewBox: `0 0 100 ${H}`, preserveAspectRatio: 'none', 'aria-hidden': 'true' });
  series.forEach((x, i) => s.append(linePlot(x.values, max, x.color, H, i === series.length - 1 || series.length === 1)));
  plot.append(s);

  const n = labels.length;
  const xAt = (i: number) => (n > 1 ? (i / (n - 1)) * 100 : 50);
  const guide = el('div', 'guide');
  guide.hidden = true;
  const dots = series.map((x) => {
    const d = el('div', 'dot');
    d.style.setProperty('--c', x.color);
    guide.append(d);
    return d;
  });
  const tip = el('div', 'tip');
  guide.append(tip);
  plot.append(guide);
  plot.addEventListener('pointermove', (e) => {
    const r = plot.getBoundingClientRect();
    const i = Math.max(0, Math.min(n - 1, Math.round(((e.clientX - r.left) / r.width) * (n - 1))));
    guide.hidden = false;
    guide.style.left = `${xAt(i)}%`;
    guide.classList.toggle('flip', xAt(i) > 70);
    series.forEach((x, k) => (dots[k].style.bottom = `${(x.values[i] / max) * 100}%`));
    tip.replaceChildren(el('strong', '', tips[i]), ...series.map((x) => {
      const row = el('span', 'tip-row');
      const sw = el('i');
      sw.style.background = x.color;
      row.append(sw, `${x.name} `, el('b', '', num(x.values[i])));
      return row;
    }));
  });
  plot.addEventListener('pointerleave', () => (guide.hidden = true));

  const axis = el('div', 'x-axis');
  const every = Math.ceil(n / (target.clientWidth < 520 ? 6 : 10));
  labels.forEach((l, i) => {
    if (i % every !== 0 && i !== n - 1) return;
    if (i === n - 1 && i % every !== 0 && (n - 1) % every < every / 2) return;
    const t = el('span', '', l);
    t.style.left = `${xAt(i)}%`;
    axis.append(t);
  });
  target.append(plot, axis);
  $('activity-legend').replaceChildren(
    ...(series.length > 1
      ? series.map((x) => {
          const k = el('span', 'key');
          const sw = el('i');
          sw.style.background = x.color;
          k.append(sw, x.name);
          return k;
        })
      : []),
  );
}

function kpi(label: string, value: string, series: number[] | null, note: string) {
  const c = el('article', 'kpi');
  const body = el('div', 'kpi-body');
  const left = el('div');
  left.append(el('span', 'kpi-value', value), el('span', 'sub', note));
  body.append(left);
  if (series) body.append(spark(series));
  c.append(el('span', 'kpi-label', label), body);
  return c;
}

async function loadGames(more = false) {
  const run = ++gamesRun;
  const name = $<HTMLInputElement>('find').value.trim();
  try {
    const r = await get<{ games: Game[]; more: boolean }>(new URLSearchParams({ view: 'games', before: String(more ? last : 0), name }).toString());
    if (run !== gamesRun) return;
    const rows = r.games.map((g) => {
      const tr = el('tr');
      tr.append(el('td', 'dim', when(g.created_at)), el('td', 'strong', g.name), el('td', 'num strong', num(g.score)), el('td', '', rankTitle(g.score)), el('td', '', country(g.country)), el('td', '', deviceName(g.device ?? '')), el('td', 'dim', g.ip ?? ''));
      return tr;
    });
    if (more) $('game-rows').append(...rows);
    else $('game-rows').replaceChildren(...rows);
    last = r.games.at(-1)?.id ?? last;
    $('more').hidden = !r.more;
    $('games-empty').hidden = $('game-rows').childElementCount > 0;
    $('games-empty').textContent = name ? 'No games under that name.' : 'No games yet.';
  } catch (e) {
    if (run === gamesRun) problem(e);
  }
}

const loadAll = () => Promise.all([loadStats(), loadGames()]);

$('login').addEventListener('submit', async (e) => {
  e.preventDefault();
  const input = $<HTMLInputElement>('password');
  $('login-error').textContent = '';
  try {
    const res = await fetch('/api/admin', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: input.value }) });
    if (res.ok) {
      input.value = '';
      return void loadAll();
    }
    const b = (await res.json().catch(() => ({}))) as { message?: string };
    $('login-error').textContent = b.message ?? 'Something went wrong';
  } catch {
    $('login-error').textContent = 'No connection';
  }
});
$('periods').addEventListener('click', (e) => {
  const d = Number((e.target as HTMLElement).dataset.days);
  if (!d) return;
  days = d;
  void loadStats();
});
$('refresh').addEventListener('click', () => void loadAll());
$('sign-out').addEventListener('click', async () => {
  await fetch('/api/admin', { method: 'DELETE' }).catch(() => {});
  location.reload();
});
$('more').addEventListener('click', () => void loadGames(true));
$('tabs').addEventListener('click', (e) => {
  const tab = (e.target as HTMLElement).closest('button')?.dataset.tab;
  if (!tab) return;
  for (const b of $('tabs').querySelectorAll('button')) b.setAttribute('aria-selected', String(b.dataset.tab === tab));
  $('panel-overview').hidden = $('periods').hidden = tab !== 'overview';
  $('panel-games').hidden = tab !== 'games';
  $('title').textContent = tab === 'games' ? 'Games' : 'Overview';
});
$('pw-eye').addEventListener('click', () => {
  const input = $<HTMLInputElement>('password');
  const shown = input.type === 'password';
  input.type = shown ? 'text' : 'password';
  $('pw-eye').setAttribute('aria-pressed', String(shown));
  input.focus();
});
let typing = 0;
$('find').addEventListener('input', () => {
  clearTimeout(typing);
  typing = window.setTimeout(() => void loadGames(), 250);
});

// Signed out, or no password set up yet → the login form.
void (async () => {
  const res = await fetch('/api/admin?days=1').catch(() => null);
  if (res && (res.status === 401 || res.status === 404)) show('login');
  else await loadAll();
})();
