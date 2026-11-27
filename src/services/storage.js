import Gio from 'gi://Gio';

/** GSettings keys; see schemas/org.gnome.shell.extensions.lap-stopwatch.gschema.xml. */
export const Keys = Object.freeze({
    STATE: 'state',
    TOGGLE_HOTKEY: 'toggle-hotkey',
    LAP_HOTKEY: 'lap-hotkey',
});

/** Every settings key that holds a keyboard shortcut. */
export const HOTKEY_KEYS = Object.freeze([Keys.TOGGLE_HOTKEY, Keys.LAP_HOTKEY]);

/**
 * Typed access to the extension's settings. Used by both the extension and
 * the preferences window (it only depends on Gio.Settings).
 */
export class Storage {
    #settings;

    /** @param {Gio.Settings} settings */
    constructor(settings) {
        this.#settings = settings;
    }

    /** The underlying Gio.Settings, for keybindings. */
    get settings() {
        return this.#settings;
    }

    /**
     * @param {string} key
     * @param {() => void} callback
     * @returns {number} handler id for `disconnect()`
     */
    connectChanged(key, callback) {
        return this.#settings.connect(`changed::${key}`, () => callback());
    }

    /** @param {number} id */
    disconnect(id) {
        this.#settings.disconnect(id);
    }

    /**
     * The stored stopwatch state, for `Stopwatch.load()`: null when nothing is
     * stored, the parsed JSON otherwise. Text that is not JSON is returned as
     * is, so `load()` rejects it like any other invalid data.
     *
     * @returns {unknown}
     */
    loadState() {
        const text = this.#settings.get_string(Keys.STATE);
        if (text === '')
            return null;
        try {
            return JSON.parse(text);
        } catch {
            return text;
        }
    }

    /**
     * Saves the stopwatch state; skips the write if nothing changed.
     *
     * @param {object} data - `Stopwatch.toJSON()`
     */
    saveState(data) {
        const text = JSON.stringify(data);
        if (text !== this.#settings.get_string(Keys.STATE))
            this.#settings.set_string(Keys.STATE, text);
    }

    /** Writes pending changes to disk now (at logout). */
    flush() {
        Gio.Settings.sync();
    }

    /**
     * @param {string} key - one of HOTKEY_KEYS
     * @returns {string} accelerator, or '' when unset
     */
    getHotkey(key) {
        return this.#settings.get_strv(key)[0] ?? '';
    }

    /**
     * @param {string} key - one of HOTKEY_KEYS
     * @param {string} accelerator - '' clears it
     */
    setHotkey(key, accelerator) {
        // A shortcut can only do one thing: take it away from the other action.
        if (accelerator) {
            for (const other of HOTKEY_KEYS) {
                if (other !== key && this.getHotkey(other) === accelerator)
                    this.#settings.set_strv(other, []);
            }
        }
        this.#settings.set_strv(key, accelerator ? [accelerator] : []);
    }
}
