/**
 * Web Audio 80s Synth-Rock Sound Engine for SYNTH HERO '84.
 * Synthesizes distorted dual-oscillator synth-guitar leads, octave synth bass,
 * and punchy 80s drum hits in exact sync with SynthHeroSim.
 */

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function makeDriveCurve(amount = 18): Float32Array<ArrayBuffer> {
  const n = 256;
  const curve = new Float32Array(new ArrayBuffer(n * 4));
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = ((3 + amount) * x * 20 * (Math.PI / 180)) / (Math.PI + amount * Math.abs(x));
  }
  return curve;
}

export class GuitarSynthAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private driveCurve = makeDriveCurve(16);
  private noiseBuf: AudioBuffer | null = null;
  private activeVoices = new Map<number, () => void>();
  public muted = false;

  private ensure(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.34;
      this.master.connect(this.ctx.destination);

      // Pre-build short white noise buffer for snare & hi-hat
      const len = Math.floor(this.ctx.sampleRate * 0.25);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  /** Screaming 80s synth-guitar lead note played on every hit (stoppable early on sustain release) */
  playLead(midi: number, duration: number, starPower = false, noteId?: number) {
    const ctx = this.ensure();
    if (!ctx || !this.master) return;
    const now = ctx.currentTime;
    const dur = Math.min(2.2, Math.max(0.14, duration));
    const hz = midiToHz(midi);

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc2.type = 'square';
    osc1.frequency.setValueAtTime(hz, now);
    osc2.frequency.setValueAtTime(hz * (starPower ? 2.0 : 1.004), now);

    const shaper = ctx.createWaveShaper();
    shaper.curve = this.driveCurve;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 2.4;
    filter.frequency.setValueAtTime(Math.min(5800, hz * 7), now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(950, hz * 2.2), now + dur);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.001, now);
    env.gain.linearRampToValueAtTime(0.28, now + 0.012);
    env.gain.exponentialRampToValueAtTime(0.16, now + dur * 0.72);
    env.gain.exponentialRampToValueAtTime(0.001, now + dur + 0.05);

    const mix2 = ctx.createGain();
    mix2.gain.value = starPower ? 0.35 : 0.45;

    osc1.connect(shaper);
    osc2.connect(mix2);
    mix2.connect(shaper);
    shaper.connect(filter);
    filter.connect(env);
    env.connect(this.master);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + dur + 0.06);
    osc2.stop(now + dur + 0.06);

    if (noteId !== undefined) {
      let stopped = false;
      const stop = () => {
        if (stopped || !this.ctx) return;
        stopped = true;
        this.activeVoices.delete(noteId);
        const t = this.ctx.currentTime;
        try {
          env.gain.cancelScheduledValues(t);
          env.gain.setValueAtTime(Math.max(0.001, env.gain.value), t);
          env.gain.exponentialRampToValueAtTime(0.0008, t + 0.035);
          osc1.stop(t + 0.045);
          osc2.stop(t + 0.045);
        } catch {
          /* already stopped */
        }
      };
      this.activeVoices.set(noteId, stop);
      osc1.onended = () => {
        stopped = true;
        this.activeVoices.delete(noteId);
      };
    }
  }

  /** Smoothly cuts a sustained guitar note when the player releases the fret early */
  stopLead(noteId: number) {
    this.activeVoices.get(noteId)?.();
  }

  stopAll() {
    for (const stop of [...this.activeVoices.values()]) stop();
    this.activeVoices.clear();
  }

  /** Driving 80s backing beat (octave synth bass + kick + gated snare + hi-hat) */
  playBeat(bassMidi: number, kick: boolean, snare: boolean, hat: boolean) {
    const ctx = this.ensure();
    if (!ctx || !this.master) return;
    const now = ctx.currentTime;

    // Punchy synth bass
    const bHz = midiToHz(bassMidi);
    const bOsc = ctx.createOscillator();
    bOsc.type = 'sawtooth';
    bOsc.frequency.setValueAtTime(bHz, now);
    const bFlt = ctx.createBiquadFilter();
    bFlt.type = 'lowpass';
    bFlt.frequency.setValueAtTime(520, now);
    bFlt.frequency.exponentialRampToValueAtTime(140, now + 0.16);
    const bEnv = ctx.createGain();
    bEnv.gain.setValueAtTime(0.001, now);
    bEnv.gain.linearRampToValueAtTime(0.24, now + 0.008);
    bEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
    bOsc.connect(bFlt);
    bFlt.connect(bEnv);
    bEnv.connect(this.master);
    bOsc.start(now);
    bOsc.stop(now + 0.2);

    // Kick drum
    if (kick) {
      const kOsc = ctx.createOscillator();
      kOsc.type = 'sine';
      kOsc.frequency.setValueAtTime(132, now);
      kOsc.frequency.exponentialRampToValueAtTime(42, now + 0.11);
      const kEnv = ctx.createGain();
      kEnv.gain.setValueAtTime(0.42, now);
      kEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      kOsc.connect(kEnv);
      kEnv.connect(this.master);
      kOsc.start(now);
      kOsc.stop(now + 0.15);
    }

    // Snare drum
    if (snare && this.noiseBuf) {
      const nSrc = ctx.createBufferSource();
      nSrc.buffer = this.noiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1450;
      const nEnv = ctx.createGain();
      nEnv.gain.setValueAtTime(0.22, now);
      nEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      nSrc.connect(bp);
      bp.connect(nEnv);
      nEnv.connect(this.master);
      nSrc.start(now);
      nSrc.stop(now + 0.13);

      const tone = ctx.createOscillator();
      tone.type = 'triangle';
      tone.frequency.setValueAtTime(185, now);
      tone.frequency.exponentialRampToValueAtTime(95, now + 0.06);
      const tEnv = ctx.createGain();
      tEnv.gain.setValueAtTime(0.18, now);
      tEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      tone.connect(tEnv);
      tEnv.connect(this.master);
      tone.start(now);
      tone.stop(now + 0.09);
    }

    // Crisp hi-hat
    if (hat && this.noiseBuf) {
      const hSrc = ctx.createBufferSource();
      hSrc.buffer = this.noiseBuf;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 6800;
      const hEnv = ctx.createGain();
      hEnv.gain.setValueAtTime(0.055, now);
      hEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
      hSrc.connect(hp);
      hp.connect(hEnv);
      hEnv.connect(this.master);
      hSrc.start(now);
      hSrc.stop(now + 0.045);
    }
  }

  /** Classic Guitar Hero muted string clunk on miss */
  playMiss() {
    const ctx = this.ensure();
    if (!ctx || !this.master) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(118, now);
    osc.frequency.linearRampToValueAtTime(76, now + 0.09);
    const flt = ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.value = 340;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.22, now);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(flt);
    flt.connect(env);
    env.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.11);
  }
}
