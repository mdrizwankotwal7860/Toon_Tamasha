/**
 * TOON TAMASHA - Auto Comedy Rap & WinRT Speech Client
 * Communicates with the local Flask backend (`/api/sing/...`) which invokes Windows
 * WinRT SpeechSynthesizer dynamically (never paid APIs; never claims spoken TTS is singing).
 */

import { apiUrl } from "./config.js";

export class SpeechRapClient {
  constructor() {
    this.lastSessionId = null;
    this.cachedStatus = null;
  }

  async fetchStatus() {
    const res = await fetch(apiUrl("/api/sing/status"));
    if (!res.ok) {
      throw new Error("Unable to reach Toon Tamasha singing backend.");
    }
    this.cachedStatus = await res.json();
    return this.cachedStatus;
  }

  async generateLyrics({ topic, language = "hindi", seed = null }) {
    const res = await fetch(apiUrl("/api/sing/rap/lyrics"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ topic, language, seed }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || "Failed to generate comedy lyrics.");
    }
    return data;
  }

  async generateSpokenRapAudio({
    topic,
    language = "hindi",
    voiceName = null,
    beatStyle = "robot",
    bpm = 112,
    segments = null,
    title = null,
  }) {
    // Clean up prior temporary rap session to respect user storage & privacy
    await this.cleanupPreviousSession();

    const res = await fetch(apiUrl("/api/sing/rap/generate"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ topic, language, voiceName, beatStyle, bpm, segments, title }),
    });
    const data = await res.json();
    if (!res.ok) {
      const err = new Error(data.error || "Speech synthesis unavailable.");
      err.fallbackData = data;
      throw err;
    }
    this.lastSessionId = data.sessionId || null;
    return data;
  }

  async cleanupPreviousSession() {
    if (!this.lastSessionId) return;
    const oldId = this.lastSessionId;
    this.lastSessionId = null;
    try {
      await fetch(apiUrl(`/api/sing/rap/session/${encodeURIComponent(oldId)}`), { method: "DELETE" });
    } catch {
      // Ignore cleanup errors
    }
  }
}
