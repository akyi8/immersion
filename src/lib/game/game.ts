import { stringify } from 'yaml';
import { newElement, readElement, readGameFile, readKind, writeElement, type Element, type Kind } from './elements.ts';
import { splitHeader, withHeader } from '../world.ts';
import { hasLabel, readLabels, type Labels } from './labels.ts';
import { IMAGE_EXTENSIONS, type DirEntry, type ImageSource } from '../fs/types.ts';

/** The file in a world's game folder that records its choices about the core, such as what it sets aside. */
export const CHOICES = 'choices.md';

/**
 * A game as the RPG module shows it (Cerys, November 7): the engine's elements and the
 * world's own, put together. Core elements appear in every game, except the ones a world
 * sets aside or reskins. A world records those choices in its own folder, never on the
 * core element, so the engine stays the same for every game built on it.
 */

/** The few file operations a game needs, which a world's files and an engine's both offer. */
export interface GameFs {
  readText(path: string): Promise<string>;
  readDir(path: string): Promise<DirEntry[]>;
  exists(path: string): Promise<boolean>;
  writeText(path: string, content: string): Promise<void>;
  /** A URL the webview can show a picture from. */
  imageUrl(path: string): string;
  /** Copies a picture in as the image for `stem`, a file's path without its extension. */
  setImage(stem: string, image: ImageSource): Promise<string>;
  /** Moves a file, such as a picture taken away into the archive. */
  move(from: string, to: string): Promise<void>;
}

/**
 * Where an element comes from: `engine`, `world`, or an expansion's id, such as
 * `fogbound` (Cerys, November 9). An expansion adds to its world and changes nothing
 * in it, so any mix of expansions makes a sound game.
 */
export type Origin = string;

/** Whose book it is: the engine's base game or the world's. Expansions have no book yet. */
export type BookOrigin = 'engine' | 'world';

export interface Source {
  origin: Origin;
  name: string;
  fs: GameFs;
  /** The folder inside `fs` that holds `kinds/` and `elements/`: '' for an engine, `game` for a world. */
  dir: string;
}

export interface Placed {
  /** Unique across the game: origin, kind, and file id, such as `engine:gear/rope`. */
  key: string;
  origin: Origin;
  element: Element;
  /** A core element this world sets aside, which stays visible but leaves the game. */
  setAside: boolean;
  /** For a core element: the world's reskin that takes its place. */
  reskinnedBy: Placed | null;
  /** For a reskin: the core element whose mechanics it uses. */
  base: Placed | null;
  /** The element's picture, a file beside it with the same name, as a path inside its folder. */
  image: string | null;
  /**
   * Set on a core rule or section that a world's book shows under the world's own title
   * (Cerys, November 29): the base game's name for it. The element's name is then the world's.
   */
  baseName?: string;
}

/**
 * A book: its title page, its front matter, its divisions with the rule sections in each,
 * and its back matter. Sections are named by reference, such as
 * `engine:chapter/taking-risks`.
 */
export interface Book {
  name: string;
  /** The book's divisions in order, by reference, such as `world:division/the-protagonist` (Cerys, November 9). */
  divisions: string[];
  /** Sections listed outside any division, from before books had divisions. */
  chapters: string[];
  /** The front matter and back matter (Cerys, November 9): sections before and after the divisions, such as the license and the safety page. */
  frontMatter: string[];
  backMatter: string[];
  /**
   * Text in the body of `book.md`. Before the title page (Cerys, November 10) this was the
   * book's front page. It printed ahead of the front matter, so an introduction belongs
   * in the front matter instead, and the app offers to move what is here.
   */
  body: string;
  /**
   * The title page (Cerys, November 10), in the same fields as a manuscript's: the line
   * under the title, the author profile the book is linked to, or an author and a
   * copyright holder written out by hand, and the copyright year.
   */
  subtitle: string;
  profile: string;
  author: string;
  copyright: string;
  year: number | null;
  /** The front page's picture, `book.jpg` or the like beside `book.md`. */
  image: string | null;
  /** How the front page's picture is framed, as `banner_frame:` in `book.md` writes it. */
  frame: string;
  /**
   * A CRPG's appendices (Mike, December 13, 2026): divisions of the RPG it plays by, such
   * as `division/the-protagonist`, shown after its layers and written in the RPG alone.
   */
  appendices: string[];
}

