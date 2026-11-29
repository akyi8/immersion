import type { Kind } from './elements.ts';
import type { Placed } from './game.ts';

/** One family in a kind's list: the elements that carry the family's tag. */
export interface Family {
  /** The family's tag, or '' for the elements that carry none of the kind's family tags. */
  tag: string;
  name: string;
  elements: Placed[];
}

/** A tag as a heading: `inner layer` reads as Inner Layer. */
const heading = (tag: string) => tag.replace(/(^|[\s-])\S/g, (c) => c.toUpperCase());

/**
 * A kind's elements sorted into its families (Cerys, November 29), for a long list such
 * as chrome, where each controller type and the augments that work with it read as one
 * list. The kind names the tags that are families. An element joins the first family
 * whose tag it carries, so a new element is listed the moment it is tagged, and no list
 * of members is kept anywhere. Elements with none of the tags come last, under Other.
 * A kind with no families returns null.
 */
export function familiesOf(kind: Kind, elements: Placed[]): Family[] | null {
  if (!kind.families?.length) return null;
  const tagsOf = (p: Placed) => p.element.tags.map((t) => t.toLowerCase());
  const lead = (p: Placed) => (kind.familyLead && tagsOf(p).includes(kind.familyLead) ? 0 : 1);
  const out: Family[] = kind.families.map((tag) => ({ tag, name: heading(tag), elements: [] }));
  const other: Family = { tag: '', name: 'Other', elements: [] };
  for (const p of elements) {
    const tags = tagsOf(p);
    (out.find((f) => tags.includes(f.tag)) ?? other).elements.push(p);
  }
  for (const f of out) f.elements = f.elements.map((p, i) => ({ p, i })).sort((a, b) => lead(a.p) - lead(b.p) || a.i - b.i).map((x) => x.p);
  return [...out, other].filter((f) => f.elements.length > 0);
}
