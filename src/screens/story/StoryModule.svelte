<script lang="ts">
  import { freePath } from '../../lib/archive';
  import { errorText } from '../../lib/errors';
  import type { View } from '../../lib/render';
  import { titleFocus } from '../../lib/retitle';
  import { onMount } from 'svelte';
  import type { WikiIndex } from '../../lib/index/wiki';
  import type { WorldFs } from '../../lib/fs/types';
  import type { Navigator } from '../../lib/nav.svelte';
  import { buildStoryIndex, filesOf, pageOf, placeFolder, titleFromName, type Manuscript, type Place, type Section, type StoryIndex } from '../../lib/story/index';
  import { fileSource, folderSource } from '../../lib/story/outlineSource';
  import { makeFolder, moveToPlace, newManuscript, newNote } from '../../lib/story/manage';
  import { fileToFolder, readTitlePage, seriesLine } from '../../lib/story/book';
  import { endsInEpilogue, moveChapterOut, moveChapterTo, moveNoteInto } from '../../lib/story/chapters';
  import { addToSeries, nextPlace, seriesMembers, seriesNames, takeOutOfSeries } from '../../lib/story/series';
  import { saveAllUnder, saveNow } from '../../lib/saves';
  import { moveToWindow } from '../../lib/windows';
  import { splitHeader } from '../../lib/world';
  import { slugify } from '../../lib/slug';
  import { ui } from '../../lib/ui.svelte';
  import Panes from '../Panes.svelte';
  import EntryView from '../world/EntryView.svelte';
  import StorySidebar from './StorySidebar.svelte';
  import ManuscriptPane from './ManuscriptPane.svelte';
  import Dialog from '../shelf/Dialog.svelte';
  import CreateDialog from '../world/CreateDialog.svelte';
  import { createEntry, likelyCategory } from '../../lib/index/create';
  import Heatmap from './Heatmap.svelte';
  import { whenEdited } from '../../lib/story/book';
  import SeriesPane from './SeriesPane.svelte';
  import VaultPane from '../vault/VaultPane.svelte';
  import { account } from '../../lib/account.svelte';
  import type { Activity } from '../../lib/story/activity';

  /**
   * The Story module (Milestone 3): the shelf, the desk, and the drawer on the left, and
   * the writing in sliding panes. Names in a manuscript open their wiki entries beside it,
   * as in the World module (Cerys, October 24).
   */
  let {
    view = 'narrator',
    index,
    fs,
    nav,
    storiesDir,
    rebuild,
    journal = false,
    daily = false,
  }: { view?: View; index: WikiIndex; fs: WorldFs; nav: Navigator; storiesDir: string; rebuild: () => Promise<void>; journal?: boolean; daily?: boolean } = $props();

  // From Real World, the vault of any world on the Worlds page can be read (Cerys, October 26).
  let otherWorlds = $state<{ path: string; name: string }[]>([]);
  $effect(() => {
    if (journal) account.library?.list().then((all) => (otherWorlds = all.filter((w) => !w.missing).map((w) => ({ path: w.path, name: w.name }))));
  });

  let story = $state.raw<StoryIndex | null>(null);
  let jump = $state<{ path: string; offset: number; at: number; title?: string } | null>(null);
  let cursor = $state<{ path: string; pos: number } | null>(null);
  let fresh = $state<string | null>(null);
  let problem = $state('');
  let activity = $state.raw<Activity | null>(null);

  // A year of history is read from git, so it refreshes less often than the word counts.
  // The scan walks a year of commits and costs seconds of work in a long history (code
  // review, November 21), so it never runs twice at once and no more than once in two
  // minutes while the writing goes on. A change that arrives meanwhile is counted by the
  // run that follows.
  const ACTIVITY_REST = 120_000;
  let scanning = false;
  let scanned = 0;
  let waiting: ReturnType<typeof setTimeout> | null = null;
  async function refreshActivity() {
    if (scanning) return void (waiting ??= setTimeout(() => ((waiting = null), void refreshActivity()), 5000));
    const rest = scanned + ACTIVITY_REST - Date.now();
    if (rest > 0) return void (waiting ??= setTimeout(() => ((waiting = null), void refreshActivity()), rest));
    scanning = true;
    try {
      activity = await fs.writingActivity(storiesDir, 371);
    } catch {
      activity = null;
    } finally {
      scanning = false;
      scanned = Date.now();
    }
  }

  async function refresh() {
    try {
      story = await buildStoryIndex(fs, storiesDir);
    } catch (e) {
      problem = errorText(e);
    }
  }

  // The world's author profile, or the author and copyright holder written into world.md
  // before profiles, which new manuscripts start with.
  let defaults = $state({ profile: '', author: '', copyright: '' });
  async function readDefaults() {
    try {
      const { header } = splitHeader(await fs.readText('world.md'));
      const str = (v: unknown) => (typeof v === 'string' ? v : '');
      defaults = { profile: str(header.profile), author: str(header.author), copyright: str(header.copyright) };
    } catch {
      defaults = { profile: '', author: '', copyright: '' };
    }
  }

  // Saves, Obsidian, and git pulls all change the files, and the counts follow.
  onMount(() => {
    refresh();
    refreshActivity();
    readDefaults();
    let timer: ReturnType<typeof setTimeout> | null = null;
    let slow: ReturnType<typeof setTimeout> | null = null;
    const stop = fs.onChange((paths) => {
      if (paths.includes('world.md')) readDefaults();
      if (!paths.some((p) => p.startsWith(storiesDir))) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(refresh, 300);
      if (slow) clearTimeout(slow);
      slow = setTimeout(refreshActivity, 3000);
    });
    return () => {
      stop();
      if (timer) clearTimeout(timer);
      if (slow) clearTimeout(slow);
      if (waiting) clearTimeout(waiting);
    };
  });

  /** A manuscript's chapters can show their beats beside the writing. Notes have none. */
  function hasBeats(id: string): boolean {
    const m = story?.manuscripts.find((x) => x.path === id || x.sections.some((s) => s.path === id));
    return !!m && m.kind === 'folder' && m.sections.some((s) => s.path === id);
  }

  /** Every piece of writing the stories folder holds, which panes may show. */
  const pieces = $derived(new Set((story?.manuscripts ?? []).flatMap(filesOf)));
  // A series board opens in Boards (Cerys, October 26); one left open here from before still shows.
  const SERIES = '@series:';
  // The world's vault opens as a pane of its own (Cerys, October 26).
  const VAULT = '@vault';
  const row = $derived(nav.panes.filter((id) => id === VAULT || id.startsWith(SERIES) || index.get(id) || pieces.has(id)));

  function label(id: string): string {
    if (id === VAULT) return 'Vault';
    if (id.startsWith(SERIES)) return id.slice(SERIES.length);
    const entry = index.get(id);
    if (entry) return entry.name;
    const m = story?.manuscripts.find((x) => x.path === id || x.book === id);
    if (m) return m.title;
    for (const x of story?.manuscripts ?? []) {
      const s = [...x.front, ...x.sections, ...x.back].find((y) => y.path === id);
      if (s) return s.title;
    }
    return titleFromName(id.split('/').pop() ?? id);
  }

  /** Moves a page into a reading window of its own; its pane here closes (Cerys, October 25). */
  async function toWindow(id: string) {
    await moveToWindow(id, label(id), () => nav.panes.includes(id) && nav.close(id));
  }

  /** Opens a piece, and moves to a chapter in it when `offset` is given. */
  const HOME_PLACES: Record<Place, string> = { desk: 'On the desk', drawer: 'In the drawer', shelf: 'On the shelf' };
  /** The pieces touched most recently, for the home page. */
  const lately = $derived([...(story?.manuscripts ?? [])].filter((m) => m.modified).sort((a, b) => (b.modified ?? 0) - (a.modified ?? 0)).slice(0, 8));

  function openPiece(path: string, offset?: number | null, title?: string) {
    nav.open(path);
    if (offset !== null && offset !== undefined) jump = { path, offset, at: Date.now(), title };
  }

  /** Keeps open panes on a piece whose file or folder moved, or closes them when it was archived. */
  async function followed(from: string, to: string | null) {
    await refresh();
    if (/\.md$/i.test(from)) nav.replace(from, to);
    else nav.replacePrefix(from, to);
  }

  /** Moves a manuscript to the desk, the drawer, or the shelf (Cerys, October 25). */
  async function moveTo(m: Manuscript, place: Place) {
    if (!story) return;
    problem = '';
    try {
      await saveNow(m.path);
      await saveAllUnder(m.path);
      const to = await moveToPlace(fs, m, story.root, place);
      await refresh();
      if (m.kind === 'folder') nav.replacePrefix(m.path, to);
      else nav.replace(m.path, to);
    } catch (e) {
      problem = errorText(e);
    }
  }

  /** Adds the next chapter to a manuscript and opens it there, ready for writing. */
  async function addChapter(m: Manuscript) {
    problem = '';
    try {
      const source = sourceOf(m);
      const at = await source.add();
      await refresh();
      // A chapter that is its own file opens with the cursor in it.
      if (at.offset === null) fresh = at.path;
      openPiece(at.path, at.offset);
    } catch (e) {
      problem = errorText(e);
    }
  }

  /**
   * Moves between manuscripts, notes, and series (Mike, December 22, 2026). What is typed in
   * the pages involved is saved first, and a page that cannot be saved stops the move. The
   * files are read again just before, so the move works from what is there now, and open
   * panes follow every file that changed its name, even when a later step fails.
   */
  async function rearrange(pages: string[], run: (now: StoryIndex, went: Map<string, string>) => Promise<unknown>): Promise<boolean> {
    if (!story) return false;
    problem = '';
    const went = new Map<string, string>();
    try {
      for (const p of pages) if (!(await saveNow(p))) throw new Error(`${label(p)} has changes that are not saved yet, so nothing was moved. Its page says what it is waiting for.`);
      await run(await buildStoryIndex(fs, story.root), went);
      return true;
    } catch (e) {
      problem = errorText(e);
      return false;
    } finally {
      await refresh();
      if (cursor && went.has(cursor.path)) cursor = { ...cursor, path: went.get(cursor.path)! };
      if (went.size) nav.replaceAll(went);
    }
  }
  /** The same piece in an index read again. */
  function still(now: StoryIndex, m: Manuscript): Manuscript {
    const found = now.manuscripts.find((x) => x.path === m.path);
    if (!found) throw new Error(`${m.title} is not where it was. Try again in a moment.`);
    return found;
  }
  const chapterFiles = (m: Manuscript) => m.sections.map((s) => s.path);
  /** The files that hold a series' numbers, which are written when a piece leaves it. */
  const seriesFiles = (m: Manuscript) => (m.series ? seriesMembers(story?.manuscripts ?? [], m.series).flatMap((x) => pageOf(x) ?? []) : []);

  const chapterOut = (m: Manuscript, s: Section) => rearrange(chapterFiles(m), (now, went) => moveChapterOut(fs, still(now, m), s.path, now.root, went));

  // Moving a chapter or a note into a manuscript asks which one.
  let settling = $state<{ m: Manuscript; s: Section | null } | null>(null);
  let settleIn = $state('');
  const homes = $derived((story?.manuscripts ?? []).filter((x) => x.kind === 'folder' && x.path !== settling?.m.path));
  const chosenHome = $derived(homes.find((x) => x.path === settleIn) ?? null);
  function askManuscript(m: Manuscript, s: Section | null) {
    settling = { m, s };
    problem = '';
    settleIn = (homes.find((x) => x.place === m.place) ?? homes[0])?.path ?? '';
  }
  async function settle() {
    if (!settling || !chosenHome) return;
    const { m, s } = settling;
    const to = chosenHome;
    busy = true;
    const pages = [...(s ? chapterFiles(m) : [m.path, ...seriesFiles(m)]), ...chapterFiles(to)];
    const done = await rearrange(pages, (now, went) =>
      s ? moveChapterTo(fs, still(now, m), s.path, still(now, to), went) : moveNoteInto(fs, now.manuscripts, still(now, m), still(now, to), went),
    );
    busy = false;
    if (done) settling = null;
  }

  // Adding to a series asks which one, and a name typed there starts a new one.
  const NEW_SERIES = '\n';
  let joining = $state<Manuscript | null>(null);
  let joinName = $state('');
  let joinNew = $state('');
  const allSeries = $derived(seriesNames(story?.manuscripts ?? []));
  const joinTo = $derived(joinName === NEW_SERIES ? joinNew.trim() : joinName);
  function askSeries(m: Manuscript) {
    joining = m;
    joinNew = '';
    joinName = allSeries[0] ?? NEW_SERIES;
    problem = '';
  }
  async function join() {
    if (!joining || !joinTo) return;
    const m = joining;
    busy = true;
    const done = await rearrange(pageOf(m) ? [pageOf(m)!] : [], (now) => addToSeries(fs, now.manuscripts, still(now, m), joinTo));
    busy = false;
    if (done) joining = null;
  }

  // A series exists because something names it, so the last one leaving is asked about first.
  let leaving = $state<Manuscript | null>(null);
  const leave = (m: Manuscript) => rearrange(seriesFiles(m), (now) => takeOutOfSeries(fs, now.manuscripts, still(now, m)));
  function askLeave(m: Manuscript) {
    problem = '';
    if (m.series && seriesMembers(story?.manuscripts ?? [], m.series).length === 1) leaving = m;
    else void leave(m);
  }

  function sourceOf(m: Manuscript) {
    return m.kind === 'file' ? fileSource(fs, m.path) : folderSource(fs, m);
  }

  /** The place in outline view of the chapter a binder section stands for. */
  async function cardOf(m: Manuscript, s: Section) {
    const source = sourceOf(m);
    const cards = await source.load();
    const i = cards.findIndex((c) => (m.kind === 'file' ? c.offset === s.offset : c.path === s.path));
    if (i < 0) throw new Error('That chapter has changed. Try again in a moment.');
    return { source, cards, i };
  }

  /** Moves a chapter from the binder, with its outline and prose. */
  async function moveChapter(m: Manuscript, s: Section, by: number) {
    problem = '';
    try {
      // Whatever is waiting to be saved goes into the files before they change.
      for (const p of m.kind === 'file' ? [m.path] : m.sections.map((x) => x.path)) await saveNow(p);
      const { source, cards, i } = await cardOf(m, s);
      if (i + by < 0 || i + by >= cards.length) return;
      await source.move(i, i + by);
      if (m.kind === 'folder') {
        // The chapter files were renumbered, so open panes follow them to their new names.
        await refresh();
        const now = story?.manuscripts.find((x) => x.path === m.path);
        const renamed = new Map<string, string>();
        const order = [...m.sections.map((x) => x.path)];
        const [moved] = order.splice(i, 1);
        order.splice(i + by, 0, moved);
        order.forEach((old, k) => now?.sections[k] && old !== now.sections[k].path && renamed.set(old, now.sections[k].path));
        for (const [from, to] of renamed) if (nav.panes.includes(from)) nav.replace(from, to);
      } else await refresh();
    } catch (e) {
      problem = errorText(e);
    }
  }

  /**
   * Archives a chapter (Cerys, November 17). A chapter that is its own file moves into the
   * stories' archive folder. A chapter inside a manuscript kept as one file is cut out of
   * that file, from its heading to the next chapter's, and saved as a file of its own in
   * the archive. Nothing is deleted, and the archived text can be pasted back.
   */
  let archivingChapter = $state<{ m: Manuscript; s: Section } | null>(null);
  async function archiveChapter() {
    if (!archivingChapter || !story) return;
    busy = true;
    problem = '';
    try {
      const { m, s } = archivingChapter;
      for (const p of m.kind === 'file' ? [m.path] : m.sections.map((x) => x.path)) await saveNow(p);
      const book = slugify(m.title) || 'manuscript';
      const free = (stem: string) => freePath((p) => fs.exists(p), `${story!.root}/archive/${stem}.md`);
      if (m.kind === 'folder') {
        const name = s.path.slice(s.path.lastIndexOf('/') + 1).replace(/\.md$/i, '');
        await fs.move(s.path, await free(`${book}/${name}`));
        if (nav.panes.includes(s.path)) nav.close(s.path);
      } else {
        const { cards, i } = await cardOf(m, s);
        const text = await fs.readText(m.path);
        const from = cards[i].offset ?? 0;
        const to = cards[i + 1]?.offset ?? text.length;
        await fs.writeText(await free(`${book}/${slugify(s.title) || 'chapter'}`), text.slice(from, to).trimEnd() + '\n');
        await fs.writeText(m.path, (text.slice(0, from) + text.slice(to)).replace(/\n{3,}$/, '\n'));
      }
      archivingChapter = null;
      await refresh();
    } catch (e) {
      problem = errorText(e);
    } finally {
      busy = false;
    }
  }

  /** The chapter a page stands for, when the page is a chapter's own file. */
  function chapterAt(id: string): { m: Manuscript; s: Section } | null {
    for (const m of story?.manuscripts ?? []) {
      if (m.kind !== 'folder') continue;
      const s = m.sections.find((x) => x.path === id);
      if (s) return { m, s };
    }
    return null;
  }
  /** Renames a chapter from its own page, where its title is typed over. */
  async function retitleChapter(id: string, title: string): Promise<string | null> {
    const at = chapterAt(id);
    if (!at) return null;
    try {
      await saveNow(at.s.path);
      const { source, i } = await cardOf(at.m, at.s);
      await source.rename(i, title.replace(/\s+/g, ' ').trim());
      await refresh();
      return null;
    } catch (e) {
      return errorText(e);
    }
  }

  let renaming = $state<{ m: Manuscript; s: Section } | null>(null);
  let chapterName = $state('');
  async function renameChapter() {
    if (!renaming || !chapterName.trim()) return;
    busy = true;
    problem = '';
    try {
      const { m, s } = renaming;
      await saveNow(s.path);
      const { source, i } = await cardOf(m, s);
      await source.rename(i, chapterName.trim().replace(/\s+/g, ' '));
      await refresh();
      renaming = null;
    } catch (e) {
      problem = errorText(e);
    } finally {
      busy = false;
    }
  }

  // A wiki entry started from a name selected in the writing (Cerys, October 25). It
  // opens beside the pane the name was selected in.
  let makingEntry = $state<{ name: string; after: number } | null>(null);
  let freshEntry = $state<string | null>(null);
  async function makeEntry(name: string, folder: string): Promise<string | null> {
    try {
      const path = await createEntry(fs, name, folder);
      await rebuild();
      freshEntry = path;
      nav.open(path, makingEntry?.after);
      makingEntry = null;
      return null;
    } catch (e) {
      return errorText(e);
    }
  }

  // Starting a manuscript, a note, or a series in the place the sidebar shows (Cerys, October 26).
  type Kind = 'manuscript' | 'note' | 'series';
  let creating = $state<{ kind: Kind; place: Place } | null>(null);
  let newName = $state('');
  let seriesName = $state('');
  let busy = $state(false);
  const NEW_TITLES: Record<Kind, string> = { manuscript: 'New manuscript', note: 'New note', series: 'New series' };
  const NEW_HINTS: Record<Kind, string> = {
    manuscript: 'A manuscript has a title page and chapters.',
    note: 'A note is a single page, for ideas, working notes, and short stories.',
    series: 'A series starts with its first book. The series board opens beside it.',
  };
  const PLACE_NAMES: Record<Place, string> = { desk: 'on the desk', drawer: 'in the drawer', shelf: 'on the shelf' };

  async function create() {
    if (!slugify(newName) || !creating) return;
    if (creating.kind === 'series' && !seriesName.trim()) return;
    busy = true;
    problem = '';
    try {
      const dir = placeFolder(storiesDir, creating.place);
      if (creating.kind === 'note') {
        const path = await newNote(fs, dir, newName);
        await refresh();
        fresh = path;
        nav.open(path);
      } else if (creating.kind === 'manuscript') {
        // A manuscript is a folder with its title page and a first chapter, ready for writing.
        const made = await newManuscript(fs, dir, newName, defaults);
        await refresh();
        fresh = made.chapter;
        nav.open(made.chapter);
      } else {
        await newManuscript(fs, dir, newName, defaults, { name: seriesName, number: 1 });
        await refresh();
        nav.openIn('boards', SERIES + seriesName.trim());
      }
      creating = null;
      newName = '';
      seriesName = '';
    } catch (e) {
      problem = errorText(e);
    } finally {
      busy = false;
    }
  }

  // Making a note into a manuscript is its own step, and shows what will change first.
  let making = $state<{ note: Manuscript; title: string; subtitle: string; series: string; author: string; chapters: string[]; front: string[]; back: string[] } | null>(null);
  /** A form is open, which shows what went wrong itself. */
  const asking = $derived(!!(settling || joining || leaving || renaming || archivingChapter || creating || making));
  async function startMaking(note: Manuscript) {
    problem = '';
    try {
      await saveNow(note.path);
      const { title, files } = fileToFolder(await fs.readText(note.path), note.path.split('/').pop()!);
      const page = readTitlePage(files['book.md'], title);
      const titles = (prefix: string) =>
        Object.keys(files)
          .filter((k) => k !== 'book.md' && (prefix ? k.startsWith(prefix) : !k.includes('/')))
          .sort()
          .map((k) => /^#\s+(.+)$/m.exec(files[k])?.[1] ?? k);
      making = { note, title, subtitle: page.subtitle, series: seriesLine(page), author: page.author, chapters: titles(''), front: titles('front/'), back: titles('back/') };
    } catch (e) {
      problem = errorText(e);
    }
  }
  async function makeManuscript() {
    if (!making || !story) return;
    busy = true;
    problem = '';
    try {
      const { note } = making;
      const folder = await makeFolder(fs, note.path, note.path.slice(0, note.path.lastIndexOf('/')), story.root);
      await refresh();
      nav.replace(note.path, `${folder}/book.md`);
      making = null;
    } catch (e) {
      problem = errorText(e);
    } finally {
      busy = false;
    }
  }
</script>

<div class="story">
    {#if !ui.full}
    <StorySidebar
      {fs}
      {story}
      {activity}
      open={row}
      {cursor}
      onOpen={openPiece}
      onAddChapter={addChapter}
      onMoveTo={moveTo}
      onWindow={toWindow}
      onMoveChapter={moveChapter}
      onRenameChapter={(m, s) => {
        const ask = () => {
          renaming = { m, s };
          chapterName = s.title;
          problem = '';
        };
        // A chapter with a page of its own is renamed by typing over its title there.
        if (m.kind !== 'folder') return ask();
        openPiece(s.path, s.offset, s.title);
        titleFocus.request(s.path, ask);
      }}
      onArchiveChapter={(m, s) => {
        archivingChapter = { m, s };
        problem = '';
      }}
      onChapterOut={chapterOut}
      onChapterTo={askManuscript}
      onNoteInto={(note) => askManuscript(note, null)}
      onJoinSeries={askSeries}
      onLeaveSeries={askLeave}
      problem={asking || !row.length ? '' : problem}
      onMoved={followed}
      onNew={(kind, place) => {
        creating = { kind, place };
        problem = '';
      }}
      onMakeManuscript={startMaking}
      onSeries={(name) => nav.openIn('boards', SERIES + name)}
      onVault={() => nav.open(VAULT)}
      vaultOpen={nav.panes.includes(VAULT)} />
    {/if}
    {#if row.length}
      <Panes {nav} ids={row} {label} onWindow={toWindow} {hasBeats} canWindow={(id) => id !== VAULT}>
        {#snippet pane(id, i, next, full)}
          {#if id === VAULT && ui.world}
            <VaultPane world={ui.world.path} worldName={ui.world.name} {index} {daily} worlds={journal ? otherWorlds : []} onOpen={(target) => nav.open(target, i)} />
          {:else if id.startsWith(SERIES)}
            <SeriesPane
              {fs}
              root={storiesDir}
              series={id.slice(SERIES.length)}
              {index}
              books={(story?.manuscripts ?? []).filter((m) => m.series === id.slice(SERIES.length)).length}
              words={(story?.manuscripts ?? []).filter((m) => m.series === id.slice(SERIES.length)).reduce((n, m) => n + m.words, 0)}
              onOpenEntry={(entry) => nav.open(entry, i)}
              onOpenBook={(book) => nav.open(book, i)}
              onChanged={refresh} />
          {:else if index.get(id)}
            <EntryView
              {index}
              {fs}
              {id}
              {view}
              {next}
              fresh={freshEntry === id}
              onOpen={(target) => nav.open(target, i)}
              onMakeEntry={(name) => (makingEntry = { name, after: i })}
              onMoved={async (from, to) => {
                await rebuild();
                nav.replace(from, to);
              }}
              onWindow={() => toWindow(id)} />
          {:else}
            <ManuscriptPane
              {fs}
              {index}
              {story}
              {id}
              {next}
              fresh={fresh === id}
              jump={jump?.path === id ? jump : null}
              onOpen={(target) => nav.open(target, i)}
              onCursor={(pos) => (cursor = { path: id, pos })}
              drafting={full}
              onMoveTo={moveTo}
              onOpenPiece={openPiece}
              onMakeEntry={(name) => (makingEntry = { name, after: i })}
              onMoved={followed}
              onWindow={() => toWindow(id)}
              onSeries={(name) => nav.openIn('boards', SERIES + name)}
              onMakeManuscript={startMaking}
              onChapterRename={chapterAt(id) ? (title) => retitleChapter(id, title) : undefined}
              onChapterArchive={chapterAt(id) ? () => ((archivingChapter = chapterAt(id)), (problem = '')) : undefined}
              {defaults}
              onDefaults={readDefaults} />
          {/if}
        {/snippet}
      </Panes>
    {:else}
      <main class="home sheet">
        <h1>Story</h1>
        {#if story?.missing}
          <p class="problem" role="alert">
            The stories folder is missing. This world's <code>world.md</code> says its stories live in a folder called “{storiesDir}”, and there is no
            folder by that name. If it was renamed, renaming it back brings everything back, or a new empty one can start here.
          </p>
          <button type="button" class="make" onclick={async () => (await fs.createDir(`${storiesDir}/ideas`), await fs.createDir(`${storiesDir}/finished`), refresh())}>
            Make a new stories folder
          </button>
        {:else}
          {#if lately.length}
            <!-- Story's home answers what was being written (Cerys, October 31): the pieces
                 touched most recently, each a click away from where it was left. -->
            <h2 class="label">Lately</h2>
            <div class="lately">
              {#each lately as m (m.path)}
                <button type="button" class="piece" onclick={() => openPiece(m.kind === 'file' ? m.path : (m.book ?? m.sections[0]?.path ?? m.path))}>
                  <span class="piece-title">{m.title}</span>
                  <span class="piece-about">{[m.series ? `${m.seriesWord} ${m.number ?? ''}`.trim() + ` of ${m.series}` : m.kind === 'file' ? 'Note' : 'Manuscript', HOME_PLACES[m.place], m.words ? `${m.words.toLocaleString()} words` : ''].filter(Boolean).join(' · ')}</span>
                  <span class="piece-when">{whenEdited(m.modified)}</span>
                </button>
              {/each}
            </div>
          {:else}
            <p>The desk holds what you are writing, the drawer what you might write, and the shelf what is finished. Names in your writing open their wiki entries beside it.</p>
          {/if}
          <!-- The home offers the next step, and not only an account of the module (the design pass, November 15). -->
          <div class="starts">
            <button type="button" class="make" onclick={() => ((creating = { kind: 'manuscript', place: 'desk' }), (problem = ''))}>+ New manuscript</button>
            <button type="button" class="start" onclick={() => ((creating = { kind: 'note', place: 'desk' }), (problem = ''))}>+ New note</button>
          </div>
        {/if}
        {#if activity}
          <h2 class="label">Writing, the last year</h2>
          <div class="year"><Heatmap {activity} weeks={53} months /></div>
        {/if}
        {#if problem}<p class="problem" role="alert">{problem}</p>{/if}
      </main>
    {/if}
  </div>

{#if makingEntry}
  <CreateDialog {index} kind="entry" startFolder={likelyCategory(index)} startName={makingEntry.name} onCreate={makeEntry} onCancel={() => (makingEntry = null)} />
{/if}

{#if settling}
  <Dialog title={settling.s ? 'Move to another manuscript' : 'Move into a manuscript'} action="Move" ready={!!chosenHome} {busy} {problem} onSubmit={settle} onCancel={() => (settling = null)}>
    <label for="story-settle" class="label">Move {settling.s?.title ?? settling.m.title} to</label>
    <!-- svelte-ignore a11y_autofocus -->
    <select id="story-settle" bind:value={settleIn} autofocus>
      {#each ['desk', 'drawer', 'shelf'] as const as place}
        {@const here = homes.filter((x) => x.place === place)}
        {#if here.length}
          <optgroup label={HOME_PLACES[place]}>
            {#each here as x (x.path)}<option value={x.path}>{x.title}</option>{/each}
          </optgroup>
        {/if}
      {/each}
    </select>
    {#if chosenHome}
      <p class="hint">
        It becomes the last {chosenHome.partWord.toLowerCase()} of {chosenHome.title}{endsInEpilogue(chosenHome.sections) ? ', before the epilogue' : ''}. The text stays as it is.{#if !settling.s && settling.m.series}
          It leaves {settling.m.series}, because the manuscript is what belongs to a series.{/if}{#if settling.s && settling.m.sections.length === 1}
          {settling.m.title} keeps its title page, with nothing in it.{/if}
      </p>
    {/if}
  </Dialog>
{/if}

{#if joining}
  <Dialog title="Add to a series" action="Add" ready={!!joinTo} {busy} {problem} onSubmit={join} onCancel={() => (joining = null)}>
    <label for="story-join" class="label">Series</label>
    <!-- svelte-ignore a11y_autofocus -->
    <select id="story-join" bind:value={joinName} autofocus={!!allSeries.length}>
      {#each allSeries as name (name)}<option value={name}>{name}</option>{/each}
      <option value={NEW_SERIES}>A new series…</option>
    </select>
    {#if joinName === NEW_SERIES}
      <label for="story-join-new" class="label">The new series' name</label>
      <!-- svelte-ignore a11y_autofocus -->
      <input id="story-join-new" type="text" bind:value={joinNew} autofocus autocomplete="off" />
    {/if}
    {#if joinTo}<p class="hint">{joining.title} becomes {seriesLine(nextPlace(story?.manuscripts ?? [], joinTo)).replace(/^The /, 'the ')}. {joining.kind === 'file' ? 'The page stays' : 'Its files stay'} where {joining.kind === 'file' ? 'it is' : 'they are'}.</p>{/if}
  </Dialog>
{/if}

{#if leaving}
  <Dialog
    title="Take out of the series"
    action="Take it out"
    ready
    {busy}
    {problem}
    onSubmit={async () => {
      busy = true;
      const done = await leave(leaving!);
      busy = false;
      if (done) leaving = null;
    }}
    onCancel={() => (leaving = null)}>
    <p class="hint">{leaving.title} is the only one in {leaving.series}, so the series goes when it leaves. The threads on the series board are kept, and come back if something joins a series by that name again.</p>
  </Dialog>
{/if}

{#if renaming}
  <Dialog title="Rename chapter" action="Rename" ready={!!chapterName.trim()} {busy} {problem} onSubmit={renameChapter} onCancel={() => (renaming = null)}>
    <label for="story-chapter-name" class="label">Chapter title</label>
    <!-- svelte-ignore a11y_autofocus -->
    <input id="story-chapter-name" type="text" bind:value={chapterName} autofocus autocomplete="off" />
  </Dialog>
{/if}

{#if archivingChapter}
  <Dialog title="Archive this {archivingChapter.m.partWord.toLowerCase()}" action="Archive" ready {busy} {problem} onSubmit={archiveChapter} onCancel={() => (archivingChapter = null)}>
    <p class="hint">
      “{archivingChapter.s.title}” leaves {archivingChapter.m.title} and moves to the stories' archive folder{archivingChapter.m.kind === 'file' ? ', as a file of its own holding the text from its heading to the next' : ''}. Nothing is deleted, so it can be put back.
    </p>
  </Dialog>
{/if}
{#if creating}
  <Dialog
    title={NEW_TITLES[creating.kind]}
    action="Create"
    ready={!!slugify(newName) && (creating.kind !== 'series' || !!seriesName.trim())}
    {busy}
    {problem}
    onSubmit={create}
    onCancel={() => (creating = null)}>
    {#if creating.kind === 'series'}
      <label for="story-series-name" class="label">Series</label>
      <!-- svelte-ignore a11y_autofocus -->
      <input id="story-series-name" type="text" bind:value={seriesName} autofocus autocomplete="off" />
      <label for="story-new-name" class="label">The first book's title</label>
      <input id="story-new-name" type="text" bind:value={newName} autocomplete="off" />
    {:else}
      <label for="story-new-name" class="label">Title</label>
      <!-- svelte-ignore a11y_autofocus -->
      <input id="story-new-name" type="text" bind:value={newName} autofocus autocomplete="off" />
    {/if}
    <p class="hint">{NEW_HINTS[creating.kind]} It goes {PLACE_NAMES[creating.place]}.</p>
  </Dialog>
{/if}

{#if making}
  <Dialog title="Make it a manuscript" action="Make it a manuscript" ready {busy} {problem} onSubmit={makeManuscript} onCancel={() => (making = null)}>
    <p class="hint">“{making.note.title}” becomes a manuscript folder with a title page and a file for each chapter. The note itself is kept in the archive.</p>
    <dl class="preview">
      <dt>Title</dt>
      <dd>{making.title}</dd>
      {#if making.subtitle}<dt>Subtitle</dt><dd>{making.subtitle}</dd>{/if}
      {#if making.series}<dt>Series</dt><dd>{making.series}</dd>{/if}
      {#if making.author}<dt>Author</dt><dd>{making.author}</dd>{/if}
      <dt>{making.chapters.length === 1 ? 'Chapter' : `${making.chapters.length} chapters`}</dt>
      <dd>{making.chapters.join(', ')}</dd>
      {#if making.front.length}<dt>Before the story</dt><dd>{making.front.join(', ')}</dd>{/if}
      {#if making.back.length}<dt>After the story</dt><dd>{making.back.join(', ')}</dd>{/if}
    </dl>
  </Dialog>
{/if}

<style>
  .preview {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: 6px 14px;
    margin: 12px 0 0;
    font-size: calc(14px * var(--type));
  }
  .preview dt {
    font-family: var(--font-label);
    font-size: calc(11px * var(--type));
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--muted);
    padding-top: 2px;
  }
  .preview dd {
    margin: 0;
    color: var(--text);
  }
  .story {
    flex: 1;
    display: flex;
    min-height: 0;
  }
  .home {
    flex: 1;
    padding: 36px 48px;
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
    max-width: 520px;
    font-size: var(--prose-size);
    line-height: 1.6;
    color: var(--text-soft);
  }
  .home h2 {
    margin: 36px 0 12px;
    font-size: calc(11px * var(--type));
    font-weight: 400;
  }
  .year {
    overflow-x: auto;
    padding-bottom: 4px;
  }
  .problem {
    color: var(--danger) !important;
  }
  .starts {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    margin: 18px 0 6px;
  }
  .start {
    font-size: calc(14px * var(--type));
    color: var(--text);
    background: var(--well, var(--surface));
    border: 1px solid var(--edge);
    padding: 10px 16px;
    min-height: 44px;
  }
  .make {
    font-size: calc(14px * var(--type));
    font-weight: 700;
    color: var(--accent-ink);
    background: var(--accent);
    border: 0;
    padding: 10px 16px;
    min-height: 44px;
  }
  .lately {
    display: flex;
    flex-direction: column;
    gap: 2px;
    max-width: 760px;
    margin-bottom: 28px;
  }
  .piece {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-areas: 'title when' 'about when';
    align-items: baseline;
    gap: 2px 16px;
    text-align: left;
    padding: 10px 14px;
    color: var(--text);
    background: none;
    border: 0;
    border-radius: var(--round);
  }
  .piece:hover {
    background: var(--surface);
  }
  .piece-title {
    grid-area: title;
    font-family: var(--font-display);
    font-size: calc(24px * var(--type));
    line-height: 1.1;
    color: var(--title);
  }
  .piece-about {
    grid-area: about;
    font-size: calc(13px * var(--type));
    color: var(--muted);
  }
  .piece-when {
    grid-area: when;
    font-family: var(--font-label);
    font-size: calc(11px * var(--type));
    color: var(--muted);
    white-space: nowrap;
  }
</style>
