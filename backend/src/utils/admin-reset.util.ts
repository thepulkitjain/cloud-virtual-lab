import { PrismaClient, Role, UserStatus } from '@prisma/client';
import bcrypt from 'bcryptjs';

const PLACEHOLDER_PASSWORDS = ['AdminSecurePassword123!', 'Admin@Lab2026!'];

export interface ResetAdminPasswordOptions {
  email?: string;
  newPassword?: string;
  prismaClient?: PrismaClient;
}

/**
 * Safely and explicitly resets an existing ADMIN account's password.
 * Never creates duplicate admin accounts and never prints passwords or hashes.
 */
export async function resetAdminPassword(options: ResetAdminPasswordOptions = {}) {
  const email = (options.email || process.env.ADMIN_EMAIL || 'admin@virtuallab.edu')
    .trim()
    .toLowerCase();
  const newPassword = options.newPassword ?? process.env.ADMIN_PASSWORD ?? '';
  const isProduction = process.env.NODE_ENV === 'production';

  if (!newPassword || newPassword.length < 12) {
    throw new Error('ADMIN_PASSWORD must be at least 12 characters long.');
  }

  if (isProduction && PLACEHOLDER_PASSWORDS.includes(newPassword)) {
    throw new Error('ADMIN_PASSWORD must not use a placeholder value in production.');
  }

  const client = options.prismaClient || new PrismaClient();
  const shouldDisconnect = !options.prismaClient;

  try {
    const admin = await client.user.findUnique({
      where: { email },
      select: { id: true, email: true, role: true },
    });

    if (!admin) {
      throw new Error(`Admin account '${email}' was not found.`);
    }

    if (admin.role !== Role.ADMIN) {
      throw new Error(`Account '${email}' does not have ADMIN role.`);
    }

    const salt = await bcrypt.genSalt(12);
    const passwordHash = await bcrypt.hash(newPassword, salt);

    await client.$transaction([
      client.user.update({
        where: { id: admin.id },
        data: {
          passwordHash,
          status: UserStatus.ACTIVE,
        },
      }),
      client.activityLog.create({
        data: {
          userId: admin.id,
          action: 'ADMIN_PASSWORD_RESET',
          details: JSON.stringify({ email: admin.email, source: 'cli-reset' }),
        },
      }),
    ]);

    return { email: admin.email, status: UserStatus.ACTIVE, role: admin.role };
  } finally {
    if (shouldDisconnect) {
      await client.$disconnect();
    }
  }
}
