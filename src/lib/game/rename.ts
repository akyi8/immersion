import { splitHeader, withHeader } from '../world.ts';
import { slugify } from './elements.ts';
import { CHOICES, keyOf, pathIn, refOf, sourceOf, type Game, type Origin, type Placed, type Source } from './game.ts';

/**
 * A game element's file follows its name (Mike, December 13, 2026). Renaming a chapter,
 * a section, a division, or an aspect renames its file too, so the files on disk read
 * the way the book does. Other files point at an element by its file name, so the
 * rename rewrites every one of those pointers in the same step: a chapter's `items`, a
 * division's `sections`, a book's lists, an add-on's `extends` and its own file name, a
 * reskin's `reskins`, a world's `set_aside`, and the picture beside the file.
 *
 * Worlds other than the open one can point at a core element too, and the app only has
 * the open world's files. A renamed core element therefore keeps its old file names in
 * `was:`, so a world opened later still finds it there, and `healRefs` brings that
 * world's pointers up to date the first time it opens.
 */

/** One element that moved: its key before and after, such as `engine:chapter/7-gear` to `engine:chapter/gear`. */
export interface Moved {
  from: string;
  to: string;
}

/** The line in a core element's header that keeps its old file names. */
export const WAS = 'was';

/** Add-ons follow the rule they extend and keep their own naming, so a rename never starts from one. */
const FOLLOWS_ITS_RULE = 'add-on';

const kindIdOf = (key: string) => key.slice(key.indexOf(':') + 1);
const idOf = (key: string) => key.slice(key.lastIndexOf('/') + 1);

/**
 * The file name an element's name asks for, or null when the file already has it or the
 * element follows something else. A name taken by another element of the same kind gets
 * a number, as a new element's does. A core element's name is also kept clear of the
 * world's own elements of that kind, and a world's own element is kept clear of the core,
 * because a world's file with the same name as a core one is that core element's twin.
 */
export function fileIdFor(game: Game, p: Placed, name: string = p.element.name): string | null {
  if (p.element.kind === FOLLOWS_ITS_RULE) return null;
  // A world's own file for a core part, its twin, keeps the core part's name and moves with it.
  if (p.origin !== 'engine' && game.elements.some((x) => x.origin === 'engine' && x.element.kind === p.element.kind && x.element.id === p.element.id)) return null;
  const base = slugify(name);
  if (!base || base === p.element.id) return null;
  const kind = p.element.kind;
  const twin = p.origin === 'engine' ? game.elements.find((x) => x.origin === 'world' && x.element.kind === kind && x.element.id === p.element.id) : null;
  const taken = new Set(
    game.elements
      .filter((x) => x.key !== p.key && x !== twin && x.element.kind === kind && (x.origin === p.origin || (p.origin === 'engine' && x.origin === 'world') || (p.origin === 'world' && x.origin === 'engine')))
      .map((x) => x.element.id),
  );
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  return id === p.element.id ? null : id;
}

/** Every element whose file name differs from what its name asks for, in the base game or the world. */
export function mismatches(game: Game, origin: 'engine' | 'world'): { placed: Placed; to: string }[] {
  const out: { placed: Placed; to: string }[] = [];
  for (const p of game.elements) {
    if (origin === 'engine' ? p.origin !== 'engine' : p.origin === 'engine') continue;
    const to = fileIdFor(game, p);
    if (to) out.push({ placed: p, to });
  }
  return out.sort((a, b) => a.placed.element.path.localeCompare(b.placed.element.path));
}

/** A reference with its target swapped for the new one, keeping however it named its origin. */
function retarget(ref: string, defaultOrigin: Origin, map: Map<string, string>): string | null {
  if (ref.startsWith('heading:')) return null;
  const to = map.get(keyOf(ref, defaultOrigin));
  if (!to) return null;
  const prefix = /^[a-z0-9_-]+:/i.exec(ref)?.[0] ?? '';
  return `${prefix}${kindIdOf(to)}`;
}

const asList = (v: unknown): string[] | null => (Array.isArray(v) ? v.map((x) => String(x)) : null);

