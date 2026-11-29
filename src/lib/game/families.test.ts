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
  assert.deepEqual(again.families, kind.families);
  assert.equal(again.familyLead, 'frame');
});

test('a family can gather several tags under one name', () => {
  const k = readKind('gear', '---\nname: Gear\nfamilies: [ { name: Light, tags: [ lamp, wick ] }, rope ]\n---\n');
  const families = familiesOf(k, [el('a', 'gear, wick'), el('b', 'gear, rope'), el('c', 'gear, lamp')])!;
  assert.deepEqual(families.map((f) => [f.name, f.elements.map((p) => p.element.id)]), [['Light', ['a', 'c']], ['Rope', ['b']]]);
  assert.deepEqual(readKind('gear', writeKind(k)).families, k.families);
});

test('families can be read off the game, and hold families inside them', () => {
  const k = readKind('gear', '---\nname: Gear\nfamilies: gear/trade\nsubfamilies: gear/craft\n---\n');
  const named = (id: string, name: string, tags: string): Placed => {
    const p = el(id, tags);
    return { ...p, element: { ...p.element, name } };
  };
  const all = [
    named('fishing', 'Fishing', 'gear, trade, fishing'),
    named('netting', 'Netting', 'gear, craft, fishing, netting'),
    named('mending', 'Mending', 'gear, fishing, netting'),
    named('casting', 'Casting', 'gear, fishing, netting'),
    named('bait', 'Bait', 'gear, fishing'),
    named('piloting', 'Piloting', 'gear, trade, piloting'),
  ];
  const families = familiesOf(k, all)!;
  assert.deepEqual(families.map((f) => [f.name, f.count]), [['Fishing', 5], ['Piloting', 1]]);
  const fishing = families[0];
  assert.deepEqual(fishing.elements.map((p) => p.element.name), ['Fishing', 'Bait']);
  assert.deepEqual(fishing.families.map((f) => [f.name, f.elements.map((p) => p.element.name)]), [['Netting', ['Netting', 'Mending', 'Casting']]]);
  assert.deepEqual(readKind('gear', writeKind(k)).subfamilies, { from: 'gear/craft' });
});
