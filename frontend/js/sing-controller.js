/**
 * TOON TAMASHA - Hybrid Hindi Comedy Singing Studio Controller
 * Mode A: Real Song Mode + Admin Team Recording Studio (3s countdown, waveform, WAV/MP3 import, FFmpeg/SciPy mixing & timestamp stamping).
 * Mode B: Auto Comedy Rap Mode using dynamic Windows WinRT SpeechSynthesizer + beat alignment (`speech-output.js`).
 */

import { AudioController } from "./audio-controller.js";
import { AvatarController } from "./avatar-controller.js";
import { AVATAR_STATES, AvatarStateManager } from "./avatar-state.js";
import { escapeHtml, initSharedChrome, refreshSessionChip, showToast } from "./app.js";
import { apiUrl } from "./config.js";
import { ExportController } from "./export-controller.js";
import { generateComedyLyrics } from "./lyrics-generator.js";
import { SpeechRapClient } from "./speech-output.js";
import {
  createDefaultAvatarProfile,
  generateSamplePortraitBlob,
  loadActiveAvatar,
  saveActiveAvatar,
} from "./storage.js";

const stateManager = new AvatarStateManager("sing");
const audioController = new AudioController();
const rapClient = new SpeechRapClient();

let avatarController = null;
let profile = loadActiveAvatar() || createDefaultAvatarProfile();

let studioMode = "real"; // "real" | "rap"
let songs = [];
let activeSong = null;

// Visitor Booth state
let customRecordingUrl = null;
let customRecordingBlob = null;
let customRecordingMime = "audio/webm";
let customSourceTitle = "";
let customPlayedWithBacking = false;
let singAlongBacking = true;
let pitchCueEnabled = false;
let preferDevanagari = false;

// Mode B: Auto Comedy Rap state
let winrtStatus = null;
let rapLyricsDraft = null;
let activeRapSession = null;

// Mode A: Admin Team Recording Studio state (PIN never stored/hardcoded in JS)
let verifiedAdminPin = "";
let studioPendingBlob = null;
let studioPendingFilename = "recording.wav";
let studioPendingUrl = null;
let studioRecStartAt = 0;
let studioRecTimerInterval = null;
let studioWaveRafId = null;

let audienceScore = 0;
let previewStopTimer = null;
let mouthPreviewTimer = null;

async function loadSongsManifest() {
  const res = await fetch(apiUrl("/api/sing/songs"));
  const data = await res.json();
  return data.songs || [];
}

function updateAvatarBanner() {
  const active = loadActiveAvatar();
  const banner = document.getElementById("noAvatarBanner");
  if (banner) {
    banner.classList.toggle("hidden", Boolean(active && active.cartoonDataUrl));
  }
  if (active) profile = active;
  avatarController?.setProfile(profile);
}

function setAudioStatus(text) {
  const el = document.getElementById("singAudioStatusBadge");
  if (el) el.textContent = text;
}

function setVocalNote(text) {
  const el = document.getElementById("singVocalStatusNote");
  if (el) el.textContent = text;
}

function formatLyricText(lineObj) {
  if (!lineObj) return "";
  if (preferDevanagari && lineObj.devanagari) return lineObj.devanagari;
  if (!preferDevanagari && lineObj.hinglish) return lineObj.hinglish;
  return lineObj.text || "";
}

function clearPendingPreviewTimer() {
  if (previewStopTimer !== null) {
    window.clearTimeout(previewStopTimer);
    previewStopTimer = null;
  }
}

function switchMode(nextMode) {
  studioMode = nextMode;
  clearPendingPreviewTimer();
  audioController.stop();
  stateManager.stopAllAnimations();

  document.getElementById("modeRealSongBtn")?.classList.toggle("active", nextMode === "real");
  document.getElementById("modeAutoRapBtn")?.classList.toggle("active", nextMode === "rap");
  document.getElementById("realSongPanel")?.classList.toggle("hidden", nextMode !== "real");
  document.getElementById("autoRapPanel")?.classList.toggle("hidden", nextMode !== "rap");

  if (nextMode === "rap") {
    setPerformanceMode("funny_rap");
    setAudioStatus("Mode B: Auto Comedy Rap Ready");
    setVocalNote("HINDI COMEDY RAP / SPOKEN RHYTHMIC PERFORMANCE (Not Natural Singing)");
    updateLyricsDisplay("Enter a topic & generate rhythmic Hindi comedy rap!", "Uses local Windows WinRT Hindi voices.");
  } else {
    setAudioStatus("Mode A: Real Song Library");
    setVocalNote("Select a comedy song or open Team Recording Studio to record official vocals.");
    updateLyricsDisplay("Pick a song from the 10 Hindi Comedy categories!", "");
  }
  syncControls();
}

function renderSongsList() {
  const listEl = document.getElementById("songsList");
  if (!listEl) return;

  listEl.innerHTML = songs
    .map(
      (s, idx) => `
    <div class="song-item ${activeSong?.id === s.id && studioMode === "real" && !customSourceTitle ? "active" : ""}" data-song-id="${escapeHtml(s.id)}">
      <div style="flex:1;">
        <div class="song-item-title">${idx === 0 ? "⭐ " : ""}${escapeHtml(s.category)} — ${escapeHtml(s.title)}</div>
        <div class="song-item-desc">${escapeHtml(s.description)}</div>
        <div class="song-item-meta">${escapeHtml(s.language)} • ${escapeHtml(s.musicStyle)} • ${s.durationSec}s • ${s.hasRealVocal ? "✅ REAL VOCAL" : s.synthVocalAudio ? "🤖 AI-SYNTHESIZED SINGING (PoC — Not Human)" : "🎤 KARAOKE INSTRUMENTAL MODE"}</div>
      </div>
      <div class="song-item-actions">
        <button type="button" class="btn btn-sm btn-cyan song-preview-btn" data-song-id="${escapeHtml(s.id)}">👁️ Preview</button>
        <button type="button" class="btn btn-sm btn-primary song-play-btn" data-song-id="${escapeHtml(s.id)}">▶ Play</button>
      </div>
    </div>`
    )
    .join("");

  listEl.querySelectorAll(".song-play-btn").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const selected = songs.find((x) => x.id === btn.dataset.songId);
      if (selected) {
        activeSong = selected;
        renderAdminStudioSongTarget();
        playKaraokeSong(selected, { previewOnly: false });
      }
    });
  });

  listEl.querySelectorAll(".song-preview-btn").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const selected = songs.find((x) => x.id === btn.dataset.songId);
      if (selected) {
        activeSong = selected;
        renderAdminStudioSongTarget();
        playKaraokeSong(selected, { previewOnly: true });
      }
    });
  });
}

