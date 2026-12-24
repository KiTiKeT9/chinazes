import { test } from 'node:test';
import assert from 'node:assert/strict';
import { snowActive, snowCount } from './src/renderer/components/snow.mjs';

test('Снег по местному времени с 1 декабря по 14 января включительно', () => {
  for (const [date, expected] of [
    [new Date(2026, 10, 30, 23, 59, 59), false],
    [new Date(2026, 11, 1), true],
    [new Date(2026, 11, 31), true],
    [new Date(2027, 0, 1), true],
    [new Date(2027, 0, 14, 23, 59, 59), true],
    [new Date(2027, 0, 15), false],
    [new Date(2027, 6, 5), false],
  ]) {
    assert.equal(snowActive('auto', date), expected);
    assert.equal(snowActive('on', date), true);
    assert.equal(snowActive('off', date), false);
  }
});

test('Густота снега меняется с размером окна и ограничена на больших экранах', () => {
  assert.equal(snowCount(0, 500, 60), 0);
  assert.ok(snowCount(560, 126, 10) > 0);
  assert.ok(snowCount(560, 126, 60) < snowCount(1920, 1080, 60));
  assert.ok(snowCount(1920, 1080, 10) < snowCount(1920, 1080, 60));
  assert.equal(snowCount(7680, 4320, 100), 480);
});
