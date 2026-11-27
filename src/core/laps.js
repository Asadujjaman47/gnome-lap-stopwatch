/** Fastest and slowest laps are marked only from this many laps on. */
export const MIN_LAPS_TO_MARK = 3;

export const LapMark = Object.freeze({
    FASTEST: 'fastest',
    SLOWEST: 'slowest',
});

/**
 * @typedef {object} Lap
 * @property {number} number - 1 for the first lap
 * @property {number} lapMs - this lap's own time
 * @property {number} totalMs - elapsed time when the lap was recorded
 * @property {'fastest'|'slowest'|null} mark
 */

/**
 * Turns splits (total elapsed time at each lap, oldest first) into laps,
 * oldest first. With MIN_LAPS_TO_MARK or more laps, the fastest and slowest
 * are marked; tied laps all get the mark. If every lap took the same time,
 * none is marked.
 *
 * @param {number[]} splits
 * @returns {Lap[]}
 */
export function lapsFromSplits(splits) {
    const laps = splits.map((totalMs, i) => ({
        number: i + 1,
        lapMs: totalMs - (i > 0 ? splits[i - 1] : 0),
        totalMs,
        mark: null,
    }));
    if (laps.length < MIN_LAPS_TO_MARK)
        return laps;

    const times = laps.map(lap => lap.lapMs);
    const fastest = Math.min(...times);
    const slowest = Math.max(...times);
    if (fastest === slowest)
        return laps;

    for (const lap of laps) {
        if (lap.lapMs === fastest)
            lap.mark = LapMark.FASTEST;
        else if (lap.lapMs === slowest)
            lap.mark = LapMark.SLOWEST;
    }
    return laps;
}

/**
 * Time of the lap in progress: elapsed time since the last lap.
 *
 * @param {number} elapsedMs
 * @param {number[]} splits
 */
export function currentLapMs(elapsedMs, splits) {
    return Math.max(0, elapsedMs - (splits.at(-1) ?? 0));
}
