import Gio from 'gi://Gio';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {Formatter} from './src/core/format.js';
import {lapsFromSplits} from './src/core/laps.js';
import {Stopwatch} from './src/core/stopwatch.js';
import {showOsd} from './src/services/compat.js';
import {Keybindings} from './src/services/keybindings.js';
import {Keys, Storage} from './src/services/storage.js';
import {Ticker} from './src/services/ticker.js';
import {ICON_FILE, StopwatchIndicator} from './src/ui/indicator.js';

export default class LapStopwatchExtension extends Extension {
    enable() {
        const storage = new Storage(this.getSettings());
        const stopwatch = new Stopwatch({
            onSignalError: (name, e) => console.error(`Lap Stopwatch: "${name}" handler failed`, e),
        });
        this._storage = storage;
        this._stopwatch = stopwatch;

        if (!stopwatch.load(storage.loadState()))
            console.warn('Lap Stopwatch: the saved stopwatch was invalid and has been reset');
        storage.saveState(stopwatch.toJSON());
        this._saveId = stopwatch.connect('changed', () => storage.saveState(stopwatch.toJSON()));

        // Paused by a screen lock (see disable()): carry on now.
        if (this._resumeOnUnlock) {
            this._resumeOnUnlock = false;
            stopwatch.start();
        }

        // A bound method, not an arrow: an arrow here would share enable()'s
        // scope (and keep the stopwatch alive) wherever it is cached.
        this._formatter = new Formatter({gettext: this.gettext.bind(this)});
        this._icon = Gio.icon_new_for_string(`${this.path}/${ICON_FILE}`);
        this._ticker = new Ticker(stopwatch);
        this._indicator = new StopwatchIndicator({
            extension: this,
            stopwatch,
            ticker: this._ticker,
            formatter: this._formatter,
            icon: this._icon,
        });
        Main.panel.addToStatusArea(this.uuid, this._indicator);

        this._keybindings = new Keybindings(storage.settings);
        this._keybindings.bind(Keys.TOGGLE_HOTKEY, () => stopwatch.toggle());
        this._keybindings.bind(Keys.LAP_HOTKEY, () => this._lapFromShortcut());

        // At logout, shutdown or reboot, pause: time away is not counted,
        // and the stopwatch is still paused at the next login.
        this._shutdownId = global.connect('shutdown', () => this._onShutdown());
    }

    _onShutdown() {
        this._stopwatch.pause();
        this._storage.flush();
    }

    /** The panel shows whole seconds only, so confirm a lap on screen. */
    _lapFromShortcut() {
        const stopwatch = this._stopwatch;
        if (!stopwatch.lap())
            return;
        const lap = lapsFromSplits(stopwatch.splits).at(-1);
        showOsd(this._icon,
            `${this._formatter.lapName(lap.number)} · ${this._formatter.tenths(lap.lapMs)}`);
    }

    /*
     * The extension does not run on the lock screen (no "unlock-dialog"
     * session mode), so GNOME Shell disables it when the screen locks and
     * enables it again on unlock. A running stopwatch is paused here and
     * resumed in enable(), so time spent locked is not counted. The flag is
     * kept on this object, which GNOME Shell keeps for the whole session:
     * if the session ends while locked, the stopwatch stays paused.
     */
    disable() {
        if (Main.sessionMode.isLocked && this._stopwatch?.isRunning) {
            this._resumeOnUnlock = true;
            this._stopwatch.pause();
        }

        if (this._shutdownId) {
            global.disconnect(this._shutdownId);
            this._shutdownId = 0;
        }
        this._keybindings?.destroy();
        this._indicator?.destroy();
        this._ticker?.destroy();
        if (this._saveId)
            this._stopwatch.disconnect(this._saveId);

        this._keybindings = null;
        this._indicator = null;
        this._ticker = null;
        this._saveId = 0;
        this._icon = null;
        this._formatter = null;
        this._stopwatch = null;
        this._storage = null;
    }
}
