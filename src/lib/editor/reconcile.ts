import { merge3 } from './merge.ts';

/**
 * What an open piece of text does when the same text arrives changed from outside,
 * such as from a Git pull or an assistant working in the same folder. It serves pages
 * that save through their own form, like the RPG module's, where the editor holds one
 * part of a file. `lib/editor/autosave.ts` does the same for a page that is a whole file.
 *
 * `seed` is the text the editor last took from the file. `mine` is what the editor holds
 * now. `theirs` is what the file says now. `sent` holds what this editor has handed over
 * to be saved, so that its own save coming back is not mistaken for someone else's.
 * `seedAt` says how recent the seed is, counted the way `sent` counts.
 */
export interface Reconciled {
  /** The text to put in the editor, or null to leave the editor as it is. */
  show: string | null;
  /** What the editor has now taken from the file. */
  seed: string;
  /** How recent that is, for the next call. */
  seedAt: number;
  /** Both changed the same lines. The writer's text stays, and the next save writes it. */
  clash: boolean;
}

/**
 * Every text an editor handed over to be saved, kept as short fingerprints in the order
 * it handed them over (Mike, December 13, 2026). The module reads the whole game again
 * after each save, and on a page with many texts that read can land seconds later,
 * carrying a save from many keystrokes back. An editor that remembered only its last few
 * texts took that late echo for someone else's change to the same lines and warned the
 * writer about a clash with nothing. A text also comes back as the file keeps it, without
 * the empty lines it ended on, so that form counts as the editor's own too.
 */
export class Handed {
  private at = new Map<number, number>();
  private count = 0;
  private limit: number;

  constructor(limit = 10000) {
    this.limit = limit;
  }

  /** Notes a text this editor handed over to be saved. */
  add(text: string) {
    this.count++;
    for (const form of forms(text)) {
      const key = fingerprint(form);
      this.at.delete(key);
      this.at.set(key, this.count);
    }
    while (this.at.size > this.limit) this.at.delete(this.at.keys().next().value!);
  }

  /** When this text was handed over, counted from 1, or 0 when it never was. */
  when(text: string): number {
    return this.at.get(fingerprint(text)) ?? 0;
  }

  /** How many texts have been handed over so far. */
  get now(): number {
    return this.count;
  }
}

/** A text as typed, and as the file gives it back, which drops the empty lines it starts or ends on. */
function forms(text: string): string[] {
  const filed = text.replace(/^\n+/, '').replace(/\n+$/, '');
  return filed === text ? [text] : [text, filed];
}

/** A 53-bit fingerprint of a text (cyrb53), so a long session keeps numbers and not copies. */
function fingerprint(text: string): number {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

export function reconcile(seed: string, mine: string, theirs: string, sent: Handed = new Handed(), seedAt = 0): Reconciled {
  if (theirs === seed) return { show: null, seed, seedAt, clash: false };
  const own = sent.when(theirs);
  if (theirs === mine) return { show: null, seed: theirs, seedAt: Math.max(seedAt, own), clash: false };
  // The editor's own save. One that comes back later than a newer one is old news, and
  // the editor keeps the newer seed, so the next real change is measured from it.
  if (own) return own >= seedAt ? { show: null, seed: theirs, seedAt: own, clash: false } : { show: null, seed, seedAt, clash: false };
  // A change from outside. Everything this editor handed over before it is older.
  const at = sent.now;
  if (mine === seed) return { show: theirs, seed: theirs, seedAt: at, clash: false };
  const merged = merge3(seed, mine, theirs);
  if (merged === null) return { show: null, seed: theirs, seedAt: at, clash: true };
  return { show: merged === mine ? null : merged, seed: theirs, seedAt: at, clash: false };
}
