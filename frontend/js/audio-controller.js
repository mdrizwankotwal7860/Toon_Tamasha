/**
 * TOON TAMASHA - Unified Web Audio API Controller
 * Supports dual-stem playback (independent Backing Music + Vocal Lead channels),
 * dedicated vocal-only AnalyserNode (so mouth opens ONLY on vocals, never background drums),
 * feedback-free live microphone recording (with optional backing sing-along),
 * mute-safe MediaStream export routing, and waveform capture.
 */

import { resolveMediaUrl } from "./config.js";

export class AudioController {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.exportMixGain = null;
    this.silentSinkGain = null;
    this.musicGain = null;
    this.vocalGain = null;

    this.analyser = null; // Master audio mix (beat, waveform, stage EQ)
    this.vocalAnalyser = null; // Vocal/mic only (drives avatar mouth strictly)
    this.exportDest = null;

    this.freqData = null;
    this.timeData = null;
    this.vocalFreqData = null;
    this.vocalTimeData = null;

    this.currentBuffer = null;
    this.currentVocalBuffer = null;
    this.currentSource = null;
    this.currentVocalSource = null;

    this.isPlaying = false;
    this.isPaused = false;
    this.loop = false;
    this.muted = false;
    this.volume = 0.88;

    this.musicEnabled = true;
    this.musicVolume = 0.65;
    this.vocalEnabled = true;
    this.vocalVolume = 0.95;

    this.startedAtCtxTime = 0;
    this.pauseOffsetSec = 0;
    this.durationSec = 0;
    this._smoothedLevel = 0;
    this._smoothedVocalLevel = 0;
    this._hasSeparateVocalStem = true;
    this._attachEndToVocal = false;

    this.mediaEl = null;
    this.mediaElSource = null;

    this._sfxCache = new Map();
    this._onEnded = null;

    this.micStream = null;
    this.micSource = null;
    this.micExportGain = null;
    this.micRecorder = null;
    this.micChunks = [];
    this.isRecordingMic = false;
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume;

      // Keeps exported WebM audio active even if user mutes local monitor speakers
      this.exportMixGain = this.ctx.createGain();
      this.exportMixGain.gain.value = this.volume;

      // Zero-gain sink keeps dead-end vocalAnalyser & export paths alive cleanly
      this.silentSinkGain = this.ctx.createGain();
      this.silentSinkGain.gain.value = 0;
      this.silentSinkGain.connect(this.ctx.destination);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = this.musicEnabled ? this.musicVolume : 0;

      this.vocalGain = this.ctx.createGain();
      this.vocalGain.gain.value = this.vocalEnabled ? this.vocalVolume : 0;

      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.65;
      this.freqData = new Uint8Array(this.analyser.frequencyBinCount);
      this.timeData = new Uint8Array(this.analyser.fftSize);

      this.vocalAnalyser = this.ctx.createAnalyser();
      this.vocalAnalyser.fftSize = 256;
      this.vocalAnalyser.smoothingTimeConstant = 0.62;
      this.vocalFreqData = new Uint8Array(this.vocalAnalyser.frequencyBinCount);
      this.vocalTimeData = new Uint8Array(this.vocalAnalyser.fftSize);

      this.exportDest = this.ctx.createMediaStreamDestination();

      // Master graph: both stems feed audible masterAnalyser -> speakers + export
      this.musicGain.connect(this.analyser);
      this.vocalGain.connect(this.analyser);

      // Side-tap vocalAnalyser reads ONLY vocals/mic (drums never trigger mouth!)
      this.vocalGain.connect(this.vocalAnalyser);
      this.vocalAnalyser.connect(this.silentSinkGain);

      this.analyser.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      this.analyser.connect(this.exportMixGain);
      this.exportMixGain.connect(this.exportDest);
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  getExportAudioStream() {
    this.ensureContext();
    return this.exportDest.stream;
  }

