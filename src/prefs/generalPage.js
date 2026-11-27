import Adw from 'gi://Adw';
import GObject from 'gi://GObject';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

/**
 * "General" preferences. Keyboard shortcuts are added here later.
 */
export const GeneralPage = GObject.registerClass(
class LapStopwatchGeneralPage extends Adw.PreferencesPage {
    _init() {
        super._init({
            title: _('General'),
            icon_name: 'preferences-system-symbolic',
        });
    }
});
