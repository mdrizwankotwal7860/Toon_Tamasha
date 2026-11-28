/**
 * TOON TAMASHA - Homepage Studio Controller
 * Connects photo upload/cropper, local OpenCV cartoon preview,
 * reusable 2D puppet calibration, and funny promotional marquee messages.
 */

import { initSharedChrome } from "./app.js";
import { AvatarController } from "./avatar-controller.js";
import { AvatarStateManager } from "./avatar-state.js";
import { CartoonPreviewController } from "./cartoon-preview.js";
import { createDefaultAvatarProfile, loadActiveAvatar } from "./storage.js";
import { UploadCropperController } from "./upload.js";

const PROMO_MESSAGES = [
  "🎪 Breaking News: 100% Free Local OpenCV Cartoon Engine — Zero Paid AI Bills!",
  "💃 Upload once, become the star across Dance, Karaoke & Slapstick Boxing!",
  "🎤 Pro Tip: Try singing with your mic — watch your cartoon mouth groove live!",
  "🥊 Stress relief guaranteed: Zero real pixels harmed on our soft cartoon mat!",
  "🌟 Tech Connect Arcade Edition: Export real WebM video clips of your cartoon!",
];

function startPromoRotator() {
  const el = document.getElementById("promoMessageBanner");
  if (!el) return;
  let idx = 0;
  el.textContent = PROMO_MESSAGES[0];
  window.setInterval(() => {
    idx = (idx + 1) % PROMO_MESSAGES.length;
    el.textContent = PROMO_MESSAGES[idx];
  }, 4500);
}

function bootstrapHome() {
  initSharedChrome("home");
  startPromoRotator();

  const canvas = document.getElementById("homeStageCanvas");
  const stateManager = new AvatarStateManager("home");
  const initialProfile = loadActiveAvatar() || createDefaultAvatarProfile();
  const avatarController = new AvatarController({
    canvas,
    stateManager,
    profile: initialProfile,
  });
  avatarController.start();

  const previewController = new CartoonPreviewController({
    avatarController,
    stateManager,
  });

  new UploadCropperController({
    onCartoonReady: async (result) => {
      await previewController.applyCartoonResult(result);
    },
    onReset: () => {
      // Keep previously saved avatar unless user clicks Clear My Photo
    },
  });
}

bootstrapHome();
