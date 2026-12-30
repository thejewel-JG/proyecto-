import React from 'react';
import { StoryGroup, TarotistaProfile, User } from '../types';
import { LiveAvatar } from './LiveAvatar';
import { useLiveStatus } from '../context/LiveStatusContext';

interface StoriesBarProps {
  storyGroups: StoryGroup[];
  currentUser: User | null;
  tarotistaProfiles?: TarotistaProfile[];
  onOpenCreateStory: () => void;
  onSelectStoryGroup: (group: StoryGroup) => void;
  onSelectProfile?: (userId: string) => void;
}

export const StoriesBar: React.FC<StoriesBarProps> = ({
  storyGroups,
  currentUser,
  tarotistaProfiles = [],
  onOpenCreateStory,
  onSelectStoryGroup,
  onSelectProfile,
}) => {
  const { getLiveStreamForUser } = useLiveStatus();
  const myStoryGroup = currentUser ? storyGroups.find(g => g.userId === currentUser.id) : null;
  const otherGroups = storyGroups.filter(g => !currentUser || g.userId !== currentUser.id);
  const storyUserIds = new Set(storyGroups.map(g => g.userId));
  const onlineTarotistasWithoutStory = tarotistaProfiles.filter(
    t => !storyUserIds.has(t.id) && !storyUserIds.has(t.userId)
  );

  return (
    <div className="w-full overflow-x-auto no-scrollbar py-2 flex items-center gap-3.5 px-2.5 border-b border-[#79529D]/15">
      {/* 1. Tu Historia (propia primero) */}
      <div className="flex flex-col items-center flex-shrink-0 cursor-pointer group">
        <div className="relative">
          <div
            onClick={() => {
              if (myStoryGroup && myStoryGroup.stories.length > 0) {
                onSelectStoryGroup(myStoryGroup);
              } else {
                onOpenCreateStory();
              }
            }}
            className={`relative w-14 h-14 rounded-full p-[2.5px] flex items-center justify-center transition-transform group-hover:scale-105 ${
              myStoryGroup && myStoryGroup.stories.length > 0
                ? myStoryGroup.hasUnseen
                  ? 'shadow-[0_0_14px_rgba(121,82,157,0.45)]'
                  : 'story-ring-seen'
                : 'border border-dashed border-[#79529D]/50'
            }`}
          >
            {myStoryGroup && myStoryGroup.stories.length > 0 && myStoryGroup.hasUnseen && (
              <span className="story-ring-unseen absolute inset-0 rounded-full" aria-hidden="true" />
            )}
            <img
              src={currentUser?.avatar || '/avatars/kabaly-spirit.jpg'}
              alt={currentUser?.name || 'Tu historia'}
              className="relative z-10 w-12 h-12 object-cover rounded-full bg-[#EDE4F7] border-2 border-[#FAF7F2]"
            />
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenCreateStory();
            }}
            className="absolute -bottom-0.5 -right-0.5 z-20 w-5 h-5 rounded-full bg-[#79529D] text-white border-2 border-[#FAF7F2] flex items-center justify-center font-bold text-xs hover:scale-110 transition-transform shadow-md"
            title="Publicar historia de 24h"
          >
            +
          </button>
        </div>
        <span className="text-[11px] text-[#30233E] dark:text-[#F7E7C1]/90 mt-1 font-semibold truncate max-w-[64px] text-center">
          Tu historia
        </span>
      </div>

      {/* 2. Historias activas de otros usuarios (seguidos primero, no vistas con aro animado) */}
      {otherGroups.map((group) => {
        const isLive = Boolean(getLiveStreamForUser(group.userId));
        return (
          <div
            key={group.userId}
            onClick={() => onSelectStoryGroup(group)}
            className="flex flex-col items-center flex-shrink-0 cursor-pointer group"
          >
            {isLive ? (
              <LiveAvatar
                userId={group.userId}
                src={group.userAvatar || '/avatars/kabaly-spirit.jpg'}
                alt={group.userName}
                sizeClass="w-12 h-12"
                badgeSize="xs"
              />
            ) : (
              <div
                className={`relative w-14 h-14 rounded-full p-[2.5px] flex items-center justify-center transition-transform group-hover:scale-105 ${
                  group.hasUnseen
                    ? 'shadow-[0_0_14px_rgba(121,82,157,0.42)]'
                    : 'story-ring-seen'
                }`}
              >
                {group.hasUnseen && (
                  <span className="story-ring-unseen absolute inset-0 rounded-full" aria-hidden="true" />
                )}
                <img
                  src={group.userAvatar || '/avatars/kabaly-spirit.jpg'}
                  alt={group.userName}
                  className={`relative z-10 w-12 h-12 object-cover rounded-full bg-[#EDE4F7] border-2 border-[#FAF7F2] ${
                    group.hasUnseen ? '' : 'opacity-80'
                  }`}
                />
              </div>
            )}
            <span className="text-[11px] text-[#30233E] dark:text-[#F7E7C1]/85 mt-1 font-medium truncate max-w-[64px] text-center">
              {group.userName}
            </span>
          </div>
        );
      })}

      {/* 3. Guías destacados sin historia activa */}
      {onlineTarotistasWithoutStory.map((tar) => (
        <div
          key={tar.id}
          onClick={() => onSelectProfile && onSelectProfile(tar.id)}
          className="flex flex-col items-center flex-shrink-0 cursor-pointer group"
        >
          <LiveAvatar
            userId={tar.userId || tar.id}
            src={tar.avatar || '/avatars/kabaly-spirit.jpg'}
            alt={tar.name}
            sizeClass="w-12 h-12"
            badgeSize="xs"
          />
          <span className="text-[11px] text-[#665C70] dark:text-[#F7E7C1]/75 mt-1 font-medium truncate max-w-[64px] text-center">
            {tar.name}
          </span>
        </div>
      ))}
    </div>
  );
};
