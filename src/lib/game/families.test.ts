import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readElement, readKind, writeKind } from './elements.ts';
import { familiesOf } from './families.ts';
import type { Placed } from './game.ts';

const kind = readKind('gear', '---\nname: Gear\nfamilies: [ Lamp, rope ]\nfamily_lead: frame\n---\n');
const el = (id: string, tags: string): Placed => ({
  key: `engine:gear/${id}`,
  origin: 'engine',
  element: readElement(`elements/gear/${id}.md`, `---\nname: ${id}\nkind: gear\ntags: [ ${tags} ]\n---\n`),
  setAside: false,
  reskinnedBy: null,
  base: null,
  image: null,
});

test('a kind sorts its elements into families by tag, with the lead first and the rest under Other', () => {
  const list = [el('wick', 'gear, lamp'), el('storm-lamp', 'gear, lamp, frame'), el('coil', 'gear, rope'), el('salt-knife', 'gear')];
  const families = familiesOf(kind, list)!;
  assert.deepEqual(families.map((f) => [f.name, f.elements.map((p) => p.element.id)]), [
    ['Lamp', ['storm-lamp', 'wick']],
    ['Rope', ['coil']],
    ['Other', ['salt-knife']],
  ]);
  assert.equal(familiesOf(readKind('need', '---\nname: Need\n---\n'), list), null);
});

test('a kind file keeps its families when the app writes it', () => {
  const again = readKind('gear', writeKind(kind));
  assert.deepEqual(again.families, ['lamp', 'rope']);
  assert.equal(again.familyLead, 'frame');
});
