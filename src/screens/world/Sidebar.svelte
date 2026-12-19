<script lang="ts">
  import { keepWord, word } from '../../lib/prefs';
  import Pick from '../Pick.svelte';
  import { tick } from 'svelte';
  import type { WikiIndex, Folder } from '../../lib/index/wiki';
  import { folderLabel } from '../../lib/index/wiki';
  import type { WorldFs } from '../../lib/fs/types';
  import { pathItems } from '../../lib/copyPath.svelte';
  import type { Navigator } from '../../lib/nav.svelte';
  import CategoryActions from './CategoryActions.svelte';
  import EntryActions from './EntryActions.svelte';
  import { contextMenu } from '../../lib/contextMenu.svelte';
  import { moveToWindow } from '../../lib/windows';
  import { titleFocus } from '../../lib/retitle';
  // ICONS TRIAL
  import Icon from '../Icon.svelte';
  import IconPicker from '../IconPicker.svelte';
  import { icons } from '../../lib/icons.svelte';
  import { withHeader } from '../../lib/world';
  import { moveEntry } from '../../lib/index/manage';
  import { saveNow } from '../../lib/saves';

  let {
    index,
    fs,
    nav,
    onNewEntry,
    onNewFolder,
    onCategoryMoved,
    onEntryMoved,
    onEntriesMoved,
  }: {
    index: WikiIndex;
    fs: WorldFs;
    nav: Navigator;
    /** Starts a new entry, in `folder` when one is given. */
    onNewEntry: (folder?: string) => void;
    /** Starts a new category, inside `folder` when one is given. */
    onNewFolder: (folder?: string) => void;
    onCategoryMoved: (from: string, to: string | null) => void;
    onEntryMoved: (from: string, to: string | null) => void;
    /** Called after several entries moved at once, with each one's old and new path. */
    onEntriesMoved: (moves: [string, string][]) => void;
  } = $props();

  // Selecting and dragging entries in the tree (Cerys, October 25). Cmd-click or Ctrl-click
  // adds an entry to the selection, Shift-click selects a run, and dragging any selected
  // entry onto a folder moves them all. The drag is drawn by hand from pointer events,
  // so it works the same in every desktop webview.
  let selected = $state<string[]>([]);
  let anchor: string | null = null;

  /** The entries the tree shows, top to bottom, for selecting a run. */
  function visibleEntries(folder: Folder): string[] {
    return [...folder.folders.flatMap((f) => (isOpen(f) ? visibleEntries(f) : [])), ...folder.entries];
  }

  function clickEntry(event: MouseEvent, id: string) {
    if (dragged) {
      dragged = false;
      return;
    }
    if (event.metaKey || event.ctrlKey) {
      selected = selected.includes(id) ? selected.filter((s) => s !== id) : [...selected, id];
      anchor = id;
      return;
    }
    if (event.shiftKey && anchor) {
      const order = visibleEntries(index.root);
      const [a, b] = [order.indexOf(anchor), order.indexOf(id)].sort((x, y) => x - y);
      if (a >= 0) {
        selected = order.slice(a, b + 1);
        return;
      }
    }
    selected = [];
    anchor = id;
    nav.open(id);
  }

  let drag = $state<{ ids: string[]; x: number; y: number; over: string | null } | null>(null);
  let pressed: { id: string; x: number; y: number } | null = null;
  let dragged = false;
  let opening: ReturnType<typeof setTimeout> | null = null;

  function pressEntry(event: PointerEvent, id: string) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
    pressed = { id, x: event.clientX, y: event.clientY };
  }

  function dropTarget(x: number, y: number): string | null {
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-drop]');
    return el?.dataset.drop ?? null;
  }

  function onPointerMove(event: PointerEvent) {
    if (!pressed) return;
    if (!drag) {
      if (Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) < 6) return;
      const ids = selected.includes(pressed.id) ? selected : [pressed.id];
      drag = { ids, x: event.clientX, y: event.clientY, over: null };
    }
    const over = dropTarget(event.clientX, event.clientY);
    if (over !== drag.over) {
      // Hovering on a closed folder for a moment opens it, so a drag can reach inside.
      if (opening) clearTimeout(opening);
      opening = over
        ? setTimeout(() => {
            if (over && !(over in open && open[over])) open = { ...open, [over]: true };
          }, 700)
        : null;
    }
    drag = { ...drag, x: event.clientX, y: event.clientY, over };
  }

  async function onPointerUp() {
    const done = drag;
    pressed = null;
    drag = null;
    if (opening) clearTimeout(opening);
    if (!done) return;
    dragged = true;
    setTimeout(() => (dragged = false), 0);
    if (!done.over) return;
    const moves: [string, string][] = [];
    try {
      for (const id of done.ids) {
        const entry = index.get(id);
        if (!entry || id.slice(0, id.lastIndexOf('/')) === done.over) continue;
        await saveNow(id);
        moves.push([id, await moveEntry(fs, entry, done.over)]);
      }
    } finally {
      selected = [];
      if (moves.length) onEntriesMoved(moves);
    }
  }


  // Right-click menus (Cerys, October 25). One set of entry forms and one set of category
  // forms, each aimed at whatever was right-clicked.
  let entryActions: EntryActions | undefined = $state();
  let entryTarget = $state<string | null>(null);
  let categoryActions: CategoryActions | undefined = $state();
  let categoryTarget = $state<Folder | null>(null);

  async function entryForm(id: string, what: 'rename' | 'names' | 'move' | 'archive') {
    entryTarget = id;
    await tick();
    entryActions?.start(what);
  }

  async function categoryForm(folder: Folder, what: 'rename' | 'archive') {
    categoryTarget = folder;
    await tick();
    categoryActions?.start(what);
  }

  // ICONS TRIAL: choosing an icon for a category, or for one entry.
  let picking = $state<{ kind: 'category'; path: string; name: string } | { kind: 'entry'; id: string } | null>(null);
  /** A folder's path under the wiki, which is how `world.md` names a category. */
  const under = (path: string) => (path.startsWith(index.root.path + '/') ? path.slice(index.root.path.length + 1) : '');
  async function pickIcon(name: string | null) {
    const p = picking;
    if (!p) return;
    if (p.kind === 'category') await icons.setCategory(fs, under(p.path), name);
    else {
      await saveNow(p.id);
      await fs.writeText(p.id, withHeader(await fs.readText(p.id), { icon: name ?? undefined }));
    }
    picking = null;
  }

  function entryMenu(event: MouseEvent, id: string) {
    contextMenu.show(event, [
      { label: 'Open', run: () => nav.open(id) },
      {
        label: 'Open in a new window',
        run: () => {
          void moveToWindow(id, index.get(id)?.name ?? id, () => nav.panes.includes(id) && nav.close(id));
        },
      },
      'separator',
      // Renaming is typing over the page's title, the same as from the page's own corner.
      // A card has no title to type over, so it falls back to the small form.
      { label: 'Rename', run: () => (nav.open(id), titleFocus.request(id, () => void entryForm(id, 'rename'))) },
      { label: 'Other names', run: () => entryForm(id, 'names') },
      // ICONS TRIAL
      ...(icons.on ? [{ label: 'Icon…', run: () => (picking = { kind: 'entry', id }) }] : []),
      { label: 'Move to another category', run: () => entryForm(id, 'move') },
      { label: 'Archive', run: () => entryForm(id, 'archive') },
      ...pathItems(fs, id),
    ]);
  }

  function categoryMenu(event: MouseEvent, folder: Folder) {
    contextMenu.show(event, [
      { label: 'New entry here', run: () => onNewEntry(folder.path) },
      { label: 'New category inside', run: () => onNewFolder(folder.path) },
      'separator',
      { label: 'Rename category', run: () => categoryForm(folder, 'rename') },
      // ICONS TRIAL
      ...(icons.on ? [{ label: 'Icon…', run: () => (picking = { kind: 'category', path: folder.path, name: folderLabel(folder.name) }) }] : []),
      { label: 'Archive category', run: () => categoryForm(folder, 'archive') },
      ...pathItems(fs, folder.path),
    ]);
  }

  // Faces moved to the World home page as its opening band (Cerys, October 31).
  type Mode = 'working' | 'tree';
  const MODES: [Mode, string][] = [
    ['working', 'Working set'],
    ['tree', 'Tree'],
  ];

  function savedMode(): Mode {
    const m = word('immersion.sidebar');
    return m === 'working' || m === 'tree' ? m : 'working';
  }

  let mode = $state<Mode>(savedMode());
  function setMode(m: Mode) {
    mode = m;
    keepWord('immersion.sidebar', m);
  }

  const current = $derived(nav.entry);
  const groups = $derived.by(() => {
    const out: { title: string; ids: string[] }[] = [];
    if (current) {
      out.push({ title: 'In this entry', ids: index.mentionedIn(current) });
      out.push({ title: 'Appears with', ids: index.appearsWith(current) });
    }
    out.push({ title: 'Recent', ids: nav.recentEntries() });
    return out.filter((g) => g.ids.length > 0);
  });

  // Folders open in the tree. The folder holding the current entry opens itself.
  let open = $state<Record<string, boolean>>({});
  function isOpen(folder: Folder): boolean {
    if (folder.path in open) return open[folder.path];
    return !!current && current.startsWith(folder.path + '/');
  }
  function toggle(folder: Folder) {
    open = { ...open, [folder.path]: !isOpen(folder) };
  }

