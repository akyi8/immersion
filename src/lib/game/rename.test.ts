import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryFs } from '../fs/memory.ts';
import { splitHeader } from '../world.ts';
import { loadGame, type Game, type Placed } from './game.ts';
import { fileIdFor, followName, healRefs, mismatches } from './rename.ts';

const kindFile = (name: string) => `---\nname: ${name}\nfields: []\n---\n`;
const el = (kind: string, name: string, more = '', body = '') => `---\nname: ${name}\nkind: ${kind}\ntags: [ ${kind} ]\n${more}---\n${body ? `\n${body}\n` : ''}`;

/** A small base game and a world built on it, with names that have drifted from their files. */
function files() {
  const engine = new MemoryFs({
    'engine.md': '# Example Engine\n',
    'kinds/division.md': kindFile('Division'),
    'kinds/chapter.md': kindFile('Section'),
    'kinds/module.md': kindFile('Rule'),
    'kinds/keyword.md': kindFile('Keyword'),
    'book.md': '---\nname: Example Engine\nfront_matter: [ chapter/front-matter ]\ndivisions: [ division/the-protagonist ]\n---\n',
    'elements/chapter/front-matter.md': el('chapter', 'Front Matter'),
    'elements/division/the-protagonist.md': el('division', 'The Protagonist', 'sections: [ chapter/2-risks, chapter/gear ]\n'),
    'elements/chapter/2-risks.md': el('chapter', 'Taking Risks', 'items: [ module/when-to-roll ]\n'),
    'elements/chapter/2-risks.png': 'picture',
    'elements/chapter/gear.md': el('chapter', 'Gear', 'items: [ module/carrying ]\n'),
    'elements/module/when-to-roll.md': el('module', 'When You Roll', 'house_note: keep me\n', 'Roll when failing would be interesting.'),
    'elements/module/carrying.md': el('module', 'Carrying', '', 'You carry what you can lift.'),
  });
  const world = new MemoryFs({
    'world.md': '---\nname: Harrowgate\n---\n',
    'game/choices.md': '---\nset_aside: [ module/carrying ]\n---\n',
    'game/book.md': '---\nname: Harrowgate\ndivisions: [ division/the-protagonist ]\n---\n',
    'game/elements/division/the-protagonist.md': el('division', 'The Protagonist', 'sections: [ "engine:chapter/2-risks", "world:chapter/tides", "engine:chapter/gear" ]\n'),
    'game/elements/chapter/2-risks.md': el('chapter', 'Taking Risks', 'items: [ "engine:module/when-to-roll", module/low-water ]\n'),
    'game/elements/chapter/tides.md': el('chapter', 'The Tides', 'items: [ module/low-water ]\n'),
    'game/elements/module/low-water.md': el('module', 'Low Water'),
    'game/elements/add-on/when-to-roll.md': el('add-on', 'When You Roll', 'extends: module/when-to-roll\n', 'At low tide, roll twice.'),
    'game/elements/add-on/chapter-2-risks.md': el('add-on', 'Risks at Sea', 'extends: chapter/2-risks\n'),
  });
  return { engine, world };
}
const open = (f: ReturnType<typeof files>) => loadGame({ origin: 'engine', name: 'Example Engine', fs: f.engine, dir: '' }, { origin: 'world', name: 'Harrowgate', fs: f.world, dir: 'game' });
const at = (game: Game, key: string): Placed => game.elements.find((p) => p.key === key)!;
/** A header line of a file, read the way the app reads it. */
const field = async (fs: MemoryFs, path: string, key: string) => splitHeader(await fs.readText(path)).header[key];

test('a file already named for its element needs nothing, and a drifted one asks for its name', async () => {
  const game = await open(files());
  assert.equal(fileIdFor(game, at(game, 'engine:chapter/gear')), null);
  assert.equal(fileIdFor(game, at(game, 'engine:chapter/2-risks')), 'taking-risks');
  assert.equal(fileIdFor(game, at(game, 'engine:module/when-to-roll')), 'when-you-roll');
  // An add-on follows the rule it extends, never its own name.
  assert.equal(fileIdFor(game, at(game, 'world:add-on/chapter-2-risks')), null);
  // A name another element of the kind already has gets a number.
  assert.equal(fileIdFor(game, at(game, 'engine:chapter/2-risks'), 'Gear'), 'gear-2');
  assert.deepEqual(mismatches(game, 'engine').map((m) => m.to), ['taking-risks', 'when-you-roll']);
  // The world's twin of a core section follows the core section, so only its own section shows.
  assert.deepEqual(mismatches(game, 'world').map((m) => m.to), ['the-tides']);
  // A world's own section named like a core one stays clear of the core's file, or it would become its twin.
  assert.equal(fileIdFor(game, at(game, 'world:chapter/tides'), 'Gear'), 'gear-2');
});

