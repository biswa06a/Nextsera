import test from 'node:test';
import assert from 'node:assert/strict';
import { checkEligibility } from '../src/modules/giveaways/service.js';

const future = new Date(Date.now() + 60_000);
const past = new Date(Date.now() - 60_000);

function makeMember({ id = 'u1', bot = false, roleIds = [], accountAgeDays = 365 } = {}) {
  return {
    id,
    user: {
      bot,
      createdTimestamp: Date.now() - accountAgeDays * 86_400_000,
    },
    roles: { cache: new Map(roleIds.map((r) => [r, {}])) },
  };
}

function makeGiveaway(overrides = {}) {
  return {
    status: 'active',
    endsAt: future,
    requiredRoleIds: [],
    excludedRoleIds: [],
    minAccountAgeDays: 0,
    ...overrides,
  };
}

test('eligible member can enter an active giveaway', async () => {
  const res = await checkEligibility(makeMember(), makeGiveaway());
  assert.equal(res.ok, true);
});

test('ended giveaways reject entry', async () => {
  assert.equal((await checkEligibility(makeMember(), makeGiveaway({ status: 'ended' }))).ok, false);
  assert.equal((await checkEligibility(makeMember(), makeGiveaway({ endsAt: past }))).ok, false);
});

test('bots cannot enter', async () => {
  const res = await checkEligibility(makeMember({ bot: true }), makeGiveaway());
  assert.equal(res.ok, false);
  assert.match(res.reason, /bots/i);
});

test('required roles are enforced', async () => {
  const giveaway = makeGiveaway({ requiredRoleIds: ['r1', 'r2'] });
  assert.equal((await checkEligibility(makeMember({ roleIds: [] }), giveaway)).ok, false);
  assert.equal((await checkEligibility(makeMember({ roleIds: ['r2'] }), giveaway)).ok, true);
});

test('excluded roles are enforced', async () => {
  const giveaway = makeGiveaway({ excludedRoleIds: ['r3'] });
  assert.equal((await checkEligibility(makeMember({ roleIds: ['r3'] }), giveaway)).ok, false);
  assert.equal((await checkEligibility(makeMember({ roleIds: ['r1'] }), giveaway)).ok, true);
});

test('minimum account age is enforced', async () => {
  const giveaway = makeGiveaway({ minAccountAgeDays: 30 });
  assert.equal((await checkEligibility(makeMember({ accountAgeDays: 5 }), giveaway)).ok, false);
  assert.equal((await checkEligibility(makeMember({ accountAgeDays: 60 }), giveaway)).ok, true);
});
