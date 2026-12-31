import crypto from 'crypto';
import { importPKCS8, SignJWT } from 'jose';
import { getDb } from '../db/database';
import { NotificationCategoryPreferences } from '../types';

export type PushCategory = keyof NotificationCategoryPreferences;

const DEFAULT_CATEGORIES: Required<NotificationCategoryPreferences> = {
  follows: true,
  messages: true,
  likes: true,
  comments: true,
  auras: true,
  live: true,
  consultations: true,
};

let cachedAccessToken: { token: string; expiresAtMs: number } | null = null;

export function isFcmBackendConfigured(): boolean {
  const projectId = (process.env.FIREBASE_PROJECT_ID || '').trim();
  const clientEmail = (process.env.FIREBASE_CLIENT_EMAIL || '').trim();
  const privateKey = (process.env.FIREBASE_PRIVATE_KEY || '').trim();
  const legacyServerKey = (process.env.FCM_SERVER_KEY || '').trim();
  return Boolean(
    (projectId && clientEmail && privateKey && !projectId.includes('TU_')) ||
      (legacyServerKey && !legacyServerKey.includes('TU_'))
  );
}

export function getPublicFirebaseWebConfig() {
  const apiKey = (process.env.FIREBASE_WEB_API_KEY || '').trim();
  const projectId = (process.env.FIREBASE_PROJECT_ID || '').trim();
  const messagingSenderId = (process.env.FIREBASE_MESSAGING_SENDER_ID || '').trim();
  const appId = (process.env.FIREBASE_APP_ID || '').trim();
  const vapidKey = (process.env.FIREBASE_VAPID_KEY || '').trim();

  const webClientReady = Boolean(apiKey && projectId && messagingSenderId && appId && !apiKey.includes('TU_'));
  return {
    fcmBackendConfigured: isFcmBackendConfigured(),
    webClientReady,
    vapidKey: webClientReady && vapidKey && !vapidKey.includes('TU_') ? vapidKey : undefined,
    firebaseConfig: webClientReady
      ? {
          apiKey,
          authDomain: `${projectId}.firebaseapp.com`,
          projectId,
          messagingSenderId,
          appId,
        }
      : undefined,
  };
}

async function getGoogleOAuthAccessToken(): Promise<string | null> {
  if (cachedAccessToken && cachedAccessToken.expiresAtMs > Date.now() + 60_000) {
    return cachedAccessToken.token;
  }

  const clientEmail = (process.env.FIREBASE_CLIENT_EMAIL || '').trim();
  const rawPrivateKey = (process.env.FIREBASE_PRIVATE_KEY || '').trim().replace(/\\n/g, '\n');
  if (!clientEmail || !rawPrivateKey || !rawPrivateKey.includes('BEGIN PRIVATE KEY')) {
    return null;
  }

  try {
    const key = await importPKCS8(rawPrivateKey, 'RS256');
    const nowSec = Math.floor(Date.now() / 1000);
    const assertion = await new SignJWT({
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
    })
      .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
      .setIssuer(clientEmail)
      .setSubject(clientEmail)
      .setAudience('https://oauth2.googleapis.com/token')
      .setIssuedAt(nowSec)
      .setExpirationTime(nowSec + 3600)
      .sign(key);

    const resp = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion,
      }),
    });
    if (!resp.ok) return null;
    const data: any = await resp.json();
    if (!data?.access_token) return null;

    cachedAccessToken = {
      token: data.access_token,
      expiresAtMs: Date.now() + (Number(data.expires_in || 3500) * 1000),
    };
    return data.access_token;
  } catch (err: any) {
    console.warn('[FCM Auth Warning]:', err?.message || err);
    return null;
  }
}

export async function registerPushDevice(params: {
  userId: string;
  fcmToken: string;
  platform?: string;
  deviceName?: string;
  categories?: NotificationCategoryPreferences;
}): Promise<{ id: string }> {
  const db = await getDb();
  const cleanToken = String(params.fcmToken || '').trim();
  if (!cleanToken || cleanToken.length < 16) {
    throw { status: 400, message: 'Token de dispositivo push inválido.' };
  }

  const now = new Date().toISOString();
  const platform = ['ios', 'android', 'web'].includes(String(params.platform || '').toLowerCase())
    ? String(params.platform).toLowerCase()
    : 'web';
  const mergedCats = { ...DEFAULT_CATEGORIES, ...(params.categories || {}) };

  const existing = await db.get<any>('SELECT id FROM push_devices WHERE fcm_token = ?', [cleanToken]);
  if (existing) {
    await db.run(
      `UPDATE push_devices
       SET user_id = ?, platform = ?, device_name = COALESCE(?, device_name),
           categories_json = ?, is_active = 1, updated_at = ?, last_seen_at = ?
       WHERE id = ?`,
      [
        params.userId,
        platform,
        params.deviceName || null,
        JSON.stringify(mergedCats),
        now,
        now,
        existing.id,
      ]
    );
    return { id: existing.id };
  }

  const id = `pdev_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  await db.run(
    `INSERT INTO push_devices (
      id, user_id, fcm_token, platform, device_name, categories_json, is_active, created_at, updated_at, last_seen_at
    ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
    [
      id,
      params.userId,
      cleanToken,
      platform,
      params.deviceName || null,
      JSON.stringify(mergedCats),
      now,
      now,
      now,
    ]
  );
  return { id };
}

