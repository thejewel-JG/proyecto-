import Ably from 'ably';
import { getSecureToken } from '../utils/nativeBridge';

type EventHandler = (data: any) => void;

interface ActiveListener {
  channel: string;
  event: string;
  handler: EventHandler;
}

/**
 * Cliente unificado singleton de tiempo real para KABALY (Frontend):
 * - Usa UNA única conexión persistente Ably por pestaña/dispositivo (ahorro de batería, datos y plan Ably).
 * - Solicita tokens individuales revocables al backend (`/api/realtime/ably-token`) y los renueva automáticamente.
 * - Si Ably no está configurado aún en el servidor, hace fallback transparente a un único EventSource SSE.
 * - Deduplica eventos repetidos en reconexiones y libera suscripciones al desmontar componentes.
 */
class KabalyRealtimeClient {
  private provider: 'ably' | 'sse' | null = null;
  private initPromise: Promise<'ably' | 'sse'> | null = null;
  private ably: Ably.Realtime | null = null;
  private sse: EventSource | null = null;
  private currentUserId: string | null = null;
  private listeners: Set<ActiveListener> = new Set();
  private channelRefs: Map<string, Ably.RealtimeChannel> = new Map();
  private sseBoundEvents: Set<string> = new Set();
  private seenEventKeys: Set<string> = new Set();

  private markSeen(dedupKey?: string): boolean {
    if (!dedupKey) return false;
    if (this.seenEventKeys.has(dedupKey)) return true;
    this.seenEventKeys.add(dedupKey);
    if (this.seenEventKeys.size > 400) {
      const first = this.seenEventKeys.values().next().value;
      if (first) this.seenEventKeys.delete(first);
    }
    return false;
  }

