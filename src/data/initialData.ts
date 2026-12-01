import {
  User,
  TarotistaProfile,
  Video,
  LiveStream,
  Consultation,
  Gift,
  LedgerTransaction,
  Review,
  Report,
  WithdrawalRequest,
  CoinPackage
} from '../types';

export const initialCoinPackages: CoinPackage[] = [
  {
    id: 'pack_iniciacion',
    name: 'Pack Iniciación',
    coins: 100,
    priceEur: 9.99,
    badge: 'Iniciación',
    icon: 'toll',
  },
  {
    id: 'pack_astral',
    name: 'Pack Astral',
    coins: 300,
    priceEur: 24.99,
    badge: 'Popular',
    popular: true,
    icon: 'auto_awesome',
  },
  {
    id: 'pack_mistico',
    name: 'Pack Místico',
    coins: 600,
    priceEur: 44.99,
    badge: 'Ahorro 25%',
    icon: 'diamond',
  },
  {
    id: 'pack_cosmico',
    name: 'Pack Cósmico',
    coins: 1500,
    priceEur: 99.99,
    badge: 'VIP',
    icon: 'crown',
  }
];

export const initialGifts: Gift[] = [
  {
    id: 'gift_vela',
    name: 'Vela Mística',
    icon: 'local_fire_department',
    costCoins: 10,
    description: 'Ilumina la lectura con energía sagrada',
  },
  {
    id: 'gift_cristal',
    name: 'Cuarzo Rosa',
    icon: 'diamond',
    costCoins: 50,
    description: 'Atrae amor puro y armonía',
  },
  {
    id: 'gift_bola',
    name: 'Bola de Cristal',
    icon: 'blur_on',
    costCoins: 150,
    description: 'Abre la visión del futuro celestial',
  },
  {
    id: 'gift_corona',
    name: 'Corona Astral',
    icon: 'auto_awesome',
    costCoins: 500,
    description: 'Máximo tributo de agradecimiento',
  }
];

// Lanzamiento limpio: sin usuarios, perfiles, vídeos, directos, consultas, reseñas ni movimientos ficticios.
export const initialUsers: User[] = [];
export const initialTarotistaProfiles: TarotistaProfile[] = [];
export const initialVideos: Video[] = [];
export const initialLiveStreams: LiveStream[] = [];
export const initialConsultations: Consultation[] = [];
export const initialReviews: Review[] = [];
export const initialLedger: LedgerTransaction[] = [];
export const initialReports: Report[] = [];
export const initialWithdrawals: WithdrawalRequest[] = [];
