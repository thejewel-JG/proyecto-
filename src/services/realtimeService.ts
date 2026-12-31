import { Response } from 'express';
import {
  isAblyConfigured,
  publishToChat,
  publishToGlobal,
  publishToLive,
  publishToUser,
} from './ablyService';

interface ClientConnection {
  id: string;
  userId: string;
  res: Response;
}

/**
 * Hub unificado de tiempo real para KABALY:
 * - Si ABLY_API_KEY está configurada, enruta los eventos por Ably (`kabaly:*`)
 *   evitando sistemas duplicados y escalando a múltiples dispositivos.
 * - Si ABLY_API_KEY no está configurada, utiliza automáticamente las conexiones SSE locales.
 */
class RealtimeHub {
  private clients: Map<string, ClientConnection> = new Map();

  addClient(connectionId: string, userId: string, res: Response) {
    this.clients.set(connectionId, { id: connectionId, userId, res });
  }

  removeClient(connectionId: string) {
    this.clients.delete(connectionId);
  }

  emitToUser(userId: string, event: string, data: any) {
    // 1. Publicación en Ably (canal privado kabaly:user:<userId> + canal de chat si aplica)
    if (isAblyConfigured()) {
      publishToUser(userId, event, data).catch(() => {});
      if (data?.conversationId && (event === 'new_message' || event === 'typing' || event === 'messages_read')) {
        publishToChat(String(data.conversationId), event, data).catch(() => {});
      }
    }

    // 2. Entrega a clientes SSE conectados (fallback cuando no hay Ably o clientes legacy)
    if (this.clients.size > 0) {
      const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
      for (const client of this.clients.values()) {
        if (client.userId === userId) {
          try {
            client.res.write(payload);
          } catch {
            this.clients.delete(client.id);
          }
        }
      }
    }
  }

  broadcast(event: string, data: any) {
    // 1. Publicación en Ably (canal global kabaly:global + canal de directo kabaly:live:<streamId> si aplica)
    if (isAblyConfigured()) {
      publishToGlobal(event, data).catch(() => {});
      if (data?.streamId) {
        publishToLive(String(data.streamId), event, data).catch(() => {});
      }
    }

    // 2. Entrega a clientes SSE conectados (fallback)
    if (this.clients.size > 0) {
      const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
      for (const client of this.clients.values()) {
        try {
          client.res.write(payload);
        } catch {
          this.clients.delete(client.id);
        }
      }
    }
  }

  getOnlineUserIds(): string[] {
    const set = new Set<string>();
    for (const client of this.clients.values()) {
      if (client.userId && client.userId !== 'guest') {
        set.add(client.userId);
      }
    }
    return Array.from(set);
  }
}

export const realtimeHub = new RealtimeHub();
