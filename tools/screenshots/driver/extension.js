/*
 * Development-only helper, run by tools/screenshots/run.sh inside a headless
 * GNOME Shell. It drives Lap Stopwatch with virtual mouse and keyboard input
 * (the same path real input takes), checks the results, writes PASS / FAIL
 * lines to driver.log and saves screenshots to $LAP_STOPWATCH_SCREENSHOT_DIR.
 * It reaches into the extension's private fields on purpose; it is never
 * shipped.
 */
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Shell from 'gi://Shell';
import St from 'gi://St';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Config from 'resource:///org/gnome/shell/misc/config.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const TARGET = 'lap-stopwatch@asadujjaman47.github.io';

const wait = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
    resolve();
    return GLib.SOURCE_REMOVE;
}));

export default class TestDriver extends Extension {
    enable() {
        this._out = GLib.getenv('LAP_STOPWATCH_SCREENSHOT_DIR');
        // This helper is disabled on lock and enabled again on unlock; the
        // scenario that is already running carries on, so start it only once.
        const started = Gio.File.new_for_path(`${this._out}/.started`);
        if (!this._out || started.query_exists(null))
            return;
        started.create(Gio.FileCreateFlags.NONE, null).close(null);
        const run = GLib.getenv('LAP_STOPWATCH_DRIVER_SCENARIO') === 'qa'
            ? import('./qa.js').then(({Qa}) => new Qa(text => this._log(text)).run())
            : this._run();
        run
            .catch(e => this._log(`ERROR ${e}\n${e.stack}`))
            .finally(() => this._log('DONE'));
    }

    disable() {}

    // --- Helpers -------------------------------------------------------------

    _log(text) {
        const file = Gio.File.new_for_path(`${this._out}/driver.log`);
        const stream = file.append_to(Gio.FileCreateFlags.NONE, null);
        stream.write_all(`${text}\n`, null);
        stream.close(null);
    }

