<script lang="ts">
  import { keepWord, word } from '../lib/prefs';
  import HoverCards from './HoverCards.svelte';
  import { gone } from '../lib/gone.svelte';
  import Pick from './Pick.svelte';
  import { mod, onMac, onShortcut } from '../lib/shortcuts';
  import { onMount, untrack } from 'svelte';
  import type { WikiIndex } from '../lib/index/wiki';
  import type { WorldFs } from '../lib/fs/types';
  import { Navigator, type Module } from '../lib/nav.svelte';
  import type { View } from '../lib/render';
  import WorldModule from './world/WorldModule.svelte';
  import StoryModule from './story/StoryModule.svelte';
  import { ui } from '../lib/ui.svelte';
  import { contextMenu } from '../lib/contextMenu.svelte';
  import SyncStatus from './SyncStatus.svelte';
  import BoardsModule from './boards/BoardsModule.svelte';
  import UpdateButton from './UpdateButton.svelte';
  import Finder from './Finder.svelte';
  import { account } from '../lib/account.svelte';
  import { MODULES } from '../lib/you';
  import GameModule from './game/GameModule.svelte';
  import TableModule from './table/TableModule.svelte';
  import type { GameFs } from '../lib/game/game';

  let {
    index,
    fs,
    rebuild,
    worldName,
    storiesDir,
    journal = false,
    daily = false,
    onShowLoading,
    onShowShelf,
    onTheme,
    onDetails,
    engineRel = '',
    only = '',
    gameDir = 'rpg',
    crpgEngineRel = '',
    crpgDir = 'crpg',
    openEngine = async () => null,
    engineChoices = async () => [],
    onOpenWorld = null,
    start = null,
  }: {
    index: WikiIndex | null;
    fs: WorldFs;
    rebuild: () => Promise<void>;
    worldName: string;
    storiesDir: string;
    /** Real World, the journal, which opens on its vault. */
    journal?: boolean;
    daily?: boolean;
    onShowLoading: () => void;
    onShowShelf: () => void;
    /** Opens this world's theme, which is the Theme group of Settings. */
    onTheme: () => void;
    /** Opens the world's name and tagline. */
    onDetails: () => void;
    /** The base RPG this world's RPG is built on, as a path from the library's top. */
    engineRel?: string;
    /** The one module this world opens in, or '' for every module the writer has turned on. */
    only?: string;
    gameDir?: string;
    /** The base CRPG this world's CRPG is built on, as a path from the library's top. */
    crpgEngineRel?: string;
    crpgDir?: string;
    openEngine?: (rel: string | null) => Promise<GameFs | null>;
    /** The bases the library offers a world starting its RPG or its CRPG. */
    engineChoices?: (module: 'rpg' | 'crpg') => Promise<string[]>;
    /** Opens another world of the library at one of its panes, as a base CRPG's appendix opens its base RPG. */
    onOpenWorld?: ((rel: string, module: 'rpg', pane: string) => void) | null;
    /** Where the screen opens, when another world sent the writer here. */
    start?: { module: Module; pane: string } | null;
  } = $props();

  const nav = new Navigator();
  // Only where the screen first opens counts, so the first value is the one read.
  const opening = untrack(() => start);
  if (opening) nav.openIn(opening.module, opening.pane);

  // The quick finder (Cerys, October 31), from its button or Ctrl or Cmd and K anywhere.
  let finding = $state(false);
  const mac = onMac;

  function worldMenu(e: MouseEvent) {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    contextMenu.show(
      e,
      [
        { label: 'All worlds', run: onShowShelf },
        'separator',
        { label: 'Show the loading screen', run: onShowLoading },
        { label: 'Edit details', run: onDetails },
        { label: 'Theme', run: onTheme },
        { label: 'Settings', run: () => (ui.settings = 'look') },
      ],
      { x: r.left, y: r.bottom + 4 },
    );
  }

  // Full screen belongs to the module it was opened in, so leaving the module leaves it too.
  const currentModule = $derived(nav.current.module);
  $effect(() => {
    void currentModule;
    ui.full = null;
  });


  let view = $state<View>(word('immersion.view') === 'protagonist' ? 'protagonist' : 'narrator');
  function setView(v: View) {
    view = v;
    keepWord('immersion.view', v);
  }

  // The header shows the modules the writer has turned on in Settings (Cerys, November 7).
  const TABS = $derived(MODULES.filter(([id]) => (only ? id === only : account.look.modules.includes(id))).map(([id, label]) => [id, label] as [Module, string]));
  const COMING: Record<Module, string> = {
    character: 'The Character module gets its own design session first.',
    play: 'Play is built after the RPG module.',
    story: '',
    world: '',
    boards: '',
    rpg: '',
    'rpg-campaign': '',
    crpg: '',
  };
  // A module switched off while it is on screen gives way to the first one still shown.
  $effect(() => {
    const shown = TABS.map(([id]) => id);
    if (shown.length && !shown.includes(nav.current.module)) nav.show(shown[0]);
  });

  // Real World opens on its journal (Cerys, October 26).
  onMount(() => {
    if (journal) nav.openIn('story', '@vault');
  });

  onMount(() => {
    // Back and forward from the keyboard and from the mouse's side buttons.
    const onKey = (e: KeyboardEvent) => {
      // Ctrl K on a Mac belongs to the text, where it cuts to the end of the line.
      if (mod(e) && !e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        finding = !finding;
        return;
      }
      // On a Mac, Option with an arrow moves the cursor by a word, so there Back and
      // Forward are Cmd with a bracket alone. Elsewhere Alt with an arrow is the custom.
      const back = (!mac && e.altKey && e.key === 'ArrowLeft') || (mac && e.metaKey && e.key === '[');
      const forward = (!mac && e.altKey && e.key === 'ArrowRight') || (mac && e.metaKey && e.key === ']');
      if (back) {
        e.preventDefault();
        nav.back();
      } else if (forward) {
        e.preventDefault();
        nav.forward();
      }
    };
    const onMouse = (e: MouseEvent) => {
      if (e.button === 3) nav.back();
      if (e.button === 4) nav.forward();
    };
    const offKeys = onShortcut(onKey);
    window.addEventListener('mouseup', onMouse);
    return () => {
      offKeys();
      window.removeEventListener('mouseup', onMouse);
    };
  });

  // A page whose file went away outside the app closes, in whichever module it is open.
  $effect(() =>
    gone.onClose((path) => {
      if (!Object.values(nav.current.rows).some((row) => row?.includes(path))) return false;
      nav.replace(path, null);
      return true;
    }),
  );
