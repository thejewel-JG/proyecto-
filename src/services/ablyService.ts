import Ably from 'ably';

export const ABLY_CHANNEL_PREFIX = 'kabaly:';

let restClient: Ably.Rest | null = null;
let cachedApiKey: string | null = null;

export function getAblyApiKey(): string | null {
  const key = (process.env.ABLY_API_KEY || '').trim();
  if (!key || key === 'TU_ABLY_API_KEY' || !key.includes(':')) {
    return null;
  }
  return key;
}

export function isAblyConfigured(): boolean {
  return getAblyApiKey() !== null;
}

function getAblyRest(): Ably.Rest | null {
  const key = getAblyApiKey();
  if (!key) return null;
  if (!restClient || cachedApiKey !== key) {
    cachedApiKey = key;
    restClient = new Ably.Rest({ key });
  }
  return restClient;
}

export function getGlobalChannelName(): string {
  return `${ABLY_CHANNEL_PREFIX}global`;
}

export function getUserChannelName(userId: string): string {
  return `${ABLY_CHANNEL_PREFIX}user:${userId}`;
}

export function getLiveChannelName(streamId: string): string {
  return `${ABLY_CHANNEL_PREFIX}live:${streamId}`;
}

export function getChatChannelName(conversationId: string): string {
  return `${ABLY_CHANNEL_PREFIX}chat:${conversationId}`;
}

/**
 * Genera un TokenRequest individual y revocable para cada usuario autenticado,
 * utilizando su identificador real (`userId`) como `clientId` y restringiendo
 * estrictamente las capacidades a canales bajo `kabaly:*` autorizados.
 * Nunca expone ABLY_API_KEY al frontend.
 */
export async function createAblyTokenRequest(options: {
  userId?: string | null;
  authorizedConversationIds?: string[];
  ttlMs?: number;
}): Promise<Ably.TokenRequest | null> {
  const client = getAblyRest();
  if (!client) return null;

  const ttl = options.ttlMs ?? 60 * 60 * 1000; // 1 hora (auto-renovado por el SDK antes de caducar)

  if (!options.userId) {
    // Invitado no autenticado: únicamente suscripción de lectura al feed público y directos públicos
    const guestId = `guest_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const guestCapability: Record<string, string[]> = {
      [getGlobalChannelName()]: ['subscribe'],
      [`${ABLY_CHANNEL_PREFIX}live:*`]: ['subscribe', 'presence'],
    };
    return await client.auth.createTokenRequest({
      clientId: guestId,
      ttl,
      capability: JSON.stringify(guestCapability),
    });
  }

  const userId = String(options.userId).trim();
  const capability: Record<string, string[]> = {
    [getGlobalChannelName()]: ['subscribe', 'presence'],
    [getUserChannelName(userId)]: ['subscribe', 'presence', 'history'],
    [`${ABLY_CHANNEL_PREFIX}live:*`]: ['subscribe', 'presence', 'history'],
  };

  // Restringir el acceso a mensajería privada EXCLUSIVAMENTE a las conversaciones autorizadas del usuario
  const convIds = Array.isArray(options.authorizedConversationIds)
    ? options.authorizedConversationIds.slice(0, 120)
    : [];
  for (const convId of convIds) {
    if (convId && typeof convId === 'string') {
      capability[getChatChannelName(convId)] = ['subscribe', 'publish', 'presence', 'history'];
    }
  }

  return await client.auth.createTokenRequest({
    clientId: userId,
    ttl,
    capability: JSON.stringify(capability),
  });
}

/**
 * Publica un evento desde el servidor (validado en backend) en un canal bajo `kabaly:*`.
 */
export async function publishAblyEvent(channelName: string, eventName: string, data: any): Promise<boolean> {
  if (!channelName.startsWith(ABLY_CHANNEL_PREFIX)) {
    console.warn('[Ably Security] Bloqueada publicación fuera de kabaly:* ->', channelName);
    return false;
  }
  const client = getAblyRest();
  if (!client) return false;

  try {
    const channel = client.channels.get(channelName);
    await channel.publish(eventName, data);
    return true;
  } catch (err: any) {
    console.warn(`[Ably Publish Warning] ${channelName}/${eventName}:`, err?.message || err);
    return false;
  }
}

export async function publishToGlobal(eventName: string, data: any): Promise<boolean> {
  return publishAblyEvent(getGlobalChannelName(), eventName, data);
}

export async function publishToUser(userId: string, eventName: string, data: any): Promise<boolean> {
  if (!userId || userId === 'guest') return false;
  return publishAblyEvent(getUserChannelName(userId), eventName, data);
}

export async function publishToLive(streamId: string, eventName: string, data: any): Promise<boolean> {
  if (!streamId) return false;
  return publishAblyEvent(getLiveChannelName(streamId), eventName, data);
}

export async function publishToChat(conversationId: string, eventName: string, data: any): Promise<boolean> {
  if (!conversationId) return false;
  return publishAblyEvent(getChatChannelName(conversationId), eventName, data);
}
