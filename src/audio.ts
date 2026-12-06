/* Real multi-track Synthwave / Vaporwave player + Web Audio Analyser & procedural SFX */

export type TrackDef = {
  id: string;
  title: string;
  artist: string;
  genre: string;
  src: string;
  accent: string;
  bpm: number;
};

export const TRACKS: TrackDef[] = [
  {
    id: 'neon-laser',
    title: 'NEON LASER HORIZON',
    artist: 'Kevin MacLeod',
    genre: 'OUTRUN',
    src: '/music/01-neon-laser-horizon.mp3',
    accent: '#ff2bd6',
    bpm: 112,
  },
  {
    id: 'miami-viceroy',
    title: 'MIAMI VICEROY',
    artist: 'Kevin MacLeod',
    genre: 'VAPORWAVE',
    src: '/music/02-miami-viceroy.mp3',
    accent: '#ff71ce',
    bpm: 96,
  },
  {
    id: 'bush-week',
    title: 'BUSH WEEK',
    artist: 'Nihilore',
    genre: 'DREAMWAVE',
    src: '/music/03-bush-week.mp3',
    accent: '#05ffa1',
    bpm: 92,
  },
  {
    id: 'sparkwood',
    title: 'SPARKWOOD & 21',
    artist: 'Nihilore',
    genre: 'RETROWAVE',
    src: '/music/04-sparkwood-21.mp3',
    accent: '#ffe66d',
    bpm: 100,
  },
  {
    id: 'laserpack',
    title: 'LASERPACK',
    artist: 'Kevin MacLeod',
    genre: 'DARKSYNTH',
    src: '/music/05-laserpack.mp3',
    accent: '#00f0ff',
    bpm: 124,
  },
];

export class Synthwave {
  private ctx: AudioContext | null = null;
  private audioEl: HTMLAudioElement;
  private musicGain!: GainNode;
  private sfxGain!: GainNode;
  private analyser!: AnalyserNode;
  private noise!: AudioBuffer;
  private data!: Uint8Array<ArrayBuffer>;
  private trackIdx = 0;
  private volume = 0.75;
  playing = false;
  onTrackChange?: () => void;

  constructor() {
    this.audioEl = new Audio();
    this.audioEl.preload = 'none';
    this.audioEl.crossOrigin = 'anonymous';
    this.audioEl.src = TRACKS[0].src;
    this.audioEl.addEventListener('ended', () => {
      if (this.playing) this.nextTrack().catch(() => {});
    });
  }

  getTrackIndex() { return this.trackIdx; }
  getTrack() { return TRACKS[this.trackIdx]; }
  getVolume() { return this.volume; }
  getElapsedSec() { return Number.isFinite(this.audioEl.currentTime) ? this.audioEl.currentTime : 0; }
  getDurationSec() { return Number.isFinite(this.audioEl.duration) ? this.audioEl.duration : 0; }

  private init() {
    const ctx = new AudioContext();
    this.ctx = ctx;

    this.musicGain = ctx.createGain();
    this.musicGain.gain.value = this.volume;

    this.sfxGain = ctx.createGain();
    this.sfxGain.gain.value = Math.max(0.25, this.volume * 0.6);

    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 256;
    this.analyser.smoothingTimeConstant = 0.8;
    this.data = new Uint8Array(this.analyser.frequencyBinCount);

    const mediaSrc = ctx.createMediaElementSource(this.audioEl);
    mediaSrc.connect(this.musicGain);
    this.musicGain.connect(this.analyser);
    this.sfxGain.connect(this.analyser);
    this.analyser.connect(ctx.destination);

    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }

