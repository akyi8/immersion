import type { WorldFs } from '../fs/types.ts';
import { splitHeader, withHeader } from '../world.ts';
import { blankPage, newBook } from './book.ts';
import { pageOf, type Manuscript } from './index.ts';

/**
 * Putting pieces into a series and taking them out (Mike, December 22, 2026). A series has
 * no file of its own: a manuscript belongs to one through its `book.md`, and a note through
 * its own header, with the same `series:`, `number:`, and `series_word:` fields. The files
 * stay where they are, and nothing in their text changes.
 */

export interface SeriesPlace {
  series: string;
  number: number | null;
  /** What one installment is called, such as Story or Episode. */
  seriesWord: string;
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The pieces of one series, in every place, in the order they are numbered. */
export function seriesMembers(all: Manuscript[], name: string): Manuscript[] {
  return all.filter((m) => m.series && sameName(m.series, name)).sort((a, b) => (a.number ?? 1e9) - (b.number ?? 1e9) || a.title.localeCompare(b.title));
}

/** Every series the pieces name, each once, by name without a leading "The". */
export function seriesNames(all: Manuscript[]): string[] {
  const names = new Map<string, string>();
  for (const m of all) if (m.series && !names.has(m.series.toLowerCase())) names.set(m.series.toLowerCase(), m.series);
  const plain = (s: string) => s.replace(/^the\s+/i, '');
  return [...names.values()].sort((a, b) => plain(a).localeCompare(plain(b), undefined, { sensitivity: 'base' }));
}

/** The number a piece takes when it joins at the end. */
export function nextNumber(members: { number: number | null }[]): number {
  return Math.max(members.length, ...members.map((m) => m.number ?? 0)) + 1;
}

/** Where a piece lands if it joins `name` now: after the last one, under the series' own spelling and word. */
export function nextPlace(all: Manuscript[], name: string): SeriesPlace {
  const members = seriesMembers(all, name);
  return { series: members[0]?.series ?? name.replace(/\s+/g, ' ').trim(), number: nextNumber(members), seriesWord: members.at(-1)?.seriesWord ?? 'Story' };
}

/** Writes a piece's place in a series into its header, or clears it with null. Its text is left as it is. */
export function withSeries(text: string, place: SeriesPlace | null): string {
  const { header } = splitHeader(text);
  // Clearing what is not there would only tidy the file, and the file is the writer's.
  if (!place && !['series', 'number', 'series_word'].some((k) => k in header)) return text;
  const word = place?.seriesWord.trim();
  try {
    return withHeader(text, {
      series: place?.series.trim() || undefined,
      number: place?.number ?? undefined,
      series_word: word && word !== 'Story' ? word : undefined,
    });
  } catch {
    throw new Error('The settings at the top of this file cannot be read, so nothing was changed.');
  }
}

/** Adds a piece at the end of a series, or starts the series with it. */
export async function addToSeries(fs: WorldFs, all: Manuscript[], m: Manuscript, name: string): Promise<void> {
  const place = nextPlace(all, name);
  if (!place.series) throw new Error('A series needs a name.');
  const page = pageOf(m);
  // A folder with no title page gains one, because that is where its series is kept.
  if (page) await fs.writeText(page, withSeries(await fs.readText(page), place));
  else await fs.writeText(`${m.path}/book.md`, newBook({ ...blankPage(m.title), series: place.series, number: place.number, seriesWord: place.seriesWord }));
}

/**
 * Takes a piece out of its series. The ones after it move up one, so no number is left
 * empty. Numbers the writer left out on purpose stay left out. `at` is the piece's file
 * when it has moved since `all` was read.
 */
export async function takeOutOfSeries(fs: WorldFs, all: Manuscript[], m: Manuscript, at = pageOf(m)): Promise<void> {
  if (!m.series || !at) return;
  const others = seriesMembers(all, m.series).filter((x) => x.path !== m.path);
  await fs.writeText(at, withSeries(await fs.readText(at), null));
  if (m.number === null || others.some((x) => x.number === m.number)) return;
  for (const x of others) {
    const page = pageOf(x);
    if (!page || x.number === null || x.number < m.number) continue;
    await fs.writeText(page, withHeader(await fs.readText(page), { number: x.number - 1 }));
  }
}
