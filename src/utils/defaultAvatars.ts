export type UserGender = 'female' | 'male' | 'neutral' | 'unspecified';

export interface KabalyMascotOption {
  id: 'witch' | 'wizard' | 'spirit';
  label: string;
  description: string;
  genderMatch: UserGender;
  url: string;
}

export const KABALY_MASCOTS: KabalyMascotOption[] = [
  {
    id: 'witch',
    label: 'Brujita Kabaly',
    description: 'Adorable brujita cósmica',
    genderMatch: 'female',
    url: '/avatars/kabaly-witch.jpg',
  },
  {
    id: 'wizard',
    label: 'Brujito Kabaly',
    description: 'Adorable brujito astral',
    genderMatch: 'male',
    url: '/avatars/kabaly-wizard.jpg',
  },
  {
    id: 'spirit',
    label: 'Espíritu Mágico',
    description: 'Criatura mágica neutra',
    genderMatch: 'neutral',
    url: '/avatars/kabaly-spirit.jpg',
  },
];

export const DEFAULT_AVATAR_BY_GENDER: Record<string, string> = {
  female: '/avatars/kabaly-witch.jpg',
  femenino: '/avatars/kabaly-witch.jpg',
  mujer: '/avatars/kabaly-witch.jpg',
  male: '/avatars/kabaly-wizard.jpg',
  masculino: '/avatars/kabaly-wizard.jpg',
  hombre: '/avatars/kabaly-wizard.jpg',
  neutral: '/avatars/kabaly-spirit.jpg',
  unspecified: '/avatars/kabaly-spirit.jpg',
};

const LEGACY_DEFAULT_PATTERNS = [
  'photo-1535713875002-d1d0cf377fde',
  'photo-1534528741775-53994a69daeb',
];

export function isLegacyOrEmptyAvatar(avatar?: string | null): boolean {
  if (!avatar || !avatar.trim()) return true;
  return LEGACY_DEFAULT_PATTERNS.some((p) => avatar.includes(p));
}

export function getDefaultAvatarForGender(gender?: string | null): string {
  const key = (gender || 'unspecified').trim().toLowerCase();
  return DEFAULT_AVATAR_BY_GENDER[key] || '/avatars/kabaly-spirit.jpg';
}

export function resolveUserAvatar(avatar?: string | null, gender?: string | null): string {
  if (!isLegacyOrEmptyAvatar(avatar)) {
    return avatar!;
  }
  return getDefaultAvatarForGender(gender);
}
