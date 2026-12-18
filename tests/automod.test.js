import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeContent,
  fingerprint,
  countMentions,
  extractDomains,
  findInvite,
  findBadWord,
  checkSpam,
  checkDuplicate,
  accountAgeDays,
  isNewAccount,
} from '../src/modules/automod/detector.js';
import { DEFAULT_AUTOMOD, normalizeAutomod, validateAutomodPatch } from '../src/modules/automod/config.js';
import { isExempt } from '../src/modules/automod/service.js';

test('normalizeContent strips zero-width chars and lowercases', () => {
  assert.equal(normalizeContent('  HELLO\u200B   World  '), 'hello world');
});

test('fingerprint ignores punctuation and spacing', () => {
  assert.equal(fingerprint('Free   MONEY!!! now'), fingerprint('free money now'));
  assert.notEqual(fingerprint('free money'), fingerprint('free coins'));
});

test('countMentions counts user and role mentions from content and metadata', () => {
  const content = 'hey <@123456789012345678> and <@&987654321098765432>';
  assert.equal(countMentions({ content }), 2);
  assert.equal(countMentions({ content, mentionCount: 4, roleMentionCount: 2 }), 6);
});

test('extractDomains pulls hostnames without www', () => {
  assert.deepEqual(extractDomains('see https://www.Example.com/a and http://foo.bar/b'), [
    'example.com',
    'foo.bar',
  ]);
});

test('findInvite detects discord invites but respects allowed domains', () => {
  assert.equal(findInvite('join https://discord.gg/abc123'), 'abc123');
  assert.equal(findInvite('join discord.gg/abc123'), 'abc123');
  assert.equal(findInvite('join https://discord.gg/abc123', ['discord.gg']), null);
  assert.equal(findInvite('no invite here'), null);
});

test('findBadWord matches whole words case-insensitively', () => {
  assert.equal(findBadWord('This is BAD', ['bad']), 'bad');
  assert.equal(findBadWord('badminton is fun', ['bad']), null);
  assert.equal(findBadWord('nothing here', ['bad']), null);
});

test('checkSpam flags once the window is full', () => {
  const stamps = [];
  const cfg = { maxMessages: 3, windowSeconds: 5 };
  assert.equal(checkSpam(stamps, 1000, cfg).spam, false);
  assert.equal(checkSpam(stamps, 2000, cfg).spam, false);
  assert.equal(checkSpam(stamps, 3000, cfg).spam, true);
});

test('checkSpam drops old timestamps outside the window', () => {
  const stamps = [];
  const cfg = { maxMessages: 2, windowSeconds: 5 };
  checkSpam(stamps, 1000, cfg);
  checkSpam(stamps, 2000, cfg);
  // 10s later the old entries are outside the 5s window
  const res = checkSpam(stamps, 12000, cfg);
  assert.equal(res.spam, false);
  assert.equal(res.count, 1);
});

test('checkDuplicate flags repeated fingerprints', () => {
  const recent = new Map();
  const cfg = { threshold: 3, windowSeconds: 15 };
  assert.equal(checkDuplicate(recent, 'hello there', 1000, cfg).duplicate, false);
  assert.equal(checkDuplicate(recent, 'hello there!', 2000, cfg).duplicate, false);
  assert.equal(checkDuplicate(recent, 'HELLO   THERE', 3000, cfg).duplicate, true);
});

test('account age helpers', () => {
  const now = Date.now();
  const tenDaysAgo = now - 10 * 86_400_000;
  assert.ok(accountAgeDays(tenDaysAgo, now) > 9.9);
  assert.equal(isNewAccount(tenDaysAgo, 7, now), false);
  assert.equal(isNewAccount(tenDaysAgo, 30, now), true);
});

test('normalizeAutomod fills defaults and dedupes lists', () => {
  const cfg = normalizeAutomod({ badWords: { words: ['Bad', 'bad ', 'WORSE'] }, allowedDomains: ['Example.com', 'example.com'] });
  assert.equal(cfg.enabled, false);
  assert.deepEqual(cfg.badWords.words, ['bad', 'worse']);
  assert.deepEqual(cfg.allowedDomains, ['example.com']);
  assert.equal(cfg.antiSpam.maxMessages, DEFAULT_AUTOMOD.antiSpam.maxMessages);
});

test('validateAutomodPatch accepts valid values', () => {
  const { errors, value } = validateAutomodPatch({
    enabled: true,
    antiSpam: { maxMessages: 8, windowSeconds: 10, action: 'warn' },
  });
  assert.deepEqual(errors, []);
  assert.equal(value.enabled, true);
  assert.equal(value.antiSpam.maxMessages, 8);
  assert.equal(value.antiSpam.action, 'warn');
});

test('validateAutomodPatch rejects out-of-range and invalid actions', () => {
  const { errors } = validateAutomodPatch({
    antiSpam: { maxMessages: 1, action: 'ban' },
  });
  assert.ok(errors.some((e) => e.includes('antiSpam.maxMessages')));
  assert.ok(errors.some((e) => e.includes('antiSpam.action')));
});

test('isExempt honours owner, permissions, roles and channels', () => {
  const base = { exemptRoleIds: ['r1'], exemptChannelIds: ['c1'] };
  const makeMember = (overrides = {}) => ({
    id: 'u1',
    guild: { ownerId: 'owner' },
    permissions: { has: () => false },
    roles: { cache: new Map([['r1', {}]]) },
    ...overrides,
  });

  assert.equal(isExempt(null, 'c9', base), true);
  assert.equal(isExempt(makeMember({ id: 'owner' }), 'c9', base), true);
  assert.equal(isExempt(makeMember({ permissions: { has: () => true } }), 'c9', base), true);
  assert.equal(isExempt(makeMember(), 'c9', base), true);
  assert.equal(isExempt(makeMember({ roles: { cache: new Map() } }), 'c1', base), true);
  assert.equal(isExempt(makeMember({ roles: { cache: new Map() } }), 'c9', base), false);
});
