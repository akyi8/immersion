<script lang="ts">
  import { keep as remember, kept as remembered } from '../../lib/prefs';
  import { counted } from '../../lib/story/book';
  import { titleFocus } from '../../lib/retitle';
  import { tick } from 'svelte';
  import type { Manuscript, Place, Section, StoryIndex } from '../../lib/story/index';
  import type { Activity } from '../../lib/story/activity';
  import type { WorldFs } from '../../lib/fs/types';
  import { pathItems } from '../../lib/copyPath.svelte';
  import { contextMenu, type MenuEntry } from '../../lib/contextMenu.svelte';
  import { groupsOf } from '../../lib/story/groups';
  import PieceActions from './PieceActions.svelte';

  /**
   * The shelf, the desk, and the drawer (Cerys, October 25), as three tabs over the same
   * kind of tree. The desk holds what is being worked on, the drawer what might be worked
   * on later, and the shelf what is finished. Each tab lists manuscripts, which fold to
   * their chapters, and notes, which are single pages. The books of a series gather under
   * the series' name, which opens its board (Cerys, October 26). Series come first, then
   * the manuscripts in none, then the notes in none, under a quiet heading each when the
   * tab holds more than one kind (Mike, December 22, 2026).
   */
  let {
    fs,
    story,
    activity,
    open,
    cursor,
    onOpen,
    onNew,
    onAddChapter,
    onMoveTo,
    onWindow,
    onMoveChapter,
    onRenameChapter,
    onArchiveChapter,
    onChapterOut,
    onChapterTo,
    onNoteInto,
    onJoinSeries,
    onLeaveSeries,
    problem = '',
    onMoved,
    onMakeManuscript,
    onSeries,
    onVault,
    vaultOpen = false,
  }: {
    fs: WorldFs;
    story: StoryIndex | null;
    activity: Activity | null;
    /** What is open in the Story module's panes. */
    open: string[];
    cursor: { path: string; pos: number } | null;
    onOpen: (path: string, offset?: number | null, title?: string) => void;
    onNew: (kind: 'manuscript' | 'note' | 'series', place: Place) => void;
    onAddChapter: (m: Manuscript) => void;
    /** Moves a manuscript to the desk, the drawer, or the shelf. */
    onMoveTo: (m: Manuscript, place: Place) => void;
    /** Opens a page in a reading window of its own. */
    onWindow: (path: string) => void;
    /** Moves a chapter one place earlier (-1) or later (1) in its manuscript. */
    /** Moves a chapter by `by` places: -1 is up one, and a drag moves it as far as it is dropped. */
    onMoveChapter: (m: Manuscript, s: Section, by: number) => void;
    onRenameChapter: (m: Manuscript, s: Section) => void;
    onArchiveChapter: (m: Manuscript, s: Section) => void;
    /** Moves a chapter out of its manuscript, to a note in the same place. */
    onChapterOut: (m: Manuscript, s: Section) => void;
    /** Asks which manuscript a chapter moves to. */
    onChapterTo: (m: Manuscript, s: Section) => void;
    /** Asks which manuscript a note becomes the last chapter of. */
    onNoteInto: (note: Manuscript) => void;
    /** Asks which series a manuscript or a note joins. */
    onJoinSeries: (m: Manuscript) => void;
    /** Takes a manuscript or a note out of its series. */
    onLeaveSeries: (m: Manuscript) => void;
    /** What went wrong with the last thing a menu here did, or ''. */
    problem?: string;
    /** Called after a piece moves, with its new path, or null once archived. */
    onMoved: (from: string, to: string | null) => void;
    /** Starts making a note into a manuscript. */
    onMakeManuscript: (note: Manuscript) => void;
    /** Opens a series' board. */
    onSeries: (name: string) => void;
    /** Opens the world's vault. */
    onVault: () => void;
    vaultOpen?: boolean;
  } = $props();

  const TABS: [Place, string][] = [
    // In the order a piece lives (Cerys, October 31): an idea in the drawer, work on the desk, finished on the shelf.
    ['drawer', 'Drawer'],
    ['desk', 'Desk'],
    ['shelf', 'Shelf'],
  ];
  const PLACE_NAMES: Record<Place, string> = { desk: 'the desk', drawer: 'the drawer', shelf: 'the shelf' };


  let tab = $state<Place>(remembered<Place>('immersion.storyTab', 'desk'));
  function setTab(t: Place) {
    tab = t;
    remember('immersion.storyTab', t);
  }

  const shown = $derived((story?.manuscripts ?? []).filter((m) => m.place === tab));

  /** What the tab lists: its series, then its manuscripts, then its notes. */
  const groups = $derived(groupsOf(shown));
  /** The manuscripts something can move into, wherever they sit. */
  const manuscripts = $derived((story?.manuscripts ?? []).filter((m) => m.kind === 'folder'));

  function seriesOpen(books: Manuscript[]): boolean {
    return books.some(isOpen);
  }
  function seriesUnfolded(name: string, books: Manuscript[]): boolean {
    return folds[`series:${name}`] ?? true;
  }
  function foldSeries(name: string, value: boolean) {
    folds = { ...folds, [`series:${name}`]: value };
    remember('immersion.binderFolds', folds);
  }
  function seriesMenu(event: MouseEvent, name: string) {
    const open = seriesUnfolded(name, []);
    contextMenu.show(event, [
      { label: 'Open the board', run: () => onSeries(name) },
      { label: open ? 'Fold' : 'Unfold', run: () => foldSeries(name, !open) },
    ]);
  }

  function newMenu(event: MouseEvent) {
    contextMenu.show(event, [
      { label: 'Manuscript', run: () => onNew('manuscript', tab) },
      { label: 'Note', run: () => onNew('note', tab) },
      { label: 'Series', run: () => onNew('series', tab) },
    ]);
  }
  const counts = $derived(Object.fromEntries(TABS.map(([p]) => [p, (story?.manuscripts ?? []).filter((m) => m.place === p).length])) as Record<Place, number>);

  // Which manuscripts the writer folded or unfolded. Without a choice, a manuscript is
  // unfolded while it is open, or when it is the only one on the desk.
  let folds = $state<Record<string, boolean>>(remembered('immersion.binderFolds', {}));
  function unfolded(m: Manuscript): boolean {
    return folds[m.path] ?? (isOpen(m) || (m.place === 'desk' && counts.desk === 1));
  }
  function fold(m: Manuscript, value: boolean) {
    folds = { ...folds, [m.path]: value };
    remember('immersion.binderFolds', folds);
  }

  function isOpen(m: Manuscript): boolean {
    return open.includes(m.path) || (!!m.book && open.includes(m.book)) || [...m.front, ...m.sections, ...m.back].some((s) => open.includes(s.path));
  }

  /** The chapter or scene the cursor is in, so the tree can mark it. */
  function here(m: Manuscript): string | number {
    if (!cursor) return -1;
    if (m.kind === 'folder') return cursor.path;
    if (cursor.path !== m.path) return -1;
    let found = -1;
    m.sections.forEach((s, i) => {
      if (s.offset !== null && s.offset <= cursor!.pos) found = i;
    });
    return found;
  }

  function openManuscript(m: Manuscript) {
    onOpen(m.kind === 'file' ? m.path : (m.book ?? m.sections[0]?.path ?? m.front[0]?.path ?? m.path));
  }

  // One set of rename and archive forms, aimed at whatever was right-clicked.
  let actions: PieceActions | undefined = $state();
  let target = $state<{ path: string; title: string } | null>(null);
  async function act(what: 'rename' | 'archive', m: Manuscript) {
    target = { path: m.path, title: m.title };
    await tick();
    actions?.start(what);
  }

  /** Where a row's ⋯ button opens its menu: just under the button. */
  function under(event: MouseEvent): { x: number; y: number } {
    const r = (event.currentTarget as HTMLElement).getBoundingClientRect();
    return { x: r.left, y: r.bottom + 4 };
  }

  function manuscriptMenu(event: MouseEvent, m: Manuscript, at?: { x: number; y: number }) {
    const items: MenuEntry[] = [
      { label: 'Open', run: () => openManuscript(m) },
      { label: 'Open in a new window', run: () => onWindow(m.kind === 'file' ? m.path : (m.book ?? m.sections[0]?.path ?? m.path)) },
    ];
    if (m.kind === 'folder') {
      items.push({ label: unfolded(m) ? 'Fold' : 'Unfold', run: () => fold(m, !unfolded(m)) }, { label: `New ${m.partWord.toLowerCase()}`, run: () => onAddChapter(m) });
    } else items.push({ label: 'Make it a manuscript…', run: () => onMakeManuscript(m) });
    if (m.series) items.push({ label: 'Open the series board', run: () => onSeries(m.series!) });
    items.push('separator');
    for (const [p] of TABS) if (p !== m.place) items.push({ label: `Move to ${PLACE_NAMES[p]}`, run: () => onMoveTo(m, p) });
    if (m.kind === 'file' && manuscripts.length) items.push({ label: 'Move into a manuscript…', run: () => onNoteInto(m) });
    items.push(m.series ? { label: 'Take out of the series', run: () => onLeaveSeries(m) } : { label: 'Add to a series…', run: () => onJoinSeries(m) });
    items.push('separator', 
      // A piece in one file is renamed by typing over its page's title. A manuscript in a
      // folder opens on a title page, which shows no title of its own, so it asks in a form.
      { label: 'Rename', run: () => (m.kind === 'file' ? (openManuscript(m), titleFocus.request(m.path, () => void act('rename', m))) : void act('rename', m)) },
      { label: 'Archive', run: () => act('archive', m) },
      ...pathItems(fs, m.path),
    );
    contextMenu.show(event, items, at);
  }

  /** The chapters a section can trade places with. */
  function chapters(m: Manuscript): Section[] {
    return m.kind === 'folder' ? m.sections : m.sections.filter((s) => s.depth === 2);
  }

  function sectionMenu(event: MouseEvent, m: Manuscript, s: Section, where?: { x: number; y: number }) {
    const list = chapters(m);
    const at = list.indexOf(s);
    const items: MenuEntry[] = [
      { label: 'Open', run: () => onOpen(s.path, s.offset, s.title) },
      { label: 'Open in a new window', run: () => onWindow(s.path) },
    ];
    // Only what this row can do is offered, so nothing sits greyed out without a reason.
    if (at >= 0) {
      items.push('separator');
      if (at > 0) items.push({ label: 'Move up', run: () => onMoveChapter(m, s, -1) });
      if (at < list.length - 1) items.push({ label: 'Move down', run: () => onMoveChapter(m, s, 1) });
      items.push({ label: 'Rename', run: () => onRenameChapter(m, s) });
      if (m.kind === 'folder') {
        items.push('separator', { label: 'Move out to its own page', run: () => onChapterOut(m, s) });
        if (manuscripts.length > 1) items.push({ label: 'Move to another manuscript…', run: () => onChapterTo(m, s) });
      }
      items.push('separator');
      items.push({ label: 'Archive', run: () => onArchiveChapter(m, s) });
    }
    items.push(...pathItems(fs, s.path));
    contextMenu.show(event, items, where);
  }

  // Dragging a chapter onto another chapter of the same manuscript puts it in that
  // chapter's place (Mike, December 13, 2026), the same move as Move up and Move down.
  let dragging = $state<{ m: Manuscript; s: Section } | null>(null);
  let dropOn = $state<string | null>(null);
  const canDrop = (m: Manuscript, s: Section) => !!dragging && dragging.m.path === m.path && dragging.s !== s && chapters(m).includes(s);
  function dropChapter(m: Manuscript, s: Section) {
    const d = dragging;
    dragging = null;
    dropOn = null;
    if (!d || d.m.path !== m.path) return;
    const list = chapters(m);
    const from = list.indexOf(d.s);
    const to = list.indexOf(s);
    if (from >= 0 && to >= 0 && from !== to) onMoveChapter(m, d.s, to - from);
  }

  function count(n: number): string {
    return n >= 1000 ? `${(n / 1000).toFixed(n >= 10_000 ? 0 : 1)}k` : String(n);
  }
