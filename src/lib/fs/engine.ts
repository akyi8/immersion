import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { picturePath, type DirEntry, type ImageSource } from './types';
import type { GameFs } from '../game/game';
import { placeFiles } from '../where';

/**
 * An engine folder a world's game is built on (Cerys, November 7), reached through the
 * Rust backend's engine commands. Its paths are relative to the engine folder. A world can
 * stand on two engines at once, a base RPG and a base CRPG (Mike, December 13, 2026), so
 * each command names its engine by the path from the library's top it was opened with.
 */
export class EngineFs implements GameFs {
  private engine: string;
  constructor(engine: string) {
    this.engine = engine;
    placeFiles(this, { lib: engine });
  }

  readText(path: string): Promise<string> {
    return invoke<string>('engine_read_text', { engine: this.engine, rel: path });
  }

  readDir(path: string): Promise<DirEntry[]> {
    return invoke<DirEntry[]>('engine_read_dir', { engine: this.engine, rel: path });
  }

  exists(path: string): Promise<boolean> {
    return invoke<boolean>('engine_exists', { engine: this.engine, rel: path });
  }

  writeText(path: string, content: string): Promise<void> {
    return invoke('engine_write_text', { engine: this.engine, rel: path, content });
  }

  private imageVersion = 0;

  /**
   * The engine's files are served on the world scheme under `@engine/` and the engine's
   * path, encoded twice so its slashes survive the first decoding as one name.
   */
  imageUrl(path: string): string {
    return `${convertFileSrc(`@engine/${encodeURIComponent(encodeURIComponent(this.engine))}/${path.replace(/\\/g, '/')}`, 'world')}${this.imageVersion ? `?v=${this.imageVersion}` : ''}`;
  }

  async setImage(stem: string, image: ImageSource): Promise<string> {
    const path = await invoke<string>('engine_set_image', { engine: this.engine, stem, source: await picturePath(image) });
    this.imageVersion += 1;
    return path;
  }

  move(from: string, to: string): Promise<void> {
    return invoke('engine_move', { engine: this.engine, from, to });
  }
}