  setVolume(v: number) {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.ctx) {
      const now = this.ctx.currentTime;
      this.musicGain.gain.setTargetAtTime(this.volume, now, 0.03);
      this.sfxGain.gain.setTargetAtTime(Math.max(0.15, this.volume * 0.55), now, 0.03);
    }
  }

  async setTrack(idx: number, autoPlay = true) {
    this.trackIdx = ((idx % TRACKS.length) + TRACKS.length) % TRACKS.length;
    const tr = this.getTrack();
    this.audioEl.src = tr.src;
    this.audioEl.currentTime = 0;
    this.onTrackChange?.();
    if (autoPlay) {
      if (!this.ctx) this.init();
      await this.ctx!.resume();
      this.playing = true;
      await this.audioEl.play().catch(() => { this.playing = false; });
      this.onTrackChange?.();
    }
  }

  async nextTrack() { await this.setTrack(this.trackIdx + 1, true); }
  async prevTrack() { await this.setTrack(this.trackIdx - 1, true); }

  async start() {
    if (!this.ctx) this.init();
    await this.ctx!.resume();
    if (this.playing && !this.audioEl.paused) return;
    if (!this.audioEl.src || !this.audioEl.src.endsWith(this.getTrack().src)) {
      this.audioEl.src = this.getTrack().src;
    }
    this.playing = true;
    await this.audioEl.play().catch(() => { this.playing = false; });
    this.onTrackChange?.();
  }

  stop() {
    this.playing = false;
    this.audioEl.pause();
    this.onTrackChange?.();
  }

  private env(g: GainNode, t: number, peak: number, a: number, dur: number) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }

  sfx(kind: 'click' | 'tape' | 'eject' | 'power') {
    if (!this.ctx || !this.playing) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.connect(g); g.connect(this.sfxGain);
    if (kind === 'click') {
      o.type = 'triangle';
      o.frequency.setValueAtTime(740, t); o.frequency.exponentialRampToValueAtTime(1180, t + 0.045);
      this.env(g, t, 0.14, 0.003, 0.06);
      o.start(t); o.stop(t + 0.07);
    } else if (kind === 'tape') {
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(180, t); o.frequency.exponentialRampToValueAtTime(520, t + 0.09);
      this.env(g, t, 0.18, 0.005, 0.14);
      o.start(t); o.stop(t + 0.15);
    } else if (kind === 'eject') {
      o.type = 'sine';
      o.frequency.setValueAtTime(980, t); o.frequency.exponentialRampToValueAtTime(90, t + 0.24);
      this.env(g, t, 0.16, 0.004, 0.26);
      o.start(t); o.stop(t + 0.28);
    } else if (kind === 'power') {
      o.type = 'square';
      [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => o.frequency.setValueAtTime(f, t + idx * 0.055));
      this.env(g, t, 0.14, 0.005, 0.28);
      o.start(t); o.stop(t + 0.3);
    }
  }

  gameSfx(kind: 'collect' | 'nearmiss' | 'nitro' | 'crash' | 'shield' | 'start') {
    if (!this.ctx || !this.playing) return;
    const ctx = this.ctx, t = ctx.currentTime;
    if (kind === 'crash') {
      const n = ctx.createBufferSource(); n.buffer = this.noise;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1400, t); lp.frequency.exponentialRampToValueAtTime(110, t + 0.5);
      const g = ctx.createGain(); this.env(g, t, 0.55, 0.004, 0.52);
      n.connect(lp); lp.connect(g); g.connect(this.sfxGain);
      n.start(t); n.stop(t + 0.55);
      return;
    }
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.connect(g); g.connect(this.sfxGain);
    if (kind === 'collect') {
      o.type = 'triangle';
      o.frequency.setValueAtTime(660, t); o.frequency.setValueAtTime(990, t + 0.05);
      this.env(g, t, 0.18, 0.003, 0.16);
      o.start(t); o.stop(t + 0.18);
    } else if (kind === 'nearmiss') {
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(420, t); o.frequency.exponentialRampToValueAtTime(1120, t + 0.11);
      this.env(g, t, 0.13, 0.004, 0.14);
      o.start(t); o.stop(t + 0.16);
    } else if (kind === 'nitro') {
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(520, t + 0.24);
      this.env(g, t, 0.16, 0.01, 0.28);
      o.start(t); o.stop(t + 0.3);
    } else if (kind === 'shield') {
      o.type = 'sine';
      [523.25, 783.99, 1046.5].forEach((f, idx) => o.frequency.setValueAtTime(f, t + idx * 0.05));
      this.env(g, t, 0.2, 0.004, 0.25);
      o.start(t); o.stop(t + 0.28);
    } else if (kind === 'start') {
      o.type = 'square';
      [440, 554.37, 659.25, 880].forEach((f, idx) => o.frequency.setValueAtTime(f, t + idx * 0.06));
      this.env(g, t, 0.14, 0.005, 0.3);
      o.start(t); o.stop(t + 0.32);
    }
  }

  level() {
    if (!this.ctx || !this.playing) return 0;
    this.analyser.getByteFrequencyData(this.data);
    let s = 0;
    for (let i = 1; i < 8; i++) s += this.data[i];
    return Math.max(0, (s / 7 / 255 - 0.32) * 1.55);
  }

  bands(n: number) {
    const out = new Array(n).fill(0);
    if (!this.ctx || !this.playing) return out;
    this.analyser.getByteFrequencyData(this.data);
    const per = Math.max(1, Math.floor(64 / n));
    for (let b = 0; b < n; b++) {
      let s = 0;
      for (let i = 0; i < per; i++) s += this.data[b * per + i + 1] ?? 0;
      out[b] = s / per / 255;
    }
    return out;
  }
}
