import { ForbiddenException } from '@nestjs/common';
import { Types } from 'mongoose';
import type { AuthUser } from './interfaces/auth-user.interface.js';

/**
 * Builds the branch filter for a query. Users without `branches.all` only see
 * documents of the branches assigned to them. An explicit `requestedBranchId`
 * narrows the result (and is rejected if outside the user's branches).
 */
export function branchFilter(
  user: AuthUser,
  requestedBranchId?: string,
  field = 'branchId',
): Record<string, unknown> {
  if (requestedBranchId) {
    assertBranchAccess(user, requestedBranchId);
    return { [field]: new Types.ObjectId(requestedBranchId) };
  }
  if (user.allBranches) return {};
  return { [field]: { $in: user.allowedBranchIds.map((id) => new Types.ObjectId(id)) } };
}

export function canAccessBranch(user: AuthUser, branchId: string | Types.ObjectId | null | undefined): boolean {
  if (user.allBranches) return true;
  if (!branchId) return false;
  return user.allowedBranchIds.includes(String(branchId));
}

export function assertBranchAccess(user: AuthUser, branchId: string | Types.ObjectId | null | undefined): void {
  if (!canAccessBranch(user, branchId)) {
    throw new ForbiddenException('You do not have access to this branch');
  }
}

/** Branch to use when creating a record: explicit (if allowed) or the user's primary branch. */
export function resolveWriteBranch(user: AuthUser, requested?: string | null): Types.ObjectId {
  const branchId = requested ?? user.branchId;
  assertBranchAccess(user, branchId);
  return new Types.ObjectId(branchId);
}

export function hasPermission(user: AuthUser, permission: string): boolean {
  return user.permissions.includes(permission);
}
