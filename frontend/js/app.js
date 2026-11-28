/**
 * TOON TAMASHA - Shared Application Bootstrap, Navigation & Notifications
 */

import { apiUrl } from "./config.js";
import { clearAllStoredData, loadActiveAvatar } from "./storage.js";

let toastContainer = null;

function ensureToastContainer() {
  if (!toastContainer) {
    toastContainer = document.querySelector(".toast-container");
    if (!toastContainer) {
      toastContainer = document.createElement("div");
      toastContainer.className = "toast-container";
      document.body.appendChild(toastContainer);
    }
  }
  return toastContainer;
}

export function showToast(message, type = "info", durationMs = 3400) {
  const container = ensureToastContainer();
  const icons = {
    info: "✨",
    success: "🎉",
    warning: "⚡",
    error: "💥",
  };
  const toast = document.createElement("div");
  toast.className = `toast toast-${type}`;
  toast.innerHTML = `<span>${icons[type] || "✨"}</span><span>${escapeHtml(message)}</span>`;
  container.appendChild(toast);

  window.setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transform = "translateX(24px)";
    toast.style.transition = "all 0.22s ease";
    window.setTimeout(() => toast.remove(), 240);
  }, durationMs);
}

export function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function refreshSessionChip() {
  const chip = document.getElementById("sessionAvatarChip");
  const thumb = document.getElementById("sessionAvatarThumb");
  const label = document.getElementById("sessionAvatarLabel");
  if (!chip || !thumb || !label) return;

  const avatar = loadActiveAvatar();
  if (avatar && avatar.cartoonDataUrl) {
    thumb.src = avatar.cartoonDataUrl;
    label.textContent = `${avatar.name || "Star"} (${avatar.style})`;
    chip.classList.remove("hidden");
  } else {
    chip.classList.add("hidden");
  }
}

export async function fetchBackendCapabilities() {
  try {
    const res = await fetch(apiUrl("/api/capabilities"));
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export function initSharedChrome(activePage = "home") {
  document.querySelectorAll(".nav-pill[data-page]").forEach((el) => {
    el.classList.toggle("active", el.dataset.page === activePage);
  });

  refreshSessionChip();

  const clearBtn = document.getElementById("globalClearDataBtn");
  if (clearBtn) {
    clearBtn.addEventListener("click", () => {
      clearAllStoredData();
      refreshSessionChip();
      showToast("Local session photo & recent creations cleared!", "success");
      window.dispatchEvent(new CustomEvent("toon:avatar-cleared"));
    });
  }
}
