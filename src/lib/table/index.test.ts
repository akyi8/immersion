import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryFs } from '../fs/memory.ts';
import { archivePath, archiveSession, createAdventure, placeAdventure, createCampaign, createSession, lastWords, readTable, sessionOf, setFacts } from './index.ts';

test('a campaign is made, filled, and read back', async () => {
  const fs = new MemoryFs({ 'world.md': '# W\n' });
  assert.deepEqual(await readTable(fs), []);
  await createCampaign(fs, { name: 'The Salt Ledger', role: 'gm', game: 'other', system: 'Lantern and Ledger' });
  let [c] = await readTable(fs);
  assert.equal(c.path, 'rpg-campaign/the-salt-ledger');
  assert.deepEqual([c.name, c.role, c.game, c.system], ['The Salt Ledger', 'gm', 'other', 'Lantern and Ledger']);
  await createAdventure(fs, c, 'The Long Winter');
  [c] = await readTable(fs);
  const stem = await createSession(fs, c, c.adventures[0], 'The Fog Bell', '2026-11-19');
  assert.equal(stem, 'rpg-campaign/the-salt-ledger/the-long-winter/the-fog-bell');
  await setFacts(fs, `${stem}.log.md`, { when: 'The third week of the fog', table: ['Sam', 'Dana'] });
  [c] = await readTable(fs);
  const s = c.adventures[0].sessions[0];
  assert.deepEqual([s.name, s.played, s.when, s.people, s.log, s.plan], ['The Fog Bell', '2026-11-19', 'The third week of the fog', ['Sam', 'Dana'], `${stem}.log.md`, `${stem}.plan.md`]);
  // The next session starts from the last one's date in the game and its table.
  const next = await createSession(fs, c, c.adventures[0], 'The Barrow', '2026-11-26');
  [c] = await readTable(fs);
  assert.deepEqual(c.adventures[0].sessions.map((x) => x.name), ['The Fog Bell', 'The Barrow']);
  assert.equal(c.adventures[0].sessions[1].when, 'The third week of the fog');
  assert.equal(sessionOf([c], `${next}.plan.md`)?.session.name, 'The Barrow');
});

test("a player's session has no plan, and a second adventure follows the first", async () => {
  const fs = new MemoryFs({});
  await createCampaign(fs, { name: 'Knights', role: 'player', game: 'other', system: '' });
  let [c] = await readTable(fs);
  await createAdventure(fs, c, 'Zeta first');
  [c] = await readTable(fs);
  await createAdventure(fs, c, 'Alpha second');
  [c] = await readTable(fs);
  assert.deepEqual(c.adventures.map((a) => a.name), ['Zeta first', 'Alpha second']);
  await createSession(fs, c, c.adventures[0], 'One', '2026-11-19');
  [c] = await readTable(fs);
  assert.equal(c.adventures[0].sessions[0].plan, null);
});

test('where a session ended is its last plain paragraph', () => {
  const log = '---\nname: One\n---\n\nWe rowed out.\n\nThe seal is gone.\n\n> [!rumor]\n> It had eyes.\n';
  assert.equal(lastWords(log), 'The seal is gone.');
  assert.equal(lastWords('---\nname: One\n---\n'), '');
});

test('archiving moves a thing out of sight and deletes nothing', async () => {
  const fs = new MemoryFs({});
  await createCampaign(fs, { name: 'C', role: 'gm', game: 'other', system: '' });
  await fs.writeText('rpg-campaign/c/rules/core.pdf', 'pdf');
  let c = (await readTable(fs)).find((x) => x.path === 'rpg-campaign/c')!;
  await createAdventure(fs, c, 'One');
  await createAdventure(fs, c, 'Two');
  c = (await readTable(fs)).find((x) => x.path === 'rpg-campaign/c')!;
  await createSession(fs, c, c.adventures[0], 'First', '2026-11-19');
  await createSession(fs, c, c.adventures[0], 'Second', '2026-11-26');
  c = (await readTable(fs)).find((x) => x.path === 'rpg-campaign/c')!;
  await archiveSession(fs, c.adventures[0].sessions[0]);
  assert.equal(await archivePath(fs, 'rpg-campaign/c/rules/core.pdf'), 'rpg-campaign/c/rules/archive/core.pdf');
  await archivePath(fs, c.adventures[1].path);
  c = (await readTable(fs)).find((x) => x.path === 'rpg-campaign/c')!;
  assert.deepEqual(c.adventures.map((a) => a.name), ['One']);
  assert.deepEqual(c.adventures[0].sessions.map((x) => x.name), ['Second']);
  assert.deepEqual(c.rules, []);
  assert.equal(await fs.exists('rpg-campaign/c/one/archive/first.log.md'), true);
  assert.equal(await fs.exists('rpg-campaign/c/one/archive/first.plan.md'), true);
  assert.equal(await fs.exists('rpg-campaign/c/archive/two/adventure.md'), true);
  await archivePath(fs, 'rpg-campaign/c');
  assert.equal((await readTable(fs)).some((x) => x.path === 'rpg-campaign/c'), false);
  assert.equal(await fs.exists('rpg-campaign/archive/c/campaign.md'), true);
});

test('an adventure moves to a new place in its campaign, and only the cards that changed are written', async () => {
  const fs = new MemoryFs({});
  const path = await createCampaign(fs, { name: 'Fog Season', role: 'gm', game: 'own', system: '' });
  let [c] = await readTable(fs);
  for (const name of ['One', 'Two', 'Three']) {
    await createAdventure(fs, c, name);
    [c] = await readTable(fs);
  }
  assert.deepEqual(c.adventures.map((a) => a.name), ['One', 'Two', 'Three']);
  const untouched = await fs.readText(`${path}/one/adventure.md`);
  await placeAdventure(fs, c, `${path}/three`, `${path}/two`);
  [c] = await readTable(fs);
  assert.deepEqual(c.adventures.map((a) => a.name), ['One', 'Three', 'Two']);
  assert.equal(await fs.readText(`${path}/one/adventure.md`), untouched);
  await placeAdventure(fs, c, `${path}/one`, null);
  [c] = await readTable(fs);
  assert.deepEqual(c.adventures.map((a) => a.name), ['Three', 'Two', 'One']);
});
