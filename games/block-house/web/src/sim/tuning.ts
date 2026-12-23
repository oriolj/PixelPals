/** Every number of the game. Seconds, blocks (units) and units per second. */
export const DAY_MAX = 98;            // then the rest of the building flies in by itself
export const BUILD_MAX = 60;
export const ALONE_MAX = 24;          // the children are done: how long the cranes may still take
export const RUSH_GAP = 0.12;         // seconds between two loads that fly in by themselves
export const COMPLETE_TIME = 3.4;     // everybody cheers
export const NIGHT_MIN = 20, NIGHT_MAX = 46;
export const MORNING_TIME = 6;
export const CHOOSE_MAX = 22;

// the end
export const SMASH_INTRO = 2.6;       // the visitors climb on
export const SMASH_MAX = 95;          // then the rest crumbles by itself
export const SMASH_REST = 2.4;        // after the last block
export const PARTY_TIME = 16;
export const STAR_TIMES = [42, 54, 66, 82] as const; // seconds for 5, 4, 3, 2 stars; there is always one
export const CRUISE = 6.4, DASH = 2.7;
export const RAM_GAP = 0.8, MOVE_GAP = 0.8, STOMP_GAP = 1.7, MOVE_REACH = 7, STOMP_REACH = 8.5;
export const RAM = [2, 5] as const, MOVE = [1, 2] as const, STOMP = [2, 3] as const; // cells at no power, and more at full
export const SLOW_TIME = 0.5, SLOW_GAP = 7, SLOW_CELLS = 7;


// children
export const KID_SPEED = 5.2;
export const KID_GRIP = 14;           // how fast they reach the speed they want
export const REACH = 1.35;            // beyond the node's own radius
export const SWING = 0.3;             // a press answers at once; the next swing waits this long
export const HOLD_REPEAT = 0.42;      // holding A keeps working
export const HOP_V = 4.6, GRAVITY = 20;
export const HOP_FORWARD = 4.6;       // a hop without the stick leads towards the hint
export const PICK_R = 1.1, MAGNET_R = 2.4;
export const PLACE_GAP = 0.16;
export const TOGETHER = 0.9;          // both hit the boulder within this time: double

// the crane cart
export const CART_SPEED = 6.6, CART_LOADED = 5.2, CART_GRIP = 1.7;
export const HOOK_R = 2, HOOK_SPEED = 3.2;
export const DOCK_R = 1.5, DOCK_SPEED = 2.4;
export const SWAY_RATE = 2.1;
export const TOLERANCE = 0.24, TOLERANCE_STEP = 0.14;
export const PIECE_READY = [0, 0.4, 0.75] as const; // of the children's loads

// night
export const LAMP_SPEED = 4.8;
export const LANTERN_TIME = 17;       // a full lantern burns this long
export const LIGHT_R = 1.9;           // reach to relight one
export const FLASH_TIME = 0.6, FLASH_GAP = 2.2, DANCE_TIME = 2.2;
export const VISITORS = [6, 8] as const;
export const VISITOR_SPEED = 1.35;
export const IN_LIGHT = 0.45;
export const BUMP_R = 2.4;
export const FLY_TIME = 0.95, FLY_FAR = 5.5, FLY_HIGH = 2.8;
export const TICKLE_R = 0.95, TICKLE_TIME = 1.1, TICKLE_GAP = 6;
export const CUSHIONS = 3;            // per child

// the wolf
export const WOLF_SPEED = 7.5;
export const FORGOTTEN = 7;           // seconds a block lies about before the wolf fetches it
