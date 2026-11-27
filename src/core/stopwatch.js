import {SignalEmitter} from './signals.js';

export const Status = Object.freeze({
    RESET: 'reset',
    RUNNING: 'running',
    PAUSED: 'paused',
});

/** Most laps kept; more would only make the menu and the stored JSON huge. */
export const MAX_LAPS = 999;

/** Version of the JSON written by `toJSON()`. */
export const DATA_VERSION = 1;

/** @typedef {{now: () => number}} Clock */

/** @type {Clock} */
const systemClock = {now: () => Date.now()};

/**
 * The stopwatch: status, elapsed time and laps.
 *
 * Time is measured with a wall clock (ms since the epoch), so a running
 * stopwatch stays correct across GNOME Shell restarts: it stores when the
 * current running stretch started (`startedAt`) and how much time was counted
 * before it (`accumulatedMs`).
 *
 * If the clock is set back while running, `startedAt` moves back by the same
 * amount, so the stopwatch carries on from where it was instead of losing
 * time. (A clock set forward cannot be told apart from time really passing.)
 *
 * Laps are stored as splits: the total elapsed time at each lap, oldest first.
 *
 * Emits `changed` after every state change, and when it moved `startedAt`
 * because the clock was set back (so the new value gets saved). It never
 * emits just because time passes.
 */
export class Stopwatch extends SignalEmitter {
    #clock;
    /** @type {'reset'|'running'|'paused'} */
    #status = Status.RESET;
    #accumulatedMs = 0;
    /** @type {number|null} */
    #startedAt = null;
    /** @type {number[]} */
    #splits = [];
    #resumeOnUnlock = false;
    /** Latest clock reading while running, to notice the clock being set back. */
    #lastNow = 0;

    /**
     * @param {object} [options]
     * @param {Clock} [options.clock]
     * @param {(name: string, error: unknown) => void} [options.onSignalError]
     */
    constructor({clock = systemClock, onSignalError} = {}) {
        super({onError: onSignalError});
        this.#clock = clock;
    }

    /** @returns {'reset'|'running'|'paused'} */
    get status() {
        return this.#status;
    }

    get isRunning() {
        return this.#status === Status.RUNNING;
    }

    get isPaused() {
        return this.#status === Status.PAUSED;
    }

    get isReset() {
        return this.#status === Status.RESET;
    }

    /** True while paused by a screen lock, to be resumed on unlock. */
    get resumeOnUnlock() {
        return this.#resumeOnUnlock;
    }

