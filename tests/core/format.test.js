import {test, assert} from '../harness.js';
import {HOUR, MINUTE, SECOND} from '../helpers.js';
import {Formatter} from '../../src/core/format.js';

const format = new Formatter();

test('seconds: m:ss under an hour, h:mm:ss from an hour', () => {
    assert.equal(format.seconds(0), '0:00');
    assert.equal(format.seconds(42 * SECOND), '0:42');
    assert.equal(format.seconds(12 * MINUTE + 34 * SECOND), '12:34');
    assert.equal(format.seconds(59 * MINUTE + 59 * SECOND), '59:59');
    assert.equal(format.seconds(HOUR), '1:00:00');
    assert.equal(format.seconds(HOUR + 2 * MINUTE + 3 * SECOND), '1:02:03');
    assert.equal(format.seconds(123 * HOUR + 4 * MINUTE + 5 * SECOND), '123:04:05');
});

test('seconds round down: a second shows only once it has passed', () => {
    assert.equal(format.seconds(999), '0:00');
    assert.equal(format.seconds(1000), '0:01');
    assert.equal(format.seconds(59_999), '0:59');
});

test('tenths: the same clock with one decimal, rounded down', () => {
    assert.equal(format.tenths(0), '0:00.0');
    assert.equal(format.tenths(99), '0:00.0');
    assert.equal(format.tenths(41_250), '0:41.2');
    assert.equal(format.tenths(59_999), '0:59.9');
    assert.equal(format.tenths(HOUR + 2 * MINUTE + 3_400), '1:02:03.4');
});

test('tenths and seconds always agree on the seconds shown', () => {
    for (let ms = 0; ms < 3 * HOUR; ms += 7919) // a prime step hits many offsets
        assert.ok(format.tenths(ms).startsWith(`${format.seconds(ms)}.`), `at ${ms} ms`);
});

test('negative times show as zero', () => {
    assert.equal(format.seconds(-5000), '0:00');
    assert.equal(format.tenths(-5000), '0:00.0');
});

test('lapName', () => {
    assert.equal(format.lapName(3), 'Lap 3');
});

test('lapsText is tab-separated, oldest first, with the total', () => {
    assert.equal(format.lapsText([44_700, 84_500], 90_200), [
        'Lap\tLap time\tTotal',
        '1\t0:44.7\t0:44.7',
        '2\t0:39.8\t1:24.5',
        'Total\t\t1:30.2',
    ].join('\n'));
});

test('lapsText without laps still gives the total', () => {
    assert.equal(format.lapsText([], 5000), 'Lap\tLap time\tTotal\nTotal\t\t0:05.0');
});

test('strings go through the given gettext', () => {
    const marked = new Formatter({gettext: text => `«${text}»`});
    assert.equal(marked.lapName(2), '«Lap 2»');
    assert.ok(marked.lapsText([], 0).startsWith('«Lap»\t«Lap time»\t«Total»'));
});
