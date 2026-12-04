(() => {
  const cfg = window.TFC_SUPABASE_CONFIG || {};
  const configured = /^https:\/\/.+\.supabase\.co$/.test(cfg.url || "") && !!cfg.anonKey && !String(cfg.anonKey).includes("YOUR_");
  let client = null;
  if (configured && window.supabase?.createClient) client = window.supabase.createClient(cfg.url, cfg.anonKey);

  const mediaCfg = window.TFC_MEDIA_CONFIG || {};
  async function uploadToR2(path, file) {
    const { data: sessionData } = await client.auth.getSession();
    const token = sessionData?.session?.access_token;
    if (!token) throw new Error(UI.t("Phiên đăng nhập không có quyền admin."));
    const resp = await fetch(`${mediaCfg.workerUrl}/upload/${path.split("/").map(encodeURIComponent).join("/")}`, {
      method: "PUT",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": file.type },
      body: file
    });
    if (!resp.ok) throw new Error(UI.msg`Không upload được ảnh lên CDN (HTTP ${resp.status}): ${(await resp.text()).slice(0, 300)}`);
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
        throw new Error(UI.t("Không tạo được URL công khai cho hình cầu thủ."));
      }
      return { path, photoUrl };
  }

  async function hydratePlayerPhotos(players, awards) {
    // Season roster rows may already contain photo_url but omit photo_path.
    // OBS export keeps photo_path so its local PowerShell downloader can build
    // a public CDN URL when photo_url is missing, without browser CORS or Worker access.
    const needsLookup = [...players, ...awards].filter(row =>
      row.player_id && (!row.photo_url || !row.photo_path)
    );
    const ids = [...new Set(needsLookup.map(row => row.player_id))];
    if (!ids.length) return;
    // Existing RLS permits published roster photos and admin reads.
    try {
      const {data, error} = await client
        .from("players")
        .select("id, photo_url, photo_path")
        .in("id", ids);
      if (error) throw error;
      const profiles = new Map((data || []).map(row => [String(row.id), row]));
      for (const row of needsLookup) {
        const profile = profiles.get(String(row.player_id));
        if (!profile) continue;
        if (!row.photo_url && profile.photo_url) row.photo_url = profile.photo_url;
        if (!row.photo_path && profile.photo_path) row.photo_path = profile.photo_path;
      }
    } catch (error) {
      console.warn("Could not refresh player photo URLs/paths:", error);
    }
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
  // Auto-translation is deliberately an admin-only write operation. The public
  // viewer only consumes the persisted JSONB columns via the existing RLS.
  const L = window.TFCContent;
  const seasonTextFields = ["title", "description", "cancellation_reason", "venue_name", "venue_address"];
  const mediaTextFields = ["caption", "alt_text"];
  const warning = () => L.lang() === "en" ? "Original saved; translation pending. Retry from Admin." : "Đã lưu bản gốc; bản dịch đang chờ. Hãy thử lại trong Admin.";
  async function requestTranslation(source, items) {
    const {data:sessionData, error:sessionError} = await client.auth.getSession();
    const token = sessionData?.session?.access_token;
    if (sessionError || !token) throw new Error("Admin session required");
    const response = await fetch(`${cfg.url}/functions/v1/translate-content`, {
      method:"POST", headers:{"Content-Type":"application/json", apikey:cfg.anonKey, Authorization:`Bearer ${token}`},
      body:JSON.stringify({source,items}), signal:AbortSignal.timeout(120000)
    });
    if (!response.ok) {
      const detail = await response.json().catch(() => null);
      throw new Error(`Translation HTTP ${response.status}: ${typeof detail?.error === "string" ? detail.error : "Request failed"}`);
    }
    const body = await response.json();
    if (!body.translations || items.some(i=>typeof body.translations[i.field]!=="string" || !body.translations[i.field].trim())) throw new Error("Invalid translation response");
    return body.translations;
  }
  async function prepareTranslations(row, fields, sourceLanguages={}) {
    const next = {...(row.translations || {})};
    const jobs = {vi:[],en:[]};
    for (const field of fields) {
      const source = String(row[field] ?? "");
      if (!source.trim() || (field === "title" && /^(Mùa|Season)\s+\d+$/i.test(source))) {delete next[field];continue;}
      const old = L.entry(row,field);
      const sourceLang = sourceLanguages[field] || old?.source_lang || "vi";
      if (old?.status === "ready" && old.source_lang === sourceLang && typeof old.translated === "string" && old.translated.trim()) continue;
      // Keep the previous successful translation for audit, but never display it
      // as current if the source changed. Pending entries display the source.
      next[field] = {source,source_lang:sourceLang,status:"pending", ...(next[field]?.status==="ready" ? {previous: {source:next[field].source, translated:next[field].translated, source_lang:next[field].source_lang}} : next[field]?.previous ? {previous:next[field].previous}: {})};
      jobs[sourceLang].push({field,text:source});
    }
    let pending = false;
    for (const source of ["vi","en"]) {
      if (!jobs[source].length) continue;
      try {
        const result = await requestTranslation(source,jobs[source]);
        for (const item of jobs[source]) next[item.field] = {source:item.text,source_lang:source,status:"ready",translated:result[item.field]};
      } catch (error) { pending=true; console.warn("Translation pending:",error.message); }
    }
    return {translations:next,pending};
  }
  async function translateRow(table, row, fields, sourceLanguages={}) {
    const result = await prepareTranslations(row, fields, sourceLanguages);
    // Guard against concurrent edits: a stale translation must not overwrite a
    // newer version. Existing source values, IDs and match data are untouched; normal DB triggers may update timestamps.
    if (JSON.stringify(result.translations) !== JSON.stringify(row.translations || {})) {
      let query = client.from(table).update({translations:result.translations}).eq("id",row.id);
      for (const field of fields) query = row[field] == null ? query.is(field,null) : query.eq(field,row[field]);
      // Also compare the old JSON to avoid overwriting another admin's translation.
      query = query.eq("translations",JSON.stringify(row.translations || {}));
      const {data,error} = await query.select("id").maybeSingle();
      if (error || !data) throw error || new Error("Content changed; retry translation");
    }
    return result;
  }
  async function readRulesRow() {
    const {data,error} = await client.from("site_content").select("*").eq("content_key","rules").maybeSingle();
    if (error) throw error;
    if (!data) return null;
    if (data.content_markdown == null && data.content_html && window.TurndownService) {
      data.content_markdown = new window.TurndownService({headingStyle:"atx",bulletListMarker:"-",codeBlockStyle:"fenced"}).turndown(data.content_html);
    }
    return data;
  }
  window.TFC = {
    client,
    configured,
    usernameToEmail,
    isAdmin,
    async signIn(username, password) {
      if (!client) throw new Error(UI.t("Chưa kết nối database. Hãy hoàn tất cấu hình Supabase trước."));
      const { error } = await client.auth.signInWithPassword({ email: usernameToEmail(username), password });
      if (error) throw error;
      if (!(await isAdmin())) {
        await client.auth.signOut();
        throw new Error(UI.t("Tài khoản này chưa được cấp quyền admin."));
      }
    },
    async signOut() {
      if (!client) return;
      const { error } = await client.auth.signOut();
      if (error) throw error;
    },
    async loadRulesDocument() {
      if (!client) return null;
      return readRulesRow();
    },
    async loadRules(locale=L.lang()) {
      if (!client) return null;
      const row = await readRulesRow();
      if (!row) return null;
      if (row.content_markdown != null && window.marked?.parse) return window.marked.parse(L.read(row,"content_markdown",locale).text);
      return row.content_html ?? null;
    },
    async loadRulesMarkdown(locale=L.lang()) {
      if (!client) throw new Error(UI.t("Chưa kết nối database."));
      const row = await readRulesRow();
      return row?.content_markdown == null ? null : L.read(row,"content_markdown",locale).text;
    },
    async saveRulesMarkdown(markdown, sourceLang=L.lang()) {
      if (!client) throw new Error(UI.t("Chưa kết nối database."));
      if (!(await isAdmin())) throw new Error(UI.t("Phiên đăng nhập không có quyền admin."));
      if (!window.marked?.parse || !window.DOMPurify) throw new Error("Markdown renderer unavailable");
      const old = await readRulesRow();
      const original = String(markdown ?? "");
      if (!["vi","en"].includes(sourceLang)) throw new Error("Invalid language");
      const existing = old && L.entry(old,"content_markdown");
      // An unchanged edit of either language must not reverse-translate or
      // overwrite the original. A pending translation can be retried.
      if (existing?.status === "ready" && L.read(old,"content_markdown",sourceLang).text === original) return {pending:false};
      const row = {...old, content_markdown:original};
      const result = await prepareTranslations(row,["content_markdown"],{content_markdown:sourceLang});
      const payload = {content_key:"rules",content_markdown:original,content_html:DOMPurify.sanitize(marked.parse(original)),translations:result.translations,updated_at:new Date().toISOString()};
      let query;
      if (old) query=client.from("site_content").update(payload).eq("content_key","rules").eq("updated_at",old.updated_at).select("content_key").maybeSingle();
      else query=client.from("site_content").insert(payload).select("content_key").single();
      const {data,error}=await query;
      if (error || !data) throw error || new Error("Rules changed; reload before saving");
      return result;
    },
    async translateExistingContent(onProgress=()=>{}) {
      if (!(await isAdmin())) throw new Error("Admin access required");
      let processed=0, pending=0;
      const report = result=>{processed++;if(result.pending)pending++;onProgress({processed,pending});};
      const rules = await readRulesRow();
      if (rules?.content_markdown != null) {
        try {report(await this.saveRulesMarkdown(rules.content_markdown,L.entry(rules,"content_markdown")?.source_lang || "vi"));}
        catch(error){console.warn(error.message);report({pending:true});}
      }
      const [{data:seasonRows,error:seasonError},{data:mediaRows,error:mediaError}]=await Promise.all([client.from("seasons").select("*"),client.from("season_media").select("*")]);
      if (seasonError || mediaError) throw seasonError || mediaError;
      const publicSeasons=(seasonRows||[]).filter(s=>s.is_published || ["completed","cancelled","ongoing"].includes(s.status));
      const publicMediaIds=new Set(publicSeasons.filter(s=>s.is_published || ["completed","ongoing"].includes(s.status)).map(s=>s.id));
      for (const [table,rows,fields] of [["seasons",publicSeasons,seasonTextFields],["season_media",(mediaRows||[]).filter(m=>publicMediaIds.has(m.season_id)),mediaTextFields]]) {
        for (const row of rows) {
          if (!fields.some(f=>String(row[f]??"").trim() && !(f==="title" && /^(Mùa|Season)\s+\d+$/i.test(row[f])))) continue;
          try {report(await translateRow(table,row,fields));}
          catch(error){console.warn(error.message);report({pending:true});}
        }
      }
      return {processed,pending};
    },
    async translateSeasonAfterSave(id, sourceLang, changedFields) {
      // Called only AFTER the core RPC has succeeded. Never throw into the
      // season-save rollback/asset-cleanup path if translation is unavailable.
      try {
        const {data:row,error}=await client.from("seasons").select("*").eq("id",id).single();
        if (error) throw error;
        const langs=Object.fromEntries(changedFields.map(field=>[field,sourceLang]));
        return await translateRow("seasons",row,seasonTextFields,langs);
      } catch(error){console.warn("Season translation pending:",error.message);return {pending:true};}
    },
    translationWarning:warning,
    async listPlayers() {
      if (!client) throw new Error(UI.t("Chưa kết nối database."));
      if (!(await isAdmin())) throw new Error(UI.t("Phiên đăng nhập không có quyền admin."));
      const { data, error } = await client
        .from("players")
        .select("id, display_name, photo_url, photo_path, created_at")
        .order("display_name", { ascending: true });
      if (error) throw error;
      return data || [];
    },
    async createPlayer(displayName, imageFile) {
      if (!client) throw new Error(UI.t("Chưa kết nối database."));
      if (!(await isAdmin())) throw new Error(UI.t("Phiên đăng nhập không có quyền admin."));

      const name = String(displayName || "").replace(/\s+/g, " ").trim();
      if (name.length < 2 || name.length > 60) {
        throw new Error(UI.t("Tên cầu thủ phải từ 2 đến 60 ký tự."));
      }
      if (!/^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N}\s.,'’\-_/()&+#]{1,59}$/u.test(name)) {
        throw new Error(UI.t("Tên có thể gồm chữ cái, số, dấu cách, dấu chấm, gạch nối và một số ký tự thông dụng."));
      }
      
      const allowedTypes = ["image/jpeg", "image/png", "image/webp", "image/gif"];
      if (imageFile && !allowedTypes.includes(imageFile.type)) {
        throw new Error(UI.t("Chỉ chấp nhận JPG, PNG, WEBP hoặc GIF."));
      }
      if (imageFile && (imageFile.size <= 0 || imageFile.size > 10 * 1024 * 1024)) {
        throw new Error(UI.t("Hình phải lớn hơn 0 byte và không vượt quá 10 MB."));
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
        throw new Error(UI.msg`Cầu thủ "${name}" đã tồn tại trong database.`);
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
          throw new Error(UI.msg`Cầu thủ "${name}" đã tồn tại trong database (trùng tên).`);
        }
        throw error;
      }
      return data;
    },
    async updatePlayerPhoto(playerId, imageFile) {
      if (!client || !(await isAdmin())) throw new Error(UI.t("Phiên đăng nhập không có quyền admin."));
      if (!imageFile || !["image/jpeg","image/png","image/webp","image/gif"].includes(imageFile.type) || imageFile.size <= 0 || imageFile.size > 10 * 1024 * 1024) throw new Error(UI.t("Chọn JPG, PNG, WEBP hoặc GIF, tối đa 10 MB."));
      const player = (await this.listPlayers()).find(item => item.id === playerId);
      if (!player) throw new Error(UI.t("Không tìm thấy cầu thủ."));
      if (player.photo_url) throw new Error(UI.t("Cầu thủ đã có ảnh."));
      const { path, photoUrl } = await uploadPlayerImage(player.display_name, imageFile);
      const { data, error } = await client.from("players").update({photo_url:photoUrl, photo_path:path, updated_at:new Date().toISOString()}).eq("id",playerId).eq("photo_url", "").select("id, display_name, photo_url, photo_path, created_at").single();
      if (error) { await deleteFromR2([path]).catch(console.warn); throw error; }
      // Old objects are kept: historical records may still reference them.
      return data;
    },
    // Public Viewer APIs. RLS exposes the season directory plus completed/live
    // season records; unlike the Admin bundle loader, these reads need no admin auth.
    async listViewerSeasons() {
      if (!client) throw new Error(UI.t("Chưa kết nối database."));
      const { data, error } = await client
        .from("seasons")
        .select("*")
        .order("season_number", { ascending: true });
      if (error) throw error;
      return data || [];
    },
    async getPublicSeasonBundle(seasonId) {
      if (!client) throw new Error(UI.t("Chưa kết nối database."));
      if (!seasonId) throw new Error(UI.t("Thiếu mùa giải cần tải."));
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
      if (!requests[0].data) throw new Error(UI.t("Mùa giải không tồn tại hoặc chưa được công khai."));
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
          player_name: (requests[2].data || []).find(player => player.player_id === goal.player_id)?.player_name || UI.t("Cầu thủ"),
          player_photo_url: (requests[2].data || []).find(player => player.player_id === goal.player_id)?.photo_url || null
        }))
      };
    },
    async getPublicPlayerProfiles() {
      if (!client) throw new Error(UI.t("Chưa kết nối database."));
      const requests = await Promise.all([
        client.from("players").select("id, display_name, photo_url").order("display_name", { ascending: true }),
        client.from("seasons").select("id, season_number, title, status, translations").order("season_number", { ascending: true }),
        client.from("season_players").select("season_id, player_id, team_id, player_name"),
        client.from("season_awards").select("season_id, award_type, player_id, recipient_name, team_id").order("sort_order", { ascending: true }),
        client.from("season_teams").select("id, season_id, team_name"),
        client.from("season_match_goals").select("season_id, match_id, team_id, player_id"),
        client.from("season_player_goal_totals").select("season_id, player_id, goals_scored"),
        client.from("season_matches").select("id, season_id, home_team_id, away_team_id, home_score, away_score")
      ]);
      const failed = requests.find(result => result.error);
      if (failed) throw failed.error;

      const [players, seasons, seasonPlayers, awards, teams, goalEvents, manualGoals, matches] = requests.map(result => result.data || []);
      const seasonById = new Map(seasons.map(season => [season.id, season]));

      // Cross-check live scoreboards against the scorer events used for player totals.
      // The live admin RPC writes one scorer event and increments the matching score
      // atomically; any mismatch indicates data was edited outside that workflow.
      const matchTeamGoalCounts = new Map();
      for (const goal of goalEvents) {
        const key = `${goal.match_id}:${goal.team_id}`;
        matchTeamGoalCounts.set(key, (matchTeamGoalCounts.get(key) || 0) + 1);
      }
      const liveScoreMismatches = [];
      for (const match of matches) {
        if (seasonById.get(match.season_id)?.status !== "ongoing") continue;
        for (const [side, teamId, score] of [
          ["home", match.home_team_id, match.home_score],
          ["away", match.away_team_id, match.away_score]
        ]) {
          const recordedGoals = matchTeamGoalCounts.get(`${match.id}:${teamId}`) || 0;
          const displayedScore = Number(score ?? 0);
          if (recordedGoals !== displayedScore) {
            liveScoreMismatches.push({
              match_id: match.id, side, scoreboard: displayedScore, scorer_events: recordedGoals
            });
          }
        }
      }
      if (liveScoreMismatches.length) {
        console.warn("[Player profiles] Live score/scorer mismatch. Player goal totals use recorded scorer events.", liveScoreMismatches);
      }
      const teamById = new Map(teams.map(team => [team.id, team]));
      const normalize = value => String(value || "").toLowerCase().replace(/\s+/g, " ").trim();
      const playerByName = new Map(players.map(player => [normalize(player.display_name), player]));
      const playerRows = new Map(players.map(player => [player.id, {
        ...player, appearances: new Map(), awardRows: [], championSeasons: new Map(), eventGoals: new Map(), manualGoals: new Map()
      }]));

      for (const row of seasonPlayers) {
        const profile = (row.player_id && playerRows.get(row.player_id)) || playerByName.get(normalize(row.player_name));
        if (!profile) continue;
        const season = seasonById.get(row.season_id);
        if (!season) continue;
        profile.appearances.set(row.season_id, { season, team_id: row.team_id });
      }

      for (const row of goalEvents) {
        if (!row.player_id || !playerRows.has(row.player_id)) continue;
        const profile = playerRows.get(row.player_id);
        const season = seasonById.get(row.season_id);
        if (season && !profile.appearances.has(row.season_id)) profile.appearances.set(row.season_id, { season, team_id: null });
        profile.eventGoals.set(row.season_id, (profile.eventGoals.get(row.season_id) || 0) + 1);
      }

      for (const row of manualGoals) {
        if (!row.player_id || !playerRows.has(row.player_id)) continue;
        const profile = playerRows.get(row.player_id);
        const season = seasonById.get(row.season_id);
        if (season && !profile.appearances.has(row.season_id)) profile.appearances.set(row.season_id, { season, team_id: null });
        profile.manualGoals.set(row.season_id, Math.max(0, Number(row.goals_scored) || 0));
      }

      for (const award of awards) {
        const season = seasonById.get(award.season_id);
        if (!season) continue;
        if (award.award_type === "champion") {
          const winningTeam = teamById.get(award.team_id) ||
            teams.find(team => team.season_id === award.season_id && normalize(team.team_name) === normalize(award.recipient_name));
          if (!winningTeam) continue;
          for (const profile of playerRows.values()) {
            const appearance = profile.appearances.get(award.season_id);
            if (appearance?.team_id === winningTeam.id) profile.championSeasons.set(award.season_id, season);
          }
          continue;
        }
        const player = (award.player_id && playerRows.get(award.player_id)) || playerByName.get(normalize(award.recipient_name));
        if (player) {
          if (!player.appearances.has(award.season_id)) player.appearances.set(award.season_id, { season, team_id: null });
          player.awardRows.push({ season_id: award.season_id, season, award_type: award.award_type });
        }
      }

      const awardLabels = {
        top_scorer: UI.t("Vua phá lưới"),
        best_player: UI.t("Cầu thủ xuất sắc nhất"),
        best_goalkeeper: UI.t("Thủ môn xuất sắc nhất")
      };
      return [...playerRows.values()].map(profile => {
        let totalGoals = 0;
        for (const seasonId of profile.appearances.keys()) {
          const eventCount = profile.eventGoals.get(seasonId) || 0;
          totalGoals += Math.max(eventCount, profile.manualGoals.get(seasonId) || 0);
        }
        return {
          id: profile.id,
          display_name: profile.display_name,
          photo_url: profile.photo_url || "",
          season_count: profile.appearances.size,
          total_goals: totalGoals,
          seasons: [...profile.appearances.values()].map(item => ({
            id: item.season.id, season_number: item.season.season_number,
            title: item.season.title, status: item.season.status, translations: item.season.translations
          })).sort((a,b) => a.season_number - b.season_number),
          awards: profile.awardRows.map(item => ({
            season_id: item.season_id, season_number: item.season.season_number,
            season_title: item.season.title, award_type: item.award_type,
            label: awardLabels[item.award_type] || item.award_type
          })).sort((a,b) => a.season_number - b.season_number),
          champion_seasons: [...profile.championSeasons.values()].map(season => ({
            id: season.id, season_number: season.season_number, title: season.title, translations: season.translations
          })).sort((a,b) => a.season_number - b.season_number)
        };
      }).sort((a,b) => a.display_name.localeCompare(b.display_name, "vi"));
    },
    async listSeasons() {
      if (!client) throw new Error(UI.t("Chưa kết nối database."));
      if (!(await isAdmin())) throw new Error(UI.t("Phiên đăng nhập không có quyền admin."));
      const { data, error } = await client
        .from("seasons")
        .select("*")
        .order("season_number", { ascending: true });
      if (error) throw error;
      return data || [];
    },
    async deleteOngoingSeason(seasonId) {
      if (!client) throw new Error(UI.t("Chưa kết nối database."));
      if (!(await isAdmin())) throw new Error(UI.t("Phiên đăng nhập không có quyền admin."));
      if (!seasonId) throw new Error(UI.t("Thiếu mã mùa giải cần xóa."));

      const { data: season, error: seasonError } = await client
        .from("seasons")
        .select("id, title, status")
        .eq("id", seasonId)
        .maybeSingle();
      if (seasonError) throw seasonError;
      if (!season) throw new Error(UI.t("Không tìm thấy mùa giải."));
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
      if (!deleted) throw new Error(UI.t("Mùa giải không còn ở trạng thái đang diễn ra; không thực hiện xóa."));

      // Only season gallery assets are removed; shared player portraits remain.
      if (storagePaths.length) {
        await deleteFromR2(storagePaths);
      }

      return true;
    },
    async getSeasonBundle(seasonId) {
      if (!client) throw new Error(UI.t("Chưa kết nối database."));
      if (!(await isAdmin())) throw new Error(UI.t("Phiên đăng nhập không có quyền admin."));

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
          player_name: goal.players?.display_name || UI.t("Cầu thủ không xác định")
        }))
      };
    },
    async uploadSeasonAsset(file, folder) {
      if (!client) throw new Error(UI.t("Chưa kết nối database."));
      if (!(await isAdmin())) throw new Error(UI.t("Phiên đăng nhập không có quyền admin."));
      const allowedTypes = ["image/jpeg", "image/png", "image/webp", "image/gif"];
      if (!file || !allowedTypes.includes(file.type)) {
        throw new Error(UI.t("File ảnh không hợp lệ. Chỉ nhận JPG, PNG, WEBP hoặc GIF."));
      }
      if (file.size <= 0 || file.size > 10 * 1024 * 1024) {
        throw new Error(UI.t("Mỗi hình phải lớn hơn 0 byte và không vượt quá 10 MB."));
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
      if (!client) throw new Error(UI.t("Chưa kết nối database."));
      if (!(await isAdmin())) throw new Error(UI.t("Phiên đăng nhập không có quyền admin."));
      const { data, error } = await client.rpc("admin_save_season", { p_payload: payload });
      if (error) throw error;
      return data;
    },
    async saveTeamDraft(payload) {
      if (!client) throw new Error(UI.t("Chưa kết nối database."));
      if (!(await isAdmin())) throw new Error(UI.t("Phiên đăng nhập không có quyền admin."));
      const { data, error } = await client.rpc("admin_save_team_draft", { p_payload: payload });
      if (error) throw error;
      return data;
    },
    async setNewSeasonStatus(seasonId, status) {
      if (!client) throw new Error(UI.t("Chưa kết nối database."));
      if (!(await isAdmin())) throw new Error(UI.t("Phiên đăng nhập không có quyền admin."));
      const { error } = await client.rpc("admin_set_new_season_status", {
        p_season_id: seasonId,
        p_status: status
      });
      if (error) throw error;
    },
    async updateSeasonLivestream(seasonId, url) {
      if (!client) throw new Error(UI.t("Chưa kết nối database."));
      if (!(await isAdmin())) throw new Error(UI.t("Phiên đăng nhập không có quyền admin."));
      const { error } = await client.rpc("admin_update_season_livestream", {
        p_season_id: seasonId,
        p_url: url || ""
      });
      if (error) throw error;
    },
    async addMatchGoal(matchId, teamId, playerId) {
      if (!client) throw new Error(UI.t("Chưa kết nối database."));
      if (!(await isAdmin())) throw new Error(UI.t("Phiên đăng nhập không có quyền admin."));
      const { error } = await client.rpc("admin_add_match_goal", {
        p_match_id: matchId,
        p_team_id: teamId,
        p_player_id: playerId
      });
      if (error) throw error;
    },
    async removeMatchGoal(goalId) {
      if (!client) throw new Error(UI.t("Chưa kết nối database."));
      if (!(await isAdmin())) throw new Error(UI.t("Phiên đăng nhập không có quyền admin."));
      const { error } = await client.rpc("admin_remove_match_goal", { p_goal_id: goalId });
      if (error) throw error;
    },
    async completeSeasonMatch(matchId, winnerTeamId = null) {
      if (!client) throw new Error(UI.t("Chưa kết nối database."));
      if (!(await isAdmin())) throw new Error(UI.t("Phiên đăng nhập không có quyền admin."));
      const { error } = await client.rpc("admin_complete_season_match", {
        p_match_id: matchId,
        p_winner_team_id: winnerTeamId
      });
      if (error) throw error;
    },
    async finishOngoingSeason(seasonId, bestPlayerId, bestGoalkeeperId) {
      if (!client) throw new Error(UI.t("Chưa kết nối database."));
      if (!(await isAdmin())) throw new Error(UI.t("Phiên đăng nhập không có quyền admin."));
      const { error } = await client.rpc("admin_finish_ongoing_season", {
        p_season_id: seasonId,
        p_best_player_id: bestPlayerId || null,
        p_best_goalkeeper_id: bestGoalkeeperId || null
      });
      if (error) throw error;
    },
    // Kept for compatibility with any older page code.
    async saveRules(html) {
      if (!client) throw new Error(UI.t("Chưa kết nối database."));
      if (!(await isAdmin())) throw new Error(UI.t("Phiên đăng nhập không có quyền admin."));
      const { error } = await client
        .from("site_content")
        .upsert({ content_key: "rules", content_html: html, updated_at: new Date().toISOString() }, { onConflict: "content_key" });
      if (error) throw error;
    }
  };
})();
