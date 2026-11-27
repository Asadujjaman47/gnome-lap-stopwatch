import {test, assert} from '../harness.js';
import {HOUR, MINUTE, SECOND, fakeClock} from '../helpers.js';
import {
    DATA_VERSION, MAX_LAPS, Status, Stopwatch, delayToNextStep,
} from '../../src/core/stopwatch.js';

function setup() {
    const clock = fakeClock();
    const stopwatch = new Stopwatch({clock});
    let changes = 0;
    stopwatch.connect('changed', () => changes++);
    return {clock, stopwatch, changes: () => changes};
}

/** A JSON round trip, as through GSettings. */
const stored = stopwatch => JSON.parse(JSON.stringify(stopwatch));

// --- Status and elapsed time -------------------------------------------

test('a new stopwatch is reset at 0', () => {
    const {stopwatch} = setup();
    assert.equal(stopwatch.status, Status.RESET);
    assert.ok(stopwatch.isReset);
    assert.equal(stopwatch.elapsedMs, 0);
    assert.deepEqual(stopwatch.splits, []);
});

test('start counts wall-clock time', () => {
    const {clock, stopwatch} = setup();
    stopwatch.start();
    assert.ok(stopwatch.isRunning);
    clock.advance(1500);
    assert.equal(stopwatch.elapsedMs, 1500);
    clock.advance(2 * HOUR);
    assert.equal(stopwatch.elapsedMs, 2 * HOUR + 1500);
});

test('pause freezes the time; start resumes from there', () => {
    const {clock, stopwatch} = setup();
    stopwatch.start();
    clock.advance(10 * SECOND);
    stopwatch.pause();
    assert.ok(stopwatch.isPaused);

    clock.advance(MINUTE);
    assert.equal(stopwatch.elapsedMs, 10 * SECOND, 'paused time is not counted');

    stopwatch.start();
    clock.advance(5 * SECOND);
    assert.equal(stopwatch.elapsedMs, 15 * SECOND);
});

test('toggle starts, pauses and resumes', () => {
    const {clock, stopwatch} = setup();
    stopwatch.toggle();
    assert.ok(stopwatch.isRunning);
    clock.advance(SECOND);
    stopwatch.toggle();
    assert.ok(stopwatch.isPaused);
    stopwatch.toggle();
    assert.ok(stopwatch.isRunning);
    clock.advance(SECOND);
    assert.equal(stopwatch.elapsedMs, 2 * SECOND);
});

test('reset clears time and laps, from running or paused', () => {
    const {clock, stopwatch} = setup();
    stopwatch.start();
    clock.advance(SECOND);
    stopwatch.lap();
    stopwatch.reset();
    assert.ok(stopwatch.isReset);
    assert.equal(stopwatch.elapsedMs, 0);
    assert.deepEqual(stopwatch.splits, []);

    stopwatch.start();
    clock.advance(SECOND);
    stopwatch.pause();
    stopwatch.reset();
    assert.ok(stopwatch.isReset);
    clock.advance(SECOND);
    assert.equal(stopwatch.elapsedMs, 0);
});

test('changed is emitted for each real state change only', () => {
    const {clock, stopwatch, changes} = setup();
    stopwatch.pause();
    stopwatch.reset();
    assert.equal(changes(), 0, 'pause and reset of a reset stopwatch change nothing');

    stopwatch.start();
    stopwatch.start();
    assert.equal(changes(), 1, 'start while running changes nothing');

    clock.advance(SECOND);
    assert.equal(changes(), 1, 'time passing is not a change');

    stopwatch.lap();
    stopwatch.pause();
    stopwatch.pause();
    stopwatch.reset();
    assert.equal(changes(), 4);
});

// --- Laps ----------------------------------------------------------------

test('lap records the total elapsed time, oldest first', () => {
    const {clock, stopwatch} = setup();
    stopwatch.start();
    clock.advance(44_700);
    assert.ok(stopwatch.lap());
    clock.advance(39_800);
    assert.ok(stopwatch.lap());
    assert.deepEqual(stopwatch.splits, [44_700, 84_500]);
    assert.equal(stopwatch.lapCount, 2);
});