</script>

<!-- Every row shows its menu as a ⋯ on hover or focus, the same menu a right-click opens
     (review, November 10), so nothing a row can do is hidden from someone who never right-clicks. -->
{#snippet more(name: string, open: (e: MouseEvent) => void)}
  <button type="button" class="more" aria-label="More for {name}" aria-haspopup="menu" title="More" onclick={open}>
    <svg width="14" height="4" viewBox="0 0 14 4" aria-hidden="true"><circle cx="2" cy="2" r="1.4" fill="currentColor" /><circle cx="7" cy="2" r="1.4" fill="currentColor" /><circle cx="12" cy="2" r="1.4" fill="currentColor" /></svg>
  </button>
{/snippet}

{#snippet manuscript(m: Manuscript)}
  {@const at = here(m)}
  {@const unfold = m.kind === 'folder' && unfolded(m)}
  <div class="manuscript-row" class:current={isOpen(m)} class:note={m.kind === 'file'} oncontextmenu={(e) => manuscriptMenu(e, m)} role="presentation">
    {#if m.kind === 'folder'}
      <button type="button" class="fold" aria-label="{unfold ? 'Fold' : 'Unfold'} {m.title}" aria-expanded={unfold} onclick={() => fold(m, !unfold)}>
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" class:down={unfold}><path d="M3 1.5 L7 5 L3 8.5" fill="none" stroke="currentColor" stroke-width="1.6" /></svg>
      </button>
    {:else}
      <span class="fold" aria-hidden="true"></span>
    {/if}
    <button type="button" class="manuscript" onclick={() => openManuscript(m)}>
      <span class="piece-name">
        <!-- A book for a manuscript, a page for a note (Cerys, October 31). -->
        {#if m.kind === 'folder'}
          <svg class="kind" width="12" height="12" viewBox="0 0 12 12" aria-label="Manuscript"><path d="M2 2.2 Q4.2 1.4 6 2.6 Q7.8 1.4 10 2.2 V10 Q7.8 9.2 6 10.4 Q4.2 9.2 2 10 Z M6 2.6 V10.4" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round" /></svg>
        {:else}
          <svg class="kind" width="12" height="12" viewBox="0 0 12 12" aria-label="Note"><path d="M3 1.5 H7.5 L9.5 3.5 V10.5 H3 Z M7.5 1.5 V3.5 H9.5 M4.6 6 H7.9 M4.6 8 H7.9" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round" /></svg>
        {/if}
        {#if m.series && m.number}<span class="number">{m.number}</span>{/if}{m.title}
      </span><span class="n">{count(m.words)}</span>
    </button>
    {@render more(m.title, (e) => manuscriptMenu(e, m, under(e)))}
  </div>
  {#if unfold}
    <div class="sections">
      {#each m.front as s}
        <button type="button" class="section matter" class:here={at === s.path} onclick={() => onOpen(s.path, null, s.title)} oncontextmenu={(e) => sectionMenu(e, m, s)}>
          <span>{s.title}</span>
        </button>
      {/each}
      {#each m.sections as s, i}
        {#if s.part && s.part !== m.sections[i - 1]?.part}
          <div class="part">{s.part}</div>
        {/if}
        {@const movable = chapters(m).includes(s)}
        <div
          class="section-row"
          class:here={at === i || at === s.path}
          class:drop-up={dropOn === s.path + '#' + s.offset && chapters(m).indexOf(s) < chapters(m).indexOf(dragging?.s as Section)}
          class:drop-down={dropOn === s.path + '#' + s.offset && chapters(m).indexOf(s) > chapters(m).indexOf(dragging?.s as Section)}
          role="presentation"
          draggable={movable}
          ondragstart={(e) => {
            dragging = { m, s };
            e.dataTransfer?.setData('text/plain', s.title);
            if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
          }}
          ondragend={() => ((dragging = null), (dropOn = null))}
          ondragover={(e) => {
            if (!canDrop(m, s)) return;
            e.preventDefault();
            dropOn = s.path + '#' + s.offset;
          }}
          ondragleave={() => dropOn === s.path + '#' + s.offset && (dropOn = null)}
          ondrop={(e) => {
            e.preventDefault();
            dropChapter(m, s);
          }}>
          <button
            type="button"
            class="section depth-{s.depth}"
            class:here={at === i || at === s.path}
            onclick={() => onOpen(s.path, s.offset, s.title)}
            oncontextmenu={(e) => sectionMenu(e, m, s)}>
            <span>{s.title}</span><span class="n">{count(s.words)}</span>
          </button>
          {@render more(s.title, (e) => sectionMenu(e, m, s, under(e)))}
        </div>
      {/each}
      {#each m.back as s}
        <button type="button" class="section matter" class:here={at === s.path} onclick={() => onOpen(s.path, null, s.title)} oncontextmenu={(e) => sectionMenu(e, m, s)}>
          <span>{s.title}</span>
        </button>
      {/each}
      <button type="button" class="section new-chapter" onclick={() => onAddChapter(m)}>+ New {m.partWord.toLowerCase()}</button>
    </div>
  {/if}
{/snippet}

<nav class="sidebar" aria-label="Shelf, desk, and drawer">
  <div class="tabs" role="tablist" aria-label="Places">
    {#each TABS as [p, label]}
      <button type="button" role="tab" aria-selected={tab === p} class:on={tab === p} onclick={() => setTab(p)}>
        {label}{#if counts[p]}<span class="count">{counts[p]}</span>{/if}
      </button>
    {/each}
  </div>

  <div class="tree" role="tabpanel">
    <div class="head">
      <button type="button" class="vault" class:on={vaultOpen} onclick={onVault} title="This world's locked stories">
        <svg width="12" height="13" viewBox="0 0 12 13" aria-hidden="true"><rect x="1.5" y="5.5" width="9" height="6.5" fill="none" stroke="currentColor" stroke-width="1.4" /><path d="M3.5 5.5 V3.8 A2.5 2.5 0 0 1 8.5 3.8 V5.5" fill="none" stroke="currentColor" stroke-width="1.4" /></svg>
        Vault
      </button>
      <button type="button" class="add" aria-haspopup="menu" onclick={newMenu}>+ New</button>
    </div>
    {#if problem}<p class="problem" role="alert">{problem}</p>{/if}
    {#each groups as group (group.label)}
      {#if groups.length > 1}<h2 class="label group">{group.label}</h2>{/if}
      {#each group.rows as row (row.kind === 'series' ? `series:${row.name}` : row.m.path)}
        {#if row.kind === 'series'}
          {@const unfold = seriesUnfolded(row.name, row.books)}
          <div class="manuscript-row series-row" class:current={seriesOpen(row.books)} oncontextmenu={(e) => seriesMenu(e, row.name)} role="presentation">
            <button type="button" class="fold" aria-label="{unfold ? 'Fold' : 'Unfold'} {row.name}" aria-expanded={unfold} onclick={() => foldSeries(row.name, !unfold)}>
              <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" class:down={unfold}><path d="M3 1.5 L7 5 L3 8.5" fill="none" stroke="currentColor" stroke-width="1.6" /></svg>
            </button>
            <button type="button" class="manuscript series" title="Open the {row.name} board" onclick={() => onSeries(row.name)}>
              <span>{row.name}</span><span class="n">{counted(row.books.length, row.books[0]?.seriesWord ?? 'Story')}</span>
            </button>
          </div>
          {#if unfold}
            <div class="books">
              {#each row.books as m (m.path)}
                {@render manuscript(m)}
              {/each}
            </div>
          {/if}
        {:else}
          {@render manuscript(row.m)}
        {/if}
      {/each}
    {:else}
      <p class="hint">
        {#if story?.missing}
          The stories folder is missing.
        {:else if tab === 'desk'}
          Nothing on the desk. Start something new, or right-click anything in the drawer and move it here.
        {:else if tab === 'drawer'}
          The drawer is empty.
        {:else}
          Nothing on the shelf yet. Finished work goes here.
        {/if}
      </p>
    {/each}
  </div>

</nav>

{#if target && story}
  <PieceActions bind:this={actions} {fs} path={target.path} title={target.title} root={story.root} {onMoved} />
{/if}

<style>
  .sidebar {
    width: 290px;
    flex-shrink: 0;
    border-right: 1px solid var(--line);
    display: flex;
    flex-direction: column;
    min-height: 0;
  }
  .tabs {
    display: flex;
    gap: 4px;
    padding: 16px 16px 8px;
  }
  .tabs button {
    flex: 1;
    display: flex;
    justify-content: center;
    align-items: baseline;
    gap: 6px;
    font-size: calc(13px * var(--type));
    color: var(--muted);
    background: var(--well);
    border: 1px solid var(--edge);
    border-radius: var(--round);
    padding: 8px 4px;
    min-height: 38px;
  }
  .tabs button.on {
    color: var(--selected-fg);
    background: var(--selected-bg);
    border-color: var(--selected-border);
  }
  .count {
    font-family: var(--font-label);
    font-size: calc(11px * var(--type));
    opacity: 0.7;
  }
  .tree {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding-bottom: 18px;
  }
  .vault {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-right: auto;
    font-size: calc(12px * var(--type));
    color: var(--muted);
    background: none;
    border: 0;
    padding: 4px 0;
  }
  .vault:hover,
  .vault.on {
    color: var(--text);
  }
  .head {
    display: flex;
    justify-content: flex-end;
    padding: 4px 18px 6px;
  }
  .add {
    font-size: calc(12px * var(--type));
    color: var(--structure);
    background: none;
    border: 0;
    padding: 4px 0;
  }
  .add:hover {
    color: var(--text);
  }
  .manuscript,
  .section {
    width: 100%;
    display: flex;
    gap: 8px;
    justify-content: space-between;
    align-items: baseline;
    text-align: left;
    color: var(--text);
    background: none;
    border: 0;
  }
  .manuscript-row {
    display: flex;
    align-items: stretch;
    border-radius: var(--round);
    position: relative;
  }
  .section-row.drop-up {
    box-shadow: inset 0 2px 0 var(--structure);
  }
  .section-row.drop-down {
    box-shadow: inset 0 -2px 0 var(--structure);
  }
  .section-row {
    position: relative;
  }
  /* The ⋯ takes the word count's place while the row is pointed at or holds the keyboard. */
  .more {
    position: absolute;
    top: 0;
    right: 6px;
    height: 100%;
    width: 30px;
    display: grid;
    place-items: center;
    color: var(--muted);
    background: none;
    border: 0;
    opacity: 0;
  }
  .more:hover {
    color: var(--text);
  }
  .manuscript-row:hover > .more,
  .section-row:hover > .more,
  .more:focus-visible {
    opacity: 1;
  }
  .manuscript-row:hover > .manuscript .n,
  .section-row:hover > .section .n,
  .manuscript-row:focus-within > .manuscript .n,
  .section-row:focus-within > .section .n {
    visibility: hidden;
  }
  .manuscript-row:focus-within > .more,
  .section-row:focus-within > .more {
    opacity: 1;
  }
  .manuscript-row:hover,
  .section:hover {
    background: var(--surface);
  }
  .fold {
    box-sizing: border-box;
    width: 26px;
    flex-shrink: 0;
    display: grid;
    place-items: center;
    padding: 0 0 0 8px;
    color: var(--muted);
    background: none;
    border: 0;
  }
  .fold:hover {
    color: var(--text);
  }
  .fold svg {
    transition: transform 120ms;
  }
  svg.down {
    transform: rotate(90deg);
  }
  .manuscript {
    flex: 1;
    min-width: 0;
    font-size: calc(15px * var(--type));
    font-weight: 700;
    padding: 4px 18px 4px 4px;
    min-height: 28px;
  }
  .manuscript-row.current .manuscript {
    color: var(--selected-fg);
  }
  .manuscript-row.note .manuscript {
    font-weight: 400;
    color: var(--text-soft);
  }
  .manuscript.series {
    font-family: var(--font-label);
    font-size: calc(12px * var(--type));
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--title);
  }
  .books {
    margin-left: 14px;
    border-left: 1px solid var(--line);
  }
  .number {
    font-family: var(--font-label);
    font-size: calc(11px * var(--type));
    color: var(--muted);
    margin-right: 8px;
  }
  .sections {
    padding-bottom: 6px;
  }
  .part {
    padding: 8px 18px 2px 38px;
    font-family: var(--font-label);
    font-size: calc(11px * var(--type));
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--muted);
  }
  .section {
    font-size: calc(14px * var(--type));
    padding: 4px 18px 4px 38px;
    min-height: 28px;
    color: var(--text-soft);
  }
  .section.depth-3 {
    padding-left: 54px;
    font-size: calc(13px * var(--type));
  }
  .section.matter {
    font-style: italic;
    color: var(--muted);
  }
  .new-chapter {
    color: var(--structure);
  }
  .section.here {
    color: var(--selected-fg);
    box-shadow: inset 2px 0 0 var(--selected-border);
    background: var(--selected-bg);
  }
  .n {
    font-family: var(--font-label);
    font-size: calc(11px * var(--type));
    color: var(--muted);
    flex-shrink: 0;
  }
  /* A quiet heading over each kind, and only when a tab holds more than one. */
  .group {
    margin: 18px 18px 4px;
    font-size: calc(11px * var(--type));
    font-weight: 400;
  }
  .head + .group {
    margin-top: 6px;
  }
  .problem {
    margin: 4px 18px 8px;
    font-size: calc(13px * var(--type));
    line-height: 1.5;
    color: var(--danger);
  }
  .hint {
    margin: 8px 18px;
    font-size: calc(13px * var(--type));
    line-height: 1.5;
    color: var(--muted);
  }
  .piece-name {
    display: inline-flex;
    align-items: baseline;
    gap: 7px;
  }
  .kind {
    flex-shrink: 0;
    align-self: center;
    color: var(--muted);
  }
</style>
