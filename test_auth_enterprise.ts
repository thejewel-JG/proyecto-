process.env.NODE_ENV = 'test';
process.env.TEST_RUN = 'true';
process.env.DB_CLIENT = 'sqlite';
process.env.SQLITE_PATH = './test_kabaly_enterprise.db';

import assert from 'assert';
import fs from 'fs';
import { createServerApp } from './server';
import { createEmailVerification, createPasswordReset } from './src/auth/authService';

async function runTests() {
  if (fs.existsSync('./test_kabaly_enterprise.db')) {
    fs.unlinkSync('./test_kabaly_enterprise.db');
  }

  const app = await createServerApp();
  const server = await new Promise<any>((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const addr: any = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // 1. Register User A & User B permanently
    const regA = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Elena',
        lastName: 'Gómez',
        email: 'elena.enterprise@kabaly.app',
        password: 'PasswordA123!',
        isAgeVerified: true,
      }),
    });
    const dataA: any = await regA.json();
    assert.strictEqual(regA.status, 201, 'User A registration should succeed');
    assert.strictEqual(dataA.user.lastName, 'Gómez');
    assert.strictEqual(dataA.user.emailVerified, false);
    assert.ok(dataA.user.lastLoginAt);
    const tokenA = dataA.sessionToken;

    const regB = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Marco',
        lastName: 'Ruiz',
        email: 'marco.enterprise@kabaly.app',
        password: 'PasswordB123!',
        isAgeVerified: true,
      }),
    });
    const dataB: any = await regB.json();
    assert.strictEqual(regB.status, 201, 'User B registration should succeed');
    const tokenB = dataB.sessionToken;

    // 2. Email Verification
    const { code: verifyCode } = await createEmailVerification(dataA.user.id, dataA.user.email);
    const verRes = await fetch(`${baseUrl}/api/auth/verify-email/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ tokenOrCode: verifyCode }),
    });
    const verData: any = await verRes.json();
    assert.strictEqual(verRes.status, 200);
    assert.strictEqual(verData.user.emailVerified, true);

    // 3. Private Workspace Creation & Strict Multi-User Isolation (IDOR Protection)
    const wsCreateA = await fetch(`${baseUrl}/api/workspace`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ itemType: 'project', title: 'Proyecto Privado Elena', content: 'Secreto A' }),
    });
    const wsA: any = await wsCreateA.json();
    assert.strictEqual(wsCreateA.status, 201);
    const itemAId = wsA.item.id;

    // User B lists workspace -> must NOT see Elena's item
    const wsListB = await fetch(`${baseUrl}/api/workspace`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    const listBData: any = await wsListB.json();
    assert.ok(wsListB.ok, `wsListB failed (${wsListB.status}): ${JSON.stringify(listBData)}`);
    assert.strictEqual(listBData.items.length, 0, 'User B must see 0 items from User A');

    // User B attempts IDOR update & delete on User A's item -> 403 Forbidden
    const idorPut = await fetch(`${baseUrl}/api/workspace/${itemAId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenB}` },
      body: JSON.stringify({ title: 'Hackeado' }),
    });
    assert.strictEqual(idorPut.status, 403, 'IDOR PUT must return 403');

    const idorDel = await fetch(`${baseUrl}/api/workspace/${itemAId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    assert.strictEqual(idorDel.status, 403, 'IDOR DELETE must return 403');

    // 4. Cross-Device Sync & Session Management
    const loginA2 = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)' },
      body: JSON.stringify({ email: 'elena.enterprise@kabaly.app', password: 'PasswordA123!', platform: 'ios' }),
    });
    const dataA2: any = await loginA2.json();
    assert.strictEqual(loginA2.status, 200);
    const tokenA2 = dataA2.sessionToken;

    const wsListA2 = await fetch(`${baseUrl}/api/workspace`, {
      headers: { Authorization: `Bearer ${tokenA2}` },
    });
    const listA2Data: any = await wsListA2.json();
    assert.strictEqual(listA2Data.items.length, 1, 'Second device must sync User A workspace');
    assert.strictEqual(listA2Data.items[0].title, 'Proyecto Privado Elena');

    const sessRes = await fetch(`${baseUrl}/api/auth/sessions`, {
      headers: { Authorization: `Bearer ${tokenA2}` },
    });
    const sessData: any = await sessRes.json();
    assert.ok(sessData.sessions.length >= 2, 'Should list multiple active device sessions');

    // 5. Hardened /api/auth/restore (rejects spoofing without token)
    const spoofRes = await fetch(`${baseUrl}/api/auth/restore`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: dataA.user.id, email: dataA.user.email }),
    });
    assert.strictEqual(spoofRes.status, 401, 'Spoofed restore without valid token must fail with 401');

    const validRestore = await fetch(`${baseUrl}/api/auth/restore`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA2}` },
    });
    assert.strictEqual(validRestore.status, 200, 'Restore with valid token must succeed');

    // 6. Password Recovery Flow
    const resetInfo = await createPasswordReset('elena.enterprise@kabaly.app');
    assert.ok(resetInfo);
    const resetRes = await fetch(`${baseUrl}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'elena.enterprise@kabaly.app',
        tokenOrCode: resetInfo!.code,
        newPassword: 'NewPasswordA456!',
      }),
    });
    assert.strictEqual(resetRes.status, 200);

    const oldLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'elena.enterprise@kabaly.app', password: 'PasswordA123!' }),
    });
    assert.strictEqual(oldLogin.status, 401, 'Old password must be rejected after reset');

    const newLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'elena.enterprise@kabaly.app', password: 'NewPasswordA456!' }),
    });
    const newLoginData: any = await newLogin.json();
    assert.strictEqual(newLogin.status, 200, 'New password must succeed after reset');

    // 7. OAuth Providers Status (no secrets leaked)
    const provRes = await fetch(`${baseUrl}/api/auth/providers`);
    const provData: any = await provRes.json();
    assert.strictEqual(provRes.status, 200);
    assert.strictEqual(typeof provData.googleConfigured, 'boolean');
    assert.strictEqual(typeof provData.appleConfigured, 'boolean');
    assert.ok(!JSON.stringify(provData).includes('SECRET'));

    // 8. Permanent Account Deletion (App Store & GDPR)
    const delRes = await fetch(`${baseUrl}/api/auth/account`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${newLoginData.sessionToken}` },
      body: JSON.stringify({ confirmText: 'ELIMINAR' }),
    });
    assert.strictEqual(delRes.status, 200);

    const afterDelLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'elena.enterprise@kabaly.app', password: 'NewPasswordA456!' }),
    });
    assert.strictEqual(afterDelLogin.status, 401, 'Deleted account must no longer be able to log in');

    console.log('✅ ALL ENTERPRISE AUTH, OAUTH, WORKSPACE ISOLATION, SYNC & ACCOUNT DELETION TESTS PASSED (8/8)!');
  } finally {
    server.close();
    if (fs.existsSync('./test_kabaly_enterprise.db')) {
      try { fs.unlinkSync('./test_kabaly_enterprise.db'); } catch {}
    }
  }
}

runTests().catch((err) => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
