import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryFs } from '../fs/memory.ts';
import { fileToFolder } from './book.ts';
import { groupsOf } from './groups.ts';
import { buildStoryIndex } from './index.ts';
import { makeFolder, renameSeries } from './manage.ts';
import { seriesSource } from './outlineSource.ts';
import { addToSeries, seriesMembers, seriesNames, takeOutOfSeries, withSeries } from './series.ts';

const read = async (fs: MemoryFs) => (await buildStoryIndex(fs, 'stories')).manuscripts;
const of = (all: Awaited<ReturnType<typeof read>>, title: string) => all.find((m) => m.title === title)!;

/** A series of two manuscripts with a note between them, a loose manuscript, and a loose note. */
const world = () =>
  new MemoryFs({
    'world.md': '---\nname: W\nseries_threads:\n  Shorts:\n    - Main plot\n    - Mara\n---\n\n# W\n',
    'stories/the-pier/book.md': '---\nseries: Shorts\nnumber: 1\nseries_word: Tale\npart_word: Part\n---\n\n# The Pier\n',
    'stories/the-pier/01-part-1.md': '# Part 1\n\nFive words are in here.\n',
    'stories/salt.md': '---\nseries: Shorts\nnumber: 2\nseries_word: Tale\n---\n\n# Salt\n\n> [!outline]- Mara\n> She waits.\n\nThree words here.\n',
    'stories/finished/fog/book.md': '---\nseries: Shorts\nnumber: 3\nseries_word: Tale\npart_word: Part\n---\n\n# Fog\n',
    'stories/alone/book.md': '# Alone\n',
    'stories/a-loose-page.md': '# A Loose Page\n\nWords.\n',
  });

test('a note belongs to a series through its own header, and still reads as a note', async () => {
  const salt = of(await read(world()), 'Salt');
  assert.deepEqual([salt.kind, salt.series, salt.number, salt.seriesWord], ['file', 'Shorts', 2, 'Tale']);
  // The header and the beat are not words of the story. The title is counted, as in any note.
  assert.equal(salt.words, 4);
});

// Mike, December 22, 2026: "a series and a story in that sequence makes the story look
// like its part of the series."
test('a tab lists series, then manuscripts, then notes, and a loose note is never under a series', async () => {
  const groups = groupsOf((await read(world())).filter((m) => m.place === 'desk'));
  assert.deepEqual(
    groups.map((g) => [g.label, g.rows.map((r) => (r.kind === 'series' ? [r.name, r.books.map((b) => b.title)] : r.m.title))]),
    [
      ['Series', [['Shorts', ['The Pier', 'Salt']]]],
      ['Manuscripts', ['Alone']],
      ['Notes', ['A Loose Page']],
    ],
  );
  assert.deepEqual(groupsOf([]), []);
});

test('groups sort by name without a leading The', async () => {
  const fs = new MemoryFs({ 'stories/b.md': '# Boats\n', 'stories/a.md': '# The Anchor\n', 'stories/c.md': '# cable\n' });
  assert.deepEqual(groupsOf(await read(fs))[0].rows.map((r) => r.kind === 'piece' && r.m.title), ['The Anchor', 'Boats', 'cable']);
});

test('adding a note to a series gives it the next number and the series\' word, and leaves its text alone', async () => {
  const fs = world();
  let all = await read(fs);
  await addToSeries(fs, all, of(all, 'A Loose Page'), 'shorts');
  assert.equal(await fs.readText('stories/a-loose-page.md'), '---\nseries: Shorts\nnumber: 4\nseries_word: Tale\n---\n\n# A Loose Page\n\nWords.\n');
  all = await read(fs);
  await takeOutOfSeries(fs, all, of(all, 'A Loose Page'));
  assert.equal(await fs.readText('stories/a-loose-page.md'), '# A Loose Page\n\nWords.\n');
});

test('a note can start a series, and a manuscript with no title page gains one when it joins', async () => {
  const fs = new MemoryFs({ 'stories/one.md': '# One\n', 'stories/ink/01-a.md': '# A\n' });
  let all = await read(fs);
  await addToSeries(fs, all, of(all, 'One'), '  Night   Shorts ');
  all = await read(fs);
  assert.deepEqual(seriesNames(all), ['Night Shorts']);
  await addToSeries(fs, all, of(all, 'Ink'), 'Night Shorts');
  assert.equal(await fs.readText('stories/ink/book.md'), '---\nseries: Night Shorts\nnumber: 2\n---\n\n# Ink\n');
});

test('taking one out moves the later ones up by one and keeps its files where they are', async () => {
  const fs = world();
  let all = await read(fs);
  await takeOutOfSeries(fs, all, of(all, 'The Pier'));
  assert.equal(await fs.readText('stories/the-pier/book.md'), '---\npart_word: Part\n---\n\n# The Pier\n');
  all = await read(fs);
  assert.deepEqual(seriesMembers(all, 'Shorts').map((m) => [m.title, m.number]), [['Salt', 1], ['Fog', 2]]);
});

