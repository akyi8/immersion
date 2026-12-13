import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryFs } from '../fs/memory.ts';
import { describeWorld } from '../world.ts';
import { loadGame } from './game.ts';
import { baseGameFile, baseGameHere } from './base.ts';

test('a base game opens on its own, with no world built on it', async () => {
  const fs = new MemoryFs({
    'engine.md': '---\nname: Example Engine\n---\n',
    'book.md': '---\nname: Example Engine\n---\n',
    'kinds/module.md': '---\nname: Rule\nplural: Rules\n---\n',
    'elements/module/when-to-roll.md': '---\nname: When to Roll\nkind: module\n---\n\nRoll when failing would be interesting.\n',
  });
  const here = await baseGameHere(fs);
  assert.ok(here);
  assert.equal(here.engine.name, 'Example Engine');
  const game = await loadGame(here.engine, here.world);
  assert.deepEqual(game.elements.map((p) => p.key), ['engine:module/when-to-roll']);
  assert.equal(game.books.world, null);
  assert.equal(await baseGameHere(new MemoryFs({ 'world.md': '---\nname: Harrowgate\n---\n' })), null);
});

test('a world can be kept to one module, and the journal is kept to Story', () => {
  assert.equal(describeWorld(baseGameFile('Example Engine')).only, 'rpg');
  assert.equal(describeWorld(baseGameFile('Lucerne', 'crpg')).only, 'crpg');
  assert.equal(describeWorld(baseGameFile('Example Engine')).name, 'Example Engine');
  assert.equal(describeWorld('---\nname: Real World\njournal: true\n---\n').only, 'story');
  assert.equal(describeWorld('---\nname: Harrowgate\n---\n').only, '');
  assert.equal(describeWorld('---\nname: Harrowgate\nonly: nonsense\n---\n').only, '');
});

test("a world's book shows a core rule and a core section under the world's own titles", async () => {
  const { bookTree, worldTitle } = await import('./game.ts');
  const engine = new MemoryFs({
    'engine.md': '---\nname: Example Engine\n---\n',
    'book.md': '---\nname: Example Engine\nfront_matter:\n  - chapter/welcome\n---\n',
    'kinds/module.md': '---\nname: Rule\nplural: Rules\n---\n',
    'kinds/chapter.md': '---\nname: Section\nplural: Sections\n---\n',
    'kinds/add-on.md': '---\nname: Add-on\nplural: Add-ons\n---\n',
    'elements/chapter/welcome.md': '---\nname: Welcome\nkind: chapter\nitems:\n  - module/the-world\n  - module/the-system\n---\n',
    'elements/module/the-world.md': '---\nname: The World\nkind: module\n---\n',
    'elements/module/the-system.md': '---\nname: The System\nkind: module\n---\n\nHow the system works.\n',
  });
  const world = new MemoryFs({
    'game/book.md': '---\nname: Harrowgate\n---\n',
    'game/elements/add-on/the-world.md': '---\nname: Low Water\nkind: add-on\nextends: module/the-world\nowns: yes\n---\n\nThe tide is out.\n',
    'game/elements/add-on/chapter-welcome.md': '---\nname: Welcome to Harrowgate\nkind: add-on\nextends: chapter/welcome\n---\n',
    'game/elements/add-on/the-system.md': '---\nname: The System\nkind: add-on\nextends: module/the-system\n---\n\nIn Harrowgate, too.\n',
  });
  const game = await loadGame({ origin: 'engine', name: 'Example Engine', fs: engine, dir: '' }, { origin: 'world', name: 'Harrowgate', fs: world, dir: 'game' });
  const section = bookTree(game, 'world')!.front[0];
  assert.equal(section.placed.element.name, 'Welcome to Harrowgate');
  assert.equal(section.placed.baseName, 'Welcome');
  const names = section.items.map((i) => (i.type === 'rule' ? i.placed.element.name : ''));
  assert.deepEqual(names, ['Low Water', 'The System']);
  // The base game's own book keeps the base game's names, and so do the files.
  assert.equal(bookTree(game, 'engine')!.front[0].placed.element.name, 'Welcome');
  assert.equal(game.elements.find((p) => p.key === 'engine:chapter/welcome')!.element.name, 'Welcome');
  assert.equal(worldTitle(game, game.elements.find((p) => p.key === 'engine:module/the-system')!), null);
});
