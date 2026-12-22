import { freePath } from '../archive.ts';
import type { WorldFs } from '../fs/types.ts';
import { slugify } from '../slug.ts';
import { blankPage, newBook } from './book.ts';
import { placeFolder, type Manuscript } from './index.ts';
import { freeName } from './manage.ts';
import { takeOutOfSeries } from './series.ts';

/**
 * Moving a page in and out of a manuscript (Mike, December 22, 2026): a chapter to a page of
 * its own, a chapter to another manuscript, and a note to a manuscript's last chapter. Only
 * files move. What is written in them, their beats included, is never touched.
 *
 * Each move fills `went` with every file that changed its name and where it is now, as it
 * happens, so whatever has those files open can follow them even when a later step fails.
 */

const EPILOGUE = /^epilogue\b/i;
const parentOf = (path: string) => path.slice(0, path.lastIndexOf('/'));
const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1);
const pad = (n: number) => String(n).padStart(2, '0');
/** A chapter's file name without its number. A name that only starts with one, such as 1984.md, is a name. */
const unnumbered = (name: string) => name.replace(/^\d+[-_ ]+/, '');
/** The name a chapter's file goes by, from its title, or from its old name when the title has no letters to use. */
const stemOf = (title: string, path: string) => slugify(title) || unnumbered(nameOf(path)).replace(/\.md$/i, '') || 'chapter';

/** Whether the app would keep the epilogue at the end of these chapters. */
export function endsInEpilogue(chapters: { title: string }[]): boolean {
  return chapters.length > 0 && EPILOGUE.test(chapters[chapters.length - 1].title);
}

/**
 * Renumbers chapter files in the given order. Each moves to a temporary name first, so no
 * two files ever want the same name at once. Returns the files' names now, in order.
 */
export async function renumberChapters(fs: WorldFs, order: string[], went = new Map<string, string>()): Promise<string[]> {
  const named = order.map((path, i) => ({ path, temp: `${path}.reordering`, target: `${parentOf(path)}/${pad(i + 1)}-${unnumbered(nameOf(path))}` }));
  const moving = named.filter((f) => f.path !== f.target);
  // A name some other file already holds stops the move before anything is touched.
  const leaving = new Set(moving.map((f) => f.path));
  for (const f of moving) {
    if (!leaving.has(f.target) && (await fs.exists(f.target))) throw new Error(`Another file is already named ${nameOf(f.target)}. Nothing was moved.`);
  }
  try {
    for (const f of moving) await fs.move(f.path, f.temp);
    for (const f of moving) {
      await fs.move(f.temp, f.target);
      went.set(f.path, f.target);
    }
  } catch (e) {
    // A move that fails part way must not leave a chapter under its temporary name,
    // where the app would no longer see it. Each one goes to its new name if that is
    // free, and back to its old name otherwise.
    for (const f of moving) {
      try {
        if (!(await fs.exists(f.temp))) continue;
        const free = !(await fs.exists(f.target));
        await fs.move(f.temp, free ? f.target : f.path);
        if (free) went.set(f.path, f.target);
      } catch {
        // Left for the next one. The error below tells the writer.
      }
    }
    throw e;
  }
  return named.map((f) => f.target);
}

/** Closes the gap a chapter left. Chapters that were never numbered keep their names. */
async function closeGap(fs: WorldFs, m: Manuscript, gone: string, went: Map<string, string>) {
  const rest = m.sections.map((s) => s.path).filter((p) => p !== gone);
  if (rest.some((p) => /^\d+[-_ ]/.test(nameOf(p)))) await renumberChapters(fs, rest, went);
}

/** The chapter at `path`, checked before anything moves. */
function chapterOf(m: Manuscript, path: string) {
  const s = m.kind === 'folder' ? m.sections.find((x) => x.path === path) : undefined;
  if (!s) throw new Error('That chapter has changed. Try again in a moment.');
  return s;
}

/** A manuscript whose last chapter leaves stays as its title page, so it always has one. */
async function keepTitlePage(fs: WorldFs, m: Manuscript) {
  if (!m.book && m.sections.length === 1) await fs.writeText(`${m.path}/book.md`, newBook(blankPage(m.title)));
}

/**
 * Moves the file at `path` to the end of a manuscript, in the folder its last chapter is
 * in. An epilogue stays last, as it does when a chapter is added.
 */
async function placeLast(fs: WorldFs, path: string, title: string, to: Manuscript, went: Map<string, string>): Promise<string> {
  const order = to.sections.map((s) => s.path);
  const at = endsInEpilogue(to.sections) ? order.length - 1 : order.length;
  const dir = at > 0 ? parentOf(order[at - 1]) : to.path;
  const first = await freePath((p) => fs.exists(p), `${dir}/${pad(at + 1)}-${stemOf(title, path)}.md`);
  await fs.move(path, first);
  went.set(path, first);
  order.splice(at, 0, first);
  const now = (await renumberChapters(fs, order, went))[at];
  went.delete(first);
  went.set(path, now);
  return now;
}

/**
 * Moves a chapter out of its manuscript to be a page of its own, on the desk, in the drawer,
 * or on the shelf, wherever the manuscript is. Returns the page's path.
 */
export async function moveChapterOut(fs: WorldFs, m: Manuscript, path: string, root: string, went = new Map<string, string>()): Promise<string> {
  const s = chapterOf(m, path);
  const target = `${await freeName(fs, placeFolder(root, m.place), stemOf(s.title, path))}.md`;
  await keepTitlePage(fs, m);
  await fs.move(path, target);
  went.set(path, target);
  await closeGap(fs, m, path, went);
  return target;
}

/** Moves a chapter to the end of another manuscript. Returns its path there. */
export async function moveChapterTo(fs: WorldFs, m: Manuscript, path: string, to: Manuscript, went = new Map<string, string>()): Promise<string> {
  const s = chapterOf(m, path);
  if (to.kind !== 'folder' || to.path === m.path) throw new Error('Choose another manuscript.');
  await keepTitlePage(fs, m);
  const now = await placeLast(fs, path, s.title, to, went);
  await closeGap(fs, m, path, went);
  return now;
}

/**
 * Makes a note the last chapter of a manuscript. A note in a series leaves it, because the
 * manuscript is what belongs to a series from then on. Returns its path there.
 */
export async function moveNoteInto(fs: WorldFs, all: Manuscript[], note: Manuscript, to: Manuscript, went = new Map<string, string>()): Promise<string> {
  if (note.kind !== 'file' || to.kind !== 'folder') throw new Error('Only a note can move into a manuscript.');
  const now = await placeLast(fs, note.path, note.title, to, went);
  await takeOutOfSeries(fs, all, note, now);
  return now;
}
