import { Request, Response, NextFunction } from 'express';
import {
  getSessionUserWithRenewal,
  SESSION_COOKIE_NAME,
  SESSION_DURATION_DAYS,
  UserSessionData,
} from './authService';

// Extend Express Request to include authenticated user
declare global {
  namespace Express {
    interface Request {
      user?: UserSessionData | null;
      sessionToken?: string;
    }
  }
}

export async function attachUserMiddleware(req: Request, res: Response, next: NextFunction) {
  try {
    const cookieToken = req.cookies?.[SESSION_COOKIE_NAME];
    const headerToken = req.headers['x-kabaly-session'] as string | undefined;
    const authHeader = req.headers.authorization;
    const bearerToken = authHeader && authHeader.startsWith('Bearer ') ? authHeader.substring(7) : null;
    const token = cookieToken || headerToken || bearerToken;

    if (token) {
      const { user, renewed } = await getSessionUserWithRenewal(token);
      req.user = user;
      req.sessionToken = token;
      // Si la sesión se renovó automáticamente en BD o vino por cabecera sin cookie, refrescar cookie persistente
      if (user && (renewed || !cookieToken)) {
        setSessionCookie(res, token);
      }
    } else {
      req.user = null;
    }
  } catch (err) {
    req.user = null;
  }
  next();
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (!req.user) {
    return res.status(401).json({
      error: 'Autenticación requerida. Por favor, inicie sesión.',
      code: 'UNAUTHORIZED'
    });
  }
  next();
}

export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.user) {
    return res.status(401).json({
      error: 'Autenticación requerida.',
      code: 'UNAUTHORIZED'
    });
  }

  if (req.user.role !== 'admin') {
    return res.status(403).json({
      error: 'Acceso denegado: se requieren permisos de administrador.',
      code: 'FORBIDDEN'
    });
  }
  next();
}

export function setSessionCookie(res: Response, token: string) {
  const isHttps = res.req?.secure || res.req?.headers?.['x-forwarded-proto'] === 'https';
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: !!isHttps,
    sameSite: 'lax',
    maxAge: SESSION_DURATION_DAYS * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

export function clearSessionCookie(res: Response) {
  const isHttps = res.req?.secure || res.req?.headers?.['x-forwarded-proto'] === 'https';
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: !!isHttps,
    sameSite: 'lax',
    path: '/',
  });
}
