import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MentionScanner } from './scanner.ts';
import { parseEntry, nameFromFile } from './parse.ts';

const scanner = new MentionScanner([
  { text: 'Marta "Wren" Okafor', id: 'wren' },
  { text: 'Marta', id: 'wren' },
  { text: 'Wren', id: 'wren' },
  { text: 'Jonah Vale', id: 'jonah' },
  { text: 'Jonah', id: 'jonah' },
  { text: 'Rook', id: 'rook' },
  { text: 'Harrowgate', id: 'town' },
  { text: 'the narrows', id: 'town' },
]);

const named = (text: string) => scanner.find(text).map((m) => text.slice(m.start, m.end));

test('the longest overlapping name wins', () => {
  assert.deepEqual(named('the courier Marta "Wren" Okafor arrived'), ['Marta "Wren" Okafor']);
});

test('capitalized names match only with their capitalization', () => {
  assert.deepEqual(named('she moved the rook in Harrowgate'), ['Harrowgate']);
});

test('lowercase aliases match in any case', () => {
  assert.deepEqual(named('The Narrows flooded'), ['The Narrows']);
});

test('possessives match and partial words do not', () => {
  assert.deepEqual(named("Jonah's coat, Jonahville, Wrens"), ['Jonah']);
});

test('idsIn lists each entry once in order', () => {
  assert.deepEqual(scanner.idsIn('Wren met Jonah Vale. Marta laughed.'), ['wren', 'jonah']);
});

test('aliases come from the bold line and the title from the first heading', () => {
  const body = '# Marta "Wren" Okafor\n**Aliases:** Marta, Wren, Birdie\n---\n## Introduction\nMarta "Wren" Okafor carries messages nobody else will.\n';
  const e = parseEntry({}, body, 'wren-okafor.md');
  assert.equal(e.name, 'Marta "Wren" Okafor');
  assert.deepEqual(e.aliases, ['Marta', 'Wren', 'Birdie']);
  assert.equal(e.summary, 'Marta "Wren" Okafor carries messages nobody else will.');
  assert.ok(!e.body.includes('Aliases'));
});

test('a repeated title heading is dropped and field lines are skipped for the summary', () => {
  const body = '# Ilse Brandt\n\n# Ilse Brandt\n\n**Role:** The ferry captain.\n\n## First Appearance\n\nShe boards the ferry.\n';
  const e = parseEntry({}, body, 'ilse-brandt.md');
  assert.equal(e.name, 'Ilse Brandt');
  assert.ok(!e.body.startsWith('#'));
  assert.equal(e.summary, 'She boards the ferry.');
});

test('YAML aliases and names are honored', () => {
  const e = parseEntry({ name: 'Tomas Reyes', aliases: ['Rook'] }, 'A smuggler.', 'tomas-reyes.md');
  assert.equal(e.name, 'Tomas Reyes');
  assert.deepEqual(e.aliases, ['Rook']);
});

test('file names become readable names', () => {
  assert.equal(nameFromFile('the-salt-market.md'), 'The Salt Market');
});

import { slugify } from '../slug.ts';

test('names become safe file names', () => {
  assert.equal(slugify('Tomas Reyes'), 'tomas-reyes');
  assert.equal(slugify('Marta "Wren" Okafor'), 'marta-wren-okafor');
  assert.equal(slugify("Harvey's"), 'harveys');
  assert.equal(slugify('Café Noir'), 'cafe-noir');
  assert.equal(slugify('  ?? '), '');
});

test('a possessive links the name, with either kind of apostrophe', () => {
  const s = new MentionScanner([{ text: 'Harrowgate', id: 'h' }]);
  for (const text of ["Harrowgate's fog", 'Harrowgate’s fog', "the Harrowgates' fog"]) assert.deepEqual(s.idsIn(text), text.includes('gates') ? [] : ['h']);
  const m = s.find("Harrowgate's fog")[0];
  assert.equal("Harrowgate's fog".slice(m.start, m.end), 'Harrowgate');
});

test('a paragraph links each name once, where it is first said', () => {
  const s = new MentionScanner([
    { text: 'Harrowgate', id: 'h' },
    { text: 'Salt Market', id: 'm' },
  ]);
  const text = 'Harrowgate wakes early. The Salt Market opens before Harrowgate does, and the Salt Market closes at dusk.';
  assert.deepEqual(
    s.firsts(text).map((m) => text.slice(m.start, m.end)),
    ['Harrowgate', 'Salt Market'],
  );
  assert.equal(s.find(text).length, 4);
  // A paragraph scanned in pieces, such as around bold text, still links a name once.
  const seen = new Set<string>();
  assert.equal(s.firsts('Harrowgate at dawn, ', seen).length, 1);
  assert.equal(s.firsts('and Harrowgate at dusk.', seen).length, 0);
});
