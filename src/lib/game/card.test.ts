import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readElement, readKind, withChanges, withOldHalves } from './elements.ts';
import { cardOf } from './card.ts';

const gear = readKind(
  'gear',
  '---\nname: Gear\nplural: Gear\nfields:\n  - { key: prerequisite, label: Prerequisite, type: line }\n  - { key: flavor, label: Flavor, type: text }\n  - { key: rules, label: Rules, type: list }\n  - { key: consequences, label: Consequences, type: list }\n  - { key: darkened_flavor, label: "Flavor (Darkened)", type: text }\n  - { key: darkened_rules, label: "Rules (Darkened)", type: list }\n  - { key: recovery, label: Recovery, type: text }\nlayout: [ flavor, rules, body ]\n---\n',
);
const keyword = readKind('keyword', '---\nname: Keyword\nplural: Keywords\nfields:\n  - { key: reminder, label: Reminder, type: line }\n---\n');

test('an aspect reads as a card with a lit face and a darkened face', () => {
  const lamp = readElement(
    'elements/gear/storm-lamp.md',
    '---\nname: Storm Lamp\nkind: gear\ntags: [ harbor, gear, tool ]\nflavor: A brass lamp with a shutter.\nrules:\n  - "**Tool**."\n  - "**Legal**."\nconsequences: [ "**8:** Someone answers your light." ]\ndarkened_flavor: The lamp is cold.\nrecovery: A flask of oil.\n---\n\nThe page, which the card does not hold.\n',
  );
  const card = cardOf(lamp, gear)!;
  assert.equal(card.name, 'Storm Lamp');
  assert.equal(card.kind, 'Gear');
  assert.deepEqual(card.tags, ['harbor', 'tool'], "the kind's own tag is left off, since the card names the kind");
  assert.deepEqual(card.lit, { flavor: 'A brass lamp with a shutter.', protagonist: [], narrator: [], rules: ['**Tool**.', '**Legal**.'], consequences: ['**8:** Someone answers your light.'] });
  assert.deepEqual(card.dark, { flavor: 'The lamp is cold.', protagonist: [], narrator: [], rules: [], consequences: [] });
  assert.equal(card.recovery, 'A flask of oil.');
  assert.equal(card.hasDark, true);
});

test('an aspect with nothing darkened has one face, and a keyword has no card', () => {
  const rope = readElement('elements/gear/rope.md', '---\nname: Rope\nkind: gear\nrules: "One line\\nAnother"\n---\n');
  const card = cardOf(rope, gear)!;
  assert.equal(card.hasDark, false);
  assert.deepEqual(card.lit.rules, ['One line', 'Another'], 'rules typed as one text read line by line');
  const trouble = readElement('elements/keyword/trouble.md', '---\nname: Trouble\nkind: keyword\n---\n');
  assert.equal(cardOf(trouble, keyword), null);
  assert.equal(cardOf(trouble, null), null);
});

const halved = readKind(
  'gear',
  '---\nname: Gear\nfields:\n  - { key: flavor, label: Flavor, type: text }\n  - { key: protagonist, label: Protagonist, type: list }\n  - { key: narrator, label: Narrator, type: list }\n  - { key: darkened_protagonist, label: "Protagonist (Darkened)", type: list }\n  - { key: darkened_narrator, label: "Narrator (Darkened)", type: list }\nlayout: [ flavor, protagonist, narrator, darkened_protagonist, darkened_narrator, body ]\n---\n',
);
const OLD = '---\nname: Rope\nkind: gear\nrules:\n  - "**Tool**."\nconsequences:\n  - "**1:** It frays."\ndarkened_rules:\n  - "It holds nothing."\n---\n\nThe page.\n';

test('an aspect reads as its two halves, lit and darkened', () => {
  const lamp = readElement(
    'elements/gear/lamp.md',
    '---\nname: Lamp\nkind: gear\nprotagonist: [ "**Tool**.", "**On 8**: Someone answers." ]\nnarrator: [ "**On 1**: Someone else does." ]\ndarkened_narrator: [ "It gutters." ]\n---\n',
  );
  const card = cardOf(lamp, halved)!;
  assert.deepEqual(card.lit.protagonist, ['**Tool**.', '**On 8**: Someone answers.']);
  assert.deepEqual(card.lit.narrator, ['**On 1**: Someone else does.']);
  assert.deepEqual(card.dark.narrator, ['It gutters.']);
  assert.equal(card.hasDark, true, 'a darkened half alone is enough for a second face');
  assert.equal(withOldHalves(halved, [lamp]), halved, 'an aspect with nothing left in the old halves needs no box for them');
});

test('an old file under the new halves shows all it says, on its card and in its form', () => {
  const rope = readElement('elements/gear/rope.md', OLD);
  const card = cardOf(rope, halved)!;
  assert.deepEqual(card.lit.rules, ['**Tool**.']);
  assert.deepEqual(card.lit.consequences, ['**1:** It frays.']);
  assert.deepEqual(card.dark.rules, ['It holds nothing.']);
  const kind = withOldHalves(halved, [rope]);
  assert.deepEqual(kind.layout, ['flavor', 'rules', 'consequences', 'protagonist', 'narrator', 'darkened_rules', 'darkened_protagonist', 'darkened_narrator', 'body']);
  assert.deepEqual(kind.fields.map((f) => f.key), ['flavor', 'rules', 'consequences', 'protagonist', 'narrator', 'darkened_rules', 'darkened_protagonist', 'darkened_narrator']);
  assert.equal(withOldHalves(gear, [rope]), gear, 'a game whose kinds still have the old halves is left as it is');
});

test('saving an old file keeps every line, and moving a line moves only that line', () => {
  const rope = readElement('elements/gear/rope.md', OLD);
  const merge = () => null;
  const named = withChanges(OLD, rope, { ...rope, name: 'Line' }, merge);
  assert.equal(named, OLD.replace('name: Rope', 'name: Line'));
  const moved = withChanges(OLD, rope, { ...rope, fields: { ...rope.fields, consequences: [], narrator: ['**1:** It frays.'] } }, merge);
  const back = readElement(rope.path, moved);
  assert.deepEqual(back.fields.rules, ['**Tool**.']);
  assert.deepEqual(back.fields.narrator, ['**1:** It frays.']);
  assert.deepEqual(back.fields.darkened_rules, ['It holds nothing.']);
  assert.equal(back.fields.consequences, undefined);
  assert.equal(back.flavor, 'The page.');
});
