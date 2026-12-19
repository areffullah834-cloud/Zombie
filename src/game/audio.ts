import { WeaponAudioProfile, ZombieType } from '../types/game';

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private ambientGain: GainNode | null = null;
  private ambientOscA: OscillatorNode | null = null;
  private ambientOscB: OscillatorNode | null = null;
  private sfxVolume = 0.75;
  private musicVolume = 0.35;
  private unlocked = false;

  public unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    this.unlocked = true;
    this.startAmbient();
  }

  public setVolumes(sfx: number, music: number) {
    this.sfxVolume = Math.max(0, Math.min(1, sfx));
    this.musicVolume = Math.max(0, Math.min(1, music));
    if (this.ambientGain && this.ctx) {
      this.ambientGain.gain.setTargetAtTime(this.musicVolume * 0.14, this.ctx.currentTime, 0.12);
    }
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 1.5;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private startAmbient() {
    if (!this.ctx || this.ambientGain) return;
    const gain = this.ctx.createGain();
    gain.gain.value = this.musicVolume * 0.14;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 180;

    const oscA = this.ctx.createOscillator();
    oscA.type = 'sawtooth';
    oscA.frequency.value = 41.2; // low E1 horror drone

    const oscB = this.ctx.createOscillator();
    oscB.type = 'triangle';
    oscB.frequency.value = 61.7; // tense fifth/tritone drift

    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    lfo.frequency.value = 0.09;
    lfoGain.gain.value = 45;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);

    oscA.connect(filter);
    oscB.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);

    oscA.start();
    oscB.start();
    lfo.start();

    this.ambientGain = gain;
    this.ambientOscA = oscA;
    this.ambientOscB = oscB;
  }

  public setTenseMode(intense: boolean) {
    if (!this.ctx || !this.ambientOscA || !this.ambientOscB) return;
    const now = this.ctx.currentTime;
    this.ambientOscA.frequency.setTargetAtTime(intense ? 36.7 : 41.2, now, 0.6);
    this.ambientOscB.frequency.setTargetAtTime(intense ? 51.9 : 61.7, now, 0.6);
  }

  public playWeaponSwitch() {
    if (!this.ctx || !this.unlocked || this.sfxVolume <= 0.01) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(680, now + 0.045);
    gain.gain.setValueAtTime(0.09 * this.sfxVolume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.07);
    this.playNoiseBurst(0.04, 1900, 0.08 * this.sfxVolume, 'bandpass');
  }

  public playWeaponFire(profile: WeaponAudioProfile) {
    if (!this.ctx || !this.noiseBuffer || !this.unlocked || this.sfxVolume <= 0.01) return;
    const now = this.ctx.currentTime;
    const vol = this.sfxVolume;

    const synthSweep = (
      type: OscillatorType,
      fStart: number,
      fEnd: number,
      dur: number,
      amp: number,
      filterFreq?: number
    ) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(fStart, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, fEnd), now + dur);
      gain.gain.setValueAtTime(amp * vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
      if (filterFreq) {
        const flt = this.ctx.createBiquadFilter();
        flt.type = 'lowpass';
        flt.frequency.value = filterFreq;
        osc.connect(flt);
        flt.connect(gain);
      } else {
        osc.connect(gain);
      }
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.03);
    };

    switch (profile) {
      case 'energy_cannon':
        synthSweep('sawtooth', 880, 42, 0.42, 0.34, 2400);
        synthSweep('sine', 160, 32, 0.36, 0.32);
        this.playNoiseBurst(0.28, 1800, 0.24 * vol, 'bandpass');
        return;
      case 'laser':
        synthSweep('sawtooth', 1650, 260, 0.11, 0.18, 3600);
        this.playNoiseBurst(0.06, 3200, 0.1 * vol, 'highpass');
        return;
      case 'plasma':
        synthSweep('triangle', 620, 95, 0.16, 0.26);
        synthSweep('sine', 1200, 180, 0.11, 0.14);
        this.playNoiseBurst(0.11, 1400, 0.14 * vol, 'bandpass');
        return;
      case 'electric':
        synthSweep('square', 1100, 140, 0.12, 0.16, 2800);
        this.playNoiseBurst(0.13, 3800, 0.22 * vol, 'bandpass');
        return;
      case 'ice':
        synthSweep('sine', 2400, 620, 0.14, 0.14);
        this.playNoiseBurst(0.15, 4200, 0.19 * vol, 'highpass');
        return;
      case 'fire':
        this.playNoiseBurst(0.2, 540, 0.24 * vol, 'lowpass');
        synthSweep('sawtooth', 180, 72, 0.16, 0.12, 600);
        return;
      case 'photon':
        synthSweep('sine', 1920, 340, 0.18, 0.2);
        synthSweep('triangle', 960, 160, 0.16, 0.16);
        this.playNoiseBurst(0.09, 2800, 0.11 * vol, 'highpass');
        return;
      case 'alien':
        synthSweep('sawtooth', 420, 1180, 0.14, 0.16, 2200);
        synthSweep('sine', 780, 140, 0.2, 0.22);
        this.playNoiseBurst(0.12, 920, 0.15 * vol, 'bandpass');
        return;
      case 'experimental':
        synthSweep('sawtooth', 1420, 68, 0.28, 0.26, 3200);
        synthSweep('triangle', 320, 840, 0.14, 0.14);
        this.playNoiseBurst(0.18, 2400, 0.18 * vol, 'bandpass');
        return;
      case 'heavy_sniper':
        this.playNoiseBurst(0.36, 780, 0.48 * vol, 'lowpass');
        synthSweep('sine', 140, 26, 0.34, 0.46);
        synthSweep('sawtooth', 440, 62, 0.18, 0.22, 1600);
        return;
      case 'sniper':
        this.playNoiseBurst(0.26, 1150, 0.4 * vol, 'lowpass');
        synthSweep('sine', 180, 34, 0.24, 0.34);
        return;
      case 'heavy_shotgun':
        this.playNoiseBurst(0.28, 820, 0.46 * vol, 'lowpass');
        synthSweep('sine', 135, 30, 0.26, 0.42);
        return;
      case 'shotgun':
        this.playNoiseBurst(0.22, 980, 0.4 * vol, 'lowpass');
        synthSweep('sine', 155, 36, 0.2, 0.34);
        return;
      case 'deagle':
      case 'revolver':
        this.playNoiseBurst(0.18, 1080, 0.38 * vol, 'bandpass');
        synthSweep('sine', profile === 'revolver' ? 210 : 185, 42, 0.18, 0.34);
        return;
      case 'ak':
        this.playNoiseBurst(0.14, 960, 0.32 * vol, 'bandpass');
        synthSweep('triangle', 175, 48, 0.13, 0.28);
        return;
      case 'lmg':
        this.playNoiseBurst(0.11, 1120, 0.26 * vol, 'bandpass');
        synthSweep('sine', 165, 48, 0.1, 0.22);
        return;
      case 'rifle':
        this.playNoiseBurst(0.1, 1480, 0.24 * vol, 'bandpass');
        synthSweep('sine', 210, 56, 0.09, 0.2);
        return;
      case 'smg':
        this.playNoiseBurst(0.065, 1750, 0.18 * vol, 'bandpass');
        synthSweep('sine', 235, 68, 0.06, 0.14);
        return;
      case 'pistol':
      default:
        this.playNoiseBurst(0.1, 1280, 0.26 * vol, 'bandpass');
        synthSweep('sine', 200, 55, 0.1, 0.2);
        return;
    }
  }

  public playReload() {
    if (!this.ctx || !this.unlocked || this.sfxVolume <= 0.01) return;
    const now = this.ctx.currentTime;
    const click = (offset: number, freq: number) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, now + offset);
      gain.gain.setValueAtTime(0.08 * this.sfxVolume, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.045);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.05);
    };
    click(0, 620);
    click(0.16, 480);
    click(0.45, 760);
  }

  public playHitmarker(headshot: boolean) {
    if (!this.ctx || !this.unlocked || this.sfxVolume <= 0.01) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = headshot ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(headshot ? 1480 : 880, now);
    osc.frequency.exponentialRampToValueAtTime(headshot ? 2100 : 420, now + 0.06);
    gain.gain.setValueAtTime((headshot ? 0.18 : 0.11) * this.sfxVolume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  public playZombieGrowl(type: ZombieType, distance: number) {
    if (!this.ctx || !this.unlocked || this.sfxVolume <= 0.01) return;
    const atten = Math.max(0.08, 1 - distance / 20);
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    const base =
      type === 'boss' ? 54 : type === 'heavy' ? 68 : type === 'mutant' ? 115 : type === 'fast' ? 175 : 92;
    const dur = type === 'boss' ? 0.9 : type === 'fast' ? 0.28 : 0.5;
    osc.frequency.setValueAtTime(base * (0.9 + Math.random() * 0.2), now);
    osc.frequency.linearRampToValueAtTime(base * (type === 'fast' ? 1.35 : 0.65), now + dur);

    filter.type = 'bandpass';
    filter.frequency.value = type === 'boss' ? 210 : type === 'fast' ? 580 : 320;
    filter.Q.value = 3.2;

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime((type === 'boss' ? 0.3 : 0.16) * atten * this.sfxVolume, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.05);
  }

  public playFootstep(heavy: boolean, distance: number) {
    if (!this.ctx || !this.unlocked || this.sfxVolume <= 0.01) return;
    const atten = Math.max(0.04, 1 - distance / 18);
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(heavy ? 78 : 115, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.09);
    gain.gain.setValueAtTime((heavy ? 0.18 : 0.06) * atten * this.sfxVolume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  public playBossIntro() {
    if (!this.ctx || !this.unlocked || this.sfxVolume <= 0.01) return;
    const now = this.ctx.currentTime;
    [55, 58.27, 82.4].forEach((freq, i) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now + i * 0.06);
      osc.frequency.linearRampToValueAtTime(freq * 0.92, now + 1.8);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(260, now);
      filter.frequency.linearRampToValueAtTime(640, now + 0.7);
      filter.frequency.linearRampToValueAtTime(180, now + 1.9);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.14 * this.sfxVolume, now + 0.25);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.95);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now + i * 0.06);
      osc.stop(now + 2.0);
    });
  }

  public playWaveClear() {
    if (!this.ctx || !this.unlocked || this.sfxVolume <= 0.01) return;
    const now = this.ctx.currentTime;
    [330, 440, 554].forEach((freq, i) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + i * 0.11);
      gain.gain.setValueAtTime(0.11 * this.sfxVolume, now + i * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.11 + 0.4);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now + i * 0.11);
      osc.stop(now + i * 0.11 + 0.42);
    });
  }

  public playPlayerHit() {
    if (!this.ctx || !this.unlocked || this.sfxVolume <= 0.01) return;
    this.playNoiseBurst(0.16, 420, 0.26 * this.sfxVolume, 'lowpass');
  }

  public playDroneFire(isBoss: boolean) {
    if (!this.ctx || !this.unlocked || this.sfxVolume <= 0.01) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = isBoss ? 'sawtooth' : 'square';
    osc.frequency.setValueAtTime(isBoss ? 520 : 980, now);
    osc.frequency.exponentialRampToValueAtTime(isBoss ? 110 : 280, now + (isBoss ? 0.2 : 0.09));
    gain.gain.setValueAtTime((isBoss ? 0.18 : 0.08) * this.sfxVolume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (isBoss ? 0.22 : 0.1));
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + (isBoss ? 0.24 : 0.11));
  }

  public playDroneExplode(isBoss: boolean) {
    if (!this.ctx || !this.unlocked || this.sfxVolume <= 0.01) return;
    const now = this.ctx.currentTime;
    const dur = isBoss ? 0.65 : 0.28;
    this.playNoiseBurst(dur, isBoss ? 480 : 760, (isBoss ? 0.36 : 0.22) * this.sfxVolume, 'lowpass');
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isBoss ? 130 : 190, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + dur);
    gain.gain.setValueAtTime((isBoss ? 0.34 : 0.18) * this.sfxVolume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.04);
  }

  private playNoiseBurst(duration: number, freq: number, volume: number, type: BiquadFilterType) {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  public dispose() {
    try {
      this.ambientOscA?.stop();
      this.ambientOscB?.stop();
      void this.ctx?.close();
    } catch {
      // Ignore audio teardown errors
    }
    this.ctx = null;
    this.ambientGain = null;
  }
}
