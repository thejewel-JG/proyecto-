import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { getDb } from '../db/database';
import { ActiveSessionInfo, PrivacySettings, UserPreferences } from '../types';
import { getDefaultAvatarForGender, resolveUserAvatar } from '../utils/defaultAvatars';

export interface UserSessionData {
  id: string;
  name: string;
  lastName?: string;
  email: string;
  emailVerified?: boolean;
  birthDate?: string;
  accountStatus?: 'active' | 'suspended' | 'deleted';
  privacySettings?: PrivacySettings;
  authProvider?: 'email' | 'google' | 'apple';
  googleLinked?: boolean;
  appleLinked?: boolean;
  lastLoginAt?: string;
  preferences?: UserPreferences;
  role: 'cliente' | 'tarotista' | 'admin';
  avatar: string;
  gender?: 'female' | 'male' | 'neutral' | 'unspecified';
  coverImage?: string;
  handle?: string;
  bio?: string;
  sunSign?: string;
  moonSign?: string;
  risingSign?: string;
  rulingArcana?: string;
  spiritualGift?: string;
  isPrivate?: boolean;
  coinsBalance: number;
  purchasedCoinsBalance?: number;
  earningsCoinsBalance?: number;
  isAgeVerified: boolean;
  spendingLimitDaily?: number | null;
  spendingLimitWeekly?: number | null;
  spentToday: number;
  spentThisWeek: number;
  createdAt: string;
}

export const SESSION_COOKIE_NAME = 'kabaly_session';
export const SESSION_DURATION_DAYS = 365;

const DEFAULT_AVATAR = '/avatars/kabaly-spirit.jpg';

export function mapRowToUserSessionData(row: any): UserSessionData {
  let parsedPrefs: UserPreferences | undefined;
  if (row.preferences_json) {
    try {
      parsedPrefs = JSON.parse(row.preferences_json);
    } catch {}
  }

  let parsedPrivacy: PrivacySettings | undefined;
  if (row.privacy_settings_json) {
    try {
      parsedPrivacy = JSON.parse(row.privacy_settings_json);
    } catch {}
  }

  return {
    id: row.id,
    name: row.name,
    lastName: row.last_name || undefined,
    email: row.email,
    emailVerified: !!row.email_verified,
    birthDate: row.birth_date || undefined,
    accountStatus: (row.account_status as 'active' | 'suspended' | 'deleted') || 'active',
    privacySettings: parsedPrivacy || {
      privateProfile: !!row.is_private,
      whoCanMessage: 'everyone',
      whoCanComment: 'everyone',
      showActivityStatus: true,
      showFollowersList: true,
    },
    authProvider: (row.auth_provider as 'email' | 'google' | 'apple') || 'email',
    googleLinked: !!row.google_sub,
    appleLinked: !!row.apple_sub,
    lastLoginAt: row.last_login_at || undefined,
    preferences: parsedPrefs,
    role: row.role,
    avatar: resolveUserAvatar(row.avatar, row.gender),
    gender: row.gender || 'unspecified',
    coverImage: row.cover_image || undefined,
    handle: row.handle || undefined,
    bio: row.bio || undefined,
    sunSign: row.sun_sign || undefined,
    moonSign: row.moon_sign || undefined,
    risingSign: row.rising_sign || undefined,
    rulingArcana: row.ruling_arcana || undefined,
    spiritualGift: row.spiritual_gift || undefined,
    isPrivate: !!row.is_private,
    coinsBalance: row.coins_balance || 0,
    purchasedCoinsBalance: row.purchased_coins_balance || 0,
    earningsCoinsBalance: row.earnings_coins_balance || 0,
    isAgeVerified: !!row.is_age_verified,
    spendingLimitDaily: row.spending_limit_daily,
    spendingLimitWeekly: row.spending_limit_weekly,
    spentToday: row.spent_today || 0,
    spentThisWeek: row.spent_this_week || 0,
    createdAt: row.created_at,
  };
}

