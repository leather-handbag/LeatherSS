/*
 * Copyright (C) 2026 leather-handbag
 * 
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 * 
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 * 
 * You should have received a copy of the GNU General Public License
 * along with this program.  If not, see <https://www.gnu.org/licenses/>.
 */

import { getLSSPreferences, prefersReducedMotion } from "./lss-preferences.js";

const reduced = () => prefersReducedMotion(getLSSPreferences());

function animate(element, keyframes, options = {}) {
  if (!element || reduced() || !element.animate) return null;
  return element.animate(keyframes, { fill: "both", easing: "cubic-bezier(.2,.75,.2,1)", ...options });
}

export const lssMotion = {
  routeEnter(page) {
    const root = document.querySelector(`#page-${CSS.escape(page)}`);
    if (!root || reduced()) return;
    root.classList.remove("lss-route-enter");
    void root.offsetWidth;
    root.classList.add("lss-route-enter");
    const targets = root.querySelectorAll(".workspace-head,.hero-copy,.hero-visual,.gate-wrap,.stress-grid,.roadmap-board,.atlas-panel,.blog-manager,.blog-editor,.settings-card,.admin-card");
    [...targets].slice(0, 12).forEach((item, index) => animate(item, [
      { opacity: 0, transform: "translateY(14px)" },
      { opacity: 1, transform: "translateY(0)" }
    ], { duration: 360, delay: Math.min(index * 40, 360) }));
  },
  panelReveal(elements) {
    [...(elements || [])].slice(0, 12).forEach((element, index) => animate(element, [
      { opacity: 0, transform: "translateY(10px)" },
      { opacity: 1, transform: "translateY(0)" }
    ], { duration: 280, delay: index * 35 }));
  },
  numberMorph(element, value) {
    if (!element) return;
    const target = Number(value);
    if (!Number.isFinite(target) || reduced()) { element.textContent = String(value); return; }
    const start = Number(element.dataset.value || element.textContent.replace(/[^\d.-]/g, "")) || 0;
    const started = performance.now();
    const tick = now => {
      const progress = Math.min(1, (now - started) / 600);
      const eased = 1 - Math.pow(1 - progress, 3);
      element.textContent = String(Math.round(start + (target - start) * eased));
      if (progress < 1) requestAnimationFrame(tick);
    };
    element.dataset.value = String(target);
    requestAnimationFrame(tick);
  },
  flashState(element, type = "success") {
    if (!element) return;
    element.classList.remove("lss-flash-success", "lss-flash-error", "lss-flash-warning");
    element.classList.add(`lss-flash-${type}`);
    if (!reduced()) setTimeout(() => element.classList.remove(`lss-flash-${type}`), 720);
  },
  drawerOpen(element) { if (element) element.classList.add("lss-drawer-open"); },
  drawerClose(element) { if (element) element.classList.remove("lss-drawer-open"); }
};

