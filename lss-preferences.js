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

const STORAGE_KEY = "leather:lss-preferences:v1";

const DEFAULTS = Object.freeze({
  effectsMode: "balanced",
  reducedMotionOverride: "system",
  soundEnabled: false
});

const validModes = new Set(["auto", "cinematic", "balanced", "eco"]);
const validMotion = new Set(["system", "reduce", "full"]);

function normalize(value = {}) {
  return {
    effectsMode: validModes.has(value.effectsMode) ? value.effectsMode : DEFAULTS.effectsMode,
    reducedMotionOverride: validMotion.has(value.reducedMotionOverride) ? value.reducedMotionOverride : DEFAULTS.reducedMotionOverride,
    soundEnabled: Boolean(value.soundEnabled)
  };
}

export function getLSSPreferences() {
  try {
    return normalize(JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}"));
  } catch {
    return { ...DEFAULTS };
  }
}

export function setLSSPreferences(patch = {}) {
  const next = normalize({ ...getLSSPreferences(), ...patch });
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch { /* storage is optional */ }
  window.dispatchEvent(new CustomEvent("lss:preferences", { detail: next }));
  return next;
}

export function prefersReducedMotion(preferences = getLSSPreferences()) {
  if (preferences.reducedMotionOverride === "reduce") return true;
  if (preferences.reducedMotionOverride === "full") return false;
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || false;
}

export function resolveEffectsMode(preferences = getLSSPreferences()) {
  if (preferences.effectsMode !== "auto") return preferences.effectsMode;
  if (prefersReducedMotion(preferences)) return "eco";
  if (!window.WebGLRenderingContext || window.innerWidth < 768) return "eco";
  const memory = Number(navigator.deviceMemory || 4);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  return memory >= 8 && dpr <= 1.5 ? "balanced" : "eco";
}

export const LSS_PREFERENCES_KEY = STORAGE_KEY;
