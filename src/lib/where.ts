/**
 * Where a file is on this computer, for Copy path and Copy full path (Mike, December 19,
 * 2026). Mike often talks with Claude in another window and wants to name a file of his
 * library there, so every row backed by a file or a folder can copy its place.
 *
 * Each module reaches its files through a folder object whose paths are relative to it: the
 * open world's folder, or a base game's folder named from the library's top. That folder is
 * remembered here, beside the object, when the object is made, so any menu can turn one of
 * its relative paths into a place on disk without the screens passing paths around.
 */

/** A folder's place: an absolute path, or a path from the library's top. */
export type Place = { abs: string } | { lib: string };

const places = new WeakMap<object, Place>();

/** Remembers where the folder that `files` reads from is. */
export function placeFiles(files: object, place: Place): void {
  places.set(files, place);
}

/** Where the folder that `files` reads from is, or null when it is not on disk, as in the browser sample. */
export function placeOf(files: object): Place | null {
  return places.get(files) ?? null;
}

/** The two ways a file's place can be copied. */
export interface Location {
  /**
   * The path from the library's folder, starting with that folder's name and written with
   * forward slashes on every computer, such as `akyis-home/project-buddhapunk/rpg/the-aspects.md`.
   * The library is the repository the worlds sync through, so this is the path within it.
   * A world outside the library starts from its own folder's name instead.
   */
  repo: string;
  /** The absolute path, written the way this computer writes paths. */
  full: string;
}

const slashes = (p: string) => p.replace(/\\/g, '/');
const trimEnd = (p: string) => (p.length > 1 ? p.replace(/\/+$/, '') : p);
const lastName = (p: string) => p.split('/').filter(Boolean).pop() ?? p;
// Windows paths start with a drive letter or two backslashes, and they ignore capitals.
const windowsLike = (p: string) => /^[a-z]:[\\/]/i.test(p) || p.startsWith('\\\\');

/** Whether `path` is `top` or inside it, ignoring capitals on Windows. */
function within(top: string, path: string, windows: boolean): string | null {
  const [t, p] = windows ? [top.toLowerCase(), path.toLowerCase()] : [top, path];
  if (p === t) return '';
  return p.startsWith(t.endsWith('/') ? t : `${t}/`) ? path.slice(t.length).replace(/^\/+/, '') : null;
}

/**
 * The place of `rel`, a path inside the folder at `place`, given the library's folder.
 * Null when the folder is named from the library and there is no library.
 */
export function locate(place: Place, rel: string, library: string | null): Location | null {
  const top = library ? trimEnd(slashes(library)) : null;
  let base: string;
  if ('abs' in place) base = trimEnd(slashes(place.abs));
  else if (top) base = trimEnd(`${top}/${slashes(place.lib).replace(/^\/+/, '')}`);
  else return null;
  const inside = slashes(rel)
    .split('/')
    .filter((part) => part && part !== '.')
    .join('/');
  const full = inside ? `${base}/${inside}` : base;
  const windows = windowsLike('abs' in place ? place.abs : (library ?? ''));
  const fromTop = top ? within(top, full, windows) : null;
  const repo = fromTop !== null ? [lastName(top!), fromTop].filter(Boolean).join('/') : [lastName(base), inside].filter(Boolean).join('/');
  return { repo, full: windows ? full.replace(/\//g, '\\') : full };
}
