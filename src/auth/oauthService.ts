import crypto from 'crypto';
import { createRemoteJWKSet, jwtVerify, SignJWT, importPKCS8 } from 'jose';
import { getDb } from '../db/database';

const GOOGLE_JWKS = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
const APPLE_JWKS = createRemoteJWKSet(new URL('https://appleid.apple.com/auth/keys'));

export function getOAuthConfigStatus() {
  const googleClientId = process.env.GOOGLE_CLIENT_ID || '';
  const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET || '';
  const appleClientId = process.env.APPLE_CLIENT_ID || '';
  const appleBundleId = process.env.APPLE_BUNDLE_ID || 'com.kabaly.app';
  const appleTeamId = process.env.APPLE_TEAM_ID || '';
  const appleKeyId = process.env.APPLE_KEY_ID || '';
  const applePrivateKey = process.env.APPLE_PRIVATE_KEY || '';

  return {
    googleConfigured: Boolean(googleClientId && !googleClientId.includes('TU_') && googleClientSecret && !googleClientSecret.includes('TU_')),
    googleClientId: googleClientId && !googleClientId.includes('TU_') ? googleClientId : undefined,
    appleConfigured: Boolean(
      appleClientId && !appleClientId.includes('TU_') &&
      appleTeamId && !appleTeamId.includes('TU_') &&
      appleKeyId && !appleKeyId.includes('TU_') &&
      applePrivateKey && !applePrivateKey.includes('TU_')
    ),
    appleClientId: appleClientId && !appleClientId.includes('TU_') ? appleClientId : undefined,
    appleBundleId,
  };
}

export async function createOAuthState(provider: 'google' | 'apple', platform = 'web', redirectTo = '/') {
  const db = await getDb();
  const state = crypto.randomBytes(24).toString('hex');
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 15 * 60 * 1000);

  await db.run(
    `INSERT INTO oauth_states (state, provider, code_verifier, redirect_to, platform, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [state, provider, codeVerifier, redirectTo, platform, expiresAt.toISOString(), now.toISOString()]
  );

  return { state, codeVerifier };
}

export async function consumeOAuthState(state: string, provider: 'google' | 'apple') {
  const db = await getDb();
  const row = await db.get<any>(
    'SELECT * FROM oauth_states WHERE state = ? AND provider = ?',
    [state, provider]
  );
  if (!row) {
    throw { status: 400, message: 'Estado OAuth inválido o expirado. Inténtalo de nuevo.' };
  }
  await db.run('DELETE FROM oauth_states WHERE state = ?', [state]);
  if (new Date(row.expires_at) <= new Date()) {
    throw { status: 400, message: 'La solicitud de inicio de sesión ha caducado. Inténtalo de nuevo.' };
  }
  return row;
}

export async function buildGoogleAuthUrl(baseUrl: string, platform = 'web') {
  const cfg = getOAuthConfigStatus();
  if (!cfg.googleConfigured || !cfg.googleClientId) {
    throw {
      status: 503,
      message: 'Google OAuth no está configurado en el servidor todavía. Configura GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET.',
    };
  }
  const { state, codeVerifier } = await createOAuthState('google', platform);
  const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
  const redirectUri = process.env.GOOGLE_REDIRECT_URI || `${baseUrl}/api/auth/google/callback`;

  const params = new URLSearchParams({
    client_id: cfg.googleClientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    access_type: 'offline',
    prompt: 'select_account',
  });

  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export async function verifyGoogleIdToken(idToken: string) {
  const googleClientId = process.env.GOOGLE_CLIENT_ID;
  if (!googleClientId || googleClientId.includes('TU_')) {
    throw { status: 503, message: 'GOOGLE_CLIENT_ID no está configurado en el servidor.' };
  }
  const { payload } = await jwtVerify(idToken, GOOGLE_JWKS, {
    issuer: ['https://accounts.google.com', 'accounts.google.com'],
    audience: googleClientId,
  });

  if (!payload.sub || !payload.email) {
    throw { status: 401, message: 'Token de Google inválido o sin correo electrónico.' };
  }

  return {
    sub: String(payload.sub),
    email: String(payload.email).toLowerCase(),
    emailVerified: Boolean(payload.email_verified),
    name: String(payload.given_name || payload.name || 'Usuario Google'),
    lastName: payload.family_name ? String(payload.family_name) : undefined,
    avatar: payload.picture ? String(payload.picture) : undefined,
  };
}

export async function exchangeGoogleCode(code: string, state: string, baseUrl: string) {
  const stateRow = await consumeOAuthState(state, 'google');
  const clientId = process.env.GOOGLE_CLIENT_ID || '';
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET || '';
  const redirectUri = process.env.GOOGLE_REDIRECT_URI || `${baseUrl}/api/auth/google/callback`;

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
      code_verifier: stateRow.code_verifier || '',
    }),
  });

  const tokenData: any = await tokenRes.json();
  if (!tokenRes.ok || !tokenData.id_token) {
    throw { status: 401, message: tokenData.error_description || 'No se pudo validar el acceso con Google.' };
  }

  const profile = await verifyGoogleIdToken(tokenData.id_token);
  return { profile, platform: stateRow.platform || 'web' };
}

async function generateAppleClientSecret(): Promise<string> {
  const teamId = process.env.APPLE_TEAM_ID || '';
  const clientId = process.env.APPLE_CLIENT_ID || '';
  const keyId = process.env.APPLE_KEY_ID || '';
  const rawPrivateKey = (process.env.APPLE_PRIVATE_KEY || '').replace(/\\n/g, '\n');

  if (!teamId || !clientId || !keyId || !rawPrivateKey) {
    throw { status: 503, message: 'Sign in with Apple no está configurado completamente en el servidor.' };
  }

  const privateKey = await importPKCS8(rawPrivateKey, 'ES256');
  return new SignJWT({})
    .setProtectedHeader({ alg: 'ES256', kid: keyId })
    .setIssuer(teamId)
    .setSubject(clientId)
    .setAudience('https://appleid.apple.com')
    .setIssuedAt()
    .setExpirationTime('10m')
    .sign(privateKey);
}

export async function buildAppleAuthUrl(baseUrl: string, platform = 'web') {
  const cfg = getOAuthConfigStatus();
  if (!cfg.appleConfigured || !cfg.appleClientId) {
    throw {
      status: 503,
      message: 'Sign in with Apple no está configurado en el servidor todavía. Configura APPLE_CLIENT_ID, APPLE_TEAM_ID, APPLE_KEY_ID y APPLE_PRIVATE_KEY.',
    };
  }
  const { state } = await createOAuthState('apple', platform);
  const redirectUri = process.env.APPLE_REDIRECT_URI || `${baseUrl}/api/auth/apple/callback`;

  const params = new URLSearchParams({
    client_id: cfg.appleClientId,
    redirect_uri: redirectUri,
    response_type: 'code id_token',
    response_mode: 'form_post',
    scope: 'name email',
    state,
  });

  return `https://appleid.apple.com/auth/authorize?${params.toString()}`;
}

