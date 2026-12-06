export type PlayableGameId = 'neondrift' | 'invaders' | 'breaker';
export type CabinetId = PlayableGameId | 'soon';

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
    id: 'soon',
    num: '04',
    icon: '🕹️',
    title: 'NEXT CABINET',
    year: '???',
    jp: '準備中',
    accent: '#9b5de5',
    accent2: '#ff9e00',
    playable: false,
    hiKey: '',
  },
] as const;

export const PLAYABLE_GAME_IDS: readonly PlayableGameId[] = ['neondrift', 'invaders', 'breaker'];

export function isPlayableGameId(v: unknown): v is PlayableGameId {
  return v === 'neondrift' || v === 'invaders' || v === 'breaker';
}
