# Lap Stopwatch

A simple stopwatch with laps in the GNOME top panel.

Click to start or pause. Right-click for the precise time, laps, reset and
copying your lap times. Pauses while the screen is locked.

Supports GNOME Shell 46–51.

> Work in progress.

## Usage

- **Click** the stopwatch in the top bar to start, pause and resume it. The
  top bar shows the time in whole seconds; paused time is dimmed.
- **Right-click** (or long-press on a touch screen) for the menu: the time
  to a tenth of a second, **Start/Pause**, **Lap** and **Reset**, the lap
  list with the fastest and slowest laps marked, and **Copy laps** (a table
  you can paste into a spreadsheet).
- **Keyboard**: in Settings you can set shortcuts to start/pause and to record
  a lap (none by default). A lap recorded with the shortcut is confirmed on
  screen. With the top bar focused (Ctrl+Alt+Tab), Enter opens the menu.
- The stopwatch **pauses while the screen is locked** and carries on when you
  unlock. It pauses when you log out, and keeps its time and laps when GNOME
  Shell restarts.

## Install from source

```sh
git clone https://github.com/Asadujjaman47/gnome-lap-stopwatch.git
cd gnome-lap-stopwatch
make install
```

Then log out and back in (GNOME Shell only looks for new extensions at login)
and run `make enable`.

## Development

Requirements: `gjs`, `glib-compile-schemas`, `gnome-extensions`, Node.js (for ESLint).

```sh
npm ci            # install ESLint
make check        # lint + unit tests + schema check (same as CI)
make pack         # build the extension zip in build/
make run          # nested GNOME Shell with the extension, own settings in build/run/
make screenshots  # headless GNOME Shell driven with virtual mouse/keyboard: checks + screenshots
```

`make screenshots` runs a headless GNOME Shell with a development-only helper
extension (`tools/screenshots/driver/`) that clicks, types and locks the
screen like a user would, writes PASS/FAIL lines to
`build/screenshots/driver.log`, and saves screenshots in the dark, light,
high-contrast and large-text styles.

`make run` uses `gnome-shell --devkit` on GNOME 49+ (install `mutter-devkit`)
and `--nested` on older versions.

## License

[MIT](LICENSE)