</script>

<div class="shell">
  {#if !ui.full}
  <header>
    <div class="left">
      <div class="arrows">
        <button type="button" aria-label="Back" disabled={!nav.canBack} onclick={() => nav.back()}>
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3 L5 8 L10 13" fill="none" stroke="currentColor" stroke-width="1.8" /></svg>
        </button>
        <button type="button" aria-label="Forward" disabled={!nav.canForward} onclick={() => nav.forward()}>
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3 L11 8 L6 13" fill="none" stroke="currentColor" stroke-width="1.8" /></svg>
        </button>
      </div>
      <!-- The world's name opens the world's menu, which also leads back to every world
           (Cerys, October 31). The arrow says it can be clicked. -->
      <button type="button" class="world-name" title="All worlds, this world's details, theme, and loading screen" aria-haspopup="menu" onclick={worldMenu} oncontextmenu={worldMenu}>
        {worldName}
        <svg class="chevron" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 4.5 L6 8 L9.5 4.5" fill="none" stroke="currentColor" stroke-width="1.6" /></svg>
      </button>
      <nav aria-label="Modules">
        {#each TABS as [module, label]}
          <button type="button" class:on={nav.current.module === module} aria-pressed={nav.current.module === module} onclick={() => (nav.current.module === module ? nav.panes.length && nav.setRow([]) : nav.show(module))}>{label}</button>
        {/each}
        {#if !only}<button type="button" class="more-modules" aria-label="Show or hide modules" title="Show or hide modules, such as RPG, RPG campaign, and CRPG" onclick={() => (ui.settings = 'modules')}>+</button>{/if}
      </nav>
    </div>
    <div class="right">
      <button type="button" class="find" title="Find anything in this world" onclick={() => (finding = true)}>
        <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.6" fill="none" stroke="currentColor" stroke-width="1.5" /><path d="M10.4 10.4 L14 14" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" /></svg>
        Find <kbd>{mac ? '⌘K' : 'Ctrl K'}</kbd>
      </button>
      <SyncStatus />
      <UpdateButton />
      <!-- One switch in every module, meaning one thing (the interface's rule 7). -->
      {#if !journal}
        <Pick
          label="View"
          value={view}
          onpick={setView}
          options={[
            ['narrator', 'Narrator', 'Narrator shows everything.'],
            ['protagonist', 'Protagonist', 'Protagonist puts plans and narrator-only text away, to show the screen to players.'],
          ]} />
      {/if}
      <!-- Settings have a place of their own in the corner, where a cog is looked for (Cerys, November 19). -->
      <button type="button" class="gear" aria-label="Settings" title="Settings" onclick={() => (ui.settings = 'look')}>
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M12.97 6.46 L14.90 6.82 L14.90 9.18 L12.97 9.54 L12.60 10.43 L13.72 12.04 L12.04 13.72 L10.43 12.60 L9.54 12.97 L9.18 14.90 L6.82 14.90 L6.46 12.97 L5.57 12.60 L3.96 13.72 L2.28 12.04 L3.40 10.43 L3.03 9.54 L1.10 9.18 L1.10 6.82 L3.03 6.46 L3.40 5.57 L2.28 3.96 L3.96 2.28 L5.57 3.40 L6.46 3.03 L6.82 1.10 L9.18 1.10 L9.54 3.03 L10.43 3.40 L12.04 2.28 L13.72 3.96 L12.60 5.57 Z" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round" /><circle cx="8" cy="8" r="2.2" fill="none" stroke="currentColor" stroke-width="1.2" /></svg>
      </button>
    </div>
  </header>
  {/if}

  {#if nav.current.module === 'world'}
    {#if index}
      <WorldModule {index} {fs} {nav} {view} {worldName} {rebuild} />
    {:else}
      <div class="waiting">Reading the world…</div>
    {/if}
  {:else if nav.current.module === 'boards'}
    {#if index}
      <BoardsModule {index} {fs} {nav} {view} {worldName} {storiesDir} {rebuild} />
    {:else}
      <div class="waiting">Reading the world…</div>
    {/if}
  {:else if nav.current.module === 'story'}
    {#if index}
      <StoryModule {index} {fs} {nav} {view} {storiesDir} {rebuild} {journal} {daily} />
    {:else}
      <div class="waiting">Reading the world…</div>
    {/if}
  {:else if nav.current.module === 'rpg-campaign'}
    {#if index}
      <TableModule {index} {fs} {nav} {view} {worldName} {rebuild} />
    {:else}
      <div class="waiting">Reading the world…</div>
    {/if}
  {:else if nav.current.module === 'rpg'}
    <GameModule {fs} {nav} {index} {view} {rebuild} {worldName} {engineRel} {gameDir} {openEngine} engineChoices={() => engineChoices('rpg')} />
  {:else if nav.current.module === 'crpg'}
    {#key crpgEngineRel + '|' + crpgDir}
      <GameModule
        module="crpg"
        {fs}
        {nav}
        {index}
        {view}
        {rebuild}
        {worldName}
        engineRel={crpgEngineRel}
        gameDir={crpgDir}
        rpgEngineRel={engineRel}
        rpgDir={gameDir}
        {openEngine}
        engineChoices={() => engineChoices('crpg')}
        {onOpenWorld} />
    {/key}
  {:else}
    <div class="waiting">{COMING[nav.current.module]}</div>
  {/if}
</div>

{#if index}<HoverCards {index} {fs} />{/if}

{#if gone.notice}
  <div class="gone" role="status">
    <span>{gone.notice}</span>
    <button type="button" aria-label="Dismiss" onclick={() => gone.dismiss()}>×</button>
  </div>
{/if}


{#if finding && index}
  <Finder {index} {fs} {nav} {storiesDir} {worldName} {engineRel} {only} {gameDir} {crpgEngineRel} {crpgDir} {openEngine} onClose={() => (finding = false)} {onShowShelf} {onTheme} {onDetails} {onShowLoading} />
{/if}

<style>
  .shell {
    height: 100%;
    display: flex;
    flex-direction: column;
  }
  header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-height: 60px;
    padding: 8px 16px;
    border-bottom: 1px solid var(--line);
    box-sizing: border-box;
  }
  .left,
  .right {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
  }
  .arrows {
    display: flex;
  }
  .arrows button {
    width: 40px;
    height: 40px;
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--text);
    background: none;
    border: 0;
  }
  .arrows button:disabled {
    opacity: 0.3;
    cursor: default;
  }
  .world-name {
    display: flex;
    align-items: center;
    gap: 8px;
    font-family: var(--font-display);
    font-size: calc(26px * var(--type));
    letter-spacing: 0.02em;
    color: var(--text);
    background: none;
    border: 0;
    border-radius: var(--round);
    padding: 6px 10px 6px 8px;
  }
  .world-name:hover {
    background: var(--surface);
  }
  .chevron {
    color: var(--muted);
    margin-top: 2px;
  }
  .world-name:hover .chevron {
    color: var(--text);
  }
  nav {
    display: flex;
    gap: 4px;
  }
  nav button {
    font-size: calc(14px * var(--type));
    color: var(--muted);
    background: none;
    border: 0;
    padding: 10px 14px;
    min-height: 40px;
  }
  nav .more-modules {
    padding-inline: 10px;
    opacity: 0.6;
  }
  nav .more-modules:hover {
    opacity: 1;
    color: var(--text);
  }
  nav button.on {
    color: var(--selected-fg);
    background: var(--selected-bg);
    font-weight: 700;
  }
  .waiting {
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--muted);
    padding: 0 24px;
    text-align: center;
  }
  .gear {
    flex: none;
    width: 36px;
    height: 36px;
    display: grid;
    place-items: center;
    padding: 0;
    color: var(--muted);
    background: var(--well);
    border: 1px solid var(--edge);
    border-radius: var(--round);
  }
  .gear:hover {
    color: var(--text);
  }
  .find {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: calc(13px * var(--type));
    color: var(--muted);
    background: var(--well);
    border: 1px solid var(--edge);
    border-radius: var(--round);
    padding: 7px 10px 7px 12px;
    min-height: 36px;
    min-width: 150px;
  }
  .find:hover {
    color: var(--text);
  }
  .find kbd {
    margin-left: auto;
    font-family: var(--font-label);
    font-size: calc(10px * var(--type));
    letter-spacing: 0.04em;
    opacity: 0.8;
  }
  .gone {
    position: fixed;
    left: 50%;
    bottom: 28px;
    transform: translateX(-50%);
    z-index: 25;
    display: flex;
    align-items: center;
    gap: 14px;
    max-width: min(640px, calc(100vw - 48px));
    padding: 10px 12px 10px 16px;
    color: var(--text);
    font-size: calc(13px * var(--type));
    background: var(--surface);
    border: 1px solid var(--edge);
    border-radius: var(--round);
    box-shadow: 0 10px 28px var(--scrim);
  }
  .gone button {
    padding: 0 6px;
    color: var(--muted);
    font-size: 18px;
    line-height: 1;
    background: none;
    border: 0;
    cursor: pointer;
  }
  .gone button:hover {
    color: var(--text);
  }
</style>
