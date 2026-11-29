import type { MentionScanner } from '../../lib/index/scanner';

/** How a piece of game text learns which names to link and what a click opens. */
export const GAME_LINKS = 'immersion.game-links';

export interface GameLinks {
  readonly scanner: MentionScanner;
  open(id: string): void;
  /** Whether the page in this pane links names. Front and back matter do not (Cerys, November 11). */
  linked(pane: string): boolean;
}

/** How a rule's owner pill hands the rule to the world whose book is open. */
export const OWNER = 'immersion.game-owner';

export interface Owner {
  /** The world takes a core rule over, starting from the base game's text. */
  take(rule: import('../../lib/game/game').Placed): Promise<void>;
}
