import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseDuration,
  formatDuration,
  truncate,
  renderPlaceholders,
  chunk,
  securePick,
  escapeMarkdown,
  isSnowflake,
  relativeTimestamp,
  absoluteTimestamp,
} from '../src/core/utils.js';

test('parseDuration handles compound units', () => {
  assert.equal(parseDuration('10m'), 600);
  assert.equal(parseDuration('1h30m'), 5400);
  assert.equal(parseDuration('2d'), 172800);
  assert.equal(parseDuration('1w'), 604800);
  assert.equal(parseDuration('45'), 45);
  assert.equal(parseDuration(' 5 s '), 5);
});

test('parseDuration rejects invalid input', () => {
  assert.equal(parseDuration(''), null);
  assert.equal(parseDuration('abc'), null);
  assert.equal(parseDuration('10mfoo'), null);
  assert.equal(parseDuration('0'), null);
  assert.equal(parseDuration(null), null);
  assert.equal(parseDuration(-5), null);
});

test('formatDuration renders human units', () => {
  assert.equal(formatDuration(0), '0s');
  assert.equal(formatDuration(45), '45s');
  assert.equal(formatDuration(90), '1m 30s');
  assert.equal(formatDuration(3661), '1h 1m 1s');
  assert.equal(formatDuration(90000), '1d 1h');
});

test('truncate respects the limit', () => {
  assert.equal(truncate('hello', 10), 'hello');
  const out = truncate('a'.repeat(20), 10);
  assert.equal(out.length, 10);
  assert.ok(out.endsWith('…'));
});

test('renderPlaceholders substitutes all supported tokens', () => {
  const tpl = '{user} ({username}) joined {server} as member #{memberCount} / {count}';
  const out = renderPlaceholders(tpl, {
    userId: '123',
    username: 'neo',
    serverName: "NEXT'S ERA",
    memberCount: 42,
  });
  assert.equal(out, '<@123> (neo) joined NEXT\'S ERA as member #42 / 42');
});

test('renderPlaceholders leaves unknown tokens alone and handles empty input', () => {
  assert.equal(renderPlaceholders('{unknown} hi', {}), '{unknown} hi');
  assert.equal(renderPlaceholders('', {}), '');
  assert.equal(renderPlaceholders(null), '');
});

test('chunk splits arrays evenly', () => {
  assert.deepEqual(chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assert.deepEqual(chunk([], 3), []);
});

test('securePick returns unique items from the pool', () => {
  const pool = [1, 2, 3, 4, 5, 6];
  const picked = securePick(pool, 3);
  assert.equal(picked.length, 3);
  assert.equal(new Set(picked).size, 3);
  for (const item of picked) assert.ok(pool.includes(item));
});

test('securePick clamps to pool size', () => {
  assert.equal(securePick([1, 2], 5).length, 2);
  assert.equal(securePick([1, 2], 0).length, 0);
});

test('escapeMarkdown escapes special characters', () => {
  assert.equal(escapeMarkdown('*bold* _x_'), '\\*bold\\* \\_x\\_');
});

test('isSnowflake validates Discord IDs', () => {
  assert.equal(isSnowflake('123456789012345678'), true);
  assert.equal(isSnowflake('123'), false);
  assert.equal(isSnowflake(123456789012345678), false);
});

test('timestamps render Discord markdown', () => {
  const date = new Date('2025-01-01T00:00:00Z');
  assert.equal(relativeTimestamp(date), '<t:1735689600:R>');
  assert.equal(absoluteTimestamp(date), '<t:1735689600:f>');
});
