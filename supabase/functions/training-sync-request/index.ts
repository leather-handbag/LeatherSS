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

import { authenticatedUser } from "../_shared/client.ts";
import { handleOptions, jsonResponse } from "../_shared/cors.ts";

Deno.serve(async req => {
  const options = handleOptions(req);if (options) return options;
  if (req.method !== "POST") return jsonResponse({ error: "method not allowed" }, 405);
  try {
    const { client } = await authenticatedUser(req);
    const body = await req.json().catch(() => ({}));
    const platform = body.platform ? String(body.platform) : null;
    const { data, error } = await client.rpc("enqueue_training_sync", { platform_name: platform });
    if (error) throw error;
    return jsonResponse(data);
  } catch (error) {
    const value = error as { message?: string; status?: number };
    return jsonResponse({ error: value.message || "无法创建同步任务" }, value.status || 500);
  }
});
