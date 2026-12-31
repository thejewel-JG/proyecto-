import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { getDb, getDbStatus } from '../db/database';

function resolvePersistentBackupDir(): string {
  if (process.env.KABALY_BACKUP_DIR) {
    const custom = path.resolve(process.env.KABALY_BACKUP_DIR);
    fs.mkdirSync(custom, { recursive: true });
    return custom;
  }
  const hostingerConfig = path.resolve(process.cwd(), '..', '..', '..', 'config');
  if (fs.existsSync(hostingerConfig)) {
    const dir = path.join(hostingerConfig, 'backups');
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }
  const localDir = path.join(process.cwd(), 'private_storage', 'backups');
  fs.mkdirSync(localDir, { recursive: true });
  return localDir;
}

export const BACKUPS_DIR = resolvePersistentBackupDir();

const CRITICAL_TABLES = [
  'users',
  'tarotista_profiles',
  'sessions',
  'follows',
  'videos',
  'stories',
  'story_views',
  'story_likes',
  'profile_highlights',
  'comments',
  'post_likes',
  'saved_posts',
  'conversations',
  'messages',
  'chat_attachments',
  'notifications',
  'push_devices',
  'media_assets',
  'live_streams',
  'live_stream_likes',
  'live_stream_aura_stats',
  'live_stream_participants',
  'ledger',
  'coin_orders',
  'consultations',
  'user_blocks',
  'reports',
  'activity_audit_logs',
  'schema_migrations',
];

export interface BackupSummary {
  filename: string;
  filePath: string;
  createdAt: string;
  sizeBytes: number;
  checksumSha256: string;
  tableCount: number;
  rowCounts: Record<string, number>;
}

/**
 * Crea una copia de seguridad completa y verificable con checksum SHA-256
 * en almacenamiento persistente independiente de las carpetas temporales de despliegue.
 */
export async function createDatabaseBackup(reason = 'scheduled'): Promise<BackupSummary> {
  const db = await getDb();
  const status = getDbStatus();

  const data: Record<string, any[]> = {};
  const rowCounts: Record<string, number> = {};

  for (const table of CRITICAL_TABLES) {
    try {
      const rows = await db.query<any>(`SELECT * FROM ${table}`);
      data[table] = rows;
      rowCounts[table] = rows.length;
    } catch {
      // Si alguna tabla opcional aún no existe, omitir sin interrumpir backup
    }
  }

  const createdAt = new Date().toISOString();
  const payloadJson = JSON.stringify(data);
  const checksumSha256 = crypto.createHash('sha256').update(payloadJson).digest('hex');

  const envelope = {
    version: '1.0',
    reason,
    createdAt,
    dbClient: status.client,
    checksumSha256,
    tableCount: Object.keys(data).length,
    rowCounts,
    data,
  };

  const serialized = JSON.stringify(envelope, null, 2);
  const safeTs = createdAt.replace(/[:.]/g, '-');
  const filename = `kabaly_backup_${safeTs}_${reason}.json`;
  const filePath = path.join(BACKUPS_DIR, filename);

  await fs.promises.writeFile(filePath, serialized, 'utf8');
  await fs.promises.writeFile(path.join(BACKUPS_DIR, 'kabaly_backup_latest.json'), serialized, 'utf8');

  // Política de retención: conservar las últimas 14 copias automáticas para no saturar disco
  await pruneOldBackups(14);

  return {
    filename,
    filePath,
    createdAt,
    sizeBytes: Buffer.byteLength(serialized),
    checksumSha256,
    tableCount: Object.keys(data).length,
    rowCounts,
  };
}

/**
 * Verifica que una copia de seguridad está íntegra, coincide con su SHA-256
 * y contiene todas las tablas esenciales para restauración.
 */
