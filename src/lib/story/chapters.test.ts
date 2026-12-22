import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryFs } from '../fs/memory.ts';
import { moveChapterOut, moveChapterTo, moveNoteInto, renumberChapters } from './chapters.ts';
import { buildStoryIndex } from './index.ts';

// Mike, December 22, 2026: "I seem to be unable to move a note/short story out of its
// manuscript or series."

const KILOBYTES = '---\nstages:\n  four-acts: act-2\n---\n\n# Kilobytes\n\n> [!outline]-\n> She counts what is left.\n\n> [!outline]- Mara\'s arc\n> Mara lies.\n\nIt was late.\n\n\n## Later\n\nStill late.  \n';

const world = () =>
  new MemoryFs({
    'stories/ideas/punks/book.md': '# Punks\n',
    'stories/ideas/punks/01-ink.md': '# Ink\n\nOne.\n',
    'stories/ideas/punks/02-kilobytes.md': KILOBYTES,
    'stories/ideas/punks/03-rooftops.md': '# Rooftops\n\nThree.\n',
    'stories/the-crossing/book.md': '# The Crossing\n',
    'stories/the-crossing/01-chapter-1.md': '# Chapter 1\n',
    'stories/the-crossing/part-two/02-landfall.md': '# Landfall\n',
    'stories/salt.md': '# Salt\n\nA short story.\n',
  });
const piece = async (fs: MemoryFs, title: string) => (await buildStoryIndex(fs, 'stories')).manuscripts.find((m) => m.title === title)!;
const names = async (fs: MemoryFs, dir: string) => (await fs.readDir(dir)).map((e) => e.name).sort();

test('a chapter moves out to its own page beside its manuscript, word for word, and the rest close up', async () => {
  const fs = world();
  const went = new Map<string, string>();
  const to = await moveChapterOut(fs, await piece(fs, 'Punks'), 'stories/ideas/punks/02-kilobytes.md', 'stories', went);
  assert.equal(to, 'stories/ideas/kilobytes.md');
  assert.equal(await fs.readText(to), KILOBYTES);
  assert.deepEqual(await names(fs, 'stories/ideas/punks'), ['01-ink.md', '02-rooftops.md', 'book.md']);
  // Whatever is open follows both files that changed their names.
  assert.deepEqual([...went], [
    ['stories/ideas/punks/02-kilobytes.md', 'stories/ideas/kilobytes.md'],
    ['stories/ideas/punks/03-rooftops.md', 'stories/ideas/punks/02-rooftops.md'],
  ]);
  const note = await piece(fs, 'Kilobytes');
  assert.equal(note.kind, 'file');
  assert.equal(note.place, 'drawer');
});

test('a chapter never lands on a page or a folder that is already there', async () => {
  const fs = world();
  await fs.writeText('stories/ideas/ink.md', '# Ink\n\nAnother Ink.\n');
  await fs.writeText('stories/ideas/rooftops/book.md', '# Rooftops\n');
  assert.equal(await moveChapterOut(fs, await piece(fs, 'Punks'), 'stories/ideas/punks/01-ink.md', 'stories'), 'stories/ideas/ink-2.md');
  assert.equal(await fs.readText('stories/ideas/ink.md'), '# Ink\n\nAnother Ink.\n');
  assert.equal(await moveChapterOut(fs, await piece(fs, 'Punks'), 'stories/ideas/punks/02-rooftops.md', 'stories'), 'stories/ideas/rooftops-2.md');
});

test('a manuscript whose last chapter moves out stays, as its title page', async () => {
  const fs = new MemoryFs({ 'stories/ink/draft-1.md': '# Draft 1\n' });
  await moveChapterOut(fs, await piece(fs, 'Ink'), 'stories/ink/draft-1.md', 'stories');
  assert.deepEqual(await names(fs, 'stories/ink'), ['book.md']);
  assert.equal(await fs.readText('stories/ink/book.md'), '# Ink\n');
  assert.equal((await piece(fs, 'Ink')).sections.length, 0);
});

test('chapters that were never numbered keep their names when one leaves', async () => {
  const fs = new MemoryFs({ 'stories/ink/a.md': '# A\n', 'stories/ink/b.md': '# B\n', 'stories/ink/c.md': '# C\n' });
  await moveChapterOut(fs, await piece(fs, 'Ink'), 'stories/ink/b.md', 'stories');
  assert.deepEqual(await names(fs, 'stories/ink'), ['a.md', 'c.md']);
});

test('a chapter moves to the end of another manuscript, in the folder its last chapter is in', async () => {
  const fs = world();
  const went = new Map<string, string>();
  const to = await moveChapterTo(fs, await piece(fs, 'Punks'), 'stories/ideas/punks/02-kilobytes.md', await piece(fs, 'The Crossing'), went);
  assert.equal(to, 'stories/the-crossing/part-two/03-kilobytes.md');
  assert.equal(went.get('stories/ideas/punks/02-kilobytes.md'), to);
  assert.equal(await fs.readText(to), KILOBYTES);
  assert.deepEqual((await piece(fs, 'The Crossing')).sections.map((s) => s.title), ['Chapter 1', 'Landfall', 'Kilobytes']);
  assert.deepEqual(await names(fs, 'stories/ideas/punks'), ['01-ink.md', '02-rooftops.md', 'book.md']);
});

