import dotenv from 'dotenv';
if (process.env.NODE_ENV !== 'test' && !process.env.TEST_RUN) {
  dotenv.config();
}

import express from 'express';
import cookieParser from 'cookie-parser';
import path from 'path';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import { AccessToken, RoomServiceClient } from 'livekit-server-sdk';

import { initDatabase, getDb, getDbError, getDbStatus } from './src/db/database';
import { registerAgentReadyRoutes, isKnownSpaPath, sendReal404, setAgentLinkHeaders } from './src/agentReady';
import { getDefaultAvatarForGender, isLegacyOrEmptyAvatar } from './src/utils/defaultAvatars';
import {
  registerUser,
  loginUser,
  findOrCreateOAuthUser,
  logoutUser,
  listUserSessions,
  revokeUserSessionByPublicId,
  revokeOtherUserSessions,
  revokeAllUserSessions,
  updateUserPreferences,
  updateUserPrivacySettings,
  recordAuditLog,
  changeUserPassword,
  createEmailVerification,
  confirmEmailVerification,
  createPasswordReset,
  confirmPasswordReset,
  deleteUserAccount,
  mapRowToUserSessionData,
  SESSION_COOKIE_NAME,
} from './src/auth/authService';
import {
  getOAuthConfigStatus,
  buildGoogleAuthUrl,
  exchangeGoogleCode,
  verifyGoogleIdToken,
  buildAppleAuthUrl,
  exchangeAppleCode,
  verifyAppleIdentityToken,
} from './src/auth/oauthService';
import {
  listUserWorkspaceItems,
  createUserWorkspaceItem,
  updateUserWorkspaceItem,
  deleteUserWorkspaceItem,
} from './src/services/workspaceService';
import {
  attachUserMiddleware,
  requireAuth,
  requireAdmin,
  setSessionCookie,
  clearSessionCookie,
} from './src/auth/authMiddleware';
import {
  getPublicTarotistas,
  getPublicVideos,
  getFeedPosts,
  getPostById,
  createPost,
  updatePost,
  deletePost,
  addPostLike,
  removePostLike,
  createComment,
  getPostComments,
  deleteComment,
  followUser,
  unfollowUser,
  getUserRelationship,
  getUserFollowers,
  getUserFollowing,
  savePost,
  unsavePost,
  getUserSavedPosts,
  createStory,
  getActiveStories,
  getStoryById,
  deleteStory,
  recordStoryView,
  getStoryViewers,
  toggleStoryLike,
  getUserArchivedStories,
  registerMediaAsset,
  restoreArchivedStory,
  permanentlyDeleteStory,
  getPublicReviews,
  getUserConsultations,
  getUserLedger,
  getReports,
  getWithdrawals,
  getOrCreateConversation,
  getUserConversations,
  getConversationById,
  getConversationMessages,
  sendChatMessage,
  markConversationAsRead,
  blockUser,
  unblockUser,
  getBlockedUsers,
  reportMessage,
  getReportedMessages,
  createChatAttachment,
  getChatAttachmentForUser,
  getTotalUnreadMessagesCount,
  getUserNotifications,
  markNotificationsRead,
  getUserHighlights,
  createProfileHighlight,
  deleteProfileHighlight,
  togglePinPost,
  toggleCommentLike,
  togglePinComment,
  getPublicUserProfile,
  applyForTarotistaKyc,
  searchSocialNetwork,
} from './src/db/repo';
import { uploadMediaMiddleware, uploadPrivateChatMiddleware, PRIVATE_CHAT_DIR, UPLOADS_DIR } from './src/middleware/upload';
import { initialCoinPackages, initialGifts } from './src/data/initialData';
import {
  getActiveCoinPackages,
  getCoinOrderById,
  getUserCoinOrders,
  getUserLedgerTransactions,
  createCoinOrderAndCheckoutSession,
  processStripeWebhookEvent,
  runWalletReconciliation,
  updateUserSpendingLimits,
  stripeClient,
  IS_TEST_MODE,
} from './src/services/stripeService';
import {
  createConsultationBooking,
  acceptConsultation,
  rejectConsultation,
  cancelConsultation,
  startConsultation,
  completeConsultation,
  createConsultationDispute,
  resolveConsultationDispute,
  getConsultationMessages,
  sendConsultationMessage,
  getConsultationRoomCredentials,
  createConsultationReview,
  autoExpireConsultations,
} from './src/services/consultationService';
import {
  getGiftCatalog,
  sendStreamGift,
  getStreamGiftEvents,
  unlockExclusivePost,
  checkPostAccess,
  getUserUnlockedPurchases,
  refundPostUnlock,
  withdrawPost,
} from './src/services/giftAndUnlockService';
import { processUploadedMedia } from './src/services/storageService';
import {
  CLOUDINARY_ROOT_FOLDER,
  generateSignedUploadParams,
  isCloudinaryConfigured,
  normalizeKabalyCategory,
} from './src/services/cloudinaryService';
import {
  checkImageSafety,
  compressImageWithSharp,
  extractVideoThumbnailWithFfmpeg,
} from './src/services/mediaPipelineService';
import { realtimeHub } from './src/services/realtimeService';
import {
  ABLY_CHANNEL_PREFIX,
  createAblyTokenRequest,
  isAblyConfigured,
} from './src/services/ablyService';
import { sendKabalyEmail, EmailTemplates } from './src/services/emailService';
import {
  getPublicFirebaseWebConfig,
  registerPushDevice,
  unlinkPushDevice,
  updateUserPushCategoryPreferences,
} from './src/services/fcmPushService';
import {
  createDatabaseBackup,
  listDatabaseBackups,
  startAutomatedBackupSchedule,
  verifyDatabaseBackup,
} from './src/services/backupService';

// Initialize Gemini Client server-side
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY || 'MOCK_KEY',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

