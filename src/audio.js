// 自制 WebAudio 音效。全部由振荡器和噪声实时合成，不依赖外部音频素材。
// 浏览器在第一次用户手势后才会允许播放；失败时静默处理，不影响游戏。

export class SoundManager {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;
    this.muted = false;
    this.volume = 0.5;
    this.lastPlayed = new Map();
    try {
      this.muted = localStorage.getItem('matrix-hunt-muted') === '1';
    } catch {
      this.muted = false;
    }
  }

  /** 在用户手势（点击开始/画布）中调用 */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    try {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtor) return;
      this.ctx = new AudioCtor();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : this.volume;
      this.master.connect(this.ctx.destination);
      const len = Math.floor(this.ctx.sampleRate * 1.0);
      this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
    } catch {
      this.ctx = null;
      this.master = null;
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.master) this.master.gain.value = this.muted ? 0 : this.volume;
    try {
      localStorage.setItem('matrix-hunt-muted', this.muted ? '1' : '0');
    } catch {
      // 忽略隐私模式/存储被禁用
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  throttle(name, gap) {
    if (!this.ctx) return false;
    const now = this.ctx.currentTime;
    const last = this.lastPlayed.get(name) ?? -1;
    if (now - last < gap) return false;
    this.lastPlayed.set(name, now);
    return true;
  }

  tone({ start, end = start, duration = 0.1, type = 'sine', volume = 0.1, delay = 0, attack = 0.004 }) {
    if (!this.ctx || !this.master) return;
    const t0 = this.ctx.currentTime + delay;
    const t1 = t0 + duration;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, start), t0);
    if (end && end !== start) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, end), t1);
    }
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), t0 + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t1);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t0);
    osc.stop(t1 + 0.02);
  }

  noise({ duration = 0.1, volume = 0.1, delay = 0, filter = 'lowpass', freq = 1200, q = 0.8 }) {
    if (!this.ctx || !this.master || !this.noiseBuffer) return;
    const t0 = this.ctx.currentTime + delay;
    const t1 = t0 + duration;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const biquad = this.ctx.createBiquadFilter();
    biquad.type = filter;
    biquad.frequency.setValueAtTime(freq, t0);
    biquad.Q.value = q;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), t0 + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t1);
    src.connect(biquad);
    biquad.connect(gain);
    gain.connect(this.master);
    src.start(t0);
    src.stop(t1 + 0.02);
  }

  play(name) {
    if (!this.ctx || this.muted) return;
    try {
      switch (name) {
        case 'ui':
          this.tone({ start: 760, end: 520, duration: 0.06, type: 'triangle', volume: 0.1 });
          break;
        case 'camera':
          this.tone({ start: 520, end: 880, duration: 0.08, type: 'triangle', volume: 0.07 });
          break;
        case 'ads_in':
          if (!this.throttle('ads', 0.08)) return;
          this.tone({ start: 420, end: 680, duration: 0.055, type: 'triangle', volume: 0.045 });
          this.noise({ duration: 0.04, volume: 0.03, filter: 'bandpass', freq: 2200 });
          break;
        case 'ads_out':
          if (!this.throttle('ads', 0.08)) return;
          this.tone({ start: 600, end: 360, duration: 0.05, type: 'triangle', volume: 0.035 });
          break;
        case 'scope_in':
          if (!this.throttle('scope', 0.08)) return;
          this.noise({ duration: 0.035, volume: 0.04, filter: 'bandpass', freq: 3200, q: 2.4 });
          this.tone({ start: 320, end: 480, duration: 0.045, type: 'sine', volume: 0.04 });
          this.tone({ start: 1280, end: 1760, duration: 0.075, type: 'triangle', volume: 0.045, delay: 0.015 });
          break;
        case 'scope_out':
          if (!this.throttle('scope', 0.08)) return;
          this.noise({ duration: 0.03, volume: 0.028, filter: 'bandpass', freq: 2100, q: 2.0 });
          this.tone({ start: 1180, end: 680, duration: 0.055, type: 'triangle', volume: 0.038 });
          break;
        case 'shoulder_swap':
          this.tone({ start: 620, end: 760, duration: 0.05, type: 'triangle', volume: 0.045 });
          break;
        case 'weapon_switch':
          this.noise({ duration: 0.08, volume: 0.06, filter: 'bandpass', freq: 1600 });
          this.tone({ start: 420, end: 280, duration: 0.06, type: 'square', volume: 0.04 });
          break;
        case 'shoot_pulse':
          this.tone({ start: 620, end: 180, duration: 0.07, type: 'square', volume: 0.055 });
          this.tone({ start: 140, end: 90, duration: 0.05, type: 'sine', volume: 0.08 });
          break;
        case 'shoot_rail':
          this.tone({ start: 110, end: 1500, duration: 0.26, type: 'sawtooth', volume: 0.08 });
          this.tone({ start: 1800, end: 500, duration: 0.3, type: 'sine', volume: 0.06 });
          this.noise({ duration: 0.22, volume: 0.09, filter: 'highpass', freq: 600 });
          break;
        case 'shoot_shotgun':
          this.noise({ duration: 0.16, volume: 0.16, filter: 'lowpass', freq: 1800 });
          this.tone({ start: 120, end: 55, duration: 0.12, type: 'sine', volume: 0.18 });
          break;
        case 'shoot_tracker':
          this.tone({ start: 950, end: 420, duration: 0.055, type: 'square', volume: 0.05 });
          break;
        case 'shoot_frost':
          this.tone({ start: 1500, end: 620, duration: 0.12, type: 'triangle', volume: 0.05 });
          this.noise({ duration: 0.12, volume: 0.05, filter: 'highpass', freq: 1400 });
          break;
        case 'empty':
          if (!this.throttle('empty', 0.15)) return;
          this.tone({ start: 1800, end: 1500, duration: 0.025, type: 'square', volume: 0.04 });
          break;
        case 'reload_start':
          this.tone({ start: 320, end: 240, duration: 0.05, type: 'square', volume: 0.05 });
          this.noise({ duration: 0.06, volume: 0.05, filter: 'bandpass', freq: 1000 });
          break;
        case 'reload_done':
          this.tone({ start: 520, end: 760, duration: 0.07, type: 'triangle', volume: 0.06 });
          this.tone({ start: 900, end: 1250, duration: 0.05, type: 'triangle', volume: 0.045, delay: 0.06 });
          break;
        case 'punch_swing':
          this.noise({ duration: 0.11, volume: 0.09, filter: 'lowpass', freq: 900 });
          break;
        case 'punch_hit':
          this.tone({ start: 130, end: 50, duration: 0.14, type: 'sine', volume: 0.22 });
          this.noise({ duration: 0.1, volume: 0.13, filter: 'lowpass', freq: 500 });
          break;
        case 'hit':
          if (!this.throttle('hit', 0.035)) return;
          this.tone({ start: 1600, end: 1000, duration: 0.025, type: 'triangle', volume: 0.045 });
          break;
        case 'kill1':
          this.tone({ start: 200, end: 90, duration: 0.12, type: 'sine', volume: 0.16 });
          this.tone({ start: 880, end: 1320, duration: 0.07, type: 'triangle', volume: 0.07 });
          break;
        case 'kill2':
          this.tone({ start: 160, end: 70, duration: 0.16, type: 'sine', volume: 0.2 });
          this.tone({ start: 660, end: 990, duration: 0.09, type: 'triangle', volume: 0.09 });
          this.noise({ duration: 0.08, volume: 0.04, filter: 'highpass', freq: 900 });
          break;
        case 'kill3':
          this.tone({ start: 118, end: 48, duration: 0.22, type: 'sine', volume: 0.24 });
          this.tone({ start: 440, end: 660, duration: 0.14, type: 'triangle', volume: 0.1 });
          this.noise({ duration: 0.13, volume: 0.06, filter: 'highpass', freq: 700 });
          break;
        case 'kill4':
          this.tone({ start: 68, end: 28, duration: 0.42, type: 'sine', volume: 0.3 });
          this.tone({ start: 100, end: 48, duration: 0.5, type: 'sawtooth', volume: 0.09 });
          this.noise({ duration: 0.35, volume: 0.16, filter: 'lowpass', freq: 500 });
          break;
        case 'dash':
          this.noise({ duration: 0.22, volume: 0.1, filter: 'bandpass', freq: 800, q: 1.2 });
          this.tone({ start: 300, end: 900, duration: 0.18, type: 'triangle', volume: 0.04 });
          break;
        case 'ult':
          this.tone({ start: 80, end: 30, duration: 0.6, type: 'sine', volume: 0.26 });
          this.noise({ duration: 0.5, volume: 0.18, filter: 'lowpass', freq: 900 });
          this.tone({ start: 220, end: 660, duration: 0.35, type: 'sawtooth', volume: 0.07 });
          break;
        case 'pickup_crystal':
          this.tone({ start: 1150, end: 1600, duration: 0.07, type: 'sine', volume: 0.08 });
          break;
        case 'pickup_blueprint':
          this.tone({ start: 620, duration: 0.06, type: 'triangle', volume: 0.07 });
          this.tone({ start: 880, duration: 0.06, type: 'triangle', volume: 0.07, delay: 0.06 });
          this.tone({ start: 1320, duration: 0.08, type: 'triangle', volume: 0.07, delay: 0.12 });
          break;
        case 'pickup_core':
          this.tone({ start: 440, end: 660, duration: 0.08, type: 'sine', volume: 0.09 });
          this.tone({ start: 660, end: 990, duration: 0.1, type: 'sine', volume: 0.08, delay: 0.08 });
          this.noise({ duration: 0.12, volume: 0.04, filter: 'highpass', freq: 1800, delay: 0.05 });
          break;
        case 'shop_buy':
          this.tone({ start: 520, end: 780, duration: 0.08, type: 'triangle', volume: 0.09 });
          this.tone({ start: 780, end: 1040, duration: 0.1, type: 'triangle', volume: 0.07, delay: 0.07 });
          break;
        case 'shop_upgrade':
          this.tone({ start: 420, end: 630, duration: 0.08, type: 'square', volume: 0.05 });
          this.tone({ start: 630, end: 940, duration: 0.1, type: 'triangle', volume: 0.07, delay: 0.07 });
          this.tone({ start: 940, end: 1410, duration: 0.12, type: 'triangle', volume: 0.06, delay: 0.15 });
          break;
        case 'shop_heal':
          this.tone({ start: 330, end: 520, duration: 0.12, type: 'sine', volume: 0.07 });
          this.tone({ start: 520, end: 780, duration: 0.15, type: 'sine', volume: 0.06, delay: 0.1 });
          break;
        case 'hurt':
          this.tone({ start: 180, end: 90, duration: 0.15, type: 'sawtooth', volume: 0.11 });
          this.noise({ duration: 0.08, volume: 0.06, filter: 'lowpass', freq: 900 });
          break;
        case 'death':
          this.tone({ start: 300, end: 55, duration: 0.65, type: 'sawtooth', volume: 0.12 });
          this.noise({ duration: 0.4, volume: 0.08, filter: 'lowpass', freq: 500 });
          break;
        case 'recall':
          this.tone({ start: 200, end: 820, duration: 0.35, type: 'sine', volume: 0.1 });
          this.tone({ start: 410, end: 1640, duration: 0.35, type: 'triangle', volume: 0.04, delay: 0.05 });
          break;
        case 'boss_phase':
          this.tone({ start: 82, end: 55, duration: 0.5, type: 'sawtooth', volume: 0.16 });
          this.tone({ start: 164, end: 110, duration: 0.4, type: 'sawtooth', volume: 0.06 });
          this.noise({ duration: 0.4, volume: 0.06, filter: 'lowpass', freq: 300 });
          break;
        case 'boss_slam':
          this.tone({ start: 60, end: 25, duration: 0.5, type: 'sine', volume: 0.28 });
          this.noise({ duration: 0.4, volume: 0.16, filter: 'lowpass', freq: 400 });
          break;
        case 'boss_charge':
          this.tone({ start: 75, end: 42, duration: 0.55, type: 'sine', volume: 0.24 });
          this.tone({ start: 120, end: 340, duration: 0.48, type: 'sawtooth', volume: 0.11 });
          this.noise({ duration: 0.52, volume: 0.16, filter: 'bandpass', freq: 720, q: 0.9 });
          break;
        case 'boss_stun':
          this.tone({ start: 140, end: 38, duration: 0.34, type: 'sine', volume: 0.26 });
          this.noise({ duration: 0.16, volume: 0.14, filter: 'bandpass', freq: 1400, q: 2.0 });
          this.tone({ start: 920, end: 140, duration: 0.58, type: 'sawtooth', volume: 0.09, delay: 0.05 });
          this.tone({ start: 520, end: 95, duration: 0.52, type: 'triangle', volume: 0.08, delay: 0.08 });
          break;
        case 'boss_laser_charge':
          this.tone({ start: 160, end: 780, duration: 0.65, type: 'sawtooth', volume: 0.085 });
          this.tone({ start: 320, end: 1560, duration: 0.65, type: 'sine', volume: 0.06, delay: 0.04 });
          this.noise({ duration: 0.55, volume: 0.045, filter: 'highpass', freq: 1800, delay: 0.08 });
          break;
        case 'boss_laser_fire':
          if (!this.throttle('boss_laser_fire', 0.16)) return;
          this.tone({ start: 210, end: 175, duration: 0.18, type: 'sawtooth', volume: 0.11 });
          this.tone({ start: 880, end: 620, duration: 0.15, type: 'square', volume: 0.045 });
          this.noise({ duration: 0.16, volume: 0.075, filter: 'bandpass', freq: 2200, q: 1.4 });
          break;
        case 'boss_shield_up':
          this.tone({ start: 523, end: 659, duration: 0.28, type: 'sine', volume: 0.08 });
          this.tone({ start: 784, end: 988, duration: 0.32, type: 'triangle', volume: 0.065, delay: 0.03 });
          this.tone({ start: 1046, end: 1318, duration: 0.36, type: 'sine', volume: 0.055, delay: 0.06 });
          this.noise({ duration: 0.22, volume: 0.035, filter: 'highpass', freq: 3000, delay: 0.02 });
          break;
        case 'boss_shield_break':
          this.noise({ duration: 0.28, volume: 0.18, filter: 'highpass', freq: 2400, q: 0.9 });
          this.tone({ start: 190, end: 52, duration: 0.26, type: 'sine', volume: 0.18 });
          [2100, 1580, 1120, 740].forEach((f, i) => {
            this.tone({ start: f, end: f * 0.72, duration: 0.11, type: 'triangle', volume: 0.075, delay: i * 0.035 });
          });
          break;
        case 'boss_missile':
          if (!this.throttle('boss_missile', 0.12)) return;
          this.noise({ duration: 0.24, volume: 0.12, filter: 'bandpass', freq: 1100, q: 1.1 });
          this.tone({ start: 220, end: 580, duration: 0.16, type: 'sawtooth', volume: 0.06 });
          this.tone({ start: 140, end: 65, duration: 0.12, type: 'sine', volume: 0.11 });
          break;
        case 'enemy_shot':
          if (!this.throttle('enemy_shot', 0.06)) return;
          this.tone({ start: 300, end: 150, duration: 0.08, type: 'square', volume: 0.035 });
          break;
        case 'spawn':
          this.tone({ start: 180, end: 90, duration: 0.22, type: 'triangle', volume: 0.07 });
          this.tone({ start: 90, end: 180, duration: 0.3, type: 'sine', volume: 0.05, delay: 0.12 });
          this.noise({ duration: 0.25, volume: 0.04, filter: 'bandpass', freq: 500 });
          break;
        case 'victory':
          [523, 659, 784, 1046].forEach((f, i) => {
            this.tone({ start: f, duration: 0.22, type: 'triangle', volume: 0.08, delay: i * 0.13 });
          });
          break;
        case 'defeat':
          [392, 330, 261, 196].forEach((f, i) => {
            this.tone({ start: f, duration: 0.35, type: 'sine', volume: 0.08, delay: i * 0.18 });
          });
          break;
        default:
          break;
      }
    } catch {
      // 音频失败不影响游戏
    }
  }

  playKill(tier) {
    const map = { 1: 'kill1', 2: 'kill2', 3: 'kill3', 4: 'kill4' };
    this.play(map[tier] || 'kill1');
  }
}