export interface Game {
  engine: Source | null;
  world: Source;
  kinds: Map<string, Kind & { origin: Origin }>;
  elements: Placed[];
  setAside: Set<string>;
  /** The engine's book, which is the base game, and the world's own book (Cerys, November 8). */
  books: { engine: Book | null; world: Book | null };
  /** What the world adds after each core rule, its add-on, by the rule it extends, such as `module/the-edge`. */
  addOns: Map<string, Placed>;
  /** The world's expansions, each a folder in the game folder's `expansions/`, in name order. */
  expansions: Expansion[];
  /** What each label means, from the engine's `labels.md` and then the world's. */
  labels: Labels;
  /** Entries in a labels file that could not be read, each with its reason. */
  labelProblems: string[];
}

/** An expansion: its own folder of elements inside the world's game folder. */
export interface Expansion extends Source {
  /** What the expansion is: the body of its `expansion.md`. */
  about: string;
}

/** Origins an expansion's folder name cannot take. */
const TAKEN_ORIGINS = new Set(['engine', 'world', 'heading']);

/** One item of a chapter, as the book view shows it. */
export type BookItem =
  | { type: 'heading'; text: string }
  | { type: 'module'; placed: Placed; hasWorldPiece: boolean }
  | { type: 'element'; placed: Placed; kindName: string }
  | { type: 'missing'; ref: string };

/** A chapter's items, resolved: modules, catalog elements, and `heading:` lines. */
export function chapterItems(game: Game, chapter: Placed, byKey: Map<string, Placed>): BookItem[] {
  const list = chapter.element.fields.items;
  return (Array.isArray(list) ? list : []).map((ref): BookItem => {
    if (ref.startsWith('heading:')) return { type: 'heading', text: ref.slice(8).trim() };
    // A reference without engine: or world: points into the chapter's own folder.
    const key = /^(engine|world):/.test(ref) ? ref : `${chapter.origin}:${ref}`;
    const p = byKey.get(key);
    if (!p) return { type: 'missing', ref };
    if (p.element.kind === 'module') return { type: 'module', placed: p, hasWorldPiece: game.addOns.has(refOf(p.element)) };
    return { type: 'element', placed: p, kindName: game.kinds.get(p.element.kind)?.name ?? p.element.kind };
  });
}

/** Reads a `book.md`: its name and its chapters in order. */
export function readBook(source: string | null): Book | null {
  if (!source) return null;
  const { header, body } = splitHeader(source);
  const list = (v: unknown) => (Array.isArray(v) ? v.map((c) => String(c).trim()).filter(Boolean) : []);
  const text = (v: unknown) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '');
  return {
    name: typeof header.name === 'string' ? header.name : 'Book',
    divisions: list(header.divisions),
    chapters: list(header.chapters),
    frontMatter: list(header.front_matter),
    backMatter: list(header.back_matter),
    body: body.replace(/^\n+/, '').replace(/\n+$/, ''),
    subtitle: text(header.subtitle),
    profile: text(header.profile),
    author: text(header.author),
    copyright: text(header.copyright),
    year: Number.isFinite(Number(header.year)) && header.year !== null && header.year !== '' && header.year !== undefined ? Number(header.year) : null,
    image: null,
    frame: typeof header.banner_frame === 'string' || typeof header.banner_frame === 'number' ? String(header.banner_frame) : '',
    appendices: list(header.appendices),
  };
}

