import type { Manuscript } from './index.ts';
import { seriesNames } from './series.ts';

/**
 * What one tab of the Story sidebar lists (Mike, December 22, 2026): the series with what
 * is in them, then the manuscripts in no series, then the notes in no series. A note is
 * never listed right under a series it does not belong to, where its indent would make it
 * look like one of the series' own.
 */
export type Row = { kind: 'series'; name: string; books: Manuscript[] } | { kind: 'piece'; m: Manuscript };
export interface Group {
  label: 'Series' | 'Manuscripts' | 'Notes';
  rows: Row[];
}

const plain = (s: string) => s.replace(/^the\s+/i, '');
const byTitle = (a: Manuscript, b: Manuscript) => plain(a.title).localeCompare(plain(b.title), undefined, { sensitivity: 'base' });

/** The groups that hold anything, each in order of name without a leading "The". */
export function groupsOf(pieces: Manuscript[]): Group[] {
  const inSeries = pieces.filter((m) => m.series);
  const loose = (kind: Manuscript['kind']): Row[] => pieces.filter((m) => !m.series && m.kind === kind).sort(byTitle).map((m) => ({ kind: 'piece', m }));
  const series = seriesNames(inSeries).map((name): Row => ({
    kind: 'series',
    name,
    books: inSeries.filter((m) => m.series!.toLowerCase() === name.toLowerCase()).sort((a, b) => (a.number ?? 1e9) - (b.number ?? 1e9) || a.title.localeCompare(b.title)),
  }));
  const groups: Group[] = [
    { label: 'Series', rows: series },
    { label: 'Manuscripts', rows: loose('folder') },
    { label: 'Notes', rows: loose('file') },
  ];
  return groups.filter((g) => g.rows.length);
}
