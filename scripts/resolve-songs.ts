/**
 * Turns scripts/songs.csv into src/data/songs.json, with previews and album covers from Apple.
 *
 *   npm run resolve-songs
 *
 * Every song is matched inside the band's own albums on iTunes by title AND duration (within 4 s),
 * so a live take, a clean edit or a cover can't slip in. Run it again any time to refresh preview links.
 * Covers are self-hosted in public/covers/: 600 webp, 600 jpg, 160 webp, named by content hash.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import type { Song } from '../shared/types.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const COVERS_DIR = join(ROOT, 'public/covers');
const ARTIST_ID = 6766228;
const MAX_OFF_MS = 4000;

interface Item {
  wrapperType: string;
  kind?: string;
  artistId: number;
  collectionId: number;
  collectionName: string;
  collectionExplicitness?: string;
  trackCount?: number;
  releaseDate?: string;
  artworkUrl100?: string;
  trackId: number;
  trackName: string;
  trackTimeMillis?: number;
  previewUrl?: string;
  trackViewUrl?: string;
}

const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’'`]/g, '')
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
const slug = (s: string) => normalize(s).replace(/ /g, '-');
/** Without "(Deluxe Edition)", "[Live in the LBC]", ", Pt. 1" spelling differences. */
const base = (s: string) => normalize(s.replace(/\s*[([].*?[)\]]/g, '').replace(/\bpt\b\.?/gi, 'part').replace(/\s+-\s+live.*$/i, ''));

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function lookup(params: string): Promise<Item[]> {
  for (let tries = 0; tries < 4; tries++) {
    const res = await fetch(`https://itunes.apple.com/lookup?country=US&limit=200&${params}`);
    if (res.ok) return ((await res.json()) as { results: Item[] }).results;
    await sleep(8000 * (tries + 1)); // iTunes allows about 20 requests a minute
  }
  throw new Error(`iTunes lookup failed: ${params}`);
}

function readCsv() {
  const [, ...lines] = readFileSync(join(ROOT, 'scripts/songs.csv'), 'utf8').trim().split(/\r?\n/);
  return lines.map((l) => {
    const c = [...l.matchAll(/("(?:[^"]|"")*"|[^,]*)(?:,|$)/g)].map((m) => m[1].replace(/^"|"$/g, '').replace(/""/g, '"'));
    return { title: c[0], album: c[1], ms: Number(c[2]) };
  });
}

async function cover(key: string, artworkUrl100: string): Promise<Song['cover']> {
  const remoteUrl = artworkUrl100.replace(/\/\d+x\d+bb\.(jpg|png)$/, '/600x600bb.jpg');
  const res = await fetch(remoteUrl);
  if (!res.ok) throw new Error(`cover ${key}: HTTP ${res.status}`);
  const src = Buffer.from(await res.arrayBuffer());
  const name = `${key}.${createHash('sha1').update(src).digest('hex').slice(0, 6)}`;
  if (!existsSync(join(COVERS_DIR, `${name}.webp`))) {
    const img = sharp(src).resize(600, 600, { fit: 'cover' });
    await img.clone().webp({ quality: 80 }).toFile(join(COVERS_DIR, `${name}.webp`));
    await img.clone().jpeg({ quality: 82, mozjpeg: true }).toFile(join(COVERS_DIR, `${name}.jpg`));
    await sharp(src).resize(160, 160).webp({ quality: 78 }).toFile(join(COVERS_DIR, `${name}.160.webp`));
  }
  const { dominant } = await sharp(src).resize(32, 32).stats();
  const hex = (n: number) => Math.round(n * 0.6).toString(16).padStart(2, '0');
  return {
    webp600: `/covers/${name}.webp`,
    jpg600: `/covers/${name}.jpg`,
    webp160: `/covers/${name}.160.webp`,
    color: `#${hex(dominant.r)}${hex(dominant.g)}${hex(dominant.b)}`.toUpperCase(),
    remoteUrl,
  };
}

async function main() {
  mkdirSync(COVERS_DIR, { recursive: true });
  const seeds = readCsv();
  const albums = (await lookup(`id=${ARTIST_ID}&entity=album`)).filter((a) => a.wrapperType === 'collection' && a.artistId === ARTIST_ID);
  const problems: string[] = [];
  const found = new Map<string, Song>();

  for (const name of new Set(seeds.map((s) => s.album))) {
    // Every edition of this album: the explicit, standard one first.
    const editions = albums
      .filter((a) => base(a.collectionName).startsWith(base(name)))
      .sort((a, b) => rank(a, name) - rank(b, name));
    if (!editions.length) {
      problems.push(`album not found: ${name}`);
      continue;
    }
    let missing = seeds.filter((s) => s.album === name);
    const key = slug(name);
    const art = await cover(key, editions[0].artworkUrl100!);
    for (const ed of editions.slice(0, 4)) {
      if (!missing.length) break;
      const tracks = (await lookup(`id=${ed.collectionId}&entity=song`)).filter((t) => t.kind === 'song' && t.previewUrl);
      missing = missing.filter((s) => {
        const t = tracks
          .filter((x) => base(x.trackName) === base(s.title))
          .map((x) => ({ x, off: Math.abs((x.trackTimeMillis ?? 0) - s.ms) }))
          .sort((a, b) => a.off - b.off)[0];
        if (!t || t.off > MAX_OFF_MS) return true;
        const live = / - live$/i.test(s.title);
        const title = live ? `${s.title.replace(/ - live$/i, '')} (Live)` : s.title;
        found.set(`${s.album}|${s.title}`, {
          id: slug(title),
          title,
          album: name,
          year: Number((ed.releaseDate ?? '').slice(0, 4)),
          itunesTrackId: t.x.trackId,
          previewUrl: t.x.previewUrl!,
          albumKey: key,
          cover: art,
          trackViewUrl: (t.x.trackViewUrl ?? '').replace(/[?&]uo=\d+/, ''),
          source: 'itunes',
        });
        return false;
      });
    }
    for (const s of missing) problems.push(`song not found: ${s.title} (${name}, ${s.ms} ms) in ${editions.map((e) => e.collectionName).join(' | ')}`);
  }

  const out = seeds.flatMap((s) => found.get(`${s.album}|${s.title}`) ?? []);
  if (new Set(out.map((s) => s.id)).size !== out.length) throw new Error('two songs share an id');
  writeFileSync(join(ROOT, 'src/data/songs.json'), JSON.stringify(out, null, 2) + '\n');
  console.log(`${out.length} of ${seeds.length} songs, ${new Set(out.map((s) => s.albumKey)).size} covers`);
  for (const s of out) console.log(`  ${s.title} · ${s.album} ${s.year}`);
  if (problems.length) {
    console.error('Problems:\n' + problems.map((p) => ` - ${p}`).join('\n'));
    process.exit(1);
  }
}

function rank(a: Item, name: string) {
  let r = 0;
  if (normalize(a.collectionName) !== normalize(name)) r += 2;
  if (a.collectionExplicitness === 'cleaned') r += 5;
  if (/live|instrumental/i.test(a.collectionName) && !/live/i.test(name)) r += 10;
  return r;
}

await main();
