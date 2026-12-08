import {
  getUserEffectivePageAccess,
  sanitizeRolePageAccess,
} from '../../../config/pageAccess';
import { UpdateUserPayload } from '../../../types';

export interface OriginalEditableUser {
  name?: string | null;
  email?: string | null;
  username?: string | null;
  phone?: string | null;
  spcode?: string | null;
  role: string;
  pageAccess?: string[] | null;
}

export interface EditedUserInput {
  name: string;
  email: string;
  username: string;
  phone: string;
  spcode: string;
  role: 'SUPERADMIN' | 'ADMIN' | 'STAFF' | 'CLIENT';
  pageAccess: string[];
  password?: string;
  sendNotificationEmail?: boolean;
}

const sameStringSet = (a: string[], b: string[]): boolean => {
  if (a.length !== b.length) return false;
  const sortedA = [...a].sort();
  const sortedB = [...b].sort();
  return sortedA.every((val, idx) => val === sortedB[idx]);
};

/**
 * Build a minimal UpdateUserPayload containing only fields that actually changed
 * relative to the original user record.
 */
export function buildChangedUserUpdatePayload(
  originalUser: OriginalEditableUser,
  edited: EditedUserInput
): UpdateUserPayload {
  const payload: UpdateUserPayload = {};
  const origRole = originalUser.role;
  const isClient = edited.role === 'CLIENT';

  if (edited.name !== (originalUser.name || '').trim()) {
    payload.name = edited.name;
  }

  if (edited.email.toLowerCase() !== (originalUser.email || '').trim().toLowerCase()) {
    payload.email = edited.email;
  }

  if (edited.username !== (originalUser.username || '').trim()) {
    payload.username = edited.username;
  }

  if (edited.phone !== (originalUser.phone || '').trim()) {
    payload.phone = edited.phone;
  }

  if (edited.role !== origRole) {
    payload.role = edited.role;
  }

  const origSpcode = (originalUser.spcode || '').trim().toUpperCase();
  if (!isClient) {
    if (edited.spcode !== origSpcode) {
      payload.spcode = edited.spcode;
    }

    const nextPages = sanitizeRolePageAccess(edited.role, edited.pageAccess);
    const origPages = sanitizeRolePageAccess(
      origRole,
      getUserEffectivePageAccess(originalUser)
    );
    if (edited.role !== origRole || !sameStringSet(nextPages, origPages)) {
      payload.pageAccess = nextPages;
    }
  } else {
    if (edited.spcode !== origSpcode) {
      payload.spcode = edited.spcode || undefined;
    }
    if (origRole !== 'CLIENT') {
      payload.pageAccess = [];
    }
  }

  const cleanPassword = edited.password?.trim() || '';
  if (cleanPassword) {
    payload.password = cleanPassword;
  }

  if (cleanPassword || payload.username !== undefined) {
    payload.sendNotificationEmail = edited.sendNotificationEmail;
  }

  return payload;
}
