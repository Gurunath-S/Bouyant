import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaClient, UserRole } from '@prisma/client';

const SUPERADMIN_CONFIG = {
  email: 'superadmin@buoyantmedia.com',
  username: 'superadmin',
  name: 'Platform Super Admin',
  phone: '+919876500001',
  spcode: 'SA01',
  password: 'Password123!',
};

async function main() {
  if (!process.env.DATABASE_URL) {
    console.error('ERROR: DATABASE_URL is not set in server/.env');
    process.exit(1);
  }

  const email = SUPERADMIN_CONFIG.email.trim().toLowerCase();
  const username = SUPERADMIN_CONFIG.username.trim().toLowerCase();
  const name = SUPERADMIN_CONFIG.name.trim();
  const phone = SUPERADMIN_CONFIG.phone.trim() || null;
  const spcode = SUPERADMIN_CONFIG.spcode.trim().toUpperCase() || 'SA01';
  const password = SUPERADMIN_CONFIG.password;

//no need just do this conditions its just for my checks if did also no issues
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('A valid Super Admin email is required in SUPERADMIN_CONFIG.');
  }
  if (!username || username.length < 3) {
    throw new Error('Username must be at least 3 characters long.');
  }
  if (!password || password.length < 8) {
    throw new Error('Password must be at least 8 characters long.');
  }

  const prisma = new PrismaClient();
  try {
    const passwordHash = await bcrypt.hash(password, 12);

    const existing = await prisma.user.findFirst({
      where: {
        OR: [
          { username: { equals: username, mode: 'insensitive' } },
          { email: { equals: email, mode: 'insensitive' } },
        ],
      },
      select: { id: true },
    });

    const user = existing
      ? await prisma.user.update({
          where: { id: existing.id },
          data: {
            email,
            username,
            name,
            phone,
            passwordHash,
            role: UserRole.SUPERADMIN,
            spcode,
            pageAccess: [],
            isActive: true,
            isDeleted: false,
            deletedAt: null,
          },
          select: { id: true, email: true, username: true, role: true, spcode: true },
        })
      : await prisma.user.create({
          data: {
            email,
            username,
            name,
            phone,
            passwordHash,
            role: UserRole.SUPERADMIN,
            spcode,
            pageAccess: [],
            isActive: true,
            isDeleted: false,
          },
          select: { id: true, email: true, username: true, role: true, spcode: true },
        });

    console.log(
      `${existing ? 'Updated' : 'Created'} SUPERADMIN: ${user.email} (username: ${user.username}, spcode: ${user.spcode}, id: ${user.id})`
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('Failed to create Super Admin:', err?.message || err);
  process.exit(1);
});
