<script lang="ts">
  // ICONS TRIAL
  import Icon from '../Icon.svelte';
  import { keep, keepWord, kept, word } from '../../lib/prefs';
  import type { BookTree, DivisionNode, Placed, SectionNode } from '../../lib/game/game';
  import { familiesOf, type Family } from '../../lib/game/families';

  /**
   * A game's book as a tree (Cerys, November 9). The divisions are folders and each
   * section inside them opens its own page, where its rules are written, so a section's
   * rules stay folded here until its twist is opened (November 21). A division with a
   * catalog lists its kinds as folders, and their elements inside. The front matter and
   * back matter are folders of their own, before and after the divisions. Rules and
   * sections can be dragged to a new place. The + on a folder adds a rule or a section to
   * it, and the + beside the book's name adds a section at the top of the book.
   */
  let {
    tree,
    worldName,
    open,
    onOpen,
    onMoveRule,
    onMoveSection,
    onMoveDivision,
    names,
    onAddRule,
    onAddSection,
    onAddTop,
    onAddDivision,
    divisionWord = 'division',
    onMenu,
    iconOf = () => null,
  }: {
    tree: BookTree;
    worldName: string;
    /** The pane ids open now, which the tree marks. */
    open: string[];
    onOpen: (id: string) => void;
    /** A right click on a rule or a section opens its menu. */
    onMenu?: (e: MouseEvent, id: string) => void;
    /** ICONS TRIAL: the icon a label wears, tried in the order given. */
    iconOf?: (...labels: string[]) => string | null;
    onMoveRule: (rule: string, from: string, to: string, before: string | null) => void;
    onMoveSection: (section: string, from: string | null, to: string, before: string | null) => void;
    /** Moves a division before another, or to the end when `before` is null (Mike, December 13, 2026). */
    onMoveDivision?: (division: string, before: string | null) => void;
    /** The name of an origin: the engine, the world, or an expansion. */
    names: (origin: string) => string;
    onAddRule: (section: string, name: string) => Promise<void>;
    onAddSection: (division: string, name: string) => Promise<void>;
    /** Adds a section at the book's top level, after its front matter, such as an introduction. */
    onAddTop?: (name: string) => Promise<void>;
    /** Adds a division after the last one (Mike, December 13, 2026). A CRPG calls its divisions layers. */
    onAddDivision?: (name: string) => Promise<void>;
    /** What this book calls a division, from its division kind, such as Layer in a CRPG. */
    divisionWord?: string;
  } = $props();

  const TOP = '@top';
  const DIVS = '@divisions';

  const STORE = 'immersion.game.tree';
  const remembered = (): string[] => {
    // Sections start folded since November 21. What was open before keeps its divisions open.
    const was = kept<string[]>(STORE, []);
    if (word(STORE + '.sections') === 'folded') return was;
    keepWord(STORE + '.sections', 'folded');
    return was.filter((k) => !k.includes('chapter/'));
  };
  let expanded = $state<Set<string>>(new Set(remembered()));
  // Every aspect the book lists, which is where families named for elements are read from.
  const inPlay = $derived(tree.divisions.flatMap((d) => d.catalog.flatMap((c) => c.elements)));

  function toggle(key: string, to?: boolean) {
    const next = new Set(expanded);
    if (to ?? !next.has(key)) next.add(key);
    else next.delete(key);
    expanded = next;
    keep(STORE, [...next]);
  }

  // Dragging: a rule onto a rule lands before it, onto a section at its end; a section
  // onto a section lands before it, onto a division at its end; a division onto a
  // division lands before it, and onto the new-division line at the end of the book.
  type Drag = { type: 'rule' | 'section' | 'division'; key: string; from: string | null };
  let drag = $state<Drag | null>(null);
  let over = $state<{ key: string; mode: 'before' | 'into' } | null>(null);

  function start(e: DragEvent, d: Drag) {
    drag = d;
    e.dataTransfer?.setData('text/plain', d.key);
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
  }
  function hover(e: DragEvent, key: string, accepts: Drag['type'], mode: 'before' | 'into') {
    if (!drag || drag.type !== accepts || drag.key === key) return;
    e.preventDefault();
    over = { key, mode };
  }
  function end() {
    drag = null;
    over = null;
  }
  const mark = (key: string) => (over?.key === key ? `drop-${over.mode}` : '');

  let adding = $state<{ type: 'rule' | 'section' | 'division'; parent: string } | null>(null);
  let name = $state('');
  let busy = $state(false);
  async function add(e: SubmitEvent) {
    e.preventDefault();
    const n = name.trim();
    if (!n || !adding || busy) return;
    busy = true;
    try {
      if (adding.type === 'division') await onAddDivision?.(n);
      else if (adding.parent === TOP) await onAddTop?.(n);
      else if (adding.type === 'rule') await onAddRule(adding.parent, n);
      else await onAddSection(adding.parent, n);
      adding = null;
      name = '';
    } finally {
      busy = false;
    }
  }
  /** Opens the small naming field, from a + or from a right-click menu. */
  export function startAdding(type: 'rule' | 'section' | 'division', parent: string = type === 'division' ? DIVS : TOP) {
    if (parent !== TOP && parent !== DIVS) toggle(parent, true);
    adding = { type, parent };
    name = '';
  }
  const autofocus = (el: HTMLInputElement) => el.focus();

  const isOpen = (id: string) => open.includes(id);
