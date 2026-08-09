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

import { supabase, supabaseConfigured, supabaseErrorText, turnstileConfigured, turnstileSiteKey } from "./supabase.js";

export { turnstileConfigured, turnstileSiteKey };

export const cloud = { configured: supabaseConfigured, user: null, profile: null, stats: null, avatarRequest: null, session: null, authReady: false, blogAutosaveEnabled: true };

function fail(error) { if (error) throw new Error(supabaseErrorText(error)); }
function isCaptchaError(error) { return /captcha|challenge/i.test(error?.message || String(error || "")); }
function redirectUrl() { return `${location.origin}${location.pathname}`; }
function searchTerm(value) { return String(value || "").normalize("NFKC").replace(/[^\p{L}\p{N}@_-]/gu, "").slice(0, 30); }

export async function refreshProfile() {
  if (!supabase || !cloud.user) { cloud.profile = null; cloud.stats = null; cloud.avatarRequest = null; return null; }
  const [{ data: profile, error }, { data: stats, error: statsError }, { data: avatarRequest, error: avatarError }] = await Promise.all([
    supabase.rpc("get_my_profile").maybeSingle(),
    supabase.from("public_profile_stats").select("*").eq("id", cloud.user.id).maybeSingle(),
    supabase.from("avatar_requests").select("id,status,review_note,created_at,reviewed_at").eq("user_id", cloud.user.id).order("created_at", { ascending: false }).limit(1).maybeSingle()
  ]);
  fail(error); fail(statsError); fail(avatarError); cloud.stats = stats || null;
  cloud.profile = profile ? { ...profile, avatar_frame: stats?.avatar_frame || null } : null;
  cloud.avatarRequest = avatarRequest || null; return cloud.profile;
}

export async function initCloud(onChange) {
  if (!supabase) { cloud.authReady = true; await onChange?.("UNCONFIGURED", null); return; }
  const { data, error } = await supabase.auth.getSession(); fail(error);
  cloud.session = data.session; cloud.user = data.session?.user || null;
  if (cloud.user) await refreshProfile();
  cloud.authReady = true; await onChange?.("INITIAL_SESSION", cloud.session);
  supabase.auth.onAuthStateChange((event, session) => {
    setTimeout(async () => {
      cloud.session = session; cloud.user = session?.user || null;
      try { await refreshProfile(); } catch {}
      await onChange?.(event, session);
    }, 0);
  });
}

export async function emailLogin(email, password, captchaToken) {
  const { error } = await supabase.auth.signInWithPassword({ email, password, options: { captchaToken } }); fail(error);
}
export async function emailSignup(email, password, captchaToken) {
  let { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: redirectUrl(), captchaToken } });
  if (error && captchaToken && isCaptchaError(error)) {
    const retry = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: redirectUrl() } });
    data = retry.data; error = retry.error;
    if (isCaptchaError(error)) throw new Error("人机验证服务配置异常，验证码未发送。请检查 Supabase Auth Captcha Secret 和 Cloudflare Turnstile 域名配置。");
  }
  fail(error);
  if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) throw new Error("这个邮箱已经注册");
  if (!data?.session) throw new Error("账号已创建，但 Supabase 仍要求验证邮箱。请关闭 Auth 的 Confirm email 后重试");
  return data;
}
export async function githubLogin() {
  const { error } = await supabase.auth.signInWithOAuth({ provider: "github", options: { redirectTo: redirectUrl(), scopes: "read:user user:email" } }); fail(error);
}
export async function sendPasswordReset(email, captchaToken) {
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${redirectUrl()}#account`, captchaToken }); fail(error);
}
export async function updatePassword(password) { const { data, error } = await supabase.auth.updateUser({ password, data: { leather_password_set: true } }); fail(error); if (data?.user) cloud.user = data.user; return data; }
export async function signOut() { const { error } = await supabase.auth.signOut(); fail(error); }

