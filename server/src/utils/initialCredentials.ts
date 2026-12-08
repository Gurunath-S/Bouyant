import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { Prisma } from '@prisma/client';
import type { AccountCredentialsEmailPayload } from '../services/email.service.js';

export const PENDING_PAYMENT_PASSWORD_PREFIX = 'PENDING_PAYMENT:';

/**
 * Generates a cryptographically random sentinel stored in User.passwordHash
 * while a first-time guest exhibitor has not yet completed a payment.
 * Bcrypt verification always returns false for this prefix.
 */
export function createPendingPaymentPasswordSentinel(): string {
  return `${PENDING_PAYMENT_PASSWORD_PREFIX}${crypto.randomUUID()}`;
}

export function isPendingPaymentPasswordHash(hash?: string | null): boolean {
  return Boolean(hash && hash.startsWith(PENDING_PAYMENT_PASSWORD_PREFIX));
}

/**
 * Generates a cryptographically secure random initial password.
 * Guarantees at least 1 uppercase, 1 lowercase, 1 number, and 1 symbol,
 * while excluding ambiguous visual characters (0, O, 1, l, I).
 */
export function generateSecureInitialPassword(length = 12): string {
  const uppercase = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // excludes I, O
  const lowercase = 'abcdefghijkmnopqrstuvwxyz'; // excludes l
  const numbers = '23456789'; // excludes 0, 1
  const symbols = '!@#$%&*';
  const all = uppercase + lowercase + numbers + symbols;

  const chars = [
    uppercase[crypto.randomInt(0, uppercase.length)],
    lowercase[crypto.randomInt(0, lowercase.length)],
    numbers[crypto.randomInt(0, numbers.length)],
    symbols[crypto.randomInt(0, symbols.length)],
  ];

  for (let i = chars.length; i < length; i++) {
    chars.push(all[crypto.randomInt(0, all.length)]);
  }

  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }

  return chars.join('');
}

export interface ClaimCredentialsBookingContext {
  userId?: string | null;
  companyId: string;
  contactPerson?: string | null;
  contactEmail?: string | null;
  billingName?: string | null;
  company?: {
    name?: string | null;
    contactPerson?: string | null;
    email?: string | null;
  } | null;
}

/**
 * Atomically claims a first-time guest CLIENT user whose initial credentials
 * were deferred pending payment, generates & hashes their initial password,
 * and returns the payload needed to dispatch the credentials email after commit.
 *
 * Returns null if the user has already been activated / credentials already sent.
 */
export async function claimPendingInitialCredentials(
  tx: Prisma.TransactionClient,
  booking: ClaimCredentialsBookingContext
): Promise<AccountCredentialsEmailPayload | null> {
  const selectFields = {
    id: true,
    email: true,
    username: true,
    name: true,
  } as const;

  let candidate: {
    id: string;
    email: string;
    username: string | null;
    name: string;
  } | null = null;

  if (booking.userId) {
    candidate = await tx.user.findFirst({
      where: {
        id: booking.userId,
        role: 'CLIENT',
        passwordHash: { startsWith: PENDING_PAYMENT_PASSWORD_PREFIX },
      },
      select: selectFields,
    });
  }

  if (!candidate && booking.companyId) {
    const normalizedContactEmail = booking.contactEmail?.trim().toLowerCase();
    if (normalizedContactEmail) {
      candidate = await tx.user.findFirst({
        where: {
          companyId: booking.companyId,
          role: 'CLIENT',
          email: { equals: normalizedContactEmail, mode: 'insensitive' },
          passwordHash: { startsWith: PENDING_PAYMENT_PASSWORD_PREFIX },
        },
        select: selectFields,
      });
    }

    if (!candidate) {
      candidate = await tx.user.findFirst({
        where: {
          companyId: booking.companyId,
          role: 'CLIENT',
          passwordHash: { startsWith: PENDING_PAYMENT_PASSWORD_PREFIX },
        },
        orderBy: { createdAt: 'asc' },
        select: selectFields,
      });
    }
  }

  if (!candidate || !candidate.email) {
    return null;
  }

  const temporaryPassword = generateSecureInitialPassword(12);
  const passwordHash = await bcrypt.hash(temporaryPassword, 12);

  const claimed = await tx.user.updateMany({
    where: {
      id: candidate.id,
      passwordHash: { startsWith: PENDING_PAYMENT_PASSWORD_PREFIX },
    },
    data: {
      passwordHash,
    },
  });

  if (claimed.count !== 1) {
    return null;
  }

  return {
    toEmail: candidate.email,
    toName:
      candidate.name ||
      booking.contactPerson?.trim() ||
      booking.company?.contactPerson?.trim() ||
      'Exhibitor',
    companyName:
      booking.company?.name?.trim() ||
      booking.billingName?.trim() ||
      'Exhibitor',
    username: candidate.username || candidate.email,
    temporaryPassword,
  };
}