/** A file's new text with this body, keeping its header exactly as it was. */
export function withBody(source: string, body: string): string {
  const head = /^---\r?\n[\s\S]*?\r?\n---\r?\n?/.exec(source)?.[0] ?? '';
  if (!head) return body.trim() ? `${body.replace(/\n+$/, '')}\n` : '';
  return `${head.replace(/\n?$/, '\n')}${body.trim() ? `\n${body.replace(/\n+$/, '')}\n` : ''}`;
}

/** An element's reference within its folder, as `choices.md` and `reskins:` write it: `kind/id`. */
export const refOf = (e: Element) => `${e.kind}/${e.id}`;

const join = (dir: string, path: string) => (dir ? `${dir}/${path}` : path);

async function listMd(fs: GameFs, dir: string): Promise<string[]> {
  if (!(await fs.exists(dir))) return [];
  return (await fs.readDir(dir)).filter((d) => !d.isDir && /\.md$/i.test(d.name) && !d.name.startsWith('.')).map((d) => d.name);
}

/** The picture beside a file, by the file's path without `.md`, among a folder's entries. */
function imageBeside(entries: DirEntry[], stem: string): string | null {
  for (const ext of IMAGE_EXTENSIONS) {
    const hit = entries.find((d) => !d.isDir && d.name.toLowerCase() === `${stem.toLowerCase()}.${ext}`);
    if (hit) return hit.name;
  }
  return null;
}

async function readSource(src: Source): Promise<{ kinds: Kind[]; elements: Element[]; images: Map<string, string> }> {
  const kinds: Kind[] = [];
  for (const name of await listMd(src.fs, join(src.dir, 'kinds'))) {
    kinds.push(readKind(name.replace(/\.md$/i, ''), await src.fs.readText(join(src.dir, `kinds/${name}`))));
  }
  const elements: Element[] = [];
  // Each element's picture, by the element's path: a file beside it with the same name.
  const images = new Map<string, string>();
  const root = join(src.dir, 'elements');
  if (await src.fs.exists(root)) {
    for (const folder of (await src.fs.readDir(root)).filter((d) => d.isDir && !d.name.startsWith('.'))) {
      const entries = await src.fs.readDir(`${root}/${folder.name}`);
      for (const d of entries) {
        if (d.isDir || !/\.md$/i.test(d.name) || d.name.startsWith('.')) continue;
        const rel = `elements/${folder.name}/${d.name}`;
        elements.push(readElement(rel, await src.fs.readText(join(src.dir, rel))));
        const image = imageBeside(entries, d.name.replace(/\.md$/i, ''));
        if (image) images.set(rel, `elements/${folder.name}/${image}`);
      }
    }
  }
  return { kinds, elements, images };
}