  private async ensureInitialized(): Promise<'ably' | 'sse'> {
    if (this.provider) return this.provider;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      try {
        const res = await fetch('/api/realtime/status');
        if (res.ok) {
          const data = await res.json();
          if (data?.provider === 'ably') {
            this.setupAbly();
            this.provider = 'ably';
            return 'ably';
          }
        }
      } catch {
        // Fallback silencioso a SSE
      }
      this.setupSse();
      this.provider = 'sse';
      return 'sse';
    })();

    return this.initPromise;
  }

  private setupAbly() {
    if (this.ably) return;
    this.ably = new Ably.Realtime({
      authCallback: async (_tokenParams, callback) => {
        try {
          const token = (await getSecureToken()) || localStorage.getItem('kabaly_session_token');
          const res = await fetch('/api/realtime/ably-token', {
            method: 'GET',
            credentials: 'include',
            headers: token
              ? {
                  Authorization: `Bearer ${token}`,
                  'x-kabaly-session': token,
                }
              : {},
          });
          if (!res.ok) {
            callback(`Ably auth HTTP ${res.status}`, null);
            return;
          }
          const tokenRequest = await res.json();
          callback(null, tokenRequest);
        } catch (err: any) {
          callback(err?.message || 'Error solicitando token Ably', null);
        }
      },
      autoConnect: true,
      echoMessages: false,
      disconnectedRetryTimeout: 4000,
      suspendedRetryTimeout: 10000,
    });

    // Re-adjuntar suscripciones registradas
    for (const listener of this.listeners) {
      this.attachAblyListener(listener);
    }
  }

  private setupSse() {
    if (this.sse) return;
    try {
      this.sse = new EventSource('/api/realtime/stream');
      for (const listener of this.listeners) {
        this.bindSseEvent(listener.event);
      }
    } catch {
      this.sse = null;
    }
  }

  private getAblyChannel(channelName: string): Ably.RealtimeChannel | null {
    if (!this.ably) return null;
    let ch = this.channelRefs.get(channelName);
    if (!ch) {
      ch = this.ably.channels.get(channelName);
      this.channelRefs.set(channelName, ch);
    }
    return ch;
  }

  private attachAblyListener(listener: ActiveListener) {
    const ch = this.getAblyChannel(listener.channel);
    if (!ch) return;
    const wrapped = (msg: Ably.Message) => {
      const data = msg.data;
      const dedupId =
        msg.id ||
        (data && typeof data === 'object' ? data.id || data.message?.id || data.clientMessageId : undefined);
      if (dedupId && this.markSeen(`${listener.channel}:${listener.event}:${dedupId}`)) {
        return;
      }
      listener.handler(data);
    };
    (listener as any)._ablyWrapped = wrapped;
    ch.subscribe(listener.event, wrapped);
  }

  private detachAblyListener(listener: ActiveListener) {
    const ch = this.channelRefs.get(listener.channel);
    if (!ch) return;
    const wrapped = (listener as any)._ablyWrapped;
    if (wrapped) {
      try {
        ch.unsubscribe(listener.event, wrapped);
      } catch {}
    }
    // Liberar canal si ya no quedan suscriptores activos en él
    let stillUsed = false;
    for (const l of this.listeners) {
      if (l.channel === listener.channel) {
        stillUsed = true;
        break;
      }
    }
    if (!stillUsed && listener.channel !== 'kabaly:global') {
      try {
        ch.detach().catch(() => {});
      } catch {}
      this.channelRefs.delete(listener.channel);
    }
  }

  private bindSseEvent(eventName: string) {
    if (!this.sse || this.sseBoundEvents.has(eventName)) return;
    this.sseBoundEvents.add(eventName);
    this.sse.addEventListener(eventName, (ev: MessageEvent) => {
      try {
        const parsed = JSON.parse(ev.data);
        for (const listener of this.listeners) {
          if (listener.event === eventName) {
            listener.handler(parsed);
          }
        }
      } catch {}
    });
  }

  /**
   * Renueva el token Ably cuando el usuario inicia/cierra sesión o abre una nueva conversación.
   */
  public async refreshAuth(userId?: string | null) {
    const nextId = userId || null;
    const changed = this.currentUserId !== nextId;
    this.currentUserId = nextId;
    if (!changed && this.provider) return;

    if (this.provider === 'ably' && this.ably) {
      try {
        await this.ably.auth.authorize();
      } catch {}
    } else if (this.provider === 'sse' && this.sse) {
      try {
        this.sse.close();
      } catch {}
      this.sse = null;
      this.sseBoundEvents.clear();
      this.setupSse();
    }
  }

  public subscribe(channel: string, event: string, handler: EventHandler): () => void {
    const listener: ActiveListener = { channel, event, handler };
    this.listeners.add(listener);

    this.ensureInitialized().then((prov) => {
      if (!this.listeners.has(listener)) return;
      if (prov === 'ably') {
        this.attachAblyListener(listener);
      } else {
        this.bindSseEvent(event);
      }
    });

    return () => {
      this.listeners.delete(listener);
      if (this.provider === 'ably') {
        this.detachAblyListener(listener);
      }
    };
  }

  public subscribeGlobal(event: string, handler: EventHandler): () => void {
    return this.subscribe('kabaly:global', event, handler);
  }

  public subscribeUser(userId: string, event: string, handler: EventHandler): () => void {
    return this.subscribe(`kabaly:user:${userId}`, event, handler);
  }

  public subscribeLive(streamId: string, event: string, handler: EventHandler): () => void {
    return this.subscribe(`kabaly:live:${streamId}`, event, handler);
  }

  public subscribeChat(conversationId: string, event: string, handler: EventHandler): () => void {
    return this.subscribe(`kabaly:chat:${conversationId}`, event, handler);
  }

  /**
   * Presencia en tiempo real (usuarios conectados / espectadores en directo).
   */
  public async enterPresence(channelName: string, data: Record<string, any> = {}): Promise<() => void> {
    const prov = await this.ensureInitialized();
    if (prov !== 'ably') return () => {};
    const ch = this.getAblyChannel(channelName);
    if (!ch) return () => {};
    try {
      await ch.presence.enter(data);
    } catch {}
    return () => {
      try {
        ch.presence.leave().catch(() => {});
      } catch {}
    };
  }

  public subscribePresence(channelName: string, onMembersChange: (clientIds: string[]) => void): () => void {
    let active = true;
    let chRef: Ably.RealtimeChannel | null = null;
    const syncMembers = async () => {
      if (!active || !chRef) return;
      try {
        const members = await chRef.presence.get();
        const ids = Array.from(new Set(members.map((m) => m.clientId).filter(Boolean)));
        onMembersChange(ids);
      } catch {}
    };

    this.ensureInitialized().then((prov) => {
      if (!active || prov !== 'ably') return;
      chRef = this.getAblyChannel(channelName);
      if (!chRef) return;
      chRef.presence.subscribe(syncMembers);
      syncMembers();
    });

    return () => {
      active = false;
      if (chRef) {
        try {
          chRef.presence.unsubscribe(syncMembers);
        } catch {}
      }
    };
  }
}

export const realtimeClient = new KabalyRealtimeClient();