function detectDeviceMeta(userAgent?: string, explicitPlatform?: string): { deviceName: string; platform: string } {
  const ua = userAgent || '';
  if (explicitPlatform === 'ios' || /iPhone|iPad|iPod|Capacitor/i.test(ua)) {
    const isIpad = /iPad/i.test(ua);
    return {
      deviceName: isIpad ? 'iPad (App KABALY)' : /iPhone/i.test(ua) ? 'iPhone (App KABALY)' : 'Dispositivo Apple',
      platform: 'ios',
    };
  }
  if (/Android/i.test(ua)) return { deviceName: 'Dispositivo Android', platform: 'android' };
  if (/Macintosh|Mac OS X/i.test(ua)) return { deviceName: 'Mac (Navegador)', platform: 'web' };
  if (/Windows/i.test(ua)) return { deviceName: 'PC Windows', platform: 'web' };
  if (/Linux/i.test(ua)) return { deviceName: 'Equipo Linux', platform: 'web' };
  return { deviceName: 'Navegador Web', platform: explicitPlatform || 'web' };
}

function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export async function recordAuditLog(params: {
  userId?: string | null;
  action: string;
  targetType?: string;
  targetId?: string;
  ip?: string;
  userAgent?: string;
  metadata?: Record<string, any>;
}): Promise<void> {
  try {
    const db = await getDb();
    const id = `aud_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    await db.run(
      `INSERT INTO activity_audit_logs (id, user_id, action, target_type, target_id, ip, user_agent, metadata_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        params.userId || null,
        params.action,
        params.targetType || null,
        params.targetId || null,
        params.ip || null,
        params.userAgent ? String(params.userAgent).slice(0, 500) : null,
        params.metadata ? JSON.stringify(params.metadata) : null,
        new Date().toISOString(),
      ]
    );
  } catch {
    // Nunca interrumpir flujo principal si el log falla durante migración inicial
  }
}

export async function registerUser(params: {
  name: string;
  lastName?: string;
  email: string;
  password: string;
  birthDate?: string;
  gender?: string;
  role?: string;
  isAgeVerified: boolean;
  preferences?: UserPreferences;
  userAgent?: string;
  ip?: string;
  platform?: string;
}): Promise<{ user: UserSessionData; sessionToken: string; verificationCode: string; verificationToken: string }> {
  const db = await getDb();
  const name = (params.name || '').trim();
  const lastName = (params.lastName || '').trim() || undefined;
  const email = (params.email || '').trim().toLowerCase();
  const password = params.password || '';

  if (!name || name.length < 2) {
    throw { status: 400, message: 'El nombre debe contener al menos 2 caracteres.' };
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!email || !emailRegex.test(email)) {
    throw { status: 400, message: 'Debe proporcionar un correo electrónico válido.' };
  }

  if (!password || password.length < 8) {
    throw { status: 400, message: 'La contraseña debe tener al menos 8 caracteres.' };
  }

  if (!params.isAgeVerified) {
    throw { status: 400, message: 'Debe confirmar que es mayor de 18 años para utilizar KABALY.' };
  }

  let safeRole: 'cliente' | 'tarotista' = 'cliente';
  if (params.role === 'tarotista') {
    safeRole = 'tarotista';
  }

  const existing = await db.get<any>('SELECT * FROM users WHERE LOWER(email) = ?', [email]);
  if (existing) {
    throw { status: 400, message: 'El correo electrónico ya se encuentra registrado.' };
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const userId = `usr_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const now = new Date().toISOString();
  const fullDisplay = lastName ? `${name} ${lastName}` : name;
  const handle = `@${fullDisplay.toLowerCase().replace(/[^a-z0-9]/g, '_').replace(/_+/g, '_').slice(0, 24)}_${crypto.randomBytes(2).toString('hex')}`;
  const prefsJson = JSON.stringify({
    theme: params.preferences?.theme || 'day',
    language: params.preferences?.language || 'es',
    emailNotifications: params.preferences?.emailNotifications ?? true,
    pushNotifications: params.preferences?.pushNotifications ?? true,
    biometricEnabled: params.preferences?.biometricEnabled ?? false,
    rememberLastAccount: params.preferences?.rememberLastAccount ?? true,
  });

  const safeGender = ['female', 'male', 'neutral'].includes(String(params.gender || ''))
    ? String(params.gender)
    : 'unspecified';
  const initialAvatar = getDefaultAvatarForGender(safeGender as any);
  const birthDate = params.birthDate ? String(params.birthDate).trim().slice(0, 32) : null;

  await db.run(`
    INSERT INTO users (
      id, name, last_name, email, email_verified, password_hash, role, avatar, handle,
      coins_balance, is_age_verified, last_login_at, preferences_json, auth_provider,
      birth_date, gender, account_status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?, 0, 1, ?, ?, 'email', ?, ?, 'active', ?, ?)
  `, [
    userId,
    name,
    lastName || null,
    email,
    passwordHash,
    safeRole,
    initialAvatar,
    handle,
    now,
    prefsJson,
    birthDate,
    safeGender,
    now,
    now
  ]);

  if (safeRole === 'tarotista') {
    const profileId = `tar_${Date.now()}`;
    await db.run(`
      INSERT INTO tarotista_profiles (
        id, user_id, professional_name, avatar, specialties, bio, experience_years,
        price_per_min_coins, price_per_min_eur, languages, country, is_verified, kyc_status,
        stripe_connect_status, rating_average, total_reviews, total_readings, followers_count,
        video_count, availability_status, custom_commission_percentage, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [
      profileId,
      userId,
      fullDisplay,
      DEFAULT_AVATAR,
      JSON.stringify(['Tarot', 'Astrología']),
      'Guía espiritual profesional en KABALY.',
      1,
      15,
      1.50,
      JSON.stringify(['Español']),
      'España',
      0,
      'pendiente',
      'pendiente',
      5.0,
      0,
      0,
      0,
      0,
      'offline',
      20,
      now
    ]);
  }

  const sessionToken = await createSession(userId, params.userAgent, params.ip, params.platform);
  const { code: verificationCode, rawToken: verificationToken } = await createEmailVerification(userId, email);
  const createdRow = await db.get<any>('SELECT * FROM users WHERE id = ?', [userId]);

  return {
    user: mapRowToUserSessionData(createdRow),
    sessionToken,
    verificationCode,
    verificationToken,
  };
}

