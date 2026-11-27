UUID      := lap-stopwatch@asadujjaman47.github.io
BUILD_DIR := build
ZIP       := $(BUILD_DIR)/$(UUID).shell-extension.zip

JS_SOURCES   := extension.js prefs.js $(shell find src -name '*.js')
PACK_SOURCES := metadata.json stylesheet.css $(JS_SOURCES) \
                $(wildcard schemas/*.gschema.xml) $(wildcard po/*.po) \
                $(shell find icons -type f)

# GNOME 49+ replaced `gnome-shell --nested` with `--devkit` (needs mutter-devkit).
NESTED_FLAG := $(shell gnome-shell --help 2>/dev/null | grep -q -- --devkit && echo --devkit || echo --nested)

.PHONY: help check lint test schemas schemas-check pack install enable disable \
        uninstall run screenshots qa pot clean

help:
	@echo "Targets:"
	@echo "  check        lint + tests + schema check (what CI runs)"
	@echo "  lint         ESLint"
	@echo "  test         unit tests (gjs)"
	@echo "  pack         build $(ZIP)"
	@echo "  install      pack and install for the current user"
	@echo "  enable       enable the extension (a first install needs a re-login first)"
	@echo "  run          start a nested GNOME Shell with the extension (own settings in build/run)"
	@echo "  screenshots  headless GNOME Shell: drive it with virtual input, check, screenshot (build/screenshots)"
	@echo "  qa           headless storage, memory-leak and power checks, ~8 min (build/qa)"
	@echo "  pot          regenerate po/lap-stopwatch.pot"
	@echo "  clean        remove build output"

check: lint test schemas-check

node_modules: package.json package-lock.json
	npm ci
	@touch node_modules

lint: node_modules
	npx eslint .

test:
	gjs -m tests/run.js

schemas:
	glib-compile-schemas --strict schemas/

schemas-check:
	glib-compile-schemas --strict --dry-run schemas/

pack: $(ZIP)

$(ZIP): $(PACK_SOURCES)
	@mkdir -p $(BUILD_DIR)
	gnome-extensions pack --force --out-dir=$(BUILD_DIR) \
		--extra-source=src --extra-source=icons \
		--podir=po .

install: pack
	gnome-extensions install --force $(ZIP)
	@echo "Installed $(UUID)."
	@echo "GNOME Shell only looks for extensions at login and caches their code:"
	@echo "log out and back in, then 'make enable' (or use 'make run' to try it without logging out)."

enable:
	gnome-extensions enable $(UUID)

disable:
	gnome-extensions disable $(UUID)

uninstall:
	gnome-extensions uninstall $(UUID)

run: pack
	tools/run-nested.sh $(ZIP) $(UUID) $(NESTED_FLAG)

screenshots: pack
	tools/screenshots/run.sh $(ZIP) $(UUID)

qa: pack
	LAP_STOPWATCH_DRIVER_SCENARIO=qa LAP_STOPWATCH_DRIVER_TIMEOUT=1500 \
		LAP_STOPWATCH_SCREENSHOTS_OUT=$(CURDIR)/build/qa \
		tools/screenshots/run.sh $(ZIP) $(UUID)

pot:
	xgettext --from-code=UTF-8 --language=JavaScript \
		--keyword=_ --keyword=N_ --keyword=ngettext:1,2 --keyword=pgettext:1c,2 \
		--package-name="Lap Stopwatch" --add-comments=TRANSLATORS \
		--output=po/lap-stopwatch.pot $(JS_SOURCES)

clean:
	rm -rf $(BUILD_DIR) schemas/gschemas.compiled
