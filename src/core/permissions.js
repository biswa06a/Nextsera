import { PermissionFlagsBits } from 'discord.js';
import { config } from '../config.js';

/**
 * Pure hierarchy check: can an actor at `actorPosition` act on a target at
 * `targetPosition`? Guild owners and the bot owner bypass position checks,
 * but a guild owner can never be targeted.
 */
export function canActOnPosition(actorPosition, targetPosition, { actorIsOwner = false, targetIsOwner = false } = {}) {
  if (targetIsOwner) return false;
  if (actorIsOwner) return true;
  return Number(actorPosition) > Number(targetPosition);
}

export function isBotOwner(userId) {
  return config.ownerIds.includes(String(userId));
}

export function isGuildOwner(member) {
  return Boolean(member?.guild && member.guild.ownerId === member.id);
}

export function highestPosition(member) {
  return member?.roles?.highest?.position ?? 0;
}

export function hasRole(member, roleIds = []) {
  if (!member?.roles?.cache || !roleIds?.length) return false;
  return roleIds.some((id) => member.roles.cache.has(id));
}

/**
 * Does this member have moderator access? True when they are the bot owner,
 * the guild owner, hold the required Discord permission, or have one of the
 * guild's configured moderator roles.
 */
export function hasModeratorAccess(member, settings, permissionFlag = PermissionFlagsBits.ModerateMembers) {
  if (!member) return false;
  if (isBotOwner(member.id)) return true;
  if (isGuildOwner(member)) return true;
  if (member.permissions?.has?.(PermissionFlagsBits.Administrator)) return true;
  if (permissionFlag && member.permissions?.has?.(permissionFlag)) return true;
  if (hasRole(member, settings?.moderatorRoleIds ?? [])) return true;
  return false;
}

/**
 * Validate whether `member` may moderate `target`.
 * Returns { ok, reason }.
 */
export function canModerateMember({ member, target, botMember, settings }) {
  if (!member || !target) return { ok: false, reason: 'Missing member information.' };
  if (member.id === target.id) return { ok: false, reason: 'You cannot moderate yourself.' };
  if (target.id === member.client?.user?.id) return { ok: false, reason: 'You cannot moderate the bot.' };
  if (target.id === target.guild?.ownerId) return { ok: false, reason: 'The server owner cannot be moderated.' };
  if (target.user?.bot && target.id === target.guild?.members?.me?.id) {
    return { ok: false, reason: 'You cannot moderate the bot.' };
  }

  if (hasRole(target, settings?.protectedRoleIds ?? [])) {
    return { ok: false, reason: 'That member has a protected role.' };
  }

  const actorIsOwner = isGuildOwner(member) || isBotOwner(member.id);
  if (!canActOnPosition(highestPosition(member), highestPosition(target), { actorIsOwner })) {
    return { ok: false, reason: 'That member has an equal or higher role than you.' };
  }

  if (botMember) {
    const botIsOwner = isGuildOwner(botMember);
    if (!canActOnPosition(highestPosition(botMember), highestPosition(target), { actorIsOwner: botIsOwner })) {
      return { ok: false, reason: "My role is not high enough to act on that member. Move my role above theirs." };
    }
  }

  return { ok: true };
}

/**
 * Validate whether `member` may create/assign/delete `role`.
 */
export function canManageRole({ member, role, botMember, settings }) {
  if (!member || !role) return { ok: false, reason: 'Missing role information.' };
  if (role.id === role.guild?.id) return { ok: false, reason: 'The @everyone role cannot be managed.' };
  if (role.managed) return { ok: false, reason: 'That role is managed by an integration and cannot be assigned.' };
  if ((settings?.protectedRoleIds ?? []).includes(role.id)) {
    return { ok: false, reason: 'That role is protected.' };
  }

  const actorIsOwner = isGuildOwner(member) || isBotOwner(member.id);
  if (!canActOnPosition(highestPosition(member), role.position, { actorIsOwner })) {
    return { ok: false, reason: 'That role is equal to or higher than your highest role.' };
  }
  if (botMember) {
    const botIsOwner = isGuildOwner(botMember);
    if (!canActOnPosition(highestPosition(botMember), role.position, { actorIsOwner: botIsOwner })) {
      return { ok: false, reason: "My role is not high enough to manage that role." };
    }
  }
  return { ok: true };
}

/**
 * Prevent privilege escalation: a member may only grant roles they could
 * themselves manage, and only permissions they already hold.
 */
export function canGrantPermissions(member, permissions) {
  if (!permissions) return true;
  if (isBotOwner(member.id) || isGuildOwner(member) || member.permissions?.has?.(PermissionFlagsBits.Administrator)) {
    return true;
  }
  const bits = typeof permissions === 'bigint' ? permissions : BigInt(permissions);
  return (member.permissions?.bitfield ?? 0n) >= bits && ((member.permissions?.bitfield ?? 0n) & bits) === bits;
}

export const PERM = PermissionFlagsBits;