test('lap works only while running', () => {
    const {clock, stopwatch} = setup();
    assert.equal(stopwatch.canLap, false);
    assert.equal(stopwatch.lap(), false, 'not when reset');

    stopwatch.start();
    clock.advance(SECOND);
    stopwatch.pause();
    assert.equal(stopwatch.canLap, false);
    assert.equal(stopwatch.lap(), false, 'not when paused');
    assert.deepEqual(stopwatch.splits, []);
});

test('no lap at 0 and no second lap at the same time', () => {
    const {clock, stopwatch} = setup();
    stopwatch.start();
    assert.equal(stopwatch.lap(), false, 'a lap of 0 ms');
    clock.advance(SECOND);
    assert.ok(stopwatch.lap());
    assert.equal(stopwatch.lap(), false, 'same millisecond');
    assert.deepEqual(stopwatch.splits, [SECOND]);
});

test(`at most ${MAX_LAPS} laps are kept`, () => {
    const {clock, stopwatch} = setup();
    stopwatch.start();
    for (let i = 0; i < MAX_LAPS; i++) {
        clock.advance(SECOND);
        stopwatch.lap();
    }
    assert.equal(stopwatch.lapCount, MAX_LAPS);
    assert.equal(stopwatch.canLap, false);
    clock.advance(SECOND);
    assert.equal(stopwatch.lap(), false);
    assert.equal(stopwatch.lapCount, MAX_LAPS);
    assert.ok(stopwatch.isRunning, 'the stopwatch keeps running');
});

test('splits returns a copy', () => {
    const {clock, stopwatch} = setup();
    stopwatch.start();
    clock.advance(SECOND);
    stopwatch.lap();
    stopwatch.splits.push(99);
    assert.deepEqual(stopwatch.splits, [SECOND]);
});

// --- Clock changes ---------------------------------------------------------

test('a clock set back while running: the stopwatch carries on from where it was', () => {
    const {clock, stopwatch, changes} = setup();
    stopwatch.start();
    clock.advance(10 * SECOND);
    stopwatch.pause();
    stopwatch.start();
    clock.advance(5 * SECOND);
    assert.equal(stopwatch.elapsedMs, 15 * SECOND);
    const before = changes();

    clock.advance(-HOUR);
    assert.equal(stopwatch.elapsedMs, 15 * SECOND);
    assert.equal(changes(), before + 1, 'the moved start time is reported, to be saved');
    assert.equal(stopwatch.elapsedMs, 15 * SECOND);
    assert.equal(changes(), before + 1, 'reported once');

    clock.advance(2 * SECOND);
    assert.equal(stopwatch.elapsedMs, 17 * SECOND);

    const restored = new Stopwatch({clock});
    assert.ok(restored.load(stored(stopwatch)));
    assert.equal(restored.elapsedMs, 17 * SECOND, 'the saved start time includes the correction');
});

test('a clock set back is noticed when saving, even if nobody read the time', () => {
    const {clock, stopwatch} = setup();
    stopwatch.start();
    clock.advance(30 * SECOND);
    stopwatch.lap();
    clock.advance(-HOUR);

    const restored = new Stopwatch({clock});
    assert.ok(restored.load(stored(stopwatch)));
    clock.advance(SECOND);
    assert.equal(restored.elapsedMs, 31 * SECOND);
});

test('a clock set back while paused changes nothing', () => {
    const {clock, stopwatch, changes} = setup();
    stopwatch.start();
    clock.advance(30 * SECOND);
    stopwatch.pause();
    const before = changes();
    clock.advance(-HOUR);
    assert.equal(stopwatch.elapsedMs, 30 * SECOND);
    stopwatch.start();
    clock.advance(SECOND);
    assert.equal(stopwatch.elapsedMs, 31 * SECOND);
    assert.equal(changes(), before + 1, 'only the start');
});

// --- Screen lock -------------------------------------------------------------

test('lock pauses a running stopwatch and unlock resumes it; locked time is not counted', () => {
    const {clock, stopwatch} = setup();
    stopwatch.start();
    clock.advance(MINUTE);
    stopwatch.pauseForLock();
    assert.ok(stopwatch.isPaused);
    assert.ok(stopwatch.resumeOnUnlock);

    clock.advance(HOUR);
    stopwatch.resumeAfterUnlock();
    assert.ok(stopwatch.isRunning);
    assert.equal(stopwatch.resumeOnUnlock, false);
    clock.advance(SECOND);
    assert.equal(stopwatch.elapsedMs, MINUTE + SECOND);
});

