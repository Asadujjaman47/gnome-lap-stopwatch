import {test, assert} from '../harness.js';
import {LapMark, currentLapMs, lapsFromSplits} from '../../src/core/laps.js';

const marks = splits => lapsFromSplits(splits).map(lap => lap.mark);

test('no splits, no laps', () => {
    assert.deepEqual(lapsFromSplits([]), []);
});

test('lap times are the differences between splits', () => {
    assert.deepEqual(lapsFromSplits([44_700, 84_500, 125_700]), [
        {number: 1, lapMs: 44_700, totalMs: 44_700, mark: LapMark.SLOWEST},
        {number: 2, lapMs: 39_800, totalMs: 84_500, mark: LapMark.FASTEST},
        {number: 3, lapMs: 41_200, totalMs: 125_700, mark: null},
    ]);
});

test('fewer than 3 laps are not marked', () => {
    assert.deepEqual(marks([1000]), [null]);
    assert.deepEqual(marks([1000, 5000]), [null, null]);
});

test('tied laps all get the mark', () => {
    assert.deepEqual(marks([1000, 2000, 5000, 6000]),
        [LapMark.FASTEST, LapMark.FASTEST, LapMark.SLOWEST, LapMark.FASTEST]);
});

test('if every lap took the same time, none is marked', () => {
    assert.deepEqual(marks([1000, 2000, 3000]), [null, null, null]);
});

test('currentLapMs is the time since the last lap', () => {
    assert.equal(currentLapMs(5000, []), 5000);
    assert.equal(currentLapMs(5000, [1000, 3500]), 1500);
    assert.equal(currentLapMs(3500, [1000, 3500]), 0);
    assert.equal(currentLapMs(3000, [3500]), 0, 'never negative');
});
