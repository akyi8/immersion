import { test } from 'node:test';
import assert from 'node:assert/strict';
import { locate, placeFiles, placeOf } from './where.ts';

test('a world file in the library copies from the library folder name, with forward slashes', () => {
  const at = locate({ abs: '/Users/mike/akyis-home/project-buddhapunk' }, 'rpg/the-aspects.md', '/Users/mike/akyis-home');
  assert.deepEqual(at, { repo: 'akyis-home/project-buddhapunk/rpg/the-aspects.md', full: '/Users/mike/akyis-home/project-buddhapunk/rpg/the-aspects.md' });
});

test('on Windows the full path keeps backslashes and the library path uses forward slashes', () => {
  const at = locate({ abs: 'C:\\Users\\Mike\\akyis-home\\project-buddhapunk' }, 'rpg/the-aspects.md', 'C:\\Users\\Mike\\akyis-home\\');
  assert.deepEqual(at, { repo: 'akyis-home/project-buddhapunk/rpg/the-aspects.md', full: 'C:\\Users\\Mike\\akyis-home\\project-buddhapunk\\rpg\\the-aspects.md' });
  // Windows ignores capitals, so a differently written drive or folder still counts as inside.
  assert.equal(locate({ abs: 'c:\\users\\mike\\Akyis-Home\\pendragon' }, 'wiki/a.md', 'C:\\Users\\Mike\\akyis-home')?.repo, 'akyis-home/pendragon/wiki/a.md');
});

test('a base game named from the library top lands in the library', () => {
  const at = locate({ lib: 'project-beautiful-disasters' }, 'elements/division/the-aspects.md', '/home/m/akyis-home');
  assert.equal(at?.repo, 'akyis-home/project-beautiful-disasters/elements/division/the-aspects.md');
  assert.equal(at?.full, '/home/m/akyis-home/project-beautiful-disasters/elements/division/the-aspects.md');
  assert.equal(locate({ lib: 'project-beautiful-disasters' }, 'a.md', null), null);
});

test('a world outside the library starts from its own folder', () => {
  const at = locate({ abs: '/Users/mike/Desktop/scratch-world' }, 'wiki/a.md', '/Users/mike/akyis-home');
  assert.deepEqual(at, { repo: 'scratch-world/wiki/a.md', full: '/Users/mike/Desktop/scratch-world/wiki/a.md' });
  // A folder whose name only starts like the library's is not inside it.
  assert.equal(locate({ abs: '/Users/mike/akyis-home-old/w' }, 'a.md', '/Users/mike/akyis-home')?.repo, 'w/a.md');
});

test('a folder copies its own place, and odd slashes in the path are tidied', () => {
  assert.equal(locate({ abs: '/l/akyis-home/w' }, '', '/l/akyis-home')?.repo, 'akyis-home/w');
  assert.equal(locate({ abs: '/l/akyis-home' }, '', '/l/akyis-home')?.repo, 'akyis-home');
  assert.equal(locate({ abs: '/l/akyis-home/w/' }, './wiki\\people//ada.md', '/l/akyis-home')?.repo, 'akyis-home/w/wiki/people/ada.md');
});

test('a folder object remembers its place', () => {
  const files = {};
  assert.equal(placeOf(files), null);
  placeFiles(files, { lib: 'x' });
  assert.deepEqual(placeOf(files), { lib: 'x' });
});
