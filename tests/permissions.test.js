import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canActOnPosition,
  canModerateMember,
  canManageRole,
  hasModeratorAccess,
} from '../src/core/permissions.js';

const BOT_ID = 'bot-1';
const GUILD_ID = 'guild-1';

function makeMember({ id = 'u1', position = 10, ownerId = 'owner', roleIds = [], permissions = [], bot = false } = {}) {
  const permSet = new Set(permissions);
  return {
    id,
    user: { bot },
    guild: { id: GUILD_ID, ownerId, members: { me: { id: BOT_ID, guild: { id: GUILD_ID, ownerId } } } },
    client: { user: { id: BOT_ID } },
    permissions: { has: (flag) => permSet.has(flag) },
    roles: {
      highest: { position },
      cache: new Map(roleIds.map((r) => [r, {}])),
    },
  };
}

function makeBot(position = 50) {
  return {
    id: BOT_ID,
    guild: { id: GUILD_ID, ownerId: 'owner' },
    roles: { highest: { position } },
  };
}

test('canActOnPosition enforces strict hierarchy', () => {
  assert.equal(canActOnPosition(10, 5), true);
  assert.equal(canActOnPosition(5, 10), false);
  assert.equal(canActOnPosition(5, 5), false);
  assert.equal(canActOnPosition(0, 5, { actorIsOwner: true }), true);
  assert.equal(canActOnPosition(100, 5, { targetIsOwner: true }), false);
});

test('canModerateMember blocks self, bot, owner and protected roles', () => {
  const settings = { protectedRoleIds: ['protected'], moderatorRoleIds: [] };
  const mod = makeMember({ id: 'mod', position: 20 });
  const botMember = makeBot(50);

  assert.equal(canModerateMember({ member: mod, target: mod, botMember, settings }).ok, false);
  assert.equal(canModerateMember({ member: mod, target: makeMember({ id: 'owner' }), botMember, settings }).ok, false);
  assert.equal(
    canModerateMember({ member: mod, target: makeMember({ id: 'p', position: 1, roleIds: ['protected'] }), botMember, settings }).ok,
    false,
  );
});

test('canModerateMember requires higher role than target', () => {
  const settings = { protectedRoleIds: [], moderatorRoleIds: [] };
  const mod = makeMember({ id: 'mod', position: 20 });
  const botMember = makeBot(50);

  const lower = canModerateMember({ member: mod, target: makeMember({ id: 't1', position: 5 }), botMember, settings });
  assert.equal(lower.ok, true);

  const equal = canModerateMember({ member: mod, target: makeMember({ id: 't2', position: 20 }), botMember, settings });
  assert.equal(equal.ok, false);

  const higher = canModerateMember({ member: mod, target: makeMember({ id: 't3', position: 30 }), botMember, settings });
  assert.equal(higher.ok, false);
});

test('canModerateMember blocks when the bot role is too low', () => {
  const settings = { protectedRoleIds: [], moderatorRoleIds: [] };
  const mod = makeMember({ id: 'mod', position: 100 });
  const botMember = makeBot(5);
  const res = canModerateMember({ member: mod, target: makeMember({ id: 't', position: 10 }), botMember, settings });
  assert.equal(res.ok, false);
  assert.match(res.reason, /role is not high enough/i);
});

test('guild owner can moderate anyone below the owner', () => {
  const settings = { protectedRoleIds: [], moderatorRoleIds: [] };
  const owner = makeMember({ id: 'owner', position: 1 });
  const botMember = makeBot(50);
  // Owner position is below the target, but ownership bypasses the actor check.
  // The target must still be below the bot's highest role.
  const res = canModerateMember({ member: owner, target: makeMember({ id: 't', position: 10 }), botMember, settings });
  assert.equal(res.ok, true);

  // Even the owner cannot moderate a target above the bot's highest role.
  const aboveBot = canModerateMember({ member: owner, target: makeMember({ id: 't', position: 99 }), botMember, settings });
  assert.equal(aboveBot.ok, false);
});

test('canManageRole blocks @everyone, managed and protected roles', () => {
  const settings = { protectedRoleIds: ['protected'] };
  const mod = makeMember({ id: 'mod', position: 20 });
  const botMember = makeBot(50);
  const baseRole = { id: 'r1', position: 5, guild: { id: GUILD_ID } };

  assert.equal(canManageRole({ member: mod, role: { ...baseRole, id: GUILD_ID }, botMember, settings }).ok, false);
  assert.equal(canManageRole({ member: mod, role: { ...baseRole, managed: true }, botMember, settings }).ok, false);
  assert.equal(canManageRole({ member: mod, role: { ...baseRole, id: 'protected' }, botMember, settings }).ok, false);
  assert.equal(canManageRole({ member: mod, role: baseRole, botMember, settings }).ok, true);
  assert.equal(
    canManageRole({ member: mod, role: { ...baseRole, position: 25 }, botMember, settings }).ok,
    false,
  );
});

test('hasModeratorAccess honours owner, permissions and moderator roles', () => {
  const settings = { moderatorRoleIds: ['mod-role'] };
  assert.equal(hasModeratorAccess(makeMember({ id: 'owner' }), settings), true);
  assert.equal(hasModeratorAccess(makeMember({ roleIds: ['mod-role'] }), settings), true);
  assert.equal(hasModeratorAccess(makeMember({}), settings), false);
});