</script>

{#snippet adder(type: 'rule' | 'section' | 'division', parent: string, depth: number)}
  {#if adding?.type === type && adding.parent === parent}
    <form class="adder" style="--depth: {depth}" onsubmit={add}>
      <input
        use:autofocus
        bind:value={name}
        placeholder={type === 'rule' ? 'Name the section' : type === 'division' ? `Name the ${divisionWord}` : 'Name the chapter'}
        aria-label={type === 'rule' ? 'New section name' : type === 'division' ? `New ${divisionWord} name` : 'New chapter name'}
        onkeydown={(e) => e.key === 'Escape' && (adding = null)} />
    </form>
  {/if}
{/snippet}

{#snippet section(s: SectionNode, from: string | null, depth: number, movable = true)}
  {@const key = s.placed.key}
  <div
    oncontextmenu={(e) => onMenu?.(e, `@sec:${key}`)}
    class="row folder {mark(key)}"
    class:on={isOpen(`@sec:${key}`)}
    style="--depth: {depth}"
    role="treeitem"
    aria-selected={isOpen(`@sec:${key}`)}
    aria-expanded={expanded.has(key)}
    tabindex="-1"
    draggable={movable}
    ondragstart={(e) => start(e, { type: 'section', key, from })}
    ondragend={end}
    ondragover={(e) => (drag?.type === 'rule' ? hover(e, key, 'rule', 'into') : movable && hover(e, key, 'section', 'before'))}
    ondragleave={() => over?.key === key && (over = null)}
    ondrop={(e) => {
      e.preventDefault();
      if (drag?.type === 'rule' && drag.from) onMoveRule(drag.key, drag.from, key, null);
      else if (drag?.type === 'section' && from && movable) onMoveSection(drag.key, drag.from, from, key);
      end();
    }}>
    <button type="button" class="twist" aria-label={expanded.has(key) ? 'Close' : 'Open'} onclick={() => toggle(key)}>{expanded.has(key) ? '▾' : '▸'}</button>
    <!-- A section is written on its own page, so its name opens the page and leaves its rules folded away (Cerys, November 21). The twist still shows them, to drag a rule to a new place. -->
    <button type="button" class="name" onclick={() => onOpen(`@sec:${key}`)}>{s.placed.element.name}</button>
    {#if tree.origin === 'world' && s.placed.origin === 'world'}<span class="own" title="{worldName}'s own chapter">◆</span>{/if}
    <button type="button" class="plus" title="Add a section" aria-label="Add a section to {s.placed.element.name}" onclick={() => startAdding('rule', key)}>+</button>
  </div>
  {#if expanded.has(key)}
    {#each s.items as item, i (i)}
      {#if item.type === 'heading'}
        <div class="heading" style="--depth: {depth + 1}">{item.text}</div>
      {:else}
        {@const rk = item.placed.key}
        <div
          oncontextmenu={(e) => onMenu?.(e, `@rule:${rk}`)}
          class="row leaf {mark(rk)}"
          class:on={isOpen(`@rule:${rk}`)}
          style="--depth: {depth + 1}"
          role="treeitem"
          aria-selected={isOpen(`@rule:${rk}`)}
          tabindex="-1"
          draggable="true"
          ondragstart={(e) => start(e, { type: 'rule', key: rk, from: key })}
          ondragend={end}
          ondragover={(e) => hover(e, rk, 'rule', 'before')}
          ondragleave={() => over?.key === rk && (over = null)}
          ondrop={(e) => {
            e.preventDefault();
            if (drag?.type === 'rule' && drag.from) onMoveRule(drag.key, drag.from, key, rk);
            end();
          }}>
          <button type="button" class="name" onclick={() => onOpen(`@rule:${rk}`)}>{item.placed.element.name}</button>
          {#if tree.origin === 'world' && item.placed.origin === 'world'}
            <span class="own" title="{worldName}'s own section">◆</span>
          {:else if item.worldPiece}
            <span class="own" title="With an example or clarification from {worldName}">+</span>
          {/if}
        </div>
      {/if}
    {/each}
    {@render adder('rule', key, depth + 1)}
  {/if}
{/snippet}

{#snippet division(d: DivisionNode)}
  {@const key = d.placed.key}
  <div
    oncontextmenu={(e) => onMenu?.(e, `@div:${key}`)}
    class="row folder top {mark(key)}"
    class:on={isOpen(`@div:${key}`)}
    role="treeitem"
    aria-selected={isOpen(`@div:${key}`)}
    aria-expanded={expanded.has(key)}
    tabindex="-1"
    style="--depth: 0"
    draggable={!!onMoveDivision}
    ondragstart={(e) => start(e, { type: 'division', key, from: null })}
    ondragend={end}
    ondragover={(e) => (drag?.type === 'division' ? hover(e, key, 'division', 'before') : !d.catalog.length && hover(e, key, 'section', 'into'))}
    ondragleave={() => over?.key === key && (over = null)}
    ondrop={(e) => {
      e.preventDefault();
      if (drag?.type === 'section') onMoveSection(drag.key, drag.from, key, null);
      else if (drag?.type === 'division') onMoveDivision?.(drag.key, key);
      end();
    }}>
    <button type="button" class="twist" aria-label={expanded.has(key) ? 'Close' : 'Open'} onclick={() => toggle(key)}>{expanded.has(key) ? '▾' : '▸'}</button>
    <button type="button" class="name" onclick={() => (toggle(key, true), onOpen(`@div:${key}`))}>{d.placed.element.name}</button>
    {#if !d.catalog.length}
      <button type="button" class="plus" title="Add a chapter" aria-label="Add a chapter to {d.placed.element.name}" onclick={() => startAdding('section', key)}>+</button>
    {/if}
  </div>
  {#if expanded.has(key)}
    {#each d.sections as s (s.placed.key)}{@render section(s, key, 1)}{/each}
    {#each d.catalog as c (c.kind.id)}
      {@const ck = `${key}#${c.kind.id}`}
      <div class="row folder" class:on={isOpen(`@cat:${c.kind.id}`)} style="--depth: 1" role="treeitem" aria-selected={isOpen(`@cat:${c.kind.id}`)} aria-expanded={expanded.has(ck)} tabindex="-1">
        <button type="button" class="twist" aria-label={expanded.has(ck) ? 'Close' : 'Open'} onclick={() => toggle(ck)}>{expanded.has(ck) ? '▾' : '▸'}</button>
        <button type="button" class="name" onclick={() => (toggle(ck, true), onOpen(`@cat:${c.kind.id}`))}><Icon name={iconOf(c.kind.id)} />{c.kind.plural}</button>
        <span class="n">{c.elements.length}</span>
      </div>
      {#snippet leaf(p: Placed, depth: number)}
        <div class="row leaf" class:on={isOpen(`@el:${p.key}`)} style="--depth: {depth}" role="treeitem" aria-selected={isOpen(`@el:${p.key}`)} tabindex="-1" oncontextmenu={(e) => onMenu?.(e, `@el:${p.key}`)}>
          <button type="button" class="name" onclick={() => onOpen(`@el:${p.key}`)}><Icon name={iconOf(p.element.kind, c.kind.id)} />{p.element.name}</button>
          {#if tree.origin === 'world' && p.origin === 'world'}<span class="own" title="{worldName}'s own">◆</span>
          {:else if p.origin !== 'engine'}<span class="n" title="From the {names(p.origin)} expansion">{names(p.origin)}</span>{/if}
        </div>
      {/snippet}
      {#if expanded.has(ck)}
        <!-- A long list reads by family (Cerys, November 29): each of the kind's families is a folder of its own. -->
        {@const families = familiesOf(c.kind, c.elements, inPlay)}
        {#snippet folders(list: Family[], under: string, depth: number, path: string)}
          {#each list as f (f.id)}
            {@const fk = `${under}#${f.id}`}
            {@const page = `@cat:${path}#${f.id}`}
            <!-- A family's name opens its own list, which can be shown as a sheet (Cerys, November 29). Other has no tag to open by. -->
            <div class="row folder family" class:on={!!f.id && isOpen(page)} style="--depth: {depth}" role="treeitem" aria-selected={!!f.id && isOpen(page)} aria-expanded={expanded.has(fk)} tabindex="-1">
              <button type="button" class="twist" aria-label={expanded.has(fk) ? 'Close' : 'Open'} onclick={() => toggle(fk)}>{expanded.has(fk) ? '▾' : '▸'}</button>
              <button type="button" class="name" onclick={() => (f.id ? (toggle(fk, true), onOpen(page)) : toggle(fk))}>{f.name}</button>
              <span class="n">{f.count}</span>
            </div>
            {#if expanded.has(fk)}
              {#each f.elements as p (p.key)}{@render leaf(p, depth + 1)}{/each}
              {@render folders(f.families, fk, depth + 1, `${path}#${f.id}`)}
            {/if}
          {/each}
        {/snippet}
        {#if families}
          {@render folders(families, ck, 2, c.kind.id)}
        {:else}
          {#each c.elements as p (p.key)}{@render leaf(p, 2)}{/each}
        {/if}
      {/if}
    {/each}
    {@render adder('section', key, 1)}
  {/if}
{/snippet}

<div class="tree" role="tree" aria-label="{tree.book.name}'s book">
  <div class="row top front" class:on={isOpen(`@front:${tree.origin}`)} style="--depth: 0" role="treeitem" aria-selected={isOpen(`@front:${tree.origin}`)} tabindex="-1" oncontextmenu={(e) => onMenu?.(e, `@front:${tree.origin}`)}>
    <button type="button" class="name" onclick={() => onOpen(`@front:${tree.origin}`)}>{tree.book.name}</button>
    <span class="n">title page</span>
    {#if onAddTop}<button type="button" class="plus" title="Add a chapter at the top of the book, such as an introduction" aria-label="Add a chapter at the top of the book" onclick={() => startAdding('section', TOP)}>+</button>{/if}
  </div>
  <!-- The front and back matter sit at the top level, as folders of their own (Cerys, November 9). -->
  {#each tree.front as s (s.placed.key)}{@render section(s, null, 0, false)}{/each}
  {@render adder('section', TOP, 0)}
  {#each tree.divisions as d (d.placed.key)}{@render division(d)}{/each}
  <!-- A new division goes after the last one, before the back matter and a CRPG's appendices (Mike, December 13, 2026). -->
  {#if onAddDivision}
    {#if adding?.type === 'division'}
      {@render adder('division', DIVS, 0)}
    {:else}
      <button
        type="button"
        class="new-division {mark(DIVS)}"
        onclick={() => startAdding('division')}
        ondragover={(e) => hover(e, DIVS, 'division', 'before')}
        ondragleave={() => over?.key === DIVS && (over = null)}
        ondrop={(e) => {
          e.preventDefault();
          if (drag?.type === 'division') onMoveDivision?.(drag.key, null);
          end();
        }}>+ New {divisionWord}</button>
    {/if}
  {/if}
  {#each tree.back as s (s.placed.key)}{@render section(s, null, 0, false)}{/each}
  {#if tree.loose.length}
    <div class="heading" style="--depth: 0">Not in a division</div>
    {#each tree.loose as s (s.placed.key)}{@render section(s, null, 0)}{/each}
  {/if}
</div>

<style>
  .tree {
    padding-bottom: 8px;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 2px;
    min-height: 28px;
    padding: 0 10px 0 calc(8px + var(--depth) * 16px);
    position: relative;
  }
  .row:hover {
    background: var(--surface);
  }
  .row.on {
    background: var(--selected-bg);
    box-shadow: inset 2px 0 0 var(--selected-border);
  }
  .row.on .name {
    color: var(--selected-fg);
  }
  .row.leaf {
    padding-left: calc(26px + var(--depth) * 16px);
  }
  .row.drop-before::before {
    content: '';
    position: absolute;
    left: calc(8px + var(--depth) * 16px);
    right: 8px;
    top: -1px;
    border-top: 2px solid var(--structure);
  }
  .row.drop-into {
    background: var(--accent-wash, var(--surface));
    box-shadow: inset 0 0 0 1px var(--structure);
  }
  .twist {
    width: 18px;
    flex-shrink: 0;
    font-size: 11px;
    color: var(--muted);
    background: none;
    border: 0;
    padding: 0;
  }
  .name {
    flex: 1;
    min-width: 0;
    text-align: left;
    font-size: calc(14px * var(--type));
    color: var(--text);
    background: none;
    border: 0;
    padding: 4px 2px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .top .name {
    font-size: calc(15px * var(--type));
    color: var(--title);
  }
  .front {
    padding-left: 26px;
  }
  .leaf .name {
    color: var(--text-soft);
    font-size: calc(13.5px * var(--type));
  }
  .own,
  .n {
    flex-shrink: 0;
    font-family: var(--font-label);
    font-size: calc(11px * var(--type));
    color: var(--structure);
    padding: 0 2px;
  }
  .n {
    color: var(--muted);
  }
  .plus {
    flex-shrink: 0;
    width: 22px;
    height: 22px;
    font-size: 15px;
    line-height: 1;
    color: var(--structure);
    background: none;
    border: 1px solid transparent;
    border-radius: var(--round);
    padding: 0;
    /* Always there, quietly, and plain under the pointer: a control that only shows on
       hover cannot be found (the interface's rules, November 15). */
    opacity: 0.45;
  }
  .row:hover .plus,
  .plus:focus-visible {
    opacity: 1;
  }
  .plus:hover {
    border-color: var(--edge);
  }
  .heading {
    padding: 10px 10px 2px calc(26px + var(--depth) * 16px);
    font-family: var(--font-label);
    font-size: calc(10px * var(--type));
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--muted);
  }
  .new-division {
    position: relative;
    display: block;
    width: 100%;
    text-align: left;
    font-size: calc(13px * var(--type));
    color: var(--muted);
    background: none;
    border: 0;
    padding: 6px 10px 6px 26px;
  }
  .new-division.drop-before::before {
    content: '';
    position: absolute;
    left: 8px;
    right: 8px;
    top: -1px;
    border-top: 2px solid var(--structure);
  }
  .new-division:hover {
    color: var(--text);
    background: var(--surface);
  }
  .adder {
    padding: 2px 10px 4px calc(26px + var(--depth) * 16px);
  }
  .adder input {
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
  /* ICONS TRIAL: the open row's icon takes the accent. */
  .row.on {
    --icon: var(--accent);
  }
</style>