export async function verifyAppleIdentityToken(
  identityToken: string,
  userInfo?: { firstName?: string; lastName?: string; email?: string }
) {
  const allowedAudiences = [
    process.env.APPLE_CLIENT_ID,
    process.env.APPLE_BUNDLE_ID || 'com.kabaly.app',
  ].filter((v): v is string => Boolean(v && !v.includes('TU_')));

  if (allowedAudiences.length === 0) {
    throw { status: 503, message: 'APPLE_CLIENT_ID o APPLE_BUNDLE_ID no está configurado en el servidor.' };
  }

  const { payload } = await jwtVerify(identityToken, APPLE_JWKS, {
    issuer: 'https://appleid.apple.com',
    audience: allowedAudiences,
  });

  if (!payload.sub) {
    throw { status: 401, message: 'Token de Apple inválido.' };
  }

  const email = (payload.email ? String(payload.email) : userInfo?.email || '').toLowerCase();
  const isPrivateRelay = email.endsWith('@privaterelay.appleid.com') || payload.is_private_email === true || payload.is_private_email === 'true';

  return {
    sub: String(payload.sub),
    email,
    emailVerified: payload.email_verified === true || payload.email_verified === 'true',
    isPrivateRelay,
    name: userInfo?.firstName || undefined,
    lastName: userInfo?.lastName || undefined,
  };
}

export async function exchangeAppleCode(
  code: string,
  state: string,
  baseUrl: string,
  rawUserJson?: string
) {
  const stateRow = await consumeOAuthState(state, 'apple');
  const clientId = process.env.APPLE_CLIENT_ID || '';
  const redirectUri = process.env.APPLE_REDIRECT_URI || `${baseUrl}/api/auth/apple/callback`;
  const clientSecret = await generateAppleClientSecret();

  const tokenRes = await fetch('https://appleid.apple.com/auth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      code,
      grant_type: 'authorization_code',
      redirect_uri: redirectUri,
    }),
  });

  const tokenData: any = await tokenRes.json();
  if (!tokenRes.ok || !tokenData.id_token) {
    throw { status: 401, message: tokenData.error_description || tokenData.error || 'No se pudo validar el acceso con Apple.' };
  }

  let parsedUser: { firstName?: string; lastName?: string; email?: string } | undefined;
  if (rawUserJson) {
    try {
      const u = JSON.parse(rawUserJson);
      parsedUser = {
        firstName: u?.name?.firstName,
        lastName: u?.name?.lastName,
        email: u?.email,
      };
    } catch {}
  }

  const profile = await verifyAppleIdentityToken(tokenData.id_token, parsedUser);
  return { profile, platform: stateRow.platform || 'web' };
}
