export type PlayableGameId = 'neondrift' | 'invaders' | 'breaker' | 'guitar';
export type CabinetId = PlayableGameId | 'fighter';

export type CabinetMeta = {
  id: CabinetId;
  num: string;
  icon: string;
  title: string;
  year: string;
  jp: string;
  accent: string;
  accent2: string;
  playable: boolean;
  hiKey: string;
};

export const CABINETS: readonly CabinetMeta[] = [
  {
    id: 'neondrift',
    num: '01',
    icon: '🏎️',
    title: "NEON DRIFT '84",
    year: "'84",
    jp: 'ネオンドリフト',
    accent: '#ff2bd6',
    accent2: '#00f0ff',
    playable: true,
    hiKey: 'neondrift_hi',
  },
  {
    id: 'invaders',
    num: '02',
    icon: '👾',
    title: 'SYNTH INVADERS',
    year: "'84",
    jp: 'シンセ侵略',
    accent: '#05ffa1',
    accent2: '#ff2bd6',
    playable: true,
    hiKey: 'invaders_hi',
  },
  {
    id: 'breaker',
    num: '03',
    icon: '🧱',
    title: 'NEON BREAKER',
    year: "'84",
    jp: 'ネオン破壊',
    accent: '#ffe66d',
    accent2: '#00f0ff',
    playable: true,
    hiKey: 'breaker_hi',
  },
  {
    id: 'guitar',
    num: '04',
    icon: '🎸',
    title: "SYNTH HERO '84",
    year: "'84",
    jp: 'シンセヒーロー',
    accent: '#f43f5e',
    accent2: '#38bdf8',
    playable: true,
    hiKey: 'guitar_hi',
  },
  {
    id: 'fighter',
    num: '05',
    icon: '🥊',
    title: "CYBER FIGHTER '84",
    year: "'84",
    jp: '格闘アリーナ',
    accent: '#ef4444',
    accent2: '#f59e0b',
    playable: true,
    hiKey: '',
  },
] as const;

export const PLAYABLE_GAME_IDS: readonly PlayableGameId[] = ['neondrift', 'invaders', 'breaker', 'guitar'];

export function isPlayableGameId(v: unknown): v is PlayableGameId {
  return v === 'neondrift' || v === 'invaders' || v === 'breaker' || v === 'guitar';
}