export async function loadGame(engine: Source | null, world: Source): Promise<Game> {
  const e = engine ? await readSource(engine) : { kinds: [], elements: [], images: new Map<string, string>() };
  const w = await readSource(world);
  const expansions: Expansion[] = [];
  const shelf = join(world.dir, 'expansions');
  if (await world.fs.exists(shelf)) {
    for (const d of (await world.fs.readDir(shelf)).filter((d) => d.isDir && !d.name.startsWith('.'))) {
      const id = d.name.toLowerCase();
      if (TAKEN_ORIGINS.has(id) || !(await world.fs.exists(`${shelf}/${d.name}/expansion.md`))) continue;
      const { header, body } = splitHeader(await world.fs.readText(`${shelf}/${d.name}/expansion.md`));
      const name = (typeof header.name === 'string' && header.name.trim()) || d.name;
      expansions.push({ origin: id, name, fs: world.fs, dir: `${shelf}/${d.name}`, about: body.replace(/^\n+/, '').replace(/\n+$/, '') });
    }
  }
  expansions.sort((a, b) => a.name.localeCompare(b.name));
  const x = await Promise.all(expansions.map((src) => readSource(src)));
  // A world's choices about the core are in `choices.md`, which was `game.md` before December 13, 2026.
  const choicesAt = (await world.fs.exists(join(world.dir, CHOICES))) ? join(world.dir, CHOICES) : (await world.fs.exists(join(world.dir, 'game.md'))) ? join(world.dir, 'game.md') : null;
  const gameFile = choicesAt ? await world.fs.readText(choicesAt) : null;
  const setAside = new Set(readGameFile(gameFile).setAside);

  // The engine's kinds come first. A world adds kinds of its own but never redefines one.
  const kinds = new Map<string, Kind & { origin: Origin }>();
  for (const k of e.kinds) kinds.set(k.id, { ...k, origin: 'engine' });
  for (const k of w.kinds) if (!kinds.has(k.id)) kinds.set(k.id, { ...k, origin: 'world' });
  x.forEach((src, i) => src.kinds.forEach((k) => kinds.has(k.id) || kinds.set(k.id, { ...k, origin: expansions[i].origin })));

  const placed: Placed[] = [
    ...e.elements.map((el): Placed => ({ key: `engine:${refOf(el)}`, origin: 'engine', element: el, setAside: setAside.has(refOf(el)), reskinnedBy: null, base: null, image: e.images.get(el.path) ?? null })),
    ...w.elements.map((el): Placed => ({ key: `world:${refOf(el)}`, origin: 'world', element: el, setAside: false, reskinnedBy: null, base: null, image: w.images.get(el.path) ?? null })),
    ...x.flatMap((src, i) =>
      src.elements.map((el): Placed => {
        const origin = expansions[i].origin;
        return { key: `${origin}:${refOf(el)}`, origin, element: el, setAside: false, reskinnedBy: null, base: null, image: src.images.get(el.path) ?? null };
      }),
    ),
  ];
  const core = new Map(placed.filter((p) => p.origin === 'engine').map((p) => [refOf(p.element), p]));
  for (const p of placed) {
    if (p.origin !== 'world' || !p.element.reskins) continue;
    const base = core.get(p.element.reskins);
    if (base) {
      p.base = base;
      base.reskinnedBy = p;
    }
  }
  placed.sort((a, b) => a.element.name.localeCompare(b.element.name));
  const addOns = new Map<string, Placed>();
  for (const p of placed) {
    const extendsRef = p.origin === 'world' && p.element.kind === 'add-on' ? p.element.fields.extends : undefined;
    if (typeof extendsRef === 'string' && extendsRef) addOns.set(extendsRef, p);
  }
  const bookOf = async (src: Source | null): Promise<Book | null> => {
    if (!src || !(await src.fs.exists(join(src.dir, 'book.md')))) return null;
    const book = readBook(await src.fs.readText(join(src.dir, 'book.md')));
    if (book) book.image = imageBeside(await src.fs.readDir(src.dir), 'book');
    return book;
  };
  // The labels file is read once here, with the rest of the game, so nothing asks the
  // disk about a label while the writer types.
  const labelsFile = async (src: Source | null) => (src && (await src.fs.exists(join(src.dir, 'labels.md'))) ? await src.fs.readText(join(src.dir, 'labels.md')) : null);
  const fromEngine = readLabels(await labelsFile(engine).catch(() => null));
  const fromWorld = readLabels(await labelsFile(world).catch(() => null), fromEngine.labels);
  return {
    engine,
    world,
    kinds,
    elements: placed,
    setAside,
    books: { engine: await bookOf(engine), world: await bookOf(world) },
    addOns,
    expansions,
    labels: fromWorld.labels,
    labelProblems: [...fromEngine.skipped, ...fromWorld.skipped],
  };
}

/**
 * What an element says in this game. A reskin takes its name and flavor from the world
 * and every mechanic from the core element, so a fix to the core reaches every reskin.
 */
export function effective(p: Placed): Element {
  if (!p.base) return p.element;
  const core = p.base.element;
  // Where flavor is a line on the card, the reskin's own line is the one shown.
  const fields = p.element.fields.flavor !== undefined ? { ...core.fields, flavor: p.element.fields.flavor } : core.fields;
  return { ...core, fields, path: p.element.path, id: p.element.id, name: p.element.name, flavor: p.element.flavor, reskins: p.element.reskins };
}