export async function unlinkPushDevice(params: { userId?: string; fcmToken?: string }): Promise<void> {
  const db = await getDb();
  const now = new Date().toISOString();
  if (params.fcmToken) {
    await db.run(
      'UPDATE push_devices SET is_active = 0, user_id = NULL, updated_at = ? WHERE fcm_token = ?',
      [now, params.fcmToken.trim()]
    );
  } else if (params.userId) {
    await db.run(
      'UPDATE push_devices SET is_active = 0, user_id = NULL, updated_at = ? WHERE user_id = ?',
      [now, params.userId]
    );
  }
}

export async function updateUserPushCategoryPreferences(
  userId: string,
  categories: NotificationCategoryPreferences
): Promise<NotificationCategoryPreferences> {
  const db = await getDb();
  const row = await db.get<any>('SELECT preferences_json FROM users WHERE id = ?', [userId]);
  let prefs: any = {};
  if (row?.preferences_json) {
    try {
      prefs = JSON.parse(row.preferences_json);
    } catch {}
  }

  const merged: NotificationCategoryPreferences = {
    ...DEFAULT_CATEGORIES,
    ...(prefs.notificationCategories || {}),
    ...categories,
  };
  prefs.notificationCategories = merged;
  const now = new Date().toISOString();

  await db.run('UPDATE users SET preferences_json = ?, updated_at = ? WHERE id = ?', [
    JSON.stringify(prefs),
    now,
    userId,
  ]);
  await db.run('UPDATE push_devices SET categories_json = ?, updated_at = ? WHERE user_id = ?', [
    JSON.stringify(merged),
    now,
    userId,
  ]);

  return merged;
}

export async function sendPushNotificationToUser(params: {
  userId: string;
  category: PushCategory;
  title: string;
  body: string;
  url?: string;
}): Promise<number> {
  if (!isFcmBackendConfigured() || !params.userId) return 0;

  try {
    const db = await getDb();
    const userRow = await db.get<any>('SELECT preferences_json FROM users WHERE id = ?', [params.userId]);
    if (userRow?.preferences_json) {
      try {
        const prefs = JSON.parse(userRow.preferences_json);
        if (prefs.pushNotifications === false) return 0;
        if (prefs.notificationCategories && prefs.notificationCategories[params.category] === false) {
          return 0;
        }
      } catch {}
    }

    const devices = await db.query<any>(
      'SELECT id, fcm_token, categories_json FROM push_devices WHERE user_id = ? AND is_active = 1',
      [params.userId]
    );
    if (!devices.length) return 0;

    const projectId = (process.env.FIREBASE_PROJECT_ID || '').trim();
    const accessToken = await getGoogleOAuthAccessToken();
    const legacyKey = (process.env.FCM_SERVER_KEY || '').trim();

    let sent = 0;
    for (const dev of devices) {
      if (dev.categories_json) {
        try {
          const cats = JSON.parse(dev.categories_json);
          if (cats[params.category] === false) continue;
        } catch {}
      }

      if (accessToken && projectId) {
        const resp = await fetch(
          `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/messages:send`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              message: {
                token: dev.fcm_token,
                notification: { title: params.title, body: params.body },
                webpush: {
                  fcm_options: { link: params.url || '/' },
                  notification: { icon: '/icon-192.png', badge: '/icon-192.png' },
                },
                data: {
                  category: params.category,
                  url: params.url || '/',
                },
              },
            }),
          }
        );
        if (resp.ok) {
          sent += 1;
        } else if (resp.status === 404 || resp.status === 410) {
          // Token caducado o desinstalado: desactivar automáticamente
          await db.run('UPDATE push_devices SET is_active = 0 WHERE id = ?', [dev.id]).catch(() => {});
        }
      } else if (legacyKey) {
        const resp = await fetch('https://fcm.googleapis.com/fcm/send', {
          method: 'POST',
          headers: {
            Authorization: `key=${legacyKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            to: dev.fcm_token,
            notification: {
              title: params.title,
              body: params.body,
              icon: '/icon-192.png',
              click_action: params.url || '/',
            },
            data: { category: params.category, url: params.url || '/' },
          }),
        });
        if (resp.ok) sent += 1;
      }
    }
    return sent;
  } catch (err: any) {
    console.warn('[FCM Send Warning]:', err?.message || err);
    return 0;
  }
}
