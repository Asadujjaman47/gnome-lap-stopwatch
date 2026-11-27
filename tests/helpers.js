/**
 * Shared test helpers.
 */

/**
 * A clock the test moves by hand.
 *
 * @param {number} [start] - ms timestamp
 */
export function fakeClock(start = 1_800_000_000_000) {
    let now = start;
    return {
        now: () => now,
        advance(ms) {
            now += ms;
        },
        set(ms) {
            now = ms;
        },
    };
}

export const SECOND = 1000;
export const MINUTE = 60 * SECOND;
export const HOUR = 60 * MINUTE;
