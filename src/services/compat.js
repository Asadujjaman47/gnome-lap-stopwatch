import Clutter from 'gi://Clutter';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

/*
 * Differences between the GNOME Shell versions we support (46–51) live here,
 * so the rest of the code can stay version-agnostic.
 */

/**
 * Makes an St.BoxLayout vertical. GNOME 48 added `orientation` and deprecated
 * `vertical`; GNOME 51 removed `vertical`.
 *
 * @param {import('gi://St').default.BoxLayout} box
 * @returns {typeof box}
 */
export function makeVertical(box) {
    if ('orientation' in box)
        box.orientation = Clutter.Orientation.VERTICAL;
    else
        box.vertical = true;
    return box;
}

/**
 * How a PanelMenu.Button gets its clicks. GNOME 50 moved it from
 * `vfunc_event` to a Clutter.ClickGesture stored as `_clickGesture`, which
 * opens the menu on any button press.
 *
 * @param {import('resource:///org/gnome/shell/ui/panelMenu.js').Button} button
 * @returns {boolean} true on GNOME 50+
 */
export function panelButtonUsesGestures(button) {
    return Clutter.ClickGesture !== undefined && button._clickGesture instanceof Clutter.ClickGesture;
}

/** @returns {boolean} whether Clutter has LongPressGesture (GNOME 49+) */
export function hasLongPressGesture() {
    return Clutter.LongPressGesture !== undefined;
}

/**
 * Shows the on-screen display popup (as for volume keys) on every monitor,
 * with an icon and a label but no level bar. GNOME 49 changed the
 * OsdWindowManager API: `show(monitorIndex, …)` became `showAll(…)`.
 *
 * @param {import('gi://Gio').default.Icon} icon
 * @param {string} label
 */
export function showOsd(icon, label) {
    const osd = Main.osdWindowManager;
    if (typeof osd.showAll === 'function')
        osd.showAll(icon, label, null, null);
    else
        osd.show(-1, icon, label, null, null);
}
