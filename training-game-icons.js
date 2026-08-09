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

import { createIcons, LocateFixed, Map, Maximize, MousePointer2, Sparkles, Volume2, VolumeX, X, ZoomIn, ZoomOut } from "lucide";

const icons = { LocateFixed, Map, Maximize, MousePointer2, Sparkles, Volume2, VolumeX, X, ZoomIn, ZoomOut };

export function renderTrainingGameIcons(root = document) {
  createIcons({ icons, attrs: { "aria-hidden": "true" }, nameAttr: "data-lucide", root });
}