test('a stopwatch paused by the user stays paused after unlock', () => {
    const {clock, stopwatch} = setup();
    stopwatch.start();
    clock.advance(MINUTE);
    stopwatch.pause();
    stopwatch.pauseForLock();
    assert.equal(stopwatch.resumeOnUnlock, false);
    stopwatch.resumeAfterUnlock();
    assert.ok(stopwatch.isPaused);
});

test('a reset stopwatch stays reset through lock and unlock', () => {
    const {stopwatch, changes} = setup();
    stopwatch.pauseForLock();
    stopwatch.resumeAfterUnlock();
    assert.ok(stopwatch.isReset);
    assert.equal(changes(), 0);
});

test('reset or pause after a lock clears the resume-on-unlock mark', () => {
    const {clock, stopwatch} = setup();
    stopwatch.start();
    clock.advance(SECOND);
    stopwatch.pauseForLock();
    stopwatch.reset();
    assert.equal(stopwatch.resumeOnUnlock, false);
    stopwatch.resumeAfterUnlock();
    assert.ok(stopwatch.isReset);
});

// --- Saving and loading --------------------------------------------------------

test('toJSON / load round trip while running keeps counting across a restart', () => {
    const {clock, stopwatch} = setup();
    stopwatch.start();
    clock.advance(10 * SECOND);
    stopwatch.lap();
    clock.advance(5 * SECOND);
    const data = stored(stopwatch);
    assert.equal(data.version, DATA_VERSION);

    clock.advance(MINUTE); // shell restarts
    const restored = new Stopwatch({clock});
    assert.ok(restored.load(data));
    assert.ok(restored.isRunning);
    assert.deepEqual(restored.splits, [10 * SECOND]);
    assert.equal(restored.elapsedMs, MINUTE + 15 * SECOND);
});

test('load keeps a paused stopwatch and its resume-on-unlock mark', () => {
    const {clock, stopwatch} = setup();
    stopwatch.start();
    clock.advance(42 * SECOND);
    stopwatch.pauseForLock();

    const restored = new Stopwatch({clock});
    assert.ok(restored.load(stored(stopwatch)));
    clock.advance(HOUR);
    assert.ok(restored.isPaused);
    assert.ok(restored.resumeOnUnlock);
    assert.equal(restored.elapsedMs, 42 * SECOND);
    assert.deepEqual(restored.toJSON(), stopwatch.toJSON());
});

test('load(null) or load(undefined) means nothing stored: reset, valid', () => {
    for (const data of [null, undefined]) {
        const {clock, stopwatch} = setup();
        stopwatch.start();
        clock.advance(SECOND);
        assert.ok(stopwatch.load(data));
        assert.ok(stopwatch.isReset);
        assert.equal(stopwatch.elapsedMs, 0);
    }
});

test('load emits changed', () => {
    const {stopwatch, changes} = setup();
    stopwatch.load(null);
    assert.equal(changes(), 1);
});

test('invalid stored data resets the stopwatch and reports it', () => {
    const good = {
        version: DATA_VERSION, status: 'paused', accumulatedMs: 5000,
        startedAt: null, splits: [1000, 3000], resumeOnUnlock: false,
    };
    const bad = [
        'text', 42, [], {},
        {...good, version: 2},
        {...good, version: undefined},
        {...good, status: 'finished'},
        {...good, accumulatedMs: -1},
        {...good, accumulatedMs: NaN},
        {...good, accumulatedMs: '5000'},
        {...good, status: 'running', startedAt: null},
        {...good, status: 'running', startedAt: 'yesterday'},
        {...good, splits: 'none'},
        {...good, splits: [3000, 1000]},
        {...good, splits: [1000, 1000]},
        {...good, splits: [0]},
        {...good, splits: [1000, null]},
        {...good, splits: [6000]},
        {...good, splits: Array.from({length: MAX_LAPS + 1}, (_, i) => i + 1), accumulatedMs: 10_000},
        {...good, status: 'reset'},
        {...good, status: 'reset', accumulatedMs: 0},
    ];
    for (const data of bad) {
        const {clock, stopwatch} = setup();
        stopwatch.start();
        clock.advance(SECOND);
        assert.equal(stopwatch.load(data), false, `should reject ${JSON.stringify(data)}`);
        assert.ok(stopwatch.isReset);
        assert.equal(stopwatch.elapsedMs, 0);
        assert.deepEqual(stopwatch.splits, []);
    }

    const {stopwatch} = setup();
    assert.ok(stopwatch.load(good), 'the base case itself is valid');
});