  setVolume(val) {
    this.volume = Math.max(0, Math.min(1, Number(val)));
    if (this.masterGain && !this.muted) {
      this.masterGain.gain.setValueAtTime(this.volume, this.ctx.currentTime);
    }
    if (this.exportMixGain) {
      this.exportMixGain.gain.setValueAtTime(this.volume, this.ctx.currentTime);
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime);
    }
  }

  setMusicEnabled(enabled) {
    this.musicEnabled = Boolean(enabled);
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setValueAtTime(this.musicEnabled ? this.musicVolume : 0, this.ctx.currentTime);
    }
  }

  setMusicVolume(val) {
    this.musicVolume = Math.max(0, Math.min(1, Number(val)));
    if (this.musicGain && this.ctx && this.musicEnabled) {
      this.musicGain.gain.setValueAtTime(this.musicVolume, this.ctx.currentTime);
    }
  }

  setVocalEnabled(enabled) {
    this.vocalEnabled = Boolean(enabled);
    if (this.vocalGain && this.ctx) {
      this.vocalGain.gain.setValueAtTime(this.vocalEnabled ? this.vocalVolume : 0, this.ctx.currentTime);
    }
  }

  setVocalVolume(val) {
    this.vocalVolume = Math.max(0, Math.min(1, Number(val)));
    if (this.vocalGain && this.ctx && this.vocalEnabled) {
      this.vocalGain.gain.setValueAtTime(this.vocalVolume, this.ctx.currentTime);
    }
  }

  async loadAudioBuffer(url) {
    this.ensureContext();
    const resolvedUrl = resolveMediaUrl(url);
    const res = await fetch(resolvedUrl);
    if (!res.ok) throw new Error(`Unable to load audio: ${resolvedUrl}`);
    const arr = await res.arrayBuffer();
    return await this.ctx.decodeAudioData(arr);
  }

  async playUrl(url, { loop = false, onEnded = null, route = "music" } = {}) {
    this.stop();
    this.loop = loop;
    this._onEnded = onEnded;
    this.pauseOffsetSec = 0;
    this._smoothedLevel = 0;
    this._smoothedVocalLevel = 0;
    this._hasSeparateVocalStem = route === "vocal";
    this._attachEndToVocal = false;

    try {
      const buffer = await this.loadAudioBuffer(url);
      this.currentBuffer = route === "vocal" ? null : buffer;
      this.currentVocalBuffer = route === "vocal" ? buffer : null;
      this.durationSec = buffer.duration;
      this._startStemsAt(0);
      return this.durationSec;
    } catch {
      return await this._playViaMediaElement(url, { loop, onEnded, route });
    }
  }

  async playDualStems(backingUrl, vocalUrl = null, { loop = false, onEnded = null } = {}) {
    this.stop();
    this.loop = loop;
    this._onEnded = onEnded;
    this.pauseOffsetSec = 0;
    this._smoothedLevel = 0;
    this._smoothedVocalLevel = 0;
    this._attachEndToVocal = false;

    const [musicBuf, vocalBuf] = await Promise.all([
      backingUrl ? this.loadAudioBuffer(backingUrl) : Promise.resolve(null),
      vocalUrl ? this.loadAudioBuffer(vocalUrl).catch(() => null) : Promise.resolve(null),
    ]);

    this._hasSeparateVocalStem = Boolean(vocalBuf);
    this.currentBuffer = musicBuf;
    this.currentVocalBuffer = vocalBuf;
    this.durationSec = Math.max(musicBuf?.duration || 0, vocalBuf?.duration || 0);
    if (this.durationSec <= 0) {
      throw new Error("No audio buffers available to play.");
    }
    this._startStemsAt(0);
    return this.durationSec;
  }

  async playRecordedWithBacking(recordedUrl, backingUrl = null, { onEnded = null } = {}) {
    this.stop();
    this.loop = false;
    this._onEnded = onEnded;
    this.pauseOffsetSec = 0;
    this._smoothedLevel = 0;
    this._smoothedVocalLevel = 0;
    this._hasSeparateVocalStem = true;
    this._attachEndToVocal = true;

    const [vocalBuf, musicBuf] = await Promise.all([
      this.loadAudioBuffer(recordedUrl),
      backingUrl ? this.loadAudioBuffer(backingUrl).catch(() => null) : Promise.resolve(null),
    ]);

    this.currentVocalBuffer = vocalBuf;
    this.currentBuffer = musicBuf;
    // Recorded user vocal determines full performance duration
    this.durationSec = vocalBuf.duration;
    this._startStemsAt(0, { attachEndToVocal: true });
    return this.durationSec;
  }

  _playViaMediaElement(url, { loop = false, onEnded = null, route = "vocal" } = {}) {
    return new Promise((resolve, reject) => {
      this.ensureContext();
      const audioEl = new Audio(resolveMediaUrl(url));
      audioEl.loop = loop;
      audioEl.playbackRate = 1.0;
      audioEl.crossOrigin = "anonymous";
      const src = this.ctx.createMediaElementSource(audioEl);
      src.connect(route === "vocal" ? this.vocalGain : this.musicGain);

      this.mediaEl = audioEl;
      this.mediaElSource = src;
      this.currentBuffer = route === "vocal" ? null : { fallbackElement: true };
      this.currentVocalBuffer = route === "vocal" ? { fallbackElement: true } : null;

      audioEl.onloadedmetadata = () => {
        if (Number.isFinite(audioEl.duration) && audioEl.duration > 0) {
          this.durationSec = audioEl.duration;
        }
      };
      audioEl.onended = () => {
        if (!this.loop && this.mediaEl === audioEl) {
          this.isPlaying = false;
          this.isPaused = false;
          this._smoothedLevel = 0;
          this._smoothedVocalLevel = 0;
          if (typeof onEnded === "function") onEnded();
        }
      };
      audioEl
        .play()
        .then(() => {
          this.isPlaying = true;
          this.isPaused = false;
          resolve(Number.isFinite(audioEl.duration) && audioEl.duration > 0 ? audioEl.duration : 15);
        })
        .catch(reject);
    });
  }

  _startStemsAt(offsetSec, { attachEndToVocal = this._attachEndToVocal } = {}) {
    if (!this.currentBuffer && !this.currentVocalBuffer) return;
    this._teardownSource();
    this.ensureContext();

    const safeOffset = Math.max(0, Math.min(offsetSec, Math.max(0, this.durationSec - 0.02)));
    this.startedAtCtxTime = this.ctx.currentTime - safeOffset;
    this.isPlaying = true;
    this.isPaused = false;

    const attachEndWatcher = (src) => {
      src.onended = () => {
        if (this.currentSource !== src && this.currentVocalSource !== src) return;
        if (!this.isPaused && !this.loop) {
          this.isPlaying = false;
          this.pauseOffsetSec = 0;
          this._smoothedLevel = 0;
          this._smoothedVocalLevel = 0;
          this._teardownSource();
          if (typeof this._onEnded === "function") {
            this._onEnded();
          }
        }
      };
    };

    if (this.currentBuffer && !this.currentBuffer.fallbackElement) {
      const mSrc = this.ctx.createBufferSource();
      mSrc.buffer = this.currentBuffer;
      mSrc.loop = this.loop || attachEndToVocal;
      mSrc.playbackRate.value = 1.0;
      mSrc.connect(this.musicGain);
      mSrc.start(0, safeOffset % Math.max(0.1, this.currentBuffer.duration));
      this.currentSource = mSrc;
      if (!attachEndToVocal && !this.currentVocalBuffer) {
        attachEndWatcher(mSrc);
      }
    }

    if (this.currentVocalBuffer && !this.currentVocalBuffer.fallbackElement) {
      const vSrc = this.ctx.createBufferSource();
      vSrc.buffer = this.currentVocalBuffer;
      vSrc.loop = this.loop;
      vSrc.playbackRate.value = 1.0;
      vSrc.connect(this.vocalGain);
      vSrc.start(0, safeOffset);
      this.currentVocalSource = vSrc;
      attachEndWatcher(vSrc);
    } else if (this.currentSource && attachEndToVocal) {
      attachEndWatcher(this.currentSource);
    }
  }

  pause() {
    if (!this.isPlaying || !this.ctx) return;
    if (this.mediaEl) {
      this.mediaEl.pause();
      this.isPaused = true;
      this.isPlaying = false;
      this._smoothedLevel = 0;
      this._smoothedVocalLevel = 0;
      return;
    }
    this.pauseOffsetSec = this.getCurrentTime();
    this.isPaused = true;
    this.isPlaying = false;
    this._smoothedLevel = 0;
    this._smoothedVocalLevel = 0;
    this._teardownSource();
  }

  resume() {
    if (!this.isPaused || (!this.currentBuffer && !this.currentVocalBuffer)) return;
    if (this.mediaEl) {
      this.ensureContext();
      this.mediaEl.playbackRate = 1.0;
      this.mediaEl.play().catch(() => {});
      this.isPlaying = true;
      this.isPaused = false;
      return;
    }
    this._startStemsAt(this.pauseOffsetSec);
  }

  replay() {
    if (!this.currentBuffer && !this.currentVocalBuffer) return;
    if (this.mediaEl) {
      this.ensureContext();
      this.mediaEl.currentTime = 0;
      this.mediaEl.playbackRate = 1.0;
      this.mediaEl.play().catch(() => {});
      this.isPlaying = true;
      this.isPaused = false;
      return;
    }
    this.pauseOffsetSec = 0;
    this._startStemsAt(0);
  }

  stop() {
    this.isPlaying = false;
    this.isPaused = false;
    this.pauseOffsetSec = 0;
    this._smoothedLevel = 0;
    this._smoothedVocalLevel = 0;
    if (this.mediaEl) {
      try {
        this.mediaEl.pause();
        this.mediaEl.currentTime = 0;
      } catch {
        // Ignore
      }
      if (this.mediaElSource) {
        try {
          this.mediaElSource.disconnect();
        } catch {
          // Ignore
        }
      }
      this.mediaEl = null;
      this.mediaElSource = null;
      this.currentBuffer = null;
      this.currentVocalBuffer = null;
    }
    this._teardownSource();
  }

  _teardownSource() {
    for (const key of ["currentSource", "currentVocalSource"]) {
      const old = this[key];
      this[key] = null;
      if (old) {
        old.onended = null;
        try {
          old.stop();
        } catch {
          // Already stopped
        }
        try {
          old.disconnect();
        } catch {
          // Ignore
        }
      }
    }
  }

  getCurrentTime() {
    if (this.mediaEl) {
      return this.mediaEl.currentTime || 0;
    }
    if (!this.currentBuffer && !this.currentVocalBuffer) return 0;
    if (this.isPaused) return this.pauseOffsetSec;
    if (!this.isPlaying || !this.ctx) return 0;
    const elapsed = this.ctx.currentTime - this.startedAtCtxTime;
    if (this.loop && this.durationSec > 0) {
      return elapsed % this.durationSec;
    }
    return Math.min(this.durationSec, Math.max(0, elapsed));
  }

  _measureAnalyser(analyser, timeData, freqData, prevSmooth) {
    analyser.getByteTimeDomainData(timeData);
    let sqSum = 0;
    for (let i = 0; i < timeData.length; i++) {
      const norm = (timeData[i] - 128) / 128;
      sqSum += norm * norm;
    }
    const rms = Math.sqrt(sqSum / timeData.length);
    const rmsNorm = Math.min(1, Math.max(0, (rms - 0.015) / 0.22));

    analyser.getByteFrequencyData(freqData);
    let bandSum = 0;
    const count = Math.min(36, freqData.length);
    for (let i = 2; i < count; i++) {
      bandSum += freqData[i];
    }
    const freqNorm = Math.min(1, Math.max(0, (bandSum / Math.max(1, count - 2) - 16) / 115));

    const instant = rmsNorm * 0.6 + freqNorm * 0.4;
    const alpha = instant > prevSmooth ? 0.4 : 0.24;
    return Math.min(1, Math.max(0, prevSmooth * (1 - alpha) + instant * alpha));
  }

  /**
   * Master mix audio intensity (for beat bounce, equalizer, stage reaction).
   */
  getAudioIntensity() {
    if ((!this.isPlaying && !this.isRecordingMic) || !this.analyser || !this.freqData || !this.timeData) {
      this._smoothedLevel *= 0.65;
      if (this._smoothedLevel < 0.01) this._smoothedLevel = 0;
      return this._smoothedLevel;
    }
    this._smoothedLevel = this._measureAnalyser(this.analyser, this.timeData, this.freqData, this._smoothedLevel);
    return this._smoothedLevel;
  }

  /**
   * Dedicated vocal-only RMS intensity (strictly 0 when vocals pause or vocal stem is muted).
   * Falls back to master analyser ONLY when playing a mixed custom file without separate stems.
   */
  getVocalIntensity() {
    if (!this.isPlaying && !this.isRecordingMic) {
      this._smoothedVocalLevel *= 0.55;
      if (this._smoothedVocalLevel < 0.01) this._smoothedVocalLevel = 0;
      return this._smoothedVocalLevel;
    }
    if (this.isPlaying && !this.isRecordingMic && !this.vocalEnabled && this._hasSeparateVocalStem) {
      this._smoothedVocalLevel = 0;
      return 0;
    }
    const useMasterFallback = !this.isRecordingMic && !this._hasSeparateVocalStem;
    if (useMasterFallback && this.analyser) {
      this._smoothedVocalLevel = this._measureAnalyser(
        this.analyser,
        this.timeData,
        this.freqData,
        this._smoothedVocalLevel
      );
      return this._smoothedVocalLevel;
    }
    if (!this.vocalAnalyser || !this.vocalFreqData || !this.vocalTimeData) {
      return 0;
    }
    this._smoothedVocalLevel = this._measureAnalyser(
      this.vocalAnalyser,
      this.vocalTimeData,
      this.vocalFreqData,
      this._smoothedVocalLevel
    );
    return this._smoothedVocalLevel;
  }

  getWaveformSamples() {
    if ((!this.isPlaying && !this.isRecordingMic) || !this.analyser || !this.timeData) {
      return null;
    }
    this.analyser.getByteTimeDomainData(this.timeData);
    return this.timeData;
  }

  async preloadSfx(names = ["punch", "boing", "bounce", "reaction", "victory"]) {
    this.ensureContext();
    await Promise.all(
      names.map(async (name) => {
        if (this._sfxCache.has(name)) return;
        try {
          const buf = await this.loadAudioBuffer(`/assets/audio/sfx/${name}.wav`);
          this._sfxCache.set(name, buf);
        } catch {
          // Fallback synth active
        }
      })
    );
  }

  playSfx(name) {
    this.ensureContext();
    const cached = this._sfxCache.get(name);
    if (cached) {
      const src = this.ctx.createBufferSource();
      src.buffer = cached;
      src.connect(this.masterGain);
      src.connect(this.exportMixGain);
      src.start(0);
      return;
    }
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const now = this.ctx.currentTime;
    osc.type = name === "boing" ? "sine" : "triangle";
    osc.frequency.setValueAtTime(name === "boing" ? 210 : 150, now);
    osc.frequency.exponentialRampToValueAtTime(name === "boing" ? 480 : 55, now + 0.25);
    gain.gain.setValueAtTime(0.4, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(gain);
    gain.connect(this.masterGain);
    gain.connect(this.exportMixGain);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  /**
   * Starts microphone recording with ZERO speaker feedback loop (mic never routes to ctx.destination).
   * Optionally plays an instrumental backingUrl cleanly while recording user's voice.
   */
  async startMicRecording({ withBackingUrl = null } = {}) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error("Microphone recording is not supported in this browser.");
    }
    this.stop();
    this.ensureContext();

    this.micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    this.micSource = this.ctx.createMediaStreamSource(this.micStream);

    // Route live mic ONLY to silent vocalAnalyser + video export bus (NEVER speakers -> zero feedback!)
    this.micSource.connect(this.vocalAnalyser);
    this.micExportGain = this.ctx.createGain();
    this.micExportGain.gain.value = 1.0;
    this.micSource.connect(this.micExportGain);
    this.micExportGain.connect(this.exportDest);

    if (withBackingUrl) {
      try {
        const musicBuf = await this.loadAudioBuffer(withBackingUrl);
        this.currentBuffer = musicBuf;
        this.currentVocalBuffer = null;
        this.durationSec = musicBuf.duration;
        this.loop = true;
        this._startStemsAt(0);
      } catch {
        // Proceed with voice-only recording if backing unavailable
      }
    }

    this.micChunks = [];
    this.micRecorder = new MediaRecorder(this.micStream);
    this.micRecorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) this.micChunks.push(ev.data);
    };
    this.micRecorder.start(100);
    this.isRecordingMic = true;
  }

  stopMicRecording() {
    return new Promise((resolve) => {
      if (!this.micRecorder || !this.isRecordingMic) {
        resolve(null);
        return;
      }
      this.micRecorder.onstop = () => {
        const mimeType = this.micRecorder.mimeType || "audio/webm";
        const blob = new Blob(this.micChunks, { type: mimeType });
        const url = URL.createObjectURL(blob);
        this._cleanupMic();
        this.stop();
        resolve({ blob, url, mimeType });
      };
      this.isRecordingMic = false;
      this.micRecorder.stop();
    });
  }

  _cleanupMic() {
    if (this.micSource) {
      try {
        this.micSource.disconnect();
      } catch {
        // Ignore
      }
      this.micSource = null;
    }
    if (this.micExportGain) {
      try {
        this.micExportGain.disconnect();
      } catch {
        // Ignore
      }
      this.micExportGain = null;
    }
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
      this.micStream = null;
    }
    this.micRecorder = null;
  }

  getVocalWaveformSamples() {
    if ((!this.isPlaying && !this.isRecordingMic) || !this.vocalAnalyser || !this.vocalTimeData) {
      return null;
    }
    this.vocalAnalyser.getByteTimeDomainData(this.vocalTimeData);
    return this.vocalTimeData;
  }

  /**
   * Decodes a recorded browser MediaRecorder Blob (WebM/OGG) into an uncompressed mono PCM WAV Blob
   * so the backend AudioMixerService works seamlessly even when FFmpeg is not installed locally.
   */
  async convertBlobToWavBlob(blob) {
    this.ensureContext();
    const arrayBuf = await blob.arrayBuffer();
    const audioBuf = await this.ctx.decodeAudioData(arrayBuf);
    const numChannels = audioBuf.numberOfChannels;
    const length = audioBuf.length;
    const sampleRate = audioBuf.sampleRate;

    const mono = new Float32Array(length);
    for (let ch = 0; ch < numChannels; ch++) {
      const chData = audioBuf.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        mono[i] += chData[i] / numChannels;
      }
    }

    const buffer = new ArrayBuffer(44 + length * 2);
    const view = new DataView(buffer);
    const writeStr = (offset, str) => {
      for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
    };

    writeStr(0, "RIFF");
    view.setUint32(4, 36 + length * 2, true);
    writeStr(8, "WAVE");
    writeStr(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, "data");
    view.setUint32(40, length * 2, true);

    let offset = 44;
    for (let i = 0; i < length; i++) {
      const s = Math.max(-1, Math.min(1, mono[i]));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      offset += 2;
    }

    return {
      wavBlob: new Blob([buffer], { type: "audio/wav" }),
      durationSec: audioBuf.duration,
    };
  }
}
