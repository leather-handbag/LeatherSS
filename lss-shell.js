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

import { getLSSPreferences, resolveEffectsMode, setLSSPreferences } from "./lss-preferences.js";
import { lssMotion } from "./lss-motion.js";
import { createLSSSpace } from "./lss-space.js";

export function createLSSShell({ canvas, root = document } = {}) {
  const space = createLSSSpace(canvas);
  const providers = new Set();
  let previousPage = "";
  const palette = document.createElement("div");
  palette.className = "lss-command-palette hidden"; palette.id = "lssCommandPalette";
  palette.innerHTML = '<div class="lss-command-dialog" role="dialog" aria-modal="true" aria-label="命令搜索"><div class="lss-command-head"><span>⌘K</span><input type="search" placeholder="搜索" aria-label="命令搜索"><button type="button" class="icon-btn" data-lss-close aria-label="关闭">×</button></div><div class="lss-command-list" role="listbox"></div></div>';
  root.body.append(palette);
  const settings = root.querySelector("#page-settings .settings-layout-wide");
  if (settings && !root.querySelector("#lssPerformanceSettings")) {
    const panel = document.createElement("section");
    panel.className = "settings-card lss-performance-card"; panel.id = "lssPerformanceSettings";
    panel.innerHTML = '<h2>性能模式</h2><select id="lssEffectsMode" aria-label="性能模式"><option value="auto">AUTO</option><option value="cinematic">CINEMATIC</option><option value="balanced">BALANCED</option><option value="eco">ECO</option></select>';
    settings.append(panel);
    const select = panel.querySelector("select"); select.value = getLSSPreferences().effectsMode;
    select.addEventListener("change", () => setLSSPreferences({ effectsMode: select.value }));
  }
  const input = palette.querySelector("input"), list = palette.querySelector(".lss-command-list");
  function items(query) {
    const result = [];
    root.querySelectorAll(".main-nav a[data-page]").forEach(link => result.push({ label: link.querySelector("span:last-child")?.textContent.trim() || link.textContent.trim(), hint: "页面", hash: link.getAttribute("href") }));
    providers.forEach(provider => { try { result.push(...(provider(query) || [])); } catch { /* optional source */ } });
    const q = query.trim().toLowerCase();
    return result.filter(item => !q || `${item.label} ${item.hint || ""}`.toLowerCase().includes(q)).slice(0, 12);
  }
  function render() {
    const rows = items(input.value);
    list.innerHTML = rows.length ? rows.map((item, i) => `<button type="button" role="option" class="lss-command-item${i === 0 ? " active" : ""}" data-index="${i}"><b>${item.label}</b><small>${item.hint || ""}</small></button>`).join("") : '<div class="lss-command-empty">暂无结果</div>';
    list.querySelectorAll("button").forEach(button => button.onclick = () => {
      const item = rows[Number(button.dataset.index)]; if (item?.action) item.action(); else if (item?.hash) location.hash = item.hash.replace(/^#/, ""); close();
    });
  }
  function open() { palette.classList.remove("hidden"); input.value = ""; render(); input.focus(); }
  function close() { palette.classList.add("hidden"); }
  function keydown(event) {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") { event.preventDefault(); open(); }
    if (event.key === "Escape" && !palette.classList.contains("hidden")) { event.preventDefault(); close(); }
    if (!palette.classList.contains("hidden") && event.key === "Enter") { list.querySelector("button.active")?.click(); }
  }
  input.addEventListener("input", render); document.addEventListener("keydown", keydown);
  palette.addEventListener("click", event => { if (event.target === palette || event.target.closest("[data-lss-close]")) close(); });
  root.querySelector("#lssCommandButton")?.addEventListener("click", open);
  window.addEventListener("lss:preferences", () => space.setQuality(resolveEffectsMode(getLSSPreferences())));
  return {
    setRoute(page) { space.setRoute(page); lssMotion.routeEnter(page); previousPage = page; },
    setQuality(mode) { setLSSPreferences({ effectsMode: mode }); space.setQuality(resolveEffectsMode(getLSSPreferences())); },
    pause: space.pause, resume: space.resume,
    register(provider) { if (typeof provider === "function") providers.add(provider); return () => providers.delete(provider); },
    openCommandPalette: open, closeCommandPalette: close,
    get previousPage() { return previousPage; },
    preferences: getLSSPreferences,
    motion: lssMotion,
    destroy() { document.removeEventListener("keydown", keydown); space.destroy(); palette.remove(); }
  };
}

export { lssMotion };
