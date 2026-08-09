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

import { getLSSPreferences, prefersReducedMotion, resolveEffectsMode } from "./lss-preferences.js";

const ROUTE_DENSITY = {
  home: 1,
  vault: .36,
  stress: .34,
  roadmap: .42,
  "training-world": 0,
  blogs: .2,
  "blog-editor": .14,
  favorites: .18,
  square: .2,
  discussion: .18,
  article: .12,
  account: .18,
  settings: .1,
  checkin: .2,
  leaderboard: .1,
  profile: .12,
  admin: .08
};

export function createLSSSpace(canvas) {
  const ctx = canvas?.getContext?.("2d", { alpha: true });
  const state = { route: "home", mode: "balanced", density: 1, paused: false, frame: 0, stars: [], pulse: 0, width: 0, height: 0, dpr: 1 };
  if (!canvas || !ctx) return { setRoute() {}, setQuality() {}, pause() {}, resume() {}, destroy() {} };

  function resize() {
    const rect = canvas.getBoundingClientRect();
    state.dpr = Math.min(window.devicePixelRatio || 1, state.mode === "cinematic" ? 1.5 : 1.25);
    state.width = Math.max(1, rect.width); state.height = Math.max(1, rect.height);
    canvas.width = Math.round(state.width * state.dpr); canvas.height = Math.round(state.height * state.dpr);
    ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
    const count = Math.round((state.width * state.height / 9000) * state.density * (state.mode === "cinematic" ? 1.25 : 1));
    state.stars = Array.from({ length: state.density === 0 ? 0 : Math.min(900, Math.max(24, count)) }, () => ({
      x: Math.random() * state.width, y: Math.random() * state.height, r: .45 + Math.random() * 1.25, a: .16 + Math.random() * .55, v: .08 + Math.random() * .24
    }));
  }
  function draw(now = 0) {
    if (state.paused) return;
    ctx.clearRect(0, 0, state.width, state.height);
    const gradient = ctx.createRadialGradient(state.width * .12, state.height * .08, 0, state.width * .12, state.height * .08, state.width * .8);
    gradient.addColorStop(0, "rgba(52, 178, 219, .10)"); gradient.addColorStop(1, "rgba(5, 8, 17, 0)");
    ctx.fillStyle = gradient; ctx.fillRect(0, 0, state.width, state.height);
    const violet = ctx.createRadialGradient(state.width * .88, state.height * .85, 0, state.width * .88, state.height * .85, state.width * .78);
    violet.addColorStop(0, "rgba(115, 72, 192, .10)"); violet.addColorStop(1, "rgba(5, 8, 17, 0)");
    ctx.fillStyle = violet; ctx.fillRect(0, 0, state.width, state.height);
    const t = now * .00003;
    for (const star of state.stars) {
      star.y += star.v * (state.mode === "cinematic" ? 1.35 : 1);
      if (star.y > state.height + 4) star.y = -4;
      ctx.globalAlpha = star.a * (0.72 + Math.sin(t * 1000 + star.x) * .2);
      ctx.fillStyle = "#b9eaff"; ctx.beginPath(); ctx.arc(star.x, star.y, star.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (state.route === "home" && state.mode !== "eco" && !prefersReducedMotion()) {
      ctx.save(); ctx.translate(state.width * .73, state.height * .47); ctx.rotate(-.18);
      ctx.strokeStyle = "rgba(99,224,255,.2)"; ctx.lineWidth = 1;
      for (const scale of [1, .72, .48]) { ctx.beginPath(); ctx.ellipse(0, 0, 190 * scale, 48 * scale, 0, 0, Math.PI * 2); ctx.stroke(); }
      ctx.restore();
    }
    state.frame = requestAnimationFrame(draw);
  }
  function setQuality(mode) {
    state.mode = mode || resolveEffectsMode(getLSSPreferences());
    canvas.dataset.quality = state.mode; canvas.classList.toggle("lss-space-eco", state.mode === "eco"); resize();
  }
  function setRoute(route) {
    state.route = route; state.density = ROUTE_DENSITY[route] ?? .16;
    canvas.classList.toggle("lss-space-muted", route === "training-world"); resize();
  }
  function pause() { state.paused = true; cancelAnimationFrame(state.frame); }
  function resume() { if (!state.paused) return; state.paused = false; state.frame = requestAnimationFrame(draw); }
  const visibility = () => document.hidden ? pause() : resume();
  window.addEventListener("resize", resize, { passive: true }); document.addEventListener("visibilitychange", visibility);
  window.addEventListener("lss:preferences", () => setQuality(resolveEffectsMode(getLSSPreferences())));
  setQuality(resolveEffectsMode(getLSSPreferences())); setRoute("home"); state.frame = requestAnimationFrame(draw);
  return { setRoute, setQuality, pause, resume, destroy() { pause(); window.removeEventListener("resize", resize); document.removeEventListener("visibilitychange", visibility); } };
}
