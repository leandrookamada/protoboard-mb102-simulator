/**
 * Web Audio Synthesizer for Buzzer simulation
 */

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.oscillator = null;
    this.gainNode = null;
    this.isPlaying = false;
  }

  init() {
    if (!this.ctx) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (AudioContext) {
        this.ctx = new AudioContext();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  startBuzzer(frequency = 2300, volume = 0.2) {
    this.init();
    if (!this.ctx) return;

    if (this.isPlaying) {
      // Update frequency and volume
      if (this.oscillator) {
        this.oscillator.frequency.setTargetAtTime(frequency, this.ctx.currentTime, 0.05);
      }
      if (this.gainNode) {
        this.gainNode.gain.setTargetAtTime(volume, this.ctx.currentTime, 0.05);
      }
      return;
    }

    try {
      this.oscillator = this.ctx.createOscillator();
      this.gainNode = this.ctx.createGain();

      this.oscillator.type = 'square'; // Piezo buzzer typical square/harmonic wave
      this.oscillator.frequency.setValueAtTime(frequency, this.ctx.currentTime);
      
      this.gainNode.gain.setValueAtTime(0.001, this.ctx.currentTime);
      this.gainNode.gain.exponentialRampToValueAtTime(Math.min(volume, 0.5), this.ctx.currentTime + 0.02);

      this.oscillator.connect(this.gainNode);
      this.gainNode.connect(this.ctx.destination);

      this.oscillator.start();
      this.isPlaying = true;
    } catch (e) {
      console.warn('Audio start error:', e);
    }
  }

  stopBuzzer() {
    if (!this.isPlaying) return;
    // Detach first: a new startBuzzer() during the fade-out gets its own oscillator
    const { oscillator, gainNode } = this;
    this.oscillator = null;
    this.gainNode = null;
    this.isPlaying = false;

    const now = this.ctx.currentTime;
    gainNode.gain.cancelScheduledValues(now);
    gainNode.gain.setTargetAtTime(0, now, 0.01);
    oscillator.stop(now + 0.06);
  }

  playClick() {
    this.init();
    if (!this.ctx) return;
    try {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(800, this.ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(200, this.ctx.currentTime + 0.03);
      
      gain.gain.setValueAtTime(0.15, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.03);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start();
      osc.stop(this.ctx.currentTime + 0.035);
    } catch (e) {}
  }
}