/** Whether an element is part of the game being played, rather than set aside or replaced. */
export const inPlay = (p: Placed) => !p.setAside && !p.reskinnedBy;

/** The source an element is written to. */
export const sourceOf = (game: Game, p: Placed): Source =>
  p.origin === 'engine' && game.engine ? game.engine : (game.expansions.find((x) => x.origin === p.origin) ?? game.world);

/** Whether an origin is one of the world's expansions. */
export const isExpansion = (origin: Origin) => origin !== 'engine' && origin !== 'world';

export function pathIn(src: Source, path: string): string {
  return join(src.dir, path);
}

/** The new text of `choices.md` with this set-aside list, keeping anything else in it. */
export function gameFileWith(source: string | null, setAside: string[]): string {
  const base = source ?? "# Game\n\nThis world's choices about its engine's core elements. Immersion keeps this file.\n";
  return withHeader(base, { set_aside: setAside.length ? setAside : undefined });
}

/**
 * The book as a tree (Cerys, November 9): divisions, each with a front page, hold rule
 * sections, and each section holds its rules. A core rule carries what the world adds
 * after it when the book is a world's. A division with a `catalog` lists every element
 * of those kinds instead of sections, so the aspects print as lists.
 */
export interface RuleNode {
  type: 'rule';
  placed: Placed;
  /** What this world adds after a core rule, in a world's book: its examples and clarifications. */
  worldPiece: Placed | null;
}
export interface HeadingNode {
  type: 'heading';
  text: string;
}
export interface SectionNode {
  placed: Placed;
  items: (RuleNode | HeadingNode)[];
  /** Elements the section lists among its rules, from before the aspects had a division. */
  elements: Placed[];
}
export interface CatalogNode {
  kind: Kind;
  elements: Placed[];
  /**
   * True when the list gathers by a label that has no kind file of its own, such as a
   * tag. Its elements are of several kinds, so the list shows them and adds none.
   */
  byLabel: boolean;
}
export interface DivisionNode {
  placed: Placed;
  sections: SectionNode[];
  catalog: CatalogNode[];
}
export interface BookTree {
  /** Whose book it is: the engine's base game or the world's. */
  origin: BookOrigin;
  book: Book;
  divisions: DivisionNode[];
  /** Sections the book lists outside any division. */
  loose: SectionNode[];
  /** The front matter's sections, before the divisions, and the back matter's, after them. */
  front: SectionNode[];
  back: SectionNode[];
}

/** The parts of a book, which a list by label never gathers. */
const STRUCTURAL = new Set(['division', 'chapter', 'module', 'add-on']);

/** A stand-in kind for a list that gathers by a label with no kind file: a name and no fields. */
function labelKind(label: string, plural?: string): Kind {
  const name = label.replace(/(^|[\s-])\p{L}/gu, (c) => c.toUpperCase());
  return { id: label, name, plural: plural ?? `${name}s`, fields: [], layout: [], about: '' };
}

/** A reference's key in the game: one without `engine:` or `world:` points into `origin`. */
export const keyOf = (ref: string, origin: Origin) => (/^[a-z0-9_-]+:/i.test(ref) ? ref : `${origin}:${ref}`);

const listField = (p: Placed, key: string): string[] => {
  const v = p.element.fields[key];
  return Array.isArray(v) ? v : typeof v === 'string' && v.trim() ? [v.trim()] : [];
};

/**
 * A world's list laid over the base game's (Cerys, November 23). The base game's entries
 * come first, in the base game's order. Each entry of the world's own then goes in at the
 * place it holds in the world's list, counted from the top, so a world's section keeps its
 * number when the base game changes around it. An entry the world lists from the base
 * game is ignored here, because the base game decides whether and where it stands.
 */
