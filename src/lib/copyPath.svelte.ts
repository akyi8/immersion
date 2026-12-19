import { account } from './account.svelte';
import type { MenuEntry } from './contextMenu.svelte';
import { locate, placeOf, type Place } from './where';

/**
 * The note that says what was just copied (Mike, December 19, 2026). It shows for a moment
 * at the foot of the window, and stays readable for as long as the pointer rests on it.
 */
class Copied {
  text = $state('');
  problem = $state(false);
  private timer: ReturnType<typeof setTimeout> | null = null;

  show(text: string, problem = false) {
    this.text = text;
    this.problem = problem;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => (this.text = ''), problem ? 6000 : 2400);
  }

  /** Keeps the note up while the writer reads or selects it. */
  hold() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  release() {
    if (!this.text || this.timer) return;
    this.timer = setTimeout(() => (this.text = ''), 1600);
  }
}

export const copied = new Copied();

async function copy(path: string) {
  try {
    await navigator.clipboard.writeText(path);
    copied.show(path);
  } catch {
    // Where copying is refused, the note shows the path long enough to select it by hand.
    copied.show(path, true);
  }
}

/**
 * Copy path and Copy full path for a row backed by a file or a folder (Mike, December 19,
 * 2026). `at` is the folder object the module reads its files through, or a place on disk;
 * `rel` is the row's path inside it, empty for the folder itself. Rows that are not on disk,
 * as in the browser sample, get nothing, so their menus stay as they were.
 */
export function pathItems(at: object | Place | null | undefined, rel = ''): MenuEntry[] {
  if (!at) return [];
  const place: Place | null = 'abs' in at || 'lib' in at ? (at as Place) : placeOf(at);
  if (!place || ('lib' in place && !account.info?.path)) return [];
  const where = () => locate(place, rel, account.info?.path ?? null);
  return [
    'separator',
    { label: 'Copy path', run: () => void (where() && copy(where()!.repo)) },
    { label: 'Copy full path', run: () => void (where() && copy(where()!.full)) },
  ];
}
