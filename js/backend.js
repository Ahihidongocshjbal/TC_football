(() => {
  const cfg = window.TFC_SUPABASE_CONFIG || {};
  const configured = /^https:\/\/.+\.supabase\.co$/.test(cfg.url || "") && !!cfg.anonKey && !String(cfg.anonKey).includes("YOUR_");
  let client = null;
  if (configured && window.supabase?.createClient) client = window.supabase.createClient(cfg.url, cfg.anonKey);

  const mediaCfg = window.TFC_MEDIA_CONFIG || {};
  async function uploadToR2(path, file) {
    const { data: sessionData } = await client.auth.getSession();
    const token = sessionData?.session?.access_token;
    if (!token) throw new Error("Phiên đăng nhập không có quyền admin.");
    const resp = await fetch(`${mediaCfg.workerUrl}/upload/${path.split("/").map(encodeURIComponent).join("/")}`, {
      method: "PUT",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": file.type },
      body: file
    });
    if (!resp.ok) throw new Error(`Không upload được ảnh lên CDN (HTTP ${resp.status}): ${(await resp.text()).slice(0, 300)}`);
    return resp.json();
  }
  async function deleteFromR2(paths) {
    if (!Array.isArray(paths) || !paths.length) return;
    const { data: sessionData } = await client.auth.getSession();
    const token = sessionData?.session?.access_token;
    if (!token) return;
    const resp = await fetch(`${mediaCfg.workerUrl}/object`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ paths })
    });
    if (!resp.ok) console.warn("Không xóa được ảnh trên CDN:", await resp.text().catch(() => ""));
  }

  async function uploadPlayerImage(name, imageFile) {
      const extensionByType = {
        "image/jpeg": "jpg",
        "image/png": "png",
        "image/webp": "webp",
        "image/gif": "gif"
      };
      const safeName = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
        .replace(/[đĐ]/g, "d").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "player";
      const unique = window.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
      const path = `players/${unique}/${safeName}.${extensionByType[imageFile.type]}`;

      const { url: photoUrl } = await uploadToR2(path, imageFile);
      if (!photoUrl) {
        await deleteFromR2([path]);
        throw new Error("Không tạo được URL công khai cho hình cầu thủ.");
      }
      return { path, photoUrl };
  }

  async function hydratePlayerPhotos(players, awards) {
    const missing = [...players, ...awards].filter(row => !row.photo_url && row.player_id);
    const ids = [...new Set(missing.map(row => row.player_id))];
    if (!ids.length) return;
    // Existing RLS permits published roster photos and admin reads.
    try {
      const {data, error} = await client.from("players").select("id, photo_url").in("id", ids);
      if (error) throw error;
      const photos = new Map((data || []).map(row => [row.id, row.photo_url]));
      for (const row of missing) if (photos.get(row.player_id)) row.photo_url = photos.get(row.player_id);
    } catch (error) { console.warn("Could not refresh player photos", error); }
  }

  // Username is mapped to a non-deliverable internal auth email. The password is
  // verified by Supabase Auth and is never stored in website source code.
  const usernameToEmail = username => `${String(username || "").trim().toLowerCase()}@admin.example.com`;
  async function isAdmin() {
    if (!client) return false;

    // getSession() reads the persisted Supabase session without an extra /auth/v1/user
    // round-trip. The following database request is still verified by Supabase:
    // PostgREST validates the JWT and RLS checks auth.uid() against admin_users.user_id.
    const { data: sessionData, error: sessionError } = await client.auth.getSession();
    const userId = sessionData?.session?.user?.id;
    if (sessionError || !userId) return false;

    const { data, error } = await client
      .from("admin_users")
      .select("user_id")
      .eq("user_id", userId)
      .maybeSingle();

    return !error && !!data;
  }
  window.TFC = {
    client,
    configured,
    usernameToEmail,
    isAdmin,
    async signIn(username, password) {
      if (!client) throw new Error("Chưa kết nối database. Hãy hoàn tất cấu hình Supabase trước.");
      const { error } = await client.auth.signInWithPassword({ email: usernameToEmail(username), password });
      if (error) throw error;
      if (!(await isAdmin())) {
        await client.auth.signOut();
        throw new Error("Tài khoản này chưa được cấp quyền admin.");
      }
    },
    async signOut() {
      if (!client) return;
      const { error } = await client.auth.signOut();
      if (error) throw error;
    },
    async loadRules() {
      if (!client) return null;
      const { data, error } = await client
        .from("site_content")
        .select("content_markdown, content_html")
        .eq("content_key", "rules")
        .maybeSingle();
      if (error) throw error;

      // Markdown is the source of truth. Keep content_html as a compatibility
      // fallback for older saved versions and for browsers without Marked.
      if (data?.content_markdown && window.marked?.parse) {
        return window.marked.parse(data.content_markdown);
      }
      return data?.content_html ?? null;
    },
    async loadRulesMarkdown() {
      if (!client) throw new Error("Chưa kết nối database.");
      const { data, error } = await client
        .from("site_content")
        .select("content_markdown, content_html")
        .eq("content_key", "rules")
        .maybeSingle();
      if (error) throw error;

      if (typeof data?.content_markdown === "string" && data.content_markdown.length) {
        return data.content_markdown;
      }

      // Migrate old WYSIWYG-saved HTML into Markdown in the editor without
      // overwriting the database until the admin explicitly presses Save.
      if (data?.content_html && window.TurndownService) {
        const turndown = new window.TurndownService({
          headingStyle: "atx",
          bulletListMarker: "-",
          codeBlockStyle: "fenced"
        });
        return turndown.turndown(data.content_html);
      }

      return null;
    },
    async saveRulesMarkdown(markdown) {
      if (!client) throw new Error("Chưa kết nối database.");
      if (!(await isAdmin())) throw new Error("Phiên đăng nhập không có quyền admin.");
      if (!window.marked?.parse) throw new Error("Không tải được Markdown renderer. Hãy tải lại trang.");
      const html = window.marked.parse(String(markdown ?? ""));
      const safeHtml = window.DOMPurify ? window.DOMPurify.sanitize(html) : html;
      const { error } = await client
        .from("site_content")
        .upsert({
          content_key: "rules",
          content_markdown: String(markdown ?? ""),
          content_html: safeHtml,
          updated_at: new Date().toISOString()
        }, { onConflict: "content_key" });
      if (error) throw error;
    },
    async listPlayers() {
      if (!client) throw new Error("Chưa kết nối database.");
      if (!(await isAdmin())) throw new Error("Phiên đăng nhập không có quyền admin.");
      const { data, error } = await client
        .from("players")
        .select("id, display_name, photo_url, photo_path, created_at")
        .order("display_name", { ascending: true });
      if (error) throw error;
      return data || [];
    },
    async createPlayer(displayName, imageFile) {
      if (!client) throw new Error("Chưa kết nối database.");
      if (!(await isAdmin())) throw new Error("Phiên đăng nhập không có quyền admin.");

      const name = String(displayName || "").replace(/\s+/g, " ").trim();
      if (name.length < 2 || name.length > 60) {
        throw new Error("Tên cầu thủ phải từ 2 đến 60 ký tự.");
      }
      if (!/^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N}\s.,'’\-_/()&+#]{1,59}$/u.test(name)) {
        throw new Error("Tên có thể gồm chữ cái, số, dấu cách, dấu chấm, gạch nối và một số ký tự thông dụng.");
      }
      
      const allowedTypes = ["image/jpeg", "image/png", "image/webp", "image/gif"];
      if (imageFile && !allowedTypes.includes(imageFile.type)) {
        throw new Error("Chỉ chấp nhận JPG, PNG, WEBP hoặc GIF.");
      }
      if (imageFile && (imageFile.size <= 0 || imageFile.size > 10 * 1024 * 1024)) {
        throw new Error("Hình phải lớn hơn 0 byte và không vượt quá 10 MB.");
      }

      const normalize = value => String(value || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[đĐ]/g, "d")
        .toLowerCase()
        .replace(/\s+/g, " ")
        .trim();

      const existing = await this.listPlayers();
      if (existing.some(player => normalize(player.display_name) === normalize(name))) {
        throw new Error(`Cầu thủ "${name}" đã tồn tại trong database.`);
      }

      let path = "", photoUrl = "";
      if (imageFile) ({ path, photoUrl } = await uploadPlayerImage(name, imageFile));

      const { data, error } = await client
        .from("players")
        .insert({
          display_name: name,
          photo_url: photoUrl,
          photo_path: path
        })
        .select("id, display_name, photo_url, photo_path, created_at")
        .single();

      if (error) {
        if (path) await deleteFromR2([path]).catch(console.warn);
        if (error.code === "23505") {
          throw new Error(`Cầu thủ "${name}" đã tồn tại trong database (trùng tên).`);
        }
        throw error;
      }
      return data;
    },
    async updatePlayerPhoto(playerId, imageFile) {
      if (!client || !(await isAdmin())) throw new Error("Phiên đăng nhập không có quyền admin.");
      if (!imageFile || !["image/jpeg","image/png","image/webp","image/gif"].includes(imageFile.type) || imageFile.size <= 0 || imageFile.size > 10 * 1024 * 1024) throw new Error("Chọn JPG, PNG, WEBP hoặc GIF, tối đa 10 MB.");
      const player = (await this.listPlayers()).find(item => item.id === playerId);
      if (!player) throw new Error("Không tìm thấy cầu thủ.");
      if (player.photo_url) throw new Error("Cầu thủ đã có ảnh.");
      const { path, photoUrl } = await uploadPlayerImage(player.display_name, imageFile);
      const { data, error } = await client.from("players").update({photo_url:photoUrl, photo_path:path, updated_at:new Date().toISOString()}).eq("id",playerId).eq("photo_url", "").select("id, display_name, photo_url, photo_path, created_at").single();
      if (error) { await deleteFromR2([path]).catch(console.warn); throw error; }
      // Old objects are kept: historical records may still reference them.
      return data;
    },
    // Public Viewer APIs. RLS exposes the season directory plus completed/live
    // season records; unlike the Admin bundle loader, these reads need no admin auth.
    async listViewerSeasons() {
      if (!client) throw new Error("Chưa kết nối database.");
      const { data, error } = await client
        .from("seasons")
        .select("*")
        .order("season_number", { ascending: true });
      if (error) throw error;
      return data || [];
    },
    async getPublicSeasonBundle(seasonId) {
      if (!client) throw new Error("Chưa kết nối database.");
      if (!seasonId) throw new Error("Thiếu mùa giải cần tải.");
      const requests = await Promise.all([
        client.from("seasons").select("*").eq("id", seasonId).maybeSingle(),
        client.from("season_teams").select("*").eq("season_id", seasonId).order("sort_order", { ascending: true }),
        client.from("season_players").select("*").eq("season_id", seasonId).order("sort_order", { ascending: true }),
        client.from("season_standings").select("*").eq("season_id", seasonId).order("rank_position", { ascending: true, nullsFirst: false }).order("sort_order", { ascending: true }),
        client.from("season_matches").select("*").eq("season_id", seasonId).order("sort_order", { ascending: true }).order("match_number", { ascending: true, nullsFirst: false }),
        client.from("season_awards").select("*").eq("season_id", seasonId).order("sort_order", { ascending: true }),
        client.from("season_media").select("*").eq("season_id", seasonId).order("sort_order", { ascending: true }),
        client.from("season_match_goals").select("*").eq("season_id", seasonId).order("created_at", { ascending: true })
      ]);
      const failed = requests.find(result => result.error);
      if (failed) throw failed.error;
      if (!requests[0].data) throw new Error("Mùa giải không tồn tại hoặc chưa được công khai.");
      await hydratePlayerPhotos(requests[2].data || [], requests[5].data || []);
      return {
        season: requests[0].data,
        teams: requests[1].data || [],
        players: requests[2].data || [],
        standings: requests[3].data || [],
        matches: requests[4].data || [],
        awards: requests[5].data || [],
        media: requests[6].data || [],
        goals: (requests[7].data || []).map(goal => ({
          ...goal,
          player_name: (requests[2].data || []).find(player => player.player_id === goal.player_id)?.player_name || "Cầu thủ",
          player_photo_url: (requests[2].data || []).find(player => player.player_id === goal.player_id)?.photo_url || null
        }))
      };
    },
    async listSeasons() {
      if (!client) throw new Error("Chưa kết nối database.");
      if (!(await isAdmin())) throw new Error("Phiên đăng nhập không có quyền admin.");
      const { data, error } = await client
        .from("seasons")
        .select("*")
        .order("season_number", { ascending: true });
      if (error) throw error;
      return data || [];
    },
    async deleteOngoingSeason(seasonId) {
      if (!client) throw new Error("Chưa kết nối database.");
      if (!(await isAdmin())) throw new Error("Phiên đăng nhập không có quyền admin.");
      if (!seasonId) throw new Error("Thiếu mã mùa giải cần xóa.");

      const { data: season, error: seasonError } = await client
        .from("seasons")
        .select("id, title, status")
        .eq("id", seasonId)
        .maybeSingle();
      if (seasonError) throw seasonError;
      if (!season) throw new Error("Không tìm thấy mùa giải.");
      if (season.status !== "ongoing") {
        throw new Error("Chỉ được xóa mùa giải đang diễn ra.");
      }

      const { data: mediaRows, error: mediaError } = await client
        .from("season_media")
        .select("media_url, thumbnail_url")
        .eq("season_id", seasonId);
      if (mediaError) throw mediaError;

      const storagePrefix = `${mediaCfg.publicBase}/`;
      const storagePaths = [...new Set((mediaRows || [])
        .flatMap(row => [row.media_url, row.thumbnail_url])
        .map(value => {
          if (!value || !value.startsWith(storagePrefix)) return null;
          return decodeURIComponent(value.slice(storagePrefix.length));
        })
        .filter(Boolean))];

      // The existing ON DELETE CASCADE constraints remove all season-owned
      // teams, rosters, standings, matches, goal events, awards and media rows.
      const { data: deleted, error: deleteError } = await client
        .from("seasons")
        .delete()
        .eq("id", seasonId)
        .eq("status", "ongoing")
        .select("id")
        .maybeSingle();
      if (deleteError) throw deleteError;
      if (!deleted) throw new Error("Mùa giải không còn ở trạng thái đang diễn ra; không thực hiện xóa.");

      // Only season gallery assets are removed; shared player portraits remain.
      if (storagePaths.length) {
        await deleteFromR2(storagePaths);
      }

      return true;
    },
    async getSeasonBundle(seasonId) {
      if (!client) throw new Error("Chưa kết nối database.");
      if (!(await isAdmin())) throw new Error("Phiên đăng nhập không có quyền admin.");

      const requests = await Promise.all([
        client.from("seasons").select("*").eq("id", seasonId).single(),
        client.from("season_teams").select("*").eq("season_id", seasonId).order("sort_order"),
        client.from("season_players").select("*").eq("season_id", seasonId).order("sort_order"),
        client.from("season_standings").select("*").eq("season_id", seasonId).order("rank_position"),
        client.from("season_matches").select("*").eq("season_id", seasonId).order("sort_order"),
        client.from("season_awards").select("*").eq("season_id", seasonId).order("sort_order"),
        client.from("season_media").select("*").eq("season_id", seasonId).order("sort_order"),
        client.from("season_match_goals").select("*, players(display_name)").eq("season_id", seasonId).order("created_at")
      ]);
      const failed = requests.find(result => result.error);
      if (failed) throw failed.error;
      await hydratePlayerPhotos(requests[2].data || [], requests[5].data || []);
      return {
        season: requests[0].data,
        teams: requests[1].data || [],
        players: requests[2].data || [],
        standings: requests[3].data || [],
        matches: requests[4].data || [],
        awards: requests[5].data || [],
        media: requests[6].data || [],
        goals: (requests[7].data || []).map(goal => ({
          ...goal,
          player_name: goal.players?.display_name || "Cầu thủ không xác định"
        }))
      };
    },
    async uploadSeasonAsset(file, folder) {
      if (!client) throw new Error("Chưa kết nối database.");
      if (!(await isAdmin())) throw new Error("Phiên đăng nhập không có quyền admin.");
      const allowedTypes = ["image/jpeg", "image/png", "image/webp", "image/gif"];
      if (!file || !allowedTypes.includes(file.type)) {
        throw new Error("File ảnh không hợp lệ. Chỉ nhận JPG, PNG, WEBP hoặc GIF.");
      }
      if (file.size <= 0 || file.size > 10 * 1024 * 1024) {
        throw new Error("Mỗi hình phải lớn hơn 0 byte và không vượt quá 10 MB.");
      }
      const extension = ({ "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" })[file.type];
      const safeFolder = String(folder || "seasons").replace(/[^a-zA-Z0-9/_-]/g, "");
      const unique = window.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
      const path = `${safeFolder}/${unique}.${extension}`;
      const { path: savedPath, url } = await uploadToR2(path, file);
      return { path: savedPath, url };
    },
    async removeSeasonAssets(paths) {
      if (!client || !Array.isArray(paths) || !paths.length) return;
      await deleteFromR2(paths);
    },
    async saveSeason(payload) {
      if (!client) throw new Error("Chưa kết nối database.");
      if (!(await isAdmin())) throw new Error("Phiên đăng nhập không có quyền admin.");
      const { data, error } = await client.rpc("admin_save_season", { p_payload: payload });
      if (error) throw error;
      return data;
    },
    async saveTeamDraft(payload) {
      if (!client) throw new Error("Chưa kết nối database.");
      if (!(await isAdmin())) throw new Error("Phiên đăng nhập không có quyền admin.");
      const { data, error } = await client.rpc("admin_save_team_draft", { p_payload: payload });
      if (error) throw error;
      return data;
    },
    async setNewSeasonStatus(seasonId, status) {
      if (!client) throw new Error("Chưa kết nối database.");
      if (!(await isAdmin())) throw new Error("Phiên đăng nhập không có quyền admin.");
      const { error } = await client.rpc("admin_set_new_season_status", {
        p_season_id: seasonId,
        p_status: status
      });
      if (error) throw error;
    },
    async updateSeasonLivestream(seasonId, url) {
      if (!client) throw new Error("Chưa kết nối database.");
      if (!(await isAdmin())) throw new Error("Phiên đăng nhập không có quyền admin.");
      const { error } = await client.rpc("admin_update_season_livestream", {
        p_season_id: seasonId,
        p_url: url || ""
      });
      if (error) throw error;
    },
    async addMatchGoal(matchId, teamId, playerId) {
      if (!client) throw new Error("Chưa kết nối database.");
      if (!(await isAdmin())) throw new Error("Phiên đăng nhập không có quyền admin.");
      const { error } = await client.rpc("admin_add_match_goal", {
        p_match_id: matchId,
        p_team_id: teamId,
        p_player_id: playerId
      });
      if (error) throw error;
    },
    async removeMatchGoal(goalId) {
      if (!client) throw new Error("Chưa kết nối database.");
      if (!(await isAdmin())) throw new Error("Phiên đăng nhập không có quyền admin.");
      const { error } = await client.rpc("admin_remove_match_goal", { p_goal_id: goalId });
      if (error) throw error;
    },
    async completeSeasonMatch(matchId, winnerTeamId = null) {
      if (!client) throw new Error("Chưa kết nối database.");
      if (!(await isAdmin())) throw new Error("Phiên đăng nhập không có quyền admin.");
      const { error } = await client.rpc("admin_complete_season_match", {
        p_match_id: matchId,
        p_winner_team_id: winnerTeamId
      });
      if (error) throw error;
    },
    async finishOngoingSeason(seasonId, bestPlayerId, bestGoalkeeperId) {
      if (!client) throw new Error("Chưa kết nối database.");
      if (!(await isAdmin())) throw new Error("Phiên đăng nhập không có quyền admin.");
      const { error } = await client.rpc("admin_finish_ongoing_season", {
        p_season_id: seasonId,
        p_best_player_id: bestPlayerId || null,
        p_best_goalkeeper_id: bestGoalkeeperId || null
      });
      if (error) throw error;
    },
    // Kept for compatibility with any older page code.
    async saveRules(html) {
      if (!client) throw new Error("Chưa kết nối database.");
      if (!(await isAdmin())) throw new Error("Phiên đăng nhập không có quyền admin.");
      const { error } = await client
        .from("site_content")
        .upsert({ content_key: "rules", content_html: html, updated_at: new Date().toISOString() }, { onConflict: "content_key" });
      if (error) throw error;
    }
  };
})();
