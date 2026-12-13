import type { WorldFs } from './fs/types.ts';
import { splitHeader, withHeader } from './world.ts';

/**
 * Brings a world's files up to the module names of December 13, 2026 (Mike): the Game
 * module became RPG, and the Table module became RPG campaign. A world's folders and its
 * `world.md` follow the new names, so what Immersion calls a thing and what the folder
 * calls it are the same.
 *
 * - `game/` becomes `rpg/`, unless `world.md` names another folder with `game:`. A
 *   `game:` line becomes `rpg:` and keeps its folder.
 * - `table/` becomes `rpg-campaign/`.
 * - The game folder's `game.md`, where a world records the core it sets aside, becomes
 *   `choices.md`.
 * - `only: game` becomes `only: rpg`, and `only: table` becomes `only: rpg-campaign`.
 *
 * Nothing is replaced: a step whose new name is already taken is skipped, and the old
 * name still reads. Returns what was changed, for the log.
 */
export async function modernizeWorld(fs: WorldFs): Promise<string[]> {
  const done: string[] = [];
  if (!(await fs.exists('world.md'))) return done;
  const worldMd = await fs.readText('world.md');
  const { header } = splitHeader(worldMd);
  const changes: Record<string, unknown> = {};

  const named = typeof header.game === 'string' && header.game.trim() ? header.game.trim() : null;
  const rpgNamed = typeof header.rpg === 'string' && header.rpg.trim() ? header.rpg.trim() : null;
  let rpgDir = rpgNamed ?? named ?? 'rpg';
  if (named && !rpgNamed) {
    changes.rpg = named;
    changes.game = undefined;
    done.push(`world.md: game: ${named} became rpg: ${named}`);
  } else if (!named && !rpgNamed && (await fs.exists('game')) && !(await fs.exists('rpg'))) {
    await fs.move('game', 'rpg');
    done.push('game/ became rpg/');
  } else if (!named && !rpgNamed && (await fs.exists('game')) && (await fs.exists('rpg'))) {
    // Both folders: the old one is still the one in use until the writer sorts it out.
    rpgDir = 'game';
  }

  if ((await fs.exists('table')) && !(await fs.exists('rpg-campaign'))) {
    await fs.move('table', 'rpg-campaign');
    done.push('table/ became rpg-campaign/');
  } else if (await fs.exists('table')) {
    // Both folders: each campaign moves across unless one of its name is already there.
    for (const entry of await fs.readDir('table')) {
      const to = `rpg-campaign/${entry.name}`;
      if (await fs.exists(to)) continue;
      await fs.move(`table/${entry.name}`, to);
      done.push(`table/${entry.name} became ${to}`);
    }
  }

  const oldChoices = `${rpgDir}/game.md`;
  const newChoices = `${rpgDir}/choices.md`;
  if ((await fs.exists(oldChoices)) && !(await fs.exists(newChoices))) {
    await fs.move(oldChoices, newChoices);
    done.push(`${oldChoices} became ${newChoices}`);
  }

  const only = typeof header.only === 'string' ? header.only.trim() : '';
  if (only === 'game' || only === 'table') {
    changes.only = only === 'game' ? 'rpg' : 'rpg-campaign';
    done.push(`world.md: only: ${only} became only: ${changes.only}`);
  }
  if (!named && !rpgNamed && rpgDir === 'game') {
    // The world keeps reading its old folder by naming it.
    changes.rpg = 'game';
  }

  if (Object.keys(changes).length) {
    // withHeader drops a key whose value is undefined, which is how `game:` goes.
    await fs.writeText('world.md', withHeader(await fs.readText('world.md'), changes));
  }
  return done;
}