test("renaming a core section's file fixes every pointer, its picture, the world's twin and add-on", async () => {
  const f = files();
  const game = await open(f);
  const moved = await followName(game, at(game, 'engine:chapter/2-risks'));
  assert.deepEqual(moved, [
    { from: 'engine:chapter/2-risks', to: 'engine:chapter/taking-risks' },
    { from: 'world:chapter/2-risks', to: 'world:chapter/taking-risks' },
  ]);
  assert.equal(await f.engine.exists('elements/chapter/2-risks.md'), false);
  assert.equal(await field(f.engine, 'elements/chapter/taking-risks.md', 'name'), 'Taking Risks');
  assert.deepEqual(await field(f.engine, 'elements/chapter/taking-risks.md', 'was'), ['2-risks']);
  assert.equal(await f.engine.readText('elements/chapter/taking-risks.png'), 'picture');
  assert.deepEqual(await field(f.engine, 'elements/division/the-protagonist.md', 'sections'), ['chapter/taking-risks', 'chapter/gear']);
  // The world's pointers keep the way they named their origin.
  assert.deepEqual(await field(f.world, 'game/elements/division/the-protagonist.md', 'sections'), ['engine:chapter/taking-risks', 'world:chapter/tides', 'engine:chapter/gear']);
  assert.equal(await f.world.exists('game/elements/chapter/taking-risks.md'), true);
  assert.equal(await f.world.exists('game/elements/add-on/chapter-taking-risks.md'), true);
  assert.equal(await field(f.world, 'game/elements/add-on/chapter-taking-risks.md', 'extends'), 'chapter/taking-risks');
  // Everything still lines up after reading the game again.
  const again = await open(f);
  assert.equal(at(again, 'world:chapter/taking-risks').element.name, 'Taking Risks');
  assert.ok(again.addOns.has('chapter/taking-risks'));
  assert.deepEqual(mismatches(again, 'world').map((m) => m.to), ['the-tides']);
});

test("a core rule's rename moves its add-on and the world's set-aside list follows a set-aside rule", async () => {
  const f = files();
  f.engine.writeText('elements/module/carrying.md', el('module', 'Carrying Things', '', 'You carry what you can lift.'));
  let game = await open(f);
  await followName(game, at(game, 'engine:module/when-to-roll'));
  assert.equal(await f.world.exists('game/elements/add-on/when-you-roll.md'), true);
  assert.match(await f.world.readText('game/elements/add-on/when-you-roll.md'), /At low tide, roll twice\./);
  assert.deepEqual(await field(f.world, 'game/elements/chapter/2-risks.md', 'items'), ['engine:module/when-you-roll', 'module/low-water']);
  assert.deepEqual(await field(f.engine, 'elements/chapter/2-risks.md', 'items'), ['module/when-you-roll']);
  assert.match(await f.engine.readText('elements/module/when-you-roll.md'), /house_note: keep me/);
  game = await open(f);
  await followName(game, at(game, 'engine:module/carrying'));
  assert.deepEqual(await field(f.world, 'game/choices.md', 'set_aside'), ['module/carrying-things']);
  assert.ok((await open(f)).setAside.has('module/carrying-things'));
});

test('a world opened after its base game renamed a part catches up by itself', async () => {
  const f = files();
  // The base game's rename happens without the world, as from another world's book.
  const alone = await loadGame({ origin: 'engine', name: 'Example Engine', fs: f.engine, dir: '' }, { origin: 'world', name: 'Elsewhere', fs: new MemoryFs({ 'world.md': '---\nname: Elsewhere\n---\n' }), dir: 'game' });
  await followName(alone, at(alone, 'engine:chapter/2-risks'));
  assert.deepEqual(await field(f.world, 'game/elements/division/the-protagonist.md', 'sections'), ['engine:chapter/2-risks', 'world:chapter/tides', 'engine:chapter/gear']);
  const game = await open(f);
  const moved = await healRefs(game);
  assert.deepEqual(moved, [{ from: 'world:chapter/2-risks', to: 'world:chapter/taking-risks' }]);
  assert.deepEqual(await field(f.world, 'game/elements/division/the-protagonist.md', 'sections'), ['engine:chapter/taking-risks', 'world:chapter/tides', 'engine:chapter/gear']);
  assert.equal(await f.world.exists('game/elements/add-on/chapter-taking-risks.md'), true);
  // Once caught up, opening it again changes nothing.
  assert.equal(await healRefs(await open(f)), null);
});

test('a world element renames within the world and leaves the base game alone', async () => {
  const f = files();
  f.world.writeText('game/elements/chapter/tides.md', el('chapter', 'Tides and Storms', 'items: [ module/low-water ]\n'));
  const game = await open(f);
  const before = await f.engine.readText('elements/division/the-protagonist.md');
  assert.deepEqual(await followName(game, at(game, 'world:chapter/tides')), [{ from: 'world:chapter/tides', to: 'world:chapter/tides-and-storms' }]);
  assert.deepEqual(await field(f.world, 'game/elements/division/the-protagonist.md', 'sections'), ['engine:chapter/2-risks', 'world:chapter/tides-and-storms', 'engine:chapter/gear']);
  assert.equal(await field(f.world, 'game/elements/chapter/tides-and-storms.md', 'was'), undefined);
  assert.equal(await f.engine.readText('elements/division/the-protagonist.md'), before);
});