</script>

<svelte:window
  onpointermove={onPointerMove}
  onpointerup={onPointerUp}
  onkeydown={(e) => {
    if (e.key === 'Escape') {
      selected = [];
      pressed = null;
      drag = null;
    }
  }} />

<nav class="sidebar" aria-label="Wiki">
  {#snippet folderView(folder: Folder, depth: number)}
    {#each folder.folders as child}
      <div class="folder-row" class:drop={drag?.over === child.path} data-drop={child.path} oncontextmenu={(e) => categoryMenu(e, child)} role="presentation">
        <button type="button" class="folder" style:padding-left="{18 + depth * 14}px" aria-expanded={isOpen(child)} onclick={() => toggle(child)}>
          <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d={isOpen(child) ? 'M1 3 L5 7 L9 3' : 'M3 1 L7 5 L3 9'} fill="none" stroke="currentColor" stroke-width="1.5" /></svg>
          <span class="with-icon"><Icon name={icons.forCategory(under(child.path))} />{folderLabel(child.name)}</span>
          <span class="count">{child.entries.length || ''}</span>
        </button>
        <div class="row-actions"><button type="button" class="row-more" aria-label="What can be done with {folderLabel(child.name)}" aria-haspopup="menu" onclick={(e) => categoryMenu(e, child)}>⋯</button></div>
      </div>
      {#if isOpen(child)}
        {@render folderView(child, depth + 1)}
      {/if}
    {/each}
    {#each folder.entries as id}
      {@const e = index.get(id)!}
      <div class="entry-row">
        <button
          type="button"
          class="item"
          class:current={id === current}
          class:selected={selected.includes(id)}
          class:dragging={drag?.ids.includes(id)}
          style:padding-left="{32 + depth * 14}px"
          onpointerdown={(event) => pressEntry(event, id)}
          onclick={(event) => clickEntry(event, id)}
          oncontextmenu={(event) => entryMenu(event, id)}><span class="with-icon"><Icon name={icons.forEntry(under(id.slice(0, id.lastIndexOf('/'))), e.icon)} />{e.name}</span></button>
        <div class="row-actions"><button type="button" class="row-more" aria-label="What can be done with {e.name}" aria-haspopup="menu" onclick={(event) => entryMenu(event, id)}>⋯</button></div>
      </div>
    {/each}
  {/snippet}

  <div class="modes">
    <Pick options={MODES} value={mode} onpick={setMode} label="Sidebar view" fill />
  </div>

  {#if mode === 'working'}
    <div class="list">
      {#if groups.length}
        <!-- A new entry can always be started from here, whatever is open (the interface's rule 5). -->
        <div class="create first"><button type="button" onclick={() => onNewEntry()}>+ New entry</button></div>
      {/if}
      {#each groups as group}
        <div class="label group">{group.title}</div>
        {#each group.ids as id}
          {@const e = index.get(id)}
          {#if e}
            <div class="entry-row">
              <button type="button" class="item" onclick={() => nav.open(id)} oncontextmenu={(event) => entryMenu(event, id)}>
                <span><Icon name={icons.forEntry(under(id.slice(0, id.lastIndexOf('/'))), e.icon)} />{e.name}</span><span class="kind">{folderLabel(e.category)}</span>
              </button>
              <div class="row-actions over"><button type="button" class="row-more" aria-label="What can be done with {e.name}" aria-haspopup="menu" onclick={(event) => entryMenu(event, id)}>⋯</button></div>
            </div>
          {/if}
        {/each}
      {:else}
        <!-- With nothing open yet, the working set has nothing to gather, so the tree stands in. -->
        <p class="hint">Open an entry, and the people and places around it gather here.</p>
        {@render folderView(index.root, 0)}
        <div class="create">
          <button type="button" onclick={() => onNewEntry()}>+ New entry</button>
          <button type="button" onclick={() => onNewFolder()}>+ New category</button>
        </div>
      {/each}
    </div>
  {:else if mode === 'tree'}
    <div class="list">
      {@render folderView(index.root, 0)}
      <div class="create">
        <button type="button" onclick={() => onNewEntry()}>+ New entry</button>
        <button type="button" onclick={() => onNewFolder()}>+ New category</button>
      </div>
    </div>
  {/if}
</nav>

{#if drag}
  <div class="ghost" style:left="{drag.x + 14}px" style:top="{drag.y + 10}px" aria-hidden="true">
    {drag.ids.length === 1 ? (index.get(drag.ids[0])?.name ?? '') : `${drag.ids.length} entries`}{#if drag.over}<span> into {folderLabel(drag.over.split('/').pop() ?? '')}</span>{/if}
  </div>
{/if}

{#if entryTarget && index.get(entryTarget)}
  <EntryActions bind:this={entryActions} {fs} {index} entry={index.get(entryTarget)!} onMoved={onEntryMoved} />
{/if}
{#if categoryTarget}
  <CategoryActions bind:this={categoryActions} {fs} {index} folder={categoryTarget} onMoved={onCategoryMoved} />
{/if}

<!-- ICONS TRIAL -->
{#if picking}
  {#if picking.kind === 'category'}
    <IconPicker what={picking.name} current={icons.forCategory(under(picking.path))} start={/people|character/i.test(picking.name) ? 'characters' : /place|location/i.test(picking.name) ? 'places' : 'all'} onPick={pickIcon} onCancel={() => (picking = null)} />
  {:else}
    {@const e = index.get(picking.id)}
    {#if e}<IconPicker what={e.name} current={icons.forEntry(under(picking.id.slice(0, picking.id.lastIndexOf('/'))), e.icon)} fallback start="all" onPick={pickIcon} onCancel={() => (picking = null)} />{/if}
  {/if}
{/if}

<style>
  .sidebar {
    width: 290px;
    flex-shrink: 0;
    border-right: 1px solid var(--line);
    display: flex;
    flex-direction: column;
    min-height: 0;
    overflow-y: auto;
  }
  .modes {
    display: flex;
    gap: 4px;
    padding: 16px 16px 8px;
    position: sticky;
    top: 0;
    background: var(--veil);
    backdrop-filter: var(--frost);
    z-index: 1;
  }
  .list {
    display: flex;
    flex-direction: column;
    padding-bottom: 18px;
  }
  .group {
    padding: 16px 18px 6px;
    font-size: calc(11px * var(--type));
  }
  .folder-row {
    position: relative;
    display: flex;
    align-items: center;
  }
  .folder-row .folder {
    flex: 1;
    min-width: 0;
    /* Room for the ⋯ button, so it never sits on the count. */
    padding-right: 48px;
  }
  .row-actions {
    position: absolute;
    right: 8px;
    opacity: 0;
  }
  .entry-row {
    position: relative;
    display: flex;
    align-items: center;
  }
  .entry-row > .item {
    flex: 1;
    min-width: 0;
  }
  .row-actions.over .row-more {
    background: var(--surface);
  }
  .entry-row:hover .row-actions,
  .folder-row:hover .row-actions,
  .row-actions:focus-within {
    opacity: 1;
  }
  .item,
  .folder {
    text-align: left;
    font-size: calc(14px * var(--type));
    color: var(--text);
    background: transparent;
    border: 0;
    /* Rows sit close, so more of a wiki shows at once (Cerys, November 10). */
    padding: 4px 18px;
    min-height: 28px;
    display: flex;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
  }
  .item:hover,
  .folder:hover {
    background: var(--surface);
  }
  .item.selected {
    color: var(--selected-fg);
    background: var(--selected-bg);
    box-shadow: inset 2px 0 0 var(--selected-border);
  }
  .item.dragging {
    opacity: 0.45;
  }
  .folder-row.drop {
    background: var(--selected-bg);
    box-shadow: inset 0 0 0 1px var(--selected-border);
  }
  .ghost {
    position: fixed;
    z-index: 40;
    pointer-events: none;
    font-size: calc(13px * var(--type));
    color: var(--text);
    background: var(--surface);
    border: 1px solid var(--selected-border);
    box-shadow: 0 6px 18px var(--shadow);
    padding: 6px 10px;
    white-space: nowrap;
  }
  .ghost span {
    margin-left: 0.3em;
    color: var(--muted);
  }
  .item.current {
    color: var(--selected-fg);
    background: var(--selected-bg);
  }
  .folder {
    justify-content: flex-start;
    font-weight: 700;
  }
  .count {
    margin-left: auto;
    font-family: var(--font-label);
    font-size: calc(11px * var(--type));
    font-weight: 400;
    color: var(--muted);
  }
  .kind {
    font-size: calc(12px * var(--type));
    color: var(--muted);
  }
  .hint {
    margin: 12px 18px;
    font-size: calc(14px * var(--type));
    line-height: 1.5;
    color: var(--muted);
  }
  .create {
    display: flex;
    gap: 4px;
    padding: 14px 16px 0;
  }
  .create button {
    flex: 1;
    font-size: calc(13px * var(--type));
    color: var(--structure);
    background: var(--well);
    border: 1px solid var(--edge);
    border-radius: var(--round);
    padding: 8px 6px;
    min-height: 38px;
  }
  .create.first {
    margin-top: 0;
    padding-top: 4px;
  }
  .row-more {
    width: 26px;
    height: 24px;
    padding: 0;
    font-size: calc(14px * var(--type));
    color: var(--muted);
    background: none;
    border: 0;
    border-radius: var(--round);
  }
  .row-more:hover {
    color: var(--text);
    background: var(--well, var(--surface));
  }
  /* ICONS TRIAL: the open entry's icon takes the accent. */
  .item.current {
    --icon: var(--accent);
  }
  /* ICONS TRIAL: an icon and its name stay together at the start of a row. */
  .with-icon {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    text-align: left;
  }
</style>