    /** Total elapsed time in ms, now. */
    get elapsedMs() {
        if (!this.isRunning)
            return this.#accumulatedMs;
        const counted = this.#accumulatedMs + Math.max(0, this.#now() - this.#startedAt);
        // Belt and braces: never earlier than a lap that was already recorded.
        return Math.max(counted, this.#splits.at(-1) ?? 0);
    }

    /** Total elapsed time at each lap, oldest first (a copy). */
    get splits() {
        return [...this.#splits];
    }

    get lapCount() {
        return this.#splits.length;
    }

    /** True when `lap()` would record a lap. */
    get canLap() {
        return this.isRunning && this.#splits.length < MAX_LAPS;
    }

    /** Starts from reset, or resumes when paused. Does nothing while running. */
    start() {
        if (this.isRunning)
            return;
        this.#status = Status.RUNNING;
        this.#startedAt = this.#lastNow = this.#clock.now();
        this.#resumeOnUnlock = false;
        this.#changed();
    }

    /** Pauses a running stopwatch. */
    pause() {
        if (!this.isRunning)
            return;
        this.#stopCounting();
        this.#resumeOnUnlock = false;
        this.#changed();
    }

    /** Start, pause or resume: what a click on the panel button does. */
    toggle() {
        if (this.isRunning)
            this.pause();
        else
            this.start();
    }

    /**
     * Records a lap at the current elapsed time. Only while running, up to
     * MAX_LAPS, and never a second lap at the very same time.
     *
     * @returns {boolean} whether a lap was recorded
     */
    lap() {
        if (!this.canLap)
            return false;
        const split = this.elapsedMs;
        if (split <= (this.#splits.at(-1) ?? 0))
            return false;
        this.#splits.push(split);
        this.#changed();
        return true;
    }

    /** Back to 0:00 with no laps. */
    reset() {
        if (this.isReset)
            return;
        this.#status = Status.RESET;
        this.#accumulatedMs = 0;
        this.#startedAt = null;
        this.#splits = [];
        this.#resumeOnUnlock = false;
        this.#changed();
    }

    /**
     * The screen is locking: pause a running stopwatch and remember to resume
     * it on unlock. A stopwatch the user paused stays paused.
     */
    pauseForLock() {
        if (!this.isRunning)
            return;
        this.#stopCounting();
        this.#resumeOnUnlock = true;
        this.#changed();
    }

    /** The screen was unlocked: resume if `pauseForLock()` paused it. */
    resumeAfterUnlock() {
        if (this.isPaused && this.#resumeOnUnlock)
            this.start();
    }

    /** @returns {StopwatchData} */
    toJSON() {
        if (this.isRunning)
            this.#now(); // apply a clock change first, so startedAt is current
        return {
            version: DATA_VERSION,
            status: this.#status,
            accumulatedMs: this.#accumulatedMs,
            startedAt: this.#startedAt,
            splits: [...this.#splits],
            resumeOnUnlock: this.#resumeOnUnlock,
        };
    }

    /**
     * Replaces the state with stored data. Invalid data resets the stopwatch.
     *
     * @param {unknown} data - parsed JSON, or null/undefined for "nothing stored"
     * @returns {boolean} false if the data was invalid (the stopwatch is then reset)
     */
    load(data) {
        const valid = data === null || data === undefined || isValidData(data);
        const state = valid && data ? data : null;

        const now = this.#clock.now();
        this.#status = state?.status ?? Status.RESET;
        this.#accumulatedMs = state?.accumulatedMs ?? 0;
        // A start in the future means the clock was set back while the shell
        // was not running; count on from now.
        this.#startedAt = state?.status === Status.RUNNING ? Math.min(state.startedAt, now) : null;
        this.#lastNow = now;
        this.#splits = state ? [...state.splits] : [];
        this.#resumeOnUnlock = state?.status === Status.PAUSED && state.resumeOnUnlock === true;
        this.#changed();
        return valid;
    }

    /**
     * Reads the clock while running. If it went back since the last reading,
     * moves startedAt back by the same amount and reports the change.
     */
    #now() {
        const now = this.#clock.now();
        if (now < this.#lastNow) {
            this.#startedAt -= this.#lastNow - now;
            this.#lastNow = now;
            this.#changed();
        } else {
            this.#lastNow = now;
        }
        return now;
    }

    #stopCounting() {
        this.#accumulatedMs = this.elapsedMs;
        this.#startedAt = null;
        this.#status = Status.PAUSED;
    }

    #changed() {
        this.emit('changed');
    }
}

/**
 * @typedef {object} StopwatchData
 * @property {number} version
 * @property {'reset'|'running'|'paused'} status
 * @property {number} accumulatedMs
 * @property {number|null} startedAt - wall-clock ms; set only while running
 * @property {number[]} splits
 * @property {boolean} resumeOnUnlock
 */

const isTime = value => Number.isFinite(value) && value >= 0;

/**
 * @param {unknown} data
 * @returns {data is StopwatchData}
 */
function isValidData(data) {
    if (typeof data !== 'object' || data === null || Array.isArray(data))
        return false;
    if (data.version !== DATA_VERSION)
        return false;
    if (!Object.values(Status).includes(data.status))
        return false;
    if (!isTime(data.accumulatedMs))
        return false;
    if (data.status === Status.RUNNING && !isTime(data.startedAt))
        return false;
    if (!Array.isArray(data.splits) || data.splits.length > MAX_LAPS)
        return false;

    let previous = 0;
    for (const split of data.splits) {
        if (!isTime(split) || split <= previous)
            return false;
        previous = split;
    }
    // A paused stopwatch has no lap later than its total. A running one may
    // have laps from the current stretch, after accumulatedMs.
    if (previous > data.accumulatedMs && data.status !== Status.RUNNING)
        return false;
    if (data.status === Status.RESET && (data.accumulatedMs !== 0 || data.splits.length > 0))
        return false;
    return true;
}

/**
 * Milliseconds until elapsed time next reaches a multiple of `stepMs`, so a
 * display refreshed then shows the new second (or tenth) right away.
 *
 * @param {number} elapsedMs
 * @param {number} stepMs - e.g. 1000 for the panel, 100 for tenths
 * @returns {number} in (0, stepMs]
 */
export function delayToNextStep(elapsedMs, stepMs) {
    return stepMs - (Math.floor(elapsedMs) % stepMs);
}
