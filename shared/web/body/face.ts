/** What a face does, 0..1. Sides as in the mirror: `left` is the eye on the left of the TV. */
export interface Face {
  /** How far each eye is closed. */
  left: number; right: number;
  /** How far the mouth is open. */
  mouth: number;
}