test('a running stopwatch may have laps after accumulatedMs', () => {
    const {clock, stopwatch} = setup();
    const data = {
        version: DATA_VERSION, status: 'running', accumulatedMs: 0,
        startedAt: clock.now() - 10_000, splits: [4000, 8000], resumeOnUnlock: false,
    };
    assert.ok(stopwatch.load(data));
    assert.equal(stopwatch.elapsedMs, 10_000);
});

test('resume-on-unlock is ignored unless paused', () => {
    const {clock, stopwatch} = setup();
    assert.ok(stopwatch.load({
        version: DATA_VERSION, status: 'running', accumulatedMs: 0,
        startedAt: clock.now(), splits: [], resumeOnUnlock: true,
    }));
    assert.equal(stopwatch.resumeOnUnlock, false);
});

test('a stored start time in the future (clock set back while off) counts on from now', () => {
    const {clock, stopwatch} = setup();
    assert.ok(stopwatch.load({
        version: DATA_VERSION, status: 'running', accumulatedMs: 7000,
        startedAt: clock.now() + HOUR, splits: [], resumeOnUnlock: false,
    }));
    assert.equal(stopwatch.elapsedMs, 7000);
    clock.advance(SECOND);
    assert.equal(stopwatch.elapsedMs, 8000);
});

// --- Tick scheduling -------------------------------------------------------------

test('delayToNextStep waits until the next whole step of elapsed time', () => {
    assert.equal(delayToNextStep(0, 1000), 1000);
    assert.equal(delayToNextStep(1, 1000), 999);
    assert.equal(delayToNextStep(999, 1000), 1);
    assert.equal(delayToNextStep(1000, 1000), 1000);
    assert.equal(delayToNextStep(12_345, 1000), 655);
    assert.equal(delayToNextStep(12_345, 100), 55);
    assert.equal(delayToNextStep(12_300, 100), 100);
});

// --- Random use ----------------------------------------------------------------

/** Small seeded PRNG (mulberry32), so a failure can be reproduced. */
function random(seed) {
    return () => {
        seed = (seed + 0x6D2B79F5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

test('random use: saved data always loads back the same, and time never runs backwards', () => {
    const actions = ['start', 'pause', 'toggle', 'lap', 'lap', 'lap', 'reset',
        'pauseForLock', 'resumeAfterUnlock', 'restart'];

    for (let seed = 1; seed <= 50; seed++) {
        const rand = random(seed);
        const clock = fakeClock();
        let stopwatch = new Stopwatch({clock});
        let lastElapsed = 0;

        for (let step = 0; step < 400; step++) {
            const action = actions[Math.floor(rand() * actions.length)];
            const where = `seed ${seed}, step ${step}, ${action}`;

            if (action === 'restart') {
                const restored = new Stopwatch({clock});
                assert.ok(restored.load(stored(stopwatch)), `load failed at ${where}`);
                assert.deepEqual(restored.toJSON(), stopwatch.toJSON(), `round trip at ${where}`);
                stopwatch = restored;
            } else {
                stopwatch[action]();
            }

            // Mostly forward, sometimes the clock is set back.
            clock.advance(rand() < 0.05 ? -Math.floor(rand() * HOUR) : Math.floor(rand() * 5 * SECOND));

            const elapsed = stopwatch.elapsedMs;
            const splits = stopwatch.splits;
            if (action === 'reset' || stopwatch.isReset)
                lastElapsed = 0;
            assert.ok(elapsed >= lastElapsed, `time ran backwards at ${where}`);
            assert.ok(splits.every((s, i) => s > (splits[i - 1] ?? 0)), `splits not increasing at ${where}`);
            assert.ok(elapsed >= (splits.at(-1) ?? 0), `elapsed below the last lap at ${where}`);
            if (stopwatch.isReset)
                assert.equal(elapsed, 0, `reset but not 0 at ${where}`);
            lastElapsed = elapsed;
        }
    }
});
