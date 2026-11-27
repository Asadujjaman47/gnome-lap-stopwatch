import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';

import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import {LapMark, currentLapMs, lapsFromSplits} from '../core/laps.js';
import {setDimmed} from './util.js';

/**
 * One line of the lap list: "Lap 3   fastest   0:41.2   2:05.7".
 * Display only: not focusable, not activatable and no hover highlight. (Not
 * `reactive: false`, which would grey it out like a disabled item.)
 */
const LapRow = GObject.registerClass(
class LapStopwatchLapRow extends PopupMenu.PopupBaseMenuItem {
    _init() {
        super._init({
            activate: false,
            hover: false,
            can_focus: false,
            style_class: 'lap-stopwatch-lap',
        });
        // No :hover styling either (hover: false only stops it being selected).
        this.track_hover = false;
        this._name = new St.Label({
            style_class: 'lap-stopwatch-lap-name',
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
        });
        this._mark = new St.Label({
            style_class: 'lap-stopwatch-lap-mark',
            y_align: Clutter.ActorAlign.CENTER,
        });
        this._lapTime = new St.Label({
            style_class: 'lap-stopwatch-lap-time',
            y_align: Clutter.ActorAlign.CENTER,
        });
        this._total = new St.Label({
            style_class: 'lap-stopwatch-lap-total',
            y_align: Clutter.ActorAlign.CENTER,
        });
        setDimmed(this._total, true);
        this.add_child(this._name);
        this.add_child(this._mark);
        this.add_child(this._lapTime);
        this.add_child(this._total);
    }

    /**
     * @param {object} values
     * @param {string} values.name
     * @param {string} values.lapTime
     * @param {string} values.total - '' for the lap in progress
     * @param {string} values.mark - '' for none
     */
    set({name, lapTime, total, mark}) {
        this._name.text = name;
        this._mark.text = mark;
        this._mark.visible = mark !== '';
        this._lapTime.text = lapTime;
        this._total.text = total;
        this.accessible_name = [name, lapTime, mark, total].filter(Boolean).join(', ');
    }
});

/**
 * The lap list in the menu, newest first, headed by the lap in progress.
 * Rows are added and removed as laps change, never all rebuilt, so a long
 * list stays cheap to update. The section is destroyed with the menu.
 */
export class LapList {
    #formatter;
    #section = new PopupMenu.PopupMenuSection();
    #currentRow = new LapRow();
    /** @type {LapRow[]} one per recorded lap, oldest first */
    #rows = [];

    /** @param {import('../core/format.js').Formatter} formatter */
    constructor(formatter) {
        this.#formatter = formatter;
        this.#section.addMenuItem(this.#currentRow);
    }

    /** The menu section holding the rows. */
    get section() {
        return this.#section;
    }

    /**
     * Updates every row for new splits (after a lap or reset).
     *
     * @param {number[]} splits
     * @param {number} elapsedMs
     */
    sync(splits, elapsedMs) {
        const laps = lapsFromSplits(splits);
        while (this.#rows.length > laps.length)
            this.#rows.pop().destroy();
        while (this.#rows.length < laps.length) {
            const row = new LapRow();
            this.#rows.push(row);
            // Newest first, just below the lap in progress.
            this.#section.addMenuItem(row, 1);
        }

        const format = this.#formatter;
        laps.forEach((lap, i) => this.#rows[i].set({
            name: format.lapName(lap.number),
            lapTime: format.tenths(lap.lapMs),
            total: format.tenths(lap.totalMs),
            mark: markText(lap.mark),
        }));
        this.syncCurrent(splits, elapsedMs);
    }

    /**
     * Updates the lap in progress only (on each tick). It is shown once there
     * is at least one lap.
     *
     * @param {number[]} splits
     * @param {number} elapsedMs
     */
    syncCurrent(splits, elapsedMs) {
        this.#currentRow.visible = splits.length > 0;
        if (!this.#currentRow.visible)
            return;
        this.#currentRow.set({
            name: this.#formatter.lapName(splits.length + 1),
            lapTime: this.#formatter.tenths(currentLapMs(elapsedMs, splits)),
            total: '',
            mark: '',
        });
    }
}

/** @param {'fastest'|'slowest'|null} mark */
function markText(mark) {
    switch (mark) {
    case LapMark.FASTEST:
        // TRANSLATORS: marks the fastest lap in the lap list
        return _('fastest');
    case LapMark.SLOWEST:
        // TRANSLATORS: marks the slowest lap in the lap list
        return _('slowest');
    default:
        return '';
    }
}
