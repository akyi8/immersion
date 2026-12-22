import { slugify } from '../slug.ts';
import { splitHeader, withHeader } from '../world.ts';
import { headingsOf, titleFromName } from './index.ts';
import { fileTitle, leadingBeats, setBeat } from './outline.ts';

/**
 * A manuscript's title page (Cerys, October 25). It is kept as fields in the header of
 * the manuscript's `book.md`, and the app draws the page from them, so the series line
 * and the copyright line are never typed by hand.
 */
export interface TitlePage {
  title: string;
  subtitle: string;
  /** The series' name, such as "Wayfarer Chronicles". */
  series: string;
  /** Its place in the series, from 1. */
  number: number | null;
  /** What one installment of the series is called: Story, Book, Novel, or Tale. */
  seriesWord: string;
  /**
   * What the book's parts are called, such as Chapter, Part, or Episode (Cerys, October
   * 31). A series board sets it for every book in the series at once.
   */
  partWord: string;
  /**
   * The author profile the book is linked to (Cerys, October 26), by its id in the
   * library's `immersion.md`. While it is set, the profile's names are the book's, and
   * `author` and `copyright` are not kept in the book.
   */
  profile: string;
  /** The author written out by hand, for a book with no profile. */
  author: string;
  /** Who holds the copyright, written out by hand. */
  copyright: string;
  year: number | null;
}

/** A word's plural, enough for the names of parts and books: Story, Stories; Episode, Episodes. */
export function plural(word: string): string {
  if (/[^aeiou]y$/i.test(word)) return `${word.slice(0, -1)}${word.endsWith('Y') ? 'IES' : 'ies'}`;
  if (/(s|x|z|ch|sh)$/i.test(word)) return `${word}es`;
  return `${word}s`;
}

/** "1 part" or "4 parts", in lowercase. */
export function counted(n: number, word: string): string {
  return `${n} ${(n === 1 ? word : plural(word)).toLowerCase()}`;
}

const ORDINALS = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth', 'Eleventh', 'Twelfth', 'Thirteenth', 'Fourteenth', 'Fifteenth', 'Sixteenth', 'Seventeenth', 'Eighteenth', 'Nineteenth', 'Twentieth'];

export function ordinal(n: number): string {
  if (ORDINALS[n - 1]) return ORDINALS[n - 1];
  const tens = n % 100;
  const suffix = tens >= 11 && tens <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th';
  return `${n}${suffix}`;
}

function ordinalNumber(word: string): number | null {
  const i = ORDINALS.findIndex((o) => o.toLowerCase() === word.toLowerCase());
  if (i >= 0) return i + 1;
  const m = /^(\d+)(st|nd|rd|th)$/i.exec(word);
  return m ? Number(m[1]) : null;
}

/** "The Second Story in the Wayfarer Chronicles", or '' without a series. */
export function seriesLine(page: Pick<TitlePage, 'series' | 'number' | 'seriesWord'>): string {
  const series = page.series.trim();
  if (!series) return '';
  const name = /^the\s/i.test(series) ? series : `the ${series}`;
  const word = page.seriesWord.trim() || 'Story';
  return page.number ? `The ${ordinal(page.number)} ${word} in ${name}` : `A ${word} in ${name}`;
}

const text = (v: unknown) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');
const whole = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) ? v : typeof v === 'string' && /^\d+$/.test(v.trim()) ? Number(v) : null);

export function readTitlePage(bookText: string, fallbackTitle: string): TitlePage {
  const { header, body } = splitHeader(bookText);
  const h1 = headingsOf(body).find((h) => h.level === 1);
  return {
    title: h1?.title ?? (text(header.title) || fallbackTitle),
    subtitle: text(header.subtitle),
    series: text(header.series),
    number: whole(header.number),
    seriesWord: text(header.series_word) || 'Story',
    partWord: text(header.part_word).trim() || 'Chapter',
    profile: text(header.profile),
    author: text(header.author),
    copyright: text(header.copyright),
    year: whole(header.year),
  };
}

