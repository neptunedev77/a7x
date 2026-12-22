/** The name a player types (2–16 characters, spaces ok). Shared so the client checks the same rules as the server. */

// A short blocklist, matched as substrings of a letters-only, de-leeted form. Kept deliberately small.
const BLOCK = [
  'nigg', 'faggot', 'fagot', 'retard', 'kike', 'chink', 'tranny', 'whore', 'slut', 'cunt',
  'rapist', 'hitler', 'nazi', 'kkk', 'caralho', 'foda', 'cabrao', 'paneleiro', 'viado', 'buceta',
];
const LEET: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', $: 's' };

function blocked(s: string): boolean {
  const f = s
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[013457@$]/g, (c) => LEET[c] ?? c)
    .replace(/[^a-z]/g, '');
  return BLOCK.some((w) => f.includes(w));
}

export type Checked = { ok: true; value: string } | { ok: false; message: string };

/** Trim, collapse spaces, NFC. */
export const cleanName = (raw: string) => raw.normalize('NFC').replace(/\s+/g, ' ').trim();

export function validateName(raw: string): Checked {
  const name = cleanName(raw);
  const len = [...name].length;
  if (len < 2) return { ok: false, message: 'Your name needs at least 2 characters' };
  if (len > 16) return { ok: false, message: 'Names are at most 16 characters' };
  if (!/^[\p{L}\p{N} ._'-]+$/u.test(name)) return { ok: false, message: 'Use letters, numbers and spaces' };
  if (blocked(name)) return { ok: false, message: 'Please choose another name' };
  return { ok: true, value: name };
}
