/*
 * Development-only QA scenario (LAP_STOPWATCH_DRIVER_SCENARIO=qa), run inside
 * a headless GNOME Shell by tools/screenshots/run.sh:
 *
 * 0. Leaks: disable/enable after different kinds of use must free everything.
 * 1. Storage: laps, pause and restarts; the saved state must come back the same.
 * 2. Memory: hundreds of rounds of normal use, then checks with weak
 *    references that no lap row or indicator outlived its use, and that the
 *    process memory stops growing.
 * 3. Power: CPU time and wakeups per second in different states.
 *
 * It reaches into the extension's private fields on purpose; it is never shipped.
 */
import GLib from 'gi://GLib';
import System from 'system';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const TARGET = 'lap-stopwatch@asadujjaman47.github.io';
const decoder = new TextDecoder();

const wait = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
    resolve();
    return GLib.SOURCE_REMOVE;
}));

function readProc(path) {
    const [, bytes] = GLib.file_get_contents(path);
    return decoder.decode(bytes);
}

/** Process CPU time (all threads) in ms, context switches and memory. */
function sample() {
    // /proc/self/stat: the command name may contain spaces; fields follow ')'.
    const fields = readProc('/proc/self/stat').split(') ')[1].split(' ');
    const ticks = Number(fields[11]) + Number(fields[12]); // utime + stime
    const status = readProc('/proc/self/status');
    const value = key => Number(new RegExp(`${key}:\\s+(\\d+)`).exec(status)[1]);
    return {
        cpuMs: ticks * 10, // USER_HZ is 100 on Linux
        switches: value('voluntary_ctxt_switches') + value('nonvoluntary_ctxt_switches'),
        rssKb: value('VmRSS'),
        time: GLib.get_monotonic_time() / 1000,
    };
}

async function collectGarbage() {
    for (let i = 0; i < 3; i++) {
        System.gc();
        await wait(300);
    }
}

export class Qa {
    constructor(log) {
        this._log = log;
        this._failures = 0;
    }

    _check(ok, what) {
        this._log(`${ok ? 'PASS' : 'FAIL'} ${what}`);
        if (!ok)
            this._failures++;
    }

    get _ext() {
        return Main.extensionManager.lookup(TARGET)?.stateObj;
    }

    async _ready() {
        for (let i = 0; i < 50; i++) {
            if (this._ext?._indicator)
                return this._ext;
            await wait(200);
        }
        throw new Error('Lap Stopwatch did not start');
    }

    async _restart() {
        Main.extensionManager.disableExtension(TARGET);
        await wait(500);
        Main.extensionManager.enableExtension(TARGET);
        return this._ready();
    }

    async run() {
        await wait(1500);
        const parts = (GLib.getenv('LAP_STOPWATCH_QA_PARTS') ?? 'leak,storage,memory,power').split(',');
        if (parts.includes('leak'))
            await this._leak();
        if (parts.includes('storage'))
            await this._storage();
        if (parts.includes('memory'))
            await this._memory();
        if (parts.includes('power'))
            await this._power();
        this._log(`QA RESULT: ${this._failures === 0 ? 'all checks passed' : `${this._failures} check(s) FAILED`}`);
    }

