import { test } from 'node:test';
import assert from 'node:assert/strict';
import { authEmailApproved } from '../lib/auth-email-policy';
test('database and existing key do not activate email authentication', () => {
 const configured = { POSTGRES_URL: 'test-only', RESEND_API_KEY: 'fixture-only', EMAIL_FROM: 'test@example.com' };
 assert.equal(authEmailApproved(configured), false);
 for (const AUTH_EMAIL_ENABLED of ['false', 'TRUE', '1']) assert.equal(authEmailApproved({...configured, AUTH_EMAIL_ENABLED}), false);
 for (const missing of ['EMAIL_FROM', 'POSTGRES_URL', 'RESEND_API_KEY']) assert.equal(authEmailApproved({...configured, AUTH_EMAIL_ENABLED:'true', [missing]:''}),false);
 assert.equal(authEmailApproved({...configured,AUTH_EMAIL_ENABLED:'true'}),true);
});