export function overBase(base: string[], world: string[], own: (key: string) => boolean): string[] {
  const out = [...base];
  world.forEach((key, at) => {
    if (own(key) && !out.includes(key)) out.splice(Math.min(at, out.length), 0, key);
  });
  return out;
}

/**
 * A world's own title for a core rule or a core section (Cerys, November 29). The base
 * game names a part plainly, such as Opening Narrative, and a world's book prints its own
 * name there. The title is the name of the world's add-on for that part, when it differs
 * from the base game's.
 */
export function worldTitle(game: Game, p: Placed): string | null {
  if (p.origin !== 'engine' || (p.element.kind !== 'module' && p.element.kind !== 'chapter')) return null;
  const name = game.addOns.get(refOf(p.element))?.element.name.trim();
  return name && name !== p.element.name ? name : null;
}

/** A core rule or section as a world's book shows it, under the world's own title when it has one. */
export function titled(game: Game, p: Placed): Placed {
  const title = p.baseName === undefined ? worldTitle(game, p) : null;
  return title ? { ...p, element: { ...p.element, name: title }, baseName: p.element.name } : p;
}

export function bookTree(game: Game, origin: BookOrigin): BookTree | null {
  const tree = plainTree(game, origin);
  if (!tree || origin !== 'world') return tree;
  const section = (s: SectionNode): SectionNode => ({ ...s, placed: titled(game, s.placed), items: s.items.map((i) => (i.type === 'rule' ? { ...i, placed: titled(game, i.placed) } : i)) });
  return { ...tree, divisions: tree.divisions.map((d) => ({ ...d, sections: d.sections.map(section) })), loose: tree.loose.map(section), front: tree.front.map(section), back: tree.back.map(section) };
}

