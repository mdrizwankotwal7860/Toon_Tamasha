/**
 * TOON TAMASHA - Photo Upload, Validation & Complete-Head Proportional Cropper
 * Matches the puppet's 64:74 oval head proportions so full hair, forehead, eyes,
 * cheeks, ears, jawline, and chin fit cleanly without cover-crop clipping.
 */

import { showToast } from "./app.js";
import { apiUrl } from "./config.js";
import { generateSamplePortraitBlob } from "./storage.js";

const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const TARGET_CROP_MAX_H = 1024;
const TARGET_CROP_MIN_H = 592;
const HEAD_ASPECT = 64 / 74; // Matches AvatarController headRadiusX : headRadiusY

export class UploadCropperController {
  constructor({ onCartoonReady, onReset }) {
    this.onCartoonReady = onCartoonReady;
    this.onReset = onReset;

    this.sourceImage = null;
    this.sourceFile = null;
    this.panX = 0;
    this.panY = 0;
    this.zoom = 1.0;
    this.rotationDeg = 0;
    this.dragging = false;
    this.lastPointer = { x: 0, y: 0 };
    this.detectedFaceMeta = null;

    this.style = "smooth";
    this.bgMode = "original";
    this.intensity = 65;
    this.edgeStrength = 55;
    this.saturation = 60;

    this._bindElements();
  }