function setPerformanceMode(mode) {
  document.querySelectorAll(".perf-mode-btn[data-perf-mode]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.perfMode === mode);
  });
  stateManager.updateTransient({ singPerformanceStyle: mode });
}

async function playKaraokeSong(song, { previewOnly = false } = {}) {
  clearPendingPreviewTimer();
  activeSong = song;
  activeRapSession = null;
  customSourceTitle = "";
  customPlayedWithBacking = false;
  setPerformanceMode(song.performanceMode || "bollywood_comedy");
  renderSongsList();
  renderAdminStudioSongTarget();

  const songLabel = document.getElementById("singCurrentSongLabel");
  if (songLabel) {
    songLabel.textContent = previewOnly ? `👁️ Preview: ${song.title}` : `🎵 ${song.title}`;
  }

  try {
    const backingStemUrl = !song.hasRealVocal && song.synthBackingAudio
      ? song.synthBackingAudio
      : song.backingAudio;
    const vocalStemUrl = song.hasRealVocal
      ? song.vocalAudio
      : song.synthVocalAudio
        ? song.synthVocalAudio
        : pitchCueEnabled
          ? song.melodyCueAudio
          : null;

    const duration = await audioController.playDualStems(backingStemUrl, vocalStemUrl, {
      loop: false,
      onEnded: handlePlaybackEnded,
    });
    document.getElementById("singDurationText").textContent = `${duration.toFixed(1)}s`;

    if (song.hasRealVocal) {
      setAudioStatus("✅ REAL SONG MODE — Recorded Vocal + Quiet Backing");
      setVocalNote("Playing verified Hindi singing recording — mouth moves strictly to vocal audio");
    } else if (song.synthVocalAudio) {
      setAudioStatus("🤖 AI-SYNTHESIZED SINGING (SciPy TD-PSOLA PoC — Not Human Singing)");
      setVocalNote("AI-Synthesized Hindi melody over backing beat — cartoon mouth animates to synthesized vocals");
    } else if (pitchCueEnabled) {
      setAudioStatus("KARAOKE INSTRUMENTAL + Pitch Cue");
      setVocalNote("Instrumental Karaoke + synth pitch cue (NO real vocal recorded yet)");
    } else {
      setAudioStatus("KARAOKE INSTRUMENTAL MODE (No Vocal Recorded)");
      setVocalNote("Instrumental track + timed lyrics only — record vocals in Team Studio or Sing-Along Booth!");
    }

    stateManager.transitionTo(AVATAR_STATES.SINGING, {
      singPlaying: true,
      singMood: song.mood || "comedy",
      singPerformanceStyle: song.performanceMode || "bollywood_comedy",
    });
    syncControls();

    if (previewOnly) {
      showToast(`4s preview: ${song.title}`, "info");
      previewStopTimer = window.setTimeout(() => {
        audioController.stop();
        stateManager.stopAllAnimations();
        updateLyricsDisplay(`Liked "${song.title}"? Hit Play or open Team Recording Studio!`, "");
        syncControls();
      }, 4200);
    } else {
      showToast(
        song.hasRealVocal ? `Playing Real Song: ${song.title}` : `KARAOKE INSTRUMENTAL MODE: ${song.title}`,
        "info"
      );
    }
  } catch (err) {
    showToast(`Unable to play song: ${err.message}`, "error");
  }
}

async function playCustomAudio(url, titleLabel, isRealMic = false, backingSong = null) {
  clearPendingPreviewTimer();
  activeRapSession = null;
  customSourceTitle = titleLabel;
  customPlayedWithBacking = Boolean(isRealMic && backingSong);
  renderSongsList();

  const songLabel = document.getElementById("singCurrentSongLabel");
  if (songLabel) songLabel.textContent = `🎙️ ${titleLabel}`;

  try {
    const dur = customPlayedWithBacking
      ? await audioController.playRecordedWithBacking(url, backingSong.backingAudio, {
          onEnded: handlePlaybackEnded,
        })
      : await audioController.playUrl(url, {
          loop: false,
          onEnded: handlePlaybackEnded,
          route: "vocal",
        });

    document.getElementById("singDurationText").textContent = `${dur.toFixed(1)}s`;
    setAudioStatus(
      isRealMic
        ? customPlayedWithBacking
          ? "🎙️ Visitor Voice + Backing Track"
          : "🎙️ Visitor Voice Recording"
        : "📁 Uploaded Custom Audio"
    );
    setVocalNote("Visitor Audio Mode — cartoon mouth tracks vocal RMS");
    stateManager.transitionTo(AVATAR_STATES.SINGING, { singPlaying: true, singMood: "happy" });
    if (!customPlayedWithBacking || !activeSong?.lyrics?.length) {
      updateLyricsDisplay(titleLabel, "Mouth opens to your real vocal audio!");
    }
    syncControls();
    showToast(`Playing "${titleLabel}"!`, "success");
  } catch (err) {
    showToast(`Audio playback failed: ${err.message}`, "error");
  }
}

async function playRapSession(rapResult) {
  clearPendingPreviewTimer();
  activeRapSession = rapResult;
  customSourceTitle = "";
  customPlayedWithBacking = false;
  setPerformanceMode("funny_rap");

  const songLabel = document.getElementById("singCurrentSongLabel");
  if (songLabel) songLabel.textContent = `🔊 ${rapResult.title || "Hindi Comedy Rap"}`;

  try {
    const duration = await audioController.playDualStems(rapResult.backingUrl, rapResult.vocalUrl, {
      loop: false,
      onEnded: handlePlaybackEnded,
    });
    document.getElementById("singDurationText").textContent = `${duration.toFixed(1)}s`;
    setAudioStatus(`HINDI COMEDY RAP (${rapResult.voiceUsed?.name || "Windows Voice"})`);
    setVocalNote("Spoken Rhythmic Performance over beat — mouth opens strictly to generated voice!");
    stateManager.transitionTo(AVATAR_STATES.SINGING, {
      singPlaying: true,
      singMood: "comedy",
      singPerformanceStyle: "funny_rap",
    });
    syncControls();
    showToast("Performing Hindi Comedy Rap!", "success");
  } catch (err) {
    showToast(`Rap playback error: ${err.message}`, "error");
  }
}

