/** Public submissions close at 2026-12-24 12:00 (GMT+8). Admin functions are not affected.
 *  Keep in step with src/deadline.js. */
export const SUBMIT_DEADLINE = Date.parse('2026-12-24T12:00:00+08:00');

export const isSubmitOpen = (now = Date.now()) => now < SUBMIT_DEADLINE;