    _check(name, ok, detail = '') {
        this._log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail === '' ? '' : ` (${detail})`}`);
    }

    async _shot(name, rect = null) {
        const file = Gio.File.new_for_path(`${this._out}/${name}.png`);
        const stream = file.replace(null, false, Gio.FileCreateFlags.REPLACE_DESTINATION, null);
        const shooter = new Shell.Screenshot();
        if (rect)
            await shooter.screenshot_area(rect.x, rect.y, rect.width, rect.height, stream);
        else
            await shooter.screenshot(false, stream);
        stream.close(null);
        this._log(`shot ${name}`);
    }

    /** The running extension object (a new one after disable/enable is not created; fields are). */
    get _ext() {
        return Main.extensionManager.lookup(TARGET)?.stateObj;
    }

    get _sw() {
        return this._ext?._stopwatch ?? null;
    }

    get _ind() {
        return this._ext?._indicator ?? null;
    }

    async _waitForTarget() {
        for (let i = 0; i < 50; i++) {
            if (this._ind)
                return;
            await wait(200);
        }
        throw new Error('Lap Stopwatch did not start');
    }

    _stored() {
        try {
            return JSON.parse(this._settings.get_string('state') || 'null');
        } catch {
            return 'unparsable';
        }
    }

    _usec() {
        return GLib.get_monotonic_time();
    }

    async _click(actor, button = Clutter.BUTTON_PRIMARY) {
        const [x, y] = actor.get_transformed_position();
        const [width, height] = actor.get_transformed_size();
        this._pointer.notify_absolute_motion(this._usec(), x + width / 2, y + height / 2);
        await wait(150);
        this._pointer.notify_button(this._usec(), button, Clutter.ButtonState.PRESSED);
        await wait(60);
        this._pointer.notify_button(this._usec(), button, Clutter.ButtonState.RELEASED);
        await wait(400);
    }

    /** Presses the keys in order, then releases them in reverse. */
    async _keys(...keyvals) {
        for (const keyval of keyvals) {
            this._keyboard.notify_keyval(this._usec(), keyval, Clutter.KeyState.PRESSED);
            await wait(30);
        }
        for (const keyval of [...keyvals].reverse()) {
            this._keyboard.notify_keyval(this._usec(), keyval, Clutter.KeyState.RELEASED);
            await wait(30);
        }
        await wait(400);
    }

    _clipboardText() {
        return new Promise(resolve =>
            St.Clipboard.get_default().get_text(St.ClipboardType.CLIPBOARD, (_c, text) => resolve(text)));
    }

    _panelRect() {
        const monitor = Main.layoutManager.primaryMonitor;
        return {x: monitor.width - 360, y: 0, width: 360, height: Main.panel.height};
    }

    _menuRect() {
        const actor = this._ind.menu.actor;
        const [x, y] = actor.get_transformed_position();
        const [width, height] = actor.get_transformed_size();
        const monitor = Main.layoutManager.primaryMonitor;
        const left = Math.max(0, Math.floor(x) - 16);
        const right = Math.min(monitor.width, Math.ceil(x + width) + 16);
        return {x: left, y: 0, width: right - left, height: Math.ceil(y + height) + 16};
    }

    async _openMenu() {
        if (!this._ind.menu.isOpen)
            this._ind.menu.open();
        await wait(700);
    }

    async _restartExtension() {
        Main.extensionManager.disableExtension(TARGET);
        await wait(1000);
        Main.extensionManager.enableExtension(TARGET);
        await this._waitForTarget();
        await wait(300);
    }

    // --- Scenario --------------------------------------------------------------

    async _run() {
        await wait(1500);
        await this._waitForTarget();
        this._settings = this._ext.getSettings();
        // GNOME 51 removed Clutter.get_default_backend().
        const backend = global.stage.context?.get_backend?.() ?? Clutter.get_default_backend();
        const seat = backend.get_default_seat();
        this._pointer = seat.create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
        this._keyboard = seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
        // A new pointer must first be seen moving, like a real mouse, or its
        // first click can be lost.
        this._pointer.notify_absolute_motion(this._usec(), 640, 400);
        await wait(300);
        this._pointer.notify_absolute_motion(this._usec(), 641, 401);
        await wait(300);
        this._log(`GNOME Shell ${Config.PACKAGE_VERSION}; panel clicks via ` +
            `${this._ind._usesGestures ? 'Clutter gestures' : 'vfunc_event'}`);

        // 1. Reset: just the icon.
        this._check('starts reset, showing the icon',
            this._sw.isReset && this._ind._icon.visible && !this._ind._panelTime.visible);
        await this._shot('panel-reset', this._panelRect());

        // 2. Left click starts; the menu stays closed.
        await this._click(this._ind);
        this._check('left click starts', this._sw.isRunning, this._sw.status);
        this._check('left click does not open the menu', !this._ind.menu.isOpen);
        this._check('running state is saved', this._stored()?.status === 'running');
        await wait(2100);
        this._check('panel counts whole seconds', this._ind._panelTime.text === '0:02',
            this._ind._panelTime.text);
        await this._shot('panel-running', this._panelRect());

        // 3. Left click pauses; the time is dimmed.
        await this._click(this._ind);
        this._check('left click pauses', this._sw.isPaused, this._sw.status);
        this._check('paused time is dimmed', this._ind._panelTime.opacity < 255);
        await this._shot('panel-paused', this._panelRect());

        // 4. Right click opens the menu without starting.
        await this._click(this._ind, Clutter.BUTTON_SECONDARY);
        this._check('right click opens the menu', this._ind.menu.isOpen);
        this._check('right click leaves the stopwatch paused', this._sw.isPaused);
        this._check('toggle button says Resume', this._ind._toggleButton.accessible_name === 'Resume',
            this._ind._toggleButton.accessible_name);
        this._check('Lap is disabled while paused', !this._ind._lapButton.reactive);

        // 5. Menu buttons keep the menu open.
        await this._click(this._ind._toggleButton);
        this._check('Resume button resumes', this._sw.isRunning);
        this._check('menu stays open after a button', this._ind.menu.isOpen);
        this._check('toggle button says Pause', this._ind._toggleButton.accessible_name === 'Pause');
        const first = this._ind._menuTime.text;
        await wait(350);
        const second = this._ind._menuTime.text;
        this._check('menu shows tenths and updates while open',
            /^\d+:\d\d\.\d$/.test(second) && first !== second, `${first} → ${second}`);

        for (const delay of [700, 300, 1100]) {
            await wait(delay);
            await this._click(this._ind._lapButton);
        }
        this._check('three laps recorded', this._sw.lapCount === 3, String(this._sw.lapCount));
        const rows = this._ind._laps.section.box.get_children().filter(row => row.visible);
        this._check('lap list shows 3 laps and the lap in progress', rows.length === 4, String(rows.length));
        this._log(`lap rows: ${rows.map(row => row.accessible_name).join(' | ')}`);
        const marks = rows.map(row => row._mark.text).filter(Boolean);
        this._check('fastest and slowest are marked',
            marks.includes('fastest') && marks.includes('slowest'), marks.join(','));
        this._check('Copy laps is shown', this._ind._copyItem.visible);

        // 6. Screenshots of the menu in every style.
        const iface = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
        const a11y = new Gio.Settings({schema_id: 'org.gnome.desktop.a11y.interface'});
        const styles = [
            ['dark', 'prefer-dark', false, 1.0],
            ['light', 'prefer-light', false, 1.0],
            ['high-contrast', 'prefer-dark', true, 1.0],
            ['large-text', 'prefer-dark', false, 1.5],
        ];
        for (const [name, scheme, highContrast, scale] of styles) {
            iface.set_string('color-scheme', scheme);
            a11y.set_boolean('high-contrast', highContrast);
            iface.set_double('text-scaling-factor', scale);
            await wait(1200);
            await this._openMenu();
            await this._shot(`menu-${name}`, this._menuRect());
        }
        iface.set_string('color-scheme', 'prefer-dark');
        a11y.set_boolean('high-contrast', false);
        iface.set_double('text-scaling-factor', 1.0);
        await wait(1000);

        // Display-only rows must not highlight under the pointer.
        await this._openMenu();
        const hoverRows = [this._ind._menuTime.get_parent(), rows[1]];
        const highlighted = [];
        for (const row of hoverRows) {
            const [x, y] = row.get_transformed_position();
            const [width, height] = row.get_transformed_size();
            this._pointer.notify_absolute_motion(this._usec(), x + width / 2, y + height / 2);
            await wait(300);
            if (row.has_style_pseudo_class('hover') || row.active)
                highlighted.push(row.constructor.name);
        }
        this._check('time and lap rows do not highlight on hover', highlighted.length === 0,
            highlighted.join(', '));

        // Icon buttons show their name under the pointer.
        await this._openMenu();
        const [lx, ly] = this._ind._lapButton.get_transformed_position();
        const [lw, lh] = this._ind._lapButton.get_transformed_size();
        this._pointer.notify_absolute_motion(this._usec(), lx + lw / 2, ly + lh / 2);
        await wait(250);
        this._check('no label before the hover delay', !this._ind._lapButton._tooltip.visible);
        await wait(500);
        this._check('hovering Lap shows its label', this._ind._lapButton._tooltip.visible);
        await this._shot('menu-tooltip', this._menuRect());
        this._pointer.notify_absolute_motion(this._usec(), 100, 700);
        await wait(300);
        this._check('the label hides when the pointer leaves', !this._ind._lapButton._tooltip.visible);

        // 7. Copy laps.
        await this._openMenu();
        await this._click(this._ind._copyItem);
        const copied = await this._clipboardText();
        const lines = (copied ?? '').split('\n');
        this._check('Copy laps puts a table on the clipboard',
            lines.length === 5 && lines[0] === 'Lap\tLap time\tTotal' && lines[4].startsWith('Total\t\t'),
            JSON.stringify(copied));
        this._check('menu closes after Copy laps', !this._ind.menu.isOpen);

        // 8. Keyboard: on the focused panel button Enter opens the menu with
        // Start/Pause focused (GNOME's PopupMenu handles the keys there).
        // Park the pointer away from the menu: hovering an item focuses it.
        this._pointer.notify_absolute_motion(this._usec(), 100, 700);
        await wait(1000);
        this._ind.grab_key_focus();
        await wait(200);
        this._check('panel button has key focus', global.stage.key_focus === this._ind);
        await this._keys(Clutter.KEY_Return);
        this._check('Enter on the panel button opens the menu', this._ind.menu.isOpen);
        // GNOME 51 focuses the first button; on 46–50 the menu itself has
        // focus and Tab moves into it, as in every panel menu there.
        if (global.stage.key_focus !== this._ind._toggleButton) {
            this._log('focus is on the menu; pressing Tab');
            await this._keys(Clutter.KEY_Tab);
        }
        this._check('Start/Pause button has key focus',
            global.stage.key_focus === this._ind._toggleButton, String(global.stage.key_focus));
        this._check('keyboard focus shows the button label', this._ind._toggleButton._tooltip.visible);
        const beforeSpace = this._sw.status;
        await this._keys(Clutter.KEY_space);
        this._check('Space on Start/Pause starts/pauses', this._sw.status !== beforeSpace,
            `${beforeSpace} → ${this._sw.status}`);
        this._check('menu stays open', this._ind.menu.isOpen);
        await this._keys(Clutter.KEY_Escape);
        this._check('Escape closes the menu', !this._ind.menu.isOpen);
        this._check('labels are hidden with the menu',
            ![this._ind._toggleButton, this._ind._lapButton, this._ind._resetButton]
                .some(button => button._tooltip.visible));
        if (!this._sw.isRunning)
            this._sw.start();

        // 9. Global shortcuts.
        const shortcutsBound = () => ['toggle-hotkey', 'lap-hotkey'].filter(key =>
            (Main.wm._allowedKeybindings?.[key] ?? Shell.ActionMode.NONE) !== Shell.ActionMode.NONE).length;
        this._settings.set_strv('toggle-hotkey', ['<Super><Alt>s']);
        this._settings.set_strv('lap-hotkey', ['<Super><Alt>l']);
        await wait(500);
        this._check('both shortcuts are bound', shortcutsBound() === 2, String(shortcutsBound()));
        const lapsBefore = this._sw.lapCount;
        await this._keys(Clutter.KEY_Super_L, Clutter.KEY_Alt_L, Clutter.KEY_l);
        this._check('lap shortcut records a lap', this._sw.lapCount === lapsBefore + 1,
            `${lapsBefore} → ${this._sw.lapCount}`);
        await wait(150);
        await this._shot('osd-lap');
        await this._keys(Clutter.KEY_Super_L, Clutter.KEY_Alt_L, Clutter.KEY_s);
        this._check('start/pause shortcut pauses', this._sw.isPaused, this._sw.status);
        await this._keys(Clutter.KEY_Super_L, Clutter.KEY_Alt_L, Clutter.KEY_s);
        this._check('start/pause shortcut resumes', this._sw.isRunning, this._sw.status);

        // 10. Disable/enable (like a GNOME Shell restart) keeps running and counting.
        const beforeRestart = this._sw.elapsedMs;
        const lapsBeforeRestart = this._sw.lapCount;
        await this._restartExtension();
        const afterRestart = this._sw.elapsedMs;
        this._check('still running after disable/enable', this._sw.isRunning, this._sw.status);
        this._check('time kept counting while disabled', afterRestart - beforeRestart >= 1200,
            `+${afterRestart - beforeRestart} ms`);
        this._check('laps kept', this._sw.lapCount === lapsBeforeRestart);
        this._check('shortcuts bound again', shortcutsBound() === 2, String(shortcutsBound()));

        // 11. Lock pauses, unlock resumes; locked time is not counted.
        if (Main.screenShield) {
            const beforeLock = this._sw.elapsedMs;
            Main.screenShield.lock(false);
            await wait(3000);
            this._check('locked', Main.sessionMode.isLocked);
            this._check('extension is off while locked', this._sw === null);
            this._check('saved as paused while locked', this._stored()?.status === 'paused',
                JSON.stringify(this._stored()));
            this._check('shortcuts removed while locked', shortcutsBound() === 0, String(shortcutsBound()));
            Main.screenShield.deactivate(false);
            await wait(2500);
            await this._waitForTarget();
            this._check('unlocked', !Main.sessionMode.isLocked);
            this._check('running again after unlock', this._sw?.isRunning === true, this._sw?.status);
            const gained = this._sw.elapsedMs - beforeLock;
            this._check('locked time not counted', gained < 3000, `+${gained} ms over ~5.5 s locked`);
        } else {
            this._log('SKIP lock: no screen shield in this session');
        }

        // 12. Reset from the menu.
        await this._openMenu();
        await this._click(this._ind._resetButton);
        this._check('Reset button resets', this._sw.isReset, this._sw.status);
        this._check('icon is back in the panel', this._ind._icon.visible && !this._ind._panelTime.visible);
        this._check('lap list and Copy laps hidden', !this._ind._lapsScroll.visible && !this._ind._copyItem.visible);
        this._check('Lap and Reset disabled', !this._ind._lapButton.reactive && !this._ind._resetButton.reactive);
        this._check('toggle button says Start', this._ind._toggleButton.accessible_name === 'Start');
        await this._shot('menu-reset', this._menuRect());
        this._ind.menu.close();
        await wait(400);

        // 13. A corrupted saved state resets with a warning instead of failing.
        this._settings.set_string('state', '{not json');
        await this._restartExtension();
        this._check('corrupted state gives a reset stopwatch', this._sw.isReset);
        this._check('corrupted state is replaced by a valid one', this._stored()?.status === 'reset',
            this._settings.get_string('state'));

        // 14. Preferences window.
        this._ext.openPreferences();
        await wait(5000);
        await this._shot('prefs');

        // 15. Logout: GNOME Shell emits "shutdown" on global. Emitting it here
        // would also run the shell's own shutdown handlers (one waits forever
        // in a test session), so check the connection and call our handler.
        this._check('shutdown handler connected',
            GObject.signal_handler_is_connected(global, this._ext._shutdownId));
        await this._click(this._ind);
        await wait(1100);
        this._check('running before logout', this._sw.isRunning, this._sw.status);
        this._ext._onShutdown();
        await wait(300);
        this._check('logout pauses and saves', this._stored()?.status === 'paused',
            JSON.stringify(this._stored()));
    }
}
