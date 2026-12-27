<script lang="ts">
  import * as edit from '../../lib/game/edit';
  import { cardOf } from '../../lib/game/card';
  import { hover, firstSentence } from '../../lib/hover.svelte';
  // ICONS TRIAL
  import IconPicker from '../IconPicker.svelte';
  import { labelIcon } from '../../lib/icons.svelte';
  import { hasLabel } from '../../lib/game/labels';
  import { baseGameHere } from '../../lib/game/base';
  import { fileIdFor, followName, healRefs, mismatches, type Moved } from '../../lib/game/rename';
  import AppendixPage, { type Appendix } from './AppendixPage.svelte';
  import { MemoryFs } from '../../lib/fs/memory';
  import { account } from '../../lib/account.svelte';
  import { familiesOf, familyAt, membersOf } from '../../lib/game/families';
  import { freePath } from '../../lib/archive';
  import { errorText } from '../../lib/errors';
  import Dialog from '../shelf/Dialog.svelte';
  import { pageActions } from '../../lib/pane.svelte';
  import { pathItems } from '../../lib/copyPath.svelte';
  import { contextMenu, type MenuEntry } from '../../lib/contextMenu.svelte';
  import { titleFocus } from '../../lib/retitle';
  import { saveAll } from '../../lib/saves';
  import type { View } from '../../lib/render';
  import { onMount, setContext, tick } from 'svelte';
  import { spell } from '../../lib/spell';
  import type { WikiIndex } from '../../lib/index/wiki';
  import { gameScanner, isGameLink, GAME_LINK } from '../../lib/game/links';
  import { GAME_LINKS, OWNER, type GameLinks, type Owner } from './links';
  import { views } from '../../lib/view.svelte';
  import type { WorldFs, ImageSource } from '../../lib/fs/types';
  import type { Navigator } from '../../lib/nav.svelte';
  import { splitHeader, withHeader } from '../../lib/world';
  import { newElement, writeElement, type Element } from '../../lib/game/elements';
  import { merge3 } from '../../lib/editor/merge';
  import { sync } from '../../lib/sync.svelte';
  import {
    bookTree,
    gameFileWith,
    owned,
    OWNS,
    loadGame,
    CHOICES,
    printedText,
    pathIn,
    pictureOf,
    titled,
    refOf,
    sourceOf,
    withBody,
    type DivisionNode,
    type Game,
    type GameFs,
    type BookOrigin,
    type Origin,
    type Placed,
    type SectionNode,
    type Source,
    bookOver,
    effective,
  } from '../../lib/game/game';
  import { readFrame, writeFrame, type Frame } from '../../lib/index/frame';
  import { ui } from '../../lib/ui.svelte';
  import Panes from '../Panes.svelte';
  import GameKind from './GameKind.svelte';
  import GameElement from './GameElement.svelte';
  import BookTree from './BookTree.svelte';
  import FrontPage from './FrontPage.svelte';
  import EntryView from '../world/EntryView.svelte';
  import { defaultShape } from '../../lib/index/frame';
  import GameTitlePage, { type TitleChanges } from './GameTitlePage.svelte';
  import SectionPage from './SectionPage.svelte';
  import RulePage from './RulePage.svelte';
  import type { PictureChoice } from './GameBanner.svelte';

  /**
   * The RPG module (Cerys, November 7 and 9, reshaped November 21): a tabletop game's
   * rules, kept as separate elements and written as a book. The files are stored by
   * owner, the engine's and the world's, and the pages do not show that layout. In a
   * world, the book on screen is the world's. The sidebar shows it as a tree: its title
   * page, its front matter, its divisions, and their sections. A section opens as one
   * page with every rule written in place. A core rule carries one mark, and a world adds
   * its examples and clarifications after it. A kind's elements show as a list or as a
   * sheet. Core elements belong to the engine and appear in every game built on it, and
   * this world's own elements live in its game folder.
   */
  let {
    view = 'narrator',
    fs,
    nav,
    index = null,
    rebuild = async () => {},
    worldName,
    engineRel,
    gameDir,
    openEngine,
    engineChoices = async () => [],
    module = 'rpg',
    rpgEngineRel = '',
    rpgDir = 'rpg',
    onOpenWorld = null,
  }: {
    /** Narrator or Protagonist, which a wiki entry opened here follows. */
    view?: View;
    fs: WorldFs;
    nav: Navigator;
    /** The world's wiki, whose names the world's game text links. */
    index?: WikiIndex | null;
    /** Reads the wiki again, after an entry opened here is renamed or moved. */
    rebuild?: () => Promise<void>;
    worldName: string;
    /** The engine's folder, as a path from the library's top, or '' for none. */
    engineRel: string;
    gameDir: string;
    openEngine: (rel: string | null) => Promise<GameFs | null>;
    /** The engines the library's other worlds build on, each as its path from the library's top. */
    engineChoices?: () => Promise<string[]>;
    /**
     * Which module this is (Mike, December 13, 2026). An RPG is a tabletop game's book, and
     * a CRPG is a computer RPG's design, whose divisions are its layers. Both are books of
     * the same elements, and a CRPG adds appendices read from the RPG it plays by.
     */
    module?: 'rpg' | 'crpg';
    /** For a world's CRPG: the base RPG the world's RPG is built on, which its appendices come from. */
    rpgEngineRel?: string;
    /** For a world's CRPG: the folder of the world's own RPG. */
    rpgDir?: string;
    /** Opens another world of the library at a page of one of its modules, such as a base RPG for an appendix. */
    onOpenWorld?: ((rel: string, module: 'rpg', pane: string) => void) | null;
  } = $props();

  const crpg = $derived(module === 'crpg');
  /** What this module's book is called in its text: a world's game, or a world's CRPG. */
  const gameWord = $derived(crpg ? 'CRPG' : 'game');
  /** The line in `world.md` that names the base this world's book is built on. */
  const engineLine = $derived(crpg ? 'crpg_engine' : 'engine');

  /**
   * A world with no game yet starts one here (Cerys, November 21). The engines on offer
   * are the ones the library's other worlds already build on. Choosing one names it in
   * the world's `world.md` and lays the world's book out over the engine's, so the game
   * opens with the base game's shape and its core rules in place.
   */
  let choices = $state<{ rel: string; name: string }[]>([]);
  let starting = $state(false);
  $effect(() => {
    if (!game || game.engine || engineRel) return;
    let live = true;
    void (async () => {
      const found: { rel: string; name: string }[] = [];
      for (const rel of await engineChoices().catch(() => [])) {
        try {
          const efs = await openEngine(rel);
          if (!efs) continue;
          const md = (await efs.exists('engine.md')) ? await efs.readText('engine.md') : '';
          const { header, body } = splitHeader(md);
          found.push({ rel, name: (typeof header.name === 'string' && header.name.trim()) || /^#\s+(.+)$/m.exec(body)?.[1]?.trim() || rel });
        } catch {
          // An engine that cannot be opened is not offered.
        }
      }
      if (live) choices = found;
    })();
    return () => (live = false);
  });

  async function layOut() {
    if (!game?.engine || game.books.world) return;
    for (const f of bookOver(game, worldName)) await game.world.fs.writeText(pathIn(game.world, f.path), f.text);
    await load();
  }

  async function startOn(rel: string) {
    starting = true;
    problem = '';
    try {
      await fs.writeText('world.md', withHeader(await fs.readText('world.md'), { [engineLine]: rel }));
      await rebuild();
      await tick();
      await load();
      await layOut();
    } catch (e) {
      problem = errorText(e);
    } finally {
      starting = false;
    }
  }

  const FRONT = '@front:';
  const DIV = '@div:';
  const SEC = '@sec:';
  const RULE = '@rule:';
  const CAT = '@cat:';
  const EL = '@el:';
  const KIND = '@kind:';
  const EXP = '@exp:';

  let game = $state.raw<Game | null>(null);
  let engineName = $state('Engine');
  let problem = $state('');
  let notice = $state('');
  let filter = $state('');
  let allOpen = $state(false);
  let naming = $state(false);
  let newName = $state('');

  /** True when the open folder is a base game, with no world built on it here. */
  let base = $state(false);
  async function load() {
    try {
      let engine: Source | null = null;
      problem = '';
      // A base game opened on its own: the open folder is the engine, and no world stands on it.
      const here = await baseGameHere(fs);
      base = !!here;
      if (here) {
        engineName = here.engine.name;
        game = await loadGame(here.engine, here.world);
      } else {
        if (engineRel) {
          try {
            const efs = await openEngine(engineRel);
            if (efs) {
              const md = (await efs.exists('engine.md')) ? await efs.readText('engine.md') : '';
              const { header, body } = splitHeader(md);
              engineName = (typeof header.name === 'string' && header.name.trim()) || /^#\s+(.+)$/m.exec(body)?.[1]?.trim() || 'Engine';
              engine = { origin: 'engine', name: engineName, fs: efs, dir: '' };
            }
          } catch (e) {
            problem = `This world's engine, ${engineRel}, could not be opened: ${errorText(e)}`;
          }
        }
        const world: Source = { origin: 'world', name: worldName, fs, dir: gameDir };
        game = await loadGame(engine, world);
        // The base game may have renamed a part's file while this world was closed, so the
        // world's pointers to it are brought up to date before anything is shown.
        const healed = await healRefs(game).catch(() => null);
        if (healed) {
          game = await loadGame(engine, world);
          for (const m of healed) followPanes(m);
        }
      }
    } catch (e) {
      problem = errorText(e);
    }
    if (crpg && game) appendices = await readAppendices(game).catch((e) => [{ ...NO_APPENDIX, problem: errorText(e) }]);
  }

  // A CRPG's appendices (Mike, December 13, 2026): The Protagonist and The Aspects, read
  // from the RPG the CRPG plays by. A base CRPG's `engine.md` names its RPG as `rpg:`, and
  // a world's CRPG plays by the world's own RPG.
  const APP = '@app:';
  const NO_APPENDIX: Appendix = { ref: '', name: 'Appendices', intro: '', from: 'the RPG', chapters: [], catalog: [], open: null, problem: '' };
  let appendices = $state.raw<Appendix[]>([]);
  async function readAppendices(g: Game): Promise<Appendix[]> {
    const refs = g.books.world?.appendices.length ? g.books.world.appendices : (g.books.engine?.appendices ?? []);
    if (!refs.length) return [];
    // Which RPG: the world's own, or for a base CRPG opened alone, the base RPG its engine.md names.
    let rel = rpgEngineRel;
    let worldSide: Source = { origin: 'world', name: worldName, fs, dir: rpgDir };
    let from = `${worldName}'s RPG`;
    if (base && g.engine) {
      const { header } = splitHeader((await g.engine.fs.exists('engine.md')) ? await g.engine.fs.readText('engine.md') : '');
      rel = typeof header.rpg === 'string' ? header.rpg.trim() : '';
      worldSide = { origin: 'world', name: '', fs: new MemoryFs({}), dir: 'rpg' };
      from = '';
    }
    const efs = rel ? await openEngine(rel) : null;
    let rpgName = rel.split('/').filter(Boolean).pop() ?? 'the RPG';
    if (efs && (await efs.exists('engine.md'))) {
      const { header, body } = splitHeader(await efs.readText('engine.md'));
      rpgName = (typeof header.name === 'string' && header.name.trim()) || /^#\s+(.+)$/m.exec(body)?.[1]?.trim() || rpgName;
    }
    if (!from) from = rpgName;
    const rpg = await loadGame(efs ? { origin: 'engine', name: rpgName, fs: efs, dir: '' } : null, worldSide);
    const own = !base && !!rpg.books.world;
    const book = own ? bookTree(rpg, 'world') : bookTree(rpg, 'engine');
    const rpgOn = account.look.modules.includes('rpg');
    return refs.map((ref): Appendix => {
      const id = ref.slice(ref.lastIndexOf('/') + 1);
      // A division renamed in the RPG keeps its old name in `was:`, so the appendix still finds it.
      const d =
        book?.divisions.find((x) => x.placed.element.id === id) ??
        book?.divisions.find((x) => (Array.isArray(x.placed.element.fields.was) ? x.placed.element.fields.was : []).includes(id));
      if (!d) return { ...NO_APPENDIX, ref, name: id, from, problem: `${from} has no division called ${id}, so this appendix is empty.` };
      const text = (p: Placed) => printedText(rpg, p, own).map((t) => t.text).filter((t) => t.trim()).join('\n\n');
      const pane = `${DIV}${d.placed.key}`;
      const home = sourceOf(rpg, d.placed);
      const open = base ? (rel && onOpenWorld ? () => onOpenWorld!(rel, 'rpg', pane) : null) : rpgOn ? () => nav.openIn('rpg', pane) : null;
      return {
        ref,
        name: d.placed.element.name,
        intro: d.placed.element.flavor,
        from,
        chapters: d.sections.map((x) => ({
          name: x.placed.element.name,
          intro: x.placed.element.flavor,
          sections: x.items.flatMap((i) => (i.type === 'rule' ? [{ name: i.placed.element.name, text: text(i.placed) }] : [])),
        })),
        catalog: d.catalog.map((c) => ({ kind: c.kind.plural, aspects: c.elements.map((e) => ({ name: e.element.name, text: e.element.fields.flavor ? String(e.element.fields.flavor) : e.element.flavor.split('\n')[0] })) })),
        open,
        file: { fs: home.fs, path: pathIn(home, d.placed.element.path) },
        problem: !base && !rpgOn ? 'Turn on RPG in Settings, under Modules, to open it from here.' : '',
      };
    });
  }

  onMount(() => {
    void load();
    let timer: ReturnType<typeof setTimeout> | null = null;
    return fs.onChange((paths) => {
      if (!base && !paths.some((p) => p.startsWith(gameDir + '/'))) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(load, 400);
    });
  });

  // A sync can change the engine's files, which nothing watches (code review, November 21),
  // so the game is read again once each sync has finished.
  let synced = sync.at;
  $effect(() => {
    if (sync.at === synced) return;
    synced = sync.at;
    void load();
  });

  const byKey = $derived(new Map((game?.elements ?? []).map((p) => [p.key, game && chosen !== 'engine' && game.books.world ? titled(game, p) : p])));
  const expansionOf = (origin: Origin) => game?.expansions.find((x) => x.origin === origin) ?? null;
  /** The engine's, the world's, or an expansion's name. */
  const originName = (origin: Origin) => (origin === 'engine' ? engineName : origin === 'world' ? worldName : (expansionOf(origin)?.name ?? origin));
  // Where a world's own element can live: the world itself or one of its expansions (Cerys, November 9).
  const homes = $derived([{ origin: 'world', name: worldName }, ...(game?.expansions ?? []).map((x) => ({ origin: x.origin, name: x.name }))]);
  const MOVABLE = (kind: string) => !['module', 'chapter', 'division', 'add-on'].includes(kind);

  // The book open in the sidebar: the world's own, unless the writer switches to the base game.
  let chosen = $state<BookOrigin | null>(null);
  const bookOrigin = $derived<BookOrigin | null>(chosen && game?.books[chosen] ? chosen : game?.books.world ? 'world' : game?.books.engine ? 'engine' : null);
  const inWorld = $derived(bookOrigin === 'world');
  const tree = $derived(game && bookOrigin ? bookTree(game, bookOrigin) : null);
  const bookSource = $derived<Source | null>(game ? (bookOrigin === 'engine' ? game.engine : game.world) : null);

  // Where each section and rule sits, for a page's place line.
  const places = $derived.by(() => {
    const sectionIn = new Map<string, DivisionNode>();
    const ruleIn = new Map<string, SectionNode>();
    const sections = new Map<string, SectionNode>();
    for (const d of tree?.divisions ?? []) for (const s of d.sections) sectionIn.set(s.placed.key, d);
    for (const s of [...(tree?.front ?? []), ...(tree?.divisions ?? []).flatMap((d) => d.sections), ...(tree?.loose ?? []), ...(tree?.back ?? [])]) {
      sections.set(s.placed.key, s);
      for (const i of s.items) if (i.type === 'rule') ruleIn.set(i.placed.key, s);
    }
    return { sectionIn, ruleIn, sections };
  });
  const catalogOf = (kind: string) => (tree?.divisions ?? []).flatMap((d) => d.catalog).find((c) => c.kind.id === kind.split('#')[0]) ?? null;
  // A family's own list (Cerys, November 29): a kind's page narrowed to one family, opened
  // from the family's folder in the sidebar, as `kind#family` or `kind#family#family`.
  const listed = $derived((tree?.divisions ?? []).flatMap((d) => d.catalog.flatMap((c) => c.elements)));
  function familyOf(key: string) {
    const [kindId, ...path] = key.split('#');
    const c = catalogOf(kindId);
    return c && path.length ? familyAt(familiesOf(c.kind, c.elements, listed), path) : null;
  }

  const kindsIn = (origin: Origin) =>
    [...(game?.kinds.values() ?? [])]
      .map((k) => ({ kind: k, count: (game?.elements ?? []).filter((p) => p.origin === origin && p.element.kind === k.id).length }))
      .filter((x) => origin === 'world' || x.count > 0)
      .sort((a, b) => a.kind.plural.localeCompare(b.kind.plural));
  const engineKinds = $derived(game?.engine ? kindsIn('engine') : []);
  const worldKinds = $derived(game ? kindsIn('world') : []);
  const results = $derived.by(() => {
    const q = filter.trim().toLowerCase();
    if (!q || !game) return [];
    return game.elements.filter((p) => p.element.name.toLowerCase().includes(q) || p.element.tags.some((t) => t.toLowerCase() === q)).slice(0, 60);
  });

  const keyIn = (id: string) => id.slice(id.indexOf(':', 1) + 1);
  const row = $derived(
    nav.panes.filter((id) => {
      if (!game) return false;
      if (index?.get(id)) return true;
      if (id.startsWith(FRONT)) return id === `${FRONT}${bookOrigin}` && !!tree;
      if (id.startsWith(CAT)) return !!catalogOf(keyIn(id)) && (!keyIn(id).includes('#') || !!familyOf(keyIn(id)));
      if (id.startsWith(KIND)) return game.kinds.has(id.split(':')[2]);
      if (id.startsWith(EXP)) return !!expansionOf(keyIn(id));
      if (id.startsWith(SEC)) return places.sections.has(keyIn(id));
      return [DIV, RULE, EL].some((pre) => id.startsWith(pre)) && byKey.has(keyIn(id));
    }),
  );

  function label(id: string): string {
    const entry = index?.get(id);
    if (entry) return entry.name;
    if (id.startsWith(APP)) return appendices.find((a) => a.ref === keyIn(id))?.name ?? 'Appendix';
    if (id.startsWith(FRONT)) return tree?.book.name ?? 'Book';
    if (id.startsWith(CAT)) return [catalogOf(keyIn(id))?.kind.plural ?? 'Aspects', ...(familyOf(keyIn(id)) ?? []).map((f) => f.name)].join(' · ');
    if (id.startsWith(KIND)) {
      const [, origin, kind] = id.split(':');
      return `${game?.kinds.get(kind)?.plural ?? kind} (${originName(origin)})`;
    }
    if (id.startsWith(EXP)) return expansionOf(keyIn(id))?.name ?? 'Expansion';
    return byKey.get(keyIn(id))?.element.name ?? 'Element';
  }

  const openElement = (key: string, from?: number) => nav.open(`${EL}${key}`, from);

  // Game text links the game's terms and, in a world's book, the world's names (Cerys,
  // November 10). A term opens its rule, section, or aspect here, and a name opens its
  // wiki entry in the World module.
  // A game's own names are never misspelled: its aspects, keywords, rules, and sections.
  $effect(() => spell.allow(module, (game?.elements ?? []).map((p) => p.element.name)));
  const linkScanner = $derived(
    gameScanner(
      (game?.elements ?? []).map((p) => ({ key: p.key, name: p.element.name, kind: p.element.kind, origin: p.origin, tags: p.element.tags })),
      [...(index?.entries.values() ?? [])].map((e) => ({ id: e.id, name: e.name, aliases: e.aliases })),
      bookOrigin === 'engine' ? 'engine' : 'world',
      game?.labels,
    ),
  );
  // The front and back matter are notices and credits, so their pages link nothing.
  const plain = $derived.by(() => {
    const out = new Set<string>();
    for (const s of [...(tree?.front ?? []), ...(tree?.back ?? [])]) {
      // A section added at the top of the book, such as an introduction, is ordinary writing and says so.
      if (s.placed.element.fields.links === 'yes') continue;
      out.add(`${SEC}${s.placed.key}`);
      for (const i of s.items) if (i.type === 'rule') out.add(`${RULE}${i.placed.key}`);
    }
    return out;
  });

  function openLink(id: string) {
    // A world's name opens its entry beside the page, as it does beside a chapter (Cerys, November 11).
    if (!isGameLink(id)) return nav.open(id);
    const key = id.slice(GAME_LINK.length);
    if (!byKey.has(key)) return;
    const pre = places.sections.has(key) ? SEC : places.ruleIn.has(key) ? RULE : tree?.divisions.some((d) => d.placed.key === key) ? DIV : EL;
    nav.open(`${pre}${key}`);
  }
  // A world takes a core rule over (Cerys, November 29). The world's text starts as the
  // base game's, with whatever the world had already added after it, so the writer
  // rewrites from the rule as it read a moment ago.
  async function takeOver(rule: Placed) {
    if (!game) return;
    try {
      await saveAll();
      const core = game.elements.find((x) => x.key === rule.key) ?? rule;
      const piece = await worldPieceOf(core);
      const text = [core.element.flavor.trim(), piece.element.flavor.trim()].filter(Boolean).join('\n\n');
      await save(piece, { ...piece.element, flavor: text, fields: { ...piece.element.fields, [OWNS]: 'yes' } });
      await load();
      notice = `${worldName} owns ${rule.element.name} now. Its text here started as ${engineName}'s, and changes to ${engineName}'s text no longer reach it. "Give back to ${engineName}" in the section's menu undoes this.`;
    } catch (e) {
      notice = errorText(e);
    }
  }
  setContext<Owner>(OWNER, { take: takeOver });
  setContext<GameLinks>(GAME_LINKS, {
    get scanner() {
      return linkScanner;
    },
    open: openLink,
    linked: (pane) => !plain.has(pane),
  });

  // A game term's hover card (Cerys, November 24): what the term is, in a line. The line is
  // `summary:` in the element's file when it has one, else its `reminder:`, which every
  // keyword carries, else its first sentence, else its first rule.
  // A tag that names a keyword, such as `tool` on a piece of gear, leads to that keyword.
  const keywords = $derived(new Map((game?.elements ?? []).filter((p) => game && hasLabel(p.element, 'keyword', game.labels)).map((p) => [p.element.name.toLowerCase(), p.key])));
  const keywordOf = (tag: string) => keywords.get(tag.trim().toLowerCase()) ?? null;
  $effect(() => {
    hover.game = (key) => {
      const p = byKey.get(key);
      if (!p || !game) return null;
      const el = effective(p);
      const text = (v: unknown) => (typeof v === 'string' ? v : Array.isArray(v) ? String(v[0] ?? '') : '');
      const plainly = (t: string) => t.replace(/^#+\s.*$/gm, '').replace(/[*_`>]/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
      // A reminder is written to sit inside a sentence, so it opens in lowercase. On a card it stands alone.
      const alone = (t: string) => (t ? t[0].toUpperCase() + t.slice(1) + (/[.!?]$/.test(t) ? '' : '.') : '');
      const brief = text(el.fields.summary) || alone(plainly(text(el.fields.reminder)).trim()) || firstSentence(plainly(text(el.fields.flavor))) || firstSentence(plainly(el.flavor)) || firstSentence(plainly(text(el.fields.protagonist))) || firstSentence(plainly(text(el.fields.rules)));
      const kind = game.kinds.get(el.kind);
      const tags = el.tags.filter((t) => t.toLowerCase() !== el.kind && t.toLowerCase() !== 'core');
      const pic = pictureFor(p);
      const facts: [string, string][] = [];
      if (text(el.fields.availability)) facts.push(['Availability', text(el.fields.availability)]);
      if (text(el.fields.full_rule)) facts.push(['Full rule', text(el.fields.full_rule)]);
      if (tags.length) facts.push(['Tags', tags.slice(0, 5).join(', ')]);
      return { id: `game:${key}`, kind: kind?.name ?? el.kind, icon: iconOf(el.kind), main: el.name, lead: '', brief, also: [], facts, picture: pic ? { url: pic.url, style: '' } : null, game: true, card: cardOf(el, kind), tagKey: keywordOf, onOpenTag: (k) => openElement(k) };
    };
    return () => {
      hover.game = null;
    };
  });

  // A page's view can put its picture away (lib/view.svelte.ts).
  function shown<T>(id: string, picture: T | null): T | null {
    return views.of(id).picture === 'hide' ? null : picture;
  }

  /** Replaces one element in the game after it is written, so every pane sees the change. */
  function swap(p: Placed, next: Element) {
    if (!game) return;
    p.element = next;
    game = { ...game, elements: [...game.elements] };
  }

  /**
   * Saves an element. The file is read as it stands on disk, and only what differs
   * between `base` and `next` is written onto it (code review, November 21), so a page
   * can neither undo a change that reached the file from elsewhere nor drop a key it does
   * not know. `base` is the element as the page that asks had it. A page that holds its
   * own copy while the writer types passes that copy's starting point.
   */
  async function save(p: Placed, next: Element, base: Element = p.element) {
    if (!game) return;
    // A page that read the element before its file was renamed saves to where it is now.
    const now = current(p.key);
    if (now && now !== p && now.element.path !== p.element.path) {
      const at = { path: now.element.path, id: now.element.id };
      next = { ...next, ...at };
      base = { ...base, ...at };
      p = now;
    }
    // A core rule or section under the world's own title: the title is the world's, kept
    // as the name of the world's add-on, and the base game's name is never written over.
    // The first time a world renames one, it has no title yet, and gains one here.
    const renamedInWorld = inWorld && p.origin === 'engine' && (p.element.kind === 'module' || p.element.kind === 'chapter') && next.name !== base.name;
    if (p.baseName !== undefined || renamedInWorld) {
      const real = () => game!.elements.find((x) => x.key === p.key)!;
      if (next.name !== base.name) {
        const piece = await worldPieceOf(real());
        await save(piece, { ...piece.element, name: next.name.trim() || real().element.name });
      }
      const core = real();
      swap(core, await edit.saveElement(game, core, { ...next, name: core.element.name }, { ...base, name: core.element.name }, merge3));
      return;
    }
    // The page is shown what the file now holds, which may be more than it wrote.
    swap(p, await edit.saveElement(game, p, next, base, merge3));
    if (next.name !== base.name) followSoon(p.key);
  }

  // A renamed element's file follows its new name (Mike, December 13, 2026), once the
  // writer has stopped typing it, so a name typed letter by letter moves the file once.
  const FOLLOW_AFTER = 1500;
  const following = new Map<string, ReturnType<typeof setTimeout>>();
  /** Where an element went, by its key before a rename, so a page's late save finds the file. */
  const movedTo = new Map<string, string>();
  function followSoon(key: string) {
    clearTimeout(following.get(key));
    following.set(
      key,
      setTimeout(() => {
        following.delete(key);
        void follow(key);
      }, FOLLOW_AFTER),
    );
  }
  async function follow(key: string) {
    if (!game) return;
    await saveAll();
    const p = current(key);
    if (!p || !fileIdFor(game, p)) return;
    try {
      const moved = await followName(game, p);
      if (!moved.length) return;
      for (const m of moved) movedTo.set(m.from, m.to);
      await load();
      for (const m of moved) followPanes(m);
    } catch (e) {
      notice = `${p.element.name} kept its old file name, because the file could not be renamed: ${errorText(e)}`;
    }
  }
  /** The element now standing for a key, following any renames since a page read it. */
  function current(key: string): Placed | null {
    const seen = new Set<string>();
    while (movedTo.has(key) && !seen.has(key)) {
      seen.add(key);
      key = movedTo.get(key)!;
    }
    return game?.elements.find((x) => x.key === key) ?? null;
  }
  /** Every open page on an element that moved, pointed at where it went. */
  function followPanes(m: Moved) {
    for (const prefix of [EL, SEC, RULE, DIV]) nav.replace(`${prefix}${m.from}`, `${prefix}${m.to}`);
  }
  /** A page's title and text, with what each was when the page last read or saved them. */
  type Typed = { name: string; text: string; was: { name: string; text: string } };
  const saveTyped = (p: Placed, c: Typed) => save(p, { ...p.element, name: c.name, flavor: c.text }, { ...p.element, name: c.was.name, flavor: c.was.text });

  const list = edit.listOf;
  const withList = edit.withList;

  /** The file that holds what this world adds after a core rule, its add-on, made the first time it is written in. */
  async function worldPieceOf(p: Placed): Promise<Placed> {
    if (!game) throw new Error('The game is not open');
    const existing = game.addOns.get(refOf(p.element));
    if (existing) return existing;
    await writeAddOn(game.world, p, refOf(p.element));
    return game!.addOns.get(refOf(p.element))!;
  }

  async function writeAddOn(src: Source, p: Placed, extendsRef: string) {
    const kind = game?.kinds.get('add-on') ?? null;
    // A module's add-on is named for the module; any other kind's carries its kind first.
    const id = (p.element.kind === 'module' ? p.element.id : `${p.element.kind}-${p.element.id}`) + (p.origin === 'world' && src.origin !== 'world' ? '-world' : '');
    const e: Element = { path: `elements/add-on/${id}.md`, id, name: p.element.name, kind: 'add-on', tags: ['add-on'], vendor: '', reskins: '', fields: { extends: extendsRef }, flavor: '' };
    await src.fs.writeText(pathIn(src, e.path), writeElement(e, kind));
    await load();
  }

  /** Moves a world's own element into an expansion, or back (Cerys, November 9). */
  async function moveTo(p: Placed, origin: Origin, from: number) {
    if (!game || origin === p.origin) return;
    const src = sourceOf(game, p);
    const target: Source | null = origin === 'world' ? game.world : expansionOf(origin);
    if (!target) return;
    const taken = new Set(game.elements.filter((x) => x.origin === origin).map((x) => refOf(x.element)));
    let id = p.element.id;
    for (let n = 2; taken.has(`${p.element.kind}/${id}`); n++) id = `${p.element.id}-${n}`;
    const path = `elements/${p.element.kind}/${id}.md`;
    await src.fs.move(pathIn(src, p.element.path), pathIn(target, path));
    if (p.image) await src.fs.move(pathIn(src, p.image), pathIn(target, `elements/${p.element.kind}/${id}${p.image.slice(p.image.lastIndexOf('.'))}`));
    await load();
    nav.replace(`${EL}${p.key}`, `${EL}${origin}:${p.element.kind}/${id}`);
    void from;
  }

  async function saveExpansion(x: Source, changes: { name: string; body: string }) {
    const file = `${x.dir}/expansion.md`;
    const text = withBody(withHeader(await fs.readText(file), { name: changes.name }), changes.body);
    await fs.writeText(file, text);
    if (!game) return;
    game = { ...game, expansions: game.expansions.map((e) => (e.origin === x.origin ? { ...e, name: changes.name, about: changes.body } : e)) };
  }

  async function addExpansion(e: SubmitEvent) {
    e.preventDefault();
    const name = newName.trim();
    if (!name || !game) return;
    const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'expansion';
    if (['engine', 'world', 'heading'].includes(id) || expansionOf(id)) {
      notice = `${worldName} already has an expansion called ${name}, or the name is taken.`;
      return;
    }
    await fs.writeText(`${gameDir}/expansions/${id}/expansion.md`, `---\nname: ${JSON.stringify(name)}\n---\n`);
    naming = false;
    newName = '';
    await load();
    nav.open(`${EXP}${id}`);
  }

  async function saveWorldPiece(p: Placed, text: string) {
    const piece = await worldPieceOf(p);
    await save(piece, { ...piece.element, flavor: text });
  }

  // Pictures: a file beside the element with the same name. A world's own picture for a
  // core rule sits beside the world's add-on for it.
  const stemOf = (path: string) => path.replace(/\.md$/i, '');

  async function setPicture(owner: Placed, image: ImageSource) {
    if (!game) return;
    const src = sourceOf(game, owner);
    await src.fs.setImage(pathIn(src, stemOf(owner.element.path)), image);
    await load();
  }

  async function archive(src: Source, path: string) {
    const name = path.split('/').pop()!;
    await src.fs.move(pathIn(src, path), await freePath((p) => src.fs.exists(p), pathIn(src, `archive/${name}`)));
  }

  /**
   * Archives a rule, a section, or any other element (Cerys, November 15). It leaves every
   * list that named it, in sections, divisions, and the books, and its file moves into the
   * game's `archive` folder with a note of where it stood, so it can be put back by hand.
   * Nothing is deleted. A section's rules stay in the game, under every element by kind.
   */
  const canArchive = (p: Placed) => !!game && (bookOrigin === 'engine' ? p.origin === 'engine' : p.origin !== 'engine');
  // A rule's tags are kept in its menu, out of the writing (Cerys, November 21).
  let tagging = $state<Placed | null>(null);
  let tagText = $state('');
  let tagBusy = $state(false);
  let tagProblem = $state('');
  async function saveTags() {
    const p = tagging;
    if (!p) return;
    tagBusy = true;
    try {
      await saveAll();
      await save(p, { ...p.element, tags: tagText.split(',').map((t) => t.trim()).filter(Boolean) });
      tagging = null;
    } catch (e) {
      tagProblem = errorText(e);
    } finally {
      tagBusy = false;
    }
  }

  // Tidy file names (Mike, December 13, 2026): files from before names led their files
  // are listed with the names they would take, and renamed together on the writer's word.
  const untidy = $derived(game && bookOrigin ? mismatches(game, bookOrigin) : []);
  let tidying = $state(false);
  let tidyBusy = $state(false);
  let tidyProblem = $state('');
  async function tidy() {
    if (!game || !bookOrigin) return;
    tidyBusy = true;
    tidyProblem = '';
    await saveAll();
    const origin = bookOrigin;
    const failed: string[] = [];
    try {
      // One at a time, reading the game again after each, so every rename sees the last one's pointers.
      for (const { placed } of mismatches(game, origin)) {
        const p = game?.elements.find((x) => x.key === placed.key);
        if (!game || !p || !fileIdFor(game, p)) continue;
        try {
          const moved = await followName(game, p);
          for (const m of moved) movedTo.set(m.from, m.to);
          await load();
          for (const m of moved) followPanes(m);
        } catch (e) {
          failed.push(`${placed.element.name}: ${errorText(e)}`);
        }
      }
    } finally {
      tidyBusy = false;
    }
    if (failed.length) tidyProblem = `These kept their old file names: ${failed.join('; ')}`;
    else tidying = false;
  }

  let archiving = $state<Placed | null>(null);
  let archiveBusy = $state(false);
  let archiveProblem = $state('');
  async function archiveElement(p: Placed) {
    if (!game) return;
    archiveBusy = true;
    archiveProblem = '';
    try {
      await saveAll();
      await edit.archiveElement(game, p, save);
      for (const id of [`${RULE}${p.key}`, `${SEC}${p.key}`, `${EL}${p.key}`]) if (nav.panes.includes(id)) nav.close(id);
      archiving = null;
      await load();
    } catch (e) {
      archiveProblem = errorText(e);
    } finally {
      archiveBusy = false;
    }
  }

  // A rule, a section, or an element offers its menu from the corner of its page and from a
  // right click on its row: Rename, which puts the cursor in its title, and Archive.
  /** A row's menu: what can be done to it, then Copy path and Copy full path for its file (Mike, December 19, 2026). */
  function menuFor(id: string): MenuEntry[] {
    return [...actionsFor(id), ...fileItems(id)];
  }
  /** The file a book row stands for: the title page's `book.md`, or the element's own file. */
  function fileItems(id: string): MenuEntry[] {
    if (!game) return [];
    if (id.startsWith(FRONT)) {
      const src = keyIn(id) === 'engine' ? game.engine : game.world;
      return src ? pathItems(src.fs, pathIn(src, 'book.md')) : [];
    }
    const p = byKey.get(keyIn(id));
    if (!p) return [];
    const src = sourceOf(game, p);
    return pathItems(src.fs, pathIn(src, p.element.path));
  }
  function actionsFor(id: string): MenuEntry[] {
    if (id.startsWith(FRONT)) return frontMenu();
    if (id.startsWith(DIV)) return divisionMenu(id);
    const p = byKey.get(keyIn(id));
    if (!p) return [];
    const titled = id.startsWith(RULE) || id.startsWith(SEC) || id.startsWith(EL);
    const moves = moveEntries(id);
    return [
      ...(titled ? [{ label: 'Rename', run: () => (nav.open(id), titleFocus.request(id)) }] : []),
      ...moves,
      ...(id.startsWith(RULE) ? [{ label: 'Tags…', run: () => ((tagProblem = ''), (tagText = p.element.tags.join(', ')), (tagging = p)) }] : []),
      // A rule the world took over goes back to the base game by archiving the world's text,
      // which keeps it. It is here and not on the owner pill, so it takes a deliberate step.
      ...(id.startsWith(RULE) && p.origin === 'engine' && inWorld && owned(game?.addOns.get(refOf(p.element)))
        ? [{ label: `Give back to ${engineName}…`, run: () => ((archiveProblem = ''), (archiving = game!.addOns.get(refOf(p.element))!)) }]
        : []),
      ...(titled ? ['separator' as const] : []),
      // A core element belongs to the base game, so a world's book cannot archive it. The
      // menu says where it can be archived and goes there, in place of a greyed-out word.
      canArchive(p) || p.origin !== 'engine'
        ? { label: 'Archive', run: () => ((archiveProblem = ''), (archiving = p)), disabled: !canArchive(p) }
        : {
            label: `Archive from ${engineName}…`,
            run: () => {
              // The sidebar turns to the base game's book, and says so, so the writer is not
              // left wondering where the world's own sections went (Cerys, November 27).
              chosen = 'engine';
              notice = `This is ${engineName}'s book now, where a core element is archived. "Back to ${worldName}" at the top of the sidebar returns to ${worldName}'s book.`;
              archiveProblem = '';
              archiving = p;
            },
          },
    ];
  }
  /**
   * Move up and Move down for a division, a chapter, or a section (Mike, December 13,
   * 2026), the same moves dragging makes. A chapter at the top of its division moves up
   * into the end of the division above, and one at the bottom moves down into the start of
   * the division below, so a chapter can travel the whole book from the menu. A section
   * does the same across chapters. Only a move the row can make is offered, and in a
   * world's book the base game's parts keep the base game's order.
   */
  function moveEntries(id: string): MenuEntry[] {
    if (!tree || !game) return [];
    const key = keyIn(id);
    const fail = (e: unknown) => (notice = errorText(e));
    const entry = (label: string, run: () => Promise<void>) => ({ label, run: () => void run().catch(fail) });
    const out: MenuEntry[] = [];
    if (id.startsWith(DIV)) {
      const list = tree.divisions;
      const i = list.findIndex((d) => d.placed.key === key);
      const p = list[i]?.placed;
      if (!p || (inWorld && game.elements.some((x) => x.key === `engine:${refOf(p.element)}`))) return [];
      if (i > 0) out.push(entry('Move up', () => moveDivision(key, list[i - 1].placed.key)));
      if (i < list.length - 1) out.push(entry('Move down', () => moveDivision(key, list[i + 2]?.placed.key ?? null)));
      return out;
    }
    if (id.startsWith(SEC)) {
      const d = places.sectionIn.get(key);
      const sec = byKey.get(key);
      if (!d || !sec || (inWorld && sec.origin === 'engine')) return [];
      const holds = tree.divisions.filter((x) => !x.catalog.length);
      const at = holds.indexOf(d);
      const list = d.sections;
      const i = list.findIndex((x) => x.placed.key === key);
      if (i > 0) out.push(entry('Move up', () => moveSection(key, d.placed.key, d.placed.key, list[i - 1].placed.key)));
      else if (at > 0) out.push(entry(`Move up into ${holds[at - 1].placed.element.name}`, () => moveSection(key, d.placed.key, holds[at - 1].placed.key, null)));
      if (i < list.length - 1) out.push(entry('Move down', () => moveSection(key, d.placed.key, d.placed.key, list[i + 2]?.placed.key ?? null)));
      else if (at >= 0 && at < holds.length - 1) {
        const next = holds[at + 1];
        out.push(entry(`Move down into ${next.placed.element.name}`, () => moveSection(key, d.placed.key, next.placed.key, next.sections[0]?.placed.key ?? null)));
      }
      return out;
    }
    if (id.startsWith(RULE)) {
      const s = places.ruleIn.get(key);
      if (!s) return [];
      const chapters = tree.divisions.flatMap((d) => d.sections);
      const at = chapters.indexOf(s);
      const rules = s.items.flatMap((x) => (x.type === 'rule' ? [x.placed.key] : []));
      const i = rules.indexOf(key);
      if (i > 0) out.push(entry('Move up', () => moveRule(key, s.placed.key, s.placed.key, rules[i - 1])));
      else if (at > 0) out.push(entry(`Move up into ${chapters[at - 1].placed.element.name}`, () => moveRule(key, s.placed.key, chapters[at - 1].placed.key, null)));
      if (i < rules.length - 1) out.push(entry('Move down', () => moveRule(key, s.placed.key, s.placed.key, rules[i + 2] ?? null)));
      else if (at >= 0 && at < chapters.length - 1) {
        const next = chapters[at + 1];
        const first = next.items.find((x) => x.type === 'rule');
        out.push(entry(`Move down into ${next.placed.element.name}`, () => moveRule(key, s.placed.key, next.placed.key, first?.type === 'rule' ? first.placed.key : null)));
      }
    }
    return out;
  }

  async function moveDivision(divKey: string, before: string | null) {
    if (!game || !bookOrigin) return;
    const p = tree?.divisions.find((d) => d.placed.key === divKey)?.placed;
    if (!p) return;
    if (inWorld && game.elements.some((x) => x.key === `engine:${refOf(p.element)}`)) {
      notice = `${p.element.name} is a ${divisionWord} of ${engineName}, so its place is set in ${engineName}'s book, and ${worldName} follows it.`;
      return;
    }
    notice = '';
    await edit.placeDivision(game, bookOrigin, divKey, before);
    await load();
  }

  /** The book's title row: a chapter at the top, or a new division at the end. */
  function frontMenu(): MenuEntry[] {
    return [
      { label: 'Open the title page', run: () => nav.open(`${FRONT}${bookOrigin}`) },
      'separator',
      { label: 'New chapter at the top…', run: () => bookTreeView?.startAdding('section') },
      { label: `New ${divisionWord}…`, run: () => bookTreeView?.startAdding('division') },
    ];
  }

  /**
   * A division's row (Mike, December 13, 2026): Rename, a new chapter in it, a new division
   * after the last, and Archive. A division of the base game is renamed and archived in
   * the base game's book. Archive waits until the division is empty, so its chapters are
   * never hidden with it.
   */
  function divisionMenu(id: string): MenuEntry[] {
    const p = byKey.get(keyIn(id));
    const d = tree?.divisions.find((x) => x.placed.key === keyIn(id));
    if (!p || !d) return [];
    const mine = canArchive(p);
    const empty = !d.sections.length && !d.catalog.length;
    return [
      { label: 'Open', run: () => nav.open(id) },
      ...(mine ? [{ label: 'Rename', run: () => (nav.open(id), titleFocus.request(id)) }] : []),
      ...moveEntries(id),
      'separator',
      ...(!d.catalog.length ? [{ label: 'New chapter…', run: () => bookTreeView?.startAdding('section', d.placed.key) }] : []),
      { label: `New ${divisionWord}…`, run: () => bookTreeView?.startAdding('division') },
      ...(mine
        ? ['separator' as const, { label: empty ? 'Archive' : `Archive (move its ${d.catalog.length ? 'kinds' : 'chapters'} out first)`, run: () => ((archiveProblem = ''), (archiving = p)), disabled: !empty }]
        : []),
    ];
  }
  $effect(() => {
    const ids = row.filter((id) => (id.startsWith(RULE) || id.startsWith(SEC) || id.startsWith(EL)) && byKey.get(keyIn(id)));
    for (const id of ids) pageActions.set(id, menuFor(id));
    return () => {
      for (const id of ids) pageActions.clear(id);
    };
  });

  async function removePicture(owner: Placed) {
    if (!game || !owner.image) return;
    await archive(sourceOf(game, owner), owner.image);
    await load();
  }

  function pictureFor(p: Placed) {
    if (!game) return null;
    const pic = pictureOf(game, p, inWorld);
    return pic ? { url: pic.src.fs.imageUrl(pathIn(pic.src, pic.path)), frame: readFrame(pic.owner.element.fields.banner_frame) } : null;
  }

  function choicesFor(p: Placed): PictureChoice[] {
    if (!game) return [];
    const piece = game.addOns.get(refOf(p.element)) ?? null;
    const core: PictureChoice = { label: inWorld && p.origin === 'engine' && p.element.kind === 'module' ? `${engineName} picture` : 'picture', set: (image) => setPicture(p, image), remove: p.image ? () => removePicture(p) : null };
    // Only a core rule can carry a world's own picture. Sections and divisions show the engine's.
    if (!(inWorld && p.origin === 'engine' && p.element.kind === 'module')) return [core];
    return [
      core,
      {
        label: `${worldName} picture`,
        set: async (image) => setPicture(await worldPieceOf(p), image),
        remove: piece?.image ? () => removePicture(piece) : null,
      },
    ];
  }

  async function saveFrame(p: Placed, frame: Frame) {
    if (!game) return;
    const owner = pictureOf(game, p, inWorld)?.owner ?? p;
    const fields = { ...owner.element.fields };
    const value = writeFrame(frame);
    if (value) fields.banner_frame = value;
    else delete fields.banner_frame;
    await save(owner, { ...owner.element, fields });
  }

  // The book's own front page lives in `book.md`, beside its divisions.
  async function saveBook(changes: { name?: string; body?: string; frame?: Frame; page?: Omit<TitleChanges, 'name' | 'body'> }) {
    if (!game || !bookSource || !bookOrigin) return;
    const file = pathIn(bookSource, 'book.md');
    let text = await bookSource.fs.readText(file);
    if (changes.name !== undefined) text = withHeader(text, { name: changes.name });
    // The title page's lines are header fields, as a manuscript's are. An empty one is left out of the file.
    if (changes.page) {
      const p = changes.page;
      text = withHeader(text, { subtitle: p.subtitle || undefined, profile: p.profile || undefined, author: p.author || undefined, copyright: p.copyright || undefined, year: p.year ?? undefined });
    }
    if (changes.frame !== undefined) text = withHeader(text, { banner_frame: writeFrame(changes.frame) });
    if (changes.body !== undefined) text = withBody(text, changes.body);
    await bookSource.fs.writeText(file, text);
    const book = game.books[bookOrigin]!;
    const next = { ...book, ...(changes.page ?? {}), name: changes.name ?? book.name, body: changes.body ?? book.body, frame: changes.frame ? (writeFrame(changes.frame) ?? '') : book.frame };
    game = { ...game, books: { ...game.books, [bookOrigin]: next } };
  }

  /**
   * Moves the old front page's text into the front matter as a page named Introduction
   * (Cerys, November 10), and then clears it from `book.md`. The text is written into its
   * new page before it is taken from the old one, so a failure part way loses nothing.
   */
  async function textToFrontMatter(text: string) {
    if (!game || !bookSource || !bookOrigin || !tree) return;
    let sec: Placed | null = tree.front[0]?.placed ?? null;
    if (!sec) {
      const secKey = await addElement(bookOrigin, 'chapter', 'Front Matter');
      await load();
      sec = byKey.get(secKey) ?? null;
      if (!sec) throw new Error('The front matter could not be made.');
      const file = pathIn(bookSource, 'book.md');
      await bookSource.fs.writeText(file, withHeader(await bookSource.fs.readText(file), { front_matter: [refOf(sec.element)] }));
    }
    const key = await addElement(sec.origin, 'module', 'Introduction');
    await load();
    const page = byKey.get(key);
    const section = byKey.get(sec.key);
    if (!page || !section) throw new Error('The introduction could not be made.');
    await save(page, { ...page.element, flavor: text });
    await save(section, withList(section, 'items', [...list(section, 'items'), key]));
    await saveBook({ body: '' });
    await load();
    nav.open(`${RULE}${key}`);
  }

  const bookPicture = $derived(tree?.book.image && bookSource ? { url: bookSource.fs.imageUrl(pathIn(bookSource, tree.book.image)), frame: readFrame(tree.book.frame) } : null);
  const bookChoices = $derived<PictureChoice[]>(
    bookSource && tree
      ? [
          {
            label: 'picture',
            set: async (image) => {
              await bookSource!.fs.setImage(pathIn(bookSource!, 'book'), image);
              await load();
            },
            remove: tree.book.image
              ? async () => {
                  await archive(bookSource!, tree!.book.image!);
                  await load();
                }
              : null,
          },
        ]
      : [],
  );

  // Moving and adding in the tree. A rule of the world's own stays in the world's
  // sections, and a section of the world's own in the world's divisions, so a core
  // section or division never names something only one world has.
  async function moveRule(ruleKey: string, fromKey: string, toKey: string, before: string | null) {
    const rule = byKey.get(ruleKey);
    const from = byKey.get(fromKey);
    const to = byKey.get(toKey);
    if (!rule || !from || !to || ruleKey === before) return;
    if (to.origin === 'engine' && rule.origin === 'world') {
      notice = `${rule.element.name} is ${worldName}'s own section, so it can go into ${worldName}'s chapters but not a core one.`;
      return;
    }
    notice = '';
    await edit.placeRule(from, to, ruleKey, before, save);
  }

  /**
   * A world's book follows the base game's (Cerys, November 23), so the world's file for a
   * division holds only what the world adds to it. A division that came from the base
   * game since the world was laid out has no such file yet, and it gets one the first time
   * the world adds a section to it.
   */
  async function worldTwin(p: Placed): Promise<Placed> {
    if (!game || !inWorld || p.origin !== 'engine') return p;
    const key = `world:${refOf(p.element)}`;
    if (!byKey.get(key) && (await edit.makeWorldTwin(game, p))) await load();
    return byKey.get(key) ?? p;
  }
  /**
   * Saves a division's front page. In a world's book a division of the base game keeps the
   * base game's name, so a new name typed there is not taken, and the page says why.
   */
  async function saveDivision(p: Placed, shownName: string, c: { name: string; text: string; was: { name: string; text: string } }) {
    const core = inWorld && (p.origin === 'engine' || !!byKey.get(`engine:${refOf(p.element)}`));
    if (!core) return saveTyped(p, c);
    if (c.name !== c.was.name && c.name !== shownName) notice = `${shownName} is a division of ${engineName}, so its name is set in ${engineName}'s book.`;
    // The world's own file is made only when the world has something to say on this page.
    if (c.text === c.was.text) return;
    const mine = await worldTwin(p);
    await saveTyped(mine, { ...c, name: mine.element.name, was: { ...c.was, name: mine.element.name } });
  }
  // ICONS TRIAL: the icon a label wears, from the game's labels file or the label's default,
  // and choosing one, which is written to the labels file of the book on screen.
  const iconOf = (...labels: string[]) => {
    for (const l of labels) {
      const found = labelIcon(l, game?.labels.get(l.toLowerCase())?.icon);
      if (found || game?.labels.get(l.toLowerCase())?.icon) return found;
    }
    return null;
  };
  let pickingIcon = $state<{ label: string; name: string } | null>(null);
  async function pickIcon(name: string | null) {
    const p = pickingIcon;
    if (!p || !bookSource) return;
    const file = pathIn(bookSource, 'labels.md');
    const text = (await bookSource.fs.exists(file)) ? await bookSource.fs.readText(file) : '';
    const was = splitHeader(text).header[p.label];
    const entry = { ...(was && typeof was === 'object' && !Array.isArray(was) ? (was as Record<string, unknown>) : {}) };
    if (name) entry.icon = name;
    else delete entry.icon;
    await bookSource.fs.writeText(file, withHeader(text, { [p.label]: Object.keys(entry).length ? entry : undefined }));
    pickingIcon = null;
    await load();
  }

  /** A division's sections as the book shows them now, which is the list a change starts from. */
  const sectionsShown = (divKey: string) => tree?.divisions.find((d) => d.placed.key === divKey)?.sections.map((s) => s.placed.key) ?? null;

  async function moveSection(secKey: string, fromKey: string | null, toKey: string, before: string | null) {
    if (!game || !bookSource) return;
    const sec = byKey.get(secKey);
    let to = byKey.get(toKey);
    if (!sec || !to || secKey === before) return;
    if (inWorld && sec.origin === 'engine') {
      notice = `${sec.element.name} is a core chapter, so its place is set in ${engineName}'s book, and ${worldName} follows it.`;
      return;
    }
    if (!inWorld && to.origin === 'engine' && sec.origin === 'world') {
      notice = `${sec.element.name} is ${worldName}'s own chapter, so it belongs in ${worldName}'s book.`;
      return;
    }
    notice = '';
    const shownNow = sectionsShown(toKey);
    to = await worldTwin(to);
    const from = fromKey ? (byKey.get(fromKey) ?? null) : null;
    // A section from before divisions leaves the book's loose list.
    if (!fromKey) await edit.dropLooseSection(bookSource, bookOrigin!, game.books[bookOrigin!]!.chapters, secKey);
    await edit.placeSection(from, to, sec, before, shownNow, save);
    if (!fromKey) await load();
  }

  async function addElement(origin: Origin, kindId: string, name: string, tags: string[] = []): Promise<string> {
    if (!game) throw new Error('The game is not open');
    return edit.addElement(game, origin, kindId, name, tags);
  }

  async function addRule(secKey: string, name: string, stay = false) {
    const sec = byKey.get(secKey);
    if (!sec) return;
    const key = await addElement(sec.origin, 'module', name);
    await save(sec, withList(sec, 'items', [...list(sec, 'items'), key]));
    await load();
    // A rule added from its section's page is written there, so the page stays.
    if (!stay) nav.open(`${RULE}${key}`);
  }

  /**
   * Adds a section at the book's top level, after its front matter and before its
   * divisions (Cerys, November 21), such as an introduction. It is listed with the front
   * matter in `book.md`, and its `links: yes` says it is written like any other section,
   * where the notices of the front matter link nothing.
   */
  async function addTopSection(name: string) {
    if (!game || !bookSource || !bookOrigin) return;
    const key = await addElement(bookOrigin, 'chapter', name);
    await load();
    const sec = byKey.get(key);
    if (!sec) throw new Error('The chapter could not be made.');
    await save(sec, { ...sec.element, fields: { ...sec.element.fields, links: 'yes' } });
    const file = pathIn(bookSource, 'book.md');
    const text = await bookSource.fs.readText(file);
    const before = splitHeader(text).header.front_matter;
    const front = Array.isArray(before) ? before.filter((r): r is string => typeof r === 'string') : [];
    await bookSource.fs.writeText(file, withHeader(text, { front_matter: [...front, refOf(sec.element)] }));
    await load();
    nav.open(`${SEC}${key}`);
  }

  async function addSection(divKey: string, name: string) {
    const at = byKey.get(divKey);
    if (!at) return;
    // The new section goes after everything the division shows now, the base game's
    // sections included, so it holds the last number in the world's list.
    const shownNow = sectionsShown(divKey);
    const div = await worldTwin(at);
    const key = await addElement(div.origin, 'chapter', name);
    await save(div, withList(div, 'sections', [...(shownNow ?? list(div, 'sections')), key]));
    await load();
    nav.open(`${SEC}${key}`);
  }

  /** What the book calls a division, from its division kind: Layer in a CRPG, Division in an RPG. */
  const divisionWord = $derived((game?.kinds.get('division')?.name ?? (crpg ? 'Layer' : 'Division')).toLowerCase());
  let bookTreeView = $state<ReturnType<typeof BookTree> | null>(null);

  /**
   * Adds a division at the end of the book's divisions (Mike, December 13, 2026), which is
   * after the last layer and before the back matter and a CRPG's appendices. In a world's
   * book it is the world's own division.
   */
  async function addDivision(name: string) {
    if (!game || !bookOrigin) return;
    if (!game.kinds.get('division')) throw new Error(`This ${gameWord} has no division kind, so a ${divisionWord} cannot be made here.`);
    const key = await edit.addDivision(game, bookOrigin, name);
    await load();
    nav.open(`${DIV}${key}`);
  }

  async function add(origin: Origin, kindId: string, name: string, from: number, stay = false, tags: string[] = []) {
    const key = await addElement(origin, kindId, name, tags);
    await load();
    // An element added from the sheet's last row is written there, so the page stays.
    if (!stay) openElement(key, from);
  }

  async function setAside(p: Placed, on: boolean) {
    if (!game) return;
    const file = `${gameDir}/${CHOICES}`;
    const source = (await fs.exists(file)) ? await fs.readText(file) : null;
    const set = new Set(game.setAside);
    if (on) set.add(refOf(p.element));
    else set.delete(refOf(p.element));
    await fs.writeText(file, gameFileWith(source, [...set].sort()));
    await load();
  }

  async function reskin(p: Placed, from: number) {
    if (!game) return;
    const kind = game.kinds.get(p.element.kind)!;
    const taken = new Set(game.elements.filter((x) => x.origin === 'world').map((x) => refOf(x.element)));
    const e = newElement(p.element.name, kind, taken);
    e.tags = p.element.tags.filter((t) => t.toLowerCase() !== 'core');
    e.reskins = refOf(p.element);
    e.flavor = p.element.flavor;
    await fs.writeText(`${gameDir}/${e.path}`, writeElement(e, kind));
    await load();
    openElement(`world:${refOf(e)}`, from);
  }

  const count = (origin: Origin) => (game?.elements ?? []).filter((p) => p.origin === origin).length;
</script>

{#snippet sectionPage(id: string, s: SectionNode, i: number, under: string)}
  <SectionPage
    titleId={id}
    section={s}
    {inWorld}
    place={under === s.placed.element.name ? 'Chapter' : `${under} · Chapter`}
    {engineName}
    {worldName}
    picture={shown(id, pictureFor(s.placed))}
    choices={choicesFor(s.placed)}
    onFrame={(frame) => saveFrame(s.placed, frame)}
    onSave={(c) => saveTyped(s.placed, c)}
    onSaveRule={(r, c) => saveTyped(r, c)}
    onSaveWorld={(r, text) => saveWorldPiece(r, text)}
    onAddRule={(name) => addRule(s.placed.key, name, true)}
    onOpen={(key, type) => nav.open(`${type === 'rule' ? RULE : EL}${key}`, i)} />
{/snippet}

<div class="game">
  {#if !ui.full}
    <nav class="sidebar" aria-label={crpg ? 'CRPG' : 'RPG'}>
      <input class="find" type="search" placeholder="Find an element" bind:value={filter} aria-label="Find an element" />
      {#if notice}
        <p class="notice" role="status">{notice} <button type="button" onclick={() => (notice = '')}>OK</button></p>
      {/if}
      {#if game?.labelProblems.length}
        <p class="notice" role="alert">Part of labels.md could not be read, so it was left out. {game.labelProblems.join(' ')}</p>
      {/if}
      {#if filter.trim()}
        <h2 class="label">Found</h2>
        {#each results as p (p.key)}
          <button type="button" class="item" onclick={() => (p.element.kind === 'module' ? nav.open(`${RULE}${p.key}`) : openElement(p.key))}>
            <span>{p.element.name}</span><span class="n">{game?.kinds.get(p.element.kind)?.name ?? p.element.kind}</span>
          </button>
        {:else}
          <p class="hint">Nothing by that name or tag.</p>
        {/each}
      {:else}
        <!-- In a world, the book on screen is the world's (Cerys, November 21). Core is a
             mark on a rule and not a second book to visit. The base game's own book is
             still reached from the foot of this list, for its title page and its order. -->
        {#if game?.books.world && bookOrigin === 'engine'}
          <button type="button" class="back-to-world" onclick={() => (chosen = 'world')}>
            <span class="label">The base game, {engineName}</span>
            <span>← Back to {worldName}</span>
          </button>
        {/if}
        {#if tree}
          <BookTree
            bind:this={bookTreeView}
            {tree}
            {worldName}
            open={nav.panes}
            onOpen={(id) => nav.open(id)}
            onMoveRule={(r, f, t, b) => void moveRule(r, f, t, b).catch((e) => (notice = errorText(e)))}
            onMoveSection={(sec, f, t, b) => void moveSection(sec, f, t, b).catch((e) => (notice = errorText(e)))}
            onMoveDivision={(d, b) => void moveDivision(d, b).catch((e) => (notice = errorText(e)))}
            names={originName}
            onAddRule={addRule}
            onAddSection={addSection}
            onAddTop={addTopSection}
            onAddDivision={(n) => addDivision(n).catch((e) => void (notice = errorText(e)))}
            {divisionWord}
            onMenu={(e, id) => contextMenu.show(e, menuFor(id))}
            {iconOf} />
        {/if}
        {#if appendices.length}
          <!-- A CRPG's appendices follow its layers (Mike, December 13, 2026). They are
               read from the RPG it plays by and written there. -->
          <h2 class="label">Appendices</h2>
          {#each appendices as a (a.ref)}
            <button
              type="button"
              class="item"
              class:on={nav.panes.includes(`${APP}${a.ref}`)}
              title="From {a.from}"
              onclick={() => nav.open(`${APP}${a.ref}`)}
              oncontextmenu={(e) =>
                contextMenu.show(e, [
                  { label: 'Open', run: () => nav.open(`${APP}${a.ref}`) },
                  { label: `Open in ${a.from}`, run: () => a.open?.(), disabled: !a.open },
                  // The appendix is written in its RPG, so the path copied is the RPG's file.
                  ...pathItems(a.file?.fs, a.file?.path),
                ])}>
              <span>{a.name}</span><span class="n">{a.from}</span>
            </button>
          {/each}
        {/if}
        {#if game?.books.world && game.books.engine && bookOrigin === 'world'}
          <button type="button" class="base-book" title="The book every {gameWord} built on {engineName} starts from: its title page, its divisions, and their order" onclick={() => (chosen = 'engine')}>{crpg ? "The base CRPG's book" : "The base game's book"}</button>
        {/if}
        {#if untidy.length}
          <button type="button" class="base-book" title="Files whose names differ from what they hold, from before file names followed names" onclick={() => ((tidyProblem = ''), (tidying = true))}>Tidy file names ({untidy.length})</button>
        {/if}
        {#if game && (game.expansions.length || bookOrigin === 'world')}
          <h2 class="label">Expansions</h2>
          {#each game.expansions as x (x.origin)}
            <button type="button" class="item" class:on={nav.panes.includes(`${EXP}${x.origin}`)} onclick={() => nav.open(`${EXP}${x.origin}`)}>
              <span>{x.name}</span><span class="n">{game.elements.filter((p) => p.origin === x.origin && p.element.kind !== 'add-on').length}</span>
            </button>
          {/each}
          {#if naming}
            <form class="new-exp" onsubmit={addExpansion}>
              <!-- svelte-ignore a11y_autofocus -->
              <input bind:value={newName} placeholder="Name the expansion" aria-label="New expansion name" autofocus onkeydown={(e) => e.key === 'Escape' && (naming = false)} />
            </form>
          {:else}
            <button type="button" class="item add" onclick={() => (naming = true)}><span>+ New expansion</span></button>
          {/if}
        {/if}
        <button type="button" class="all label" aria-expanded={allOpen || !tree} onclick={() => (allOpen = !allOpen)}>{allOpen || !tree ? '▾' : '▸'} Every element by kind</button>
        {#if allOpen || !tree}
          {#if game?.engine}
            <h2 class="label">{engineName}</h2>
            {#each engineKinds as { kind, count } (kind.id)}
              <button type="button" class="item" class:on={nav.panes.includes(`${KIND}engine:${kind.id}`)} onclick={() => nav.open(`${KIND}engine:${kind.id}`)}>
                <span>{kind.plural}</span><span class="n">{count}</span>
              </button>
            {/each}
          {/if}
          {#if !base}
          <h2 class="label">{worldName}</h2>
          {#each worldKinds as { kind, count } (kind.id)}
            <button type="button" class="item" class:empty={count === 0} class:on={nav.panes.includes(`${KIND}world:${kind.id}`)} onclick={() => nav.open(`${KIND}world:${kind.id}`)}>
              <span>{kind.plural}</span><span class="n">{count}</span>
            </button>
          {:else}
            <p class="hint">No elements of this world's own yet. A world can bring kinds of its own in its game folder.</p>
          {/each}
          {/if}
        {/if}
      {/if}
    </nav>
  {/if}
  {#if row.length && game}
    <Panes
      {nav}
      ids={row}
      {label}
      canWindow={() => false}
      isCard={(id) => {
        const e = index?.get(id);
        return !!e?.imagePath && (e.picture ?? defaultShape(e.category, index?.pictures ?? null)) === 'behind' && views.of(id).picture !== 'hide';
      }}>
      {#snippet pane(id, i, next)}
        {#key `${id}|${bookOrigin}`}
          {#if index?.get(id)}
            <!-- A wiki entry opened from a name in the game's text, beside the page it came from. -->
            <EntryView
              {index}
              {fs}
              {id}
              {view}
              {next}
              fresh={false}
              onOpen={(target) => nav.open(target, i)}
              onMoved={async (from, to) => {
                await rebuild();
                nav.replace(from, to);
              }} />
          {:else if id.startsWith(FRONT) && tree}
            <GameTitlePage
              place="{bookOrigin === 'engine' ? (crpg ? 'Base CRPG' : 'Base game') : `${worldName}'s ${gameWord}`} · Title page"
              book={tree.book}
              builtOn={bookOrigin === 'world' && game?.engine ? engineName : null}
              picture={shown(id, bookPicture)}
              choices={bookChoices}
              onFrame={(frame) => saveBook({ frame })}
              onSave={({ name, body, ...page }) => saveBook({ name, body, page })}
              onMoveText={textToFrontMatter}
              contents={[
                ...tree.front.map((x) => ({ label: x.placed.element.name, note: `${x.items.length} pages`, open: () => nav.open(`${SEC}${x.placed.key}`, i) })),
                ...tree.divisions.map((d) => ({ label: d.placed.element.name, note: d.catalog.length ? `${d.catalog.length} kinds` : `${d.sections.length} chapters`, open: () => nav.open(`${DIV}${d.placed.key}`, i) })),
                ...tree.back.map((x) => ({ label: x.placed.element.name, note: `${x.items.length} pages`, open: () => nav.open(`${SEC}${x.placed.key}`, i) })),
              ]} />
          {:else if id.startsWith(DIV)}
            {@const p = byKey.get(keyIn(id))!}
            {@const d = tree?.divisions.find((x) => x.placed.key === p.key)}
            <FrontPage
              titleId={id}
              place="{tree?.book.name ?? ''} · {crpg ? 'Layer' : 'Division'}"
              noText
              owner={game?.engine ? (p.origin === 'engine' ? { engineName } : { engineName, worldName: originName(p.origin) }) : null}
              name={d?.placed.element.name ?? p.element.name}
              body={d?.placed.element.flavor ?? p.element.flavor}
              picture={shown(id, pictureFor(p))}
              choices={choicesFor(p)}
              onFrame={(frame) => saveFrame(p, frame)}
              onSave={(c) => saveDivision(p, d?.placed.element.name ?? p.element.name, c)}
              contents={d
                ? d.catalog.length
                  ? d.catalog.map((c) => ({ label: c.kind.plural, note: `${c.elements.length}`, open: () => nav.open(`${CAT}${c.kind.id}`, i) }))
                  : d.sections.map((x) => ({ label: x.placed.element.name, note: `${x.items.filter((r) => r.type === 'rule').length} sections`, open: () => nav.open(`${SEC}${x.placed.key}`, i) }))
                : []} />
            {#if crpg && d && !d.catalog.length}
              <!-- A CRPG's layer reads as one document (Mike, December 13, 2026): each
                   chapter under it, with its sections, written in place in book order. -->
              {#each d.sections as s (s.placed.key)}
                {@render sectionPage(`${SEC}${s.placed.key}`, s, i, d.placed.element.name)}
              {/each}
            {/if}
          {:else if id.startsWith(APP)}
            {@const a = appendices.find((x) => x.ref === keyIn(id))}
            {#if a}<AppendixPage appendix={a} />{/if}
          {:else if id.startsWith(SEC)}
            {@const s = places.sections.get(keyIn(id))!}
            {@render sectionPage(id, s, i, places.sectionIn.get(s.placed.key)?.placed.element.name ?? tree?.book.name ?? '')}
          {:else if id.startsWith(RULE)}
            {@const r = byKey.get(keyIn(id))!}
            {@const sec = places.ruleIn.get(r.key)}
            <RulePage
              titleId={id}
              rule={r}
              worldPiece={game!.addOns.get(refOf(r.element)) ?? null}
              {inWorld}
              place={[...new Set([sec && places.sectionIn.get(sec.placed.key)?.placed.element.name, sec?.placed.element.name ?? 'Section'].filter(Boolean))].join(' · ')}
              {engineName}
              {worldName}
              picture={shown(id, pictureFor(r))}
              choices={choicesFor(r)}
              onFrame={(frame) => saveFrame(r, frame)}
              onSave={(c) => saveTyped(r, c)}
              onSaveWorld={(text) => saveWorldPiece(r, text)} />
          {:else if id.startsWith(EXP)}
            {@const x = expansionOf(keyIn(id))!}
            <FrontPage
              place="{worldName} · Expansion"
              name={x.name}
              body={x.about}
              picture={null}
              choices={[]}
              onFrame={async () => {}}
              onSave={(c) => saveExpansion(x, { name: c.name, body: c.text })}
              contents={[...game!.kinds.values()]
                .filter((k) => k.id !== 'add-on')
                .map((k) => ({ k, n: game!.elements.filter((p) => p.origin === x.origin && p.element.kind === k.id).length }))
                .filter(({ k, n }) => n > 0 || ['gear', 'chrome', 'vendor', 'module'].includes(k.id))
                .map(({ k, n }) => ({ label: k.plural, note: `${n}`, open: () => nav.open(`${KIND}${x.origin}:${k.id}`, i) }))} />
          {:else if id.startsWith(CAT)}
            {@const c = catalogOf(keyIn(id))!}
            {@const trail = familyOf(keyIn(id))}
            {@const familyTags = (trail ?? []).map((f) => f.tags[0]).filter(Boolean)}
            <GameKind
              kind={trail ? { ...c.kind, plural: [c.kind.plural, ...trail.map((f) => f.name)].join(' · ') } : c.kind}
              gathered={c.byLabel}
              icon={iconOf(c.kind.id)}
              onIcon={() => (pickingIcon = { label: c.kind.id, name: c.kind.plural })}
              where={tree?.book.name ?? worldName}
              {worldName}
              elements={trail ? membersOf(trail[trail.length - 1]) : c.elements}
              {engineName}
              onOpen={(key) => openElement(key, i)}
              onMenu={(e, key) => contextMenu.show(e, menuFor(`${EL}${key}`))}
              homes={inWorld && game?.engine && game.kinds.get(c.kind.id)?.origin === 'engine' ? [{ origin: 'world', name: worldName }, { origin: 'engine', name: engineName }] : []}
              onNew={(name, home) => add((home as Origin | undefined) ?? bookOrigin ?? 'world', c.kind.id, name, i, false, familyTags)}
              onSave={(p, next, base) => save(p, next, base)}
              onNewHere={(name, home) => add((home as Origin | undefined) ?? bookOrigin ?? 'world', c.kind.id, name, i, true, familyTags)} />
          {:else if id.startsWith(KIND)}
            {@const [, origin, kindId] = id.split(':')}
            {@const kind = game!.kinds.get(kindId)!}
            <GameKind
              {kind}
              where={originName(origin)}
              {worldName}
              elements={game!.elements.filter((p) => p.origin === origin && p.element.kind === kindId)}
              icon={iconOf(kindId)}
              onOpen={(key) => openElement(key, i)}
              onMenu={(e, key) => contextMenu.show(e, menuFor(`${EL}${key}`))}
              {engineName}
              onNew={(name) => add(origin as Origin, kindId, name, i)}
              onSave={(p, next, base) => save(p, next, base)}
              onNewHere={(name) => add(origin as Origin, kindId, name, i, true)} />
          {:else}
            {@const p = byKey.get(keyIn(id))!}
            <GameElement
              placed={p}
              kind={game!.kinds.get(p.element.kind) ?? null}
              {engineName}
              {worldName}
              onSave={(next, base) => save(p, next, base)}
              onSetAside={(on) => setAside(p, on)}
              onReskin={() => reskin(p, i)}
              onOpen={(key) => openElement(key, i)}
              where={originName(p.origin)}
              homes={p.origin !== 'engine' && MOVABLE(p.element.kind) && !p.base ? homes : []}
              onMove={(origin) => moveTo(p, origin, i)}
              icon={iconOf(p.element.kind)}
              tagKey={keywordOf} />
          {/if}
        {/key}
      {/snippet}
    </Panes>
  {:else}
    <main class="home sheet">
      <h1>{crpg ? 'CRPG' : 'RPG'}</h1>
      {#if problem}<p class="problem" role="alert">{problem}</p>{/if}
      <p>
        {#if crpg}
          A computer RPG's design, written as layers. Each layer is a division of the book, from the technology at the bottom to
          what the player does at the top, and each chapter in a layer is one topic of it, with its sections as the topic's parts.
          The Protagonist and The Aspects follow the layers as appendices, from the RPG this CRPG plays by.
        {:else}
          A tabletop RPG's rules, kept as separate elements: each aspect and each rule is one file with its own fields.
        {/if}
        {#if base}This is the base {gameWord}. What is written here appears in every {gameWord} built on it.{:else}Core elements belong to
          {game?.engine ? engineName : 'a base'} and appear in every {gameWord} built on it, and {worldName} adds its own.{/if}
      </p>
      {#if game}
        <div class="cards">
          {#if game.engine}
            <div class="card">
              <span class="kind">Engine</span><span class="name">{engineName}</span>
              <span class="n">{count('engine')} core elements · {engineKinds.length} kinds</span>
            </div>
          {/if}
          {#if !base}
          <div class="card">
            <span class="kind">World</span><span class="name">{worldName}</span>
            <span class="n">{count('world')} elements of its own{game.setAside.size ? ` · ${game.setAside.size} core set aside` : ''}</span>
          </div>
          {/if}
        </div>
        {#if !base && game.engine && !game.books.world && !game.elements.some((p) => p.origin === 'world')}
          <p class="hint">{worldName} is built on {engineName} and has no book of its own yet.</p>
          <button type="button" class="start" disabled={starting} onclick={() => ((starting = true), layOut().catch((e) => (problem = errorText(e))).finally(() => (starting = false)))}>
            {starting ? 'Laying it out…' : `Lay out ${worldName}'s book from ${engineName}`}
          </button>
        {/if}
        {#if !game.engine && !problem && choices.length}
          <p class="hint">{worldName} has no {gameWord} yet. Building it on a base gives it that base's core text, laid out as a book you add {worldName}'s own chapters, sections, and aspects to.</p>
          {#each choices as c (c.rel)}
            <button type="button" class="start" disabled={starting} onclick={() => startOn(c.rel)}>{starting ? 'Setting it up…' : `Build ${worldName}'s ${gameWord} on ${c.name}`}</button>
          {/each}
        {:else if !game.engine && !problem}
          <p class="hint">
            This world names no base {gameWord}. A world's {gameWord} is built on a base when its <code>world.md</code> says where the base's folder is, as a path
            from the top of the library, such as <code>{engineLine}: games/example-engine</code>. The base's folder holds an <code>engine.md</code>.
          </p>
        {/if}
      {/if}
    </main>
  {/if}
</div>

{#if tagging}
  <Dialog title="Tags" action="Save" ready busy={tagBusy} problem={tagProblem} onSubmit={saveTags} onCancel={() => (tagging = null)}>
    <p class="hint">The tags of “{tagging.element.name}”, with a comma between each. Tags say where a section belongs and what it is.</p>
    <!-- svelte-ignore a11y_autofocus -->
    <input class="tag-field" type="text" bind:value={tagText} aria-label="Tags" autocomplete="off" autofocus />
  </Dialog>
{/if}

{#if tidying}
  <Dialog title="Tidy file names" action="Rename {untidy.length === 1 ? 'it' : `all ${untidy.length}`}" ready={untidy.length > 0} busy={tidyBusy} problem={tidyProblem} onSubmit={tidy} onCancel={() => (tidying = false)}>
    <p class="hint">
      These files are named differently from what they hold. Renaming gives each file its name, and every link to it is changed to match.
      {#if bookOrigin === 'engine'}Worlds built on {engineName} catch up the next time they are opened.{/if}
    </p>
    <ul class="tidy">
      {#each untidy as m (m.placed.key)}
        <li><span class="what">{m.placed.element.name}</span> <code>{m.placed.element.id}.md</code> → <code>{m.to}.md</code></li>
      {/each}
    </ul>
  </Dialog>
{/if}

<!-- ICONS TRIAL -->
{#if pickingIcon}
  <IconPicker what={pickingIcon.name} current={iconOf(pickingIcon.label)} start="objects" onPick={pickIcon} onCancel={() => (pickingIcon = null)} />
{/if}

{#if archiving}
  <Dialog title="Archive this {archiving.element.kind === 'chapter' ? 'chapter' : archiving.element.kind === 'module' ? 'section' : archiving.element.kind === 'division' ? divisionWord : archiving.element.kind}" action="Archive" ready busy={archiveBusy} problem={archiveProblem} onSubmit={() => archiving && archiveElement(archiving)} onCancel={() => (archiving = null)}>
    <p class="hint">“{archiving.element.name}” leaves the book and moves to the game's archive folder, with a note of where it stood. The file is kept, so nothing is lost.</p>
    {#if archiving.origin === 'engine'}<p class="hint">It is part of {engineName}, so it leaves every game built on {engineName}, not this world's alone.</p>{/if}
  </Dialog>
{/if}

<style>
  .game {
    flex: 1;
    display: flex;
    min-height: 0;
  }
  .sidebar {
    width: 290px;
    flex-shrink: 0;
    overflow-y: auto;
    border-right: 1px solid var(--line);
    padding: 12px 0 24px;
  }
  .back-to-world {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
    margin: 6px 12px 8px;
    padding: 8px 10px;
    font-size: calc(13px * var(--type));
    color: var(--text);
    text-align: left;
    background: var(--accent-wash);
    border: 1px solid var(--edge);
    border-radius: var(--round);
  }
  .back-to-world .label {
    font-size: calc(10.5px * var(--type));
    color: var(--accent);
  }
  .tidy {
    max-height: 50vh;
    overflow: auto;
    margin: 0.5rem 0 0;
    padding-left: 1.1rem;
    font-size: 0.9rem;
  }
  .tidy li {
    margin: 0.2rem 0;
  }
  .tidy code {
    font-size: 0.8rem;
    color: var(--muted);
  }
  .base-book {
    display: block;
    margin: 10px 18px 0;
    padding: 2px 0;
    font-size: calc(12px * var(--type));
    color: var(--muted);
    background: none;
    border: 0;
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .base-book:hover {
    color: var(--text);
  }
  .notice {
    margin: 4px 18px 8px;
    padding: 8px 10px;
    font-size: calc(13px * var(--type));
    line-height: 1.45;
    color: var(--text);
    background: var(--surface);
    border-left: 2px solid var(--accent, var(--structure));
  }
  .notice button {
    margin-left: 6px;
    font-size: calc(12px * var(--type));
    color: var(--structure);
    background: none;
    border: 1px solid var(--edge);
    border-radius: var(--round);
    padding: 1px 8px;
  }
  .item.add span {
    color: var(--structure);
    font-size: calc(13px * var(--type));
  }
  .new-exp {
    padding: 2px 18px 6px;
  }
  .new-exp input {
    width: 100%;
    box-sizing: border-box;
    font: inherit;
    font-size: calc(13px * var(--type));
    color: var(--text);
    background: var(--field);
    border: 1px solid var(--edge);
    border-radius: var(--round);
    padding: 4px 8px;
  }
  .all {
    display: block;
    width: calc(100% - 20px);
    margin: 14px 10px 2px;
    text-align: left;
    font-size: calc(11px * var(--type));
    background: none;
    border: 0;
    padding: 6px 8px;
  }
  .find {
    display: block;
    width: calc(100% - 36px);
    margin: 4px 18px 8px;
    box-sizing: border-box;
    font: inherit;
    font-size: calc(14px * var(--type));
    color: var(--text);
    background: var(--field);
    border: 1px solid var(--edge);
    border-radius: var(--round);
    padding: 6px 10px;
  }
  .sidebar .label {
    margin: 16px 18px 6px;
    font-size: calc(11px * var(--type));
  }
  .item {
    width: 100%;
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 8px;
    text-align: left;
    font-size: calc(15px * var(--type));
    color: var(--text);
    background: none;
    border: 0;
    padding: 7px 18px;
    min-height: 34px;
  }
  .item:hover {
    background: var(--surface);
  }
  .item.empty {
    color: var(--muted);
  }
  .item.on {
    color: var(--selected-fg);
    background: var(--selected-bg);
    box-shadow: inset 2px 0 0 var(--selected-border);
  }
  .n {
    font-family: var(--font-label);
    font-size: calc(11px * var(--type));
    color: var(--muted);
    flex-shrink: 0;
  }
  .start {
    align-self: flex-start;
    margin: 4px 18px 10px;
    padding: 9px 16px;
    font-size: calc(14px * var(--type));
    font-weight: 700;
    color: var(--accent-ink);
    background: var(--accent);
    border: 1px solid var(--accent);
    border-radius: var(--round);
  }
  .start:disabled {
    opacity: 0.6;
  }
  .tag-field {
    font: inherit;
    font-family: var(--font-label);
    font-size: calc(14px * var(--type));
    color: var(--text);
    background: var(--field);
    border: 1px solid var(--edge);
    border-radius: var(--round);
    padding: 8px 10px;
  }
  .hint {
    margin: 2px 18px 6px;
    font-size: calc(13px * var(--type));
    line-height: 1.5;
    color: var(--muted);
  }
  .home {
    flex: 1;
    overflow-y: auto;
    padding: 36px 48px 60px;
  }
  .home h1 {
    color: var(--title);
    margin: 0 0 12px;
    font-family: var(--font-display);
    font-weight: 400;
    font-size: calc(var(--title-size) * var(--type));
    letter-spacing: 0.02em;
  }
  .home p {
    max-width: 640px;
    color: var(--text-soft);
  }
  .home .hint {
    margin: 18px 0 0;
  }
  .problem {
    color: var(--danger) !important;
  }
  .cards {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
    gap: 16px;
    margin-top: 24px;
    max-width: 760px;
  }
  .card {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 18px 18px 16px;
    min-height: 110px;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: var(--round-box);
  }
  .kind {
    font-family: var(--font-label);
    font-size: calc(11px * var(--type));
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--structure);
  }
  .card .name {
    font-family: var(--font-display);
    font-size: calc(30px * var(--type));
    line-height: 1.05;
    color: var(--title);
  }
</style>
