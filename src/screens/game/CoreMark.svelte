<script lang="ts">
  /**
   * The one sign of whose a part of the book is (Cerys, November 21 and 29). It names the
   * owner and does nothing else. On a core part it is the base game's name, since an edit
   * there reaches every game built on it. Given `worldName`, it marks a part that is the
   * world's own. A rule's pill, which can hand the rule to a world, is OwnerMark.
   */
  let { engineName, worldName = '', brief = false }: { engineName: string; worldName?: string; /** The word Core in place of the name, where many sit in a column. */ brief?: boolean } = $props();
  const says = $derived(worldName ? `${worldName}'s own.` : `Core: ${engineName}'s. An edit here changes every game built on ${engineName}.`);
</script>

<span class="core" class:world={!!worldName} title={says} aria-label={says}>{worldName || (brief ? 'Core' : engineName)}</span>

<style>
  .core {
    flex: none;
    font-family: var(--font-label);
    font-size: calc(10.5px * var(--type));
    font-weight: 500;
    line-height: 1.7;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--structure);
    border: 1px solid var(--structure);
    border-radius: 999px;
    padding: 0 7px;
    white-space: nowrap;
    cursor: help;
  }
  .core.world {
    color: var(--accent);
    border-color: var(--accent);
  }
</style>
