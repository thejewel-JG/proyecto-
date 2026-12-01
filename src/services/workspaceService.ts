import crypto from 'crypto';
import { getDb } from '../db/database';
import { WorkspaceItem } from '../types';

function mapWorkspaceRow(r: any): WorkspaceItem {
  return {
    id: r.id,
    userId: r.user_id,
    itemType: r.item_type,
    title: r.title,
    content: r.content || undefined,
    category: r.category || undefined,
    eventDate: r.event_date || undefined,
    fileUrl: r.file_url || undefined,
    status: r.status || 'active',
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export async function listUserWorkspaceItems(userId: string, itemType?: string): Promise<WorkspaceItem[]> {
  const db = await getDb();
  const rows = itemType
    ? await db.query<any>(
        'SELECT * FROM user_workspace_items WHERE user_id = ? AND item_type = ? ORDER BY updated_at DESC',
        [userId, itemType]
      )
    : await db.query<any>(
        'SELECT * FROM user_workspace_items WHERE user_id = ? ORDER BY updated_at DESC',
        [userId]
      );
  return rows.map(mapWorkspaceRow);
}

export async function createUserWorkspaceItem(
  userId: string,
  params: {
    itemType: 'project' | 'calendar' | 'content' | 'file' | 'history';
    title: string;
    content?: string;
    category?: string;
    eventDate?: string;
    fileUrl?: string;
    status?: string;
  }
): Promise<WorkspaceItem> {
  const db = await getDb();
  const allowedTypes = new Set(['project', 'calendar', 'content', 'file', 'history']);
  if (!allowedTypes.has(params.itemType)) {
    throw { status: 400, message: 'Tipo de elemento privado inválido.' };
  }
  const title = (params.title || '').trim();
  if (!title) {
    throw { status: 400, message: 'El título es obligatorio.' };
  }

  const id = `ws_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const now = new Date().toISOString();

  await db.run(
    `INSERT INTO user_workspace_items (
      id, user_id, item_type, title, content, category, event_date, file_url, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      userId,
      params.itemType,
      title,
      params.content || null,
      params.category || null,
      params.eventDate || null,
      params.fileUrl || null,
      params.status || 'active',
      now,
      now,
    ]
  );

  const row = await db.get<any>('SELECT * FROM user_workspace_items WHERE id = ? AND user_id = ?', [id, userId]);
  return mapWorkspaceRow(row);
}

export async function updateUserWorkspaceItem(
  userId: string,
  itemId: string,
  params: { title?: string; content?: string; category?: string; eventDate?: string; status?: string }
): Promise<WorkspaceItem> {
  const db = await getDb();
  const existing = await db.get<any>('SELECT * FROM user_workspace_items WHERE id = ?', [itemId]);
  if (!existing) {
    throw { status: 404, message: 'Elemento no encontrado.' };
  }
  if (existing.user_id !== userId) {
    throw { status: 403, message: 'Acceso denegado: este elemento pertenece a otro usuario.' };
  }

  const now = new Date().toISOString();
  await db.run(
    `UPDATE user_workspace_items
     SET title = ?, content = ?, category = ?, event_date = ?, status = ?, updated_at = ?
     WHERE id = ? AND user_id = ?`,
    [
      params.title !== undefined ? params.title.trim() : existing.title,
      params.content !== undefined ? params.content : existing.content,
      params.category !== undefined ? params.category : existing.category,
      params.eventDate !== undefined ? params.eventDate : existing.event_date,
      params.status !== undefined ? params.status : existing.status,
      now,
      itemId,
      userId,
    ]
  );

  const updated = await db.get<any>('SELECT * FROM user_workspace_items WHERE id = ? AND user_id = ?', [itemId, userId]);
  return mapWorkspaceRow(updated);
}

export async function deleteUserWorkspaceItem(userId: string, itemId: string): Promise<void> {
  const db = await getDb();
  const existing = await db.get<any>('SELECT * FROM user_workspace_items WHERE id = ?', [itemId]);
  if (!existing) {
    throw { status: 404, message: 'Elemento no encontrado.' };
  }
  if (existing.user_id !== userId) {
    throw { status: 403, message: 'Acceso denegado: no puedes eliminar elementos de otro usuario.' };
  }
  await db.run('DELETE FROM user_workspace_items WHERE id = ? AND user_id = ?', [itemId, userId]);
}