function handlePlaybackEnded() {
  clearPendingPreviewTimer();
  stateManager.setMouthFromAudio(0, false);
  stateManager.transitionTo(AVATAR_STATES.CELEBRATING, { singPlaying: false, applauseTimer: 2.2 });
  updateLyricsDisplay("👏 Applause! Performance Complete!", "Click ENCORE, Replay, or pick another performance.");
  syncControls();
  window.setTimeout(() => {
    if (stateManager.snapshot.currentState === AVATAR_STATES.CELEBRATING) {
      stateManager.transitionTo(AVATAR_STATES.IDLE);
    }
  }, 2200);
}

function updateLyricsDisplay(currentLine, nextLine = "") {
  const curEl = document.getElementById("lyricsCurrentLine");
  const nextEl = document.getElementById("lyricsNextLine");
  if (curEl) curEl.textContent = currentLine;
  if (nextEl) nextEl.textContent = nextLine;
  avatarController?.setLyric(currentLine);
}

function syncControls() {
  const snap = stateManager.snapshot;
  const pauseBtn = document.getElementById("singPauseBtn");
  const resumeBtn = document.getElementById("singResumeBtn");
  const replayBtn = document.getElementById("singReplayBtn");
  const stopBtn = document.getElementById("singStopBtn");
  const replayMicBtn = document.getElementById("replayRecordedVoiceBtn");
  const dlMicBtn = document.getElementById("downloadRecordedVoiceBtn");
  const badge = document.getElementById("stageStateBadge");

  if (pauseBtn) pauseBtn.disabled = !audioController.isPlaying || audioController.isRecordingMic;
  if (resumeBtn) resumeBtn.disabled = !audioController.isPaused;
  if (replayBtn) replayBtn.disabled = audioController.isRecordingMic || (!audioController.currentBuffer && !audioController.currentVocalBuffer);
  if (stopBtn) stopBtn.disabled = audioController.isRecordingMic || (!audioController.isPlaying && !audioController.isPaused);
  if (replayMicBtn) replayMicBtn.disabled = !customRecordingUrl || audioController.isRecordingMic;
  if (dlMicBtn) dlMicBtn.disabled = !customRecordingBlob;
  if (badge) badge.textContent = `STATE: ${snap.currentState}`;
}

function resolveTimedLyricAt(lines, t) {
  let activeLine = null;
  let nextLine = null;
  for (let i = 0; i < lines.length; i++) {
    const item = lines[i];
    const start = Number(item.start ?? item.t ?? 0);
    const end = Number(item.end ?? (lines[i + 1] ? Number(lines[i + 1].start ?? lines[i + 1].t) - 0.1 : start + 4.0));
    if (t >= start && t <= end) {
      activeLine = item;
      nextLine = lines[i + 1] || null;
      break;
    }
    if (t < start) {
      nextLine = item;
      break;
    }
  }
  if (activeLine) {
    return {
      current: formatLyricText(activeLine),
      next: nextLine ? `Next: ${formatLyricText(nextLine)}` : "♫ Finale Drop! ♫",
    };
  }
  return {
    current: "♪ Musical Beat / Pause... ♪",
    next: nextLine ? `Up next: ${formatLyricText(nextLine)}` : "♫ Finale Applause! ♫",
  };
}

