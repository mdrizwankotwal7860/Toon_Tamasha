/**
 * TOON TAMASHA - Video Export Controller
 * Uses Canvas.captureStream() + Web Audio MediaStreamDestination + MediaRecorder API
 * for zero-cost local WebM video recording and download (plus optional local FFmpeg MP4).
 */

import { fetchBackendCapabilities, showToast } from "./app.js";
import { apiUrl } from "./config.js";

export class ExportController {
  constructor({ canvas, audioController, stateManager, filenamePrefix = "toon-tamasha" }) {
    this.canvas = canvas;
    this.audioController = audioController;
    this.stateManager = stateManager;
    this.filenamePrefix = filenamePrefix;

    this.mediaRecorder = null;
    this.recordedChunks = [];
    this.recordedBlob = null;
    this.recordedUrl = null;
    this.isRecording = false;
    this.recordStartTime = 0;
    this.timerInterval = null;
    this.ffmpegAvailable = false;

    this._initUI();
  }

  async _initUI() {
    this.startBtn = document.getElementById("exportStartBtn");
    this.stopBtn = document.getElementById("exportStopBtn");
    this.statusEl = document.getElementById("exportStatus");
    this.previewBox = document.getElementById("exportPreviewBox");
    this.previewVideo = document.getElementById("exportPreviewVideo");
    this.downloadBtn = document.getElementById("exportDownloadBtn");
    this.replayBtn = document.getElementById("exportReplayBtn");
    this.mp4Btn = document.getElementById("exportMp4Btn");
    this.supportNote = document.getElementById("exportSupportNote");

    if (!this.startBtn) return;

    const supported =
      typeof this.canvas?.captureStream === "function" &&
      typeof window.MediaRecorder !== "undefined";

    if (!supported) {
      this.startBtn.disabled = true;
      if (this.supportNote) {
        this.supportNote.textContent =
          "Canvas MediaRecorder is unavailable in this browser. Try Chrome, Edge, or Firefox for video recording.";
      }
      return;
    }

    const caps = await fetchBackendCapabilities();
    this.ffmpegAvailable = Boolean(caps && caps.ffmpeg_available);
    if (this.mp4Btn) {
      this.mp4Btn.classList.toggle("hidden", !this.ffmpegAvailable);
    }

    this.startBtn.addEventListener("click", () => this.startRecording());
    this.stopBtn?.addEventListener("click", () => this.stopRecording());
    this.replayBtn?.addEventListener("click", () => {
      if (this.previewVideo) {
        this.previewVideo.currentTime = 0;
        this.previewVideo.play().catch(() => {});
      }
    });
    this.downloadBtn?.addEventListener("click", () => this.downloadWebM());
    this.mp4Btn?.addEventListener("click", () => this.convertAndDownloadMp4());
  }

  _pickMimeType() {
    const candidates = [
      "video/webm;codecs=vp9,opus",
      "video/webm;codecs=vp8,opus",
      "video/webm;codecs=vp9",
      "video/webm;codecs=vp8",
      "video/webm",
    ];
    for (const mime of candidates) {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    }
    return "";
  }

  startRecording() {
    if (this.isRecording) return;
    try {
      const videoStream = this.canvas.captureStream(30);
      const tracks = [...videoStream.getVideoTracks()];

      if (this.audioController) {
        const audioStream = this.audioController.getExportAudioStream();
        tracks.push(...audioStream.getAudioTracks());
      }

      const combinedStream = new MediaStream(tracks);
      const mimeType = this._pickMimeType();
      this.recordedChunks = [];
      this.mediaRecorder = mimeType
        ? new MediaRecorder(combinedStream, { mimeType, videoBitsPerSecond: 5000000 })
        : new MediaRecorder(combinedStream, { videoBitsPerSecond: 5000000 });

      console.info("[ToonTamasha Pipeline] Video Export Recording Started:", {
        canvasResolution: `${this.canvas.width}x${this.canvas.height}`,
        mimeType: mimeType || "browser-default",
        videoBitsPerSecond: 5000000,
      });

      this.mediaRecorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          this.recordedChunks.push(ev.data);
        }
      };

      this.mediaRecorder.onstop = () => {
        const finalType = this.mediaRecorder.mimeType || "video/webm";
        this.recordedBlob = new Blob(this.recordedChunks, { type: finalType });
        if (this.recordedUrl) URL.revokeObjectURL(this.recordedUrl);
        this.recordedUrl = URL.createObjectURL(this.recordedBlob);

        if (this.previewVideo) {
          this.previewVideo.src = this.recordedUrl;
        }
        if (this.previewBox) {
          this.previewBox.classList.remove("hidden");
        }
        if (this.downloadBtn) {
          this.downloadBtn.disabled = false;
        }
        if (this.mp4Btn && this.ffmpegAvailable) {
          this.mp4Btn.disabled = false;
        }
        showToast("Performance recorded! Preview & download ready.", "success");
      };

      this.mediaRecorder.start(250);
      this.isRecording = true;
      this.recordStartTime = Date.now();
      this.stateManager?.updateTransient({ recording: true });

      this.startBtn.disabled = true;
      if (this.stopBtn) this.stopBtn.disabled = false;
      this._updateTimerUI();
      this.timerInterval = window.setInterval(() => this._updateTimerUI(), 250);
      showToast("Recording canvas + audio started!", "info");
    } catch (err) {
      showToast(`Recording error: ${err.message}`, "error");
    }
  }

  stopRecording() {
    if (!this.isRecording || !this.mediaRecorder) return;
    this.isRecording = false;
    this.stateManager?.updateTransient({ recording: false });
    window.clearInterval(this.timerInterval);

    this.startBtn.disabled = false;
    if (this.stopBtn) this.stopBtn.disabled = true;
    if (this.statusEl) this.statusEl.classList.add("hidden");

    this.mediaRecorder.stop();
  }

  _updateTimerUI() {
    if (!this.statusEl) return;
    const elapsedSec = Math.floor((Date.now() - this.recordStartTime) / 1000);
    const mins = String(Math.floor(elapsedSec / 60)).padStart(2, "0");
    const secs = String(elapsedSec % 60).padStart(2, "0");
    this.statusEl.classList.remove("hidden");
    this.statusEl.innerHTML = `<span class="rec-dot"></span> REC ${mins}:${secs}`;
  }

  downloadWebM() {
    if (!this.recordedBlob || !this.recordedUrl) {
      showToast("Record a clip first before downloading!", "warning");
      return;
    }
    const a = document.createElement("a");
    a.href = this.recordedUrl;
    a.download = `${this.filenamePrefix}-${Date.now()}.webm`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    showToast("Downloading WebM cartoon clip!", "success");
  }

  async convertAndDownloadMp4() {
    if (!this.recordedBlob || !this.ffmpegAvailable) return;
    try {
      this.mp4Btn.disabled = true;
      this.mp4Btn.textContent = "Converting MP4...";
      const formData = new FormData();
      formData.append("video", this.recordedBlob, "clip.webm");
      const res = await fetch(apiUrl("/api/export/convert-mp4"), {
        method: "POST",
        body: formData,
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "MP4 conversion failed");
      }
      const mp4Blob = await res.blob();
      const url = URL.createObjectURL(mp4Blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${this.filenamePrefix}-${Date.now()}.mp4`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 5000);
      showToast("MP4 exported via local FFmpeg!", "success");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      this.mp4Btn.disabled = false;
      this.mp4Btn.textContent = "Download MP4 (FFmpeg)";
    }
  }
}
