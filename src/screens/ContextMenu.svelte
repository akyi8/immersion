<script lang="ts">
  import { tick } from 'svelte';
  import { browserMenuFits, contextMenu } from '../lib/contextMenu.svelte';
  import { copied } from '../lib/copyPath.svelte';

  // The one right-click menu, placed at the pointer and kept inside the window.
  let menu: HTMLDivElement | undefined = $state();
  let left = $state(0);
  let top = $state(0);

  $effect(() => {
    if (!contextMenu.open) return;
    left = contextMenu.x;
    top = contextMenu.y;
    tick().then(() => {
      if (!menu) return;
      const box = menu.getBoundingClientRect();
      left = Math.min(left, window.innerWidth - box.width - 8);
      top = Math.min(top, window.innerHeight - box.height - 8);
      menu.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    });
  });

  function choose(run: () => void) {
    contextMenu.close();
    run();
  }

  function onkey(event: KeyboardEvent) {
    if (!contextMenu.open || !menu) return;
    if (event.key === 'Escape') {
      // Escape is answered here, so the page under the menu stays open.
      event.preventDefault();
      return contextMenu.close();
    }
    // Tab leaves a menu, as it does everywhere else on the computer.
    if (event.key === 'Tab') return contextMenu.close();
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const buttons = [...menu.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const to = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : (at + (event.key === 'ArrowDown' ? 1 : buttons.length - 1)) % buttons.length;
    buttons[to]?.focus();
  }
</script>

<!-- One rule for every module: a right click that no row answered shows nothing, unless it is in text being written or over selected text (Mike, December 13, 2026). -->
<svelte:window onkeydown={onkey} onresize={() => contextMenu.close()} oncontextmenu={(e) => !e.defaultPrevented && !browserMenuFits(e.target) && e.preventDefault()} />

{#if contextMenu.open}
  <div class="catch" role="presentation" onmousedown={() => contextMenu.close()} oncontextmenu={(e) => (e.preventDefault(), contextMenu.close())}></div>
  <div class="menu" role="menu" bind:this={menu} style:left="{left}px" style:top="{top}px">
    {#each contextMenu.items as item}
      {#if item === 'separator'}
        <div class="separator" role="separator"></div>
      {:else}
        <button type="button" role="menuitem" disabled={item.disabled} onclick={() => choose(item.run)}>{item.label}</button>
      {/if}
    {/each}
  </div>
{/if}

<!-- What Copy path just put on the clipboard (Mike, December 19, 2026). It can be selected, which is the way out when copying is refused. -->
{#if copied.text}
  <div class="copied" class:problem={copied.problem} role="status" onmouseenter={() => copied.hold()} onmouseleave={() => copied.release()}>
    <span class="what">{copied.problem ? 'Copying was refused here. Select the path to copy it by hand:' : 'Copied'}</span>
    <span class="path">{copied.text}</span>
  </div>
{/if}

<style>
  .catch {
    position: fixed;
    inset: 0;
    z-index: 30;
  }
  .menu {
    position: fixed;
    z-index: 31;
    display: flex;
    flex-direction: column;
    min-width: 200px;
    padding: 4px;
    background: var(--surface);
    border: 1px solid var(--edge);
    border-radius: var(--round);
    box-shadow: 0 10px 28px var(--scrim);
  }
  button {
    text-align: left;
    font-size: calc(14px * var(--type));
    color: var(--text);
    background: none;
    border: 0;
    padding: 8px 12px;
    min-height: 34px;
  }
  button:hover:not(:disabled),
  button:focus-visible {
    outline: none;
    background: var(--structure-deep);
    color: var(--structure-soft);
  }
  button:disabled {
    color: var(--muted);
    opacity: 0.5;
    cursor: default;
  }
  .copied {
    position: fixed;
    z-index: 32;
    left: 50%;
    bottom: 24px;
    transform: translateX(-50%);
    display: flex;
    flex-wrap: wrap;
    gap: 4px 10px;
    align-items: baseline;
    max-width: min(720px, calc(100vw - 48px));
    padding: 10px 14px;
    background: var(--surface);
    border: 1px solid var(--edge);
    border-radius: var(--round);
    box-shadow: 0 10px 28px var(--scrim);
    font-size: calc(13px * var(--type));
    user-select: text;
  }
  .copied .what {
    flex: none;
    color: var(--muted);
  }
  .copied.problem .what {
    color: var(--danger);
  }
  .copied .path {
    color: var(--text);
    overflow-wrap: anywhere;
  }
  .separator {
    height: 1px;
    margin: 4px 6px;
    background: var(--rule);
  }
</style>