  _bindElements() {
    this.dropzone = document.getElementById("uploadDropzone");
    this.fileInput = document.getElementById("photoFileInput");
    this.browseBtn = document.getElementById("browsePhotoBtn");
    this.demoBtn = document.getElementById("loadDemoStarBtn");
    this.cropperPanel = document.getElementById("cropperPanel");
    this.cropCanvas = document.getElementById("cropCanvas");
    this.cropCtx = this.cropCanvas ? this.cropCanvas.getContext("2d") : null;

    if (this.cropCanvas) {
      this._configureCropCanvasDPR();
    }

    this.zoomSlider = document.getElementById("cropZoomSlider");
    this.rotateSlider = document.getElementById("cropRotateSlider");
    this.zoomVal = document.getElementById("cropZoomValue");
    this.rotateVal = document.getElementById("cropRotateValue");

    this.intensitySlider = document.getElementById("cvIntensitySlider");
    this.edgeSlider = document.getElementById("cvEdgeSlider");
    this.satSlider = document.getElementById("cvSatSlider");

    this.convertBtn = document.getElementById("cartoonizeBtn");
    this.replaceBtn = document.getElementById("replacePhotoBtn");
    this.resetCropBtn = document.getElementById("resetCropBtn");
    this.resetFramingBtn = document.getElementById("resetCropFramingBtn");
    this.processingBar = document.getElementById("processingStatusBar");
    this.processingLabel = document.getElementById("processingStatusText");

    if (!this.dropzone) return;

    this.browseBtn?.addEventListener("click", (e) => {
      e.stopPropagation();
      this.fileInput.click();
    });
    this.dropzone.addEventListener("click", () => this.fileInput.click());

    this.fileInput.addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      if (file) this.handleFile(file);
    });

    this.dropzone.addEventListener("dragover", (e) => {
      e.preventDefault();
      this.dropzone.classList.add("drag-over");
    });
    this.dropzone.addEventListener("dragleave", () => {
      this.dropzone.classList.remove("drag-over");
    });
    this.dropzone.addEventListener("drop", (e) => {
      e.preventDefault();
      this.dropzone.classList.remove("drag-over");
      const file = e.dataTransfer?.files?.[0];
      if (file) this.handleFile(file);
    });

    this.demoBtn?.addEventListener("click", async (e) => {
      e.stopPropagation();
      const blob = await generateSamplePortraitBlob();
      const file = new File([blob], "demo-star.png", { type: "image/png" });
      await this.handleFile(file, { autoConvert: true, nameOverride: "Chintu Arcade Star" });
    });

    if (this.cropCanvas) {
      this.cropCanvas.addEventListener("pointerdown", (e) => {
        this.dragging = true;
        this.lastPointer = { x: e.clientX, y: e.clientY };
        this.cropCanvas.setPointerCapture(e.pointerId);
      });
      this.cropCanvas.addEventListener("pointermove", (e) => {
        if (!this.dragging) return;
        const dx = e.clientX - this.lastPointer.x;
        const dy = e.clientY - this.lastPointer.y;
        this.lastPointer = { x: e.clientX, y: e.clientY };
        this.panX += dx;
        this.panY += dy;
        this.drawCropPreview();
      });
      this.cropCanvas.addEventListener("pointerup", () => {
        this.dragging = false;
      });
      this.cropCanvas.addEventListener("pointercancel", () => {
        this.dragging = false;
      });
    }

    this.zoomSlider?.addEventListener("input", () => {
      this.zoom = Number(this.zoomSlider.value);
      if (this.zoomVal) this.zoomVal.textContent = `${this.zoom.toFixed(2)}x`;
      this.drawCropPreview();
    });

    this.rotateSlider?.addEventListener("input", () => {
      this.rotationDeg = Number(this.rotateSlider.value);
      if (this.rotateVal) this.rotateVal.textContent = `${this.rotationDeg}°`;
      this.drawCropPreview();
    });

    this.resetFramingBtn?.addEventListener("click", () => {
      this.panX = 0;
      this.panY = 0;
      this.zoom = 1.0;
      this.rotationDeg = 0;
      if (this.zoomSlider) this.zoomSlider.value = "1";
      if (this.rotateSlider) this.rotateSlider.value = "0";
      if (this.zoomVal) this.zoomVal.textContent = "1.00x";
      if (this.rotateVal) this.rotateVal.textContent = "0°";
      this.drawCropPreview();
    });

    this.intensitySlider?.addEventListener("input", () => {
      this.intensity = Number(this.intensitySlider.value);
      document.getElementById("cvIntensityValue").textContent = `${this.intensity}%`;
    });
    this.edgeSlider?.addEventListener("input", () => {
      this.edgeStrength = Number(this.edgeSlider.value);
      document.getElementById("cvEdgeValue").textContent = `${this.edgeStrength}%`;
    });
    this.satSlider?.addEventListener("input", () => {
      this.saturation = Number(this.saturationSlider.value);
      document.getElementById("cvSatValue").textContent = `${this.saturation}%`;
    });

    document.querySelectorAll(".style-pill[data-style]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".style-pill[data-style]").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        this.style = btn.dataset.style;
        if (this.sourceImage) {
          this.cartoonizeCurrentCrop();
        }
      });
    });

    document.querySelectorAll(".bg-mode-btn[data-bg-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".bg-mode-btn[data-bg-mode]").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        this.bgMode = btn.dataset.bgMode;
        if (this.sourceImage) {
          this.cartoonizeCurrentCrop();
        }
      });
    });

    this.convertBtn?.addEventListener("click", () => this.cartoonizeCurrentCrop());
    this.replaceBtn?.addEventListener("click", () => this.fileInput.click());
    this.resetCropBtn?.addEventListener("click", () => this.resetAll());
  }

  _configureCropCanvasDPR() {
    this.cropLogicalSize = 280;
    const dpr = Math.min(3, Math.max(2, window.devicePixelRatio || 1));
    this.cropCanvas.width = Math.round(this.cropLogicalSize * dpr);
    this.cropCanvas.height = Math.round(this.cropLogicalSize * dpr);
    this.cropDpr = dpr;
  }

  _getGuideOval(w, h) {
    // Exact 64:74 oval geometry matching the puppet head frame
    const ry = h * 0.445;
    const rx = ry * HEAD_ASPECT;
    return { cx: w * 0.5, cy: h * 0.5, rx, ry };
  }

  _getContainScale(srcW, srcH, targetW, targetH) {
    // Contain inside the oval rectangle so hair, ears, forehead & chin fit cleanly
    return Math.min(targetW / srcW, targetH / srcH);
  }

  async handleFile(file, { autoConvert = false, nameOverride = null } = {}) {
    if (!ALLOWED_TYPES.has(file.type)) {
      showToast("Unsupported format! Please upload a JPEG, PNG, or WEBP photograph.", "error");
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      showToast("File is larger than 10 MB. Please choose a smaller photograph.", "error");
      return;
    }

    this.sourceFile = file;
    this.detectedFaceMeta = null;
    this.pendingName = nameOverride || file.name.replace(/\.[^.]+$/, "").slice(0, 24) || "My Toon Star";

    const dataUrl = await this._readFileAsDataUrl(file);
    const img = await this._loadImage(dataUrl);
    this.sourceImage = img;
    this.panX = 0;
    this.panY = 0;
    this.zoom = 1.0;
    this.rotationDeg = 0;
    if (this.zoomSlider) this.zoomSlider.value = "1";
    if (this.rotateSlider) this.rotateSlider.value = "0";
    if (this.zoomVal) this.zoomVal.textContent = "1.00x";
    if (this.rotateVal) this.rotateVal.textContent = "0°";

    console.info("[ToonTamasha Pipeline] Original Upload:", {
      dimensions: `${img.naturalWidth || img.width}x${img.naturalHeight || img.height}`,
      format: file.type,
      bytes: file.size,
    });

    this.cropperPanel?.classList.remove("hidden");
    this.dropzone?.classList.add("hidden");
    this.drawCropPreview();

    await this._tryAutoCenterFace(file);

    if (autoConvert) {
      await this.cartoonizeCurrentCrop();
    } else {
      showToast("Photo framed with full head padding! Adjust or click Convert to Cartoon.", "info");
    }
  }

  async _tryAutoCenterFace(file) {
    try {
      const formData = new FormData();
      formData.append("image", file);
      const res = await fetch(apiUrl("/api/detect-face"), { method: "POST", body: formData });
      if (!res.ok) return;
      const data = await res.json();
      const det = data?.face_detection;
      if (!det?.face_detected) return;

      this.detectedFaceMeta = det;
      const box = det.head_box || det.box;
      if (!box || !this.cropCanvas) return;

      const cw = this.cropLogicalSize || 280;
      const ch = this.cropLogicalSize || 280;
      const oval = this._getGuideOval(cw, ch);
      const srcW = this.sourceImage.naturalWidth || this.sourceImage.width;
      const srcH = this.sourceImage.naturalHeight || this.sourceImage.height;
      const baseScale = this._getContainScale(srcW, srcH, oval.rx * 2, oval.ry * 2);

      // Fit the entire expanded head_box (hair + forehead + ears + chin) inside 92% of oval!
      const headPixelW = Math.max(1, box.w * srcW);
      const headPixelH = Math.max(1, box.h * srcH);
      const targetScale = Math.min((oval.rx * 2 * 0.92) / headPixelW, (oval.ry * 2 * 0.92) / headPixelH);
      const desiredZoom = Math.min(2.6, Math.max(0.55, targetScale / baseScale));

      const headCenterNormX = box.x + box.w * 0.5 - 0.5;
      const headCenterNormY = box.y + box.h * 0.5 - 0.5;

      this.zoom = Number(desiredZoom.toFixed(2));
      this.panX = -headCenterNormX * srcW * baseScale * this.zoom;
      this.panY = -headCenterNormY * srcH * baseScale * this.zoom;

      console.info("[ToonTamasha Pipeline] Complete-Head Auto Framing:", {
        facePixels: det.pixels,
        paddedHeadPixels: det.head_box?.pixels || null,
        autoZoom: this.zoom,
      });

      if (this.zoomSlider) this.zoomSlider.value = String(this.zoom);
      if (this.zoomVal) this.zoomVal.textContent = `${this.zoom.toFixed(2)}x`;
      this.drawCropPreview();
    } catch {
      // Manual framing remains active
    }
  }

  drawCropPreview() {
    if (!this.cropCtx || !this.sourceImage) return;
    const ctx = this.cropCtx;
    const w = this.cropLogicalSize || 280;
    const h = this.cropLogicalSize || 280;
    const dpr = this.cropDpr || 1;
    const oval = this._getGuideOval(w, h);

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    this._renderCroppedToContext(ctx, w, h, oval);

    // Translucent framing overlay matching puppet oval head proportions
    ctx.fillStyle = "rgba(18, 8, 38, 0.52)";
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.ellipse(oval.cx, oval.cy, oval.rx, oval.ry, 0, 0, Math.PI * 2, true);
    ctx.fill();

    ctx.strokeStyle = "#facc15";
    ctx.lineWidth = 2.5;
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.ellipse(oval.cx, oval.cy, oval.rx, oval.ry, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.fillStyle = "rgba(18, 8, 38, 0.78)";
    ctx.beginPath();
    ctx.roundRect(w * 0.14, h - 24, w * 0.72, 18, 8);
    ctx.fill();
    ctx.fillStyle = "#fde047";
    ctx.font = "bold 10px Trebuchet MS, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("FIT FULL HAIR, EARS & CHIN INSIDE OVAL", w * 0.5, h - 12);
    ctx.restore();
  }

  _renderCroppedToContext(ctx, w, h, oval) {
    ctx.fillStyle = "#f5f0ff";
    ctx.fillRect(0, 0, w, h);
    if (!this.sourceImage) return;

    const srcW = this.sourceImage.naturalWidth || this.sourceImage.width;
    const srcH = this.sourceImage.naturalHeight || this.sourceImage.height;
    const baseScale = this._getContainScale(srcW, srcH, oval.rx * 2, oval.ry * 2);
    const totalScale = baseScale * this.zoom;
    const drawW = srcW * totalScale;
    const drawH = srcH * totalScale;

    ctx.save();
    ctx.translate(oval.cx + this.panX, oval.cy + this.panY);
    ctx.rotate((this.rotationDeg * Math.PI) / 180);
    ctx.drawImage(this.sourceImage, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();
  }

  _computeNativeOvalHeight() {
    const srcW = this.sourceImage.naturalWidth || this.sourceImage.width;
    const srcH = this.sourceImage.naturalHeight || this.sourceImage.height;
    const minSrc = Math.min(srcW, srcH);
    const coveredPixels = Math.round(minSrc / Math.max(0.45, this.zoom));
    if (minSrc < TARGET_CROP_MIN_H) {
      return Math.max(minSrc, Math.min(TARGET_CROP_MIN_H, coveredPixels));
    }
    return Math.min(TARGET_CROP_MAX_H, Math.max(TARGET_CROP_MIN_H, coveredPixels));
  }

  async _exportCleanCropBlob() {
    // Export the exact 64:74 oval bounding rectangle so cropper === puppet head 1:1!
    const outH = this._computeNativeOvalHeight();
    const outW = Math.round(outH * HEAD_ASPECT);

    const off = document.createElement("canvas");
    off.width = outW;
    off.height = outH;
    const ctx = off.getContext("2d");

    const logicalSize = this.cropLogicalSize || 280;
    const oval = this._getGuideOval(logicalSize, logicalSize);
    const ratio = outH / (oval.ry * 2);

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.fillStyle = "#f5f0ff";
    ctx.fillRect(0, 0, outW, outH);

    const srcW = this.sourceImage.naturalWidth || this.sourceImage.width;
    const srcH = this.sourceImage.naturalHeight || this.sourceImage.height;
    const baseScale = this._getContainScale(srcW, srcH, outW, outH);
    const totalScale = baseScale * this.zoom;
    const drawW = srcW * totalScale;
    const drawH = srcH * totalScale;

    ctx.save();
    ctx.translate(outW / 2 + this.panX * ratio, outH / 2 + this.panY * ratio);
    ctx.rotate((this.rotationDeg * Math.PI) / 180);
    ctx.drawImage(this.sourceImage, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();

    const croppedPreviewUrl = off.toDataURL("image/png");
    const blob = await new Promise((resolve) => off.toBlob(resolve, "image/png"));
    return { blob, croppedPreviewUrl, outW, outH };
  }

  async cartoonizeCurrentCrop() {
    if (!this.sourceImage) {
      showToast("Upload a front-facing photo first!", "warning");
      return;
    }

    this._setProcessing(true, `Running high-res local OpenCV '${this.style}' filter...`);
    try {
      const { blob, croppedPreviewUrl, outW, outH } = await this._exportCleanCropBlob();
      const formData = new FormData();
      formData.append("image", blob, "portrait.png");
      formData.append("style", this.style);
      formData.append("bg_mode", this.bgMode);
      formData.append("intensity", String(this.intensity));
      formData.append("edge_strength", String(this.edgeStrength));
      formData.append("saturation", String(this.saturation));

      const res = await fetch(apiUrl("/api/cartoonize"), {
        method: "POST",
        body: formData,
      });
      const payload = await res.json();
      if (!res.ok) {
        throw new Error(payload.error || "Local cartoon conversion failed.");
      }

      console.info("[ToonTamasha Pipeline] Backend Cartoonize Metrics:", {
        cropExportDimensions: `${outW}x${outH}`,
        ...payload.pipeline_metrics,
        processingMs: payload.processing_ms,
      });

      if (this.bgMode === "cutout" && payload.cutout_applied === false) {
        showToast("Cutout preserved original background to avoid clipping hair/ears.", "warning");
      }

      if (typeof this.onCartoonReady === "function") {
        await this.onCartoonReady({
          name: this.pendingName || "My Toon Star",
          originalThumbUrl: croppedPreviewUrl,
          cartoonDataUrl: payload.image_data_url,
          width: payload.width,
          height: payload.height,
          style: payload.style,
          bgMode: payload.bg_mode || this.bgMode,
          intensity: this.intensity,
          edgeStrength: this.edgeStrength,
          saturation: this.saturation,
          processingMs: payload.processing_ms,
          pipelineMetrics: payload.pipeline_metrics,
        });
      }
      showToast(
        `Cartoonized (${payload.width}×${payload.height}px) in ${payload.processing_ms}ms!`,
        "success"
      );
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      this._setProcessing(false);
    }
  }

  resetAll() {
    this.sourceImage = null;
    this.sourceFile = null;
    this.detectedFaceMeta = null;
    if (this.fileInput) this.fileInput.value = "";
    this.cropperPanel?.classList.add("hidden");
    this.dropzone?.classList.remove("hidden");
    if (typeof this.onReset === "function") {
      this.onReset();
    }
  }

  _setProcessing(active, text = "") {
    if (!this.processingBar) return;
    this.processingBar.classList.toggle("hidden", !active);
    if (this.processingLabel && text) {
      this.processingLabel.textContent = text;
    }
    if (this.convertBtn) this.convertBtn.disabled = active;
  }

  _readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error("Could not read selected file."));
      reader.readAsDataURL(file);
    });
  }

  _loadImage(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Failed to decode image preview."));
      img.src = url;
    });
  }
}