function plainTree(game: Game, origin: BookOrigin): BookTree | null {
  const book = game.books[origin];
  if (!book) return null;
  const inWorld = origin === 'world';
  const byKey = new Map(game.elements.map((p) => [p.key, p]));
  // The base game shows only the engine's own elements.
  const visible = (p: Placed | undefined): p is Placed => !!p && (inWorld || p.origin === 'engine');
  const itemKeys = (p: Placed) => listField(p, 'items').map((ref) => (ref.startsWith('heading:') ? ref : keyOf(ref, p.origin)));
  const section = (p: Placed, keys: string[] = itemKeys(p)): SectionNode => {
    const items: (RuleNode | HeadingNode)[] = [];
    const elements: Placed[] = [];
    for (const key of keys) {
      if (key.startsWith('heading:')) {
        items.push({ type: 'heading', text: key.slice(8).trim() });
        continue;
      }
      const hit = byKey.get(key);
      if (!visible(hit)) continue;
      if (hit.element.kind === 'module')
        items.push({
          type: 'rule',
          placed: hit,
          worldPiece: inWorld && hit.origin === 'engine' ? (game.addOns.get(refOf(hit.element)) ?? null) : null,
        });
      else elements.push(hit);
    }
    return { placed: p, items, elements };
  };
  const sections = (refs: string[], from: Origin) =>
    refs
      .map((r) => byKey.get(keyOf(r, from)))
      .filter(visible)
      .map((p) => section(p));
  // A catalog names labels (Cerys, November 22). A kind is a label, so a list by kind
  // reads as it always did, and a list can now gather by a tag as well: every element
  // that carries the label, whatever folder it sits in.
  const catalog = (ids: string[]): CatalogNode[] =>
    [...new Set(ids.map((id) => id.trim().toLowerCase()))]
      .map((label): CatalogNode => {
        const kind = game.kinds.get(label);
        return {
          kind: kind ?? labelKind(label, game.labels.get(label)?.plural),
          byLabel: !kind,
          elements: game.elements.filter((p) => !STRUCTURAL.has(p.element.kind) && hasLabel(p.element, label, game.labels) && (inWorld ? inPlay(p) : p.origin === 'engine')),
        };
      })
      .filter((c) => c.elements.length > 0);

  const base = inWorld ? game.books.engine : null;
  if (!base) {
    const divisions = book.divisions
      .map((r) => byKey.get(keyOf(r, origin)))
      .filter(visible)
      .map((d): DivisionNode => ({ placed: d, sections: sections(listField(d, 'sections'), d.origin), catalog: catalog(listField(d, 'catalog')) }));
    return { origin, book, divisions, loose: sections(book.chapters, origin), front: sections(book.frontMatter, origin), back: sections(book.backMatter, origin) };
  }

  // A world's book follows the base game's (Cerys, November 23). The base game's divisions
  // and sections stand in the base game's order under the base game's names, and whatever
  // the base game gains, every world gains. The world's own divisions, sections, and
  // rules are laid over that. A part of the base game and the world's file by the same id
  // are one part: the world's file holds what the world adds to it.
  const isOwn = (key: string) => !key.startsWith('engine:');
  const twin = (e: Placed) => {
    const w = byKey.get(`world:${refOf(e.element)}`);
    return w && w.element.kind === e.element.kind ? w : null;
  };
  /** The world's list with each entry that has a twin in the base game named as that twin. */
  const asBase = (refs: string[]) =>
    refs.map((r) => {
      const key = keyOf(r, 'world');
      const w = byKey.get(key);
      const e = w && w.origin === 'world' ? byKey.get(`engine:${refOf(w.element)}`) : null;
      return e && e.element.kind === w!.element.kind ? e.key : key;
    });
  /** The base game's part as the world shows it: the world's file when it has one, under the base game's name. */
  const shown = (e: Placed, w: Placed | null): Placed => (w ? { ...w, element: { ...w.element, name: e.element.name, flavor: w.element.flavor || e.element.flavor } } : e);

  const matter = (baseRefs: string[], worldRefs: string[]): SectionNode[] =>
    overBase(baseRefs.map((r) => keyOf(r, 'engine')), asBase(worldRefs), isOwn)
      .map((key) => {
        const p = byKey.get(key);
        if (!p) return null;
        if (p.origin !== 'engine') return section(p);
        const w = twin(p);
        return section(shown(p, w), overBase(itemKeys(p), w ? itemKeys(w) : [], isOwn));
      })
      .filter((x): x is SectionNode => !!x);

  const divisions = overBase(base.divisions.map((r) => keyOf(r, 'engine')), asBase(book.divisions), isOwn)
    .map((key): DivisionNode | null => {
      const p = byKey.get(key);
      if (!p) return null;
      if (p.origin !== 'engine') return { placed: p, sections: sections(listField(p, 'sections'), p.origin), catalog: catalog(listField(p, 'catalog')) };
      const w = twin(p);
      const keys = overBase(listField(p, 'sections').map((r) => keyOf(r, 'engine')), w ? listField(w, 'sections').map((r) => keyOf(r, 'world')) : [], isOwn);
      return {
        placed: shown(p, w),
        sections: keys.map((k) => byKey.get(k)).filter(visible).map((x) => section(x)),
        catalog: catalog([...listField(p, 'catalog'), ...(w ? listField(w, 'catalog') : [])]),
      };
    })
    .filter((d): d is DivisionNode => !!d);
  return { origin, book, divisions, loose: sections(book.chapters, origin), front: matter(base.frontMatter, book.frontMatter), back: matter(base.backMatter, book.backMatter) };
}

/** The line in a world's add-on that says the world has taken the rule over. */
export const OWNS = 'owns';

/**
 * Whether a world owns a core rule (Cerys, November 29). Every rule has one owner: the
 * base game, or a world that has taken it over. A world takes a rule over from the pill
 * beside its name, which starts the world's text from the base game's, and from then on
 * the world's text is the rule in that world and the base game's changes no longer reach
 * it. The mark is `owns: yes` in the world's add-on for the rule. `piece` is that add-on.
 */
