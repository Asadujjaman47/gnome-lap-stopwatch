import {lapsFromSplits} from './laps.js';

/**
 * Turns times and laps into display text.
 *
 * Core code cannot import GNOME's gettext, so the caller passes in the
 * extension's `gettext` function. Without one, English is returned unchanged,
 * which is what the tests use.
 *
 * Times are always rounded down, so every display agrees with the others and
 * a second (or tenth) is shown only once it has fully passed.
 */
export class Formatter {
    #gettext;

    /**
     * @param {object} [options]
     * @param {(text: string) => string} [options.gettext]
     */
    constructor({gettext} = {}) {
        this.#gettext = gettext ?? (text => text);
    }

    /**
     * Panel display, whole seconds: "0:00", "0:42", "12:34", "1:02:03".
     *
     * @param {number} ms
     */
    seconds(ms) {
        return clock(Math.floor(Math.max(ms, 0) / 1000));
    }

    /**
     * Menu and lap display, with tenths: "0:00.0", "0:41.2", "1:02:03.4".
     *
     * @param {number} ms
     */
    tenths(ms) {
        const tenths = Math.floor(Math.max(ms, 0) / 100);
        return `${clock(Math.floor(tenths / 10))}.${tenths % 10}`;
    }

    /**
     * Name of a lap row: "Lap 3".
     *
     * @param {number} number
     */
    lapName(number) {
        const _ = this.#gettext;
        // TRANSLATORS: name of a lap in the lap list; %d is its number
        return _('Lap %d').replace('%d', String(number));
    }

    /**
     * Laps as tab-separated text for the clipboard, oldest first, ending with
     * the total. Pastes as a table into spreadsheets.
     *
     *     Lap	Lap time	Total
     *     1	0:44.7	0:44.7
     *     2	0:39.8	1:24.5
     *     Total		1:30.2
     *
     * @param {number[]} splits
     * @param {number} elapsedMs - total elapsed time now
     */
    lapsText(splits, elapsedMs) {
        const _ = this.#gettext;
        // TRANSLATORS: column headings of the laps copied to the clipboard
        const lines = [[_('Lap'), _('Lap time'), _('Total')]];
        for (const lap of lapsFromSplits(splits))
            lines.push([String(lap.number), this.tenths(lap.lapMs), this.tenths(lap.totalMs)]);
        // TRANSLATORS: last line of the copied laps, before the total time
        lines.push([_('Total'), '', this.tenths(elapsedMs)]);
        return lines.map(cells => cells.join('\t')).join('\n');
    }
}

/** @param {number} totalSeconds */
function clock(totalSeconds) {
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor(totalSeconds / 60) % 60;
    const seconds = totalSeconds % 60;
    if (hours > 0)
        return `${hours}:${pad(minutes)}:${pad(seconds)}`;
    return `${minutes}:${pad(seconds)}`;
}

/** @param {number} n */
const pad = n => String(n).padStart(2, '0');
