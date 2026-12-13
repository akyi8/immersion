import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryFs } from './fs/memory.ts';
import { modernizeWorld } from './migrate.ts';
import { splitHeader } from './world.ts';

test('a world with game and table folders takes the new names', async () => {
  const fs = new MemoryFs({
    'world.md': '---\nname: Harrowgate\nengine: engines/example\n---\n',
    'game/book.md': '---\nname: Harrowgate\n---\n',
    'game/game.md': '---\nset_aside: [ gear/rope ]\n---\n',
    'table/fog/campaign.md': '---\nname: Fog\n---\n',
  });
  const done = await modernizeWorld(fs);
  assert.equal(done.length, 3);
  assert.ok(await fs.exists('rpg/book.md'));
  assert.ok(await fs.exists('rpg/choices.md'));
  assert.ok(await fs.exists('rpg-campaign/fog/campaign.md'));
  assert.ok(!(await fs.exists('game')));
  assert.ok(!(await fs.exists('table')));
  assert.deepEqual(await modernizeWorld(fs), []);
});

test('a named game folder keeps its place and its only line is renamed', async () => {
  const fs = new MemoryFs({
    'world.md': '---\nname: Base\nonly: game\ngame: rules\n---\n',
    'rules/game.md': '---\nset_aside: []\n---\n',
  });
  await modernizeWorld(fs);
  const { header } = splitHeader(await fs.readText('world.md'));
  assert.equal(header.only, 'rpg');
  assert.equal(header.rpg, 'rules');
  assert.equal(header.game, undefined);
  assert.ok(await fs.exists('rules/choices.md'));
});

test('nothing already there is replaced', async () => {
  const fs = new MemoryFs({
    'world.md': '---\nname: Both\n---\n',
    'game/book.md': 'old',
    'rpg/book.md': 'new',
  });
  await modernizeWorld(fs);
  assert.equal(await fs.readText('game/book.md'), 'old');
  assert.equal(await fs.readText('rpg/book.md'), 'new');
  assert.equal(splitHeader(await fs.readText('world.md')).header.rpg, 'game');
});

test('campaigns left in table/ move beside the ones already in rpg-campaign/', async () => {
  const fs = new MemoryFs({
    'world.md': '---\nname: Both\n---\n',
    'table/old/campaign.md': 'old',
    'table/same/campaign.md': 'table copy',
    'rpg-campaign/same/campaign.md': 'kept',
  });
  await modernizeWorld(fs);
  assert.equal(await fs.readText('rpg-campaign/old/campaign.md'), 'old');
  assert.equal(await fs.readText('rpg-campaign/same/campaign.md'), 'kept');
  assert.equal(await fs.readText('table/same/campaign.md'), 'table copy');
});
