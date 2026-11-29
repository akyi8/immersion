<script lang="ts">
  import { DropdownMenu } from 'bits-ui';
  import { getContext } from 'svelte';
  import { owned, type Placed } from '../../lib/game/game';
  import CoreMark from './CoreMark.svelte';
  import { OWNER, type Owner } from './links';

  /**
   * Whose text a core rule's is (Cerys, November 29). Every rule has one owner: the base
   * game, or the world whose book is open. In a world's book the pill names the owner, and
   * on a rule the base game owns it opens to hand the rule to the world, which starts the
   * world's text from the base game's. The pill does not hand a rule back: that is
   * "Give back" in the rule's menu, so it cannot happen by a slip.
   */
  let {
    rule,
    worldPiece,
    inWorld,
    engineName,
    worldName,
  }: { rule: Placed; worldPiece: Placed | null; inWorld: boolean; engineName: string; worldName: string } = $props();

  const owner = getContext<Owner | undefined>(OWNER);
  const mine = $derived(owned(worldPiece));
</script>

{#if !inWorld || !owner}
  <CoreMark {engineName} />
{:else if mine}
  <span class="pill world" title="{worldName} owns this section, so {worldName}'s text is what prints here. Give back, in the section's menu, returns it to {engineName}.">{worldName}</span>
{:else}
  <DropdownMenu.Root>
    <DropdownMenu.Trigger class="owner-pill" title="{engineName} owns this section. Open to hand it to {worldName}." aria-label="Owner: {engineName}. Change the owner of {rule.element.name}">
      {engineName} <span aria-hidden="true">▾</span>
    </DropdownMenu.Trigger>
    <DropdownMenu.Portal>
      <DropdownMenu.Content class="owner-menu" align="start" sideOffset={4}>
        <DropdownMenu.Item class="owner-item current" disabled>
          <span class="tick" aria-hidden="true">✓</span>
          <span><b>{engineName}</b><small>Every world prints this text.</small></span>
        </DropdownMenu.Item>
        <DropdownMenu.Item class="owner-item" onSelect={() => void owner.take(rule)}>
          <span class="tick" aria-hidden="true"></span>
          <span><b>{worldName}</b><small>{worldName} takes this section over, starting from {engineName}'s text. Changes to {engineName}'s text stop reaching it.</small></span>
        </DropdownMenu.Item>
      </DropdownMenu.Content>
    </DropdownMenu.Portal>
  </DropdownMenu.Root>
{/if}

<style>
  .pill,
  :global(.owner-pill) {
    flex: none;
    font-family: var(--font-label);
    font-size: calc(10.5px * var(--type));
    font-weight: 500;
    line-height: 1.7;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--structure);
    background: none;
    border: 1px solid var(--structure);
    border-radius: 999px;
    padding: 0 7px;
    white-space: nowrap;
  }
  .pill.world {
    color: var(--accent);
    border-color: var(--accent);
    cursor: help;
  }
  :global(.owner-pill) {
    cursor: pointer;
  }
  :global(.owner-pill:hover),
  :global(.owner-pill[data-state='open']) {
    background: var(--well);
  }
  :global(.owner-menu) {
    z-index: 60;
    width: 300px;
    padding: 4px;
    background: var(--surface);
    border: 1px solid var(--edge);
    border-radius: var(--round-box, var(--round));
    box-shadow: 0 8px 24px rgb(0 0 0 / 0.35);
  }
  :global(.owner-item) {
    display: grid;
    grid-template-columns: 16px minmax(0, 1fr);
    gap: 8px;
    padding: 8px 10px;
    border-radius: var(--round);
    font-size: calc(14px * var(--type));
    color: var(--text);
    cursor: pointer;
    outline: none;
  }
  :global(.owner-item.current) {
    cursor: default;
  }
  :global(.owner-item[data-highlighted]) {
    background: var(--well);
  }
  :global(.owner-item b) {
    display: block;
    font-weight: 700;
  }
  :global(.owner-item small) {
    display: block;
    margin-top: 2px;
    font-size: calc(12.5px * var(--type));
    line-height: 1.4;
    color: var(--text-soft);
  }
  :global(.owner-item .tick) {
    color: var(--structure);
  }
</style>
