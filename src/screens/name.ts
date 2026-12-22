/** The name sheet: opens on the first Play, or from "Change" on the home screen. */
import { validateName } from '../../shared/names.ts';
import { player } from '../player.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const sheet = $('auth');
const input = $<HTMLInputElement>('guest-name');
const msg = $('guest-error');
const HINT = 'It goes on your results card.';
let done: (() => void) | null = null;

function hint(text: string, error = false) {
  msg.textContent = text;
  msg.dataset.tone = error ? 'error' : '';
}

/** Asks for a name; `then` runs once a valid one is saved, not if the sheet is dismissed. */
export function askName(then: () => void) {
  done = then;
  input.value = player.name ?? '';
  $('name-go').textContent = player.name ? 'Save' : 'Play';
  hint(HINT);
  sheet.hidden = false;
  input.focus();
}

function close() {
  sheet.hidden = true;
  done = null;
}

$('guest-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const v = validateName(input.value);
  if (!v.ok) {
    hint(v.message, true);
    input.focus();
    return;
  }
  player.name = v.value;
  const then = done;
  input.blur();
  close();
  then?.();
});
input.addEventListener('input', () => hint(HINT));
sheet.addEventListener('click', (e) => {
  if (e.target === sheet) close();
});
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !sheet.hidden) close();
});