/** Writes a title page into a `book.md`, keeping everything else in it. */
export function withTitlePage(bookText: string, page: TitlePage): string {
  const blank = (s: string) => s.trim() || undefined;
  let out = withHeader(bookText, {
    subtitle: blank(page.subtitle),
    series: blank(page.series),
    number: page.series.trim() && page.number ? page.number : undefined,
    series_word: page.series.trim() && page.seriesWord.trim() && page.seriesWord !== 'Story' ? page.seriesWord.trim() : undefined,
    part_word: page.partWord.trim() && page.partWord.trim() !== 'Chapter' ? page.partWord.trim() : undefined,
    profile: blank(page.profile),
    author: page.profile.trim() ? undefined : blank(page.author),
    copyright: page.profile.trim() ? undefined : blank(page.copyright),
    year: page.year ?? undefined,
  });
  const { body } = splitHeader(out);
  const offset = out.length - body.length;
  const h1 = /^#\s+.*$/m.exec(body);
  out = h1 ? out.slice(0, offset) + body.replace(h1[0], () => `# ${page.title.trim()}`) : `${out.replace(/\s*$/, '')}${out.trim() ? '\n\n' : ''}# ${page.title.trim()}\n`;
  return out;
}

/** Sets a beat under a book's or a note's title heading, keeping its header. One with no heading gains it. */
export function setBeatUnderTitle(text: string, title: string, thread: string, beat: string): string {
  const split = splitHeader(text);
  const head = text.slice(0, text.length - split.body.length);
  const body = fileTitle(split.body) ? split.body : `# ${title}\n\n${split.body.replace(/^\n+/, '')}`;
  return head + setBeat(body, fileTitle(body)!.offset, thread, beat);
}

/** A new `book.md` with nothing but its title page. */
export function newBook(page: TitlePage): string {
  return withTitlePage(`# ${page.title.trim()}\n`, page);
}

/** What a new book's title page starts with: a profile to link to, or names written out. */
export interface PageDefaults {
  profile?: string;
  author?: string;
  copyright?: string;
}

export function blankPage(title: string, defaults: PageDefaults = {}): TitlePage {
  const named = !!(defaults.profile || defaults.copyright);
  return { title, subtitle: '', series: '', number: null, seriesWord: 'Story', partWord: 'Chapter', profile: defaults.profile ?? '', author: defaults.author ?? '', copyright: defaults.copyright ?? '', year: named ? new Date().getFullYear() : null };
}

