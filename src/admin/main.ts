/** /admin: visitors and finished games. Everything on it comes from GET /api/admin. */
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
const when = (t: string) => new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

function el(tag: string, text = '', cls = ''): HTMLElement {
  const e = document.createElement(tag);
  e.textContent = text; // names come from players: always text, never HTML
  if (cls) e.className = cls;
  return e;
}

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
  $('numbers').classList.add('loading');
  try {
    const s = await get<Stats>(`days=${days}`);
    if (run !== statsRun) return;
    $('page-error').textContent = '';
    drawStats(s);
    show('page');
  } catch (e) {
    if (run === statsRun) {
      if (!(e instanceof SignedOut)) show('page');
      problem(e);
    }
  } finally {
    if (run === statsRun) $('numbers').classList.remove('loading');
  }
}

function drawStats(s: Stats) {
  const tiles: [string, string][] = [
    ['Visitors', num(s.visitors)],
    ['Visits', num(s.visits)],
    ['Games finished', num(s.games)],
    ['Players', num(s.players)],
    ['Average score', num(s.average)],
    ['Best score', num(s.best)],
  ];
  $('tiles').replaceChildren(
    ...tiles.map(([label, value]) => {
      const d = el('div');
      d.append(el('dt', label), el('dd', value));
      return d;
    }),
  );
  const many = s.daily.length > 1;
  $('charts').hidden = $('daily').hidden = !many;
  if (many) {
    chart($('chart-visitors'), s.daily.map((d) => [d.day, d.visitors]), 'visitor');
    chart($('chart-games'), s.daily.map((d) => [d.day, d.games]), 'game');
    $('daily-rows').replaceChildren(
      ...[...s.daily].reverse().map((d) => {
        const tr = el('tr');
        tr.append(el('td', shortDay(d.day)), el('td', num(d.visitors), 'n'), el('td', num(d.games), 'n'));
        return tr;
      }),
    );
  }
  list($('sources'), s.sources);
  list($('countries'), s.countries.map(([c, n]) => [country(c), n]));
  list($('devices'), s.devices);
}

function chart(box: HTMLElement, data: [string, number][], unit: string) {
  const max = Math.max(...data.map(([, n]) => n));
  const bars = el('div', '', 'bars');
  for (const [day, n] of data) {
    const b = el('div', '', 'bar');
    const label = `${shortDay(day)}: ${num(n)} ${unit}${n === 1 ? '' : 's'}`;
    b.tabIndex = 0;
    b.setAttribute('role', 'img');
    b.setAttribute('aria-label', label);
    const fill = el('i');
    fill.style.height = n ? `max(3px, ${(n / max) * 100}%)` : '0';
    b.append(fill);
    const open = () => {
      const r = b.getBoundingClientRect();
      const tip = $('tip');
      tip.textContent = label;
      tip.hidden = false;
      const half = tip.offsetWidth / 2 + 6;
      tip.style.left = `${Math.min(innerWidth - half, Math.max(half, r.left + r.width / 2))}px`;
      tip.style.top = `${r.top - 4}px`;
    };
    const close = () => ($('tip').hidden = true);
    b.addEventListener('pointerenter', open);
    b.addEventListener('pointerleave', close);
    b.addEventListener('focus', open);
    b.addEventListener('blur', close);
    bars.append(b);
  }
  box.replaceChildren(el('span', max ? `most: ${num(max)}` : 'nothing yet', 'top'), bars, el('span', shortDay(data[0][0]), 'from'), el('span', 'Today', 'to'));
}

function list(ol: HTMLElement, rows: [string, number][]) {
  const top = rows.slice(0, 8);
  const rest = rows.slice(8).reduce((sum, [, n]) => sum + n, 0);
  if (rest) top.push(['Others', rest]);
  ol.replaceChildren(
    ...(top.length ? top : ([['No visits yet', null]] as [string, number | null][])).map(([k, n]) => {
      const li = el('li');
      li.append(el('span', k), el('span', n === null ? '' : num(n)));
      return li;
    }),
  );
}

async function loadGames(more = false) {
  const run = ++gamesRun;
  const name = $<HTMLInputElement>('find').value.trim();
  try {
    const r = await get<{ games: Game[]; more: boolean }>(new URLSearchParams({ view: 'games', before: String(more ? last : 0), name }).toString());
    if (run !== gamesRun) return;
    const rows = r.games.map((g) => {
      const tr = el('tr');
      tr.append(el('td', when(g.created_at), 'dim'), el('td', g.name), el('td', num(g.score), 'n'), el('td', rankTitle(g.score)), el('td', country(g.country)), el('td', g.device ?? ''), el('td', g.ip ?? '', 'dim'));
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
    $('login-error').textContent = res.status === 404 ? 'No password is set up yet' : (b.message ?? 'Something went wrong');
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
