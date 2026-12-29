/**
 * When things happen within one animation of chapters 2 to 10, as shares of its duration.
 * The hero, what they carry and the devices are drawn by different files and must agree.
 */
const clamp = (value: number) => Math.max(0, Math.min(1, value));

/** An actor stands still until here, then follows the recorded path. */
export const PATH_START = 0.08;
/** How far along the recorded path an actor is. */
export const pathTravel = (progress: number) => clamp((progress - PATH_START) / 0.64);
/** How far an actor or object without a recorded path is between its two places. */
export const plainTravel = (progress: number) => clamp((progress - 0.18) / 0.58);
/** Devices and objects switch from their previous state to the next one. */
export const STATE_CHANGE = 0.53;