export async function findOrCreateOAuthUser(params: {
  provider: 'google' | 'apple';
  sub: string;
  email: string;
  emailVerified?: boolean;
  name?: string;
  lastName?: string;
  avatar?: string;
  userAgent?: string;
  ip?: string;
  platform?: string;
}): Promise<{ user: UserSessionData; sessionToken: string; isNewUser: boolean }> {
  const db = await getDb();
  const subCol = params.provider === 'google' ? 'google_sub' : 'apple_sub';
  const cleanEmail = (params.email || '').trim().toLowerCase();
  const now = new Date().toISOString();

  // 1. Buscar primero por identificador único oficial del proveedor (sub)
  let row = await db.get<any>(`SELECT * FROM users WHERE ${subCol} = ?`, [params.sub]);
  let isNewUser = false;

  // 2. Si no existe por sub pero sí por correo verificado, vincular de forma segura
  if (!row && cleanEmail) {
    row = await db.get<any>('SELECT * FROM users WHERE LOWER(email) = ?', [cleanEmail]);
    if (row) {
      await db.run(
        `UPDATE users SET ${subCol} = ?, email_verified = CASE WHEN ? = 1 THEN 1 ELSE email_verified END, last_login_at = ?, updated_at = ? WHERE id = ?`,
        [params.sub, params.emailVerified ? 1 : 0, now, now, row.id]
      );
      row = await db.get<any>('SELECT * FROM users WHERE id = ?', [row.id]);
    }
  }

  // 3. Si es nuevo usuario, crearlo permanentemente sin requerir contraseña adicional
  if (!row) {
    isNewUser = true;
    const effectiveEmail = cleanEmail || `${params.provider}_${params.sub.slice(0, 12)}@privaterelay.appleid.com`;
    const firstName = (params.name || (params.provider === 'apple' ? 'Usuario Apple' : 'Usuario Google')).trim();
    const lastName = params.lastName ? params.lastName.trim() : null;
    const userId = `usr_${params.provider}_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const randomPassHash = await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 10);
    const avatar = params.avatar || DEFAULT_AVATAR;
    const handleBase = firstName.toLowerCase().replace(/[^a-z0-9]/g, '_').replace(/_+/g, '_') || params.provider;
    const handle = `@${handleBase.slice(0, 18)}_${crypto.randomBytes(2).toString('hex')}`;
    const prefsJson = JSON.stringify({
      theme: 'day',
      language: 'es',
      emailNotifications: true,
      pushNotifications: true,
      biometricEnabled: false,
      rememberLastAccount: true,
    });

    await db.run(
      `INSERT INTO users (
        id, name, last_name, email, email_verified, password_hash, role, avatar, handle,
        coins_balance, is_age_verified, last_login_at, preferences_json, ${subCol}, auth_provider, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'cliente', ?, ?, 0, 1, ?, ?, ?, ?, ?, ?)`,
      [
        userId,
        firstName,
        lastName,
        effectiveEmail,
        params.emailVerified ? 1 : 1,
        randomPassHash,
        avatar,
        handle,
        now,
        prefsJson,
        params.sub,
        params.provider,
        now,
        now,
      ]
    );
    row = await db.get<any>('SELECT * FROM users WHERE id = ?', [userId]);
  } else {
    // Actualizar último inicio de sesión (y nombre/avatar si Apple solo lo envió la primera vez o faltaba)
    await db.run(
      `UPDATE users SET last_login_at = ?, updated_at = ? WHERE id = ?`,
      [now, now, row.id]
    );
    row = await db.get<any>('SELECT * FROM users WHERE id = ?', [row.id]);
  }

  const sessionToken = await createSession(row.id, params.userAgent, params.ip, params.platform);
  return { user: mapRowToUserSessionData(row), sessionToken, isNewUser };
}

export async function loginUser(params: {
  email: string;
  password: string;
  userAgent?: string;
  ip?: string;
  platform?: string;
}): Promise<{ user: UserSessionData; sessionToken: string }> {
  const db = await getDb();
  const email = (params.email || '').trim().toLowerCase();
  const password = params.password || '';
  const ip = params.ip || '127.0.0.1';
  const rateLimitIdentifier = `${ip}_${email}`;

  const now = new Date();
  const rateRecord = await db.get<{ attempts: number; last_attempt: string; locked_until: string | null }>(
    'SELECT attempts, last_attempt, locked_until FROM login_attempts WHERE identifier = ?',
    [rateLimitIdentifier]
  );

  if (rateRecord && rateRecord.locked_until) {
    const lockedUntilDate = new Date(rateRecord.locked_until);
    if (lockedUntilDate > now) {
      const minutesRemaining = Math.ceil((lockedUntilDate.getTime() - now.getTime()) / 60000);
      throw {
        status: 429,
        message: `Demasiados intentos fallidos. Por seguridad, intente de nuevo en ${minutesRemaining} minuto(s).`
      };
    }
  }

  const cleanHandle = email.startsWith('@') ? email : `@${email.replace(/\s+/g, '_')}`;
  const rawHandle = email.replace(/^@/, '');
  const row = await db.get<any>(
    `SELECT * FROM users
     WHERE LOWER(email) = ?
        OR LOWER(handle) = ?
        OR LOWER(handle) = ?
        OR LOWER(name) = ?`,
    [email, cleanHandle, rawHandle, email]
  );

  let isPasswordValid = false;
  if (row) {
    isPasswordValid = await bcrypt.compare(password, row.password_hash);
  }

  if (!row || !isPasswordValid) {
    const nextAttempts = rateRecord ? rateRecord.attempts + 1 : 1;
    let lockedUntil: string | null = null;

    if (nextAttempts >= 5) {
      lockedUntil = new Date(now.getTime() + 15 * 60 * 1000).toISOString();
    }

    if (rateRecord) {
      await db.run(
        `UPDATE login_attempts
         SET attempts = ?, last_attempt = ?, locked_until = ?
         WHERE identifier = ?`,
        [nextAttempts, now.toISOString(), lockedUntil, rateLimitIdentifier]
      );
    } else {
      await db.run(
        `INSERT INTO login_attempts (identifier, attempts, last_attempt, locked_until)
         VALUES (?, ?, ?, ?)`,
        [rateLimitIdentifier, nextAttempts, now.toISOString(), lockedUntil]
      );
    }

    throw { status: 401, message: 'Credenciales incorrectas. Verifique su correo y contraseña.' };
  }

  if (row.account_status === 'suspended' || row.account_status === 'deleted') {
    throw { status: 403, message: 'Esta cuenta se encuentra desactivada o suspendida.' };
  }

  await db.run('DELETE FROM login_attempts WHERE identifier = ?', [rateLimitIdentifier]);
  const nowIso = now.toISOString();
  await db.run('UPDATE users SET last_login_at = ?, updated_at = ? WHERE id = ?', [nowIso, nowIso, row.id]);
  const updatedRow = await db.get<any>('SELECT * FROM users WHERE id = ?', [row.id]);

  const sessionToken = await createSession(row.id, params.userAgent, params.ip, params.platform);
  await recordAuditLog({ userId: row.id, action: 'login', ip: params.ip, userAgent: params.userAgent });
  return { user: mapRowToUserSessionData(updatedRow || row), sessionToken };
}

export async function createSession(userId: string, userAgent?: string, ip?: string, explicitPlatform?: string): Promise<string> {
  const db = await getDb();
  const sessionToken = crypto.randomBytes(32).toString('hex');
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_DURATION_DAYS * 24 * 60 * 60 * 1000);
  const { deviceName, platform } = detectDeviceMeta(userAgent, explicitPlatform);

  await db.run(`
    INSERT INTO sessions (id, user_id, expires_at, created_at, last_active_at, user_agent, ip, device_name, platform)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `, [
    sessionToken,
    userId,
    expiresAt.toISOString(),
    now.toISOString(),
    now.toISOString(),
    userAgent || null,
    ip || null,
    deviceName,
    platform,
  ]);

  return sessionToken;
}

export async function getSessionUserWithRenewal(
  sessionToken: string | undefined
): Promise<{ user: UserSessionData | null; renewed: boolean }> {
  if (!sessionToken || typeof sessionToken !== 'string') return { user: null, renewed: false };

  const db = await getDb();
  const session = await db.get<{ user_id: string; expires_at: string }>(
    'SELECT user_id, expires_at FROM sessions WHERE id = ?',
    [sessionToken]
  );

  if (!session) return { user: null, renewed: false };

  const now = new Date();
  const expiresAt = new Date(session.expires_at);
  if (expiresAt <= now) {
    await db.run('DELETE FROM sessions WHERE id = ?', [sessionToken]);
    return { user: null, renewed: false };
  }

  const row = await db.get<any>('SELECT * FROM users WHERE id = ?', [session.user_id]);
  if (!row || row.account_status === 'suspended' || row.account_status === 'deleted') {
    await db.run('DELETE FROM sessions WHERE id = ?', [sessionToken]);
    return { user: null, renewed: false };
  }

  // Renovación deslizante automática (sliding session): si quedan menos de 330 días, extender a 365 días completos
  const msRemaining = expiresAt.getTime() - now.getTime();
  const renewThresholdMs = 330 * 24 * 60 * 60 * 1000;
  let renewed = false;
  if (msRemaining < renewThresholdMs) {
    const nextExpires = new Date(now.getTime() + SESSION_DURATION_DAYS * 24 * 60 * 60 * 1000).toISOString();
    db.run('UPDATE sessions SET last_active_at = ?, expires_at = ? WHERE id = ?', [
      now.toISOString(),
      nextExpires,
      sessionToken,
    ]).catch(() => {});
    renewed = true;
  } else {
    db.run('UPDATE sessions SET last_active_at = ? WHERE id = ?', [now.toISOString(), sessionToken]).catch(() => {});
  }

  return { user: mapRowToUserSessionData(row), renewed };
}

export async function getSessionUser(sessionToken: string | undefined): Promise<UserSessionData | null> {
  const { user } = await getSessionUserWithRenewal(sessionToken);
  return user;
}

export async function logoutUser(sessionToken: string | undefined): Promise<void> {
  if (!sessionToken) return;
  const db = await getDb();
  await db.run('DELETE FROM sessions WHERE id = ?', [sessionToken]);
}

export async function listUserSessions(userId: string, currentToken?: string): Promise<ActiveSessionInfo[]> {
  const db = await getDb();
  const rows = await db.query<any>(
    'SELECT id, device_name, platform, ip, created_at, last_active_at, expires_at FROM sessions WHERE user_id = ? ORDER BY created_at DESC',
    [userId]
  );
  const now = new Date();
  return rows
    .filter((r) => new Date(r.expires_at) > now)
    .map((r) => ({
      id: r.id === currentToken ? 'current' : `sess_${hashToken(r.id).slice(0, 16)}`,
      isCurrent: r.id === currentToken,
      deviceName: r.device_name || 'Navegador / Dispositivo',
      platform: r.platform || 'web',
      ip: r.ip ? String(r.ip).replace(/^::ffff:/, '') : 'Desconocida',
      createdAt: r.created_at,
      lastActiveAt: r.last_active_at || r.created_at,
      expiresAt: r.expires_at,
    }));
}

export async function revokeUserSessionByPublicId(userId: string, publicId: string, currentToken?: string): Promise<boolean> {
  const db = await getDb();
  const rows = await db.query<any>('SELECT id FROM sessions WHERE user_id = ?', [userId]);
  for (const r of rows) {
    const computed = r.id === currentToken ? 'current' : `sess_${hashToken(r.id).slice(0, 16)}`;
    if (computed === publicId) {
      await db.run('DELETE FROM sessions WHERE id = ? AND user_id = ?', [r.id, userId]);
      return true;
    }
  }
  return false;
}

export async function revokeOtherUserSessions(userId: string, currentToken: string): Promise<number> {
  const db = await getDb();
  const result = await db.run('DELETE FROM sessions WHERE user_id = ? AND id != ?', [userId, currentToken]);
  await recordAuditLog({ userId, action: 'revoke_other_sessions', metadata: { revoked: result.changes || 0 } });
  return result.changes || 0;
}

export async function revokeAllUserSessions(userId: string): Promise<number> {
  const db = await getDb();
  const result = await db.run('DELETE FROM sessions WHERE user_id = ?', [userId]);
  await db.run('UPDATE push_devices SET is_active = 0, user_id = NULL, updated_at = ? WHERE user_id = ?', [
    new Date().toISOString(),
    userId,
  ]).catch(() => {});
  await recordAuditLog({ userId, action: 'revoke_all_sessions', metadata: { revoked: result.changes || 0 } });
  return result.changes || 0;
}

export async function updateUserPrivacySettings(userId: string, privacy: PrivacySettings): Promise<UserSessionData> {
  const db = await getDb();
  const row = await db.get<any>('SELECT * FROM users WHERE id = ?', [userId]);
  if (!row) throw { status: 404, message: 'Usuario no encontrado.' };

  let currentPrivacy: PrivacySettings = {
    privateProfile: !!row.is_private,
    whoCanMessage: 'everyone',
    whoCanComment: 'everyone',
    showActivityStatus: true,
    showFollowersList: true,
  };
  if (row.privacy_settings_json) {
    try {
      currentPrivacy = { ...currentPrivacy, ...JSON.parse(row.privacy_settings_json) };
    } catch {}
  }

  const merged: PrivacySettings = { ...currentPrivacy, ...privacy };
  const isPrivateFlag = merged.privateProfile !== undefined ? (merged.privateProfile ? 1 : 0) : row.is_private;
  const now = new Date().toISOString();

  await db.run(
    'UPDATE users SET privacy_settings_json = ?, is_private = ?, updated_at = ? WHERE id = ?',
    [JSON.stringify(merged), isPrivateFlag, now, userId]
  );
  await recordAuditLog({ userId, action: 'privacy_updated' });

  const updated = await db.get<any>('SELECT * FROM users WHERE id = ?', [userId]);
  return mapRowToUserSessionData(updated);
}

export async function updateUserPreferences(userId: string, prefs: UserPreferences): Promise<UserSessionData> {
  const db = await getDb();
  const row = await db.get<any>('SELECT * FROM users WHERE id = ?', [userId]);
  if (!row) throw { status: 404, message: 'Usuario no encontrado.' };

  let currentPrefs: UserPreferences = {};
  if (row.preferences_json) {
    try {
      currentPrefs = JSON.parse(row.preferences_json);
    } catch {}
  }

  const merged: UserPreferences = {
    ...currentPrefs,
    ...prefs,
  };
  const now = new Date().toISOString();

  await db.run(
    'UPDATE users SET preferences_json = ?, is_private = ?, updated_at = ? WHERE id = ?',
    [JSON.stringify(merged), merged.privateProfile ? 1 : row.is_private, now, userId]
  );

  const updated = await db.get<any>('SELECT * FROM users WHERE id = ?', [userId]);
  return mapRowToUserSessionData(updated);
}

export async function changeUserPassword(
  userId: string,
  currentPassword: string,
  newPassword: string,
  currentSessionToken?: string
): Promise<void> {
  const db = await getDb();
  if (!newPassword || newPassword.length < 8) {
    throw { status: 400, message: 'La nueva contraseña debe tener al menos 8 caracteres.' };
  }
  const row = await db.get<any>('SELECT * FROM users WHERE id = ?', [userId]);
  if (!row) throw { status: 404, message: 'Usuario no encontrado.' };

  if (row.auth_provider === 'email') {
    const valid = await bcrypt.compare(currentPassword || '', row.password_hash);
    if (!valid) {
      throw { status: 401, message: 'La contraseña actual no es correcta.' };
    }
  } else if (currentPassword) {
    const valid = await bcrypt.compare(currentPassword, row.password_hash);
    if (!valid) {
      throw { status: 401, message: 'La contraseña actual no es correcta.' };
    }
  }

  const nextHash = await bcrypt.hash(newPassword, 12);
  await db.run('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?', [nextHash, new Date().toISOString(), userId]);
  // Por seguridad, revocar sesiones activas en otros dispositivos al cambiar contraseña
  if (currentSessionToken) {
    await db.run('DELETE FROM sessions WHERE user_id = ? AND id != ?', [userId, currentSessionToken]);
  } else {
    await db.run('DELETE FROM sessions WHERE user_id = ?', [userId]);
  }
  await recordAuditLog({ userId, action: 'password_changed' });
}

export async function createEmailVerification(userId: string, email: string): Promise<{ code: string; rawToken: string }> {
  const db = await getDb();
  const code = String(crypto.randomInt(100000, 999999));
  const rawToken = crypto.randomBytes(24).toString('hex');
  const id = `ev_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000);

  await db.run('DELETE FROM email_verification_tokens WHERE user_id = ? AND used_at IS NULL', [userId]);
  await db.run(
    `INSERT INTO email_verification_tokens (id, user_id, email, token_hash, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [id, userId, email.toLowerCase(), hashToken(`${rawToken}|${code}`), expiresAt.toISOString(), now.toISOString()]
  );

  // Guardar hash independiente para poder validar tanto por enlace (?token=) como por código de 6 dígitos
  await db.run(
    `INSERT INTO email_verification_tokens (id, user_id, email, token_hash, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [`${id}_c`, userId, email.toLowerCase(), hashToken(code), expiresAt.toISOString(), now.toISOString()]
  );
  await db.run(
    `INSERT INTO email_verification_tokens (id, user_id, email, token_hash, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [`${id}_t`, userId, email.toLowerCase(), hashToken(rawToken), expiresAt.toISOString(), now.toISOString()]
  );

  return { code, rawToken };
}

export async function confirmEmailVerification(tokenOrCode: string, userId?: string): Promise<UserSessionData> {
  const db = await getDb();
  const clean = (tokenOrCode || '').trim();
  if (!clean) throw { status: 400, message: 'Código o token de verificación requerido.' };

  const tokenHash = hashToken(clean);
  const now = new Date();

  const row = userId
    ? await db.get<any>(
        'SELECT * FROM email_verification_tokens WHERE token_hash = ? AND user_id = ? AND used_at IS NULL',
        [tokenHash, userId]
      )
    : await db.get<any>(
        'SELECT * FROM email_verification_tokens WHERE token_hash = ? AND used_at IS NULL',
        [tokenHash]
      );

  if (!row || new Date(row.expires_at) <= now) {
    throw { status: 400, message: 'El código o enlace de verificación es inválido o ha expirado.' };
  }

  const nowIso = now.toISOString();
  await db.run('UPDATE email_verification_tokens SET used_at = ? WHERE user_id = ?', [nowIso, row.user_id]);
  await db.run('UPDATE users SET email_verified = 1, updated_at = ? WHERE id = ?', [nowIso, row.user_id]);

  const userRow = await db.get<any>('SELECT * FROM users WHERE id = ?', [row.user_id]);
  if (!userRow) throw { status: 404, message: 'Usuario no encontrado.' };
  return mapRowToUserSessionData(userRow);
}

export async function createPasswordReset(email: string): Promise<{ code: string; rawToken: string; user: { id: string; name: string; email: string } } | null> {
  const db = await getDb();
  const cleanEmail = (email || '').trim().toLowerCase();
  if (!cleanEmail) return null;

  const userRow = await db.get<any>('SELECT id, name, email FROM users WHERE LOWER(email) = ?', [cleanEmail]);
  if (!userRow) return null;

  const code = String(crypto.randomInt(100000, 999999));
  const rawToken = crypto.randomBytes(24).toString('hex');
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 30 * 60 * 1000);
  const baseId = `pr_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

  await db.run('DELETE FROM password_reset_tokens WHERE user_id = ? AND used_at IS NULL', [userRow.id]);
  await db.run(
    `INSERT INTO password_reset_tokens (id, user_id, email, token_hash, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [`${baseId}_c`, userRow.id, userRow.email.toLowerCase(), hashToken(code), expiresAt.toISOString(), now.toISOString()]
  );
  await db.run(
    `INSERT INTO password_reset_tokens (id, user_id, email, token_hash, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [`${baseId}_t`, userRow.id, userRow.email.toLowerCase(), hashToken(rawToken), expiresAt.toISOString(), now.toISOString()]
  );

  return {
    code,
    rawToken,
    user: { id: userRow.id, name: userRow.name, email: userRow.email },
  };
}

export async function confirmPasswordReset(params: {
  email?: string;
  tokenOrCode: string;
  newPassword: string;
}): Promise<void> {
  const db = await getDb();
  const clean = (params.tokenOrCode || '').trim();
  if (!clean) throw { status: 400, message: 'Código o enlace de recuperación requerido.' };
  if (!params.newPassword || params.newPassword.length < 8) {
    throw { status: 400, message: 'La nueva contraseña debe tener al menos 8 caracteres.' };
  }

  const tokenHash = hashToken(clean);
  const now = new Date();
  const row = params.email
    ? await db.get<any>(
        'SELECT * FROM password_reset_tokens WHERE token_hash = ? AND LOWER(email) = ? AND used_at IS NULL',
        [tokenHash, params.email.trim().toLowerCase()]
      )
    : await db.get<any>(
        'SELECT * FROM password_reset_tokens WHERE token_hash = ? AND used_at IS NULL',
        [tokenHash]
      );

  if (!row || new Date(row.expires_at) <= now) {
    throw { status: 400, message: 'El código o enlace de recuperación es inválido o ha expirado.' };
  }

  const nextHash = await bcrypt.hash(params.newPassword, 12);
  const nowIso = now.toISOString();
  await db.run('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?', [nextHash, nowIso, row.user_id]);
  await db.run('UPDATE password_reset_tokens SET used_at = ? WHERE user_id = ?', [nowIso, row.user_id]);
  // Invalidar sesiones previas por seguridad tras restablecer contraseña
  await db.run('DELETE FROM sessions WHERE user_id = ?', [row.user_id]);
}

export async function deleteUserAccount(userId: string): Promise<void> {
  const db = await getDb();
  const safeDel = async (sql: string, params: any[]) => {
    try {
      await db.run(sql, params);
    } catch {}
  };

  const nowIso = new Date().toISOString();
  await safeDel('DELETE FROM sessions WHERE user_id = ?', [userId]);
  await safeDel('UPDATE push_devices SET is_active = 0, user_id = NULL, updated_at = ? WHERE user_id = ?', [nowIso, userId]);
  await safeDel('UPDATE media_assets SET is_deleted = 1, deleted_at = ? WHERE owner_id = ?', [nowIso, userId]);
  await safeDel('DELETE FROM webauthn_credentials WHERE user_id = ?', [userId]);
  await safeDel('DELETE FROM email_verification_tokens WHERE user_id = ?', [userId]);
  await safeDel('DELETE FROM password_reset_tokens WHERE user_id = ?', [userId]);
  await safeDel('DELETE FROM user_workspace_items WHERE user_id = ?', [userId]);
  await safeDel('DELETE FROM follows WHERE follower_id = ? OR following_id = ?', [userId, userId]);
  await safeDel('DELETE FROM post_likes WHERE user_id = ?', [userId]);
  await safeDel('DELETE FROM story_likes WHERE user_id = ?', [userId]);
  await safeDel('DELETE FROM story_views WHERE viewer_id = ?', [userId]);
  await safeDel('DELETE FROM saved_posts WHERE user_id = ?', [userId]);
  await safeDel('DELETE FROM stories WHERE user_id = ?', [userId]);
  await safeDel('DELETE FROM profile_highlights WHERE user_id = ?', [userId]);
  await safeDel('DELETE FROM notifications WHERE user_id = ? OR actor_id = ?', [userId, userId]);
  await safeDel('DELETE FROM videos WHERE tarotista_id = ?', [userId]);
  await safeDel('DELETE FROM tarotista_profiles WHERE user_id = ?', [userId]);
  // Conservar registros contables (ledger / coin_orders) anonimizados por obligaciones legales y fiscales
  await recordAuditLog({ userId: null, action: 'account_deleted', targetType: 'user', targetId: userId });
  await safeDel('DELETE FROM users WHERE id = ?', [userId]);
}