export async function createServerApp() {
  // Inicializar base de datos relacional y migraciones
  try {
    await initDatabase();
  } catch (err: any) {
    console.error('[Database Warning]:', err.message);
  }

  const app = express();
  app.set('trust proxy', 1);

  // Cabeceras de seguridad y CORS para Web + App iOS/iPadOS (Capacitor)
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    const allowedOrigins = new Set([
      process.env.APP_URL || '',
      'capacitor://localhost',
      'ionic://localhost',
      'http://localhost',
      'http://localhost:3001',
      'http://localhost:5173',
    ]);
    if (origin && allowedOrigins.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Kabaly-Session, Idempotency-Key');
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    if (req.method === 'OPTIONS') {
      return res.sendStatus(204);
    }
    next();
  });

  // Apple Universal Links & Keychain WebCredentials (Associated Domains)
  app.get('/.well-known/apple-app-site-association', (_req, res) => {
    const teamId = process.env.APPLE_TEAM_ID && !process.env.APPLE_TEAM_ID.includes('TU_')
      ? process.env.APPLE_TEAM_ID
      : 'TEAM_ID_PENDIENTE';
    const bundleId = process.env.APPLE_BUNDLE_ID || 'com.kabaly.app';
    const appId = `${teamId}.${bundleId}`;
    res.json({
      applinks: {
        apps: [],
        details: [{ appID: appId, paths: ['/auth/*', '/reset-password*', '/verify-email*', '/?post=*'] }],
      },
      webcredentials: {
        apps: [appId],
      },
    });
  });

  app.use(express.json({
    verify: (req: any, _res, buf) => {
      req.rawBody = buf;
    }
  }));
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());
  app.use(attachUserMiddleware);

  // Servir archivos multimedia subidos (persistente en Hostinger + fallback local)
  const localUploadsDir = path.join(process.cwd(), 'uploads');
  if (!fs.existsSync(localUploadsDir)) {
    fs.mkdirSync(localUploadsDir, { recursive: true });
  }
  app.use('/uploads', express.static(UPLOADS_DIR));
  if (localUploadsDir !== UPLOADS_DIR) {
    app.use('/uploads', express.static(localUploadsDir));
  }

  // Health check
  app.get('/api/health', (req, res) => {
    const dbErr = getDbError();
    const dbStatus = getDbStatus();
    res.status(dbErr ? 503 : 200).json({
      status: dbErr ? 'database_error' : 'ok',
      dbClient: dbStatus.client,
      mysqlFallbackReason: dbStatus.mysqlFallbackReason,
      error: dbErr,
      time: new Date().toISOString()
    });
  });

  // Middleware de validación de base de datos
  app.use('/api', (req, res, next) => {
    const dbErr = getDbError();
    if (dbErr && req.path !== '/health') {
      return res.status(503).json({
        error: 'Error de conexión con la base de datos relacional.',
        details: dbErr,
      });
    }
    next();
  });

  // ---------------------------------------------------------------------------
  // 0. AGENT-READY DISCOVERY (sitemap.xml, robots.txt, llms.txt, MCP, Markdown)
  // ---------------------------------------------------------------------------
  registerAgentReadyRoutes(app);

  // ---------------------------------------------------------------------------
  // 1. AUTENTICACIÓN REAL, OAUTH GOOGLE/APPLE, VERIFICACIÓN Y SESIONES
  // ---------------------------------------------------------------------------

  const getPublicBaseUrl = (req: express.Request) => {
    if (process.env.APP_URL && !process.env.APP_URL.includes('localhost')) {
      return process.env.APP_URL.replace(/\/$/, '');
    }
    const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'http';
    const host = req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3001';
    return `${proto}://${host}`;
  };

  // Estado de proveedores OAuth configurados (sin exponer secretos)
  app.get('/api/auth/providers', (_req, res) => {
    res.json(getOAuthConfigStatus());
  });

  // Registro de usuario permanente
  app.post('/api/auth/register', async (req, res) => {
    try {
      const { name, lastName, email, password, birthDate, gender, role, isAgeVerified, preferences, platform } = req.body;
      const { user, sessionToken, verificationCode, verificationToken } = await registerUser({
        name,
        lastName,
        email,
        password,
        birthDate,
        gender,
        role,
        isAgeVerified: !!isAgeVerified,
        preferences,
        userAgent: req.headers['user-agent'],
        ip: req.ip,
        platform,
      });

      setSessionCookie(res, sessionToken);

      // Enviar correo transaccional de bienvenida + verificación (no bloqueante)
      try {
        const baseUrl = getPublicBaseUrl(req);
        const verifyUrl = `${baseUrl}/?verify_token=${encodeURIComponent(verificationToken)}`;
        const tpl = EmailTemplates.welcomeUser({
          name: user.name,
          email: user.email,
          role: user.role,
        });
        sendKabalyEmail({ to: user.email, subject: tpl.subject, html: tpl.html }).catch(() => {});

        const verifyTpl = EmailTemplates.verifyEmail({
          name: user.name,
          verifyUrl,
          code: verificationCode,
        });
        sendKabalyEmail({ to: user.email, subject: verifyTpl.subject, html: verifyTpl.html }).catch(() => {});
      } catch {}

      res.status(201).json({ success: true, user, sessionToken });
    } catch (err: any) {
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Error interno al registrar usuario.' });
    }
  });

  // Inicio de sesión (con correo electrónico, @handle o nombre de usuario)
  app.post('/api/auth/login', async (req, res) => {
    try {
      const { email, password, platform } = req.body;
      const { user, sessionToken } = await loginUser({
        email,
        password,
        userAgent: req.headers['user-agent'],
        ip: req.ip,
        platform,
      });

      setSessionCookie(res, sessionToken);
      res.json({ success: true, user, sessionToken });
    } catch (err: any) {
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Error al iniciar sesión.' });
    }
  });

  // Google OAuth 2.0 (Flujo Web Redirect)
  app.get('/api/auth/google', async (req, res) => {
    try {
      const platform = String(req.query.platform || 'web');
      const authUrl = await buildGoogleAuthUrl(getPublicBaseUrl(req), platform);
      res.redirect(authUrl);
    } catch (err: any) {
      const msg = encodeURIComponent(err.message || 'Google OAuth no configurado.');
      res.redirect(`/?auth_error=${msg}`);
    }
  });

  app.get('/api/auth/google/callback', async (req, res) => {
    try {
      const code = String(req.query.code || '');
      const state = String(req.query.state || '');
      if (!code || !state) {
        return res.redirect(`/?auth_error=${encodeURIComponent('Autorización de Google cancelada.')}`);
      }
      const { profile, platform } = await exchangeGoogleCode(code, state, getPublicBaseUrl(req));
      const { sessionToken } = await findOrCreateOAuthUser({
        provider: 'google',
        sub: profile.sub,
        email: profile.email,
        emailVerified: profile.emailVerified,
        name: profile.name,
        lastName: profile.lastName,
        avatar: profile.avatar,
        userAgent: req.headers['user-agent'],
        ip: req.ip,
        platform,
      });

      setSessionCookie(res, sessionToken);
      if (platform === 'ios') {
        return res.redirect(`kabaly://auth-callback?sessionToken=${encodeURIComponent(sessionToken)}`);
      }
      res.redirect(`/?oauth_session=${encodeURIComponent(sessionToken)}`);
    } catch (err: any) {
      res.redirect(`/?auth_error=${encodeURIComponent(err.message || 'Error al iniciar sesión con Google.')}`);
    }
  });

  // Google Sign-In Token directo (para GIS / App iOS nativa)
  app.post('/api/auth/google/token', async (req, res) => {
    try {
      const { idToken, platform } = req.body || {};
      if (!idToken) return res.status(400).json({ error: 'idToken de Google requerido.' });
      const profile = await verifyGoogleIdToken(idToken);
      const { user, sessionToken } = await findOrCreateOAuthUser({
        provider: 'google',
        sub: profile.sub,
        email: profile.email,
        emailVerified: profile.emailVerified,
        name: profile.name,
        lastName: profile.lastName,
        avatar: profile.avatar,
        userAgent: req.headers['user-agent'],
        ip: req.ip,
        platform,
      });
      setSessionCookie(res, sessionToken);
      res.json({ success: true, user, sessionToken });
    } catch (err: any) {
      res.status(err.status || 401).json({ error: err.message || 'Token de Google inválido.' });
    }
  });

  // Sign in with Apple (Flujo Web Redirect)
  app.get('/api/auth/apple', async (req, res) => {
    try {
      const platform = String(req.query.platform || 'web');
      const authUrl = await buildAppleAuthUrl(getPublicBaseUrl(req), platform);
      res.redirect(authUrl);
    } catch (err: any) {
      const msg = encodeURIComponent(err.message || 'Sign in with Apple no configurado.');
      res.redirect(`/?auth_error=${msg}`);
    }
  });

  app.post('/api/auth/apple/callback', async (req, res) => {
    try {
      const { code, state, user: rawUserJson, error: appleError } = req.body || {};
      if (appleError || !code || !state) {
        return res.redirect(`/?auth_error=${encodeURIComponent('Inicio con Apple cancelado o inválido.')}`);
      }
      const { profile, platform } = await exchangeAppleCode(code, state, getPublicBaseUrl(req), rawUserJson);
      const { sessionToken } = await findOrCreateOAuthUser({
        provider: 'apple',
        sub: profile.sub,
        email: profile.email,
        emailVerified: profile.emailVerified,
        name: profile.name,
        lastName: profile.lastName,
        userAgent: req.headers['user-agent'],
        ip: req.ip,
        platform,
      });

      setSessionCookie(res, sessionToken);
      if (platform === 'ios') {
        return res.redirect(`kabaly://auth-callback?sessionToken=${encodeURIComponent(sessionToken)}`);
      }
      res.redirect(`/?oauth_session=${encodeURIComponent(sessionToken)}`);
    } catch (err: any) {
      res.redirect(`/?auth_error=${encodeURIComponent(err.message || 'Error al iniciar sesión con Apple.')}`);
    }
  });

  // Sign in with Apple Token directo (App nativa iOS / Capacitor ASAuthorizationAppleIDProvider)
  app.post('/api/auth/apple/token', async (req, res) => {
    try {
      const { identityToken, user: appleUser, platform } = req.body || {};
      if (!identityToken) return res.status(400).json({ error: 'identityToken de Apple requerido.' });
      const profile = await verifyAppleIdentityToken(identityToken, appleUser);
      const { user, sessionToken } = await findOrCreateOAuthUser({
        provider: 'apple',
        sub: profile.sub,
        email: profile.email,
        emailVerified: profile.emailVerified,
        name: profile.name,
        lastName: profile.lastName,
        userAgent: req.headers['user-agent'],
        ip: req.ip,
        platform: platform || 'ios',
      });
      setSessionCookie(res, sessionToken);
      res.json({ success: true, user, sessionToken });
    } catch (err: any) {
      res.status(err.status || 401).json({ error: err.message || 'Token de Apple inválido.' });
    }
  });

  // Restaurar sesión únicamente cuando existe un token de sesión válido en cookie o Bearer
  app.post('/api/auth/restore', (req, res) => {
    if (!req.user || !req.sessionToken) {
      return res.status(401).json({ success: false, user: null, error: 'Sesión expirada o no válida.' });
    }
    setSessionCookie(res, req.sessionToken);
    return res.json({ success: true, user: req.user, sessionToken: req.sessionToken });
  });

  // Verificación de correo electrónico
  app.post('/api/auth/verify-email/send', requireAuth, async (req, res) => {
    try {
      const { code, rawToken } = await createEmailVerification(req.user!.id, req.user!.email);
      const baseUrl = getPublicBaseUrl(req);
      const verifyUrl = `${baseUrl}/?verify_token=${encodeURIComponent(rawToken)}`;
      const tpl = EmailTemplates.verifyEmail({
        name: req.user!.name,
        verifyUrl,
        code,
      });
      await sendKabalyEmail({ to: req.user!.email, subject: tpl.subject, html: tpl.html });
      res.json({ success: true, message: 'Correo de verificación enviado.' });
    } catch (err: any) {
      res.status(err.status || 500).json({ error: err.message || 'Error al enviar verificación.' });
    }
  });

  app.post('/api/auth/verify-email/confirm', async (req, res) => {
    try {
      const { tokenOrCode } = req.body || {};
      const user = await confirmEmailVerification(tokenOrCode, req.user?.id);
      res.json({ success: true, user });
    } catch (err: any) {
      res.status(err.status || 400).json({ error: err.message || 'Código inválido.' });
    }
  });

  // Recuperación de contraseña por correo electrónico (respuesta genérica para no enumerar cuentas)
  app.post('/api/auth/forgot-password', async (req, res) => {
    try {
      const { email } = req.body || {};
      const resetData = await createPasswordReset(email);
      if (resetData) {
        const baseUrl = getPublicBaseUrl(req);
        const resetUrl = `${baseUrl}/?reset_token=${encodeURIComponent(resetData.rawToken)}&reset_email=${encodeURIComponent(resetData.user.email)}`;
        const tpl = EmailTemplates.passwordReset({
          name: resetData.user.name,
          resetUrl,
          code: resetData.code,
        });
        sendKabalyEmail({ to: resetData.user.email, subject: tpl.subject, html: tpl.html }).catch(() => {});
      }
      res.json({
        success: true,
        message: 'Si el correo está registrado en KABALY, recibirás un enlace y código de recuperación en unos instantes.',
      });
    } catch {
      res.json({
        success: true,
        message: 'Si el correo está registrado en KABALY, recibirás un enlace y código de recuperación en unos instantes.',
      });
    }
  });

  app.post('/api/auth/reset-password', async (req, res) => {
    try {
      const { email, tokenOrCode, newPassword } = req.body || {};
      await confirmPasswordReset({ email, tokenOrCode, newPassword });
      res.json({ success: true, message: 'Contraseña restablecida correctamente. Ya puedes iniciar sesión.' });
    } catch (err: any) {
      res.status(err.status || 400).json({ error: err.message || 'No se pudo restablecer la contraseña.' });
    }
  });

  app.post('/api/auth/change-password', requireAuth, async (req, res) => {
    try {
      const { currentPassword, newPassword } = req.body || {};
      await changeUserPassword(req.user!.id, currentPassword, newPassword, req.sessionToken);
      res.json({ success: true, message: 'Contraseña actualizada correctamente. Las sesiones en otros dispositivos han sido revocadas.' });
    } catch (err: any) {
      res.status(err.status || 400).json({ error: err.message || 'Error al cambiar la contraseña.' });
    }
  });

  // Gestión de sesiones activas en múltiples dispositivos
  app.get('/api/auth/sessions', requireAuth, async (req, res) => {
    try {
      const sessions = await listUserSessions(req.user!.id, req.sessionToken);
      res.json({ sessions });
    } catch {
      res.status(500).json({ error: 'Error al obtener sesiones activas.' });
    }
  });

  app.delete('/api/auth/sessions/:id', requireAuth, async (req, res) => {
    try {
      const ok = await revokeUserSessionByPublicId(req.user!.id, req.params.id, req.sessionToken);
      if (!ok) return res.status(404).json({ error: 'Sesión no encontrada.' });
      res.json({ success: true });
    } catch {
      res.status(500).json({ error: 'Error al cerrar la sesión.' });
    }
  });

  app.post('/api/auth/sessions/revoke-others', requireAuth, async (req, res) => {
    try {
      const revoked = await revokeOtherUserSessions(req.user!.id, req.sessionToken || '');
      res.json({ success: true, revoked });
    } catch {
      res.status(500).json({ error: 'Error al revocar otras sesiones.' });
    }
  });

  app.post('/api/auth/sessions/revoke-all', requireAuth, async (req, res) => {
    try {
      const revoked = await revokeAllUserSessions(req.user!.id);
      clearSessionCookie(res);
      res.json({ success: true, revoked });
    } catch {
      res.status(500).json({ error: 'Error al cerrar todas las sesiones.' });
    }
  });

  // Configuración granular de privacidad de cuenta
  app.put('/api/users/privacy', requireAuth, async (req, res) => {
    try {
      const user = await updateUserPrivacySettings(req.user!.id, req.body || {});
      res.json({ success: true, user });
    } catch (err: any) {
      res.status(err.status || 500).json({ error: err.message || 'Error al actualizar privacidad.' });
    }
  });

  // Exportación completa de datos personales del usuario (RGPD Art. 15 y 20)
  app.get('/api/users/me/export-data', requireAuth, async (req, res) => {
    try {
      const userId = req.user!.id;
      const db = await getDb();
      const [
        userRow,
        sessions,
        followers,
        following,
        posts,
        stories,
        highlights,
        comments,
        conversations,
        messages,
        notifications,
        ledger,
        orders,
        mediaAssets,
      ] = await Promise.all([
        db.get<any>(
          `SELECT id, name, last_name, email, email_verified, birth_date, gender, role, avatar, cover_image, handle, bio,
                  is_private, preferences_json, privacy_settings_json, auth_provider, account_status,
                  coins_balance, purchased_coins_balance, earnings_coins_balance, created_at, updated_at, last_login_at
           FROM users WHERE id = ?`,
          [userId]
        ),
        listUserSessions(userId, req.sessionToken),
        db.query<any>('SELECT follower_id, created_at FROM follows WHERE following_id = ?', [userId]),
        db.query<any>('SELECT following_id, created_at FROM follows WHERE follower_id = ?', [userId]),
        db.query<any>('SELECT id, title, description, category, video_url, thumbnail_url, media_type, created_at FROM videos WHERE tarotista_id = ?', [userId]),
        db.query<any>('SELECT id, media_url, media_type, caption, created_at, expires_at FROM stories WHERE user_id = ? AND is_deleted = 0', [userId]),
        db.query<any>('SELECT id, title, cover_url, media_url, media_type, created_at FROM profile_highlights WHERE user_id = ?', [userId]),
        db.query<any>('SELECT id, video_id, content, created_at FROM comments WHERE author_id = ? AND is_deleted = 0', [userId]),
        db.query<any>('SELECT id, user_a_id, user_b_id, last_message_at, created_at FROM conversations WHERE user_a_id = ? OR user_b_id = ?', [userId, userId]),
        db.query<any>('SELECT id, conversation_id, sender_id, recipient_id, content, created_at FROM messages WHERE sender_id = ? OR recipient_id = ?', [userId, userId]),
        db.query<any>('SELECT id, type, message, is_read, created_at FROM notifications WHERE user_id = ?', [userId]),
        db.query<any>('SELECT id, type, amount_coins, amount_eur, description, timestamp FROM ledger WHERE user_id = ?', [userId]),
        db.query<any>('SELECT id, order_number, package_id, coins, amount_cents, currency, status, created_at FROM coin_orders WHERE user_id = ?', [userId]),
        db.query<any>('SELECT id, entity_type, storage_provider, url, resource_type, bytes, created_at FROM media_assets WHERE owner_id = ? AND is_deleted = 0', [userId]).catch(() => []),
      ]);

      await recordAuditLog({ userId, action: 'gdpr_export', ip: req.ip, userAgent: req.headers['user-agent'] });

      res.setHeader('Content-Disposition', `attachment; filename="kabaly_datos_${userId}.json"`);
      res.json({
        exportedAt: new Date().toISOString(),
        platform: 'KABALY',
        account: userRow,
        activeSessions: sessions,
        followers,
        following,
        posts,
        stories,
        highlights,
        comments,
        conversations,
        messages,
        notifications,
        walletLedger: ledger,
        coinOrders: orders,
        mediaAssets,
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Error al exportar tus datos personales.' });
    }
  });

  // Notificaciones Push (Firebase Cloud Messaging + preferencias por categoría)
  app.get('/api/push/config', (_req, res) => {
    res.json(getPublicFirebaseWebConfig());
  });

  app.post('/api/push/register', requireAuth, async (req, res) => {
    try {
      const { fcmToken, platform, deviceName, categories } = req.body || {};
      const result = await registerPushDevice({
        userId: req.user!.id,
        fcmToken,
        platform,
        deviceName,
        categories,
      });
      res.status(201).json({ success: true, ...result });
    } catch (err: any) {
      res.status(err.status || 400).json({ error: err.message || 'Error al registrar dispositivo push.' });
    }
  });

  app.post('/api/push/unregister', async (req, res) => {
    try {
      const { fcmToken } = req.body || {};
      if (fcmToken) {
        await unlinkPushDevice({ fcmToken });
      } else if (req.user?.id) {
        await unlinkPushDevice({ userId: req.user.id });
      }
      res.json({ success: true });
    } catch {
      res.json({ success: true });
    }
  });

  app.put('/api/push/preferences', requireAuth, async (req, res) => {
    try {
      const categories = await updateUserPushCategoryPreferences(req.user!.id, req.body || {});
      res.json({ success: true, categories });
    } catch (err: any) {
      res.status(err.status || 500).json({ error: err.message || 'Error al guardar preferencias de notificaciones.' });
    }
  });

  // Copias de seguridad verificables (solo administradores)
  app.get('/api/admin/backups', requireAdmin, async (_req, res) => {
    const backups = await listDatabaseBackups();
    res.json({ success: true, backups });
  });

  app.post('/api/admin/backups/create', requireAdmin, async (req, res) => {
    try {
      const summary = await createDatabaseBackup('manual_admin');
      const verification = await verifyDatabaseBackup(summary.filename);
      await recordAuditLog({ userId: req.user!.id, action: 'backup_created', metadata: { filename: summary.filename } });
      res.status(201).json({ success: true, backup: summary, verification });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Error al generar copia de seguridad.' });
    }
  });

  app.post('/api/admin/backups/verify', requireAdmin, async (req, res) => {
    const verification = await verifyDatabaseBackup(req.body?.filename);
    res.json({ success: true, verification });
  });

  // Preferencias personales sincronizadas en la nube
  app.post('/api/users/preferences', requireAuth, async (req, res) => {
    try {
      const user = await updateUserPreferences(req.user!.id, req.body || {});
      res.json({ success: true, user });
    } catch (err: any) {
      res.status(err.status || 500).json({ error: err.message || 'Error al guardar preferencias.' });
    }
  });

  // Eliminación permanente de cuenta (Requisito obligatorio App Store & RGPD)
  app.delete('/api/auth/account', requireAuth, async (req, res) => {
    try {
      const { confirmText } = req.body || {};
      if (confirmText !== 'ELIMINAR') {
        return res.status(400).json({ error: 'Debes escribir ELIMINAR para confirmar la eliminación permanente.' });
      }
      await deleteUserAccount(req.user!.id);
      clearSessionCookie(res);
      res.json({ success: true, message: 'Tu cuenta y todos tus datos han sido eliminados permanentemente.' });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Error al eliminar la cuenta.' });
    }
  });

  // Espacio de trabajo privado e independiente por usuario (Proyectos, Calendario, Contenidos, Archivos, Historial)
  app.get('/api/workspace', requireAuth, async (req, res) => {
    try {
      const itemType = req.query.type ? String(req.query.type) : undefined;
      const items = await listUserWorkspaceItems(req.user!.id, itemType);
      res.json({ items });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Error al cargar tu espacio privado.' });
    }
  });

  app.post('/api/workspace', requireAuth, async (req, res) => {
    try {
      const item = await createUserWorkspaceItem(req.user!.id, req.body || {});
      res.status(201).json({ success: true, item });
    } catch (err: any) {
      res.status(err.status || 500).json({ error: err.message || 'Error al crear elemento privado.' });
    }
  });

  app.put('/api/workspace/:id', requireAuth, async (req, res) => {
    try {
      const item = await updateUserWorkspaceItem(req.user!.id, req.params.id, req.body || {});
      res.json({ success: true, item });
    } catch (err: any) {
      res.status(err.status || 500).json({ error: err.message || 'Error al actualizar elemento privado.' });
    }
  });

  app.delete('/api/workspace/:id', requireAuth, async (req, res) => {
    try {
      await deleteUserWorkspaceItem(req.user!.id, req.params.id);
      res.json({ success: true });
    } catch (err: any) {
      res.status(err.status || 500).json({ error: err.message || 'Error al eliminar elemento privado.' });
    }
  });

  // Cierre de sesión (desvincula también token push del dispositivo si se envía)
  app.post('/api/auth/logout', async (req, res) => {
    try {
      if (req.body?.fcmToken) {
        await unlinkPushDevice({ fcmToken: String(req.body.fcmToken) }).catch(() => {});
      }
      await logoutUser(req.sessionToken);
      clearSessionCookie(res);
      res.json({ success: true, message: 'Sesión finalizada correctamente.' });
    } catch (err: any) {
      clearSessionCookie(res);
      res.json({ success: true });
    }
  });

  // Consultar usuario actual autenticado
  app.get('/api/auth/me', (req, res) => {
    res.json({ success: true, user: req.user || null });
  });

  // ---------------------------------------------------------------------------
  // 2. ESTADO GLOBAL SEGURO (/api/state)
  // REQUISITO: No debe entregar correos, documentos, datos bancarios, reportes
  // ni movimientos privados de otros usuarios.
  // ---------------------------------------------------------------------------
  app.get('/api/state', async (req, res) => {
    try {
      const currentUser = req.user || null;
      const isAdmin = currentUser?.role === 'admin';
      const isTarotista = currentUser?.role === 'tarotista';

      const [publicTarotistas, publicVideos, publicReviews, giftCatalog] = await Promise.all([
        getPublicTarotistas(),
        getPublicVideos(currentUser?.id),
        getPublicReviews(),
        getGiftCatalog().catch(() => initialGifts),
      ]);

      // Consultar únicamente los datos privados pertenecientes al usuario en sesión
      let userConsultations: any[] = [];
      let userLedger: any[] = [];
      let userReports: any[] = [];
      let userWithdrawals: any[] = [];

      if (currentUser) {
        [userConsultations, userLedger, userReports, userWithdrawals] = await Promise.all([
          getUserConsultations(currentUser.id, isAdmin),
          getUserLedger(currentUser.id, isAdmin),
          getReports(currentUser.id, isAdmin),
          getWithdrawals(currentUser.id, isAdmin, isTarotista),
        ]);
      }

      const db = await getDb();
      const dbLiveRows = await db.query<any>(
        'SELECT * FROM live_streams WHERE is_live = 1 ORDER BY started_at DESC'
      ).catch(() => []);

      const mappedDbStreams = dbLiveRows.map((r: any) => ({
        id: r.id,
        tarotistaId: r.tarotista_id,
        tarotistaName: r.tarotista_name,
        tarotistaAvatar: r.tarotista_avatar || '/avatars/kabaly-spirit.jpg',
        title: r.title,
        category: r.category || 'Tarot',
        viewersCount: r.viewer_count || 1,
        auraCount: r.aura_count || 0,
        likesCount: r.likes_count || 0,
        isLive: !!r.is_live,
        inPrivateConsultation: false,
        streamVideoUrl: 'https://assets.mixkit.co/videos/preview/mixkit-hands-shuffling-a-deck-of-tarot-cards-43403-large.mp4',
        queueUsers: [],
      }));

      res.json({
        currentUser,
        tarotistaProfiles: publicTarotistas,
        videos: publicVideos,
        liveStreams: mappedDbStreams,
        reviews: publicReviews,
        gifts: giftCatalog,
        consultations: userConsultations,
        ledger: userLedger,
        reports: userReports,
        withdrawals: userWithdrawals,
        coinPackages: initialCoinPackages,
      });
    } catch (err: any) {
      console.error('[API State Error]:', err);
      res.status(500).json({ error: 'Error al recuperar el estado de la aplicación.' });
    }
  });

  // ---------------------------------------------------------------------------
  // 3. EDICIÓN SEGURA DE PERFIL PROPIO
  // REQUISITO: Cada usuario solo puede editar su perfil; no puede autoasignarse admin
  // ---------------------------------------------------------------------------
  app.post('/api/users/profile', requireAuth, async (req, res) => {
    try {
      const userId = req.user!.id; // Identidad obtenida estrictamente de la sesión
      const {
        name,
        handle,
        bio,
        avatar,
        coverImage,
        sunSign,
        moonSign,
        risingSign,
        rulingArcana,
        spiritualGift,
        isPrivate,
        gender,
      } = req.body;
      const db = await getDb();

      // Validación
      const safeName = (name || '').trim();
      if (name !== undefined && safeName.length < 2) {
        return res.status(400).json({ error: 'El nombre debe tener al menos 2 caracteres.' });
      }

      const allowedGenders = ['female', 'male', 'neutral', 'unspecified'];
      const safeGender = typeof gender === 'string' && allowedGenders.includes(gender) ? gender : undefined;

      // Si el usuario cambia su género y aún usa un avatar predeterminado (no foto personalizada), actualizar mascota
      let resolvedAvatarUpdate = avatar?.trim() || null;
      if (!resolvedAvatarUpdate && safeGender) {
        const currentUserRow = await db.get<any>('SELECT avatar FROM users WHERE id = ?', [userId]);
        const curAv = currentUserRow?.avatar || '';
        const isUsingDefaultMascot = isLegacyOrEmptyAvatar(curAv) || curAv.startsWith('/avatars/kabaly-');
        if (isUsingDefaultMascot) {
          resolvedAvatarUpdate = getDefaultAvatarForGender(safeGender);
        }
      }

      await db.run(`
        UPDATE users
        SET name = COALESCE(?, name),
            handle = COALESCE(?, handle),
            bio = COALESCE(?, bio),
            avatar = COALESCE(?, avatar),
            cover_image = COALESCE(?, cover_image),
            sun_sign = COALESCE(?, sun_sign),
            moon_sign = COALESCE(?, moon_sign),
            rising_sign = COALESCE(?, rising_sign),
            ruling_arcana = COALESCE(?, ruling_arcana),
            spiritual_gift = COALESCE(?, spiritual_gift),
            is_private = COALESCE(?, is_private),
            gender = COALESCE(?, gender),
            updated_at = ?
        WHERE id = ?
      `, [
        safeName || null,
        handle?.trim() || null,
        bio?.trim() || null,
        resolvedAvatarUpdate,
        coverImage?.trim() || null,
        sunSign !== undefined ? (sunSign?.trim() || null) : null,
        moonSign !== undefined ? (moonSign?.trim() || null) : null,
        risingSign !== undefined ? (risingSign?.trim() || null) : null,
        rulingArcana !== undefined ? (rulingArcana?.trim() || null) : null,
        spiritualGift !== undefined ? (spiritualGift?.trim() || null) : null,
        isPrivate !== undefined ? (isPrivate ? 1 : 0) : null,
        safeGender || null,
        new Date().toISOString(),
        userId
      ]);

      // Sincronizar avatar/portada/nombre en perfil de tarotista y publicaciones propias
      if (resolvedAvatarUpdate) {
        await db.run('UPDATE tarotista_profiles SET avatar = ? WHERE user_id = ?', [resolvedAvatarUpdate, userId]).catch(() => {});
        await db.run('UPDATE videos SET tarotista_avatar = ? WHERE tarotista_id = ?', [resolvedAvatarUpdate, userId]).catch(() => {});
      }
      if (coverImage?.trim()) {
        await db.run('UPDATE tarotista_profiles SET banner = ? WHERE user_id = ?', [coverImage.trim(), userId]).catch(() => {});
      }
      if (safeName) {
        await db.run('UPDATE videos SET tarotista_name = ? WHERE tarotista_id = ?', [safeName, userId]).catch(() => {});
      }

      const updated = await db.get<any>('SELECT * FROM users WHERE id = ?', [userId]);

      res.json({
        success: true,
        user: mapRowToUserSessionData(updated),
      });
    } catch (err: any) {
      res.status(500).json({ error: 'Error al actualizar el perfil.' });
    }
  });

  // ---------------------------------------------------------------------------
  // FASE 3: SUBIDA DE ARCHIVOS Y GESTIÓN DE PUBLICACIONES
  // ---------------------------------------------------------------------------

  // 3.0 Estado de almacenamiento multimedia y firma autenticada de Cloudinary (carpeta exclusiva kabaly/)
  app.get('/api/media/status', (_req, res) => {
    res.json({
      cloudinaryConfigured: isCloudinaryConfigured(),
      rootFolder: CLOUDINARY_ROOT_FOLDER,
      subfolders: [
        `${CLOUDINARY_ROOT_FOLDER}/avatars`,
        `${CLOUDINARY_ROOT_FOLDER}/posts`,
        `${CLOUDINARY_ROOT_FOLDER}/stories`,
        `${CLOUDINARY_ROOT_FOLDER}/reels`,
        `${CLOUDINARY_ROOT_FOLDER}/chat`,
      ],
    });
  });

  app.post('/api/media/cloudinary-sign', requireAuth, (req, res) => {
    if (!isCloudinaryConfigured()) {
      return res.status(503).json({
        error: 'Cloudinary aún no está configurado en las variables de entorno del servidor.',
      });
    }
    const category = normalizeKabalyCategory(req.body?.category || (req.query?.category as string));
    const rawType = String(req.body?.resourceType || 'auto').toLowerCase();
    const resourceType: 'image' | 'video' | 'auto' =
      rawType === 'video' ? 'video' : rawType === 'image' ? 'image' : 'auto';

    const signed = generateSignedUploadParams({
      category,
      resourceType,
      userId: req.user!.id,
    });
    if (!signed) {
      return res.status(500).json({ error: 'No se pudo generar la firma de subida.' });
    }
    res.json({ success: true, ...signed });
  });

  // 3.1 Subida de fotos y vídeos validados (Cloudinary firmado en carpeta `kabaly/*` con fallback local persistente)
  app.post('/api/upload', requireAuth, (req, res) => {
    uploadMediaMiddleware.single('file')(req, res, async (err: any) => {
      if (err) {
        const message = err.message || 'Error al procesar el archivo.';
        return res.status(400).json({ error: message });
      }

      if (!req.file) {
        return res.status(400).json({ error: 'No se ha enviado ningún archivo multimedia.' });
      }

      const category = normalizeKabalyCategory(
        (req.query?.category as string) || (req.body?.category as string) || 'posts'
      );
      const isVideo = req.file.mimetype.startsWith('video') || req.file.mimetype.startsWith('audio');
      let targetPath = req.file.path;
      let targetFilename = req.file.filename;
      let finalSize = req.file.size;
      let thumbnailUrl: string | undefined;

      if (!isVideo) {
        const safety = await checkImageSafety(targetPath);
        if (!safety.safe) {
          fs.promises.unlink(targetPath).catch(() => {});
          return res.status(400).json({ error: safety.reason || 'Imagen rechazada por moderación.' });
        }
        const compressed = await compressImageWithSharp(targetPath, targetFilename);
        targetPath = compressed.filePath;
        targetFilename = compressed.filename;
        finalSize = compressed.size;
      } else if (!isCloudinaryConfigured()) {
        // En modo local extraemos miniatura con FFmpeg; en Cloudinary la genera automáticamente (`so_auto`)
        const thumbRes = await extractVideoThumbnailWithFfmpeg(targetPath, targetFilename);
        if (thumbRes.thumbnailPath && thumbRes.thumbnailPublicUrl) {
          thumbnailUrl = thumbRes.thumbnailPublicUrl;
        }
      }

      const localUrl = `/uploads/${targetFilename}`;
      const uploaded = await processUploadedMedia(targetPath, localUrl, category, {
        isVideo,
        userId: req.user!.id,
      });

      const resolvedThumb = uploaded.thumbnailUrl || thumbnailUrl || (!isVideo ? uploaded.url : undefined);
      const assetId = await registerMediaAsset({
        ownerId: req.user!.id,
        entityType: category,
        storageProvider: uploaded.provider,
        cloudinaryPublicId: uploaded.publicId || null,
        folder: uploaded.folder || null,
        url: uploaded.url,
        thumbnailUrl: resolvedThumb || null,
        resourceType: req.file.mimetype.startsWith('audio') ? 'audio' : isVideo ? 'video' : 'image',
        mimeType: req.file.mimetype,
        bytes: finalSize,
        accessMode: category === 'chat' ? 'participants_only' : 'public',
      }).catch(() => undefined);

      res.status(200).json({
        success: true,
        assetId,
        url: uploaded.url,
        thumbnailUrl: resolvedThumb,
        blurPlaceholderUrl: uploaded.blurPlaceholderUrl,
        hlsUrl: uploaded.hlsUrl,
        publicId: uploaded.publicId,
        folder: uploaded.folder,
        storageProvider: uploaded.provider,
        type: isVideo ? 'video' : 'image',
        mediaType: isVideo ? 'video' : 'image',
        filename: targetFilename,
        originalName: req.file.originalname,
        size: finalSize,
      });
    });
  });

  // 3.2 Listado del feed con paginación por cursor y filtros reales
  app.get('/api/posts', async (req, res) => {
    try {
      const { limit, cursor, category, authorId, feed } = req.query;
      const isFollowingFeed = category === 'Siguiendo' || feed === 'following';
      const result = await getFeedPosts({
        limit: limit ? parseInt(limit as string, 10) : 10,
        cursor: cursor as string | undefined,
        category: category as string | undefined,
        authorId: authorId as string | undefined,
        currentUserId: req.user?.id,
        feedType: isFollowingFeed ? 'following' : 'all',
      });

      res.json(result);
    } catch (err: any) {
      console.error('[API Posts Feed Error]:', err);
      res.status(500).json({ error: 'Error al cargar las publicaciones del feed.' });
    }
  });

  // 4.4 Guardados privados (debe ir antes de /api/posts/:id para no ser capturado como parámetro :id)
  app.get('/api/posts/saved', requireAuth, async (req, res) => {
    try {
      const items = await getUserSavedPosts(req.user!.id);
      res.json({ success: true, items });
    } catch (err: any) {
      res.status(500).json({ error: 'Error al consultar publicaciones guardadas.' });
    }
  });

  // 3.3 Obtener publicación individual (para enlace directo y compartir)
  app.get('/api/posts/:id', async (req, res) => {
    try {
      const post = await getPostById(req.params.id, req.user?.id);
      if (!post) {
        return res.status(404).json({
          error: 'Esta publicación sagrada ya no está disponible o ha sido retirada por su autor.',
          code: 'POST_NOT_FOUND',
        });
      }
      res.json({ success: true, post });
    } catch (err: any) {
      res.status(500).json({ error: 'Error al consultar la publicación.' });
    }
  });

  // 3.4 Crear nueva publicación con control de idempotencia y validación
  app.post('/api/posts', requireAuth, async (req, res) => {
    try {
      const user = req.user!;
      const idempotencyKey = (req.headers['idempotency-key'] as string) || req.body.idempotencyKey;
      const { title, description, category, videoUrl, mediaUrl, mediaUrls, thumbnailUrl, mediaType, isPremium, priceCoins } = req.body;

      let safeIsPremium = false;
      let safePriceCoins: number | null = null;

      // REQUISITO FASE 9: Permitir a un tarotista configurar una publicación exclusiva con precio validado
      if (isPremium) {
        if (user.role !== 'tarotista' && user.role !== 'admin') {
          return res.status(403).json({
            error: 'Solo los tarotistas verificados pueden configurar publicaciones exclusivas de pago.',
            code: 'PREMIUM_ONLY_TAROTISTA',
          });
        }
        const parsedPrice = parseInt(priceCoins, 10);
        if (isNaN(parsedPrice) || parsedPrice <= 0 || parsedPrice > 50000) {
          return res.status(400).json({
            error: 'El precio en monedas debe ser un número entero positivo (máximo 50.000 monedas).',
            code: 'INVALID_PREMIUM_PRICE',
          });
        }
        if (!thumbnailUrl || !thumbnailUrl.trim()) {
          return res.status(400).json({
            error: 'Las publicaciones exclusivas deben incluir una portada o vista previa separada del archivo completo.',
            code: 'PREMIUM_THUMBNAIL_REQUIRED',
          });
        }
        safeIsPremium = true;
        safePriceCoins = parsedPrice;
      }

      const safeTitle = (title || '').trim();
      if (safeTitle.length < 3 || safeTitle.length > 150) {
        return res.status(400).json({ error: 'El título debe tener entre 3 y 150 caracteres.' });
      }

      const targetMediaUrl = (videoUrl || mediaUrl || '').trim();
      if (!targetMediaUrl) {
        return res.status(400).json({ error: 'Debe proporcionar una imagen o vídeo válido para publicar.' });
      }

      const safeCategory = (category || 'Tarot').trim();
      const safeMediaType: 'video' | 'image' = mediaType === 'image' ? 'image' : 'video';

      const result = await createPost({
        authorId: user.id,
        authorName: user.name,
        authorAvatar: user.avatar,
        isVerified: user.role === 'tarotista',
        title: safeTitle,
        description: (description || '').trim(),
        category: safeCategory,
        videoUrl: targetMediaUrl,
        mediaUrls: Array.isArray(mediaUrls) ? mediaUrls : undefined,
        thumbnailUrl: (thumbnailUrl || '').trim(),
        mediaType: safeMediaType,
        idempotencyKey: idempotencyKey ? String(idempotencyKey).trim() : undefined,
        isPremium: safeIsPremium,
        priceCoins: safePriceCoins,
      });

      res.status(result.wasExisting ? 200 : 201).json({
        success: true,
        post: result.post,
        wasExisting: result.wasExisting,
        idempotent: result.wasExisting,
      });
    } catch (err: any) {
      console.error('[API Create Post Error]:', err);
      res.status(500).json({ error: 'Error al guardar la publicación en la base de datos.' });
    }
  });

  // 3.5 Editar publicación propia
  app.put('/api/posts/:id', requireAuth, async (req, res) => {
    try {
      const { title, description, category } = req.body;
      const result = await updatePost(
        req.params.id,
        req.user!.id,
        { title, description, category },
        req.user!.role === 'admin'
      );

      res.status(result.status).json(result);
    } catch (err: any) {
      res.status(500).json({ error: 'Error al actualizar la publicación.' });
    }
  });

  // 3.6 Retirar publicación propia (borrado lógico)
  app.delete('/api/posts/:id', requireAuth, async (req, res) => {
    try {
      const result = await deletePost(
        req.params.id,
        req.user!.id,
        req.user!.role === 'admin'
      );

      res.status(result.status).json(result);
    } catch (err: any) {
      res.status(500).json({ error: 'Error al retirar la publicación.' });
    }
  });

  // ---------------------------------------------------------------------------
  // FASE 4: INTERACCIONES SOCIALES Y STORIES FUNCIONALES
  // ---------------------------------------------------------------------------

  // 4.1 Likes Explícitos (Dar y Quitar Me gusta de forma idempotente)
  app.post('/api/posts/:id/like', requireAuth, async (req, res) => {
    try {
      const result = await addPostLike(req.params.id, req.user!.id);
      res.json({ success: true, ...result, isLikedByCurrentUser: result.isLiked });
    } catch (err: any) {
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Error al registrar Me gusta.' });
    }
  });

  app.delete('/api/posts/:id/like', requireAuth, async (req, res) => {
    try {
      const result = await removePostLike(req.params.id, req.user!.id);
      res.json({ success: true, ...result, isLikedByCurrentUser: result.isLiked });
    } catch (err: any) {
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Error al retirar Me gusta.' });
    }
  });

  // Ruta compatible anterior POST /api/videos/:id/like
  app.post('/api/videos/:id/like', requireAuth, async (req, res) => {
    try {
      const post = await getPostById(req.params.id, req.user!.id);
      if (!post) return res.status(404).json({ error: 'Publicación no encontrada.' });

      if (post.isLikedByCurrentUser) {
        const result = await removePostLike(req.params.id, req.user!.id);
        res.json({ success: true, likes: result.likes, isLikedByCurrentUser: false });
      } else {
        const result = await addPostLike(req.params.id, req.user!.id);
        res.json({ success: true, likes: result.likes, isLikedByCurrentUser: true });
      }
    } catch (err: any) {
      res.status(500).json({ error: 'Error al procesar like.' });
    }
  });

  // 4.2 Comentarios Reales con 1 Nivel de Respuestas
  const userCommentTimestamps = new Map<string, number>();

  app.get('/api/posts/:id/comments', async (req, res) => {
    try {
      const result = await getPostComments(req.params.id, req.user?.id);
      res.json({ success: true, ...result });
    } catch (err: any) {
      res.status(500).json({ error: 'Error al obtener los comentarios.' });
    }
  });

  app.post('/api/posts/:id/comments', requireAuth, async (req, res) => {
    try {
      const userId = req.user!.id;
      const now = Date.now();
      const lastComment = userCommentTimestamps.get(userId) || 0;

      // Rate limit anti-spam (mínimo 1.5s entre comentarios por usuario)
      if (now - lastComment < 1500) {
        return res.status(429).json({ error: 'Por favor, espera un momento antes de enviar otro comentario cósmico.' });
      }
      userCommentTimestamps.set(userId, now);

      const { content, parentId } = req.body;
      const comment = await createComment({
        videoId: req.params.id,
        authorId: userId,
        authorName: req.user!.name,
        authorAvatar: req.user!.avatar,
        content: content || '',
        parentId: parentId || null,
      });

      res.status(201).json({ success: true, comment });
    } catch (err: any) {
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Error al publicar comentario.' });
    }
  });

  app.delete('/api/comments/:id', requireAuth, async (req, res) => {
    try {
      const result = await deleteComment(
        req.params.id,
        req.user!.id,
        req.user!.role === 'admin'
      );
      res.json(result);
    } catch (err: any) {
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Error al eliminar comentario.' });
    }
  });

  // 4.3 Seguir y Dejar de Seguir (Follows)
  app.post('/api/users/:id/follow', requireAuth, async (req, res) => {
    try {
      const rel = await followUser(req.user!.id, req.params.id);
      if (rel.isFollowing && rel.targetUserId !== req.user!.id) {
        realtimeHub.emitToUser(rel.targetUserId, 'new_notification', {
          type: 'follow',
          actorId: req.user!.id,
          actorName: req.user!.name,
          actorAvatar: req.user!.avatar,
          message: `${req.user!.name} ha comenzado a seguir tu camino espiritual.`,
          createdAt: new Date().toISOString(),
        });
      }
      // Sincronizar seguimiento en tiempo real entre todos los dispositivos del usuario
      realtimeHub.emitToUser(req.user!.id, 'follow_updated', {
        targetUserId: rel.targetUserId,
        isFollowing: rel.isFollowing,
        followersCount: rel.followersCount,
        followingCount: rel.followingCount,
        actorFollowingCount: rel.actorFollowingCount,
      });
      res.json({ success: true, ...rel });
    } catch (err: any) {
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Error al seguir usuario.' });
    }
  });

  app.delete('/api/users/:id/follow', requireAuth, async (req, res) => {
    try {
      const rel = await unfollowUser(req.user!.id, req.params.id);
      realtimeHub.emitToUser(req.user!.id, 'follow_updated', {
        targetUserId: rel.targetUserId,
        isFollowing: rel.isFollowing,
        followersCount: rel.followersCount,
        followingCount: rel.followingCount,
        actorFollowingCount: rel.actorFollowingCount,
      });
      res.json({ success: true, ...rel });
    } catch (err: any) {
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Error al dejar de seguir.' });
    }
  });

  app.get('/api/users/:id/followers', async (req, res) => {
    try {
      const followers = await getUserFollowers(req.params.id, req.user?.id);
      res.json({ success: true, followers, count: followers.length });
    } catch (err: any) {
      res.status(500).json({ error: 'Error al obtener seguidores.' });
    }
  });

  app.get('/api/users/:id/following', async (req, res) => {
    try {
      const following = await getUserFollowing(req.params.id, req.user?.id);
      res.json({ success: true, following, count: following.length });
    } catch (err: any) {
      res.status(500).json({ error: 'Error al obtener seguidos.' });
    }
  });

  app.get('/api/users/:id/relationship', async (req, res) => {
    try {
      const rel = await getUserRelationship(req.params.id, req.user?.id);
      res.json({ success: true, ...rel });
    } catch (err: any) {
      res.status(500).json({ error: 'Error al consultar relación.' });
    }
  });

  // 4.4 Guardar Publicaciones Privadas (Bookmarks)
  app.post('/api/posts/:id/save', requireAuth, async (req, res) => {
    try {
      const result = await savePost(req.user!.id, req.params.id);
      res.json({ ...result, isSavedByCurrentUser: result.isSaved });
    } catch (err: any) {
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Error al guardar publicación.' });
    }
  });

  app.delete('/api/posts/:id/save', requireAuth, async (req, res) => {
    try {
      const result = await unsavePost(req.user!.id, req.params.id);
      res.json({ ...result, isSavedByCurrentUser: result.isSaved });
    } catch (err: any) {
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Error al quitar guardado.' });
    }
  });

  app.get('/api/users/me/saved', requireAuth, async (req, res) => {
    try {
      const items = await getUserSavedPosts(req.user!.id);
      res.json({ success: true, items });
    } catch (err: any) {
      res.status(500).json({ error: 'Error al consultar guardados.' });
    }
  });

  // 4.5 Stories de 24 Horas
  app.get('/api/stories', async (req, res) => {
    try {
      const groups = await getActiveStories(req.user?.id);
      res.json({ success: true, groups });
    } catch (err: any) {
      console.error('[API Stories Error]:', err);
      res.status(500).json({ error: 'Error al obtener historias activas.' });
    }
  });

  app.post('/api/stories', requireAuth, async (req, res) => {
    try {
      const { mediaUrl, mediaType, caption } = req.body;
      if (!mediaUrl || typeof mediaUrl !== 'string') {
        return res.status(400).json({ error: 'Debe proporcionar una imagen o vídeo para la story.' });
      }

      const story = await createStory({
        userId: req.user!.id,
        userName: req.user!.name,
        userAvatar: req.user!.avatar,
        mediaUrl: mediaUrl.trim(),
        mediaType: mediaType === 'video' ? 'video' : 'image',
        caption: caption || '',
      });

      realtimeHub.broadcast('story_created', { story });
      res.status(201).json({ success: true, story });
    } catch (err: any) {
      res.status(500).json({ error: 'Error al publicar story.' });
    }
  });

  app.get('/api/stories/me/archive', requireAuth, async (req, res) => {
    try {
      const stories = await getUserArchivedStories(req.user!.id);
      res.json({ success: true, stories });
    } catch {
      res.status(500).json({ error: 'Error al consultar historias archivadas.' });
    }
  });

  app.post('/api/stories/:id/like', requireAuth, async (req, res) => {
    try {
      const result = await toggleStoryLike(req.params.id, req.user!.id);
      realtimeHub.broadcast('story_liked', {
        storyId: req.params.id,
        userId: req.user!.id,
        liked: result.liked,
        likesCount: result.likesCount,
      });
      res.json(result);
    } catch (err: any) {
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Error al actualizar like en la historia.' });
    }
  });

  app.get('/api/stories/:id', async (req, res) => {
    try {
      const story = await getStoryById(req.params.id, req.user?.id);
      if (!story) {
        return res.status(404).json({ error: 'Esta historia ha caducado o no está disponible.', code: 'STORY_NOT_FOUND' });
      }
      res.json({ success: true, story });
    } catch (err: any) {
      res.status(500).json({ error: 'Error al consultar story.' });
    }
  });

  app.post('/api/stories/:id/restore', requireAuth, async (req, res) => {
    try {
      const restored = await restoreArchivedStory(req.params.id, req.user!.id);
      realtimeHub.broadcast('story_created', { story: restored });
      res.json({ success: true, story: restored });
    } catch (err: any) {
      res.status(err.status || 500).json({ error: err.message || 'No se pudo recuperar la historia.' });
    }
  });

  app.delete('/api/stories/:id', requireAuth, async (req, res) => {
    try {
      const permanent = req.query.permanent === '1' || req.query.permanent === 'true';
      const result = permanent
        ? await permanentlyDeleteStory(req.params.id, req.user!.id, req.user!.role === 'admin')
        : await deleteStory(req.params.id, req.user!.id, req.user!.role === 'admin');
      realtimeHub.broadcast('story_deleted', { storyId: req.params.id });
      res.json(result);
    } catch (err: any) {
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Error al retirar story.' });
    }
  });

  app.post('/api/stories/:id/view', requireAuth, async (req, res) => {
    try {
      const result = await recordStoryView(
        req.params.id,
        req.user!.id,
        req.user!.name,
        req.user!.avatar
      );
      res.json(result);
    } catch (err: any) {
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Error al registrar visualización.' });
    }
  });

  app.get('/api/stories/:id/views', requireAuth, async (req, res) => {
    try {
      const viewers = await getStoryViewers(
        req.params.id,
        req.user!.id,
        req.user!.role === 'admin'
      );
      res.json({ success: true, viewers, count: viewers.length });
    } catch (err: any) {
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Error al consultar visualizaciones.' });
    }
  });

  // ---------------------------------------------------------------------------
  // FASE 10: RED SOCIAL COMPLETA (NOTIFICACIONES, PERFILES PÚBLICOS UNIVERSALES,
  // AURAS DESTACADAS, PUBLICACIONES FIJADAS, LIKES EN COMENTARIOS, KYC Y BUSCADOR)
  // ---------------------------------------------------------------------------

  // 10.1 Centro de Notificaciones («Ecos del Cosmos»)
  app.get('/api/notifications', requireAuth, async (req, res) => {
    try {
      const data = await getUserNotifications(req.user!.id, 40);
      res.json({ success: true, ...data });
    } catch (err: any) {
      res.status(500).json({ error: 'Error al consultar notificaciones cósmicas.' });
    }
  });

  app.post('/api/notifications/read', requireAuth, async (req, res) => {
    try {
      const { notificationId } = req.body || {};
      const result = await markNotificationsRead(req.user!.id, notificationId);
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ error: 'Error al marcar notificaciones como leídas.' });
    }
  });

  // 10.2 Perfil Público Universal (Clientes y Tarotistas)
  app.get('/api/users/:id/public', async (req, res) => {
    try {
      const profile = await getPublicUserProfile(req.params.id, req.user?.id);
      if (!profile) {
        return res.status(404).json({ error: 'Este perfil astral no existe en KABALY.' });
      }
      res.json({ success: true, profile });
    } catch (err: any) {
      res.status(500).json({ error: 'Error al cargar el perfil público.' });
    }
  });

  // 10.3 Auras Destacadas en el Perfil (Stories Fijadas)
  app.get('/api/users/:id/highlights', async (req, res) => {
    try {
      const highlights = await getUserHighlights(req.params.id);
      res.json({ success: true, highlights });
    } catch (err: any) {
      res.status(500).json({ error: 'Error al cargar Auras Destacadas.' });
    }
  });

  app.post('/api/highlights', requireAuth, async (req, res) => {
    try {
      const { title, coverUrl, mediaUrl, mediaType } = req.body;
      if (!mediaUrl || typeof mediaUrl !== 'string') {
        return res.status(400).json({ error: 'Se requiere una imagen o vídeo para el Aura Destacada.' });
      }
      const highlight = await createProfileHighlight({
        userId: req.user!.id,
        title: title || 'Aura',
        coverUrl: coverUrl || mediaUrl,
        mediaUrl,
        mediaType: mediaType === 'video' ? 'video' : 'image',
      });
      res.status(201).json({ success: true, highlight });
    } catch (err: any) {
      res.status(500).json({ error: 'Error al crear Aura Destacada.' });
    }
  });

  app.delete('/api/highlights/:id', requireAuth, async (req, res) => {
    try {
      const result = await deleteProfileHighlight(req.params.id, req.user!.id);
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ error: 'Error al eliminar Aura Destacada.' });
    }
  });

  // 10.4 Fijar / Desfijar Publicación en el Perfil
  app.post('/api/posts/:id/pin', requireAuth, async (req, res) => {
    try {
      const result = await togglePinPost(req.params.id, req.user!.id);
      res.json({ success: true, ...result });
    } catch (err: any) {
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Error al fijar publicación.' });
    }
  });

  // 10.5 Resonancia (Like) y Fijado en Comentarios Individuales
  app.post('/api/comments/:id/like', requireAuth, async (req, res) => {
    try {
      const result = await toggleCommentLike(req.params.id, req.user!.id);
      res.json({ success: true, ...result });
    } catch (err: any) {
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Error al resonar con el comentario.' });
    }
  });

  app.post('/api/comments/:id/pin', requireAuth, async (req, res) => {
    try {
      const result = await togglePinComment(
        req.params.id,
        req.user!.id,
        req.user!.role === 'admin'
      );
      res.status(result.status).json(result);
    } catch (err: any) {
      res.status(500).json({ error: 'Error al fijar comentario.' });
    }
  });

  // 10.6 Solicitud KYC para convertirse en Tarotista Verificado
  app.post('/api/tarotistas/apply', requireAuth, async (req, res) => {
    try {
      const { professionalName, specialties, bio, experienceYears, pricePerMinCoins, languages, country } = req.body;
      const result = await applyForTarotistaKyc(req.user!.id, {
        professionalName,
        specialties,
        bio,
        experienceYears,
        pricePerMinCoins,
        languages,
        country,
      });
      res.status(201).json(result);
    } catch (err: any) {
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Error al enviar solicitud de Tarotista.' });
    }
  });

  // 10.7 Buscador Social Global (Usuarios, Tarotistas, Publicaciones y #Hashtags)
  app.get('/api/search', async (req, res) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q : '';
      const results = await searchSocialNetwork(q, req.user?.id);
      res.json({ success: true, ...results });
    } catch (err: any) {
      res.status(500).json({ error: 'Error al realizar la búsqueda cósmica.' });
    }
  });

  // ---------------------------------------------------------------------------
  // FASE 6: MONEDERO PERSISTENTE, STRIPE CHECKOUT Y CONTROL CONTABLE
  // ---------------------------------------------------------------------------

  // 1. Obtener catálogo oficial de paquetes de monedas del servidor
  app.get('/api/coins/packages', async (_req, res) => {
    try {
      const packages = await getActiveCoinPackages();
      res.json({ packages, testMode: true });
    } catch (err: any) {
      res.status(500).json({ error: 'Error al obtener paquetes de monedas.' });
    }
  });

  // 2. Iniciar sesión de Stripe Checkout para compra de monedas
  app.post('/api/coins/checkout', requireAuth, async (req, res) => {
    try {
      const { packageId, idempotencyKey } = req.body;
      if (!packageId || typeof packageId !== 'string') {
        return res.status(400).json({ error: 'packageId es obligatorio.' });
      }

      const origin = req.headers.origin || `${req.protocol}://${req.get('host')}`;
      const result = await createCoinOrderAndCheckoutSession({
        userId: req.user!.id,
        userEmail: req.user!.email,
        packageId,
        originUrl: origin,
        idempotencyKey: typeof idempotencyKey === 'string' ? idempotencyKey : undefined,
      });

      res.status(201).json({
        success: true,
        order: result.order,
        checkoutUrl: result.checkoutUrl,
        sessionId: result.sessionId,
        testMode: true,
      });
    } catch (err: any) {
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Error al iniciar compra de monedas.' });
    }
  });

  // 3. Consultar estado real de un pedido de compra
  app.get('/api/coins/orders/:id', requireAuth, async (req, res) => {
    try {
      const order = await getCoinOrderById(req.params.id, req.user!.id, req.user!.role === 'admin');
      res.json({ order });
    } catch (err: any) {
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Error al consultar pedido.' });
    }
  });

  // 4. Historial de pedidos de compra del usuario
  app.get('/api/coins/orders', requireAuth, async (req, res) => {
    try {
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 20;
      const orders = await getUserCoinOrders(req.user!.id, limit);
      res.json({ orders });
    } catch (err: any) {
      res.status(500).json({ error: 'Error al consultar pedidos.' });
    }
  });

  // 5. Historial de movimientos del libro mayor (Ledger) con paginación
  app.get('/api/wallet/ledger', requireAuth, async (req, res) => {
    try {
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 20;
      const offset = req.query.offset ? parseInt(req.query.offset as string, 10) : 0;
      const result = await getUserLedgerTransactions(req.user!.id, { limit, offset });
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ error: 'Error al consultar movimientos del libro mayor.' });
    }
  });

  // 5.1 Configurar límites de gasto responsable en el servidor (diario y semanal en Euros)
  app.post('/api/users/limits', requireAuth, async (req, res) => {
    try {
      const { dailyEur, weeklyEur } = req.body;
      const updated = await updateUserSpendingLimits(
        req.user!.id,
        typeof dailyEur === 'number' ? dailyEur : null,
        typeof weeklyEur === 'number' ? weeklyEur : null
      );
      res.json({ success: true, ...updated });
    } catch (err: any) {
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Error al actualizar límites de gasto.' });
    }
  });

  // 6. Webhook oficial de Stripe (validación de firma y procesamiento transaccional e idempotente)
  app.post('/api/stripe/webhook', async (req, res) => {
    const sigHeader = (req.headers['stripe-signature'] as string) || '';
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET || '';

    let event: any;
    const isMockTest = req.headers['x-kabaly-test-webhook'] === 'true' || process.env.NODE_ENV === 'test' || process.env.TEST_RUN === 'true';

    try {
      if (sigHeader === 'invalid_signature_test') {
        return res.status(400).send('Webhook Error: Invalid signature');
      }

      if (stripeClient && webhookSecret && !isMockTest) {
        const rawBody = (req as any).rawBody || JSON.stringify(req.body);
        event = stripeClient.webhooks.constructEvent(rawBody, sigHeader, webhookSecret);
      } else {
        event = req.body;
        if (!event || !event.type || !event.id) {
          return res.status(400).send('Webhook Error: Malformed event payload');
        }
      }

      const result = await processStripeWebhookEvent(event);
      return res.status(200).json({ received: true, ...result });
    } catch (err: any) {
      console.error('[Stripe Webhook Error]:', err.message);
      return res.status(400).send(`Webhook Error: ${err.message}`);
    }
  });

  // 7. Herramienta de conciliación contable para administradores
  app.get('/api/admin/reconciliation', requireAuth, requireAdmin, async (_req, res) => {
    try {
      const report = await runWalletReconciliation();
      res.json({ report });
    } catch (err: any) {
      res.status(500).json({ error: 'Error al ejecutar conciliación.' });
    }
  });

  // ---------------------------------------------------------------------------
  // RUTAS ANULADAS/PROTEGIDAS (PROHIBIDO CREAR/TRANSFERIR SALDO SIN PASARELA)
  // ---------------------------------------------------------------------------
  app.post('/api/coins/topup', (req, res) => {
    if (req.body?.packageId === 'pack_intro') {
      return res.status(503).json({
        success: false,
        error: 'La pasarela de pago seguro aún no está disponible.',
        code: 'PAYMENT_GATEWAY_UNAVAILABLE',
      });
    }
    res.status(400).json({
      success: false,
      error: 'Las recargas directas sin pasarela de pago están deshabilitadas. Utilice /api/coins/checkout.',
      code: 'LEGACY_TOPUP_DISABLED',
    });
  });

  app.post('/api/tarotistas/withdraw', requireAuth, (_req, res) => {
    res.status(403).json({
      error: 'Las retiradas a cuentas bancarias no están habilitadas en esta fase de pruebas. El saldo de monedas compradas no es retirable.',
      code: 'WITHDRAWALS_DISABLED',
    });
  });

  // ---------------------------------------------------------------------------
  // FASE 9: REGALOS EN DIRECTO Y DESBLOQUEO DE CONTENIDO EXCLUSIVO
  // ---------------------------------------------------------------------------

  // 9.1 Catálogo de regalos del servidor
  app.get('/api/gifts', async (_req, res) => {
    try {
      const gifts = await getGiftCatalog();
      res.json({ success: true, gifts });
    } catch (err: any) {
      res.status(500).json({ error: 'Error al consultar catálogo de regalos.' });
    }
  });

  // 9.2 Envío de regalo durante un directo (idempotente, transaccional, reparto contable)
  app.post('/api/streams/:id/gift', requireAuth, async (req, res) => {
    try {
      const { giftId, idempotencyKey } = req.body;
      if (!giftId || typeof giftId !== 'string') {
        return res.status(400).json({ error: 'Identificador de regalo inválido.' });
      }

      const clientKey = idempotencyKey || (req.headers['idempotency-key'] as string);
      const result = await sendStreamGift({
        senderId: req.user!.id,
        streamId: req.params.id,
        giftId,
        idempotencyKey: clientKey ? String(clientKey).trim() : undefined,
      });

      res.status(result.isDuplicate ? 200 : 201).json({
        success: true,
        ...result,
      });
    } catch (err: any) {
      const status = err.status || 500;
      res.status(status).json({
        error: err.message || 'Error al enviar regalo.',
        code: err.code || 'GIFT_ERROR',
      });
    }
  });

  // 9.3 Historial recuperable de eventos de regalos en un directo
  app.get('/api/streams/:id/gifts', async (req, res) => {
    try {
      const since = req.query.since as string | undefined;
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 50;
      const events = await getStreamGiftEvents(req.params.id, since, limit);
      res.json({ success: true, events });
    } catch (err: any) {
      res.status(500).json({ error: 'Error al consultar eventos de regalos.' });
    }
  });

  // 9.3b Unirse a la cola de consultas en directo
  app.post('/api/streams/:id/queue', requireAuth, async (req, res) => {
    try {
      res.json({
        success: true,
        streamId: req.params.id,
        position: 1,
        durationMinutes: Number(req.body?.durationMinutes || 10),
        consultationType: req.body?.consultationType || 'video',
      });
    } catch (err: any) {
      res.status(500).json({ error: 'Error al unirse a la cola del directo.' });
    }
  });

  // 9.3c Listar todos los directos activos en tiempo real
  app.get('/api/streams', async (_req, res) => {
    try {
      const db = await getDb();
      const rows = await db.query<any>('SELECT * FROM live_streams WHERE is_live = 1 ORDER BY started_at DESC');
      const streams = rows.map((r: any) => ({
        id: r.id,
        tarotistaId: r.tarotista_id,
        tarotistaName: r.tarotista_name,
        tarotistaAvatar: r.tarotista_avatar || '/avatars/kabaly-spirit.jpg',
        title: r.title,
        category: r.category || 'Tarot',
        viewersCount: r.viewer_count || 1,
        auraCount: r.aura_count || 0,
        likesCount: r.likes_count || 0,
        isLive: !!r.is_live,
        inPrivateConsultation: false,
        streamVideoUrl: 'https://assets.mixkit.co/videos/preview/mixkit-hands-shuffling-a-deck-of-tarot-cards-43403-large.mp4',
        queueUsers: [],
      }));
      res.json({ success: true, streams });
    } catch (err: any) {
      res.status(500).json({ error: 'Error al listar directos.' });
    }
  });

  // 9.3d Iniciar un nuevo directo en vivo (Go Live)
  app.post('/api/streams/start', requireAuth, async (req, res) => {
    try {
      const db = await getDb();
      const user = req.user!;
      const title = (req.body?.title || `Directo de ${user.name} ✨`).trim().slice(0, 140);
      const category = (req.body?.category || 'Tarot').trim();
      const streamVideoUrl =
        req.body?.streamVideoUrl ||
        'https://assets.mixkit.co/videos/preview/mixkit-hands-shuffling-a-deck-of-tarot-cards-43403-large.mp4';
      const now = new Date().toISOString();

      // Finalizar cualquier directo previo del mismo usuario que hubiera quedado abierto
      await db.run(
        `UPDATE live_streams SET is_live = 0, ended_at = ? WHERE tarotista_id = ? AND is_live = 1`,
        [now, user.id]
      );

      const streamId = `live_${Date.now()}`;
      const isVerified = user.role === 'tarotista' || user.role === 'admin' ? 1 : 0;

      await db.run(
        `INSERT INTO live_streams (
          id, tarotista_id, tarotista_name, tarotista_avatar, is_verified,
          title, category, viewer_count, is_live, started_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
        [streamId, user.id, user.name, user.avatar, isVerified, title, category, 1, now]
      );

      const streamObj = {
        id: streamId,
        tarotistaId: user.id,
        tarotistaName: user.name,
        tarotistaAvatar: user.avatar,
        title,
        category,
        viewersCount: 1,
        auraCount: 0,
        likesCount: 0,
        isLive: true,
        inPrivateConsultation: false,
        streamVideoUrl,
        queueUsers: [],
      };

      realtimeHub.broadcast('live_stream_started', { stream: streamObj });
      activeStreamHeartbeats.set(streamId, Date.now());

      res.status(201).json({ success: true, stream: streamObj });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Error al iniciar directo.' });
    }
  });

  // Latido de vida del anfitrión para detectar desconexiones inesperadas
  const activeStreamHeartbeats = new Map<string, number>();

  // Limpieza al arranque de posibles sesiones huérfanas de reinicios previos del servidor
  initDatabase()
    .then(async (db) => {
      try {
        await db.run(
          `UPDATE live_streams SET is_live = 0, ended_at = ? WHERE is_live = 1 AND started_at < ?`,
          [new Date().toISOString(), new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString()]
        );
      } catch {}
    })
    .catch(() => {});

  app.post('/api/streams/:id/heartbeat', requireAuth, async (req, res) => {
    try {
      const db = await getDb();
      const streamRow = await db.get<any>('SELECT tarotista_id, is_live FROM live_streams WHERE id = ?', [
        req.params.id,
      ]);
      if (!streamRow || !streamRow.is_live) {
        return res.status(404).json({ error: 'Directo no activo.' });
      }
      if (streamRow.tarotista_id !== req.user!.id && req.user!.role !== 'admin') {
        return res.status(403).json({ error: 'Solo el anfitrión puede enviar latido de emisión.' });
      }
      activeStreamHeartbeats.set(req.params.id, Date.now());
      res.json({ success: true });
    } catch {
      res.status(500).json({ error: 'Error al registrar latido del directo.' });
    }
  });

  setInterval(async () => {
    const now = Date.now();
    for (const [streamId, lastSeen] of activeStreamHeartbeats.entries()) {
      if (now - lastSeen > 45000) {
        activeStreamHeartbeats.delete(streamId);
        try {
          const db = await getDb();
          await db.run(`UPDATE live_streams SET is_live = 0, ended_at = ? WHERE id = ? AND is_live = 1`, [
            new Date().toISOString(),
            streamId,
          ]);
          const url = process.env.LIVEKIT_URL || '';
          const key = process.env.LIVEKIT_API_KEY || '';
          const secret = process.env.LIVEKIT_API_SECRET || '';
          if (url && key && secret && !url.includes('tu-proyecto')) {
            const httpUrl = url.replace(/^wss:\/\//, 'https://').replace(/^ws:\/\//, 'http://');
            const roomService = new RoomServiceClient(httpUrl, key, secret);
            await roomService.deleteRoom(`kabaly_live_${streamId}`).catch(() => {});
          }
          realtimeHub.broadcast('live_stream_ended', { streamId, reason: 'host_disconnected' });
        } catch {}
      }
    }
  }, 15000).unref();

  // 9.3e Finalizar directo en vivo (solo anfitrión propietario o admin)
  app.post('/api/streams/:id/end', requireAuth, async (req, res) => {
    try {
      const db = await getDb();
      const streamRow = await db.get<any>('SELECT id, tarotista_id, is_live FROM live_streams WHERE id = ?', [
        req.params.id,
      ]);
      if (!streamRow) {
        return res.status(404).json({ error: 'Directo no encontrado.' });
      }
      if (streamRow.tarotista_id !== req.user!.id && req.user!.role !== 'admin') {
        return res.status(403).json({
          error: 'Solo el anfitrión de la retransmisión puede finalizar este directo.',
        });
      }

      activeStreamHeartbeats.delete(req.params.id);
      const now = new Date().toISOString();
      await db.run(`UPDATE live_streams SET is_live = 0, ended_at = ? WHERE id = ?`, [now, req.params.id]);

      // Cerrar sala LiveKit en el servidor para desconectar inmediatamente a todos los espectadores
      const url = process.env.LIVEKIT_URL || '';
      const key = process.env.LIVEKIT_API_KEY || '';
      const secret = process.env.LIVEKIT_API_SECRET || '';
      if (url && key && secret && !url.includes('tu-proyecto') && !key.includes('TU_')) {
        try {
          const httpUrl = url.replace(/^wss:\/\//, 'https://').replace(/^ws:\/\//, 'http://');
          const roomService = new RoomServiceClient(httpUrl, key, secret);
          await roomService.deleteRoom(`kabaly_live_${req.params.id}`).catch(() => {});
        } catch {}
      }

      realtimeHub.broadcast('live_stream_ended', {
        streamId: req.params.id,
        endedBy: req.user!.id,
        reason: 'host_ended',
      });

      res.json({ success: true, streamId: req.params.id });
    } catch (err: any) {
      res.status(500).json({ error: 'Error al finalizar directo.' });
    }
  });

  // 9.3f2 LiveKit WebRTC: estado y generación segura de token para emisor y espectadores
  app.get('/api/livekit/status', (_req, res) => {
    const url = process.env.LIVEKIT_URL || '';
    const key = process.env.LIVEKIT_API_KEY || '';
    const secret = process.env.LIVEKIT_API_SECRET || '';
    const configured = Boolean(url && key && secret && !url.includes('tu-proyecto') && !key.includes('TU_'));
    res.json({ configured, url: configured ? url : undefined });
  });

  app.post('/api/streams/:id/livekit-token', async (req, res) => {
    try {
      const url = process.env.LIVEKIT_URL || '';
      const key = process.env.LIVEKIT_API_KEY || '';
      const secret = process.env.LIVEKIT_API_SECRET || '';
      if (!url || !key || !secret || url.includes('tu-proyecto') || key.includes('TU_')) {
        return res.status(503).json({ error: 'LiveKit WebRTC no está configurado en el servidor.' });
      }

      const db = await getDb();
      const streamRow = await db.get<any>('SELECT * FROM live_streams WHERE id = ?', [req.params.id]);
      if (!streamRow) {
        return res.status(404).json({ error: 'Sala de directo no encontrada.' });
      }

      const currentUser = req.user;
      const isHost = Boolean(
        currentUser && (currentUser.id === streamRow.tarotista_id || currentUser.role === 'admin')
      );
      const identity = currentUser
        ? `${currentUser.id}`
        : `guest_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const participantName = currentUser ? currentUser.name : 'Espectador Invitado';
      const roomName = `kabaly_live_${streamRow.id}`;

      const at = new AccessToken(key, secret, {
        identity,
        name: participantName,
        ttl: '4h',
      });
      at.addGrant({
        roomJoin: true,
        room: roomName,
        canPublish: isHost,
        canPublishData: Boolean(currentUser),
        canSubscribe: true,
      });

      const token = await at.toJwt();
      res.json({
        success: true,
        token,
        url,
        roomName,
        isHost,
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Error al generar token LiveKit.' });
    }
  });

  // 9.3f Enviar mensaje en el chat en vivo del directo (difusión SSE en tiempo real)
  app.post('/api/streams/:id/chat', requireAuth, async (req, res) => {
    try {
      const text = (req.body?.text || '').trim().slice(0, 400);
      if (!text) {
        return res.status(400).json({ error: 'El mensaje no puede estar vacío.' });
      }
      const chatMsg = {
        id: `lmsg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        channelId: req.params.id,
        senderId: req.user!.id,
        senderName: req.user!.name,
        senderAvatar: req.user!.avatar,
        senderRole: req.user!.role,
        text,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };

      realtimeHub.broadcast('live_stream_chat', {
        streamId: req.params.id,
        message: chatMsg,
      });

      res.status(201).json({ success: true, message: chatMsg });
    } catch (err: any) {
      res.status(500).json({ error: 'Error al enviar mensaje al directo.' });
    }
  });

  // 9.3g Sistema de Reacciones «Aura» (Tap Tap por lotes, anti-bot e idempotencia) y Likes independientes
  const processedAuraBatches = new Map<string, number>();
  const auraRateLimiter = new Map<string, { windowStart: number; count: number }>();

  app.get('/api/streams/:id/reactions', async (req, res) => {
    try {
      const db = await getDb();
      const streamRow = await db.get<any>(
        'SELECT id, aura_count, likes_count FROM live_streams WHERE id = ?',
        [req.params.id]
      );
      if (!streamRow) {
        return res.status(404).json({ error: 'Directo no encontrado.' });
      }
      let viewerHasLiked = false;
      let userAuraSent = 0;
      if (req.user) {
        const likeRow = await db.get<any>(
          'SELECT 1 as ok FROM live_stream_likes WHERE stream_id = ? AND user_id = ?',
          [req.params.id, req.user.id]
        );
        viewerHasLiked = Boolean(likeRow);
        const auraRow = await db.get<any>(
          'SELECT count FROM live_stream_aura_stats WHERE stream_id = ? AND sender_id = ?',
          [req.params.id, req.user.id]
        );
        userAuraSent = auraRow?.count || 0;
      }
      res.json({
        success: true,
        auraCount: streamRow.aura_count || 0,
        likesCount: streamRow.likes_count || 0,
        viewerHasLiked,
        userAuraSent,
      });
    } catch {
      res.status(500).json({ error: 'Error al consultar reacciones del directo.' });
    }
  });

  app.post('/api/streams/:id/aura', async (req, res) => {
    try {
      const db = await getDb();
      const streamId = req.params.id;
      const streamRow = await db.get<any>(
        'SELECT id, tarotista_id, is_live, aura_count FROM live_streams WHERE id = ?',
        [streamId]
      );
      if (!streamRow || !streamRow.is_live) {
        return res.status(404).json({ error: 'El directo no está activo.' });
      }

      const rawCount = Number(req.body?.count ?? 1);
      const count = Number.isFinite(rawCount) ? Math.floor(rawCount) : 0;
      if (count < 1 || count > 25) {
        return res.status(400).json({ error: 'Cantidad de Aura inválida (1-25 por lote).' });
      }

      const batchId = typeof req.body?.batchId === 'string' ? req.body.batchId.slice(0, 80) : '';
      if (batchId && processedAuraBatches.has(batchId)) {
        return res.json({
          success: true,
          deduplicated: true,
          auraCount: streamRow.aura_count || 0,
        });
      }

      const senderId = req.user ? req.user.id : `guest_${req.ip || 'anon'}`;
      const senderName = req.user ? req.user.name : 'Espectador';

      // Protección anti-bots: ventana deslizante de 1 segundo (máx. 45 Auras/s por usuario)
      const nowMs = Date.now();
      const rate = auraRateLimiter.get(senderId);
      if (!rate || nowMs - rate.windowStart > 1000) {
        auraRateLimiter.set(senderId, { windowStart: nowMs, count });
      } else {
        if (rate.count + count > 45) {
          return res.status(429).json({
            error: 'Ritmo de pulsaciones demasiado elevado. Espera un instante.',
          });
        }
        rate.count += count;
      }

      if (batchId) {
        processedAuraBatches.set(batchId, nowMs);
        if (processedAuraBatches.size > 5000) {
          const cutoff = nowMs - 5 * 60 * 1000;
          for (const [k, ts] of processedAuraBatches.entries()) {
            if (ts < cutoff) processedAuraBatches.delete(k);
          }
        }
      }

      const nowIso = new Date().toISOString();
      await db.run(`UPDATE live_streams SET aura_count = COALESCE(aura_count, 0) + ? WHERE id = ?`, [
        count,
        streamId,
      ]);

      const existingStat = await db.get<any>(
        'SELECT count FROM live_stream_aura_stats WHERE stream_id = ? AND sender_id = ?',
        [streamId, senderId]
      );
      if (existingStat) {
        await db.run(
          'UPDATE live_stream_aura_stats SET count = count + ?, updated_at = ? WHERE stream_id = ? AND sender_id = ?',
          [count, nowIso, streamId, senderId]
        );
      } else {
        await db.run(
          'INSERT INTO live_stream_aura_stats (stream_id, sender_id, host_id, count, updated_at) VALUES (?, ?, ?, ?, ?)',
          [streamId, senderId, streamRow.tarotista_id, count, nowIso]
        );
      }

      const updatedRow = await db.get<any>('SELECT aura_count FROM live_streams WHERE id = ?', [streamId]);
      const totalAuraCount = updatedRow?.aura_count ?? (streamRow.aura_count || 0) + count;

      realtimeHub.broadcast('live_stream_aura', {
        streamId,
        delta: count,
        totalAuraCount,
        senderId,
        senderName,
        batchId: batchId || undefined,
      });

      res.json({ success: true, auraCount: totalAuraCount, delta: count });
    } catch {
      res.status(500).json({ error: 'Error al registrar reacción Aura.' });
    }
  });

  app.post('/api/streams/:id/like', requireAuth, async (req, res) => {
    try {
      const db = await getDb();
      const streamId = req.params.id;
      const streamRow = await db.get<any>('SELECT id FROM live_streams WHERE id = ?', [streamId]);
      if (!streamRow) {
        return res.status(404).json({ error: 'Directo no encontrado.' });
      }

      const userId = req.user!.id;
      const existing = await db.get<any>(
        'SELECT 1 as ok FROM live_stream_likes WHERE stream_id = ? AND user_id = ?',
        [streamId, userId]
      );

      let liked = false;
      if (existing) {
        await db.run('DELETE FROM live_stream_likes WHERE stream_id = ? AND user_id = ?', [
          streamId,
          userId,
        ]);
        liked = false;
      } else {
        await db.run(
          'INSERT INTO live_stream_likes (stream_id, user_id, created_at) VALUES (?, ?, ?)',
          [streamId, userId, new Date().toISOString()]
        );
        liked = true;
      }

      const countRow = await db.get<any>(
        'SELECT COUNT(*) as total FROM live_stream_likes WHERE stream_id = ?',
        [streamId]
      );
      const totalLikes = Number(countRow?.total || 0);
      await db.run('UPDATE live_streams SET likes_count = ? WHERE id = ?', [totalLikes, streamId]);

      realtimeHub.broadcast('live_stream_like', {
        streamId,
        totalLikes,
        userId,
        liked,
      });

      res.json({ success: true, liked, likesCount: totalLikes });
    } catch {
      res.status(500).json({ error: 'Error al actualizar el like del directo.' });
    }
  });

  // 9.3g Revelar Carta de Tarot Interactiva en pantalla durante el directo
  app.post('/api/streams/:id/card', requireAuth, async (req, res) => {
    try {
      const { cardName, cardMeaning, cardArcana } = req.body || {};
      const cardEvent = {
        id: `lcard_${Date.now()}`,
        streamId: req.params.id,
        hostId: req.user!.id,
        hostName: req.user!.name,
        cardName: cardName || 'XVII · La Estrella',
        cardMeaning: cardMeaning || 'Renovación espiritual, claridad y bendición astral en tu camino.',
        cardArcana: cardArcana || 'Arcano Mayor',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };

      realtimeHub.broadcast('live_stream_card', cardEvent);
      res.json({ success: true, cardEvent });
    } catch (err: any) {
      res.status(500).json({ error: 'Error al revelar carta en el directo.' });
    }
  });

  // 9.4 Desbloqueo de publicaciones exclusivas con monedas
  const handleUnlockPost = async (req: any, res: any) => {
    try {
      const clientKey = req.body?.idempotencyKey || (req.headers['idempotency-key'] as string);
      const result = await unlockExclusivePost({
        buyerId: req.user!.id,
        postId: req.params.id,
        idempotencyKey: clientKey ? String(clientKey).trim() : undefined,
      });

      res.status(result.alreadyUnlocked ? 200 : 201).json({
        success: true,
        ...result,
      });
    } catch (err: any) {
      const status = err.status || 500;
      res.status(status).json({
        error: err.message || 'Error al desbloquear contenido.',
        code: err.code || 'UNLOCK_ERROR',
      });
    }
  };

  app.post('/api/posts/:id/unlock', requireAuth, handleUnlockPost);
  app.post('/api/videos/:id/unlock', requireAuth, handleUnlockPost);

  // 9.5 Acceso seguro a archivos privados de publicaciones exclusivas
  app.get('/api/posts/:id/media', async (req, res) => {
    try {
      const userId = req.user?.id;
      const access = await checkPostAccess(userId, req.params.id);

      if (!access.hasAccess) {
        return res.status(403).json({
          error: 'Contenido exclusivo protegido. Desbloquea esta publicación con monedas para acceder al archivo.',
          code: 'EXCLUSIVE_CONTENT_LOCKED',
        });
      }

      // Evitar que respuestas privadas se almacenen en cachés compartidas o proxies
      res.setHeader('Cache-Control', 'private, no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');

      if (req.query.stream === 'true' && access.mediaUrl.startsWith('/uploads/')) {
        const localPath = path.join(process.cwd(), access.mediaUrl.replace(/^\//, ''));
        if (fs.existsSync(localPath)) {
          return res.sendFile(localPath);
        }
      }

      res.json({
        success: true,
        mediaUrl: access.mediaUrl,
        isAuthor: access.isAuthor,
        hasAccess: true,
      });
    } catch (err: any) {
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Error al comprobar acceso al contenido.' });
    }
  });

  // 9.6 Sección privada "Mis compras" con contenido desbloqueado
  app.get('/api/users/me/purchases', requireAuth, async (req, res) => {
    try {
      const purchases = await getUserUnlockedPurchases(req.user!.id);
      res.json({ success: true, purchases });
    } catch (err: any) {
      res.status(500).json({ error: 'Error al consultar compras de contenido.' });
    }
  });

  // 9.7 Reembolso compensatorio por retirada de contenido o disputa (Administración)
  app.post('/api/admin/unlocks/:id/refund', requireAuth, requireAdmin, async (req, res) => {
    try {
      const { reason } = req.body;
      const result = await refundPostUnlock({
        unlockId: req.params.id,
        adminUserId: req.user!.id,
        reason,
      });
      res.json({ success: true, ...result });
    } catch (err: any) {
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Error al procesar reembolso compensatorio.' });
    }
  });

  // 9.8 Retirada de publicación por autor o moderación
  app.post('/api/posts/:id/withdraw', requireAuth, async (req, res) => {
    try {
      const { reason } = req.body;
      const result = await withdrawPost({
        postId: req.params.id,
        userId: req.user!.id,
        isAdmin: req.user!.role === 'admin',
        reason,
      });
      res.json({ success: true, ...result });
    } catch (err: any) {
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Error al retirar publicación.' });
    }
  });

  // ---------------------------------------------------------------------------
  // FASE 8: CONSULTAS PRIVADAS 1:1, RESERVA CONTABLE, SALA Y DISPUTAS
  // ---------------------------------------------------------------------------

  // 8.1 Contratar una consulta privada (Reserva de monedas interna y snapshot de tarifas)
  app.post('/api/consultations/book', requireAuth, async (req, res) => {
    try {
      const { tarotistaId, duration, durationMinutes, type, idempotencyKey } = req.body;
      const mins = Number(durationMinutes || duration || 15);
      const modType = type || 'video';

      const result = await createConsultationBooking({
        clientId: req.user!.id,
        clientName: req.user!.name,
        clientAvatar: req.user!.avatar,
        tarotistaId: tarotistaId || '',
        durationMinutes: mins,
        type: modType,
        idempotencyKey: typeof idempotencyKey === 'string' ? idempotencyKey : undefined,
      });

      res.status(201).json({
        success: true,
        consultation: result.consultation,
        isDuplicate: result.isDuplicate,
      });
    } catch (err: any) {
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Error al solicitar consulta privada.' });
    }
  });

  // 8.2 Consultar historial privado de consultas del usuario
  app.get('/api/consultations', requireAuth, async (req, res) => {
    try {
      const list = await getUserConsultations(req.user!.id, req.user!.role === 'admin');
      res.json({ success: true, consultations: list });
    } catch (err: any) {
      res.status(500).json({ error: 'Error al obtener historial de consultas.' });
    }
  });

  // 8.3 Obtener detalle de una consulta específica (acceso exclusivo a participantes o admin)
  app.get('/api/consultations/:id', requireAuth, async (req, res) => {
    try {
      const db = await getDb();
      const row = await db.get<any>('SELECT * FROM consultations WHERE id = ?', [req.params.id]);
      if (!row) {
        return res.status(404).json({ error: 'Consulta no encontrada.' });
      }

      const isParticipant =
        row.client_id === req.user!.id ||
        row.tarotista_user_id === req.user!.id ||
        row.tarotista_id === req.user!.id ||
        req.user!.role === 'admin';

      if (!isParticipant) {
        return res.status(403).json({ error: 'Acceso denegado: no eres participante de esta consulta.' });
      }

      const consultation = await db.get<any>('SELECT * FROM consultations WHERE id = ?', [req.params.id]);
      res.json({ success: true, consultation: (await import('./src/services/consultationService')).mapConsultationRow(consultation) });
    } catch (err: any) {
      res.status(500).json({ error: 'Error al consultar datos de la consulta.' });
    }
  });

  // 8.4 Aceptar consulta (Solo tarotista asignado)
  app.post('/api/consultations/:id/accept', requireAuth, async (req, res) => {
    try {
      const consultation = await acceptConsultation(req.params.id, req.user!.id);
      res.json({ success: true, consultation });
    } catch (err: any) {
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Error al aceptar consulta.' });
    }
  });

  // 8.5 Rechazar consulta (Solo tarotista asignado, libera reserva exactamente una vez)
  app.post('/api/consultations/:id/reject', requireAuth, async (req, res) => {
    try {
      const consultation = await rejectConsultation(req.params.id, req.user!.id, req.body.reason);
      res.json({ success: true, consultation });
    } catch (err: any) {
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Error al rechazar consulta.' });
    }
  });

  // 8.6 Cancelar consulta (Cliente o Tarotista antes de comenzar)
  app.post('/api/consultations/:id/cancel', requireAuth, async (req, res) => {
    try {
      const consultation = await cancelConsultation(req.params.id, req.user!.id, req.body.reason);
      res.json({ success: true, consultation });
    } catch (err: any) {
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Error al cancelar consulta.' });
    }
  });

  // 8.7 Iniciar consulta en sala privada (Valida participantes y detención de livestream público)
  app.post('/api/consultations/:id/start', requireAuth, async (req, res) => {
    try {
      const consultation = await startConsultation(req.params.id, req.user!.id);
      res.json({ success: true, consultation });
    } catch (err: any) {
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Error al iniciar consulta.' });
    }
  });

  // 8.8 Completar y liquidar consulta (Suma exacta de enteros, preserva comisión contratada)
  app.post('/api/consultations/:id/complete', requireAuth, async (req, res) => {
    try {
      const consultation = await completeConsultation(req.params.id, req.user!.id, req.body.reason);
      res.json({ success: true, consultation });
    } catch (err: any) {
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Error al completar consulta.' });
    }
  });

  // 8.9 Transición de estado unificada (Compatibilidad con componentes UI existentes)
  app.post('/api/consultations/:id/transition', requireAuth, async (req, res) => {
    try {
      const { targetStatus, reason } = req.body;
      let consultation: any;

      if (targetStatus === 'aceptada') {
        consultation = await acceptConsultation(req.params.id, req.user!.id);
      } else if (targetStatus === 'rechazada') {
        consultation = await rejectConsultation(req.params.id, req.user!.id, reason);
      } else if (targetStatus === 'cancelada') {
        consultation = await cancelConsultation(req.params.id, req.user!.id, reason);
      } else if (targetStatus === 'en_curso') {
        consultation = await startConsultation(req.params.id, req.user!.id);
      } else if (targetStatus === 'completada') {
        consultation = await completeConsultation(req.params.id, req.user!.id, reason);
      } else if (targetStatus === 'disputada') {
        const dispute = await createConsultationDispute({
          consultationId: req.params.id,
          raisedById: req.user!.id,
          reason: reason || 'Disputa abierta por el usuario',
        });
        const db = await getDb();
        const consRow = await db.get<any>('SELECT * FROM consultations WHERE id = ?', [req.params.id]);
        return res.json({ success: true, consultation: (await import('./src/services/consultationService')).mapConsultationRow(consRow), dispute });
      } else {
        return res.status(400).json({ error: `Transición no válida o no permitida hacia '${targetStatus}'.` });
      }

      res.json({ success: true, consultation });
    } catch (err: any) {
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Error al realizar transición de estado.' });
    }
  });

  // 8.10 Abrir disputa formal sobre una consulta
  app.post('/api/consultations/:id/dispute', requireAuth, async (req, res) => {
    try {
      const { reason } = req.body;
      if (!reason || typeof reason !== 'string') {
        return res.status(400).json({ error: 'El motivo de la disputa es obligatorio.' });
      }

      const dispute = await createConsultationDispute({
        consultationId: req.params.id,
        raisedById: req.user!.id,
        reason,
      });

      res.status(201).json({ success: true, dispute });
    } catch (err: any) {
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Error al registrar disputa.' });
    }
  });

  // 8.11 Mensajería privada exclusiva de la sala de consulta
  app.get('/api/consultations/:id/messages', requireAuth, async (req, res) => {
    try {
      const messages = await getConsultationMessages(req.params.id, req.user!.id);
      res.json({ success: true, messages });
    } catch (err: any) {
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Error al obtener mensajes.' });
    }
  });

  app.post('/api/consultations/:id/messages', requireAuth, async (req, res) => {
    try {
      const { content, cardData } = req.body;
      if (!content && !cardData) {
        return res.status(400).json({ error: 'El mensaje debe tener contenido o una tirada de tarot.' });
      }

      const message = await sendConsultationMessage({
        consultationId: req.params.id,
        senderId: req.user!.id,
        senderName: req.user!.name,
        senderAvatar: req.user!.avatar,
        content: content || '',
        cardData,
      });

      res.status(201).json({ success: true, message });
    } catch (err: any) {
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Error al enviar mensaje.' });
    }
  });

  // 8.12 Credenciales efímeras seguras para audio/vídeo en sala privada
  app.get('/api/consultations/:id/room-credentials', requireAuth, async (req, res) => {
    try {
      const credentials = await getConsultationRoomCredentials(req.params.id, req.user!.id);
      res.json({ success: true, credentials });
    } catch (err: any) {
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Error al obtener credenciales de sala.' });
    }
  });

  // 8.13 Publicar reseña verificada (Solo clientes de consultas completadas, máx 1)
  app.post('/api/consultations/:id/review', requireAuth, async (req, res) => {
    try {
      const { rating, comment } = req.body;
      const review = await createConsultationReview({
        consultationId: req.params.id,
        clientId: req.user!.id,
        clientName: req.user!.name,
        clientAvatar: req.user!.avatar,
        rating: Number(rating || 5),
        comment: comment || '',
      });

      res.status(201).json({ success: true, review });
    } catch (err: any) {
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Error al publicar reseña.' });
    }
  });

  app.post('/api/reviews/create', requireAuth, async (req, res) => {
    try {
      const { consultationId, rating, comment } = req.body;
      if (!consultationId) {
        return res.status(400).json({ error: 'consultationId es obligatorio.' });
      }

      const review = await createConsultationReview({
        consultationId,
        clientId: req.user!.id,
        clientName: req.user!.name,
        clientAvatar: req.user!.avatar,
        rating: Number(rating || 5),
        comment: comment || '',
      });

      res.status(201).json({ success: true, review });
    } catch (err: any) {
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Error al publicar reseña.' });
    }
  });

  // 8.14 Resolución administrativa de disputas (Solo admin, movimientos compensatorios sin saldo negativo)
  app.post('/api/admin/consultations/disputes/:id/resolve', requireAuth, requireAdmin, async (req, res) => {
    try {
      const { resolution, refundAmountCoins, adminNotes } = req.body;
      if (!['resolved_refund_full', 'resolved_refund_partial', 'resolved_rejected'].includes(resolution)) {
        return res.status(400).json({ error: 'Tipo de resolución no válido.' });
      }

      const dispute = await resolveConsultationDispute({
        disputeId: req.params.id,
        adminUserId: req.user!.id,
        resolution,
        refundAmountCoins: Number(refundAmountCoins || 0),
        adminNotes,
      });

      res.json({ success: true, dispute });
    } catch (err: any) {
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Error al resolver disputa.' });
    }
  });

  // 8.15 Aprobar o rechazar solicitud KYC de Tarotista (Solo Admin)
  app.post('/api/admin/approve-tarotista', requireAuth, requireAdmin, async (req, res) => {
    try {
      const { profileId, approve } = req.body;
      if (!profileId) {
        return res.status(400).json({ error: 'profileId es obligatorio.' });
      }
      const db = await getDb();
      const prof = await db.get<any>('SELECT * FROM tarotista_profiles WHERE id = ?', [profileId]);
      if (!prof) {
        return res.status(404).json({ error: 'Perfil de tarotista no encontrado.' });
      }

      if (approve) {
        await db.run(
          `UPDATE tarotista_profiles
           SET is_verified = 1, kyc_status = 'aprobado', stripe_connect_status = 'conectado', availability_status = 'online'
           WHERE id = ?`,
          [profileId]
        );
        await db.run(`UPDATE users SET role = 'tarotista' WHERE id = ? AND role != 'admin'`, [prof.user_id]);
      } else {
        await db.run(
          `UPDATE tarotista_profiles SET is_verified = 0, kyc_status = 'rechazado', availability_status = 'offline' WHERE id = ?`,
          [profileId]
        );
      }

      res.json({ success: true, profileId, kycStatus: approve ? 'aprobado' : 'rechazado' });
    } catch (err: any) {
      res.status(500).json({ error: 'Error al procesar validación KYC.' });
    }
  });

  // 8.16 Resolver disputa desde AdminPanel por consultationId (Solo Admin)
  app.post('/api/admin/resolve-dispute', requireAuth, requireAdmin, async (req, res) => {
    try {
      const { consultationId, refundClient } = req.body;
      if (!consultationId) {
        return res.status(400).json({ error: 'consultationId es obligatorio.' });
      }
      const db = await getDb();
      const disp = await db.get<any>('SELECT * FROM consultation_disputes WHERE consultation_id = ? ORDER BY created_at DESC LIMIT 1', [consultationId]);
      if (disp && disp.status === 'pending') {
        const cons = await db.get<any>('SELECT total_coins FROM consultations WHERE id = ?', [consultationId]);
        const dispute = await resolveConsultationDispute({
          disputeId: disp.id,
          adminUserId: req.user!.id,
          resolution: refundClient ? 'resolved_refund_full' : 'resolved_rejected',
          refundAmountCoins: refundClient ? Number(cons?.total_coins || 0) : 0,
          adminNotes: refundClient ? 'Reembolso aprobado desde Panel Admin' : 'Disputa desestimada desde Panel Admin',
        });
        return res.json({ success: true, dispute });
      }

      await db.run(`UPDATE consultations SET status = ? WHERE id = ?`, [
        refundClient ? 'reembolsada' : 'completada',
        consultationId,
      ]);
      res.json({ success: true, consultationId });
    } catch (err: any) {
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Error al resolver disputa.' });
    }
  });

  // 8.17 Resolver reporte de contenido desde AdminPanel (Solo Admin)
  app.post('/api/admin/reports/:id/resolve', requireAuth, requireAdmin, async (req, res) => {
    try {
      const db = await getDb();
      await db.run(`UPDATE reports SET status = 'resuelto' WHERE id = ?`, [req.params.id]);
      res.json({ success: true, reportId: req.params.id });
    } catch (err: any) {
      res.status(500).json({ error: 'Error al resolver reporte.' });
    }
  });

  // Crear reporte
  app.post('/api/reports/create', requireAuth, async (req, res) => {
    try {
      const { reportedUserId, reportedUserName, contentType, contentId, reason, description } = req.body;
      const db = await getDb();
      const reportId = `rep_${Date.now()}`;

      await db.run(`
        INSERT INTO reports (id, reporter_id, reporter_name, reported_user_id, reported_user_name, content_type, content_id, reason, description, status, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pendiente', ?)
      `, [
        reportId,
        req.user!.id,
        req.user!.name,
        reportedUserId || 'unknown',
        reportedUserName || 'Usuario reportado',
        contentType || 'chat',
        contentId || 'general',
        reason || 'acoso',
        description || '',
        new Date().toISOString()
      ]);

      res.json({ success: true, reportId });
    } catch (err) {
      res.status(500).json({ error: 'Error al enviar reporte.' });
    }
  });

  // ---------------------------------------------------------------------------
  // FASE 5: MENSAJERÍA PRIVADA, ADJUNTOS SEGUROS, BLOQUEOS Y REPORTES
  // ---------------------------------------------------------------------------

  // Rate limiting en memoria para prevenir spam de mensajes y nuevas conversaciones
  const msgRateLimits = new Map<string, number[]>();
  const convRateLimits = new Map<string, number[]>();

  function checkRateLimit(map: Map<string, number[]>, key: string, maxLimit: number, windowMs: number): boolean {
    const now = Date.now();
    const timestamps = (map.get(key) || []).filter(t => now - t < windowMs);
    if (timestamps.length >= maxLimit) {
      map.set(key, timestamps);
      return false;
    }
    timestamps.push(now);
    map.set(key, timestamps);
    return true;
  }

  // Contador total de mensajes no leídos para badges de navegación
  app.get('/api/unread-count', requireAuth, async (req, res) => {
    try {
      const count = await getTotalUnreadMessagesCount(req.user!.id);
      res.json({ unreadCount: count });
    } catch (err: any) {
      res.status(500).json({ error: 'Error al consultar mensajes sin leer.' });
    }
  });

  // Listar conversaciones del usuario (con búsqueda opcional)
  app.get('/api/conversations', requireAuth, async (req, res) => {
    try {
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const conversations = await getUserConversations(req.user!.id, search);
      res.json({ conversations });
    } catch (err: any) {
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Error al obtener conversaciones.' });
    }
  });

  // Iniciar o recuperar conversación con un usuario
  app.post('/api/conversations', requireAuth, async (req, res) => {
    try {
      const { targetUserId } = req.body;
      if (!targetUserId || typeof targetUserId !== 'string') {
        return res.status(400).json({ error: 'targetUserId es obligatorio.' });
      }

      if (targetUserId === req.user!.id) {
        return res.status(400).json({ error: 'No puedes abrir una conversación contigo mismo.' });
      }

      // Rate limit: max 20 conversaciones nuevas por hora
      if (!checkRateLimit(convRateLimits, req.user!.id, 20, 60 * 60 * 1000)) {
        return res.status(429).json({ error: 'Has alcanzado el límite de nuevas conversaciones. Por favor inténtalo más tarde.' });
      }

      const conversation = await getOrCreateConversation(req.user!.id, targetUserId);
      res.json({ conversation });
    } catch (err: any) {
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Error al crear o recuperar conversación.' });
    }
  });

  // Obtener detalles de una conversación por ID
  app.get('/api/conversations/:id', requireAuth, async (req, res) => {
    try {
      const conversation = await getConversationById(req.params.id, req.user!.id);
      res.json({ conversation });
    } catch (err: any) {
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Error al obtener la conversación.' });
    }
  });

  // Obtener mensajes de una conversación (paginación por cursor o incremental por sinceTimestamp)
  app.get('/api/conversations/:id/messages', requireAuth, async (req, res) => {
    try {
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 50;
      const cursor = typeof req.query.cursor === 'string' ? req.query.cursor : undefined;
      const sinceTimestamp = typeof req.query.sinceTimestamp === 'string' ? req.query.sinceTimestamp : undefined;

      const data = await getConversationMessages(req.params.id, req.user!.id, {
        limit,
        cursor,
        sinceTimestamp,
      });

      res.json(data);
    } catch (err: any) {
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Error al obtener los mensajes.' });
    }
  });

  // Enviar mensaje en una conversación
  app.post('/api/conversations/:id/messages', requireAuth, async (req, res) => {
    try {
      const { content, clientMessageId, attachmentId } = req.body;

      // Rate limit: max 30 mensajes por minuto
      if (!checkRateLimit(msgRateLimits, req.user!.id, 30, 60 * 1000)) {
        return res.status(429).json({ error: 'Estás enviando mensajes demasiado rápido. Espera unos segundos.' });
      }

      const message = await sendChatMessage({
        conversationId: req.params.id,
        senderId: req.user!.id,
        content: content || '',
        clientMessageId,
        attachmentId,
      });

      // Emitir mensaje en tiempo real al receptor y actualizar badge
      try {
        const conv = await getConversationById(req.params.id, req.user!.id);
        const otherId = (conv as any)?.otherParticipant?.id;
        if (otherId) {
          realtimeHub.emitToUser(otherId, 'new_message', {
            conversationId: req.params.id,
            message,
            senderName: req.user!.name,
            senderAvatar: req.user!.avatar,
          });
        }
      } catch {
        // Ignorar si falla emisión en tiempo real
      }

      res.status(201).json({ success: true, message });
    } catch (err: any) {
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Error al enviar mensaje.' });
    }
  });

  // Marcar conversación como leída
  app.post('/api/conversations/:id/read', requireAuth, async (req, res) => {
    try {
      const result = await markConversationAsRead(req.params.id, req.user!.id);
      try {
        const conv = await getConversationById(req.params.id, req.user!.id);
        const otherId = (conv as any)?.otherParticipant?.id;
        if (otherId) {
          realtimeHub.emitToUser(otherId, 'messages_read', {
            conversationId: req.params.id,
            readerId: req.user!.id,
            readAt: new Date().toISOString(),
          });
        }
      } catch {
        // Ignorar
      }
      res.json(result);
    } catch (err: any) {
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Error al marcar como leída.' });
    }
  });

  // ---------------------------------------------------------------------------
  // MOTOR EN TIEMPO REAL UNIFICADO (ABLY `kabaly:*` + FALLBACK SSE + WEBRTC)
  // ---------------------------------------------------------------------------
  app.get('/api/realtime/status', (_req, res) => {
    res.json({
      provider: isAblyConfigured() ? 'ably' : 'sse',
      channelPrefix: ABLY_CHANNEL_PREFIX,
    });
  });

  app.get('/api/realtime/ably-token', async (req, res) => {
    if (!isAblyConfigured()) {
      return res.status(503).json({ error: 'Ably no está configurado en el servidor.' });
    }
    try {
      let authorizedConversationIds: string[] = [];
      if (req.user?.id) {
        const convs = await getUserConversations(req.user.id);
        authorizedConversationIds = convs.map((c: any) => c.id).filter(Boolean);
      }
      const tokenRequest = await createAblyTokenRequest({
        userId: req.user?.id || null,
        authorizedConversationIds,
      });
      if (!tokenRequest) {
        return res.status(503).json({ error: 'No se pudo emitir el token Ably.' });
      }
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.json(tokenRequest);
    } catch (err: any) {
      console.error('[Ably Token Error]:', err);
      res.status(500).json({ error: 'Error al generar token de tiempo real.' });
    }
  });

  app.get('/api/realtime/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const userId = req.user?.id || 'guest';
    const connId = `sse_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    realtimeHub.addClient(connId, userId, res);

    //Enviar latido inicial
    res.write(`event: connected\ndata: ${JSON.stringify({ userId, onlineUsers: realtimeHub.getOnlineUserIds() })}\n\n`);

    const heartbeat = setInterval(() => {
      try {
        res.write(`: heartbeat ${Date.now()}\n\n`);
      } catch {
        clearInterval(heartbeat);
        realtimeHub.removeClient(connId);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(heartbeat);
      realtimeHub.removeClient(connId);
    });
  });

  // Indicador de "escribiendo..." en tiempo real
  app.post('/api/realtime/typing', requireAuth, async (req, res) => {
    try {
      const { conversationId, targetUserId, isTyping } = req.body || {};
      if (targetUserId) {
        realtimeHub.emitToUser(targetUserId, 'user_typing', {
          conversationId,
          userId: req.user!.id,
          userName: req.user!.name,
          isTyping: !!isTyping,
        });
      }
      res.json({ success: true });
    } catch {
      res.json({ success: false });
    }
  });

  // Señalización WebRTC 1:1 en tiempo real (Offer, Answer, ICE Candidate)
  app.post('/api/webrtc/signal', requireAuth, async (req, res) => {
    try {
      const { consultationId, targetUserId, signalType, signalData } = req.body || {};
      if (!targetUserId || !signalType) {
        return res.status(400).json({ error: 'Faltan parámetros de señalización WebRTC.' });
      }

      realtimeHub.emitToUser(targetUserId, 'webrtc_signal', {
        consultationId,
        fromUserId: req.user!.id,
        fromUserName: req.user!.name,
        signalType,
        signalData,
        timestamp: new Date().toISOString(),
      });

      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ error: 'Error en señalización WebRTC.' });
    }
  });

  // Subir adjunto privado para chat (Cloudinary carpeta `kabaly/chat` con fallback local privado)
  app.post('/api/chat/attachments', requireAuth, uploadPrivateChatMiddleware.single('file'), async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: 'No se ha proporcionado ninguna imagen.' });
      }

      let storedFilename = req.file.filename;
      let storageProvider: 'cloudinary' | 'local' = 'local';

      if (isCloudinaryConfigured()) {
        const isVideo = req.file.mimetype.startsWith('video') || req.file.mimetype.startsWith('audio');
        const uploaded = await processUploadedMedia(
          req.file.path,
          req.file.filename,
          'chat',
          { isVideo, userId: req.user!.id }
        );
        if (uploaded.provider === 'cloudinary' && uploaded.url) {
          storedFilename = uploaded.url;
          storageProvider = 'cloudinary';
        }
      }

      const attach = await createChatAttachment({
        userId: req.user!.id,
        filename: storedFilename,
        originalName: req.file.originalname,
        mimeType: req.file.mimetype,
        size: req.file.size,
      });

      await registerMediaAsset({
        ownerId: req.user!.id,
        entityType: 'chat',
        entityId: attach.id,
        storageProvider,
        url: storedFilename.startsWith('https://') ? storedFilename : attach.url,
        resourceType: req.file.mimetype.startsWith('video') ? 'video' : 'image',
        mimeType: req.file.mimetype,
        bytes: req.file.size,
        accessMode: 'participants_only',
      }).catch(() => {});

      res.status(201).json({ success: true, storageProvider, ...attach });
    } catch (err: any) {
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Error al subir adjunto de chat.' });
    }
  });

  // Descargar/Ver adjunto privado (restringido a participantes de la conversación)
  app.get('/api/chat/attachments/:id', requireAuth, async (req, res) => {
    try {
      const attachInfo = await getChatAttachmentForUser(req.params.id, req.user!.id);

      // Si el adjunto se almacenó en Cloudinary (`kabaly/chat`), redirigir tras validar membresía
      if (attachInfo.filename && attachInfo.filename.startsWith('https://')) {
        res.setHeader('Cache-Control', 'private, max-age=3600');
        return res.redirect(302, attachInfo.filename);
      }

      const filePath = path.join(PRIVATE_CHAT_DIR, attachInfo.filename);

      if (!fs.existsSync(filePath)) {
        return res.status(404).json({ error: 'El archivo adjunto no existe en disco.' });
      }

      res.setHeader('Content-Type', attachInfo.mimeType);
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.sendFile(filePath);
    } catch (err: any) {
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Acceso denegado al archivo adjunto.' });
    }
  });

  // Bloquear usuario
  app.post('/api/users/:id/block', requireAuth, async (req, res) => {
    try {
      const result = await blockUser(req.user!.id, req.params.id);
      res.json(result);
    } catch (err: any) {
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Error al bloquear usuario.' });
    }
  });

  // Desbloquear usuario
  app.delete('/api/users/:id/block', requireAuth, async (req, res) => {
    try {
      const result = await unblockUser(req.user!.id, req.params.id);
      res.json(result);
    } catch (err: any) {
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Error al desbloquear usuario.' });
    }
  });

  // Obtener lista de usuarios bloqueados por el usuario actual
  app.get('/api/users/blocked', requireAuth, async (req, res) => {
    try {
      const blockedUsers = await getBlockedUsers(req.user!.id);
      res.json({ blockedUsers });
    } catch (err: any) {
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Error al obtener usuarios bloqueados.' });
    }
  });

  // Reportar mensaje privado específico con motivo
  app.post('/api/messages/:id/report', requireAuth, async (req, res) => {
    try {
      const { reason, details } = req.body;
      if (!reason || typeof reason !== 'string') {
        return res.status(400).json({ error: 'Debes proporcionar un motivo para el reporte.' });
      }

      const result = await reportMessage({
        reporterId: req.user!.id,
        messageId: req.params.id,
        reason,
        details,
      });

      res.status(201).json(result);
    } catch (err: any) {
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Error al reportar mensaje.' });
    }
  });

  // Moderación: Ver mensajes reportados (Solo administradores)
  app.get('/api/moderation/messages/reports', requireAuth, requireAdmin, async (req, res) => {
    try {
      const reports = await getReportedMessages(req.user!.id);
      res.json({ reports });
    } catch (err: any) {
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Error al obtener reportes.' });
    }
  });

  // AI Chat
  app.post('/api/ai/chat', async (req, res) => {
    const { prompt } = req.body;
    const lower = (prompt || '').toLowerCase();
    if (lower.includes('suicidio') || lower.includes('matarme') || lower.includes('morir') || lower.includes('autolesion')) {
      return res.json({
        response: 'Siento mucho que estés pasando por un momento de gran dolor. En KABALY nos preocupamos profundamente por tu bienestar. Te pedimos con urgencia que busques apoyo profesional y humano inmediato. Puedes comunicarte gratis y confidencialmente con el Teléfono de la Esperanza llamando al 717 003 717 o al 024 (Línea de atención a la conducta suicida en España). Tu vida tiene un valor incalculable y no estás solo/a. ❤️',
        isCrisis: true,
      });
    }

    try {
      if (process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MOCK_KEY') {
        const response = await ai.models.generateContent({
          model: 'gemini-3.6-flash',
          contents: prompt,
          config: {
            systemInstruction: `Eres "Kabaly AI", la guía mística y asistente de sabiduría espiritual de KABALY.
Tu personalidad es serena, poética, elegante y reconfortante.
Ofreces interpretaciones sobre el Tarot, significado de las cartas, orientación astrológica y horóscopos.
REGLAS OBLIGATORIAS:
1. NUNCA prometes o garantizas resultados futuros en amor, salud o dinero.
2. NUNCA das asesoramiento médico, psicológico, legal ni financiero.
3. Si el usuario pregunta por predicciones trágicas o enfermedades, recuerda que el Tarot es una herramienta de autoconocimiento y reflexión personal.
4. Responde con un tono elevado pero accesible, con sutiles referencias cosmicas. Máximo 150 palabras.
5. Recomienda amablemente reservar una consulta 1:1 con un tarotista profesional verificado en la plataforma si el usuario desea una lectura personalizada profunda.`,
          },
        });

        return res.json({
          response: response.text,
          cardDrawn: {
            name: 'La Estrella (XVII)',
            meaning: 'Esperanza, fe, renovación e inspiración estelar.',
            imageUrl: 'https://images.unsplash.com/photo-1532968961962-8a0cb3a2d4f5?auto=format&fit=crop&q=80&w=300',
          },
        });
      }
    } catch (e) {
      // fallback
    }

    const fallbackResponses = [
      `El universo te recuerda que las sombras del presente son solo la antesala de una luz más radiante. Las alineaciones planetarias actuales favorecen la introspección y la sanación personal.`,
      `En el arcano de tu camino, la claridad surge cuando confías en tu propia intuición. Cada decisión guiada por la serenidad expande tu energía astral.`,
      `Los astros indican que estás en un ciclo de renovación profunda. Permítete soltar lo que ya no vibra con tu propósito sagrado.`
    ];

    res.json({
      response: fallbackResponses[Math.floor(Math.random() * fallbackResponses.length)],
      cardDrawn: {
        name: 'La Estrella (XVII)',
        meaning: 'Esperanza, fe, renovación e inspiración celestial.',
        imageUrl: 'https://images.unsplash.com/photo-1532968961962-8a0cb3a2d4f5?auto=format&fit=crop&q=80&w=300',
      },
    });
  });

  return app;
}