export async function updateProfile(value) {
  const { data, error } = await supabase.rpc("update_my_profile", { p_display_name: value.displayName, p_handle: value.handle.toLowerCase(), p_bio: value.bio });
  fail(error); await refreshProfile();
  const result = data || { ok: true, banned: false, reason: null };
  if (result.banned) return result;
  if (result.ok === false) throw new Error(result.reason || "资料未通过服务端验证");
  return result;
}
export async function uploadAvatar(file) {
  if (!file || file.size > 2 * 1024 * 1024) throw new Error("头像不能超过 2 MB");
  if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) throw new Error("头像格式只支持 PNG、JPEG、WebP 或 GIF");
  const ext = ({ "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" })[file.type];
  const path = `${cloud.user.id}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from("avatars").upload(path, file, { cacheControl: "3600", upsert: false, contentType: file.type }); fail(error);
  const avatarUrl = supabase.storage.from("avatars").getPublicUrl(path).data.publicUrl;
  const { data, error: requestError } = await supabase.rpc("submit_avatar_request", { p_object_path: path, p_avatar_url: avatarUrl });
  if (requestError) { await supabase.storage.from("avatars").remove([path]); fail(requestError); }
  cloud.avatarRequest = Array.isArray(data) ? data[0] : data;
  return cloud.avatarRequest;
}

async function profilesByIds(ids) {
  const unique = [...new Set(ids.filter(Boolean))]; if (!unique.length) return new Map();
  const requests = [];
  for (let i = 0; i < unique.length; i += 100) requests.push(supabase.from("public_profile_stats").select("*").in("id", unique.slice(i, i + 100)));
  const results = await Promise.all(requests), rows = [];
  for (const result of results) { fail(result.error); rows.push(...(result.data || [])); }
  return new Map(rows.map(item => [item.id, item]));
}
function profileName(profile) { return profile?.display_name || profile?.handle || "Leather 用户"; }

export async function fetchBlogData() {
  const [{ data: posts, error: postError }, { data: comments, error: commentError }, { data: station, error: stationError }, { data: engagement, error: engagementError }, likesResult, favoritesResult] = await Promise.all([
    supabase.from("posts").select("*").order("updated_at", { ascending: false }).limit(500),
    supabase.from("post_comments").select("*").order("created_at", { ascending: true }).limit(5000),
    supabase.from("station_comments").select("*").order("created_at", { ascending: true }).limit(500),
    supabase.from("post_engagement").select("*").limit(1000),
    cloud.user ? supabase.from("post_likes").select("post_id").eq("user_id", cloud.user.id) : Promise.resolve({ data: [], error: null }),
    cloud.user ? supabase.from("post_favorites").select("post_id,folder_id").eq("user_id", cloud.user.id) : Promise.resolve({ data: [], error: null })
  ]);
  fail(postError); fail(commentError); fail(stationError); fail(engagementError); fail(likesResult.error); fail(favoritesResult.error);
  const profiles = await profilesByIds([...(posts || []).map(v => v.user_id), ...(comments || []).map(v => v.user_id), ...(station || []).map(v => v.user_id)]);
  const engagementMap = new Map((engagement || []).map(v => [v.post_id, v])), liked = new Set((likesResult.data || []).map(v => v.post_id)), favorites = new Map((favoritesResult.data || []).map(v => [v.post_id, v.folder_id]));
  const grouped = new Map();
  for (const item of comments || []) { if (!grouped.has(item.post_id)) grouped.set(item.post_id, []); grouped.get(item.post_id).push(item); }
  const blogs = (posts || []).map(item => {
    const author = profiles.get(item.user_id);
    const stats = engagementMap.get(item.id) || {};
    const commentRows = grouped.get(item.id) || [], commentMap = new Map(commentRows.map(v => [v.id, v]));
    return { id: item.id, userId: item.user_id, title: item.title, author: profileName(author), authorHandle: author?.handle || "", authorRole: author?.role || "user", authorColor: author?.name_color || "blue", summary: item.summary, content: item.content, tags: item.tags || [], visibility: item.visibility, created: Date.parse(item.created_at), updated: Date.parse(item.updated_at), likeCount: Number(stats.like_count || 0), favoriteCount: Number(stats.favorite_count || 0), liked: liked.has(item.id), favorited: favorites.has(item.id), favoriteFolderId: favorites.get(item.id) || "", comments: commentRows.map(comment => { const owner = profiles.get(comment.user_id), parent = commentMap.get(comment.reply_to), parentOwner = parent ? profiles.get(parent.user_id) : null; return { id: comment.id, userId: comment.user_id, author: profileName(owner), authorHandle: owner?.handle || "", authorRole: owner?.role || "user", authorColor: owner?.name_color || "blue", content: comment.content, time: Date.parse(comment.created_at), replyTo: comment.reply_to || "", replyHandle: parentOwner?.handle || "", replyAuthor: profileName(parentOwner) }; }) };
  });
  const stationMap = new Map((station || []).map(comment => [comment.id, comment]));
  const stationComments = (station || []).map(comment => {
    const owner = profiles.get(comment.user_id), parent = stationMap.get(comment.reply_to), parentOwner = parent ? profiles.get(parent.user_id) : null;
    return { id: comment.id, userId: comment.user_id, author: profileName(owner), authorHandle: owner?.handle || "", authorRole: owner?.role || "user", authorColor: owner?.name_color || "blue", type: comment.kind, content: comment.content, time: Date.parse(comment.created_at), replyTo: comment.reply_to || "", replyAuthor: profileName(parentOwner), replyHandle: parentOwner?.handle || "" };
  });
  return { blogs, station: stationComments };
}

export async function savePost(value, id = null) {
  const payload = { user_id: cloud.user.id, title: value.title, summary: value.summary, content: value.content, tags: value.tags, visibility: value.visibility, updated_at: new Date().toISOString() };
  let query;
  if (id) query = supabase.from("posts").update(payload).eq("id", id).eq("user_id", cloud.user.id).select().maybeSingle();
  else query = supabase.from("posts").insert(payload).select().maybeSingle();
  const { data, error } = await query; fail(error);
  if (!data) { await refreshProfile(); throw new Error(cloud.profile?.banned_at ? `账号已被自动封禁：${cloud.profile.ban_reason || "内容违规"}` : "内容未写入，可能触发了配额或审核规则"); }
  return data;
}
export async function deletePost(id) { const { error } = await supabase.from("posts").delete().eq("id", id); fail(error); }
export async function addPostComment(postId, content, replyTo = null) { const { data, error } = await supabase.from("post_comments").insert({ post_id: postId, user_id: cloud.user.id, content, reply_to: replyTo || null }).select().maybeSingle(); fail(error); if (!data) throw new Error("评论被服务端审核拦截"); return data; }
export async function updatePostComment(id, content) { const { data, error } = await supabase.from("post_comments").update({ content, updated_at: new Date().toISOString() }).eq("id", id).eq("user_id", cloud.user.id).select().maybeSingle(); fail(error); if (!data) throw new Error("评论未更新，可能被服务端审核删除"); return data; }
export async function deletePostComment(id) { const { error } = await supabase.from("post_comments").delete().eq("id", id); fail(error); }
export async function addStationComment(kind, content, replyTo = null) { const { data, error } = await supabase.from("station_comments").insert({ user_id: cloud.user.id, kind, content, reply_to: replyTo || null }).select().maybeSingle(); fail(error); if (!data) throw new Error("讨论被服务端审核拦截"); return data; }
export async function updateStationComment(id, content) { const { data, error } = await supabase.from("station_comments").update({ content, updated_at: new Date().toISOString() }).eq("id", id).eq("user_id", cloud.user.id).select().maybeSingle(); fail(error); if (!data) throw new Error("讨论未更新，可能被服务端审核删除"); return data; }
export async function deleteStationComment(id) { const { error } = await supabase.from("station_comments").delete().eq("id", id); fail(error); }

export async function fetchMentionNotifications() { const { data, error } = await supabase.rpc("get_notifications", { limit_count: 100 }); fail(error); return data || []; }
export async function markMentionNotificationsRead() { const { data, error } = await supabase.rpc("mark_notifications_read"); fail(error); return Number(data || 0); }
export async function fetchBlogAutosaveMinutes() { const { data, error } = await supabase.rpc("get_blog_autosave_minutes"); fail(error); cloud.blogAutosaveEnabled = Number(data) === 30; return cloud.blogAutosaveEnabled; }
export async function setBlogAutosaveMinutes(enabled) { const value = enabled ? 30 : 0; const { error } = await supabase.rpc("set_blog_autosave_minutes", { p_minutes: value }); fail(error); cloud.blogAutosaveEnabled = !!enabled; return cloud.blogAutosaveEnabled; }

export async function fetchPostSnapshots(postId) { const { data, error } = await supabase.from("post_snapshots").select("*").eq("post_id", postId).order("created_at", { ascending: false }).limit(100); fail(error); return data || []; }
export async function restorePostSnapshot(snapshotId) { const { data, error } = await supabase.rpc("restore_post_snapshot", { snapshot_id: snapshotId }); fail(error); return data; }
export async function togglePostLike(postId, liked) { const result = liked ? await supabase.from("post_likes").delete().eq("post_id", postId).eq("user_id", cloud.user.id) : await supabase.from("post_likes").insert({ post_id: postId, user_id: cloud.user.id }); fail(result.error); }
export async function fetchFavoriteFolders() { const { data, error } = await supabase.from("favorite_folders").select("*").eq("user_id", cloud.user.id).order("is_default", { ascending: false }).order("created_at"); fail(error); return data || []; }
export async function createFavoriteFolder(name) { const { data, error } = await supabase.from("favorite_folders").insert({ user_id: cloud.user.id, name: String(name).trim().slice(0,30) }).select().single(); fail(error); return data; }
export async function renameFavoriteFolder(id, name) { const { data, error } = await supabase.from("favorite_folders").update({ name: String(name).trim().slice(0,30), updated_at: new Date().toISOString() }).eq("id", id).eq("user_id", cloud.user.id).select().maybeSingle(); fail(error); return data; }
export async function deleteFavoriteFolder(id) { const { error } = await supabase.from("favorite_folders").delete().eq("id", id).eq("user_id", cloud.user.id).eq("is_default", false); fail(error); }
export async function favoritePost(postId, folderId = null) { const { data, error } = await supabase.rpc("favorite_post", { target_post: postId, target_folder: folderId || null }); fail(error); return data; }
export async function unfavoritePost(postId) { const { error } = await supabase.from("post_favorites").delete().eq("post_id", postId).eq("user_id", cloud.user.id); fail(error); }
export async function followUser(targetId) { const { error } = await supabase.from("user_follows").insert({ follower_id: cloud.user.id, following_id: targetId }); fail(error); }
export async function unfollowUser(targetId) { const { error } = await supabase.from("user_follows").delete().eq("follower_id", cloud.user.id).eq("following_id", targetId); fail(error); }
export async function isFollowingUser(targetId) { if (!cloud.user || cloud.user.id === targetId) return false; const { data, error } = await supabase.from("user_follows").select("following_id").eq("follower_id", cloud.user.id).eq("following_id", targetId).maybeSingle(); fail(error); return !!data; }
export async function fetchUserAchievements(targetId) { const { data, error } = await supabase.rpc("get_user_achievements", { target_user: targetId }); fail(error); return data || []; }
export async function fetchLuckLeaderboard(period = "week") { const { data, error } = await supabase.rpc("get_luck_leaderboard", { period_name: period }); fail(error); return data || []; }
export async function fetchCommentPostId(commentId) { const { data, error } = await supabase.from("post_comments").select("post_id").eq("id", commentId).maybeSingle(); fail(error); return data?.post_id || ""; }

// Algorithm Expedition. All third-party fetches happen in Edge Functions; the browser only reads privacy-safe RPCs.
export async function fetchTrainingDashboard() { const { data, error } = await supabase.rpc("get_my_training_dashboard"); fail(error); return data || {}; }
export async function fetchTrainingProfile(targetId) { const { data, error } = await supabase.rpc("get_training_profile", { target_user: targetId }); fail(error); return data || null; }
export async function fetchTrainingMap(targetId) { const { data, error } = await supabase.rpc("get_training_map", { target_user: targetId }); fail(error); return data || {}; }
export async function fetchTrainingHeatmap(targetId, fromDate, toDate, platform = null) { const { data, error } = await supabase.rpc("get_training_heatmap", { target_user: targetId, from_date: fromDate, to_date: toDate, platform_name: platform || null }); fail(error); return data || []; }
export async function fetchTrainingRecommendations(limit = 3) { const { data, error } = await supabase.rpc("get_training_recommendations", { limit_count: limit }); fail(error); return data || []; }
export async function skipTrainingRecommendation(id) { const { error } = await supabase.rpc("skip_training_recommendation", { recommendation_id: id }); fail(error); }
export async function updateTrainingGameState(values = {}) { const { data, error } = await supabase.rpc("update_training_game_state", { selected_map_code: values.selected_map ?? null, selected_region_code: values.selected_region ?? null, audio_enabled_value: values.audio_enabled ?? null, effects_quality_value: values.effects_quality ?? null }); fail(error); return data || {}; }
export async function markTrainingUnlockSeen(eventId) { const { data, error } = await supabase.rpc("mark_unlock_event_seen", { event_id: eventId }); fail(error); return data || {}; }
export async function fetchGuardianChallenge(mapCode) { const { data, error } = await supabase.rpc("get_guardian_challenge", { map_code_value: mapCode }); fail(error); return data || {}; }
export async function rerollGuardianChallenge(mapCode) { const { data, error } = await supabase.rpc("reroll_guardian_challenge", { map_code_value: mapCode }); fail(error); return data || {}; }
export async function fetchTrainingSyncStatus() { const { data, error } = await supabase.rpc("get_training_sync_status"); fail(error); return data || {}; }
export async function fetchExplorerLeaderboard(limit = 12) { const { data, error } = await supabase.rpc("get_explorer_leaderboard", { limit_count: limit }); fail(error); return data || []; }
export async function fetchTrainingAccessAudit(targetId, limit = 30) { const { data, error } = await supabase.rpc("get_training_access_audit", { target_user: targetId, limit_count: limit }); fail(error); return data || []; }
export async function fetchTrainingAdminMetrics() { const { data, error } = await supabase.rpc("get_training_admin_metrics"); fail(error); return data || {}; }
export async function updateTrainingPrivacy(value) { const { data, error } = await supabase.rpc("update_training_privacy", { accounts_visible: !!value.accounts, heatmap_visible: !!value.heatmap, map_visible: !!value.map, recent_visible: !!value.recent }); fail(error); return Array.isArray(data) ? data[0] : data; }
export async function trainingBindingAction(body) { const { data, error } = await supabase.functions.invoke("training-bind", { body }); fail(error); if (data?.error) throw new Error(data.error); return data; }
export async function requestTrainingSync(platform = null) { const { data, error } = await supabase.functions.invoke("training-sync-request", { body: { platform } }); fail(error); if (data?.error) throw new Error(data.error); return data; }
export async function fetchAvatarFrames() { const { data, error } = await supabase.rpc("get_my_avatar_frames"); fail(error); return data || []; }
export async function equipAvatarFrame(code = null) { const { data, error } = await supabase.rpc("equip_avatar_frame", { frame_code: code || null }); fail(error); await refreshProfile(); return data; }
export async function fetchLearningReports(limit = 24) { const { data, error } = await supabase.rpc("get_my_learning_reports", { limit_count: limit }); fail(error); return data || []; }
export async function fetchLearningReport(month) { const { data, error } = await supabase.rpc("get_my_learning_report", { report_month: month }); fail(error); return data || null; }

export async function fetchVault() {
  const [{ data: sections, error: se }, { data: templates, error: te }, { data: snapshots, error: ve }] = await Promise.all([
    supabase.from("template_sections").select("*").eq("user_id", cloud.user.id).order("position"),
    supabase.from("templates").select("*").eq("user_id", cloud.user.id).order("updated_at", { ascending: false }),
    supabase.from("template_snapshots").select("*").eq("user_id", cloud.user.id).order("created_at")
  ]); fail(se); fail(te); fail(ve);
  const versions = new Map(); for (const snap of snapshots || []) { if (!versions.has(snap.template_id)) versions.set(snap.template_id, []); versions.get(snap.template_id).push({ id: snap.id, time: Date.parse(snap.created_at), title: snap.title, lang: snap.lang, tags: snap.tags || [], code: snap.code }); }
  return { name: cloud.profile?.display_name || "我的模板库", sections: (sections || []).map(sec => ({ id: sec.id, name: sec.name, color: sec.color, position: sec.position, pages: (templates || []).filter(page => page.section_id === sec.id).map(page => ({ id: page.id, title: page.title, lang: page.lang, tags: page.tags || [], code: page.code, updated: Date.parse(page.updated_at), snapshots: versions.get(page.id) || [] })) })) };
}
export async function createSection(value) { const { data, error } = await supabase.from("template_sections").insert({ user_id: cloud.user.id, ...value }).select().single(); fail(error); return data; }
export async function updateSection(id, value) { const { data, error } = await supabase.from("template_sections").update(value).eq("id", id).eq("user_id", cloud.user.id).select().maybeSingle(); fail(error); if (!data) { await refreshProfile(); throw new Error(cloud.profile?.banned_at ? `账号已封禁：${cloud.profile.ban_reason || "分区名称违规"}` : "分区未更新"); } }
export async function deleteSection(id) { const { error } = await supabase.from("template_sections").delete().eq("id", id); fail(error); }
export async function createTemplate(value) { const { data, error } = await supabase.from("templates").insert({ user_id: cloud.user.id, ...value }).select().single(); fail(error); return data; }
export async function saveTemplate(id, value) {
  const { error } = await supabase.from("templates").update({ title: value.title, lang: value.lang, tags: value.tags, code: value.code, updated_at: new Date().toISOString() }).eq("id", id).eq("user_id", cloud.user.id); fail(error);
  const { data: snap, error: snapError } = await supabase.from("template_snapshots").insert({ template_id: id, user_id: cloud.user.id, title: value.title, lang: value.lang, tags: value.tags, code: value.code }).select().single(); fail(snapError); return snap;
}
export async function deleteTemplate(id) { const { error } = await supabase.from("templates").delete().eq("id", id); fail(error); }

export async function fetchPlan() { const { data, error } = await supabase.from("plans").select("*").eq("user_id", cloud.user.id).maybeSingle(); fail(error); return data; }
export async function savePlan(data) {
  const existing = await fetchPlan();
  const query = existing ? supabase.from("plans").update({ data, updated_at: new Date().toISOString() }).eq("id", existing.id).select().maybeSingle() : supabase.from("plans").insert({ user_id: cloud.user.id, data }).select().maybeSingle();
  const { data: saved, error } = await query; fail(error); if (!saved) { await refreshProfile(); throw new Error(cloud.profile?.banned_at ? `账号已封禁：${cloud.profile.ban_reason || "计划内容违规"}` : "计划未保存，可能超过账号配额"); }
}

export async function doDailyCheckin() { const { data, error } = await supabase.rpc("daily_checkin"); fail(error); return data; }
export async function enforceTextPolicy(input, source) { const { data, error } = await supabase.rpc("enforce_text_policy", { input_text: input, source_name: source }); fail(error); return data === true; }
export async function fetchCheckins() { const { data, error } = await supabase.from("daily_checkins").select("*").eq("user_id", cloud.user.id).order("checkin_date", { ascending: false }).limit(120); fail(error); return data || []; }
export async function fetchLeaderboard(search = "") {
  let query = supabase.from("public_profile_stats").select("*").order("score", { ascending: false }).order("checkin_count", { ascending: false }).limit(100);
  const term = searchTerm(search); if (term) query = query.or(`display_name.ilike.%${term}%,handle.ilike.%${term.replace(/^@/,"")}%`);
  const { data, error } = await query; fail(error); return data || [];
}
export async function fetchPublicProfile(idOrHandle) {
  let query = supabase.from("public_profile_stats").select("*");
  query = /^[0-9a-f-]{36}$/i.test(idOrHandle) ? query.eq("id", idOrHandle) : query.eq("handle", idOrHandle.replace(/^@/, "").toLowerCase());
  const { data, error } = await query.maybeSingle(); fail(error); return data;
}
export async function fetchProfileSocial(targetId, limit = 60) {
  const capped = Math.min(Math.max(Number(limit) || 60, 1), 100);
  const [{ data: followingRows, error: followingError }, { data: followerRows, error: followerError }] = await Promise.all([
    supabase.from("user_follows").select("following_id,created_at").eq("follower_id", targetId).order("created_at", { ascending: false }).limit(capped),
    supabase.from("user_follows").select("follower_id,created_at").eq("following_id", targetId).order("created_at", { ascending: false }).limit(capped)
  ]);
  fail(followingError); fail(followerError);
  const followingIds = (followingRows || []).map(row => row.following_id);
  const followerIds = (followerRows || []).map(row => row.follower_id);
  const profiles = await profilesByIds([...followingIds, ...followerIds]);
  const shape = (id, createdAt) => {
    const profile = profiles.get(id);
    return profile ? { ...profile, followed_at: createdAt } : null;
  };
  return {
    following: (followingRows || []).map(row => shape(row.following_id, row.created_at)).filter(Boolean),
    followers: (followerRows || []).map(row => shape(row.follower_id, row.created_at)).filter(Boolean)
  };
}

export async function fetchAdminUsers(search = "") {
  const { data, error } = await supabase.rpc("admin_list_users", { search_query: searchTerm(search) }); fail(error); return data || [];
}
export async function fetchAvatarRequests() {
  const { data, error } = await supabase.from("avatar_requests").select("id,user_id,object_path,avatar_url,status,created_at").eq("status", "pending").order("created_at").limit(100); fail(error);
  const profiles = await profilesByIds((data || []).map(v => v.user_id));
  return (data || []).map(v => ({ ...v, profile: profiles.get(v.user_id) || null }));
}
export async function reviewAvatarRequest(id, approved, note = "") {
  const { data: path, error } = await supabase.rpc("review_avatar_request", { request_id: id, is_approved: approved, note }); fail(error);
  if (!approved && path) await supabase.storage.from("avatars").remove([path]);
}
export async function fetchBannedUsers() { const { data, error } = await supabase.rpc("owner_list_banned_users", { limit_count: 200 }); fail(error); return data || []; }
const adminTables = new Set(["posts","post_comments","station_comments","plans","templates"]);
export async function fetchAdminContent(table) { if (!adminTables.has(table)) throw new Error("不允许访问这个数据表"); const { data, error } = await supabase.from(table).select("*").order(table === "plans" ? "updated_at" : "created_at", { ascending: false }).limit(100); fail(error); return data || []; }
export async function deleteAdminContent(table, id) { if (!adminTables.has(table)) throw new Error("不允许删除这个数据表"); const { error } = await supabase.from(table).delete().eq("id", id); fail(error); }
export async function banUser(id, reason) { const { error } = await supabase.rpc("admin_ban_user", { target_id: id, reason }); fail(error); }
export async function unbanUser(id) { const { error } = await supabase.rpc("owner_unban_user", { target_id: id }); fail(error); }
export async function setAdmin(id, enabled) { const { error } = await supabase.rpc("owner_set_admin", { target_id: id, enabled }); fail(error); }
export async function fetchModerationEvents() { const { data, error } = await supabase.rpc("get_moderation_events", { limit_count: 100 }); fail(error); return data || []; }
