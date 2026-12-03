/* Truechip Football — OBS export package builder.
   Exports only season teams/rosters, fixtures and the roster portraits needed by OBS. */
(() => {
  const config = () => window.TFC_MEDIA_CONFIG || {};
  const safeName = value => String(value || "season")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "season";

  function extensionFor(blob, url = "") {
    const type = String(blob?.type || "").toLowerCase().split(";")[0];
    const byType = {
      "image/jpeg": "jpg", "image/png": "png",
      "image/webp": "webp", "image/gif": "gif"
    };
    if (byType[type]) return byType[type];
    const match = String(url).split("?")[0].match(/\.([a-z0-9]{2,5})$/i);
    const ext = match?.[1]?.toLowerCase();
    return ["jpg", "jpeg", "png", "webp", "gif"].includes(ext) ? (ext === "jpeg" ? "jpg" : ext) : "jpg";
  }

  function pathFromValue(value) {
    const raw = String(value || "").trim();
    if (!raw) return "";
    let pathname = raw;
    try {
      if (/^https?:\/\//i.test(raw)) pathname = new URL(raw).pathname;
    } catch (_) { return ""; }

    // R2 object keys are stored under players/. Accept both a raw key and a
    // public CDN URL whose path may include a bucket/proxy prefix.
    const marker = pathname.indexOf("/players/");
    if (marker >= 0) pathname = pathname.slice(marker + 1);
    pathname = pathname.replace(/^\/+/, "").split(/[?#]/)[0];
    try { pathname = pathname.split("/").map(part => decodeURIComponent(part)).join("/"); }
    catch (_) {}
    return pathname.startsWith("players/") && !pathname.includes("..") && !pathname.includes("\\")
      ? pathname : "";
  }

  function photoPathFor(player) {
    return pathFromValue(player?.photo_path) || pathFromValue(player?.photo_url);
  }

  function workerBase() {
    const value = String(config().workerUrl || "").replace(/\/+$/, "");
    return value && value !== "YOUR_WORKER_URL" ? value : "";
  }

  async function readWorkerResponse(response, label) {
    if (!response.ok) {
      const body = await response.text().catch(() => "");
      let detail = body;
      try { detail = JSON.parse(body)?.error || body; } catch (_) {}
      throw new Error(`${label} HTTP ${response.status}${detail ? `: ${detail.slice(0, 180)}` : ""}`);
    }
    const blob = await response.blob();
    if (!blob.size) throw new Error(`${label}: CDN trả về file rỗng.`);
    const contentType = String(response.headers.get("Content-Type") || blob.type || "").toLowerCase();
    if (contentType.includes("application/json") || contentType.includes("text/")) {
      const detail = await blob.text().catch(() => "");
      throw new Error(`${label}: phản hồi không phải ảnh${detail ? ` (${detail.slice(0, 120)})` : ""}.`);
    }
    return blob;
  }

  async function fetchPhoto(player) {
    const url = String(player?.photo_url || "").trim();
    const path = photoPathFor(player);
    if (!url && !path) {
      throw new Error("Database không có photo_url hoặc photo_path cho cầu thủ này.");
    }

    const workerUrl = workerBase();
    const encodedPath = path
      ? path.split("/").map(segment => encodeURIComponent(segment)).join("/")
      : "";

    // Prefer the Worker proxy: public R2/CDN URLs often do not send CORS headers,
    // so browser fetch(url) cannot read their bytes even though <img> can display them.
    if (workerUrl && encodedPath) {
      try {
        const response = await fetch(`${workerUrl}/public-player/${encodedPath}`, {
          method: "GET", cache: "no-store"
        });
        const blob = await readWorkerResponse(response, "Worker public-player");
        return { blob, extension: extensionFor(blob, url || path), source: "worker-public" };
      } catch (publicError) {
        // If the current page is in an authenticated admin session, try the
        // protected route as a compatibility fallback.
        try {
          if (!window.TFC?.client) throw publicError;
          const { data, error } = await window.TFC.client.auth.getSession();
          const token = data?.session?.access_token;
          if (error || !token) throw publicError;
          const response = await fetch(`${workerUrl}/download/${encodedPath}`, {
            method: "GET",
            headers: { Authorization: `Bearer ${token}` },
            cache: "no-store"
          });
          const blob = await readWorkerResponse(response, "Worker download");
          return { blob, extension: extensionFor(blob, url || path), source: "worker-admin" };
        } catch (adminError) {
          player._photoProxyError = adminError?.message || publicError?.message || "Worker không tải được ảnh.";
        }
      }
    }

    // Last resort: direct CDN fetch only works if the CDN allows CORS.
    if (url) {
      try {
        const response = await fetch(url, {
          mode: "cors", credentials: "omit", cache: "no-store"
        });
        if (!response.ok) throw new Error(`CDN HTTP ${response.status}`);
        const blob = await response.blob();
        if (!blob.size) throw new Error("CDN trả về file rỗng.");
        const contentType = String(response.headers.get("Content-Type") || blob.type || "").toLowerCase();
        if (contentType.includes("application/json") || contentType.includes("text/")) {
          throw new Error("CDN trả về nội dung không phải ảnh.");
        }
        return { blob, extension: extensionFor(blob, url), source: "direct-cdn" };
      } catch (directError) {
        const proxyDetail = player._photoProxyError ? `; ${player._photoProxyError}` : "";
        throw new Error(`${directError?.message || "Không tải được ảnh CDN"}${proxyDetail}`);
      }
    }

    throw new Error(player._photoProxyError || "Không có URL ảnh hợp lệ.");
  }

  function normalizeExportData(input) {
    const season = input.season || {};
    const teams = (input.teams || []).map((team, index) => ({
      id: String(team.id ?? team.team_id ?? team.key ?? `team-${index + 1}`),
      name: String(team.name ?? team.team_name ?? `Team ${index + 1}`),
      group_name: team.group_name || team.groupName || null,
      players: (team.players || []).map(player => ({
        id: String(player.id ?? player.player_id ?? ""),
        name: String(player.name ?? player.player_name ?? player.display_name ?? ""),
        photo_url: player.photo_url || null,
        photo_path: player.photo_path || null
      }))
    }));

    const teamById = new Map(teams.map(team => [team.id, team]));
    const matches = (input.matches || []).map((match, index) => {
      const homeId = match.home_team_id ?? match.homeKey ?? null;
      const awayId = match.away_team_id ?? match.awayKey ?? null;
      const homeTeam = teamById.get(String(homeId)) || match.homeTeam || null;
      const awayTeam = teamById.get(String(awayId)) || match.awayTeam || null;
      return {
        match_number: Number(match.match_number ?? match.matchNumber ?? index + 1),
        round_name: match.round_name || match.roundName || null,
        stage_type: match.stage_type || match.stageType || null,
        group_name: match.group_name || match.groupName || null,
        round_number: match.round_number ?? match.roundNumber ?? null,
        match_date: match.match_date || null,
        home_team_id: homeId == null ? null : String(homeId),
        home_team: homeTeam?.name || homeTeam?.team_name || match.home_team_name || null,
        home_qualifier: match.home_qualifier || match.homeQualifierCode || match.homeQualifier || null,
        home_qualifier_label: match.homeQualifier || null,
        away_team_id: awayId == null ? null : String(awayId),
        away_team: awayTeam?.name || awayTeam?.team_name || match.away_team_name || null,
        away_qualifier: match.away_qualifier || match.awayQualifierCode || match.awayQualifier || null,
        away_qualifier_label: match.awayQualifier || null
      };
    });

    return {
      schema_version: 1,
      exported_at: new Date().toISOString(),
      season: {
        id: season.id || null,
        title: season.title || season.name || "Truechip Football",
        season_number: season.season_number ?? null
      },
      teams,
      matches
    };
  }

  async function download(input, options = {}) {
    if (!window.JSZip) throw new Error("Không tải được thư viện tạo ZIP. Hãy tải lại trang khi có Internet.");
    const data = normalizeExportData(input);
    if (data.teams.length < 2) throw new Error("Cần ít nhất 2 đội để xuất dữ liệu.");
    if (!data.matches.length) throw new Error("Chưa có lịch thi đấu để xuất.");
    const players = data.teams.flatMap(team => team.players);
    if (!players.length) throw new Error("Danh sách đội chưa có thành viên.");

    const zip = new JSZip();
    let imageFolder = null;
    const profileMap = new Map();
    players.forEach(player => {
      if (player.id && !profileMap.has(player.id)) profileMap.set(player.id, player);
    });
    const uniquePlayers = [...profileMap.values()];
    const photoFiles = new Map();
    const failedPhotos = [];
    let completed = 0;

    for (const player of uniquePlayers) {
      try {
        const result = await fetchPhoto(player);
        const fileName = `${safeName(player.id || player.name)}.${result.extension}`;
        const relativePath = `players/${fileName}`;
        if (!imageFolder) imageFolder = zip.folder("players");
        imageFolder.file(fileName, result.blob);
        photoFiles.set(player.id, relativePath);
      } catch (error) {
        const failure = { name: player.name || player.id || "Unknown player", error: error?.message || String(error) };
        failedPhotos.push(failure);
        console.warn("[OBS Export] Player photo download failed:", failure);
      }
      completed++;
      options.onProgress?.({ completed, total: uniquePlayers.length, name: player.name });
    }

    data.teams.forEach(team => team.players.forEach(player => {
      player.photo_file = photoFiles.get(player.id) || null;
      delete player.photo_url;
      delete player.photo_path;
    }));

    // Keep the OBS payload deliberately minimal: teams/rosters and fixtures only.
    zip.file("tournament.json", JSON.stringify({ teams: data.teams, matches: data.matches }, null, 2));
    const blob = await zip.generateAsync({
      type: "blob",
      compression: "DEFLATE",
      compressionOptions: { level: 6 }
    });
    const seasonName = safeName(data.season.title);
    const fileName = `truechip-obs-${seasonName}.zip`;
    const link = document.createElement("a");
    const objectUrl = URL.createObjectURL(blob);
    link.href = objectUrl;
    link.download = fileName;
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 30000);

    return {
      fileName,
      teamCount: data.teams.length,
      matchCount: data.matches.length,
      playerCount: players.length,
      photoCount: photoFiles.size,
      failedPhotos
    };
  }

  window.TFCBroadcastExport = { download };
})();
