/** Who's playing: just a name, remembered on this device. */
const KEY = 'a7x.name';

export const player = {
  get name(): string | null {
    try {
      return localStorage.getItem(KEY);
    } catch {
      return memory;
    }
  },
  set name(v: string | null) {
    memory = v;
    try {
      if (v) localStorage.setItem(KEY, v);
      else localStorage.removeItem(KEY);
    } catch {
      /* private mode: kept until the tab closes */
    }
  },
};
let memory: string | null = null;
