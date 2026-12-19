<script lang="ts" module>
  /**
   * One appendix of a CRPG, as read from the RPG it plays by: a division's chapters with
   * their sections, or the kinds of aspect it lists with every aspect of each.
   */
  export interface Appendix {
    /** The division's reference in the CRPG's book, such as `division/the-protagonist`. */
    ref: string;
    name: string;
    intro: string;
    /** The RPG's name, such as Beautiful Disasters or Buddhapunk's RPG. */
    from: string;
    chapters: { name: string; intro: string; sections: { name: string; text: string }[] }[];
    catalog: { kind: string; aspects: { name: string; text: string }[] }[];
    /** Opens the division in its RPG, where it is written, or null when the RPG cannot be opened from here. */
    open: (() => void) | null;
    /** The division's file in its RPG, for Copy path, when it was found. */
    file?: { fs: object; path: string };
    /** Why the appendix could not be read, when it could not. */
    problem: string;
  }
</script>

<script lang="ts">
  import { renderPlain } from '../../lib/render';

  /**
   * A CRPG's appendix (Mike, December 13, 2026). The Protagonist and The Aspects come from
   * the RPG the CRPG plays by, and are written there alone, so this page reads them and
   * offers the way to the RPG to change them.
   */
  let { appendix }: { appendix: Appendix } = $props();
</script>

<article class="appendix">
  <p class="place">Appendix · from {appendix.from}</p>
  <h1 class="title">{appendix.name}</h1>
  <div class="where">
    <span>Written in {appendix.from}, so it is changed there and this page follows.</span>
    {#if appendix.open}<button type="button" onclick={appendix.open}>Open in RPG</button>{/if}
  </div>
  {#if appendix.problem}<p class="problem" role="alert">{appendix.problem}</p>{/if}
  {#if appendix.intro}<div class="text">{@html renderPlain(appendix.intro)}</div>{/if}
  {#each appendix.chapters as c, i (i)}
    <h2>{c.name}</h2>
    {#if c.intro}<div class="text">{@html renderPlain(c.intro)}</div>{/if}
    {#each c.sections as s, j (j)}
      <h3>{s.name}</h3>
      {#if s.text}<div class="text">{@html renderPlain(s.text)}</div>{/if}
    {/each}
  {/each}
  {#each appendix.catalog as c, i (i)}
    <h2>{c.kind}</h2>
    <dl>
      {#each c.aspects as a, j (j)}
        <dt>{a.name}</dt>
        {#if a.text}<dd>{a.text}</dd>{/if}
      {/each}
    </dl>
  {/each}
</article>

<style>
  .appendix {
    max-width: var(--measure, 760px);
    padding: 28px 32px 64px;
  }
  .place {
    margin: 0;
    font-family: var(--font-label);
    font-size: calc(11px * var(--type));
    color: var(--muted);
    text-transform: uppercase;
    letter-spacing: 0.08em;
  }
  .title {
    margin: 4px 0 8px;
    color: var(--title);
    font-family: var(--font-display);
    font-weight: 400;
    font-size: calc(48px * var(--type));
    line-height: 1.05;
  }
  .where {
    display: flex;
    align-items: baseline;
    gap: 12px;
    flex-wrap: wrap;
    padding: 8px 0 12px;
    border-bottom: 1px solid var(--line);
    font-size: calc(14px * var(--type));
    color: var(--muted);
  }
  .where button {
    font: inherit;
    color: var(--accent);
    background: none;
    border: 1px solid var(--edge);
    border-radius: var(--round);
    padding: 3px 10px;
  }
  .where button:hover {
    background: var(--surface);
  }
  h2 {
    margin: 28px 0 6px;
    font-family: var(--font-display);
    font-weight: 400;
    font-size: calc(28px * var(--type));
    color: var(--title);
  }
  h3 {
    margin: 18px 0 4px;
    font-size: calc(18px * var(--type));
  }
  .text {
    font-size: calc(16px * var(--type));
    line-height: 1.55;
  }
  dt {
    margin-top: 10px;
    font-weight: 600;
  }
  dd {
    margin: 2px 0 0;
    color: var(--muted);
  }
  .problem {
    color: var(--danger);
  }
</style>
