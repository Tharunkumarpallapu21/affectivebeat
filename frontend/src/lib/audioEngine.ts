/**
 * Real polyphonic Web Audio API synthesizer with live AnalyserNode output
 * for real-time waveform visualization on the Music Player page.
 */

import type { Expression, Song } from '../types';

const CHORD_PROGRESSIONS: Record<Expression, number[][]> = {
  happy: [
    [261.63, 329.63, 392.0],
    [392.0, 493.88, 587.33],
    [220.0, 261.63, 329.63],
    [349.23, 440.0, 523.25],
  ],
  sad: [
    [220.0, 261.63, 329.63],
    [174.61, 220.0, 261.63],
    [196.0, 246.94, 293.66],
    [164.81, 196.0, 246.94],
  ],
  angry: [
    [146.83, 220.0, 293.66],
    [116.54, 174.61, 233.08],
    [130.81, 196.0, 261.63],
    [110.0, 164.81, 220.0],
  ],
  neutral: [
    [174.61, 220.0, 261.63, 329.63],
    [164.81, 196.0, 246.94, 293.66],
    [146.83, 174.61, 220.0, 261.63],
    [130.81, 164.81, 196.0, 246.94],
  ],
  surprised: [
    [329.63, 415.3, 493.88],
    [277.18, 329.63, 415.3],
    [220.0, 277.18, 329.63],
    [246.94, 311.13, 369.99],
  ],
};

function genreWaveform(genre: string): OscillatorType {
  switch (genre) {
    case 'Rock': return 'sawtooth';
    case 'Electronic': return 'square';
    case 'Pop': return 'triangle';
    case 'Ambient': return 'sine';
    case 'Lo-Fi': return 'triangle';
    default: return 'sine';
  }
}

export class SynthAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private analyser: AnalyserNode | null = null;
  private waveBuf: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(128));
  private timer: number | null = null;
  private step = 0;
  private currentSong: Song | null = null;
  private volume = 0.35;
  private isPlaying = false;

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.filter = this.ctx.createBiquadFilter();
      this.filter.type = 'lowpass';
      this.filter.frequency.value = 1800;
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume * 0.45;
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.82;
      this.waveBuf = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));
      this.filter.connect(this.masterGain);
      this.masterGain.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public getWaveformData(): Uint8Array | null {
    if (!this.analyser || !this.isPlaying) return null;
    this.analyser.getByteTimeDomainData(this.waveBuf);
    return this.waveBuf;
  }

  public setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume * 0.45, this.ctx.currentTime, 0.04);
    }
  }

  public start(song: Song, startSec = 0): void {
    this.stop();
    this.currentSong = song;
    this.isPlaying = true;
    const ctx = this.ensureContext();
    const bpm = Math.max(60, Math.min(165, song.tempo_bpm || 100));
    const beatMs = (60 / bpm) * 1000;
    this.step = Math.floor((startSec * 1000) / (beatMs / 2));

    if (this.filter) {
      this.filter.frequency.value =
        song.genre_name === 'Lo-Fi' ? 950 : song.genre_name === 'Ambient' ? 1100 : song.genre_name === 'Rock' ? 2400 : 1900;
    }

    const tick = () => {
      if (!this.isPlaying || !this.currentSong || !this.ctx || !this.filter) return;
      this.playStep(this.currentSong, this.step, beatMs / 1000, ctx, this.filter);
      this.step += 1;
    };

    tick();
    this.timer = window.setInterval(tick, beatMs / 2);
  }

  private playStep(song: Song, step: number, beatSec: number, ctx: AudioContext, dest: AudioNode): void {
    const now = ctx.currentTime;
    const prog = CHORD_PROGRESSIONS[song.primary_expression] || CHORD_PROGRESSIONS.neutral;
    const seedShift = Math.pow(2, ((song.catalog_index % 7) - 3) / 12);
    const chordIdx = Math.floor(step / 8) % prog.length;
    const chord = prog[chordIdx];
    const sub = step % 8;

    if (sub === 0) {
      chord.forEach((freq) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = song.genre_name === 'Rock' ? 'triangle' : 'sine';
        osc.frequency.value = freq * seedShift;
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.11, now + 0.12);
        g.gain.exponentialRampToValueAtTime(0.001, now + beatSec * 3.8);
        osc.connect(g);
        g.connect(dest);
        osc.start(now);
        osc.stop(now + beatSec * 4.0);
      });
    }

    if (sub % 4 === 0 || (song.primary_expression === 'angry' && sub % 2 === 0)) {
      const bass = ctx.createOscillator();
      const bg = ctx.createGain();
      bass.type = 'triangle';
      bass.frequency.value = (chord[0] * seedShift) / 2;
      bg.gain.setValueAtTime(0.001, now);
      bg.gain.linearRampToValueAtTime(0.18, now + 0.02);
      bg.gain.exponentialRampToValueAtTime(0.001, now + beatSec * 0.9);
      bass.connect(bg);
      bg.connect(dest);
      bass.start(now);
      bass.stop(now + beatSec);
    }

    const arpPattern = [0, 1, 2, 1, 0, 2, 1, 0];
    const noteIdx = arpPattern[(sub + (song.catalog_index % 3)) % arpPattern.length] % chord.length;
    const shouldPlayMelody =
      song.genre_name !== 'Ambient' || sub === 0 || sub === 3 || sub === 6;

    if (shouldPlayMelody && ((step + song.catalog_index) % 2 === 0 || song.primary_expression !== 'sad')) {
      const lead = ctx.createOscillator();
      const lg = ctx.createGain();
      lead.type = genreWaveform(song.genre_name);
      const octave = sub === 6 ? 2 : 1;
      lead.frequency.value = chord[noteIdx] * seedShift * octave;
      const peak = song.genre_name === 'Rock' || song.genre_name === 'Electronic' ? 0.055 : 0.09;
      lg.gain.setValueAtTime(0.001, now);
      lg.gain.linearRampToValueAtTime(peak, now + 0.015);
      lg.gain.exponentialRampToValueAtTime(0.001, now + beatSec * (song.genre_name === 'Ambient' ? 2.2 : 0.75));
      lead.connect(lg);
      lg.connect(dest);
      lead.start(now);
      lead.stop(now + beatSec * 2.3);
    }
  }

  public stop(): void {
    this.isPlaying = false;
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
  }

  public seekTo(song: Song, sec: number): void {
    if (this.isPlaying) {
      this.start(song, sec);
    }
  }
}