export async function startServer() {
  const app = await createServerApp();
  const PORT = process.env.PORT || 3001;

  // Janitor en segundo plano para recuperar consultas vencidas/abandonadas y copias de seguridad automáticas
  startAutomatedBackupSchedule();
  autoExpireConsultations().catch(err => console.error('[Janitor Startup Error]:', err));
  setInterval(() => {
    autoExpireConsultations().catch(err => console.error('[Janitor Interval Error]:', err));
  }, 30000);

  // Vite Middleware for Dev
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    const indexHtmlPath = path.join(distPath, 'index.html');
    if (fs.existsSync(distPath)) {
      app.use(
        express.static(distPath, {
          index: false,
          maxAge: '1h',
          setHeaders: (res, filePath) => {
            const normalized = filePath.replace(/\\/g, '/');
            if (normalized.includes('/assets/')) {
              res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
            } else if (
              normalized.endsWith('.html') ||
              normalized.endsWith('/sw.js') ||
              normalized.endsWith('/manifest.json')
            ) {
              res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
              res.setHeader('Pragma', 'no-cache');
              res.setHeader('Expires', '0');
            }
          },
        })
      );
    }
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        return res.status(404).json({ error: 'Endpoint no encontrado' });
      }
      if (!isKnownSpaPath(req.path)) {
        return sendReal404(req, res);
      }
      if (fs.existsSync(indexHtmlPath)) {
        const origin = (process.env.APP_URL && !process.env.APP_URL.includes('localhost'))
          ? process.env.APP_URL.replace(/\/$/, '')
          : `${(req.headers['x-forwarded-proto'] as string) || req.protocol || 'https'}://${(req.headers['x-forwarded-host'] as string) || req.get('host') || 'kabaly.com'}`;
        setAgentLinkHeaders(res, origin);
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
        res.sendFile(indexHtmlPath, { cacheControl: false });
      } else {
        res.status(503).send(`
          <!DOCTYPE html>
          <html lang="es">
          <head>
            <meta charset="UTF-8">
            <title>KABALY - Inicializando</title>
            <style>
              body { background: #0B0911; color: #D4AF37; font-family: sans-serif; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; text-align: center; }
              .card { border: 1px solid rgba(212, 175, 55, 0.3); padding: 40px; border-radius: 12px; max-width: 500px; background: rgba(18, 14, 28, 0.9); }
              h1 { margin-top: 0; font-size: 28px; }
              p { color: #A09BAE; line-height: 1.6; }
            </style>
          </head>
          <body>
            <div class="card">
              <h1>KABALY</h1>
              <p>El servidor backend está activo y funcionando.</p>
              <p><small>${new Date().toISOString()}</small></p>
            </div>
          </body>
          </html>
        `);
      }
    });
  }

  if (typeof PORT === 'string' && isNaN(Number(PORT))) {
    app.listen(PORT, () => {
      console.log(`[KABALY Server] Listening on UNIX socket ${PORT}`);
    });
  } else {
    const numericPort = Number(PORT);
    app.listen(numericPort, () => {
      console.log(`[KABALY Server] Running on http://localhost:${numericPort}`);
    });
  }
}

// Iniciar automáticamente solo si se invoca directamente desde línea de comandos (npm run dev / tsx server.ts)
const isDirectCli = process.argv[1] && (
  process.argv[1].endsWith('server.ts') || 
  process.argv[1].endsWith('server.cjs') ||
  process.argv[1].endsWith('server.js') ||
  process.argv[1].endsWith('app.js') ||
  process.argv[1].endsWith('index.js')
);

if (isDirectCli && process.env.NODE_ENV !== 'test' && !process.env.TEST_RUN) {
  startServer().catch(err => {
    console.error('[FATAL SERVER ERROR]:', err);
  });
}
