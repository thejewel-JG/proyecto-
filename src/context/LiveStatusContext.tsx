import React, { createContext, useContext } from 'react';
import { LiveStream, TarotistaProfile } from '../types';

interface LiveStatusContextValue {
  liveStreams: LiveStream[];
  tarotistaProfiles: TarotistaProfile[];
  getActiveStreamForUser: (userOrTarotistaId?: string | null) => LiveStream | undefined;
  openLiveStream: (stream: LiveStream) => void;
}

const LiveStatusContext = createContext<LiveStatusContextValue>({
  liveStreams: [],
  tarotistaProfiles: [],
  getActiveStreamForUser: () => undefined,
  openLiveStream: () => {},
});

export const LiveStatusProvider: React.FC<{
  liveStreams: LiveStream[];
  tarotistaProfiles: TarotistaProfile[];
  onOpenLiveStream: (stream: LiveStream) => void;
  children: React.ReactNode;
}> = ({ liveStreams, tarotistaProfiles, onOpenLiveStream, children }) => {
  const getActiveStreamForUser = (userOrTarotistaId?: string | null): LiveStream | undefined => {
    if (!userOrTarotistaId || liveStreams.length === 0) return undefined;
    const direct = liveStreams.find((s) => s.isLive && s.tarotistaId === userOrTarotistaId);
    if (direct) return direct;

    // Resolver correspondencia entre userId y tarotistaProfile.id
    const matchedProfile = tarotistaProfiles.find(
      (p) => p.id === userOrTarotistaId || p.userId === userOrTarotistaId
    );
    if (!matchedProfile) return undefined;

    return liveStreams.find(
      (s) => s.isLive && (s.tarotistaId === matchedProfile.userId || s.tarotistaId === matchedProfile.id)
    );
  };

  return (
    <LiveStatusContext.Provider
      value={{
        liveStreams,
        tarotistaProfiles,
        getActiveStreamForUser,
        openLiveStream: onOpenLiveStream,
      }}
    >
      {children}
    </LiveStatusContext.Provider>
  );
};

export function useLiveStatus() {
  return useContext(LiveStatusContext);
}