function startMouthSyncLoop() {
  const meterFill = document.getElementById("audioLevelFill");
  const mouthLabel = document.getElementById("mouthStateLabel");
  const progFill = document.getElementById("singProgressFill");
  const timeText = document.getElementById("singTimeText");

  const tick = () => {
    const active = audioController.isPlaying || audioController.isRecordingMic;
    const vocalIntensity = audioController.getVocalIntensity();
    const mood = stateManager.snapshot.singMood || "comedy";

    if (!stateManager.snapshot.mouthPreviewActive) {
      stateManager.setMouthFromAudio(vocalIntensity, active && vocalIntensity > 0.015, mood);
    }

    if (meterFill) meterFill.style.width = `${Math.round(vocalIntensity * 100)}%`;
    if (mouthLabel) {
      mouthLabel.textContent = `Mouth: ${stateManager.snapshot.mouthShape.toUpperCase()} (${Math.round(vocalIntensity * 100)}%)`;
    }

    if (audioController.isPlaying || (audioController.isRecordingMic && singAlongBacking)) {
      const t = audioController.getCurrentTime();
      const total = Math.max(0.1, audioController.durationSec || 18);
      if (progFill) progFill.style.width = `${Math.min(100, (t / total) * 100).toFixed(1)}%`;
      if (timeText) timeText.textContent = `${t.toFixed(1)}s`;

      let activeLines = null;
      if (studioMode === "rap" && activeRapSession?.segments?.length) {
        activeLines = activeRapSession.segments;
      } else if (
        studioMode === "real" &&
        activeSong?.lyrics?.length &&
        (!customSourceTitle || customPlayedWithBacking || audioController.isRecordingMic)
      ) {
        activeLines = activeSong.lyrics;
      }

      if (activeLines?.length) {
        const { current, next } = resolveTimedLyricAt(activeLines, t);
        updateLyricsDisplay(current, next);
      }
    }

    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

// =========================================================================
// MODE A: TEAM RECORDING STUDIO (ADMIN PIN + COUNTDOWN + WAVEFORM + MIXER)
// =========================================================================

function drawStudioWaveform() {
  const canvas = document.getElementById("studioMicWaveCanvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  ctx.fillStyle = "#100622";
  ctx.fillRect(0, 0, w, h);

  const wf = audioController.getVocalWaveformSamples();
  ctx.strokeStyle = audioController.isRecordingMic ? "#ec4899" : "#22d3ee";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  if (wf && wf.length > 0) {
    for (let i = 0; i < wf.length; i++) {
      const x = (i / (wf.length - 1)) * w;
      const y = h * 0.5 + ((wf[i] - 128) / 128) * (h * 0.44);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
  } else {
    ctx.moveTo(0, h * 0.5);
    ctx.lineTo(w, h * 0.5);
  }
  ctx.stroke();

  if (audioController.isRecordingMic) {
    studioWaveRafId = requestAnimationFrame(drawStudioWaveform);
  }
}

function renderAdminStudioSongTarget() {
  const song = activeSong || songs[0];
  if (!song) return;

  const titleEl = document.getElementById("studioTargetSongTitle");
  if (titleEl) titleEl.textContent = `${song.category} — ${song.title}`;

  const msBadge = document.getElementById("studioMilestoneBadge");
  if (msBadge) {
    msBadge.textContent = song.hasRealVocal
      ? "✅ Approved Vocal"
      : song.id === "exam_wala_gaana"
        ? "Milestone #1 Ready"
        : "Needs Vocal Recording";
  }

  const scriptBox = document.getElementById("studioLyricsScriptBox");
  if (scriptBox) {
    scriptBox.innerHTML = song.lyrics
      .map((l, i) => `<p><strong style="color:var(--yellow);">${i + 1}.</strong> ${escapeHtml(formatLyricText(l))}</p>`)
      .join("");
  }

  const timingsEl = document.getElementById("studioTimingsList");
  if (timingsEl) {
    timingsEl.innerHTML = song.lyrics
      .map(
        (l, i) => `
      <div class="studio-timing-row" data-line-idx="${i}">
        <span style="flex:1; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${i + 1}. ${escapeHtml(l.text)}</span>
        <input class="timing-start-input" type="number" step="0.1" min="0" value="${Number(l.start).toFixed(1)}" style="width:58px;" />
        <span>-</span>
        <input class="timing-end-input" type="number" step="0.1" min="0.2" value="${Number(l.end).toFixed(1)}" style="width:58px;" />
        <button type="button" class="btn btn-sm btn-cyan stamp-line-now-btn" data-line-idx="${i}">Stamp Now</button>
      </div>`
      )
      .join("");

    timingsEl.querySelectorAll(".stamp-line-now-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.lineIdx);
        const nowT = audioController.isPlaying ? audioController.getCurrentTime() : (Date.now() - studioRecStartAt) / 1000;
        const rows = timingsEl.querySelectorAll(".studio-timing-row");
        const row = rows[idx];
        if (!row) return;
        const startInp = row.querySelector(".timing-start-input");
        const stamp = Math.max(0, Number(nowT.toFixed(1)));
        startInp.value = String(stamp);
        if (idx > 0) {
          const prevEnd = rows[idx - 1]?.querySelector(".timing-end-input");
          if (prevEnd && Number(prevEnd.value) < stamp) {
            prevEnd.value = String(Math.max(0.2, Number((stamp - 0.1).toFixed(1))));
          }
        }
      });
    });
  }
}

function collectStudioTimingsFromUI() {
  const rows = document.querySelectorAll("#studioTimingsList .studio-timing-row");
  const timings = [];
  rows.forEach((row) => {
    const start = Number(row.querySelector(".timing-start-input")?.value || 0);
    const end = Number(row.querySelector(".timing-end-input")?.value || start + 3.0);
    timings.push({ start, end });
  });
  return timings;
}

function initAdminRecordingStudio() {
  const toggleBtn = document.getElementById("adminStudioToggleBtn");
  const card = document.getElementById("adminStudioCard");
  const pinInput = document.getElementById("adminPinInput");
  const unlockBtn = document.getElementById("adminUnlockBtn");
  const unlockRow = document.getElementById("adminUnlockRow");
  const controls = document.getElementById("adminStudioControls");
  const statusBadge = document.getElementById("adminStatusBadge");

  const monitorChk = document.getElementById("studioMonitorBackingChk");
  const headphoneWarn = document.getElementById("studioHeadphoneWarning");
  const countdownEl = document.getElementById("studioCountdownDisplay");
  const recTimerEl = document.getElementById("studioRecTimer");
  const recStartBtn = document.getElementById("studioRecStartBtn");
  const recStopBtn = document.getElementById("studioRecStopBtn");
  const recRetryBtn = document.getElementById("studioRecRetryBtn");
  const previewBtn = document.getElementById("studioPreviewBtn");
  const saveOfficialBtn = document.getElementById("studioSaveOfficialBtn");
  const deleteVocalBtn = document.getElementById("studioDeleteVocalBtn");
  const importInput = document.getElementById("studioImportFileInput");
  const overwriteChk = document.getElementById("studioOverwriteChk");
  const saveTimingsBtn = document.getElementById("studioSaveTimingsBtn");
  const statsBox = document.getElementById("studioMixingStatsBox");

  toggleBtn?.addEventListener("click", () => {
    card?.classList.toggle("hidden");
    renderAdminStudioSongTarget();
  });

  monitorChk?.addEventListener("change", () => {
    headphoneWarn?.classList.toggle("hidden", !monitorChk.checked);
  });

  unlockBtn?.addEventListener("click", async () => {
    const pin = pinInput?.value?.trim() || "";
    try {
      const res = await fetch(apiUrl("/api/sing/admin/verify"), {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Admin-Pin": pin },
        body: JSON.stringify({ pin }),
      });
      if (!res.ok) throw new Error("Incorrect Administrator PIN.");
      verifiedAdminPin = pin;
      unlockRow?.classList.add("hidden");
      controls?.classList.remove("hidden");
      if (statusBadge) {
        statusBadge.textContent = "Unlocked (Team Studio Active)";
        statusBadge.className = "badge badge-cyan";
      }
      renderAdminStudioSongTarget();
      drawStudioWaveform();
      showToast("Team Recording Studio unlocked!", "success");
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  const beginCountdownAndRecord = async () => {
    if (!activeSong) return;
    recStartBtn.disabled = true;
    recRetryBtn.disabled = true;
    saveOfficialBtn.disabled = true;

    for (const step of ["3...", "2...", "1...", "SING NOW!"]) {
      if (countdownEl) countdownEl.textContent = step;
      if (step !== "SING NOW!") {
        await new Promise((r) => window.setTimeout(r, 950));
      }
    }

    try {
      const backing = monitorChk?.checked ? activeSong.backingAudio : null;
      await audioController.startMicRecording({ withBackingUrl: backing });
      studioRecStartAt = Date.now();
      recStopBtn.disabled = false;
      stateManager.transitionTo(AVATAR_STATES.SINGING, { singPlaying: true });
      drawStudioWaveform();

      window.clearInterval(studioRecTimerInterval);
      studioRecTimerInterval = window.setInterval(() => {
        const sec = (Date.now() - studioRecStartAt) / 1000;
        const m = String(Math.floor(sec / 60)).padStart(2, "0");
        const s = (sec % 60).toFixed(1).padStart(4, "0");
        if (recTimerEl) recTimerEl.textContent = `${m}:${s}`;
      }, 100);
    } catch (err) {
      recStartBtn.disabled = false;
      if (countdownEl) countdownEl.textContent = "Mic Error";
      showToast(`Mic permission error: ${err.message}`, "error");
    }
  };

  recStartBtn?.addEventListener("click", beginCountdownAndRecord);
  recRetryBtn?.addEventListener("click", beginCountdownAndRecord);

  recStopBtn?.addEventListener("click", async () => {
    window.clearInterval(studioRecTimerInterval);
    window.cancelAnimationFrame(studioWaveRafId);
    const res = await audioController.stopMicRecording();
    recStartBtn.disabled = false;
    recStopBtn.disabled = true;
    stateManager.setMouthFromAudio(0, false);
    stateManager.transitionTo(AVATAR_STATES.IDLE, { singPlaying: false });
    if (countdownEl) countdownEl.textContent = "Recorded! Review before saving.";

    if (res?.blob) {
      try {
        // Convert browser WebM recording into lossless PCM WAV client-side so server mixes reliably without FFmpeg!
        const converted = await audioController.convertBlobToWavBlob(res.blob);
        studioPendingBlob = converted.wavBlob;
        studioPendingFilename = `${activeSong?.id || "vocal"}.wav`;
        if (studioPendingUrl) URL.revokeObjectURL(studioPendingUrl);
        studioPendingUrl = URL.createObjectURL(converted.wavBlob);
        if (statsBox) {
          statsBox.textContent = `Captured PCM WAV (${converted.durationSec.toFixed(2)}s). Listen & click Approve to save.`;
        }
      } catch {
        studioPendingBlob = res.blob;
        studioPendingFilename = `${activeSong?.id || "vocal"}.webm`;
        if (studioPendingUrl) URL.revokeObjectURL(studioPendingUrl);
        studioPendingUrl = res.url;
      }
      recRetryBtn.disabled = false;
      previewBtn.disabled = false;
      saveOfficialBtn.disabled = false;
      drawStudioWaveform();
    }
  });

  importInput?.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    studioPendingBlob = file;
    studioPendingFilename = file.name;
    if (studioPendingUrl) URL.revokeObjectURL(studioPendingUrl);
    studioPendingUrl = URL.createObjectURL(file);
    recRetryBtn.disabled = false;
    previewBtn.disabled = false;
    saveOfficialBtn.disabled = false;
    if (statsBox) statsBox.textContent = `Imported file ready for review: ${file.name}`;
  });

  previewBtn?.addEventListener("click", () => {
    if (!studioPendingUrl) return;
    audioController.playRecordedWithBacking(studioPendingUrl, activeSong?.backingAudio || null, {
      onEnded: handlePlaybackEnded,
    });
    stateManager.transitionTo(AVATAR_STATES.SINGING, { singPlaying: true });
    syncControls();
  });

  saveOfficialBtn?.addEventListener("click", async () => {
    if (!studioPendingBlob || !activeSong || !verifiedAdminPin) return;
    saveOfficialBtn.disabled = true;
    saveOfficialBtn.textContent = "Mixing & Saving...";
    try {
      const fd = new FormData();
      fd.append("song_id", activeSong.id);
      fd.append("audio", studioPendingBlob, studioPendingFilename);
      fd.append("overwrite", overwriteChk?.checked ? "true" : "false");
      fd.append("timings_json", JSON.stringify(collectStudioTimingsFromUI()));

      const res = await fetch(apiUrl("/api/sing/admin/save-vocal"), {
        method: "POST",
        headers: { "X-Admin-Pin": verifiedAdminPin },
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 409) {
          throw new Error("Approved vocal already exists! Check 'Confirm Overwrite' to replace.");
        }
        throw new Error(data.error || "Unable to save official vocal.");
      }

      songs = await loadSongsManifest();
      activeSong = songs.find((x) => x.id === data.song.id) || data.song;
      renderSongsList();
      renderAdminStudioSongTarget();

      const st = data.mix_stats || {};
      if (statsBox) {
        statsBox.textContent = `Saved! Duration: ${st.duration_sec}s | Vocal RMS: ${st.vocal_rms} vs Backing RMS: ${st.backing_rms} | Processor: ${data.decoder}${data.ffmpeg_available ? " + FFmpeg" : " + SciPy DSP"}`;
      }
      showToast(`Official vocal saved for "${activeSong.title}"!`, "success");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      saveOfficialBtn.disabled = false;
      saveOfficialBtn.textContent = "✅ Approve & Save Official Vocal";
    }
  });

  saveTimingsBtn?.addEventListener("click", async () => {
    if (!activeSong || !verifiedAdminPin) return;
    try {
      const res = await fetch(apiUrl("/api/sing/admin/update-timings"), {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Admin-Pin": verifiedAdminPin },
        body: JSON.stringify({ song_id: activeSong.id, timings: collectStudioTimingsFromUI() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update timings.");
      songs = await loadSongsManifest();
      activeSong = songs.find((x) => x.id === data.song.id) || data.song;
      renderAdminStudioSongTarget();
      showToast("Lyric timestamps saved!", "success");
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  deleteVocalBtn?.addEventListener("click", async () => {
    if (!activeSong || !verifiedAdminPin) return;
    try {
      const res = await fetch(apiUrl("/api/sing/admin/delete-vocal"), {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Admin-Pin": verifiedAdminPin },
        body: JSON.stringify({ song_id: activeSong.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Delete failed.");
      songs = await loadSongsManifest();
      activeSong = songs.find((x) => x.id === data.song.id) || data.song;
      renderSongsList();
      renderAdminStudioSongTarget();
      if (statsBox) statsBox.textContent = "Vocal recording deleted — restored KARAOKE INSTRUMENTAL MODE.";
      showToast("Test vocal removed cleanly.", "info");
    } catch (err) {
      showToast(err.message, "error");
    }
  });
}

// =========================================================================
// MODE B: AUTO COMEDY RAP (WINRT DYNAMIC HINDI VOICES + BEAT SYNC)
// =========================================================================

async function initAutoComedyRapStudio() {
  const statusBox = document.getElementById("winrtVoiceStatusBox");
  const voiceSelect = document.getElementById("rapVoiceSelect");
  const langSelect = document.getElementById("rapLangSelect");
  const bpmSlider = document.getElementById("rapBpmSlider");
  const bpmVal = document.getElementById("rapBpmVal");
  const genBtn = document.getElementById("rapGenerateLyricsBtn");
  const synthBtn = document.getElementById("rapSynthesizePlayBtn");
  const lyricsBox = document.getElementById("rapLyricsLinesBox");
  const exportNote = document.getElementById("rapExportReadyNote");

  bpmSlider?.addEventListener("input", () => {
    if (bpmVal) bpmVal.textContent = `${bpmSlider.value} BPM`;
  });

  const populateVoicesForLang = () => {
    if (!voiceSelect || !winrtStatus) return;
    const lang = (langSelect?.value || "hindi").toLowerCase();
    const useHindi = lang === "hindi" || lang === "hinglish" || lang === "kannada";
    const list = useHindi ? winrtStatus.hindi_voices || [] : winrtStatus.english_voices || [];
    if (list.length === 0) {
      voiceSelect.innerHTML = `<option value="">No ${useHindi ? "Hindi" : "English"} Windows Voice Installed</option>`;
      return;
    }
    voiceSelect.innerHTML = list
      .map((v) => `<option value="${escapeHtml(v.name)}">${escapeHtml(v.name)} (${escapeHtml(v.language)} • ${escapeHtml(v.gender)})</option>`)
      .join("");
    if (useHindi && winrtStatus.preferred_hindi_voice) {
      voiceSelect.value = winrtStatus.preferred_hindi_voice.name;
    }
  };

  langSelect?.addEventListener("change", populateVoicesForLang);

  try {
    const status = await rapClient.fetchStatus();
    winrtStatus = status.winrt;
    if (statusBox) {
      if (winrtStatus?.hindi_available) {
        const names = winrtStatus.hindi_voices.map((v) => `${v.name} (${v.gender})`).join(", ");
        const engineLabel = winrtStatus.engine === "espeak-ng" ? "Linux eSpeak-NG Offline Voices" : "Windows WinRT Hindi Voices";
        statusBox.innerHTML = `<strong style="color:var(--green);">✅ ${engineLabel} Detected:</strong> ${escapeHtml(names)}<br><span style="font-size:0.76rem; color:var(--text-muted);">FFmpeg: ${status.ffmpeg_available ? "Installed" : "Not installed (SciPy DSP active)"} • Zero Paid APIs</span>`;
      } else {
        statusBox.innerHTML = `<strong style="color:var(--pink);">⚠️ Server Speech Voice Unavailable:</strong> ${escapeHtml(winrtStatus?.reason || "Text Karaoke + backing beat fallback active.")}`;
      }
    }
    populateVoicesForLang();
  } catch (err) {
    if (statusBox) statusBox.textContent = `Backend offline: ${err.message}`;
  }

  const renderDraftLyrics = (draft) => {
    if (!lyricsBox) return;
    lyricsBox.classList.remove("hidden");
    lyricsBox.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:6px;">
        <strong style="color:var(--yellow);">${escapeHtml(draft.title)}</strong>
        <span class="badge badge-cyan">${escapeHtml(draft.sourceBadge)}</span>
      </div>
      ${draft.segments
        .map((s) => `<p><strong style="color:var(--orange);">${escapeHtml(s.role)}:</strong> ${escapeHtml(s.text)}</p>`)
        .join("")}
    `;
  };

  genBtn?.addEventListener("click", async () => {
    const topic = document.getElementById("rapTopicInput")?.value || "College Attendance";
    const language = langSelect?.value || "hindi";
    try {
      rapLyricsDraft = await rapClient.generateLyrics({ topic, language });
      renderDraftLyrics(rapLyricsDraft);
      showToast("Fresh Hindi comedy rap lyrics ready!", "success");
    } catch {
      const localFallback = generateComedyLyrics({ topic, language });
      rapLyricsDraft = {
        title: localFallback.title,
        segments: localFallback.sections.map((s, idx) => ({ id: `seg_${idx}`, role: s.role, text: s.text, speakText: s.text })),
        sourceBadge: localFallback.sourceBadge,
      };
      renderDraftLyrics(rapLyricsDraft);
    }
  });

  synthBtn?.addEventListener("click", async () => {
    const topic = document.getElementById("rapTopicInput")?.value || "College Attendance";
    const language = langSelect?.value || "hindi";
    const voiceName = voiceSelect?.value || null;
    const beatStyle = document.getElementById("rapBeatSelect")?.value || "robot";
    const bpm = Number(bpmSlider?.value || 112);

    synthBtn.disabled = true;
    synthBtn.textContent = "⏳ Generating Hindi WinRT Rap...";
    try {
      if (!rapLyricsDraft || rapLyricsDraft.topic !== topic || rapLyricsDraft.language !== language) {
        rapLyricsDraft = await rapClient.generateLyrics({ topic, language });
        renderDraftLyrics(rapLyricsDraft);
      }
      const rapRes = await rapClient.generateSpokenRapAudio({
        topic,
        language,
        voiceName,
        beatStyle,
        bpm,
        segments: rapLyricsDraft.segments,
        title: rapLyricsDraft.title,
      });
      if (exportNote) {
        exportNote.textContent = `Synthesized with ${rapRes.voiceUsed?.name} (${rapRes.durationSec}s) — Voice RMS: ${rapRes.stats?.voice_rms} vs Beat RMS: ${rapRes.stats?.backing_rms}. Ready to record/export WebM!`;
      }
      await playRapSession(rapRes);
    } catch (err) {
      showToast(err.message, "warning");
      if (err.fallbackData?.segments) {
        // Honest rhythmic backing + text-karaoke fallback when server TTS is unavailable
        const backing = err.fallbackData.fallbackBackingUrl || activeSong?.backingAudio || songs[0]?.backingAudio;
        if (backing) {
          audioController.playDualStems(backing, null, { loop: false, onEnded: handlePlaybackEnded });
          updateLyricsDisplay("Beat-Synced Text Karaoke Fallback Active!", err.fallbackData.segments[0]?.text || "");
        }
      }
    } finally {
      synthBtn.disabled = false;
      synthBtn.textContent = "🔊 2. Synthesize & Perform Hindi Rap";
    }
  });
}

// =========================================================================
// MOUTH CALIBRATION, AUDIENCE REACTIONS & BOOTSTRAP
// =========================================================================

function bindMouthCalibration() {
  const syncCalInputs = () => {
    const m = profile.mouthTransform || createDefaultAvatarProfile().mouthTransform;
    const setVal = (id, valId, val, suffix) => {
      const el = document.getElementById(id);
      const lbl = document.getElementById(valId);
      if (el) el.value = String(val);
      if (lbl) lbl.textContent = `${val}${suffix}`;
    };
    setVal("singMouthX", "singMouthXVal", m.xPct ?? 50, "%");
    setVal("singMouthY", "singMouthYVal", m.yPct ?? 74, "%");
    setVal("singMouthW", "singMouthWVal", m.widthPct ?? 21, "%");
    setVal("singMouthClosedH", "singMouthClosedHVal", m.closedHeightPct ?? 2.5, "%");
    setVal("singMouthOpenH", "singMouthOpenHVal", m.openHeightPct ?? 12, "%");
    setVal("singMouthRot", "singMouthRotVal", m.rotation ?? 0, "°");
    setVal("singMouthJaw", "singMouthJawVal", m.jawIntensity ?? 1.0, "x");
  };

  const bindSlider = (id, key) => {
    document.getElementById(id)?.addEventListener("input", (e) => {
      profile.mouthTransform = {
        ...createDefaultAvatarProfile().mouthTransform,
        ...(profile.mouthTransform || {}),
        [key]: Number(e.target.value),
      };
      saveActiveAvatar(profile);
      avatarController?.setProfile(profile);
      syncCalInputs();
      stateManager.updateTransient({ mouthPreviewActive: true, mouthShape: "medium", mouthLevel: 0.45 });
      window.clearTimeout(mouthPreviewTimer);
      mouthPreviewTimer = window.setTimeout(() => {
        stateManager.updateTransient({ mouthPreviewActive: false });
      }, 1500);
    });
  };

  bindSlider("singMouthX", "xPct");
  bindSlider("singMouthY", "yPct");
  bindSlider("singMouthW", "widthPct");
  bindSlider("singMouthClosedH", "closedHeightPct");
  bindSlider("singMouthOpenH", "openHeightPct");
  bindSlider("singMouthRot", "rotation");
  bindSlider("singMouthJaw", "jawIntensity");

  document.getElementById("singResetMouthBtn")?.addEventListener("click", () => {
    profile.mouthTransform = createDefaultAvatarProfile().mouthTransform;
    saveActiveAvatar(profile);
    avatarController?.setProfile(profile);
    syncCalInputs();
    showToast("Mouth defaults restored!", "info");
  });

  document.querySelectorAll(".mouth-preview-btn[data-mouth-shape]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const shape = btn.dataset.mouthShape;
      const lvl = shape === "closed" ? 0 : shape === "slight" ? 0.16 : shape === "wide" ? 0.85 : 0.45;
      stateManager.updateTransient({ mouthPreviewActive: true, mouthShape: shape, mouthLevel: lvl });
      window.clearTimeout(mouthPreviewTimer);
      mouthPreviewTimer = window.setTimeout(() => {
        stateManager.updateTransient({ mouthPreviewActive: false });
      }, 2200);
    });
  });

  syncCalInputs();
}

function bindAudienceReactions() {
  const bumpScore = (pts, msg) => {
    audienceScore += pts;
    const sc = document.getElementById("singAudienceScore");
    if (sc) sc.textContent = String(audienceScore);
    stateManager.updateTransient({ applauseTimer: 2.5 });
    audioController.playSfx("six_cheer");
    showToast(msg, "success");
  };

  document.getElementById("reactLaughedBtn")?.addEventListener("click", () => {
    bumpScore(10, "😂 Audience laughed! +10 Comedy Points!");
    stateManager.transitionTo(AVATAR_STATES.LAUGHING);
    window.setTimeout(() => {
      if (!audioController.isPlaying) stateManager.transitionTo(AVATAR_STATES.IDLE);
      else stateManager.transitionTo(AVATAR_STATES.SINGING);
    }, 1200);
  });

  document.getElementById("reactEncoreBtn")?.addEventListener("click", () => {
    clearPendingPreviewTimer();
    bumpScore(15, "🔁 ENCORE!");
    if (audioController.currentBuffer || audioController.currentVocalBuffer) {
      audioController.replay();
      stateManager.transitionTo(AVATAR_STATES.SINGING, { singPlaying: true });
      syncControls();
    } else if (studioMode === "rap" && activeRapSession) {
      playRapSession(activeRapSession);
    } else if (activeSong) {
      playKaraokeSong(activeSong);
    }
  });

  document.getElementById("reactBestBtn")?.addEventListener("click", () => {
    bumpScore(25, "🏆 BEST PERFORMANCE AWARD!");
  });

  document.getElementById("reactReplayMySongBtn")?.addEventListener("click", () => {
    if (customRecordingUrl) {
      playCustomAudio(customRecordingUrl, "My Recorded Voice Performance", true, singAlongBacking ? activeSong : null);
    } else if (activeSong) {
      playKaraokeSong(activeSong);
    }
  });
}

async function initQuickDemoLoader() {
  const quickBtn = document.getElementById("quickLoadDemoBtn");
  if (!quickBtn) return;
  quickBtn.addEventListener("click", async () => {
    quickBtn.disabled = true;
    quickBtn.textContent = "Cartoonizing Demo...";
    try {
      const blob = await generateSamplePortraitBlob();
      const fd = new FormData();
      fd.append("image", blob, "demo.png");
      fd.append("style", "smooth");
      const res = await fetch(apiUrl("/api/cartoonize"), { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Demo conversion failed");
      profile = {
        ...createDefaultAvatarProfile(),
        ...profile,
        id: `demo_${Date.now()}`,
        name: "Chintu Arcade Star",
        cartoonDataUrl: data.image_data_url,
      };
      saveActiveAvatar(profile);
      updateAvatarBanner();
      refreshSessionChip();
      showToast("Demo star ready!", "success");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      quickBtn.disabled = false;
      quickBtn.textContent = "Load Demo Star";
    }
  });
}

async function bootstrap() {
  initSharedChrome("sing");

  const canvas = document.getElementById("singStageCanvas");
  avatarController = new AvatarController({ canvas, stateManager, profile });
  avatarController.setAudioController(audioController);
  avatarController.start();

  updateAvatarBanner();
  await initQuickDemoLoader();
  audioController.preloadSfx(["six_cheer", "victory"]);

  songs = await loadSongsManifest();
  activeSong = songs[0] || null;
  renderSongsList();
  renderAdminStudioSongTarget();
  bindMouthCalibration();
  bindAudienceReactions();
  initAdminRecordingStudio();
  await initAutoComedyRapStudio();

  document.getElementById("modeRealSongBtn")?.addEventListener("click", () => switchMode("real"));
  document.getElementById("modeAutoRapBtn")?.addEventListener("click", () => switchMode("rap"));

  document.querySelectorAll(".perf-mode-btn[data-perf-mode]").forEach((btn) => {
    btn.addEventListener("click", () => setPerformanceMode(btn.dataset.perfMode));
  });

  document.getElementById("lyricsScriptToggleBtn")?.addEventListener("click", (e) => {
    preferDevanagari = !preferDevanagari;
    e.currentTarget.classList.toggle("active", preferDevanagari);
    e.currentTarget.textContent = preferDevanagari ? "अ हिन्दी ON" : "अ / Aa";
    renderAdminStudioSongTarget();
  });

  stateManager.subscribe(() => syncControls());

  document.getElementById("singPlaySelectedBtn")?.addEventListener("click", () => {
    if (studioMode === "rap" && activeRapSession) {
      playRapSession(activeRapSession);
    } else if (activeSong) {
      playKaraokeSong(activeSong);
    }
  });

  document.getElementById("singPauseBtn")?.addEventListener("click", () => {
    clearPendingPreviewTimer();
    audioController.pause();
    stateManager.setMouthFromAudio(0, false);
    stateManager.transitionTo(AVATAR_STATES.IDLE, { singPlaying: false });
    syncControls();
  });

  document.getElementById("singResumeBtn")?.addEventListener("click", () => {
    clearPendingPreviewTimer();
    audioController.resume();
    stateManager.transitionTo(AVATAR_STATES.SINGING, { singPlaying: true });
    syncControls();
  });

  document.getElementById("singReplayBtn")?.addEventListener("click", () => {
    clearPendingPreviewTimer();
    if (!audioController.currentBuffer && !audioController.currentVocalBuffer) return;
    audioController.replay();
    stateManager.transitionTo(AVATAR_STATES.SINGING, { singPlaying: true });
    syncControls();
  });

  document.getElementById("singStopBtn")?.addEventListener("click", () => {
    clearPendingPreviewTimer();
    audioController.stop();
    stateManager.stopAllAnimations();
    document.getElementById("singProgressFill").style.width = "0%";
    document.getElementById("singTimeText").textContent = "0.0s";
    updateLyricsDisplay("Stopped! Select a song, record in Studio, or generate Comedy Rap.", "");
    syncControls();
  });

  document.getElementById("singMuteBtn")?.addEventListener("click", (e) => {
    audioController.setMuted(!audioController.muted);
    e.currentTarget.textContent = audioController.muted ? "🔇 Unmute" : "🔊 Mute";
  });

  document.getElementById("singMusicToggleBtn")?.addEventListener("click", (e) => {
    const next = !audioController.musicEnabled;
    audioController.setMusicEnabled(next);
    e.currentTarget.classList.toggle("active", next);
    e.currentTarget.textContent = next ? "🎵 Instrumental: ON" : "🎵 Instrumental: OFF";
  });
  document.getElementById("singVocalToggleBtn")?.addEventListener("click", (e) => {
    const next = !audioController.vocalEnabled;
    audioController.setVocalEnabled(next);
    e.currentTarget.classList.toggle("active", next);
    e.currentTarget.textContent = next ? "🎤 Vocal / Rap: ON" : "🎤 Vocal / Rap: OFF";
  });
  document.getElementById("singMelodyGuideToggleBtn")?.addEventListener("click", (e) => {
    pitchCueEnabled = !pitchCueEnabled;
    e.currentTarget.classList.toggle("active", pitchCueEnabled);
    e.currentTarget.textContent = pitchCueEnabled ? "🎹 Pitch Cue: ON" : "🎹 Pitch Cue: OFF";
  });
  document.getElementById("singMusicVolSlider")?.addEventListener("input", (e) => {
    audioController.setMusicVolume(Number(e.target.value) / 100);
  });
  document.getElementById("singVocalVolSlider")?.addEventListener("input", (e) => {
    audioController.setVocalVolume(Number(e.target.value) / 100);
  });
  document.getElementById("singMasterVolSlider")?.addEventListener("input", (e) => {
    audioController.setVolume(Number(e.target.value) / 100);
  });

  // Visitor Karaoke Sing-Along Booth
  const micStartBtn = document.getElementById("startMicRecordBtn");
  const micStopBtn = document.getElementById("stopMicRecordBtn");
  const replayMicBtn = document.getElementById("replayRecordedVoiceBtn");
  const downloadMicBtn = document.getElementById("downloadRecordedVoiceBtn");
  const singAlongBtn = document.getElementById("singSingAlongToggleBtn");

  singAlongBtn?.addEventListener("click", () => {
    singAlongBacking = !singAlongBacking;
    singAlongBtn.classList.toggle("active", singAlongBacking);
    singAlongBtn.textContent = singAlongBacking ? "🎵 Sing Along Backing: ON" : "🎵 Sing Along Backing: OFF";
  });

  micStartBtn?.addEventListener("click", async () => {
    try {
      clearPendingPreviewTimer();
      const backingUrl = singAlongBacking && activeSong ? activeSong.backingAudio : null;
      await audioController.startMicRecording({ withBackingUrl: backingUrl });
      stateManager.transitionTo(AVATAR_STATES.SINGING, { singPlaying: true });
      setAudioStatus(backingUrl ? "🎙️ Visitor Mic + KARAOKE INSTRUMENTAL" : "🎙️ Visitor Mic Recording");
      setVocalNote("User Microphone Live — speaker monitor muted on mic channel");
      micStartBtn.disabled = true;
      if (micStopBtn) micStopBtn.disabled = false;
      syncControls();
    } catch (err) {
      showToast(`Mic error: ${err.message}`, "error");
    }
  });

  micStopBtn?.addEventListener("click", async () => {
    const result = await audioController.stopMicRecording();
    micStartBtn.disabled = false;
    micStopBtn.disabled = true;
    stateManager.setMouthFromAudio(0, false);
    stateManager.transitionTo(AVATAR_STATES.IDLE, { singPlaying: false });
    if (result && result.url) {
      if (customRecordingUrl) URL.revokeObjectURL(customRecordingUrl);
      customRecordingUrl = result.url;
      customRecordingBlob = result.blob;
      customRecordingMime = result.mimeType || "audio/webm";
      await playCustomAudio(customRecordingUrl, "My Recorded Voice Performance", true, singAlongBacking ? activeSong : null);
    }
    syncControls();
  });

  replayMicBtn?.addEventListener("click", () => {
    if (customRecordingUrl) {
      playCustomAudio(customRecordingUrl, "My Recorded Voice Performance", true, singAlongBacking ? activeSong : null);
    }
  });

  downloadMicBtn?.addEventListener("click", () => {
    if (!customRecordingBlob || !customRecordingUrl) return;
    const ext = customRecordingMime.includes("mp4") ? "m4a" : "webm";
    const a = document.createElement("a");
    a.href = customRecordingUrl;
    a.download = `toon-tamasha-my-singing-${Date.now()}.${ext}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  });

  document.getElementById("customAudioInput")?.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    playCustomAudio(url, `Uploaded Audio: ${file.name}`, false, null);
  });

  new ExportController({
    canvas,
    audioController,
    stateManager,
    filenamePrefix: "toon-tamasha-hybrid-sing",
  });

  startMouthSyncLoop();
}

bootstrap();
