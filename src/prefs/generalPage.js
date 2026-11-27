import Adw from 'gi://Adw';
import GObject from 'gi://GObject';
import Gtk from 'gi://Gtk';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {Keys} from '../services/storage.js';
import {HotkeyRow} from './widgets/hotkeyRow.js';

/**
 * "General" preferences: keyboard shortcuts and about.
 */
export const GeneralPage = GObject.registerClass(
class LapStopwatchGeneralPage extends Adw.PreferencesPage {
    /**
     * @param {object} args
     * @param {import('../services/storage.js').Storage} args.storage
     * @param {object} args.metadata - the extension's metadata.json
     */
    _init({storage, metadata}) {
        super._init({
            title: _('General'),
            icon_name: 'preferences-system-symbolic',
        });

        this.add(this._shortcutGroup(storage));
        this.add(this._aboutGroup(metadata));
    }

    _shortcutGroup(storage) {
        const group = new Adw.PreferencesGroup({
            title: _('Keyboard shortcuts'),
            description: _('Work everywhere except on the lock screen'),
        });
        group.add(this._hotkeyRow(storage, Keys.TOGGLE_HOTKEY,
            _('Start or pause'), _('Same as clicking the stopwatch in the top bar')));
        group.add(this._hotkeyRow(storage, Keys.LAP_HOTKEY,
            _('Lap'), _('Records a lap while the stopwatch runs')));
        return group;
    }

    _hotkeyRow(storage, key, title, subtitle) {
        return new HotkeyRow({
            title,
            subtitle,
            getAccelerator: () => storage.getHotkey(key),
            setAccelerator: accelerator => storage.setHotkey(key, accelerator),
            watch: onChange => {
                const id = storage.connectChanged(key, onChange);
                return () => storage.disconnect(id);
            },
        });
    }

    _aboutGroup(metadata) {
        const group = new Adw.PreferencesGroup({title: _('About')});
        group.add(new Adw.ActionRow({
            title: _('Version'),
            subtitle: metadata['version-name'] ?? String(metadata.version ?? ''),
        }));

        const projectRow = new Adw.ActionRow({
            title: _('Project page'),
            subtitle: metadata.url,
        });
        projectRow.add_suffix(new Gtk.LinkButton({
            uri: metadata.url,
            label: _('Open'),
            valign: Gtk.Align.CENTER,
        }));
        group.add(projectRow);
        return group;
    }
});