/** A plan: header changes by file, and files to move, each in a source. */
interface Plan {
  edits: Map<string, { src: Source; path: string; header: Record<string, unknown> }>;
  moves: { src: Source; from: string; to: string }[];
}

function edit(plan: Plan, src: Source, path: string, field: string, value: unknown) {
  const id = `${src.origin}|${path}`;
  const at = plan.edits.get(id) ?? { src, path, header: {} };
  at.header[field] = value;
  plan.edits.set(id, at);
}

/**
 * The pointers in these sources that name an element in `map`, rewritten to name where it
 * went. A reference without an origin points into its own file's origin, except an
 * add-on's `extends` and a reskin's `reskins`, which point into the base game.
 */
async function pointers(game: Game, map: Map<string, string>, sources: Source[], plan: Plan) {
  const mine = new Set(sources.map((s) => s.origin));
  for (const p of game.elements) {
    if (!mine.has(p.origin)) continue;
    const src = sourceOf(game, p);
    for (const field of ['items', 'sections']) {
      const list = asList(p.element.fields[field]);
      if (!list) continue;
      let changed = false;
      const next = list.map((r) => {
        const t = retarget(r, p.origin, map);
        if (t) changed = true;
        return t ?? r;
      });
      if (changed) edit(plan, src, p.element.path, field, next);
    }
    const ext = p.element.fields.extends;
    if (typeof ext === 'string' && ext) {
      const t = retarget(ext, 'engine', map);
      if (t) edit(plan, src, p.element.path, 'extends', t);
    }
    if (p.element.reskins) {
      const t = retarget(p.element.reskins, 'engine', map);
      if (t) edit(plan, src, p.element.path, 'reskins', t);
    }
  }
  // The books, and a world's list of core elements it sets aside.
  for (const src of sources) {
    if (src.origin !== 'engine' && src.origin !== 'world') continue;
    const book = pathIn(src, 'book.md');
    if (await src.fs.exists(book)) {
      const { header } = splitHeader(await src.fs.readText(book));
      for (const field of ['front_matter', 'back_matter', 'divisions', 'chapters']) {
        const list = asList(header[field]);
        if (!list) continue;
        let changed = false;
        const next = list.map((r) => {
          const t = retarget(r, src.origin, map);
          if (t) changed = true;
          return t ?? r;
        });
        if (changed) edit(plan, src, 'book.md', field, next);
      }
    }
    const gameMd = pathIn(src, CHOICES);
    if (src.origin === 'world' && (await src.fs.exists(gameMd))) {
      const list = asList(splitHeader(await src.fs.readText(gameMd)).header.set_aside);
      if (list) {
        const next = list.map((r) => retarget(r, 'engine', map) ?? r);
        if (next.some((r, i) => r !== list[i])) edit(plan, src, CHOICES, 'set_aside', next);
      }
    }
  }
}

/** The element's file and its picture, moved to the new id. */
function moveFiles(game: Game, p: Placed, id: string, plan: Plan) {
  const src = sourceOf(game, p);
  const folder = p.element.path.slice(0, p.element.path.lastIndexOf('/'));
  plan.moves.push({ src, from: p.element.path, to: `${folder}/${id}.md` });
  if (p.image) plan.moves.push({ src, from: p.image, to: `${folder}/${id}${p.image.slice(p.image.lastIndexOf('.'))}` });
}

/**
 * The add-ons in these sources that follow a moved element. An add-on's file is named for
 * the part it extends, as the app made it: the rule's id, or the kind and the id for any
 * other part, with `-world` after it when an expansion adds to a world's own rule.
 */
function followers(game: Game, map: Map<string, string>, sources: Source[], plan: Plan) {
  const mine = new Set(sources.map((s) => s.origin));
  for (const a of game.elements) {
    if (!mine.has(a.origin) || a.element.kind !== FOLLOWS_ITS_RULE) continue;
    const ext = a.element.fields.extends;
    if (typeof ext !== 'string' || !ext) continue;
    const from = keyOf(ext, 'engine');
    const to = map.get(from);
    if (!to) continue;
    const kind = kindIdOf(from).split('/')[0];
    const named = (id: string) => (kind === 'module' ? id : `${kind}-${id}`);
    for (const suffix of ['', '-world']) {
      if (a.element.id !== named(idOf(from)) + suffix) continue;
      const id = named(idOf(to)) + suffix;
      if (!game.elements.some((x) => x.origin === a.origin && x.element.kind === FOLLOWS_ITS_RULE && x.element.id === id)) moveFiles(game, a, id, plan);
    }
  }
}

