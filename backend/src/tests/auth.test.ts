import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../app';
import { prisma } from '../config/database';
import { Role, UserStatus } from '@prisma/client';
import envConfig from '../config/env.config';
import { tokenRevocationService } from '../services/redis/token-revocation.service';
import { resetAdminPassword } from '../utils/admin-reset.util';

const app = createApp();

describe('Module 1: Authentication and Authorization Tests', () => {
  const testEmail = `student_${Date.now()}@virtuallab.edu`;
  const testPassword = 'Password123!@#';
  let studentCookie: string;
  let adminCookie: string;

  beforeAll(async () => {
    // Ensure test environment variable
    process.env.NODE_ENV = 'test';
  });

  afterAll(async () => {
    // Clean up created test user
    try {
      await prisma.user.deleteMany({
        where: { email: { contains: 'student_' } },
      });
      await prisma.$disconnect();
    } catch {
      // Ignore cleanup error if record already removed
    }
  });

  describe('1. Student Registration', () => {
    it('should successfully register a student with valid credentials', async () => {
      const res = await request(app)
        .post('/api/v1/auth/register')
        .send({
          firstName: 'Ankit',
          lastName: 'Sharma',
          email: testEmail,
          password: testPassword,
          studentId: `CS2026_${Date.now().toString().slice(-4)}`,
          department: 'Computer Science',
          semester: 6,
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.user.email).toBe(testEmail.toLowerCase());
      expect(res.body.data.user.role).toBe(Role.STUDENT);
      expect(res.body.data.user).not.toHaveProperty('passwordHash');

      // Verify HTTP-only cookie is set
      const cookies = res.headers['set-cookie'];
      expect(cookies).toBeDefined();
      expect(cookies[0]).toMatch(/token=/);
      expect(cookies[0]).toMatch(/HttpOnly/i);
    });

    it('SECURITY CHECK: should prevent privilege escalation and ignore client-supplied role: ADMIN', async () => {
      const maliciousEmail = `hacker_${Date.now()}@virtuallab.edu`;
      const res = await request(app)
        .post('/api/v1/auth/register')
        .send({
          firstName: 'Mallory',
          lastName: 'Attacker',
          email: maliciousEmail,
          password: testPassword,
          role: 'ADMIN', // Malicious attempt to elevate privileges
        });

      expect(res.status).toBe(201);
      expect(res.body.data.user.role).toBe(Role.STUDENT); // Forced to STUDENT

      // Verify directly in PostgreSQL
      const dbUser = await prisma.user.findUnique({
        where: { email: maliciousEmail },
      });
      expect(dbUser?.role).toBe(Role.STUDENT);

      // Clean up malicious test user
      await prisma.user.delete({ where: { email: maliciousEmail } });
    });

    it('should reject registration with duplicate email address', async () => {
      const res = await request(app)
        .post('/api/v1/auth/register')
        .send({
          firstName: 'Another',
          lastName: 'User',
          email: testEmail, // Already registered
          password: testPassword,
        });

      expect(res.status).toBe(409);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('already exists');
    });

    it('should reject registration when password does not meet complexity requirements', async () => {
      const res = await request(app)
        .post('/api/v1/auth/register')
        .send({
          firstName: 'Weak',
          lastName: 'Pass',
          email: `weak_${Date.now()}@virtuallab.edu`,
          password: 'simplepassword', // Missing uppercase, digit, special char
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toBe('Validation failed');
    });
  });

  describe('2. User Login', () => {
    it('should log in the registered student and return an HTTP-only cookie', async () => {
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({
          email: testEmail,
          password: testPassword,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.user.role).toBe(Role.STUDENT);

      // Save cookie for subsequent authenticated tests
      const cookies = res.headers['set-cookie'];
      expect(cookies).toBeDefined();
      studentCookie = cookies[0];
    });

    it('should log in the seeded Admin user and return role: ADMIN', async () => {
      const adminEmail = process.env.ADMIN_EMAIL || 'admin@virtuallab.edu';
      const adminPassword = process.env.ADMIN_PASSWORD || 'AdminSecurePassword123!';

      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({
          email: adminEmail,
          password: adminPassword,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.user.role).toBe(Role.ADMIN);

      const cookies = res.headers['set-cookie'];
      expect(cookies).toBeDefined();
      adminCookie = cookies[0];
    });

    it('should reject login with incorrect password', async () => {
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({
          email: testEmail,
          password: 'WrongPassword999!',
        });

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('Invalid email or password');
    });

    it('should reject login with non-existent email', async () => {
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({
          email: 'nonexistent@virtuallab.edu',
          password: testPassword,
        });

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('Invalid email or password');
    });
  });

  describe('3. Session Validation & Profile (/api/v1/auth/me)', () => {
    it('should return 401 when accessing /me without authentication cookie', async () => {
      const res = await request(app).get('/api/v1/auth/me');

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it('should return current user details and storage stats with valid student cookie', async () => {
      const res = await request(app)
        .get('/api/v1/auth/me')
        .set('Cookie', studentCookie);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.user.email).toBe(testEmail.toLowerCase());
      expect(res.body.data.user).toHaveProperty('storageStats');
      expect(res.body.data.user.storageStats).toHaveProperty('quotaBytes');
      expect(res.body.data.user.storageStats).toHaveProperty('usedBytes');
    });

    it('should update user profile details', async () => {
      const res = await request(app)
        .put('/api/v1/auth/profile')
        .set('Cookie', studentCookie)
        .send({
          firstName: 'Ankit Updated',
          department: 'Information Technology',
          bio: 'Passionate about cloud systems and Linux kernels.',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.user.firstName).toBe('Ankit Updated');
      expect(res.body.data.user.profile.department).toBe('Information Technology');
    });
  });

  describe('4. Password Change & Verification', () => {
    const updatedPassword = 'NewSecretPassword456!#';

    it('should reject password change when current password is wrong without revoking sessions', async () => {
      const res = await request(app)
        .post('/api/v1/auth/change-password')
        .set('Cookie', studentCookie)
        .send({
          currentPassword: 'IncorrectOldPassword!',
          newPassword: updatedPassword,
          confirmPassword: updatedPassword,
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('Current password is incorrect');

      const meRes = await request(app)
        .get('/api/v1/auth/me')
        .set('Cookie', studentCookie);
      expect(meRes.status).toBe(200);
    });

    it('should not report success or revoke sessions if password update fails', async () => {
      const txSpy = vi
        .spyOn(prisma, '$transaction')
        .mockRejectedValueOnce(new Error('Simulated database failure'));

      const res = await request(app)
        .post('/api/v1/auth/change-password')
        .set('Cookie', studentCookie)
        .send({
          currentPassword: testPassword,
          newPassword: updatedPassword,
          confirmPassword: updatedPassword,
        });

      txSpy.mockRestore();

      expect(res.status).toBe(500);
      expect(res.body.success).toBe(false);

      const meRes = await request(app)
        .get('/api/v1/auth/me')
        .set('Cookie', studentCookie);
      expect(meRes.status).toBe(200);
    });

    it('should successfully change password, clear cookie, and revoke all existing sessions', async () => {
      // Create a second active session before password change
      const secondLoginRes = await request(app)
        .post('/api/v1/auth/login')
        .send({
          email: testEmail,
          password: testPassword,
        });
      expect(secondLoginRes.status).toBe(200);
      const secondCookie = secondLoginRes.headers['set-cookie'][0];

      const res = await request(app)
        .post('/api/v1/auth/change-password')
        .set('Cookie', studentCookie)
        .send({
          currentPassword: testPassword,
          newPassword: updatedPassword,
          confirmPassword: updatedPassword,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toContain('Password changed successfully');

      const clearedCookies = res.headers['set-cookie'];
      expect(clearedCookies).toBeDefined();
      expect(clearedCookies[0]).toMatch(/token=;/);

      // Both the current session and the second active session must be rejected
      const oldSessionRes = await request(app)
        .get('/api/v1/auth/me')
        .set('Cookie', studentCookie);
      expect(oldSessionRes.status).toBe(401);

      const secondSessionRes = await request(app)
        .get('/api/v1/auth/me')
        .set('Cookie', secondCookie);
      expect(secondSessionRes.status).toBe(401);
    });

    it('should allow login with the new password', async () => {
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({
          email: testEmail,
          password: updatedPassword,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('should enforce REDIS_REQUIRED policy during revokeAllUserTokens when Redis is unavailable', async () => {
      const originalRequired = envConfig.redisRequired;
      try {
        envConfig.redisRequired = true;
        await expect(
          tokenRevocationService.revokeAllUserTokens('test-user-redis-required')
        ).rejects.toThrow(/REDIS_REQUIRED=true/i);

        envConfig.redisRequired = false;
        await expect(
          tokenRevocationService.revokeAllUserTokens('test-user-redis-optional')
        ).resolves.toBe(true);
      } finally {
        envConfig.redisRequired = originalRequired;
        tokenRevocationService.clearLocalCache();
      }
    });
  });

  describe('5. Logout', () => {
    it('should clear the authentication cookie upon logout', async () => {
      const res = await request(app).post('/api/v1/auth/logout');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      const cookies = res.headers['set-cookie'];
      expect(cookies).toBeDefined();
      // On cookie clear, maxAge/expires is in the past
      expect(cookies[0]).toMatch(/token=;/);
    });
  });

  describe('6. Role-Based Access Control (RBAC)', () => {
    it('should reject a STUDENT accessing an ADMIN-only endpoint with 403 Forbidden', async () => {
      const res = await request(app)
        .get('/api/v1/test/admin-only')
        .set('Cookie', studentCookie);

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('Forbidden: Access denied');
    });

    it('should allow an ADMIN accessing an ADMIN-only endpoint with 200 OK', async () => {
      const res = await request(app)
        .get('/api/v1/test/admin-only')
        .set('Cookie', adminCookie);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toBe('Admin authorized access granted.');
    });
  });

  describe('7. Admin Authentication & Password Reset', () => {
    const dedicatedAdminEmail = `admin_auth_${Date.now()}@virtuallab.edu`;
    const initialAdminPass = 'InitialAdminPass123!#';
    const resetAdminPass = 'ResetAdminPass456!#';

    beforeAll(async () => {
      const bcrypt = await import('bcryptjs');
      const salt = await bcrypt.genSalt(10);
      const hash = await bcrypt.hash(initialAdminPass, salt);
      await prisma.user.create({
        data: {
          email: dedicatedAdminEmail,
          passwordHash: hash,
          firstName: 'Auth',
          lastName: 'Admin',
          role: Role.ADMIN,
          status: UserStatus.ACTIVE,
        },
      });
    });

    afterAll(async () => {
      await prisma.user.deleteMany({
        where: { email: dedicatedAdminEmail },
      });
    });

    it('should authenticate valid admin credentials and preserve ADMIN role', async () => {
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({
          email: dedicatedAdminEmail,
          password: initialAdminPass,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.user.role).toBe('ADMIN');
      expect(res.headers['set-cookie']).toBeDefined();

      const meRes = await request(app)
        .get('/api/v1/auth/me')
        .set('Cookie', res.headers['set-cookie'][0]);
      expect(meRes.status).toBe(200);
      expect(meRes.body.data.user.role).toBe('ADMIN');
    });

    it('should reject incorrect admin password with 401', async () => {
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({
          email: dedicatedAdminEmail,
          password: 'WrongAdminPassword!123',
        });

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it('should reject nonexistent admin email with 401', async () => {
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({
          email: `nonexistent_${Date.now()}@virtuallab.edu`,
          password: initialAdminPass,
        });

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it('should block inactive admin login with 403', async () => {
      await prisma.user.update({
        where: { email: dedicatedAdminEmail },
        data: { status: UserStatus.INACTIVE },
      });

      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({
          email: dedicatedAdminEmail,
          password: initialAdminPass,
        });

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);

      await prisma.user.update({
        where: { email: dedicatedAdminEmail },
        data: { status: UserStatus.ACTIVE },
      });
    });

    it('should reset admin password via resetAdminPassword and allow login with new password', async () => {
      const result = await resetAdminPassword({
        email: dedicatedAdminEmail,
        newPassword: resetAdminPass,
        prismaClient: prisma,
      });

      expect(result.email).toBe(dedicatedAdminEmail);
      expect(result.role).toBe(Role.ADMIN);
      expect(result.status).toBe(UserStatus.ACTIVE);

      const oldRes = await request(app)
        .post('/api/v1/auth/login')
        .send({
          email: dedicatedAdminEmail,
          password: initialAdminPass,
        });
      expect(oldRes.status).toBe(401);

      const newRes = await request(app)
        .post('/api/v1/auth/login')
        .send({
          email: dedicatedAdminEmail,
          password: resetAdminPass,
        });
      expect(newRes.status).toBe(200);
      expect(newRes.body.data.user.role).toBe('ADMIN');
    });
  });
});
