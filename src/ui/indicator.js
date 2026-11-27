import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';

import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import {hasLongPressGesture, panelButtonUsesGestures} from '../services/compat.js';
import {LapList} from './lapList.js';
import {Tooltip} from './tooltip.js';
import {setDimmed} from './util.js';

export const ICON_FILE = 'icons/lap-stopwatch-symbolic.svg';
const LAP_ICON_FILE = 'icons/lap-stopwatch-lap-symbolic.svg';
const RESET_ICON_FILE = 'icons/lap-stopwatch-reset-symbolic.svg';

/** A touch held this long opens the menu instead of starting/pausing. */
const LONG_PRESS_MS = 500;

/**
 * The panel button and its menu.
 *
 * Panel: the stopwatch icon when reset, otherwise the elapsed time in whole
 * seconds (dimmed while paused).
 *
 * Left click or tap: start / pause / resume. Right click or long press: the
 * menu. With keyboard focus, Enter, Space or Down open the menu (GNOME's
 * PopupMenu handles those keys on the button), with the Start/Pause button
 * focused.
 */
export const StopwatchIndicator = GObject.registerClass(
class StopwatchIndicator extends PanelMenu.Button {
    /**
     * @param {object} deps
     * @param {import('resource:///org/gnome/shell/extensions/extension.js').Extension} deps.extension
     * @param {import('../core/stopwatch.js').Stopwatch} deps.stopwatch
     * @param {import('../services/ticker.js').Ticker} deps.ticker
     * @param {import('../core/format.js').Formatter} deps.formatter
     * @param {import('gi://Gio').default.Icon} deps.icon
     */
    _init({extension, stopwatch, ticker, formatter, icon}) {
        super._init(0.5, _('Lap Stopwatch'));
        this._stopwatch = stopwatch;
        this._ticker = ticker;
        this._formatter = formatter;
        this._longPressId = 0;
        /** The lap list is only rebuilt while the menu is open. */
        this._lapsDirty = true;

        this._buildPanel(icon);
        this._buildMenu(extension);
        this._setUpClicks();

        this._changedId = stopwatch.connect('changed', () => this._sync());
        this._tickId = ticker.connect('tick', () => this._syncTime());
        this.menu.connect('open-state-changed', (_menu, open) => {
            ticker.fast = open;
            if (open)
                this._sync();
        });

        this._sync();
    }

    _buildPanel(icon) {
        this._icon = new St.Icon({gicon: icon, style_class: 'system-status-icon'});
        this._panelTime = new St.Label({
            style_class: 'lap-stopwatch-panel-time',
            y_align: Clutter.ActorAlign.CENTER,
        });
        const box = new St.BoxLayout({style_class: 'lap-stopwatch-panel-box'});
        box.add_child(this._icon);
        box.add_child(this._panelTime);
        this.add_child(box);
    }

    _buildMenu(extension) {
        // Precise time
        const timeItem = new PopupMenu.PopupBaseMenuItem({
            activate: false,
            hover: false,
            can_focus: false,
            style_class: 'lap-stopwatch-time-item',
        });
        timeItem.track_hover = false;
        this._menuTime = new St.Label({
            style_class: 'lap-stopwatch-menu-time',
            x_expand: true,
            x_align: Clutter.ActorAlign.CENTER,
        });
        timeItem.add_child(this._menuTime);
        this.menu.addMenuItem(timeItem);

        // Start/Pause, Lap, Reset as icon buttons with a label on hover or
        // focus. Buttons keep the menu open.
        // Not reactive, so the row is never highlighted; its buttons still are.
        const controls = new PopupMenu.PopupBaseMenuItem({
            activate: false,
            reactive: false,
            can_focus: false,
            style_class: 'lap-stopwatch-controls',
        });
        const box = new St.BoxLayout({
            style_class: 'lap-stopwatch-controls-box',
            x_expand: true,
            x_align: Clutter.ActorAlign.CENTER,
        });
        const icon = file => Gio.icon_new_for_string(`${extension.path}/${file}`);
        this._startIcon = new Gio.ThemedIcon({name: 'media-playback-start-symbolic'});
        this._pauseIcon = new Gio.ThemedIcon({name: 'media-playback-pause-symbolic'});
        this._toggleButton = this._makeButton(() => this._stopwatch.toggle(), this._startIcon, _('Start'));
        this._lapButton = this._makeButton(() => this._stopwatch.lap(), icon(LAP_ICON_FILE), _('Lap'));
        this._resetButton = this._makeButton(() => this._stopwatch.reset(), icon(RESET_ICON_FILE), _('Reset'));
        box.add_child(this._toggleButton);
        box.add_child(this._lapButton);
        box.add_child(this._resetButton);
        controls.add_child(box);
        this.menu.addMenuItem(controls);

        // Laps
        this._lapsSeparator = new PopupMenu.PopupSeparatorMenuItem();
        this.menu.addMenuItem(this._lapsSeparator);
        this._laps = new LapList(this._formatter);
        this._addScrollableSection(this._laps.section);

        this._copyItem = new PopupMenu.PopupImageMenuItem(_('Copy laps'), 'edit-copy-symbolic');
        this._copyItem.connect('activate', () => this._copyLaps());
        this.menu.addMenuItem(this._copyItem);

        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        const settingsItem = new PopupMenu.PopupImageMenuItem(_('Settings'), 'preferences-system-symbolic');
        settingsItem.connect('activate', () => extension.openPreferences());
        this.menu.addMenuItem(settingsItem);
    }

    /**
     * @param {() => void} onClicked
     * @param {import('gi://Gio').default.Icon} gicon
     * @param {string} text - accessible name and hover label
     */
    _makeButton(onClicked, gicon, text) {
        const button = new St.Button({
            style_class: 'icon-button lap-stopwatch-button',
            can_focus: true,
            accessible_name: text,
            child: new St.Icon({gicon}),
        });
        button.connect('clicked', onClicked);
        button._tooltip = new Tooltip(button, text);
        return button;
    }

    /**
     * @param {St.Button} button
     * @param {import('gi://Gio').default.Icon} gicon
     * @param {string} text
     */
    _setButton(button, gicon, text) {
        button.child.gicon = gicon;
        button.accessible_name = text;
        button._tooltip.text = text;
    }

    /**
     * The lap list can be long, so it scrolls: GNOME caps the menu's height
     * at the screen height, which only helps if part of it scrolls. The
     * section stays a child of the menu; only its actor moves into a scroll
     * view.
     *
     * @param {PopupMenu.PopupMenuSection} section
     */
    _addScrollableSection(section) {
        this.menu.addMenuItem(section);
        const index = this.menu.box.get_children().indexOf(section.actor);
        this.menu.box.remove_child(section.actor);
        this._lapsScroll = new St.ScrollView({
            style_class: 'lap-stopwatch-laps-scroll vfade',
            hscrollbar_policy: St.PolicyType.NEVER,
            vscrollbar_policy: St.PolicyType.AUTOMATIC,
            overlay_scrollbars: true,
            x_expand: true,
            child: section.actor,
        });
        this.menu.box.insert_child_at_index(this._lapsScroll, index);
    }

    _copyLaps() {
        const text = this._formatter.lapsText(this._stopwatch.splits, this._stopwatch.elapsedMs);
        St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, text);
    }

    // --- Clicks ----------------------------------------------------------

    /**
     * GNOME 50+: the button's own click gesture opens the menu on any
     * button, so it is switched off and replaced by ours. GNOME 46–49:
     * handled in vfunc_event below.
     */
    _setUpClicks() {
        this._usesGestures = panelButtonUsesGestures(this);
        if (!this._usesGestures)
            return;

        this._clickGesture.set_enabled(false);
        const click = new Clutter.ClickGesture();
        click.connect('recognize', gesture => {
            const button = gesture.get_button();
            if (button === Clutter.BUTTON_SECONDARY)
                this.menu.toggle();
            else if (button === Clutter.BUTTON_PRIMARY || button === 0) // 0: touch
                this._onPrimary();
        });
        this.add_action(click);

        if (hasLongPressGesture()) {
            const longPress = new Clutter.LongPressGesture();
            longPress.connect('recognize', () => this.menu.open());
            this.add_action(longPress);
        }
    }

    vfunc_event(event) {
        // Clutter.Actor has no default handler to chain up to; propagating
        // is what it would do.
        if (this._usesGestures)
            return Clutter.EVENT_PROPAGATE;

        // GNOME 46–49. PanelMenu.Button's own vfunc_event (opening the menu
        // on any press) is replaced, not chained up to.
        switch (event.type()) {
        case Clutter.EventType.BUTTON_PRESS:
            if (event.get_button() === Clutter.BUTTON_PRIMARY) {
                this._onPrimary();
                return Clutter.EVENT_STOP;
            }
            if (event.get_button() === Clutter.BUTTON_SECONDARY) {
                this.menu.toggle();
                return Clutter.EVENT_STOP;
            }
            break;
        case Clutter.EventType.TOUCH_BEGIN:
            this._cancelLongPress();
            this._longPressId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, LONG_PRESS_MS, () => {
                this._longPressId = 0;
                this.menu.open();
                return GLib.SOURCE_REMOVE;
            });
            return Clutter.EVENT_STOP;
        case Clutter.EventType.TOUCH_END:
            if (this._longPressId) {
                this._cancelLongPress();
                this._onPrimary();
            }
            return Clutter.EVENT_STOP;
        case Clutter.EventType.TOUCH_CANCEL:
            this._cancelLongPress();
            break;
        }
        return Clutter.EVENT_PROPAGATE;
    }

    _onPrimary() {
        this.menu.close();
        this._stopwatch.toggle();
    }

    _cancelLongPress() {
        if (this._longPressId) {
            GLib.source_remove(this._longPressId);
            this._longPressId = 0;
        }
    }

    // --- Display ---------------------------------------------------------

    /** Everything, after a state change or when the menu opens. */
    _sync() {
        const stopwatch = this._stopwatch;
        const splits = stopwatch.splits;

        this._icon.visible = stopwatch.isReset;
        this._panelTime.visible = !stopwatch.isReset;
        setDimmed(this._panelTime, stopwatch.isPaused);

        if (stopwatch.isRunning)
            this._setButton(this._toggleButton, this._pauseIcon, _('Pause'));
        else
            this._setButton(this._toggleButton, this._startIcon, stopwatch.isPaused ? _('Resume') : _('Start'));
        this._setButtonSensitive(this._lapButton, stopwatch.canLap);
        this._setButtonSensitive(this._resetButton, !stopwatch.isReset);

        const hasLaps = splits.length > 0;
        this._lapsSeparator.visible = hasLaps;
        this._lapsScroll.visible = hasLaps;
        this._copyItem.visible = hasLaps;

        this._lapsDirty = true;
        this._syncTime();
    }

    /** The times only, on each tick. */
    _syncTime() {
        const elapsed = this._stopwatch.elapsedMs;
        this._panelTime.text = this._formatter.seconds(elapsed);
        if (!this.menu.isOpen)
            return;
        if (this._lapsDirty) {
            this._lapsDirty = false;
            this._laps.sync(this._stopwatch.splits, elapsed);
        }
        this._menuTime.text = this._formatter.tenths(elapsed);
        this._laps.syncCurrent(this._stopwatch.splits, elapsed);
    }

    _setButtonSensitive(button, sensitive) {
        button.reactive = sensitive;
        button.can_focus = sensitive;
        setDimmed(button, !sensitive);
    }

    _onDestroy() {
        this._cancelLongPress();
        this._stopwatch.disconnect(this._changedId);
        this._ticker.disconnect(this._tickId);

        // GNOME Shell's panel connects to the menu with connectObject(…, panel)
        // (Panel._onMenuSet, GNOME 46–51). That registers the menu in the
        // global signal tracker until the *panel* is destroyed, so a destroyed
        // indicator, and everything it refers to, would stay in memory after
        // every disable (every screen lock). Close the menu first so the
        // panel still sees it close, then drop that connection.
        this.menu?.close();
        this.menu?.disconnectObject(Main.panel);

        super._onDestroy();
    }
});
