import GLib from 'gi://GLib';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

/** Hover this long before the label shows (keyboard focus shows it at once). */
const SHOW_DELAY_MS = 400;
/** Gap between the button and the label. */
const GAP_PX = 6;

/**
 * A text label shown under an icon button while the pointer rests on it or
 * it has keyboard focus. GNOME Shell has no tooltips for St widgets; this
 * uses the theme's `dash-label` style, which the dash uses for app names.
 *
 * The label lives in Main.uiGroup, above the menu. It is destroyed together
 * with its button.
 */
export class Tooltip {
    #button;
    #label;
    #showId = 0;
    #signalIds;

    /**
     * @param {St.Button} button
     * @param {string} text
     */
    constructor(button, text) {
        this.#button = button;
        this.#label = new St.Label({style_class: 'dash-label lap-stopwatch-tooltip', text});
        this.#label.hide();
        Main.uiGroup.add_child(this.#label);

        this.#signalIds = [
            button.connect('notify::hover', () => this.#update()),
            button.connect('key-focus-in', () => this.#update()),
            button.connect('key-focus-out', () => this.#update()),
            button.connect('notify::mapped', () => this.#update()),
            button.connect('clicked', () => this.#hide()),
            button.connect('destroy', () => this.destroy()),
        ];
    }

    /** @param {string} text */
    set text(text) {
        this.#label.text = text;
    }

    get visible() {
        return this.#label?.visible ?? false;
    }

    destroy() {
        if (!this.#label)
            return;
        this.#cancel();
        for (const id of this.#signalIds)
            this.#button.disconnect(id);
        this.#label.destroy();
        this.#label = null;
        this.#button = null;
    }

    #update() {
        const button = this.#button;
        const focused = button.has_key_focus();
        if (!button.mapped || !(button.hover || focused)) {
            this.#hide();
            return;
        }
        if (this.#label.visible || this.#showId)
            return;
        if (focused) {
            this.#show();
            return;
        }
        this.#showId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, SHOW_DELAY_MS, () => {
            this.#showId = 0;
            this.#show();
            return GLib.SOURCE_REMOVE;
        });
    }

    #show() {
        const button = this.#button;
        if (!button.mapped)
            return;
        const [x, y] = button.get_transformed_position();
        const [width, height] = button.get_transformed_size();
        const [, labelWidth] = this.#label.get_preferred_width(-1);
        const monitor = Main.layoutManager.findMonitorForActor(button);
        const left = monitor?.x ?? 0;
        const right = left + (monitor?.width ?? global.stage.width);
        const labelX = Math.min(Math.max(x + (width - labelWidth) / 2, left), right - labelWidth);
        this.#label.set_position(Math.round(labelX), Math.round(y + height + GAP_PX));
        Main.uiGroup.set_child_above_sibling(this.#label, null);
        this.#label.show();
    }

    #hide() {
        this.#cancel();
        this.#label?.hide();
    }

    #cancel() {
        if (this.#showId) {
            GLib.source_remove(this.#showId);
            this.#showId = 0;
        }
    }
}