    /**
     * Disabling must free the extension's objects (on every screen lock).
     * Each experiment does one more kind of use before disabling, then counts
     * what survives GC; if anything does, it tells which use keeps it alive.
     * LAP_STOPWATCH_QA_HEAP_DUMP=<file> also dumps the heap for the first
     * failure (look for paths from a root to the object).
     */
    async _leak() {
        this._log('== leak experiments');
        const steps = {
            'restart only': () => {},
            'running': ext => ext._stopwatch.start(),
            'menu open/close': async ext => {
                ext._indicator.menu.open();
                await wait(100);
                ext._indicator.menu.close();
            },
            'laps in open menu': async ext => {
                ext._stopwatch.start();
                ext._indicator.menu.open();
                for (let i = 0; i < 3; i++) {
                    await wait(5);
                    ext._stopwatch.lap();
                }
                await wait(150);
                ext._indicator.menu.close();
            },
            'lap shortcut (OSD)': async ext => {
                ext._stopwatch.start();
                await wait(5);
                ext._lapFromShortcut();
            },
        };
        for (const [name, step] of Object.entries(steps)) {
            const refs = [];
            for (let i = 0; i < 3; i++) {
                const ext = await this._ready();
                await step(ext);
                await wait(200);
                for (const key of ['_indicator', '_ticker', '_stopwatch'])
                    refs.push([key, new WeakRef(ext[key])]);
                ext._stopwatch.reset();
                await this._restart();
            }
            await collectGarbage();
            await collectGarbage();
            const alive = refs.filter(([, ref]) => ref.deref() !== undefined).map(([key]) => key);
            this._check(alive.length === 0,
                `${name}: after 3 disable/enable cycles nothing is left (${alive.length ? alive.join(' ') : 'none alive'})`);
            const dump = GLib.getenv('LAP_STOPWATCH_QA_HEAP_DUMP');
            if (dump && alive.length) {
                System.dumpHeap(dump);
                this._log(`heap dumped to ${dump}`);
                return;
            }
        }
    }

    /** Laps, pause and restarts. */
    async _storage() {
        this._log('== storage');
        let ext = await this._ready();
        const settings = ext.getSettings();

        ext._stopwatch.start();
        for (let i = 0; i < 50; i++) {
            await wait(23);
            ext._stopwatch.lap();
        }
        this._check(ext._stopwatch.lapCount === 50, `50 laps recorded (${ext._stopwatch.lapCount})`);
        const running = JSON.stringify(ext._stopwatch.toJSON());
        this._check(settings.get_string('state') === running, 'the saved state matches the stopwatch');

        ext = await this._restart();
        this._check(JSON.stringify(ext._stopwatch.toJSON()) === running,
            'after a restart while running: same start time, time and laps');

        ext._stopwatch.pause();
        const paused = JSON.stringify(ext._stopwatch.toJSON());
        await wait(1000);
        ext = await this._restart();
        this._check(JSON.stringify(ext._stopwatch.toJSON()) === paused,
            'after a restart while paused: identical, paused time not counted');

        ext._stopwatch.reset();
        this._check(JSON.parse(settings.get_string('state')).status === 'reset', 'reset is saved');
    }

