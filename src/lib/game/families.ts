import type { FamilyRule, FamilySpec, Kind } from './elements.ts';
import type { Placed } from './game.ts';

/** One family in a kind's list: the elements that carry one of the family's tags. */
export interface Family {
  /** What tells this family from the others in its list, or '' for Other. */
  id: string;
  name: string;
  /** The tags that put an element in this family. A new element made in the family takes the first. */
  tags: string[];
  /** The elements listed directly in the family, its lead first. */
  elements: Placed[];
  /** Families inside this one, such as the skillsets inside a proficiency. */
  families: Family[];
  /** Every element in the family, at any depth. */
  count: number;
}

const tagsOf = (p: Placed) => p.element.tags.map((t) => t.toLowerCase());

/** The families a rule names, read off the game when the rule says where they come from. */
function specs(rule: FamilyRule, all: Placed[]): FamilySpec[] {
  if ('list' in rule) return rule.list;
  const [kind, tag] = [rule.from.slice(0, rule.from.indexOf('/')), rule.from.slice(rule.from.indexOf('/') + 1)];
  const seen = new Set<string>();
  const out: FamilySpec[] = [];
  for (const p of all) {
    const name = p.element.name.trim();
    if (p.element.kind !== kind || !tagsOf(p).includes(tag) || !name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    out.push({ name, tags: [name.toLowerCase()] });
  }
  return out;
}

/**
 * A kind's elements sorted into its families (Cerys, November 29), for a long list such
 * as chrome, where each controller type and the augments that work with it read as one
 * list. The kind names its families, by tag, or says which elements of the game they are
 * named for. An element joins the first family whose tag it carries, so a new element is
 * listed the moment it is tagged, and no list of members is kept anywhere. Elements with
 * none of the tags come last, under Other. A kind can sort each family once more, into
 * the families inside it. A kind with no families returns null.
 *
 * `all` is every element in play, which is where families named for elements are read from.
 */
export function familiesOf(kind: Kind, elements: Placed[], all: Placed[] = elements): Family[] | null {
  if (!kind.families) return null;
  const leadTag = kind.familyLead;
  const sort = (rule: FamilyRule, list: Placed[], inner: FamilyRule | null): { families: Family[]; rest: Placed[] } => {
    const named = specs(rule, all);
    const buckets = named.map(() => [] as Placed[]);
    const rest: Placed[] = [];
    for (const p of list) {
      const tags = tagsOf(p);
      const own = p.element.name.trim().toLowerCase();
      // An element a family is named for leads that family, and is never sorted into another.
      let at = named.findIndex((f) => f.tags.includes(own) && p.element.kind === kind.id && 'from' in rule && tags.includes(rule.from.slice(rule.from.indexOf('/') + 1)));
      if (at < 0) at = named.findIndex((f) => f.tags.some((t) => tags.includes(t)));
      if (at < 0) rest.push(p);
      else buckets[at].push(p);
    }
    const families = named.map((f, i): Family => {
      const lead = (p: Placed) => (f.tags.includes(p.element.name.trim().toLowerCase()) || (leadTag && tagsOf(p).includes(leadTag)) ? 0 : 1);
      const ordered = buckets[i].map((p, n) => ({ p, n })).sort((a, b) => lead(a.p) - lead(b.p) || a.n - b.n).map((x) => x.p);
      if (!inner) return { id: f.tags.join('+'), name: f.name, tags: f.tags, elements: ordered, families: [], count: ordered.length };
      // The family's own lead stays above the families inside it.
      const leads = ordered.filter((p) => lead(p) === 0);
      const within = sort(inner, ordered.filter((p) => lead(p) !== 0), null);
      return { id: f.tags.join('+'), name: f.name, tags: f.tags, elements: [...leads, ...within.rest], families: within.families, count: ordered.length };
    });
    return { families: families.filter((f) => f.count > 0), rest };
  };
  const { families, rest } = sort(kind.families, elements, kind.subfamilies ?? null);
  return rest.length ? [...families, { id: '', name: 'Other', tags: [], elements: rest, families: [], count: rest.length }] : families;
}

/** Every element in a family, its own first and then each family inside it, in order. */
export const membersOf = (f: Family): Placed[] => [...f.elements, ...f.families.flatMap(membersOf)];

/** The family at a path of ids, such as Physical and then Athlete, with the families walked to reach it. */
export function familyAt(families: Family[] | null, path: string[]): Family[] | null {
  const trail: Family[] = [];
  let list = families ?? [];
  for (const id of path) {
    const next = list.find((f) => f.id === id);
    if (!next) return null;
    trail.push(next);
    list = next.families;
  }
  return trail.length ? trail : null;
}