async function apply(plan: Plan) {
  for (const e of plan.edits.values()) {
    const file = pathIn(e.src, e.path);
    await e.src.fs.writeText(file, withHeader(await e.src.fs.readText(file), e.header));
  }
  for (const m of plan.moves) await m.src.fs.move(pathIn(m.src, m.from), pathIn(m.src, m.to));
}

const emptyPlan = (): Plan => ({ edits: new Map(), moves: [] });

/**
 * Renames an element's file to follow its name, with every pointer to it. Returns what
 * moved, which is nothing when the file already has the name. The game has to be read
 * again afterwards. A core element keeps its old file names in `was:`, and a world's own
 * file for the same part, its twin, moves with it.
 */
export async function followName(game: Game, p: Placed): Promise<Moved[]> {
  const id = fileIdFor(game, p);
  if (!id) return [];
  const moved: Moved[] = [{ from: p.key, to: `${p.origin}:${p.element.kind}/${id}` }];
  const plan = emptyPlan();
  moveFiles(game, p, id, plan);
  if (p.origin === 'engine') {
    const was = [...new Set([...(asList(p.element.fields[WAS]) ?? []), p.element.id])].filter((w) => w !== id);
    edit(plan, sourceOf(game, p), p.element.path, WAS, was);
    const twin = game.elements.find((x) => x.origin === 'world' && x.element.kind === p.element.kind && x.element.id === p.element.id);
    if (twin) {
      moveFiles(game, twin, id, plan);
      moved.push({ from: twin.key, to: `world:${p.element.kind}/${id}` });
    }
  }
  const map = new Map(moved.map((m) => [m.from, m.to]));
  const sources = [game.engine, game.world, ...game.expansions].filter((s): s is Source => !!s);
  await pointers(game, map, sources, plan);
  followers(game, map, sources, plan);
  await apply(plan);
  return moved;
}

/**
 * The core elements a world still names by an old file name, as old key to new key. A
 * name that some core element still has is never an old one.
 */
export function staleNames(game: Game): Map<string, string> {
  const now = new Set(game.elements.filter((p) => p.origin === 'engine').map((p) => p.key));
  const map = new Map<string, string>();
  for (const p of game.elements) {
    if (p.origin !== 'engine') continue;
    for (const old of asList(p.element.fields[WAS]) ?? []) {
      const key = `engine:${p.element.kind}/${old}`;
      if (!now.has(key)) map.set(key, p.key);
    }
  }
  return map;
}

/**
 * Brings a world's pointers up to date with core elements renamed while it was closed:
 * its references, its twins of renamed core parts, and its add-ons for them. Only the
 * world's own files and its expansions' change. Returns what moved in the world, or null
 * when nothing needed to change, so the caller knows whether to read the game again.
 */
export async function healRefs(game: Game): Promise<Moved[] | null> {
  if (!game.engine) return null;
  const stale = staleNames(game);
  if (!stale.size) return null;
  const sources = [game.world, ...game.expansions];
  const twins = game.elements.filter((p) => p.origin === 'world' && stale.has(`engine:${refOf(p.element)}`));
  const plan = emptyPlan();
  const map = new Map(stale);
  const moved: Moved[] = [];
  for (const t of twins) {
    const to = stale.get(`engine:${refOf(t.element)}`)!;
    if (game.elements.some((x) => x.key === `world:${kindIdOf(to)}`)) continue;
    moveFiles(game, t, idOf(to), plan);
    map.set(t.key, `world:${kindIdOf(to)}`);
    moved.push({ from: t.key, to: `world:${kindIdOf(to)}` });
  }
  await pointers(game, map, sources, plan);
  followers(game, map, sources, plan);
  if (!plan.edits.size && !plan.moves.length) return null;
  await apply(plan);
  return moved;
}

