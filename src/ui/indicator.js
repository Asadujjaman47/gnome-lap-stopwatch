import Gio from 'gi://Gio';
import GObject from 'gi://GObject';
import St from 'gi://St';

import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';

export const ICON_FILE = 'icons/lap-stopwatch-symbolic.svg';

/**
 * The panel button. For now it only shows the stopwatch icon.
 */
export const StopwatchIndicator = GObject.registerClass(
class StopwatchIndicator extends PanelMenu.Button {
    /**
     * @param {object} deps
     * @param {import('resource:///org/gnome/shell/extensions/extension.js').Extension} deps.extension
     */
    _init({extension}) {
        super._init(0.5, _('Lap Stopwatch'));

        this._icon = new St.Icon({
            gicon: Gio.icon_new_for_string(`${extension.path}/${ICON_FILE}`),
            style_class: 'system-status-icon',
        });
        this.add_child(this._icon);
    }
});