export function owned(piece: Placed | null | undefined): boolean {
  const v = piece?.element.fields[OWNS];
  return typeof v === 'string' && ['yes', 'true'].includes(v.trim().toLowerCase());
}

/**
 * A rule's text as a book prints it, in parts and in order. The base game's book prints
 * the rule's own text. A world's book prints a core rule and then what the world adds
 * after it, except for a rule the world owns, where the world's text stands alone.
 */
export function printedText(game: Game, p: Placed, inWorld: boolean): { from: 'base' | 'world'; text: string }[] {
  const own = p.element.flavor.trim();
  const piece = inWorld && p.origin === 'engine' && p.element.kind === 'module' ? game.addOns.get(refOf(p.element)) : undefined;
  const added = (piece?.element.flavor ?? '').trim();
  const from = p.origin === 'engine' ? ('base' as const) : ('world' as const);
  if (owned(piece)) return added ? [{ from: 'world', text: added }] : [];
  if (!added) return own ? [{ from, text: own }] : [];
  return [...(own ? [{ from, text: own }] : []), { from: 'world' as const, text: added }];
}

/**
 * The picture at the top of an element's page. In a world's book, a core rule can carry
 * the world's own picture, kept beside the world's add-on, which shows instead of the core one.
 */
export function pictureOf(game: Game, p: Placed, inWorld: boolean): { src: Source; path: string; owner: Placed } | null {
  // Only a rule takes what a world adds, so only a rule can show a world's own picture.
  const piece = inWorld && p.origin === 'engine' && p.element.kind === 'module' ? game.addOns.get(refOf(p.element)) : undefined;
  if (piece?.image) return { src: game.world, path: piece.image, owner: piece };
  if (p.image) return { src: sourceOf(game, p), path: p.image, owner: p };
  return null;
}


/**
 * The files of a world's first book, laid out over its engine's (Cerys, November 21), so a
 * new game opens with the base game's shape and its core rules already in place. Each of
 * the engine's divisions becomes a division of the world's own with the same name, front
 * page, and sections, and the front and back matter become sections of the world's own
 * that print the engine's pages. The paths are from the world's game folder. Nothing in
 * the engine is changed, and the world adds its own sections and rules from there.
 */
export function bookOver(game: Game, worldName: string): { path: string; text: string }[] {
  const base = bookTree(game, 'engine');
  if (!base) return [];
  const files: { path: string; text: string }[] = [];
  const taken = new Set<string>();
  const fromEngine = (p: Placed, field: string) => listField(p, field).map((ref) => (ref.startsWith('heading:') ? ref : keyOf(ref, 'engine')));
  const make = (kindId: string, from: Placed, fields: Record<string, string | string[]>, flavor: string): string | null => {
    const kind = game.kinds.get(kindId);
    if (!kind) return null;
    const e = newElement(from.element.name, kind, taken);
    taken.add(refOf(e));
    files.push({ path: e.path, text: writeElement({ ...e, tags: [kind.id], fields, flavor }, kind) });
    return refOf(e);
  };
  const section = (s: SectionNode) => make('chapter', s.placed, { items: fromEngine(s.placed, 'items') }, '');
  const front = base.front.map(section).filter((r): r is string => !!r);
  const back = base.back.map(section).filter((r): r is string => !!r);
  const divisions = base.divisions
    .map((d) => {
      const catalog = listField(d.placed, 'catalog');
      return make('division', d.placed, catalog.length ? { catalog } : { sections: fromEngine(d.placed, 'sections') }, d.placed.element.flavor);
    })
    .filter((r): r is string => !!r);
  const header: Record<string, unknown> = { name: worldName };
  if (front.length) header.front_matter = front;
  if (back.length) header.back_matter = back;
  header.divisions = divisions;
  files.push({ path: 'book.md', text: `---\n${stringify(header, { lineWidth: 0 })}---\n` });
  return files;
}
