import GLib from 'gi://GLib';

import {SignalEmitter} from '../core/signals.js';
import {delayToNextStep} from '../core/stopwatch.js';

/** Wake a little after the boundary, never just before it. */
const SLACK_MS = 10;

const SECOND_MS = 1000;
const TENTH_MS = 100;

/**
 * Emits `tick` whenever the displayed time changes: at each whole elapsed
 * second, or each tenth while `fast` is on (the menu is open). Nothing is
 * scheduled while the stopwatch is paused or reset.
 *
 * Signal: `tick` ().
 */
export class Ticker {
    #stopwatch;
    #signals = new SignalEmitter();
    #changedId;
    #sourceId = 0;
    #stepMs = SECOND_MS;

    /** @param {import('../core/stopwatch.js').Stopwatch} stopwatch */
    constructor(stopwatch) {
        this.#stopwatch = stopwatch;
        this.#changedId = stopwatch.connect('changed', () => this.#schedule());
        this.#schedule();
    }

    /** Tick every tenth of a second instead of every second. */
    set fast(fast) {
        const stepMs = fast ? TENTH_MS : SECOND_MS;
        if (stepMs === this.#stepMs)
            return;
        this.#stepMs = stepMs;
        this.#schedule();
    }

    connect(name, callback) {
        return this.#signals.connect(name, callback);
    }

    disconnect(id) {
        this.#signals.disconnect(id);
    }

    destroy() {
        this.#cancel();
        this.#stopwatch.disconnect(this.#changedId);
        this.#signals.disconnectAll();
    }

    #schedule() {
        if (!this.#stopwatch.isRunning) {
            this.#cancel();
            return;
        }
        // Read the time before cancelling: reading it may emit `changed`
        // (clock set back), which schedules again from inside this call.
        const elapsed = this.#stopwatch.elapsedMs;
        this.#cancel();
        const wait = delayToNextStep(elapsed, this.#stepMs) + SLACK_MS;
        this.#sourceId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, wait, () => {
            this.#sourceId = 0;
            this.#signals.emit('tick');
            this.#schedule();
            return GLib.SOURCE_REMOVE;
        });
    }

    #cancel() {
        if (this.#sourceId) {
            GLib.source_remove(this.#sourceId);
            this.#sourceId = 0;
        }
    }
}
