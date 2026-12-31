import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { getSecureToken } from '../utils/nativeBridge';
import { realtimeClient } from '../services/realtimeClient';

interface FollowContextValue {
  followingMap: Record<string, boolean>;
  followersCountMap: Record<string, number>;
  loadingMap: Record<string, boolean>;
  hydrated: boolean;
  isFollowing: (userId?: string | null) => boolean;
  isLoadingFollow: (userId?: string | null) => boolean;
  getFollowersCount: (userId?: string | null, fallback?: number) => number;
  ensureRelationship: (userId?: string | null) => Promise<void>;
  toggleFollow: (userId: string) => Promise<{ isFollowing: boolean; followersCount: number } | null>;
  setRelationshipLocal: (userId: string, isFollowing: boolean, followersCount?: number) => void;
}

const FollowContext = createContext<FollowContextValue>({
  followingMap: {},
  followersCountMap: {},
  loadingMap: {},
  hydrated: false,
  isFollowing: () => false,
  isLoadingFollow: () => false,
  getFollowersCount: (_id, fallback = 0) => fallback,
  ensureRelationship: async () => {},
  toggleFollow: async () => null,
  setRelationshipLocal: () => {},
});

export const FollowProvider: React.FC<{
  currentUserId?: string | null;
  children: React.ReactNode;
}> = ({ currentUserId, children }) => {
  const [followingMap, setFollowingMap] = useState<Record<string, boolean>>({});
  const [followersCountMap, setFollowersCountMap] = useState<Record<string, number>>({});
  const [loadingMap, setLoadingMap] = useState<Record<string, boolean>>({});
  const [hydrated, setHydrated] = useState(false);

  const fetchedSetRef = useRef<Set<string>>(new Set());
  const inFlightSetRef = useRef<Set<string>>(new Set());

  // Cargar lista real de usuarios seguidos desde la BD al iniciar sesión o cambiar de usuario
  useEffect(() => {
    fetchedSetRef.current.clear();
    inFlightSetRef.current.clear();
    setFollowersCountMap({});
    setLoadingMap({});

    if (!currentUserId || currentUserId === 'anon') {
      setFollowingMap({});
      setHydrated(true);
      return;
    }

    let cancelled = false;
    setHydrated(false);

    (async () => {
      try {
        const tok = await getSecureToken();
        const res = await fetch(`/api/users/${encodeURIComponent(currentUserId)}/following`, {
          headers: tok ? { Authorization: `Bearer ${tok}` } : {},
        });
        if (!res.ok || cancelled) {
          setHydrated(true);
          return;
        }
        const data = await res.json();
        if (cancelled) return;
        const nextMap: Record<string, boolean> = {};
        if (Array.isArray(data.following)) {
          for (const u of data.following) {
            if (u?.id) {
              nextMap[u.id] = true;
              fetchedSetRef.current.add(u.id);
            }
          }
        }
        setFollowingMap(nextMap);
      } catch {
        // Ignorar error de red inicial
      } finally {
        if (!cancelled) setHydrated(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [currentUserId]);

  // Sincronización en tiempo real entre dispositivos/pestañas del mismo usuario vía Ably
  useEffect(() => {
    if (!currentUserId || currentUserId === 'anon') return;
    realtimeClient.refreshAuth(currentUserId);
    const unsub = realtimeClient.subscribeUser(currentUserId, 'follow_updated', (data: any) => {
      if (data?.targetUserId) {
        setFollowingMap((prev) => ({ ...prev, [data.targetUserId]: Boolean(data.isFollowing) }));
        if (typeof data.followersCount === 'number') {
          setFollowersCountMap((prev) => ({ ...prev, [data.targetUserId]: data.followersCount }));
        }
        fetchedSetRef.current.add(data.targetUserId);
      }
    });
    return () => unsub();
  }, [currentUserId]);

  const ensureRelationship = useCallback(
    async (rawUserId?: string | null) => {
      if (!rawUserId || !currentUserId || currentUserId === 'anon' || rawUserId === currentUserId) return;
      if (fetchedSetRef.current.has(rawUserId) || inFlightSetRef.current.has(rawUserId)) return;

      inFlightSetRef.current.add(rawUserId);
      setLoadingMap((prev) => ({ ...prev, [rawUserId]: true }));

      try {
        const tok = await getSecureToken();
        const res = await fetch(`/api/users/${encodeURIComponent(rawUserId)}/relationship`, {
          headers: tok ? { Authorization: `Bearer ${tok}` } : {},
        });
        if (res.ok) {
          const data = await res.json();
          setFollowingMap((prev) => ({ ...prev, [rawUserId]: Boolean(data.isFollowing) }));
          if (typeof data.followersCount === 'number') {
            setFollowersCountMap((prev) => ({ ...prev, [rawUserId]: data.followersCount }));
          }
          fetchedSetRef.current.add(rawUserId);
        }
      } catch {
      } finally {
        inFlightSetRef.current.delete(rawUserId);
        setLoadingMap((prev) => ({ ...prev, [rawUserId]: false }));
      }
    },
    [currentUserId]
  );

  const toggleFollow = useCallback(
    async (targetUserId: string) => {
      if (!currentUserId || currentUserId === 'anon' || !targetUserId || targetUserId === currentUserId) {
        return null;
      }

      const prevState = Boolean(followingMap[targetUserId]);
      const nextState = !prevState;

      setFollowingMap((prev) => ({ ...prev, [targetUserId]: nextState }));
      setFollowersCountMap((prev) => {
        if (typeof prev[targetUserId] !== 'number') return prev;
        return { ...prev, [targetUserId]: Math.max(0, prev[targetUserId] + (nextState ? 1 : -1)) };
      });

      try {
        const tok = await getSecureToken();
        const res = await fetch(`/api/users/${encodeURIComponent(targetUserId)}/follow`, {
          method: nextState ? 'POST' : 'DELETE',
          headers: tok ? { Authorization: `Bearer ${tok}` } : {},
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setFollowingMap((prev) => ({ ...prev, [targetUserId]: prevState }));
          return null;
        }
        const resolvedId = data.targetUserId || targetUserId;
        setFollowingMap((prev) => ({
          ...prev,
          [targetUserId]: Boolean(data.isFollowing),
          [resolvedId]: Boolean(data.isFollowing),
        }));
        if (typeof data.followersCount === 'number') {
          setFollowersCountMap((prev) => ({
            ...prev,
            [targetUserId]: data.followersCount,
            [resolvedId]: data.followersCount,
          }));
        }
        fetchedSetRef.current.add(targetUserId);
        fetchedSetRef.current.add(resolvedId);
        return { isFollowing: Boolean(data.isFollowing), followersCount: Number(data.followersCount || 0) };
      } catch {
        setFollowingMap((prev) => ({ ...prev, [targetUserId]: prevState }));
        return null;
      }
    },
    [currentUserId, followingMap]
  );

  const setRelationshipLocal = useCallback((userId: string, isFollowingVal: boolean, followersCount?: number) => {
    setFollowingMap((prev) => ({ ...prev, [userId]: isFollowingVal }));
    if (typeof followersCount === 'number') {
      setFollowersCountMap((prev) => ({ ...prev, [userId]: followersCount }));
    }
    fetchedSetRef.current.add(userId);
  }, []);

  const isFollowing = useCallback((userId?: string | null) => {
    if (!userId) return false;
    return Boolean(followingMap[userId]);
  }, [followingMap]);

  const isLoadingFollow = useCallback((userId?: string | null) => {
    if (!userId) return false;
    return Boolean(loadingMap[userId]) || !hydrated;
  }, [loadingMap, hydrated]);

  const getFollowersCount = useCallback(
    (userId?: string | null, fallback = 0) => {
      if (!userId) return fallback;
      return typeof followersCountMap[userId] === 'number' ? followersCountMap[userId] : fallback;
    },
    [followersCountMap]
  );

  return (
    <FollowContext.Provider
      value={{
        followingMap,
        followersCountMap,
        loadingMap,
        hydrated,
        isFollowing,
        isLoadingFollow,
        getFollowersCount,
        ensureRelationship,
        toggleFollow,
        setRelationshipLocal,
      }}
    >
      {children}
    </FollowContext.Provider>
  );
};

export const useFollow = () => useContext(FollowContext);