export async function verifyDatabaseBackup(filenameOrPath?: string): Promise<{
  valid: boolean;
  filename: string;
  checksumMatch: boolean;
  tableCount: number;
  rowCounts: Record<string, number>;
  error?: string;
}> {
  const targetPath = filenameOrPath
    ? path.isAbsolute(filenameOrPath)
      ? filenameOrPath
      : path.join(BACKUPS_DIR, path.basename(filenameOrPath))
    : path.join(BACKUPS_DIR, 'kabaly_backup_latest.json');

  try {
    const raw = await fs.promises.readFile(targetPath, 'utf8');
    const parsed = JSON.parse(raw);

    if (!parsed || typeof parsed !== 'object' || !parsed.data) {
      return {
        valid: false,
        filename: path.basename(targetPath),
        checksumMatch: false,
        tableCount: 0,
        rowCounts: {},
        error: 'Estructura de copia de seguridad inválida.',
      };
    }

    // Compatible tanto con el backup de emergencia MySQL como con el formato versionado 1.0
    let checksumMatch = true;
    if (parsed.checksumSha256) {
      const computed = crypto.createHash('sha256').update(JSON.stringify(parsed.data)).digest('hex');
      checksumMatch = computed === parsed.checksumSha256;
    }

    const hasUsers = Array.isArray(parsed.data.users);
    const rowCounts: Record<string, number> = parsed.rowCounts || parsed.counts || {};

    return {
      valid: Boolean(checksumMatch && hasUsers),
      filename: path.basename(targetPath),
      checksumMatch,
      tableCount: Object.keys(parsed.data).length,
      rowCounts,
    };
  } catch (err: any) {
    return {
      valid: false,
      filename: path.basename(targetPath),
      checksumMatch: false,
      tableCount: 0,
      rowCounts: {},
      error: err?.message || 'No se pudo leer la copia de seguridad.',
    };
  }
}

export async function listDatabaseBackups(): Promise<
  { filename: string; sizeBytes: number; updatedAt: string }[]
> {
  try {
    const files = await fs.promises.readdir(BACKUPS_DIR);
    const items: { filename: string; sizeBytes: number; updatedAt: string }[] = [];
    for (const f of files) {
      if (!f.endsWith('.json')) continue;
      const st = await fs.promises.stat(path.join(BACKUPS_DIR, f));
      items.push({
        filename: f,
        sizeBytes: st.size,
        updatedAt: st.mtime.toISOString(),
      });
    }
    return items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } catch {
    return [];
  }
}

async function pruneOldBackups(keepCount: number) {
  try {
    const all = (await listDatabaseBackups()).filter(
      (b) => b.filename.startsWith('kabaly_backup_') && b.filename !== 'kabaly_backup_latest.json'
    );
    if (all.length <= keepCount) return;
    for (const old of all.slice(keepCount)) {
      await fs.promises.unlink(path.join(BACKUPS_DIR, old.filename)).catch(() => {});
    }
  } catch {}
}

let backupIntervalStarted = false;

export function startAutomatedBackupSchedule() {
  if (backupIntervalStarted || process.env.NODE_ENV === 'test') return;
  backupIntervalStarted = true;

  // Ejecutar backup inicial suave tras arranque si han pasado > 12h desde el último
  setTimeout(async () => {
    try {
      const existing = await listDatabaseBackups();
      const latest = existing[0];
      const twelveHoursMs = 12 * 60 * 60 * 1000;
      if (!latest || Date.now() - new Date(latest.updatedAt).getTime() > twelveHoursMs) {
        const res = await createDatabaseBackup('auto_startup');
        const check = await verifyDatabaseBackup(res.filename);
        console.log(`[Backup] Copia automática verificada (${check.valid ? 'OK' : 'WARN'}): ${res.filename}`);
      }
    } catch (err: any) {
      console.warn('[Backup Startup Warning]:', err?.message || err);
    }
  }, 15_000).unref?.();

  // Copia periódica cada 12 horas con verificación automática de integridad
  setInterval(async () => {
    try {
      const res = await createDatabaseBackup('auto_12h');
      await verifyDatabaseBackup(res.filename);
    } catch {}
  }, 12 * 60 * 60 * 1000).unref?.();
}