    /** Hundreds of rounds of normal use, then a leak check with weak references. */
    async _memory() {
        this._log('== memory');
        let ext = await this._ready();
        const refs = [];
        const track = object => refs.push(new WeakRef(object));

        const round = async i => {
            const stopwatch = ext._stopwatch;
            const indicator = ext._indicator;
            stopwatch.start();
            indicator.menu.open();
            for (let k = 0; k < 10; k++) {
                await wait(2);
                stopwatch.lap();
            }
            // A lap from the shortcut shows the on-screen popup.
            await wait(2);
            ext._lapFromShortcut();
            await wait(20);
            indicator._laps.section._getMenuItems().forEach(track);
            indicator.menu.close();
            stopwatch.pause();
            indicator.menu.open();
            await wait(10);
            indicator.menu.close();
            stopwatch.reset();
            // Now and then: disable/enable, as on every screen lock.
            if (i % 50 === 49) {
                track(indicator);
                track(ext._ticker);
                track(stopwatch);
                ext = await this._restart();
            }
        };

        const WARMUP = Number(GLib.getenv('LAP_STOPWATCH_QA_WARMUP') ?? 100);
        const ROUNDS = Number(GLib.getenv('LAP_STOPWATCH_QA_ROUNDS') ?? 600);
        const started = GLib.get_monotonic_time();
        for (let i = 0; i < WARMUP; i++)
            await round(i);
        await collectGarbage();
        const memory = [];
        for (let i = 0; i < ROUNDS; i++) {
            if (i % 75 === 0) {
                await collectGarbage();
                memory.push(sample().rssKb);
                const seconds = Math.round((GLib.get_monotonic_time() - started) / 1e6);
                this._log(`  round ${i}/${ROUNDS}, ${seconds} s, ${Math.round(memory.at(-1) / 1024)} MB`);
            }
            await round(i);
        }
        await wait(500);
        await collectGarbage();
        await collectGarbage();
        memory.push(sample().rssKb);

        const alive = refs.map(ref => ref.deref()).filter(object => object !== undefined);
        const byType = {};
        for (const object of alive) {
            const type = object.constructor?.$gtype?.name ?? object.constructor?.name ?? typeof object;
            byType[type] = (byType[type] ?? 0) + 1;
        }
        this._log(`tracked ${refs.length} lap rows, indicators, tickers and stopwatches over ${WARMUP + ROUNDS} rounds`);
        this._check(alive.length === 0, `still alive after cleanup + GC: ${alive.length} ${JSON.stringify(byType)}`);
        const dump = GLib.getenv('LAP_STOPWATCH_QA_HEAP_DUMP');
        if (dump && alive.length) {
            System.dumpHeap(dump);
            this._log(`heap dumped to ${dump}`);
        }
        const megabytes = memory.map(kb => `${Math.round(kb / 1024)} MB`).join(' → ');
        this._log(`GNOME Shell memory (RSS) after warm-up, every 75 rounds: ${megabytes}`);
        // The JS heap grows in steps until it reaches its working size; a leak
        // keeps growing after that. So compare from a quarter of the way in.
        const from = memory[Math.floor(memory.length / 4)];
        const growthMb = (memory.at(-1) - from) / 1024;
        this._check(growthMb < 10,
            `memory growth over the last three quarters of the rounds: ${growthMb.toFixed(1)} MB`);
    }

    /** CPU time and wakeups per second in different states. */
    async _power() {
        this._log('== power (each state measured for 45 s)');
        const measure = async (name, seconds = 45) => {
            await wait(3000); // settle
            const a = sample();
            await wait(seconds * 1000);
            const b = sample();
            const duration = (b.time - a.time) / 1000;
            const cpu = (100 * (b.cpuMs - a.cpuMs)) / (b.time - a.time);
            const wakeups = (b.switches - a.switches) / duration;
            this._log(`${name.padEnd(36)} CPU ${cpu.toFixed(2).padStart(5)} %   wakeups ${wakeups.toFixed(1).padStart(5)} /s`);
            return {cpu, wakeups};
        };

        Main.extensionManager.disableExtension(TARGET);
        await wait(1000);
        const off = await measure('extension disabled (baseline)');
        Main.extensionManager.enableExtension(TARGET);
        const ext = await this._ready();

        const reset = await measure('enabled, reset');
        ext._stopwatch.start();
        const running = await measure('running, menu closed');
        ext._stopwatch.pause();
        const paused = await measure('paused');
        ext._stopwatch.start();
        ext._indicator.menu.open();
        const open = await measure('running, menu open (tenths)', 30);
        ext._indicator.menu.close();
        ext._stopwatch.reset();

        const extra = value => value - off.wakeups;
        this._log(`extra wakeups: reset ${extra(reset.wakeups).toFixed(1)}/s, running ${extra(running.wakeups).toFixed(1)}/s, ` +
            `paused ${extra(paused.wakeups).toFixed(1)}/s, menu open ${extra(open.wakeups).toFixed(1)}/s`);
        this._check(extra(reset.wakeups) < 0.5, 'no extra wakeups while reset');
        this._check(extra(paused.wakeups) < 0.5, 'no extra wakeups while paused');
        // One panel update per second, plus the frame GNOME Shell redraws for it.
        this._check(extra(running.wakeups) < 5, 'only a few wakeups per second while running');
    }
}
