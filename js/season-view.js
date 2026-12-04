(() => {
  const $ = id => document.getElementById(id);
  const root = $("seasonView");
  const homeFloat = $("ongoingSeasonFloat");
  if (!root) return;

  let seasons = [];
  let selectedId = null;
  let selectedBundle = null;
  let loading = false;
  let pollTimer = null;
  let countdownTimer = null;
  let realtimeChannel = null;
  let language = window.siteLang || "vi";
  let requestToken = 0;
  let homePollTimer = null;
  let homeLoading = false;
  let homeVisible = false;
  let homeSeasons = [];
  let exportBusy = false;

  const TEXT = {
    vi: {
      championship: "TRUECHIP FOOTBALL CHAMPIONSHIP", seasons: "MÙA GIẢI", loading: "Đang tải mùa giải...",
      selectSeason: "Chọn một mùa giải", selectSeasonHint: "Thông tin chi tiết sẽ hiển thị tại đây.",
      noSeasons: "Chưa có mùa giải được công khai.", loadError: "Không tải được dữ liệu mùa giải.",
      completed: "Đã hoàn thành", ongoing: "Đang diễn ra", upcoming: "Sắp diễn ra", cancelled: "Đã hủy",
      cancelledTitle: "Mùa giải đã bị hủy", cancelledReason: "Lý do", waitingTitle: "Đang chờ chia team & bảng đấu",
      waitingText: "Ban tổ chức đang chuẩn bị đội hình và lịch thi đấu cho mùa giải này.", countdownTitle: "GIẢI ĐẤU SẼ BẮT ĐẦU SAU", days: "Ngày", hours: "Giờ", minutes: "Phút", seconds: "Giây",
      info: "THÔNG TIN GIẢI ĐẤU", teams: "DANH SÁCH CÁC ĐỘI", standings: "BẢNG XẾP HẠNG", matches: "KẾT QUẢ TRẬN ĐẤU", schedule: "LỊCH THI ĐẤU",
      awards: "KẾT QUẢ GIẢI ĐẤU", livestream: "LIVESTREAM", gallery: "HÌNH ẢNH MÙA GIẢI", currentMatch: "TRẬN ĐẤU HIỆN TẠI",
      topScorers: "TOP 3 GHI BÀN", teamCount: "Số đội", format: "Thể thức", matchCount: "Số trận", venue: "Địa điểm", map: "Xem bản đồ",
      played: "Số trận", won: "Thắng", drawn: "Hòa", lost: "Thua", gd: "Hiệu số", points: "Tổng điểm", team: "Đội", rank: "STT",
      leg: "Lượt", home: "Đội nhà", score: "Tỷ số", away: "Đội khách", scorers: "Người ghi bàn", roster: "Thành viên", noPlayers: "Chưa có danh sách thành viên.",
      champion: "Đội vô địch", top_scorer: "Vua phá lưới", best_player: "Cầu thủ xuất sắc nhất", best_goalkeeper: "Thủ môn xuất sắc nhất",
      noScore: "Chưa có bàn thắng được ghi.", noMatch: "Chưa có kết quả trận đấu.", noStandings: "Chưa có bảng xếp hạng.", noStream: "Chưa có livestream.",
      matchWaiting: "Đang chờ trận đấu bắt đầu", allMatchesDone: "Các trận đấu đã hoàn tất. Đang chờ Ban tổ chức tổng kết mùa giải.",
      live: "LIVE", scheduled: "Sắp diễn ra", inProgress: "Đang thi đấu", finished: "Đã kết thúc", postponed: "Hoãn", cancelledMatch: "Đã hủy",
      goals: "bàn", downloadOriginal: "Mở / tải ảnh gốc", noGallery: "Chưa có hình ảnh mùa giải.", viewMap: "Google Maps",
      noInfo: "Chưa có thông tin được cập nhật.", seasonProgress: "TIẾN ĐỘ MÙA GIẢI", refresh: "Dữ liệu tự cập nhật mỗi 10 giây",
      homeSeasonSoon: "Sắp diễn ra", homeSeasonLive: "Đang diễn ra",
      exportObsTitle: "XUẤT DỮ LIỆU CHO OBS",
      exportObsHint: "Tải danh sách đội, thành viên, lịch thi đấu và công cụ tải ảnh cầu thủ cho mùa giải này.",
      exportObsButton: "↓ Xuất dữ liệu OBS", exportObsBusy: "Đang chuẩn bị file...",
      exportObsPreparing: "Đang đóng gói dữ liệu và danh sách URL ảnh...",
      exportObsSuccess: "Đã xuất {file}: {teams} đội, {players} cầu thủ, {matches} trận. ZIP kèm {photos} URL ảnh và DOWNLOAD_IMAGES.bat để tải ảnh trực tiếp.",
      exportObsPartial: "Đã xuất {file}: {teams} đội, {players} cầu thủ, {matches} trận. Có {photos} URL ảnh để tải bằng DOWNLOAD_IMAGES.bat; {failed} cầu thủ thiếu URL: {names}.",
      exportObsError: "Không thể xuất dữ liệu: "
    },
    en: {
      championship: "TRUECHIP FOOTBALL CHAMPIONSHIP", seasons: "SEASONS", loading: "Loading seasons...",
      selectSeason: "Select a season", selectSeasonHint: "Season details will appear here.",
      noSeasons: "No published seasons yet.", loadError: "Could not load season data.",
      completed: "Completed", ongoing: "Ongoing", upcoming: "Upcoming", cancelled: "Cancelled",
      cancelledTitle: "This season was cancelled", cancelledReason: "Reason", waitingTitle: "Waiting for teams & fixtures",
      waitingText: "The organizers are preparing the teams and match schedule for this season.", countdownTitle: "TOURNAMENT STARTS IN", days: "Days", hours: "Hours", minutes: "Minutes", seconds: "Seconds",
      info: "TOURNAMENT INFORMATION", teams: "TEAMS", standings: "STANDINGS", matches: "MATCH RESULTS", schedule: "MATCH SCHEDULE",
      awards: "TOURNAMENT AWARDS", livestream: "LIVESTREAM", gallery: "SEASON GALLERY", currentMatch: "CURRENT MATCH",
      topScorers: "TOP 3 SCORERS", teamCount: "Teams", format: "Format", matchCount: "Matches", venue: "Venue", map: "View map",
      played: "Played", won: "Won", drawn: "Drawn", lost: "Lost", gd: "Goal diff.", points: "Points", team: "Team", rank: "#",
      leg: "Leg", home: "Home", score: "Score", away: "Away", scorers: "Goal scorers", roster: "Squad", noPlayers: "No squad information.",
      champion: "Champion", top_scorer: "Top scorer", best_player: "Best player", best_goalkeeper: "Best goalkeeper",
      noScore: "No goals recorded yet.", noMatch: "No match results yet.", noStandings: "No standings available.", noStream: "No livestream available.",
      matchWaiting: "Waiting for the match to start", allMatchesDone: "All matches are complete. Waiting for the organizers to close the season.",
      live: "LIVE", scheduled: "Upcoming", inProgress: "In progress", finished: "Completed", postponed: "Postponed", cancelledMatch: "Cancelled",
      goals: "goals", downloadOriginal: "Open / download original", noGallery: "No season photos available.", viewMap: "Google Maps",
      noInfo: "No information has been added yet.", seasonProgress: "SEASON PROGRESS", refresh: "Data refreshes automatically every 10 seconds",
      homeSeasonSoon: "Coming soon", homeSeasonLive: "Live now",
      exportObsTitle: "EXPORT DATA FOR OBS",
      exportObsHint: "Download this season’s teams, rosters, fixtures and a helper to fetch player photos.",
      exportObsButton: "↓ Export OBS data", exportObsBusy: "Preparing file...",
      exportObsPreparing: "Packaging team data and player photo URLs...",
      exportObsSuccess: "Exported {file}: {teams} teams, {players} players, {matches} matches. ZIP includes {photos} photo URLs and DOWNLOAD_IMAGES.bat to fetch them directly.",
      exportObsPartial: "Exported {file}: {teams} teams, {players} players, {matches} matches. {photos} photo URLs can be fetched with DOWNLOAD_IMAGES.bat; {failed} players have no photo URL: {names}.",
      exportObsError: "Could not export data: "
    }
  };
  const fixed = value => TFCContent.fixed(value,language);
  const localized = (row,field) => TFCContent.read(row,field,language).text;
  const seasonTitle = row => TFCContent.title(row,language);
  const t = key => (TEXT[language] || TEXT.vi)[key] || key;
  const esc = value => String(value ?? "").replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
  const asNumber = value => Number.isFinite(Number(value)) ? Number(value) : 0;
  const safeHttpUrl = value => {
    try { const url = new URL(value); return ["http:", "https:"].includes(url.protocol) ? url.href : ""; }
    catch { return ""; }
  };
  const dateAtLocalStart = value => {
    if (!value) return null;
    const parts = String(value).slice(0, 10).split("-").map(Number);
    if (parts.length !== 3 || parts.some(n => !n)) return null;
    return new Date(parts[0], parts[1] - 1, parts[2], 0, 0, 0, 0);
  };
  const seasonStatus = status => ({completed:t("completed"), ongoing:t("ongoing"), upcoming:t("upcoming"), cancelled:t("cancelled")}[status] || status || "");
  const sortedMatches = bundle => [...bundle.matches].sort((a,b) =>
    (asNumber(a.sort_order) - asNumber(b.sort_order)) ||
    ((asNumber(a.match_number) || 999999) - (asNumber(b.match_number) || 999999))
  );
  const teamMapFor = bundle => new Map(bundle.teams.map(team => [team.id, team]));
  const rosterMapFor = bundle => {
    const map = new Map();
    bundle.teams.forEach(team => map.set(team.id, []));
    bundle.players.forEach(player => {
      if (!map.has(player.team_id)) map.set(player.team_id, []);
      map.get(player.team_id).push(player);
    });
    return map;
  };
  const initials = name => String(name || "?").trim().split(/\s+/).slice(-2).map(part => part[0] || "").join("").toUpperCase();
  const playerLabel = (name, playerId, className="") => playerId
    ? `<button type="button" class="player-name-trigger ${className}" data-player-profile="${esc(playerId)}">${esc(name)}</button>`
    : `<span class="${className}">${esc(name)}</span>`;
  const avatar = (url, name, className="season-avatar", playerId=null) => {
    const safe = safeHttpUrl(url);
    const visual = safe ? `<img class="${className}" src="${esc(safe)}" alt="${esc(name)}" loading="lazy">` : `<span class="${className} season-avatar-fallback" aria-label="${esc(name)}">${esc(initials(name))}</span>`;
    return playerId ? `<button type="button" class="player-avatar-button" data-player-profile="${esc(playerId)}" aria-label="${esc(name)}">${visual}</button>` : visual;
  };
  const youtubeEmbed = raw => {
    const urlText = safeHttpUrl(raw);
    if (!urlText) return "";
    try {
      const url = new URL(urlText);
      let id = "";
      if (url.hostname === "youtu.be" || url.hostname.endsWith(".youtu.be")) id = url.pathname.split("/").filter(Boolean)[0] || "";
      else if (["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com"].includes(url.hostname)) {
        if (url.pathname === "/watch") id = url.searchParams.get("v") || "";
        else if (/^\/(live|shorts|embed)\//.test(url.pathname)) id = url.pathname.split("/")[2] || "";
      }
      return /^[A-Za-z0-9_-]{11}$/.test(id) ? `https://www.youtube-nocookie.com/embed/${id}?rel=0&modestbranding=1` : "";
    } catch { return ""; }
  };
  const getMedia = (bundle, type) => bundle.media.filter(item => item.media_type === type);

  function renderHomeSeasonButtons(rows) {
    if (!homeFloat) return;
    homeSeasons = Array.isArray(rows) ? rows : [];
    const activeSeasons = homeSeasons
      .filter(season => season.status === "ongoing")
      .sort((a,b) => asNumber(a.season_number) - asNumber(b.season_number));

    if (!homeVisible || !activeSeasons.length) {
      homeFloat.hidden = true;
      homeFloat.innerHTML = "";
      return;
    }

    homeFloat.innerHTML = activeSeasons.map(season => {
      const startDate = dateAtLocalStart(season.start_date);
      const isUpcoming = !!startDate && startDate.getTime() > Date.now();
      const label = isUpcoming ? t("homeSeasonSoon") : t("homeSeasonLive");
      const seasonName = seasonTitle(season);
      return `<button type="button" class="ongoing-season-button" data-open-season="${esc(season.id)}" aria-label="${esc(label)}: ${esc(seasonName)}">
        <span class="ongoing-season-button-label"><i aria-hidden="true"></i>${esc(label)}</span>
        <strong>${esc(seasonName)}</strong>
        <span class="ongoing-season-button-arrow" aria-hidden="true">↗</span>
      </button>`;
    }).join("");
    homeFloat.hidden = false;
  }

  async function refreshHomeSeasonButtons() {
    if (!homeVisible || homeLoading || !window.TFC?.configured || !window.TFC?.listViewerSeasons) return;
    homeLoading = true;
    try {
      const rows = await window.TFC.listViewerSeasons();
      renderHomeSeasonButtons(rows);
    } catch (error) {
      console.warn("Could not refresh homepage ongoing-season buttons:", error);
    } finally {
      homeLoading = false;
    }
  }

  function setHomeVisible(visible) {
    homeVisible = !!visible;
    if (!homeVisible) {
      if (homePollTimer) clearInterval(homePollTimer);
      homePollTimer = null;
      if (homeFloat) homeFloat.hidden = true;
      return;
    }
    refreshHomeSeasonButtons();
    if (homePollTimer) clearInterval(homePollTimer);
    homePollTimer = setInterval(refreshHomeSeasonButtons, 15000);
  }

  function renderSeasonList() {
    const list = $("seasonList");
    $("seasonCount").textContent = seasons.length;
    if (!seasons.length) {
      list.innerHTML = `<div class="season-list-empty">${esc(t("noSeasons"))}</div>`;
      return;
    }
    list.innerHTML = seasons.map(season => `
      <button type="button" class="season-list-item ${season.id === selectedId ? "is-active" : ""}" data-season-id="${esc(season.id)}" aria-current="${season.id === selectedId ? "true" : "false"}">
        <span class="season-list-name">${esc(seasonTitle(season))}</span>
        <span class="season-list-status season-status-${esc(season.status)}">${esc(seasonStatus(season.status))}</span>
        ${season.status === "cancelled" && season.cancellation_reason ? `<small>${esc(localized(season,"cancellation_reason"))}</small>` : ""}
      </button>
    `).join("");
  }

  function renderInfo(season) {
    const items = [
      ["teamCount", season.team_count], ["format", fixed(season.format)], ["matchCount", season.match_count],
      ["venue", [localized(season,"venue_name"), localized(season,"venue_address")].filter(Boolean).join(" · ")]
    ].filter(([,value]) => value !== null && value !== undefined && String(value).trim() !== "");
    if (!items.length) return "";
    const mapUrl = safeHttpUrl(season.google_maps_url);
    return `<section class="season-panel season-info-panel"><header class="season-panel-head"><h2>${esc(t("info"))}</h2></header><div class="season-info-grid">
      ${items.map(([key,value]) => key === "venue"
        ? `<div class="season-info-item season-info-item-venue"><small>${esc(t(key))}</small><div class="season-info-venue-line"><strong>${esc(value)}</strong>${mapUrl ? `<a class="season-map-link" href="${esc(mapUrl)}" target="_blank" rel="noopener noreferrer"><span>📍</span><span>${esc(t("map"))}</span><b>↗</b></a>` : ""}</div></div>`
        : `<div class="season-info-item"><small>${esc(t(key))}</small><strong>${esc(value)}</strong></div>`
      ).join("")}
      ${!items.some(([key]) => key === "venue") && mapUrl ? `<a class="season-map-link" href="${esc(mapUrl)}" target="_blank" rel="noopener noreferrer"><span>📍</span><span>${esc(t("map"))}</span><b>↗</b></a>` : ""}
    </div></section>`;
  }

  function renderTeams(bundle) {
    if (!bundle.teams.length) return "";
    const rosterMap = rosterMapFor(bundle);
    return `<section class="season-panel"><header class="season-panel-head"><h2>${esc(t("teams"))}</h2><span>${bundle.teams.length} ${esc(t("teamCount").toLowerCase())}</span></header><div class="season-team-grid">
      ${bundle.teams.map(team => {
        const players = rosterMap.get(team.id) || [];
        return `<article class="season-team-card"><header><h3>${esc(team.team_name)}</h3>${team.group_name ? `<span>${esc(fixed(team.group_name))}</span>` : ""}</header>
          ${players.length ? `<div class="season-roster-grid">${players.map(player => `<div class="season-roster-player">${avatar(player.photo_url, player.player_name, "season-avatar", player.player_id)}${playerLabel(player.player_name, player.player_id)}${player.position ? `<small>${esc(fixed(player.position))}</small>` : ""}</div>`).join("")}</div>` : `<p class="season-muted">${esc(t("noPlayers"))}</p>`}
        </article>`;
      }).join("")}
    </div></section>`;
  }

  function renderSeasonExport(bundle) {
    if (!bundle.teams?.length || !bundle.matches?.length) return "";
    const hasCompleteRosters = bundle.teams.length >= 2 && bundle.teams.every(team =>
      (bundle.players || []).some(player => String(player.team_id) === String(team.id) && player.player_id)
    );
    return `<section class="season-panel season-export-panel" data-season-export-panel>
      <div class="season-export-copy"><h2>${esc(t("exportObsTitle"))}</h2><p>${esc(t("exportObsHint"))}</p></div>
      <button type="button" class="season-export-button" data-export-season="${esc(bundle.season.id)}" ${!hasCompleteRosters || exportBusy ? "disabled" : ""}>↓ ${esc(t("exportObsButton").replace(/^↓\s*/, ""))}</button>
      <p class="season-export-message" data-export-message role="status" aria-live="polite"></p>
    </section>`;
  }

  function renderStandings(bundle, compact=false) {
    if (!bundle.standings.length) return "";
    const teams = teamMapFor(bundle);
    const rows = [...bundle.standings].sort((a,b) =>
      (asNumber(a.rank_position || a.sort_order) - asNumber(b.rank_position || b.sort_order))
    );
    return `<section class="season-panel ${compact ? "season-panel-compact" : ""}"><header class="season-panel-head"><h2>${esc(t("standings"))}</h2></header><div class="season-table-wrap"><table class="season-table season-standings-table"><thead><tr><th>${esc(t("rank"))}</th><th>${esc(t("team"))}</th><th>${esc(t("played"))}</th><th>${esc(t("won"))}</th><th>${esc(t("drawn"))}</th><th>${esc(t("lost"))}</th><th>${esc(t("gd"))}</th><th>${esc(t("points"))}</th></tr></thead><tbody>
      ${rows.map((row,index) => `<tr><td>${esc(row.rank_position ?? index+1)}</td><td class="season-table-team">${esc(teams.get(row.team_id)?.team_name || "—")}</td><td>${esc(row.played ?? 0)}</td><td>${esc(row.won ?? 0)}</td><td>${esc(row.drawn ?? 0)}</td><td>${esc(row.lost ?? 0)}</td><td>${esc(row.goal_difference ?? 0)}</td><td><strong>${esc(row.points ?? 0)}</strong></td></tr>`).join("")}
    </tbody></table></div></section>`;
  }

  function matchTeamName(match, side, teams) {
    const id = side === "home" ? match.home_team_id : match.away_team_id;
    const qualifier = side === "home" ? match.home_qualifier : match.away_qualifier;
    const labels = {A1: "Nhất bảng A", B2: "Nhì bảng B", B1: "Nhất bảng B", A2: "Nhì bảng A", "Losing SF1":"Thua bán kết 1", "Losing SF2":"Thua bán kết 2", "Winning SF1":"Thắng bán kết 1", "Winning SF2":"Thắng bán kết 2"};
    return teams.get(id)?.team_name || (qualifier ? fixed(labels[qualifier] || qualifier) : "—");
  }
  function renderMatchRows(bundle, matches, live=false) {
    const teams = teamMapFor(bundle);
    return matches.map((match,index) => {
      const done = match.status === "completed";
      const status = done ? t("finished") : match.status === "in_progress" ? t("inProgress") : match.status === "postponed" ? t("postponed") : match.status === "cancelled" ? t("cancelledMatch") : t("scheduled");
      const hasScore = match.home_score !== null && match.away_score !== null;
      return `<tr class="${match.status === "in_progress" ? "is-live-row" : ""}"><td>${esc(match.match_number || index+1)}</td><td>${esc(fixed(match.round_name || match.group_name || "—"))}</td><td class="season-table-team">${esc(matchTeamName(match,"home",teams))}</td><td class="season-match-score">${hasScore ? `${esc(match.home_score)} : ${esc(match.away_score)}` : "— : —"}</td><td class="season-table-team">${esc(matchTeamName(match,"away",teams))}</td>${live ? `<td><span class="season-match-state ${done ? "is-done" : ""}">${esc(status)}</span></td>` : ""}</tr>`;
    }).join("");
  }
  function renderMatches(bundle, onlyCompleted=false, upcoming=false) {
    let matches = sortedMatches(bundle);
    if (onlyCompleted) matches = matches.filter(match => match.status === "completed");
    if (!matches.length) return "";
    return `<section class="season-panel"><header class="season-panel-head"><h2>${esc(t(upcoming ? "schedule" : "matches"))}</h2><span>${matches.length} ${esc(t("matchCount").toLowerCase())}</span></header><div class="season-table-wrap"><table class="season-table season-results-table"><thead><tr><th>#</th><th>${esc(t("leg"))}</th><th>${esc(t("home"))}</th><th>${esc(t("score"))}</th><th>${esc(t("away"))}</th></tr></thead><tbody>${renderMatchRows(bundle,matches)}</tbody></table></div></section>`;
  }

  function renderAwards(bundle) {
    if (!bundle.awards.length) return "";
    const order = ["champion","top_scorer","best_player","best_goalkeeper"];
    const awards = [...bundle.awards].sort((a,b) => order.indexOf(a.award_type)-order.indexOf(b.award_type) || asNumber(a.sort_order)-asNumber(b.sort_order));
    return `<section class="season-panel season-awards-panel"><header class="season-panel-head"><h2>${esc(t("awards"))}</h2></header><div class="season-awards-grid">${awards.map(award => {
      const playerAward = ["top_scorer","best_player","best_goalkeeper"].includes(award.award_type);
      const photo = award.photo_url;
      const name = award.recipient_name || (award.award_type === "champion" ? "" : "—");
      return `<article class="season-award-card season-award-card-${esc(award.award_type)}"><span class="season-award-icon">${award.award_type === "champion" ? "🏆" : award.award_type === "top_scorer" ? "⚽" : award.award_type === "best_player" ? "🌟" : "🧤"}</span><small>${esc(t(award.award_type))}</small><div class="season-award-recipient">${playerAward ? avatar(photo,name,"season-award-avatar",award.player_id) : ""}<strong>${playerAward ? playerLabel(name,award.player_id) : esc(name)}</strong></div>${award.detail ? `<span class="season-award-detail">${esc(fixed(award.detail))}</span>` : ""}</article>`;
    }).join("")}</div></section>`;
  }

  function renderStream(bundle) {
    const item = getMedia(bundle,"livestream").find(media => youtubeEmbed(media.media_url));
    if (!item) return "";
    const embed = youtubeEmbed(item.media_url);
    return `<section class="season-panel" data-morph-key="season-livestream"><header class="season-panel-head"><h2>${esc(t("livestream"))}</h2><span class="season-live-pill"><i></i>${esc(t("live"))}</span></header><div class="season-video-frame" data-morph-key="season-video-frame"><iframe data-morph-key="season-livestream-player" src="${esc(embed)}" title="Truechip Football Championship livestream" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe></div></section>`;
  }

  function renderGallery(bundle) {
    const images = getMedia(bundle,"gallery_image").filter(item => safeHttpUrl(item.media_url));
    if (!images.length) return "";
    return `<section class="season-panel"><header class="season-panel-head"><h2>${esc(t("gallery"))}</h2><span>${images.length}</span></header><div class="season-gallery-grid">${images.map((item,index) => `<figure class="season-gallery-item"><a href="${esc(safeHttpUrl(item.media_url))}" target="_blank" rel="noopener noreferrer" title="${esc(t("downloadOriginal"))}"><img src="${esc(safeHttpUrl(item.thumbnail_url) || safeHttpUrl(item.media_url))}" alt="${esc(localized(item,"alt_text") || localized(item,"caption") || (language==="en"?`Season photo ${index+1}`:`Ảnh mùa giải ${index+1}`))}" loading="lazy"></a>${item.caption ? `<figcaption>${esc(localized(item,"caption"))}</figcaption>` : ""}<a class="season-gallery-original" href="${esc(safeHttpUrl(item.media_url))}" target="_blank" rel="noopener noreferrer" download>${esc(t("downloadOriginal"))} ↗</a></figure>`).join("")}</div></section>`;
  }

  function aggregateScorers(bundle) {
    const totals = new Map();
    bundle.goals.forEach(goal => {
      const key = goal.player_id;
      if (!key) return;
      const old = totals.get(key) || {player_id:key, player_name:goal.player_name, photo_url:goal.player_photo_url, goals:0};
      old.goals += 1;
      totals.set(key, old);
    });
    return [...totals.values()].sort((a,b) => b.goals-a.goals || a.player_name.localeCompare(b.player_name,"vi"));
  }
  function renderTopScorers(bundle) {
    const scorers = aggregateScorers(bundle);
    if (!scorers.length) return "";
    const thirdScore = scorers[Math.min(2, scorers.length-1)].goals;
    const top = scorers.filter(player => player.goals >= thirdScore);
    return `<section class="season-panel"><header class="season-panel-head"><h2>${esc(t("topScorers"))}</h2></header><div class="season-top-scorers">${top.map((player,index) => `<article class="season-top-scorer"><span class="season-scorer-rank">${index+1}</span>${avatar(player.photo_url,player.player_name,"season-scorer-avatar",player.player_id)}<strong>${playerLabel(player.player_name,player.player_id)}</strong><b>${player.goals} ${esc(t("goals"))}</b></article>`).join("")}</div></section>`;
  }

  function renderLiveMatch(bundle) {
    const matches = sortedMatches(bundle);
    const current = matches.find(match => match.status !== "completed");
    if (!current) return `<section class="season-panel season-current-match"><header class="season-panel-head"><h2>${esc(t("currentMatch"))}</h2></header><div class="season-match-waiting">${esc(t("allMatchesDone"))}</div></section>`;
    const teams = teamMapFor(bundle);
    const rosterMap = rosterMapFor(bundle);
    const homeName = matchTeamName(current,"home",teams);
    const awayName = matchTeamName(current,"away",teams);
    const goals = bundle.goals.filter(goal => goal.match_id === current.id);
    const sideGoals = teamId => goals.filter(goal => goal.team_id === teamId);
    const sideRoster = teamId => rosterMap.get(teamId) || [];
    const renderGoalList = teamId => {
      const list = sideGoals(teamId);
      return list.length ? `<ul class="season-live-goal-list">${list.map(goal => `<li>${avatar(goal.player_photo_url,goal.player_name,"season-goal-avatar",goal.player_id)}${playerLabel(goal.player_name,goal.player_id)}</li>`).join("")}</ul>` : `<p class="season-muted">${esc(t("noScore"))}</p>`;
    };
    const renderLiveRoster = teamId => {
      const players = sideRoster(teamId);
      return players.length ? `<div class="season-live-roster">${players.map(player => `<div class="season-live-roster-player">${avatar(player.photo_url,player.player_name,"season-live-roster-avatar",player.player_id)}${playerLabel(player.player_name,player.player_id)}</div>`).join("")}</div>` : `<p class="season-muted">${esc(t("noPlayers"))}</p>`;
    };
    const hasScore = current.home_score !== null && current.away_score !== null;
    return `<section class="season-panel season-current-match"><header class="season-panel-head"><h2>${esc(t("currentMatch"))}</h2><span class="season-live-pill ${current.status === "in_progress" ? "" : "is-waiting"}"><i></i>${current.status === "in_progress" ? esc(t("live")) : current.status === "cancelled" ? esc(t("cancelledMatch")) : current.status === "postponed" ? esc(t("postponed")) : esc(t("scheduled"))}</span></header>
      <div class="season-live-scoreboard"><div class="season-live-team-name">${esc(homeName)}</div><div class="season-live-score">${hasScore ? esc(current.home_score) : "0"}<b>:</b>${hasScore ? esc(current.away_score) : "0"}</div><div class="season-live-team-name">${esc(awayName)}</div><small>${esc(fixed(current.round_name || current.group_name || `Trận ${current.match_number || ""}`))}</small></div>
      <div class="season-live-match-details"><div class="season-live-side"><h3>${esc(t("scorers"))} · ${esc(homeName)}</h3>${renderGoalList(current.home_team_id)}<h3>${esc(t("roster"))} · ${esc(homeName)}</h3>${renderLiveRoster(current.home_team_id)}</div><div class="season-live-side"><h3>${esc(t("scorers"))} · ${esc(awayName)}</h3>${renderGoalList(current.away_team_id)}<h3>${esc(t("roster"))} · ${esc(awayName)}</h3>${renderLiveRoster(current.away_team_id)}</div></div>
    </section>`;
  }

  function renderCountdown(date) {
    return `<section class="season-countdown-panel"><span class="season-countdown-ball">⚽</span><p>${esc(t("countdownTitle"))}</p><div class="season-countdown" id="seasonCountdown" data-start="${esc(date.toISOString())}"><div><strong data-count-days>00</strong><small>${esc(t("days"))}</small></div><b>:</b><div><strong data-count-hours>00</strong><small>${esc(t("hours"))}</small></div><b>:</b><div><strong data-count-minutes>00</strong><small>${esc(t("minutes"))}</small></div><b>:</b><div><strong data-count-seconds>00</strong><small>${esc(t("seconds"))}</small></div></div></section>`;
  }
  function stopCountdown() { if (countdownTimer) clearInterval(countdownTimer); countdownTimer = null; }
  function startCountdown() {
    stopCountdown();
    const element = $("seasonCountdown");
    if (!element) return;
    const target = new Date(element.dataset.start).getTime();
    const update = () => {
      const diff = Math.max(0, target - Date.now());
      const days = Math.floor(diff / 86400000);
      const hours = Math.floor(diff % 86400000 / 3600000);
      const minutes = Math.floor(diff % 3600000 / 60000);
      const seconds = Math.floor(diff % 60000 / 1000);
      element.querySelector("[data-count-days]").textContent = String(days).padStart(2,"0");
      element.querySelector("[data-count-hours]").textContent = String(hours).padStart(2,"0");
      element.querySelector("[data-count-minutes]").textContent = String(minutes).padStart(2,"0");
      element.querySelector("[data-count-seconds]").textContent = String(seconds).padStart(2,"0");
      if (diff <= 0) { stopCountdown(); refreshSelected(true); }
    };
    update();
    countdownTimer = setInterval(update,1000);
  }

  function renderSeason(bundle) {
    const season = bundle.season;
    const info = renderInfo(season);
    const missingTranslation = ["title","description","cancellation_reason","venue_name","venue_address"].some(f=> !(f==="title" && /^(Mùa|Season)\s+\d+$/i.test(season.title||"")) && TFCContent.read(season,f,language).missing) || bundle.media.some(m=>["caption","alt_text"].some(f=>TFCContent.read(m,f,language).missing));
    const statusLabel = seasonStatus(season.status);
    let html = `<div class="season-detail-heading"><div><p class="season-eyebrow">TRUECHIP FOOTBALL CHAMPIONSHIP</p><h1>${esc(seasonTitle(season))}</h1></div><span class="season-detail-status season-status-${esc(season.status)}">${esc(statusLabel)}</span></div>`;
    if (missingTranslation) html += `<p class="season-muted" role="status">${language==="en"?"Some content is shown in its original language while translation is pending.":"Một số nội dung đang hiển thị bản gốc trong khi chờ dịch."}</p>`;
    if (season.description) html += `<p class="season-muted">${esc(localized(season,"description"))}</p>`;
    if (season.status === "cancelled") {
      html += `<section class="season-state-card season-state-cancelled"><span>⚠️</span><h2>${esc(t("cancelledTitle"))}</h2>${season.cancellation_reason ? `<p><strong>${esc(t("cancelledReason"))}:</strong> ${esc(localized(season,"cancellation_reason"))}</p>` : ""}</section>`;
      html += info;
      return html;
    }

    const hasSetup = bundle.teams.length >= 2 && bundle.matches.length > 0;
    const startDate = dateAtLocalStart(season.start_date);
    const isBeforeStart = ["ongoing","upcoming"].includes(season.status) && startDate && startDate.getTime() > Date.now();

    if (["ongoing","upcoming"].includes(season.status) && !hasSetup) {
      html += `<section class="season-state-card season-state-waiting"><span>🛠️</span><h2>${esc(t("waitingTitle"))}</h2><p>${esc(t("waitingText"))}</p></section>`;
      html += info;
      return html;
    }
    if (isBeforeStart) {
      html += renderCountdown(startDate);
      html += info;
      html += renderTeams(bundle);
      html += renderSeasonExport(bundle);
      html += renderMatches(bundle, false, true);
      return html;
    }

    if (season.status === "ongoing" || season.status === "upcoming") {
      html += `<div class="season-live-layout"><div class="season-live-main">${renderStream(bundle)}${renderLiveMatch(bundle)}</div><div class="season-live-aside">${renderStandings(bundle,true)}${renderMatches(bundle,true)}${renderTopScorers(bundle)}</div></div>`;
      html += info;
      return html;
    }

    html += info;
    html += renderTeams(bundle);
    html += renderStandings(bundle);
    html += renderMatches(bundle);
    html += renderAwards(bundle);
    html += renderStream(bundle);
    html += renderGallery(bundle);
    if (!info && !bundle.teams.length && !bundle.standings.length && !bundle.matches.length && !bundle.awards.length && !bundle.media.length) {
      html += `<div class="season-no-data">${esc(t("noInfo"))}</div>`;
    }
    return html;
  }

  async function loadSeasons(initial=false) {
    if (loading) return;
    loading = true;
    const token = ++requestToken;
    try {
      const next = await window.TFC.listViewerSeasons();
      if (token !== requestToken) return;
      seasons = next;
      renderHomeSeasonButtons(seasons);
      if (!seasons.some(item => item.id === selectedId)) {
        const preferred = [...seasons].reverse().find(item => item.status === "ongoing") || seasons[seasons.length-1] || null;
        selectedId = preferred?.id || null;
      }
      renderSeasonList();
      if (selectedId) await refreshSelected(initial);
      else {
        selectedBundle = null;
        $("seasonDetail").innerHTML = `<div class="season-empty-state"><span class="season-empty-icon">🏆</span><h1>${esc(t("selectSeason"))}</h1><p>${esc(t("noSeasons"))}</p></div>`;
      }
    } catch (error) {
      console.error("Season viewer load failed:",error);
      $("seasonList").innerHTML = `<div class="season-list-error">${esc(t("loadError"))}<small>${esc(error.message || "")}</small></div>`;
      $("seasonDetail").innerHTML = `<div class="season-empty-state"><span class="season-empty-icon">⚠️</span><h1>${esc(t("loadError"))}</h1><p>${esc(error.message || "")}</p></div>`;
    } finally { loading = false; }
  }

  function morphKey(node) {
    return node?.nodeType === 1 ? node.getAttribute("data-morph-key") : null;
  }

  function canMorphNode(current, next) {
    if (!current || !next || current.nodeType !== next.nodeType) return false;
    if (current.nodeType !== 1) return true;
    if (current.tagName !== next.tagName) return false;
    const currentKey = morphKey(current);
    const nextKey = morphKey(next);
    return !(currentKey || nextKey) || currentKey === nextKey;
  }

  function morphNode(current, next) {
    if (current.nodeType === 3 || current.nodeType === 8) {
      if (current.nodeValue !== next.nodeValue) current.nodeValue = next.nodeValue;
      return current;
    }

    // Update only attributes that actually changed. In particular, the iframe
    // src attribute is untouched during ordinary data refreshes, so YouTube
    // playback continues without returning to its thumbnail.
    [...current.attributes].forEach(attribute => {
      if (!next.hasAttribute(attribute.name)) current.removeAttribute(attribute.name);
    });
    [...next.attributes].forEach(attribute => {
      if (current.getAttribute(attribute.name) !== attribute.value) {
        current.setAttribute(attribute.name, attribute.value);
      }
    });

    morphChildren(current, next);
    return current;
  }

  function morphChildren(currentParent, nextParent) {
    let cursor = currentParent.firstChild;

    [...nextParent.childNodes].forEach(nextChild => {
      if (canMorphNode(cursor, nextChild)) {
        morphNode(cursor, nextChild);
        cursor = cursor.nextSibling;
        return;
      }

      // If a keyed node moved because another panel appeared/disappeared,
      // reuse the existing DOM node instead of recreating it.
      const key = morphKey(nextChild);
      let keyedMatch = null;
      if (key) {
        for (let candidate = cursor; candidate; candidate = candidate.nextSibling) {
          if (morphKey(candidate) === key && canMorphNode(candidate, nextChild)) {
            keyedMatch = candidate;
            break;
          }
        }
      }

      if (keyedMatch) {
        if (keyedMatch !== cursor) currentParent.insertBefore(keyedMatch, cursor);
        morphNode(keyedMatch, nextChild);
        cursor = keyedMatch.nextSibling;
        return;
      }

      const replacement = nextChild.cloneNode(true);
      currentParent.insertBefore(replacement, cursor);
      cursor = replacement.nextSibling;
    });

    while (cursor) {
      const next = cursor.nextSibling;
      currentParent.removeChild(cursor);
      cursor = next;
    }
  }

  function updateSeasonDetail(bundle) {
    const container = $("seasonDetail");
    if (!container) return;
    const next = document.createElement("div");
    next.innerHTML = renderSeason(bundle);
    morphChildren(container, next);
  }

  async function refreshSelected(silent=false) {
    if (!selectedId) return;
    const token = ++requestToken;
    if (!silent) $("seasonDetail").innerHTML = `<div class="season-loading-detail"><span class="season-spinner"></span><p>${esc(t("loading"))}</p></div>`;
    try {
      const bundle = await window.TFC.getPublicSeasonBundle(selectedId);
      if (token !== requestToken || !root || root.hidden) return;
      selectedBundle = bundle;
      updateSeasonDetail(bundle);
      renderSeasonList();
      startCountdown();
      if (!realtimeChannel) subscribeSelectedSeason();
    } catch (error) {
      if (token !== requestToken) return;
      console.error("Season detail load failed:",error);
      $("seasonDetail").innerHTML = `<div class="season-empty-state"><span class="season-empty-icon">⚠️</span><h1>${esc(t("loadError"))}</h1><p>${esc(error.message || "")}</p></div>`;
    }
  }

  function stopRealtime() {
    if (realtimeChannel && window.TFC?.client) {
      window.TFC.client.removeChannel(realtimeChannel).catch(() => {});
    }
    realtimeChannel = null;
  }
  function subscribeSelectedSeason() {
    stopRealtime();
    const client = window.TFC?.client;
    if (!client || !selectedId || typeof client.channel !== "function") return;
    const channel = client.channel(`viewer-season-${selectedId}`);
    const refresh = () => refreshSelected(true);
    ["season_teams","season_players","season_standings","season_matches","season_awards","season_media","season_match_goals"].forEach(table => {
      channel.on("postgres_changes", { event:"*", schema:"public", table, filter:`season_id=eq.${selectedId}` }, refresh);
    });
    channel.on("postgres_changes", { event:"*", schema:"public", table:"seasons", filter:`id=eq.${selectedId}` }, () => loadSeasons(true));
    realtimeChannel = channel.subscribe(status => {
      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        console.warn("Season realtime subscription unavailable; 10-second refresh remains enabled.");
      }
    });
  }
  function selectSeason(seasonId) {
    if (!seasonId || seasonId === selectedId) return;
    selectedId = seasonId;
    stopCountdown();
    stopRealtime();
    renderSeasonList();
    refreshSelected(false);
  }
  root.addEventListener("click", handleSeasonExport);
  $("seasonList").addEventListener("click", event => {
    const button = event.target.closest("[data-season-id]");
    if (button) selectSeason(button.dataset.seasonId);
  });

  async function handleSeasonExport(event) {
    const button = event.target.closest("[data-export-season]");
    if (!button || exportBusy) return;
    const bundle = selectedBundle;
    if (!bundle || String(bundle.season.id) !== String(button.dataset.exportSeason)) return;
    const panel = button.closest("[data-season-export-panel]");
    const message = panel?.querySelector("[data-export-message]");
    if (!window.TFCBroadcastExport || !window.JSZip) {
      if (message) message.textContent = t("exportObsError") + "ZIP library is unavailable. Reload the page and try again.";
      return;
    }

    exportBusy = true;
    button.disabled = true;
    button.textContent = t("exportObsBusy");
    if (message) message.textContent = t("exportObsPreparing");
    try {
      const playersByTeam = new Map();
      (bundle.players || []).forEach(player => {
        if (!player.team_id || !player.player_id) return;
        if (!playersByTeam.has(String(player.team_id))) playersByTeam.set(String(player.team_id), []);
        playersByTeam.get(String(player.team_id)).push({
          id: player.player_id,
          name: player.player_name || "",
          photo_url: player.photo_url || null,
          photo_path: player.photo_path || null
        });
      });
      const teams = (bundle.teams || []).map(team => ({
        id: team.id,
        name: team.team_name,
        group_name: team.group_name || null,
        players: playersByTeam.get(String(team.id)) || []
      }));
      const matches = [...(bundle.matches || [])].sort((a, b) =>
        (Number(a.sort_order) - Number(b.sort_order)) ||
        ((Number(a.match_number) || 999999) - (Number(b.match_number) || 999999))
      ).map(match => ({
        match_number: match.match_number,
        round_name: match.round_name,
        stage_type: match.stage_type,
        group_name: match.group_name,
        round_number: match.round_number,
        match_date: match.match_date,
        home_team_id: match.home_team_id,
        home_qualifier: match.home_qualifier,
        away_team_id: match.away_team_id,
        away_qualifier: match.away_qualifier
      }));

      const result = await window.TFCBroadcastExport.download(
        { season: bundle.season, teams, matches },
        { onProgress: progress => {
          if (message) message.textContent = `${t("exportObsPreparing")} ${progress.completed}/${progress.total}`;
        }}
      );
      const missing = result.missingPhotos || [];
      if (message) {
        const template = missing.length ? t("exportObsPartial") : t("exportObsSuccess");
        message.textContent = template
          .replace("{file}", result.fileName)
          .replace("{teams}", result.teamCount)
          .replace("{players}", result.playerCount)
          .replace("{matches}", result.matchCount)
          .replace("{photos}", result.photoCount)
          .replace("{failed}", missing.length)
          .replace("{names}", missing.map(item => `${item.name} (${item.error})`).join("; "));
        message.classList.toggle("is-error", missing.length > 0);
        message.classList.toggle("is-success", missing.length === 0);
      }
    } catch (error) {
      if (message) {
        message.textContent = t("exportObsError") + (error?.message || String(error));
        message.classList.add("is-error");
      }
    } finally {
      exportBusy = false;
      if (button.isConnected) {
        button.disabled = false;
        button.textContent = t("exportObsButton");
      }
    }
  }

  function setLanguage(lang) {
    language = lang === "en" ? "en" : "vi";
    root.querySelectorAll("[data-season-i18n]").forEach(el => { el.textContent = t(el.dataset.seasonI18n); });
    renderSeasonList();
    renderHomeSeasonButtons(homeSeasons);
    if (selectedBundle) {
      updateSeasonDetail(selectedBundle);
      startCountdown();
    }
  }

  function openSeason(seasonId) {
    if (!seasonId) return;
    selectedId = seasonId;
    selectedBundle = null;
    stopCountdown();
    stopRealtime();
    show();
  }

  function show() {
    root.hidden = false;
    setLanguage(window.siteLang || language);
    if (!seasons.length) loadSeasons(true);
    else if (selectedBundle) {
      renderSeasonList();
      updateSeasonDetail(selectedBundle);
      startCountdown();
    } else loadSeasons(true);
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = setInterval(() => {
      if (!root.hidden && !document.hidden) loadSeasons(true);
    },10000);
  }
  function hide() {
    root.hidden = true;
    stopCountdown();
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = null;
    stopRealtime();
  }

  window.TFCSeasonView = { show, hide, setLanguage, openSeason, setHomeVisible };
})();
