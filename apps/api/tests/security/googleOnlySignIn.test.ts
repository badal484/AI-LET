import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { prisma } from '../../src/infrastructure/database/prisma.js';
import { passwordSignInEnabled } from '../../src/modules/auth/passwordSignIn.js';
import { rid } from '../fixtures.js';

/** Users sign in with Google only: email + password sign-up, sign-in and reset are off outside development/test. */
describe('Google-only sign-in', () => {
  const app = createApp();
  afterEach(() => vi.unstubAllEnvs());

  it('password sign-in is off in production and staging, with no way to turn it back on there', () => {
    expect(passwordSignInEnabled({ NODE_ENV: 'production' })).toBe(false);
    expect(passwordSignInEnabled({ NODE_ENV: 'staging' })).toBe(false);
    expect(passwordSignInEnabled({ NODE_ENV: 'production', PASSWORD_SIGN_IN: 'true' })).toBe(false);
    expect(passwordSignInEnabled({})).toBe(false);
    expect(passwordSignInEnabled({ NODE_ENV: 'development' })).toBe(true);
    expect(passwordSignInEnabled({ NODE_ENV: 'test' })).toBe(true);
    expect(passwordSignInEnabled({ NODE_ENV: 'test', PASSWORD_SIGN_IN: 'false' })).toBe(false);
  });

  it('when off: register, login, forgot and reset password are refused, and no account is created', async () => {
    vi.stubEnv('PASSWORD_SIGN_IN', 'false');
    const email = `pw_${rid()}@example.test`;

    const reg = await request(app).post('/api/v1/auth/register').send({ ageConfirmed: true, email, password: 'Password123!', displayName: 'Nope' });
    expect(reg.status).toBe(410);
    expect(reg.body.error.code).toBe('AUTH_METHOD_NOT_AVAILABLE');
    expect(await prisma.user.count({ where: { normalizedEmail: email } })).toBe(0);

    const login = await request(app).post('/api/v1/auth/login').send({ email, password: 'Password123!' });
    expect(login.status).toBe(410);
    expect((await request(app).post('/api/v1/auth/forgot-password').send({ email })).status).toBe(410);
    expect((await request(app).post('/api/v1/auth/reset-password').send({ token: 'x'.repeat(64), newPassword: 'Password123!' })).status).toBe(410);
    expect((await request(app).get('/account/reset-password?token=abc')).status).toBe(410);
    expect((await request(app).post('/account/reset-password').type('form').send({ token: 'abc', newPassword: 'Password123!', confirm: 'Password123!' })).status).toBe(410);
  });

  it('when off: an existing password account cannot sign in with its password', async () => {
    const email = `existing_${rid()}@example.test`;
    const reg = await request(app).post('/api/v1/auth/register').send({ ageConfirmed: true, email, password: 'Password123!', displayName: 'Old' });
    expect(reg.status).toBe(201);

    vi.stubEnv('PASSWORD_SIGN_IN', 'false');
    expect((await request(app).post('/api/v1/auth/login').send({ email, password: 'Password123!' })).status).toBe(410);
    // Signing out and email verification still work for accounts that already exist.
    expect((await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${reg.body.data.tokens.accessToken}`)).status).toBe(200);
    expect((await request(app).post('/api/v1/auth/verify-email').send({ token: 'y'.repeat(64) })).status).not.toBe(410);
  });
});
