# Lap Stopwatch

A simple stopwatch with laps in the GNOME top panel.
Click to start, click to pause. Right-click for laps.

<p>
  <img src="screenshots/menu-dark.png" alt="Lap Stopwatch menu in the dark style" width="300">
  <img src="screenshots/menu-light.png" alt="Lap Stopwatch menu in the light style" width="300">
</p>

Supports GNOME Shell 46–51.

## Features

- **One click** to start, pause and resume, right in the top bar
- **Laps** with lap time and total; the fastest and slowest are marked
- **Copy laps** as a table that pastes straight into a spreadsheet
- **Keyboard shortcuts** to start/pause and to record a lap (optional)
- **Pauses while the screen is locked** and carries on when you unlock, so
  time away is not counted; also pauses when you log out
- **Keeps its time and laps** when GNOME Shell restarts, and does not lose
  time if the clock is set back
- **Light on battery**: nothing runs while the stopwatch is paused or reset,
  and the top bar updates once a second while it runs

## Usage

<img src="screenshots/panel-running.png" alt="Running stopwatch in the top bar" width="300">

- **Click** the stopwatch in the top bar to start, pause and resume it. The
  top bar shows whole seconds; paused time is dimmed.
- **Right-click** (or long-press on a touch screen) for the menu: the time
  to a tenth of a second, buttons to **start/pause**, record a **lap** (flag)
  and **reset** (↺), whose names show when you point at them, the lap list
  (newest first, with the lap in progress on top) and **Copy laps**.

  <img src="screenshots/menu-tooltip.png" alt="Pointing at the Lap button shows its name" width="300">

  Copy laps is the only thing that uses the clipboard, and only when you
  choose it.
- **Keyboard**: set shortcuts to start/pause and to record a lap in Settings
  (none by default). A lap recorded with the shortcut is confirmed on screen:

  <img src="screenshots/osd-lap.png" alt="On-screen confirmation of a lap" width="200">

  With the top bar focused (Ctrl+Alt+Tab), Enter opens the menu.

### Preferences

<img src="screenshots/prefs.png" alt="Preferences window" width="480">

## Install from source

```sh
git clone https://github.com/Asadujjaman47/gnome-lap-stopwatch.git
cd gnome-lap-stopwatch
make install
```

Then log out and back in (GNOME Shell only looks for new extensions at login)
and run `make enable`. After updating to a newer version, log out and back in
too: GNOME Shell caches extension code.

## Development

Requirements: `gjs`, `glib-compile-schemas`, `gnome-extensions`, Node.js (for ESLint).

```sh
npm ci            # install ESLint
make check        # lint + unit tests + schema check (same as CI)
make test         # unit tests only; `gjs -m tests/run.js laps` filters by file
make pack         # build build/lap-stopwatch@asadujjaman47.github.io.shell-extension.zip
make run          # nested GNOME Shell with the extension (own settings in build/run/)
make screenshots  # headless GNOME Shell driven with virtual mouse/keyboard: checks + screenshots
make qa           # headless storage, memory-leak and power checks (~8 min)
make pot          # regenerate the translation template
```

`make run` starts a separate GNOME Shell in a window, which picks up code
changes without logging out. It has its own settings in `build/run/`, so it
never touches your real session. It uses `gnome-shell --devkit` on GNOME 49+
(install `mutter-devkit`) and `--nested` on older versions.

`make screenshots` runs a headless GNOME Shell with a development-only helper
extension (`tools/screenshots/driver/`). It clicks, types and locks the screen
the way a user would, using virtual input devices, writes PASS/FAIL lines to
`build/screenshots/driver.log`, and saves screenshots in the dark, light,
high-contrast and large-text styles.

`make qa` uses the same helper to restart the extension with laps and check
what is saved and restored, to run hundreds of rounds of use and check that
every lap row and indicator is freed and memory stops growing, and to measure
CPU time and wakeups per second. Results are in `build/qa/driver.log`.

`tools/compat/run.sh <target>` runs the `make screenshots` checks against
another GNOME Shell version in a podman container (output in
`build/compat/<target>/`; no GPU needed). Containers have no login manager,
so the lock-screen checks only run on the host.

| Target | GNOME Shell |
|---|---|
| `ubuntu-24.04` | 46 |
| `debian-13` | 48 |
| `fedora-43` | 49 |
| `fedora-44` | 50 |

Each image is about 1 GB; remove it afterwards with
`podman rmi localhost/lap-stopwatch-compat:<target>`.

Logs from the running extension:

```sh
journalctl -f -o cat /usr/bin/gnome-shell
```

### Code layout

| Path | Contents |
|---|---|
| `src/core/` | Pure JavaScript: the stopwatch, laps and time formats; unit-tested |
| `src/services/` | GNOME integrations: settings, ticking, shortcuts, version differences |
| `src/ui/` | Panel button, menu and lap list (GNOME Shell widgets) |
| `src/prefs/` | Preferences window (GTK 4 / libadwaita) |
| `tests/` | GJS test runner and unit tests, including a randomized test |
| `tools/` | Nested session, headless checks and QA, other GNOME versions |

ESLint enforces the layering: `src/core` cannot import `gi://` or
`resource://` modules, preferences code cannot import GNOME Shell modules, and
Shell code cannot import GTK. It also enforces GNOME Shell's code style.

## Translations

The template is `po/lap-stopwatch.pot` (`make pot` regenerates it). To add a
language, copy it to `po/<language>.po` (for example `po/bn.po`) and translate
it; `make pack` compiles the translations into the extension.

## License

[MIT](LICENSE)