const FRONT = /^(dedication|epigraph|foreword|preface|contents|table of contents|copyright)$/i;
const BACK = /^(acknowledge?ments?|about the author|afterword|author'?s note|a note from the author|glossary|appendix\b.*|also by\b.*)$/i;
const MACHINE = ['manuscript', 'shelved'];
/** The longest italic line under a title that is still read as its subtitle. */
const SUBTITLE_WORDS = 15;

/**
 * Turns a manuscript kept as one file into the files of a manuscript folder (Cerys,
 * October 25): `book.md` with the title page, a file for each chapter, and pages such as
 * a dedication in `front/` and `back/`. A title page typed out as text under the title
 * becomes the title page's fields, and fields already in the header, such as its series and
 * number, are kept. Paths are relative to the new folder.
 */
export function fileToFolder(source: string, fileName: string): { title: string; files: Record<string, string> } {
  const { header, body } = splitHeader(source);
  const headings = headingsOf(body);
  const tops = headings.filter((h) => h.level === 1);
  const level = tops.length > 1 ? 1 : 2;
  const titleHeading = tops.length === 1 ? tops[0] : null;
  const title = titleHeading?.title ?? (text(header.title) || titleFromName(fileName));
  const chapters = headings.filter((h) => h.level === level);

  const startOfPreamble = titleHeading ? body.indexOf('\n', titleHeading.offset) + 1 || body.length : 0;
  let preamble = body.slice(startOfPreamble, chapters[0]?.offset ?? body.length);

  // The title page, from the header, and from what was typed out under the title.
  const page: TitlePage = { ...readTitlePage(source, title), title };
  // In a note that is part of a series, the beats under its title are its place on the
  // series board, so they go with the title page and not with the first chapter.
  const ofSeries = page.series ? leadingBeats(preamble) : { beats: [], rest: preamble };
  preamble = ofSeries.rest;
  const kept: string[] = [];
  for (const line of preamble.split('\n')) {
    const t = line.trim();
    let m: RegExpExecArray | null;
    if ((m = /^\*(?:The\s+)?(\w+)\s+(Story|Book|Novel|Tale)\s+in\s+(?:the\s+)?(.+?)\*$/i.exec(t)) && ordinalNumber(m[1])) {
      page.number = ordinalNumber(m[1]);
      page.seriesWord = m[2][0].toUpperCase() + m[2].slice(1).toLowerCase();
      page.series = m[3].trim();
    } else if ((m = /^\*\*by\s+(.+?)\*\*$/i.exec(t))) page.author = m[1].trim();
    else if ((m = /^copyright\s*(?:©|\(c\))?\s*(\d{4})?\s*(.*)$/i.exec(t))) {
      page.year = m[1] ? Number(m[1]) : null;
      page.copyright = m[2].trim();
    } else if (/^all rights reserved\.?$/i.test(t)) continue;
    // Only a short italic line is a subtitle. A longer one is a note, and stays with the text.
    else if ((m = /^\*([^*].*?)\*$/.exec(t)) && !page.subtitle && !kept.some((k) => k.trim()) && m[1].trim().split(/\s+/).length <= SUBTITLE_WORDS) page.subtitle = m[1].trim();
    else kept.push(line);
  }

  const keptHeader: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(header)) if (!MACHINE.includes(key) && key !== 'title') keptHeader[key] = value;
  let book = withTitlePage(withHeader(`# ${title}\n`, keptHeader), page);
  const notes = kept.join('\n').trim();
  if (notes) book = `${book.replace(/\s*$/, '')}\n\n${notes}\n`;

  // A chapter's own headings move up one level, because its title becomes the file's top heading.
  const promote = (s: string) => (level === 2 ? s.replace(/^#(#{2,6}\s)/gm, '$1') : s);
  const blocks = chapters.map((h, i) => {
    const end = chapters[i + 1]?.offset ?? body.length;
    const rest = body.slice(body.indexOf('\n', h.offset) + 1 || end, end).trim();
    return { title: h.title, content: `# ${h.title}\n\n${rest ? promote(rest) + '\n' : ''}` };
  });
  if (!blocks.length) {
    const rest = kept.join('\n').trim();
    blocks.push({ title: 'Chapter 1', content: `# Chapter 1\n\n${rest ? rest + '\n' : ''}` });
    book = withTitlePage(withHeader(`# ${title}\n`, keptHeader), page);
  }

  // Pages like a dedication before the first chapter of the story, and acknowledgements after the last.
  let first = blocks.findIndex((b) => !FRONT.test(b.title));
  if (first < 0) first = blocks.length;
  let last = blocks.length - 1;
  while (last >= first && BACK.test(blocks[last].title)) last--;

  for (const b of ofSeries.beats) book = setBeatUnderTitle(book, title, b.thread, b.text);
  const files: Record<string, string> = { 'book.md': book };
  const n = (i: number) => String(i + 1).padStart(2, '0');
  const name = (b: { title: string }, i: number) => `${n(i)}-${slugify(b.title) || 'chapter'}.md`;
  blocks.slice(0, first).forEach((b, i) => (files[`front/${name(b, i)}`] = b.content));
  blocks.slice(first, last + 1).forEach((b, i) => (files[name(b, i)] = b.content));
  blocks.slice(last + 1).forEach((b, i) => (files[`back/${name(b, i)}`] = b.content));
  return { title, files };
}

/** When something was last changed, the way a person would say it: today, 3 days ago, 2 weeks ago. */
export function whenEdited(ms: number | null, now = Date.now()): string {
  if (!ms) return '';
  const days = Math.floor((new Date(now).setHours(0, 0, 0, 0) - new Date(ms).setHours(0, 0, 0, 0)) / 86400000);
  if (days <= 0) return 'edited today';
  if (days === 1) return 'edited yesterday';
  if (days < 14) return `edited ${days} days ago`;
  if (days < 60) return `edited ${Math.round(days / 7)} weeks ago`;
  return `edited ${new Date(ms).toLocaleDateString([], { month: 'short', year: 'numeric' })}`;
}