test('a note becomes the last chapter, before an epilogue, which stays last', async () => {
  const fs = new MemoryFs({
    'stories/salt.md': '# Salt\n\nA short story.\n',
    'stories/tide/book.md': '# Tide\n',
    'stories/tide/01-one.md': '# One\n',
    'stories/tide/02-epilogue.md': '# Epilogue\n',
  });
  const went = new Map<string, string>();
  const index = await buildStoryIndex(fs, 'stories');
  const to = await moveNoteInto(fs, index.manuscripts, index.manuscripts.find((m) => m.title === 'Salt')!, index.manuscripts.find((m) => m.title === 'Tide')!, went);
  assert.equal(to, 'stories/tide/02-salt.md');
  assert.deepEqual(await names(fs, 'stories/tide'), ['01-one.md', '02-salt.md', '03-epilogue.md', 'book.md']);
  assert.deepEqual([...went].sort(), [
    ['stories/salt.md', 'stories/tide/02-salt.md'],
    ['stories/tide/02-epilogue.md', 'stories/tide/03-epilogue.md'],
  ]);
  assert.equal(await fs.readText(to), '# Salt\n\nA short story.\n');
});

test('a note moves into a manuscript with no chapters yet, and into one that was never numbered', async () => {
  const fs = new MemoryFs({ 'stories/salt.md': '# Salt\n', 'stories/fog.md': '# Fog\n', 'stories/tide/book.md': '# Tide\n', 'stories/ink/zero.md': '# Zero\n' });
  let index = await buildStoryIndex(fs, 'stories');
  const at = (t: string) => index.manuscripts.find((m) => m.title === t)!;
  assert.equal(await moveNoteInto(fs, index.manuscripts, at('Salt'), at('Tide')), 'stories/tide/01-salt.md');
  index = await buildStoryIndex(fs, 'stories');
  await moveNoteInto(fs, index.manuscripts, at('Fog'), at('Ink'));
  index = await buildStoryIndex(fs, 'stories');
  assert.deepEqual(at('Ink').sections.map((s) => s.title), ['Zero', 'Fog']);
});

test('a note in a series leaves it when it goes into a manuscript, and the series closes up', async () => {
  const fs = new MemoryFs({
    'stories/one.md': '---\nseries: Shorts\nnumber: 1\n---\n\n# One\n\nText.\n',
    'stories/two.md': '---\nseries: Shorts\nnumber: 2\n---\n\n# Two\n',
    'stories/tide/book.md': '# Tide\n',
  });
  const index = await buildStoryIndex(fs, 'stories');
  const to = await moveNoteInto(fs, index.manuscripts, index.manuscripts.find((m) => m.title === 'One')!, index.manuscripts.find((m) => m.title === 'Tide')!);
  assert.equal(await fs.readText(to), '# One\n\nText.\n');
  assert.match(await fs.readText('stories/two.md'), /number: 1/);
});

test('out and back in again leaves the text as it was', async () => {
  const fs = world();
  const out = await moveChapterOut(fs, await piece(fs, 'Punks'), 'stories/ideas/punks/02-kilobytes.md', 'stories');
  const index = await buildStoryIndex(fs, 'stories');
  const back = await moveNoteInto(fs, index.manuscripts, index.manuscripts.find((m) => m.path === out)!, index.manuscripts.find((m) => m.title === 'Punks')!);
  assert.equal(back, 'stories/ideas/punks/03-kilobytes.md');
  assert.equal(await fs.readText(back), KILOBYTES);
});

test('a renumbering that fails part way says which files did move, and leaves none under a temporary name', async () => {
  const fs = new MemoryFs({ 'stories/ink/02-a.md': '# A\n', 'stories/ink/03-b.md': '# B\n' });
  const move = fs.move.bind(fs);
  let calls = 0;
  fs.move = async (from, to) => {
    if (++calls === 4) throw new Error('The disk is busy.');
    return move(from, to);
  };
  const went = new Map<string, string>();
  await assert.rejects(renumberChapters(fs, ['stories/ink/02-a.md', 'stories/ink/03-b.md'], went), /busy/);
  assert.deepEqual(await names(fs, 'stories/ink'), ['01-a.md', '02-b.md']);
  assert.equal(went.size, 2);
});

test('a name that is a number stays whole', async () => {
  const fs = new MemoryFs({ 'stories/ink/1984.md': '# 1984\n', 'stories/ink/3rd-street.md': '# 3rd Street\n' });
  assert.deepEqual(await renumberChapters(fs, ['stories/ink/3rd-street.md', 'stories/ink/1984.md']), ['stories/ink/01-3rd-street.md', 'stories/ink/02-1984.md']);
});