test('a number shared by two is not closed up, and numbers skipped on purpose stay skipped', async () => {
  const fs = new MemoryFs({
    'stories/a.md': '---\nseries: S\nnumber: 1\n---\n\n# A\n',
    'stories/b.md': '---\nseries: S\nnumber: 1\n---\n\n# B\n',
    'stories/c.md': '---\nseries: S\nnumber: 2\n---\n\n# C\n',
    'stories/d.md': '---\nseries: S\nnumber: 9\n---\n\n# D\n',
  });
  let all = await read(fs);
  await takeOutOfSeries(fs, all, of(all, 'A'));
  all = await read(fs);
  assert.deepEqual(seriesMembers(all, 'S').map((m) => m.number), [1, 2, 9]);
  await takeOutOfSeries(fs, all, of(all, 'C'));
  assert.deepEqual(seriesMembers(await read(fs), 'S').map((m) => m.number), [1, 8]);
});

test('a header that cannot be read is left alone', () => {
  assert.throws(() => withSeries('---\ntitle: The Boy: notes: more\n  bad\n---\n\n# The Boy\n', { series: 'S', number: 1, seriesWord: 'Story' }), /nothing was changed/);
  assert.equal(withSeries('\n# The Boy\n', null), '\n# The Boy\n');
});

test('a note is a card on the series board: order, beats, threads, structure, and word', async () => {
  const fs = world();
  const board = seriesSource(fs, 'stories', 'Shorts');
  assert.deepEqual((await board.load()).map((c) => [c.title, c.path, c.beats]), [
    ['The Pier', 'stories/the-pier/book.md', {}],
    ['Salt', 'stories/salt.md', { Mara: 'She waits.' }],
    ['Fog', 'stories/finished/fog/book.md', {}],
  ]);
  await board.setBeat(1, '', 'The tide goes out.');
  await board.setStage!(1, 'four-acts', 'act-1');
  await board.move(1, 0);
  await board.renameThread('Mara', 'Mara\'s arc');
  await board.setSeriesWord!('Episode');
  const salt = await fs.readText('stories/salt.md');
  assert.match(salt, /series: Shorts\nnumber: 1\nseries_word: Episode\nseries_stages:\n {2}four-acts: act-1\n---/);
  assert.match(salt, /# Salt\n\n> \[!outline\]-[^\n]*\n[\s\S]*Three words here\.\n$/);
  assert.match(salt, /> The tide goes out\./);
  assert.match(salt, /> \[!outline\]- Mara's arc\n> She waits\./);
  // Notes have no parts, so only the manuscripts say what theirs are called.
  assert.deepEqual(await board.partWords!(), ['Part']);
  await board.setPartWord!('Chapter');
  assert.doesNotMatch(await fs.readText('stories/salt.md'), /part_word/);
  assert.equal(await fs.readText('stories/the-pier/01-part-1.md'), '# Chapter 1\n\nFive words are in here.\n');
});

test('a new card is the kind of thing the last one is', async () => {
  const fs = world();
  await fs.writeText('stories/tale-5.md', '# Taken\n');
  const board = seriesSource(fs, 'stories', 'Shorts');
  assert.equal((await board.add()).path, 'stories/tale-4/book.md');
  await board.move(1, 3);
  assert.equal((await board.add()).path, 'stories/tale-6.md');
  assert.equal(await fs.readText('stories/tale-6.md'), '---\nseries: Shorts\nnumber: 5\nseries_word: Tale\n---\n\n# Tale 6\n\n');
  assert.equal(await fs.readText('stories/tale-5.md'), '# Taken\n');
});

test('a beat on a note with no heading gives it one, and keeps its text', async () => {
  const fs = new MemoryFs({ 'world.md': '# W\n', 'stories/rain.md': '---\nseries: S\nnumber: 1\n---\nIt rained.\n' });
  await seriesSource(fs, 'stories', 'S').setBeat(0, '', 'Rain.');
  assert.equal(await fs.readText('stories/rain.md'), '---\nseries: S\nnumber: 1\n---\n# Rain\n\n> [!outline]-\n> Rain.\n\nIt rained.\n');
});

test('renaming a series reaches its notes', async () => {
  const fs = world();
  await renameSeries(fs, 'stories', 'Shorts', 'Night Shorts');
  assert.deepEqual(seriesMembers(await read(fs), 'Night Shorts').length, 3);
  assert.match(await fs.readText('stories/salt.md'), /series: Night Shorts/);
});

test('a note made into a manuscript keeps its series, its number, and its beats on the board', async () => {
  const fs = world();
  const folder = await makeFolder(fs, 'stories/salt.md', 'stories', 'stories');
  const book = await fs.readText(`${folder}/book.md`);
  assert.match(book, /series: Shorts\nnumber: 2\nseries_word: Tale/);
  assert.match(book, /# Salt\n\n> \[!outline\]- Mara\n> She waits\./);
  assert.equal(await fs.readText(`${folder}/01-chapter-1.md`), '# Chapter 1\n\nThree words here.\n');
  assert.deepEqual(seriesMembers(await read(fs), 'Shorts').map((m) => m.title), ['The Pier', 'Salt', 'Fog']);
});

test('a note in no series keeps its beat with its first chapter, as before', () => {
  const { files } = fileToFolder('# Salt\n\n> [!outline]-\n> She waits.\n\nText.\n', 'salt.md');
  assert.equal(files['book.md'], '# Salt\n');
  assert.equal(files['01-chapter-1.md'], '# Chapter 1\n\n> [!outline]-\n> She waits.\n\nText.\n');
});
