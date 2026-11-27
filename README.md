# Lap Stopwatch

A simple stopwatch with laps in the GNOME top panel.

Click to start or pause. Right-click for the precise time, laps, reset and
copying your lap times. Pauses while the screen is locked.

Supports GNOME Shell 46–51.

> Work in progress.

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
```

`make run` uses `gnome-shell --devkit` on GNOME 49+ (install `mutter-devkit`)
and `--nested` on older versions.

## License

[MIT](LICENSE)
