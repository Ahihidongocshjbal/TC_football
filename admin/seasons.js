(() => {
  const $ = id => document.getElementById(id);
  const ALLOWED_SEASON_FORMATS = [
    "Chia bảng đá knock-out",
    "Vòng tròn 2 lượt"
  ];
  const state = {
    initialized: false,
    players: [],
    seasons: [],
    teams: [],
    standings: {},
    matches: [],
    awards: {},
    existingGallery: [],
    galleryFiles: [],
    galleryPreviewUrls: new WeakMap(),
    playerPhotoObjectUrl: null,
    teamCounter: 0,
    activeSeasonId: null,
    loadedTextFields: null,
    liveBundle: null
  };

  const normalizeName = value => String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

  const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[char]));

  const parseOptionalInt = value => {
    const text = String(value ?? "").trim();
    if (!text) return null;
    const number = Number(text);
    return Number.isInteger(number) ? number : NaN;
  };

  const isValidUrl = value => {
    if (!String(value || "").trim()) return true;
    try {
      const url = new URL(value);
      return url.protocol === "https:" || url.protocol === "http:";
    } catch {
      return false;
    }
  };

  function setMessage(id, message, type = "info") {
    const el = $(id);
    if (!el) return;
    el.textContent = message;
    el.classList.remove("is-error", "is-success");
    if (type === "error") el.classList.add("is-error");
    if (type === "success") el.classList.add("is-success");
  }

  function resetPlayerEditor() {
    $("playerForm").reset();

    if (state.playerPhotoObjectUrl) {
      URL.revokeObjectURL(state.playerPhotoObjectUrl);
      state.playerPhotoObjectUrl = null;
    }

    $("playerPhotoPreview").removeAttribute("src");
    $("playerPhotoPreviewWrap").hidden = true;
    $("playerSearch").value = "";
    setMessage("playerMessage", "");

    const hint = $("playerDuplicateMessage");
    hint.textContent = UI.t("Tên từ 2–60 ký tự; cho phép chữ cái, số, khoảng trắng, dấu chấm và gạch nối.");
    hint.classList.remove("is-error");

    const button = $("savePlayerButton");
    button.disabled = false;
    button.textContent = UI.t("Lưu cầu thủ");

    renderPlayerCatalog();
  }

  function showTool(name) {
    const leavingPlayerTool = name !== "player" && !$("playerTool").hidden;
    if (leavingPlayerTool) resetPlayerEditor();

    $("seasonHome").hidden = name !== "home";
    $("playerTool").hidden = name !== "player";
    $("seasonCreateTool").hidden = name !== "create";
    $("seasonLiveUpdateTool").hidden = name !== "live";
    if (name === "player") {
      loadPlayers().catch(error => setMessage("playerMessage", error.message, "error"));
    }
    if (name === "create") {
      loadPlayers().then(() => loadSeasons()).catch(error => setMessage("seasonMessage", error.message, "error"));
    }
    if (name === "live") {
      loadLiveSeasonChoices().catch(error => setMessage("liveSeasonGateMessage", error.message, "error"));
    }
  }

  function renderExistingSeasons() {
    const container = $("seasonExistingList");
    if (!state.seasons.length) {
      container.innerHTML = UI.t("<p class=\"muted tiny\">Chưa có mùa giải nào trong database.</p>");
      return;
    }
    const labels = {
      ongoing: UI.t("Đang diễn ra"),
      completed: UI.t("Đã hoàn thành"),
      cancelled: UI.t("Đã hủy")
    };
    container.innerHTML = state.seasons.map(season => `
      <div class="season-existing-row">
        <strong>${escapeHtml(TFCContent.title(season))}</strong>
        <span class="season-status season-status-${escapeHtml(season.status)}">${escapeHtml(labels[season.status] || season.status)}</span>
        ${season.status === "cancelled" ? `<small>${escapeHtml(TFCContent.read(season,"cancellation_reason").text)}</small>` : ""}
        ${season.status === "ongoing" ? UI.msg`<button type="button" class="season-delete-button" data-action="delete-ongoing-season" data-season-id="${escapeHtml(season.id)}">Xóa</button>` : ""}
      </div>
    `).join("");
  }

  async function handleExistingSeasonListClick(event) {
    const button = event.target.closest('[data-action="delete-ongoing-season"]');
    if (!button || button.disabled) return;

    const season = state.seasons.find(item => item.id === button.dataset.seasonId);
    if (!season || season.status !== "ongoing") {
      setMessage("seasonExistingMessage", UI.t("Chỉ có thể xóa mùa giải đang diễn ra."), "error");
      return;
    }

    const confirmed = window.confirm(
      UI.msg`Bạn có chắc chắn muốn xóa ${season.title}?\\n\\nToàn bộ đội, cầu thủ thuộc mùa, bảng xếp hạng, trận đấu, bàn thắng, giải thưởng và dữ liệu livestream/gallery của mùa này sẽ bị xóa khỏi database. Thao tác này không thể hoàn tác.`
    );
    if (!confirmed) return;

    button.disabled = true;
    button.textContent = UI.t("Đang xóa...");
    setMessage("seasonExistingMessage", "");

    try {
      await window.TFC.deleteOngoingSeason(season.id);
      const successMessage = UI.msg`Đã xóa ${season.title} khỏi database.`;
      setMessage("seasonExistingMessage", successMessage, "success");
      await loadSeasons();

      // Auto-dismiss this success notice after 5 seconds.
      window.setTimeout(() => {
        const notice = $("seasonExistingMessage");
        if (notice && notice.textContent === successMessage) {
          setMessage("seasonExistingMessage", "");
        }
      }, 5000);
    } catch (error) {
      setMessage("seasonExistingMessage", UI.msg`Không xóa được mùa giải: ${error.message}`, "error");
      button.disabled = false;
      button.textContent = UI.t("Xóa");
    }
  }

  async function loadSeasons() {
    state.seasons = await window.TFC.listSeasons();
    renderExistingSeasons();
    const completed = state.seasons.filter(item => item.status === "completed");
    const select = $("pastSeasonSelect");
    const previous = select.value;
    select.innerHTML = UI.t("<option value=\"\">-- Chọn mùa giải --</option>") + completed.map(season =>
      `<option value="${escapeHtml(season.id)}">${escapeHtml(TFCContent.title(season))}</option>`
    ).join("");
    if (completed.some(item => item.id === previous)) select.value = previous;
    const nextNumber = (state.seasons.reduce((max, item) => Math.max(max, Number(item.season_number) || 0), 0) || 0) + 1;
    $("newSeasonPreview").textContent = UI.msg`Mùa ${nextNumber}`;
  }

  async function loadPlayers() {
    state.players = await window.TFC.listPlayers();
    renderPlayerCatalog();
    renderTeams();
  }

  function renderPlayerCatalog() {
    const container = $("playerCatalog");
    const query = normalizeName($("playerSearch")?.value || "");
    const players = state.players.filter(player => normalizeName(player.display_name).includes(query));
    if (!players.length) {
      container.innerHTML = `<p class="muted tiny">${state.players.length ? UI.t("Không tìm thấy cầu thủ phù hợp.") : UI.t("Chưa có cầu thủ. Hãy thêm cầu thủ trước khi tạo đội.")}</p>`;
      return;
    }
    container.innerHTML = players.map(player => `
      <div class="player-catalog-item">
        ${player.photo_url ? `<img src="${escapeHtml(player.photo_url)}" alt="" loading="lazy" data-player-profile="${escapeHtml(player.id)}">` : `<span class="catalog-placeholder" aria-hidden="true" data-player-profile="${escapeHtml(player.id)}">👤</span>`}
        <span data-player-profile="${escapeHtml(player.id)}" role="button" tabindex="0">${escapeHtml(player.display_name)}</span>
        ${!player.photo_url ? UI.msg`<button type="button" class="admin-secondary catalog-photo-button" data-catalog-photo="${escapeHtml(player.id)}">Thêm ảnh</button>` : ""}
      </div>
    `).join("");
  }

  function newTeam(name = "", players = []) {
    // Team keys must remain unique even after loading, deleting, or recreating teams.
    let key;
    do {
      state.teamCounter += 1;
      key = `team_${state.teamCounter}`;
    } while (state.teams.some(team => team.key === key));
    return { key, name, players: [...players] };
  }

  function syncTeamNamesFromDOM() {
    // Capture every visible team name before a render replaces the team-card DOM.
    // This also protects text entered immediately before clicking an Add button.
    const container = $("seasonTeamsEditor");
    if (!container) return;

    const teamsByKey = new Map(state.teams.map(team => [team.key, team]));
    container.querySelectorAll("input[data-team-name]").forEach(input => {
      const team = teamsByKey.get(input.dataset.teamName);
      if (team) team.name = input.value;
    });
  }

  function getTeamName(teamKey) {
    return state.teams.find(team => team.key === teamKey)?.name || "";
  }

  function teamOptions(selected = "") {
    return UI.t("<option value=\"\">-- Chọn đội --</option>") + state.teams.map(team =>
      `<option value="${escapeHtml(team.key)}" ${team.key === selected ? "selected" : ""}>${escapeHtml(team.name || UI.t("Đội chưa đặt tên"))}</option>`
    ).join("");
  }

  function renderTeams() {
    const container = $("seasonTeamsEditor");
    if (!container) return;
    if (!state.teams.length) {
      container.innerHTML = UI.t("<p class=\"muted tiny season-empty\">Chưa có đội nào. Nhấn “Thêm đội” để bắt đầu.</p>");
      renderStandings();
      renderMatches();
      renderAwards();
      return;
    }

    const usedPlayerIds = new Set(state.teams.flatMap(team => team.players.map(player => player.player_id)));
    container.innerHTML = state.teams.map((team, index) => {
      const roster = team.players.map((player, playerIndex) => UI.msg`
        <div class="roster-chip">
          <img src="${escapeHtml(player.photo_url || "../images/player-placeholder.svg")}" alt="" loading="lazy" data-player-profile="${escapeHtml(player.player_id)}">
          <span data-player-profile="${escapeHtml(player.player_id)}" role="button" tabindex="0">${escapeHtml(player.display_name)}</span>
          <button type="button" data-action="remove-player" data-team-key="${escapeHtml(team.key)}" data-player-index="${playerIndex}" aria-label="Xóa cầu thủ">×</button>
        </div>
      `).join("");
      const options = state.players.map(player => {
        const usedElsewhere = state.teams.some(other => other.key !== team.key && other.players.some(item => item.player_id === player.id));
        const alreadyInThisTeam = team.players.some(item => item.player_id === player.id);
        return `<option value="${escapeHtml(player.id)}" ${usedElsewhere || alreadyInThisTeam ? "disabled" : ""}>${escapeHtml(player.display_name)}</option>`;
      }).join("");
      return UI.msg`
        <article class="season-team-card" data-team-key="${escapeHtml(team.key)}">
          <div class="season-team-card-head">
            <strong>Đội ${index + 1}</strong>
            <button type="button" class="text-danger-button" data-action="remove-team" data-team-key="${escapeHtml(team.key)}">Xóa đội</button>
          </div>
          <label class="season-field">Tên đội
            <input type="text" data-team-name="${escapeHtml(team.key)}" value="${escapeHtml(team.name)}" maxlength="100" placeholder="Nhập tên đội">
          </label>
          <div class="season-roster-add">
            <select data-player-select="${escapeHtml(team.key)}">
              <option value="">-- Chọn cầu thủ từ database --</option>${options}
            </select>
            <button type="button" class="admin-secondary" data-action="add-player-to-team" data-team-key="${escapeHtml(team.key)}">＋ Thêm</button>
          </div>
          <div class="season-roster-list">${roster || UI.t("<span class=\"muted tiny\">Chưa có thành viên.</span>")}</div>
        </article>
      `;
    }).join("");
    $("seasonTeamCount").value = String(state.teams.length);
    renderStandings();
    renderMatches();
    renderAwards();
  }

  function renderStandings() {
    const target = $("standingsEntry");
    if (!target || $("skipStandings").checked) {
      if (target) target.hidden = true;
      return;
    }
    target.hidden = false;
    if (!state.teams.length) {
      target.innerHTML = UI.t("<p class=\"field-hint is-error\">Hãy tạo các đội trước khi nhập bảng xếp hạng.</p>");
      return;
    }
    target.innerHTML = UI.msg`
      <div class="season-table-wrap">
        <table class="season-data-table standings-admin-table">
          <thead><tr><th>STT</th><th>Đội</th><th>Số trận</th><th>Thắng</th><th>Hòa</th><th>Thua</th><th>Hiệu số</th><th>Tổng điểm</th></tr></thead>
          <tbody>${state.teams.map((team, index) => {
            const row = state.standings[team.key] || {};
            return `<tr data-standing-team="${escapeHtml(team.key)}">
              <td>${index + 1}</td><td class="standing-team-name">${escapeHtml(team.name || UI.t("Đặt tên đội trước"))}</td>
              ${["played","won","drawn","lost","goal_difference","points"].map(field =>
                `<td><input type="number" min="${field === "goal_difference" ? "-999" : "0"}" step="1" data-standing-field="${field}" data-team-key="${escapeHtml(team.key)}" value="${row[field] ?? ""}" aria-label="${field}"></td>`
              ).join("")}
            </tr>`;
          }).join("")}</tbody>
        </table>
      </div>
    `;
  }

  function renderMatches() {
    const target = $("matchesEntry");
    if (!target || $("skipMatches").checked) {
      if (target) target.hidden = true;
      return;
    }
    target.hidden = false;
    target.innerHTML = `
      <div class="season-match-list">
        ${state.matches.map((match, index) => UI.msg`
          <div class="season-match-row" data-match-index="${index}">
            <select data-match-field="round_name" aria-label="Lượt">
              <option value="Đi" ${match.round_name === "Đi" ? "selected" : ""}>Đi</option>
              <option value="Về" ${match.round_name === "Về" ? "selected" : ""}>Về</option>
            </select>
            <select data-match-field="home_team_key" aria-label="Đội nhà">${teamOptions(match.home_team_key)}</select>
            <input type="number" min="0" step="1" data-match-field="home_score" value="${match.home_score ?? ""}" placeholder="0" aria-label="Tỷ số đội nhà">
            <span class="score-separator">:</span>
            <input type="number" min="0" step="1" data-match-field="away_score" value="${match.away_score ?? ""}" placeholder="0" aria-label="Tỷ số đội khách">
            <select data-match-field="away_team_key" aria-label="Đội khách">${teamOptions(match.away_team_key)}</select>
            <button type="button" class="text-danger-button" data-action="remove-match" data-match-index="${index}" aria-label="Xóa trận">×</button>
          </div>
        `).join("")}
      </div>
      ${state.matches.length ? "" : UI.t("<p class=\"muted tiny season-empty\">Chưa có trận nào. Nhấn “Thêm trận”.</p>")}
    `;
  }

  function awardPlayerIds(type) {
    if (type === "top_scorer") {
      return Array.isArray(state.awards.top_scorer_ids) ? state.awards.top_scorer_ids : [];
    }
    const id = state.awards[`${type}_id`];
    return id ? [id] : [];
  }

  function renderAwardPlayerPicker(type) {
    const root = document.querySelector(`[data-award-picker="${type}"]`);
    if (!root) return;

    const selectedWrap = root.querySelector("[data-award-selected]");
    const optionsWrap = root.querySelector("[data-award-options]");
    const searchInput = root.querySelector("[data-award-search]");
    const selectedIds = awardPlayerIds(type);
    const selectedPlayers = selectedIds.map(id => state.players.find(player => player.id === id)).filter(Boolean);

    selectedWrap.innerHTML = selectedPlayers.map(player => UI.msg`
      <span class="award-player-chip">
        <img src="${escapeHtml(player.photo_url || "../images/player-placeholder.svg")}" alt="" loading="lazy" data-player-profile="${escapeHtml(player.id)}">
        <span data-player-profile="${escapeHtml(player.id)}" role="button" tabindex="0">${escapeHtml(player.display_name)}</span>
        <button type="button" data-award-remove="${type}" data-player-id="${escapeHtml(player.id)}" aria-label="Bỏ ${escapeHtml(player.display_name)}">×</button>
      </span>
    `).join("");

    const query = normalizeName(searchInput.value);
    const availablePlayers = state.players.filter(player =>
      !selectedIds.includes(player.id) &&
      (!query || normalizeName(player.display_name).includes(query))
    );

    if (!state.players.length) {
      optionsWrap.innerHTML = UI.t("<p class=\"award-player-empty\">Danh mục cầu thủ đang trống.</p>");
    } else if (!availablePlayers.length) {
      optionsWrap.innerHTML = UI.t("<p class=\"award-player-empty\">Không tìm thấy cầu thủ phù hợp.</p>");
    } else {
      optionsWrap.innerHTML = availablePlayers.map(player => UI.msg`
        <button type="button" class="award-player-option" role="option"
          data-award-select="${type}" data-player-id="${escapeHtml(player.id)}">
          <img src="${escapeHtml(player.photo_url || "../images/player-placeholder.svg")}" alt="" loading="lazy" data-player-profile="${escapeHtml(player.id)}">
          <span data-player-profile="${escapeHtml(player.id)}" role="button" tabindex="0">${escapeHtml(player.display_name)}</span>
          <small>Chọn</small>
        </button>
      `).join("");
    }
    optionsWrap.hidden = !root.classList.contains("is-open");
  }

  function renderAwards() {
    const target = $("awardsEntry");
    if (!target || $("skipAwards").checked) {
      if (target) target.hidden = true;
      return;
    }
    target.hidden = false;
    $("awardChampion").innerHTML = teamOptions(state.awards.champion_team_key || "");
    ["top_scorer", "best_player", "best_goalkeeper"].forEach(renderAwardPlayerPicker);

    const legacy = state.awards.legacy_unresolved || [];
    const warning = $("awardLegacyWarning");
    if (warning) {
      warning.hidden = legacy.length === 0;
      warning.textContent = legacy.length
        ? UI.msg`Một số danh hiệu cũ chưa khớp danh mục cầu thủ: ${legacy.join(", ")}. Hãy thêm đúng cầu thủ vào danh mục rồi tải lại mùa giải trước khi lưu.`
        : "";
    }
  }

  function selectAwardPlayer(type, playerId) {
    if (!state.players.some(player => player.id === playerId)) return;
    if (type === "top_scorer") {
      const selected = awardPlayerIds(type);
      if (!selected.includes(playerId)) state.awards.top_scorer_ids = [...selected, playerId];
    } else {
      state.awards[`${type}_id`] = playerId;
    }

    const root = document.querySelector(`[data-award-picker="${type}"]`);
    const searchInput = root?.querySelector("[data-award-search]");
    if (searchInput) searchInput.value = "";
    if (type !== "top_scorer") root?.classList.remove("is-open");
    renderAwardPlayerPicker(type);
    if (type === "top_scorer") searchInput?.focus();
  }

  function removeAwardPlayer(type, playerId) {
    if (type === "top_scorer") {
      state.awards.top_scorer_ids = awardPlayerIds(type).filter(id => id !== playerId);
    } else if (state.awards[`${type}_id`] === playerId) {
      state.awards[`${type}_id`] = null;
    }
    renderAwardPlayerPicker(type);
  }

  function clearNewGalleryFiles() {
    state.galleryFiles.forEach(file => {
      const previewUrl = state.galleryPreviewUrls.get(file);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    });
    state.galleryFiles = [];
    state.galleryPreviewUrls = new WeakMap();
  }

  function renderGallery() {
    const target = $("seasonGalleryPreview");
    if (!target) return;
    const existing = state.existingGallery.map((item, index) => UI.msg`
      <div class="season-gallery-item">
        <img src="${escapeHtml(item.url)}" alt="" loading="lazy">
        <button type="button" data-action="remove-existing-gallery" data-gallery-index="${index}" aria-label="Xóa hình">×</button>
        <small>Đã lưu</small>
      </div>
    `).join("");
    const fresh = state.galleryFiles.map((file, index) => {
      const url = state.galleryPreviewUrls.get(file) || (() => {
        const created = URL.createObjectURL(file);
        state.galleryPreviewUrls.set(file, created);
        return created;
      })();
      return UI.msg`<div class="season-gallery-item" data-new-gallery="${index}">
        <img src="${url}" alt="">
        <button type="button" data-action="remove-new-gallery" data-gallery-index="${index}" aria-label="Xóa hình">×</button>
        <small>Chưa upload</small>
      </div>`;
    }).join("");
    target.innerHTML = existing + fresh;
  }

  function resetSeasonEditor() {
    state.activeSeasonId = null;
    state.loadedTextFields=null;
    state.teams = [newTeam(), newTeam()];
    state.standings = {};
    state.matches = [];
    state.awards = {};
    state.existingGallery = [];
    clearNewGalleryFiles();
    $("seasonForm").reset();
    $("seasonInputLanguage").value=TFCContent.lang();
    $("seasonMode").value = "past";
    $("skipStandings").checked = true;
    $("skipMatches").checked = true;
    $("skipAwards").checked = true;
    $("seasonTeamsEditor").innerHTML = "";
    $("standingsEntry").innerHTML = "";
    $("matchesEntry").innerHTML = "";
    $("seasonGalleryPreview").innerHTML = "";
    renderTeams();
    renderAwards();
    setMessage("seasonMessage", "");
    updateModeUI();
    if (state.seasons.some(item => item.status === "completed")) {
      $("pastSeasonSelect").value = "";
    }
  }

  function updateSeasonFormatAvailability() {
    const teamCount = Number.parseInt($("seasonTeamCount").value, 10);
    const knockout = [...$("seasonFormat").options].find(option => option.value === "Chia bảng đá knock-out");
    const allowed = teamCount === 4 || (teamCount >= 6 && teamCount % 4 === 0);
    if (knockout) knockout.disabled = !allowed;
    if (!allowed && $("seasonFormat").value === "Chia bảng đá knock-out") {
      $("seasonFormat").value = "Vòng tròn 2 lượt";
    }
  }

  function updateModeUI() {
    const isPast = $("seasonMode").value === "past";
    $("pastSeasonPicker").hidden = !isPast;
    $("newSeasonNote").hidden = isPast;
    $("pastSeasonFields").hidden = !isPast;
    $("seasonGallerySection").hidden = !isPast;
    $("livestreamHeading").textContent = isPast ? "8. Video livestream" : "3. Video livestream";
    if (!isPast) {
      $("seasonTeamCount").value = $("seasonTeamCount").value || "";
      updateSeasonFormatAvailability();
    } else if (!state.teams.length) {
      state.teams = [newTeam(), newTeam()];
      renderTeams();
    }
  }

  async function loadSelectedSeason() {
    const seasonId = $("pastSeasonSelect").value;
    clearNewGalleryFiles();
    if (!seasonId) {
      state.activeSeasonId = null;
      state.teams = [newTeam(), newTeam()];
      state.standings = {};
      state.matches = [];
      state.awards = {};
      state.existingGallery = [];
      renderTeams();
      renderGallery();
      return;
    }
    setMessage("seasonMessage", UI.t("Đang tải dữ liệu mùa giải..."));
    try {
      const bundle = await window.TFC.getSeasonBundle(seasonId);
      state.activeSeasonId = seasonId;
      const season = bundle.season;
      $("seasonTeamCount").value = season.team_count ?? "";
      $("seasonFormat").value = season.format ?? "";
      $("seasonMatchCount").value = season.match_count ?? "";
      $("seasonStartDate").value = season.start_date ?? "";
      $("seasonEndDate").value = season.end_date ?? "";
      const locale=TFCContent.lang();
      state.loadedTextFields={};
      for(const [field,id] of [["venue_name","seasonVenue"],["venue_address","seasonVenueAddress"]]){
        const selected=TFCContent.read(season,field,locale);
        $(id).value=selected.text;
        state.loadedTextFields[field]={displayed:selected.text,source:season[field]??null};
      }
      $("seasonInputLanguage").value=locale;
      $("seasonMapUrl").value = season.google_maps_url ?? "";

      state.teams = bundle.teams.map((team, index) => ({
        key: `team_${index + 1}`,
        name: team.team_name,
        players: bundle.players.filter(player => player.team_id === team.id).map(player => ({
          player_id: player.player_id,
          display_name: player.player_name,
          photo_url: player.photo_url
        }))
      }));
      if (!state.teams.length) {
        const blankCount = Math.max(2, Math.min(20, Number(season.team_count) || 2));
        state.teams = Array.from({ length: blankCount }, () => newTeam());
      }
      state.teamCounter = state.teams.length;
      const keyByTeamId = new Map(bundle.teams.map((team, index) => [team.id, `team_${index + 1}`]));
      state.standings = {};
      bundle.standings.forEach(row => {
        const key = keyByTeamId.get(row.team_id);
        if (key) state.standings[key] = {
          played: row.played, won: row.won, drawn: row.drawn, lost: row.lost,
          goal_difference: row.goal_difference, points: row.points
        };
      });
      state.matches = bundle.matches.map(match => ({
        round_name: match.round_name || "Đi",
        home_team_key: keyByTeamId.get(match.home_team_id) || "",
        away_team_key: keyByTeamId.get(match.away_team_id) || "",
        home_score: match.home_score,
        away_score: match.away_score
      }));
      state.awards = {
        top_scorer_ids: [],
        best_player_id: null,
        best_goalkeeper_id: null,
        legacy_unresolved: []
      };
      const findCatalogPlayer = name => state.players.find(player =>
        normalizeName(player.display_name) === normalizeName(name)
      );
      bundle.awards.forEach(award => {
        if (award.award_type === "champion") {
          state.awards.champion_team_key = keyByTeamId.get(award.team_id) || "";
          return;
        }

        if (award.award_type === "top_scorer") {
          if (award.player_id && state.players.some(player => player.id === award.player_id)) {
            if (!state.awards.top_scorer_ids.includes(award.player_id)) {
              state.awards.top_scorer_ids.push(award.player_id);
            }
            return;
          }
          // Older seasons stored multiple names in one free-text field.
          const names = String(award.recipient_name || "").split(",").map(name => name.trim()).filter(Boolean);
          names.forEach(name => {
            const player = findCatalogPlayer(name);
            if (player) {
              if (!state.awards.top_scorer_ids.includes(player.id)) state.awards.top_scorer_ids.push(player.id);
            } else {
              state.awards.legacy_unresolved.push(name);
            }
          });
          return;
        }

        if (award.award_type === "best_player" || award.award_type === "best_goalkeeper") {
          const type = award.award_type;
          const player = award.player_id
            ? state.players.find(item => item.id === award.player_id)
            : findCatalogPlayer(award.recipient_name || "");
          if (player) state.awards[`${type}_id`] = player.id;
          else if (award.recipient_name) state.awards.legacy_unresolved.push(award.recipient_name);
        }
      });
      $("skipStandings").checked = bundle.standings.length === 0;
      $("skipMatches").checked = bundle.matches.length === 0;
      $("skipAwards").checked = bundle.awards.length === 0;
      state.existingGallery = bundle.media.filter(item => item.media_type === "gallery_image").map(item => ({
        url: item.media_url, caption: item.caption || ""
      }));
      const livestream = bundle.media.find(item => item.media_type === "livestream");
      $("seasonLivestreamUrl").value = livestream?.media_url || "";
      renderTeams();
      renderGallery();
      renderMatches();
      renderAwards();
      setMessage("seasonMessage", UI.msg`Đã tải dữ liệu ${season.title}. Khi lưu, dữ liệu mùa này sẽ được cập nhật theo form hiện tại.`, "success");
    } catch (error) {
      setMessage("seasonMessage", UI.msg`Không tải được mùa giải: ${error.message}`, "error");
    }
  }

  function collectStandings() {
    if ($("skipStandings").checked) return [];
    return state.teams.map((team, index) => {
      const row = state.standings[team.key] || {};
      return {
        team_key: team.key,
        rank_position: index + 1,
        played: row.played,
        won: row.won,
        drawn: row.drawn,
        lost: row.lost,
        goal_difference: row.goal_difference,
        points: row.points
      };
    });
  }

  function validateSeasonForm() {
    const mode = $("seasonMode").value;
    const teamCount = parseOptionalInt($("seasonTeamCount").value);
    const matchCount = parseOptionalInt($("seasonMatchCount").value);
    if (Number.isNaN(teamCount) || (teamCount !== null && (teamCount < 1 || teamCount > 100))) {
      throw new Error(UI.t("Số đội phải là số nguyên từ 1 đến 100."));
    }
    if (Number.isNaN(matchCount) || (matchCount !== null && (matchCount < 0 || matchCount > 1000))) {
      throw new Error(UI.t("Số trận phải là số nguyên từ 0 đến 1000."));
    }
    if ($("seasonStartDate").value && $("seasonEndDate").value && $("seasonEndDate").value < $("seasonStartDate").value) {
      throw new Error(UI.t("Ngày kết thúc không được trước ngày bắt đầu."));
    }
    if (!isValidUrl($("seasonMapUrl").value)) throw new Error(UI.t("Link Google Maps không hợp lệ."));
    if (!isValidUrl($("seasonLivestreamUrl").value)) throw new Error(UI.t("Link livestream không hợp lệ."));

    if (mode === "new") {
      if (!teamCount || teamCount < 2) throw new Error(UI.t("Mùa giải mới cần tối thiểu 2 đội."));
      if (teamCount > 12) throw new Error(UI.t("Phiên bản hiện tại hỗ trợ tối đa 12 đội cho chức năng chia team & lịch thi đấu."));
      const selectedFormat = $("seasonFormat").value;
      if (!ALLOWED_SEASON_FORMATS.includes(selectedFormat)) {
        throw new Error(UI.t("Hãy chọn một trong hai thể thức theo Luật thi đấu."));
      }
      if (selectedFormat === "Chia bảng đá knock-out" &&
          !(teamCount === 4 || (teamCount >= 6 && teamCount % 4 === 0))) {
        throw new Error(UI.t("Thể thức chia bảng đá knock-out chỉ áp dụng cho 4 đội hoặc từ 6 đội trở lên với số đội chia hết cho 4."));
      }
      return {
        mode,
        season_status: "ongoing",
        team_count: teamCount,
        format: selectedFormat,
        match_count: matchCount,
        start_date: $("seasonStartDate").value || null,
        end_date: $("seasonEndDate").value || null,
        venue_name: $("seasonVenue").value.trim() || null,
        venue_address: $("seasonVenueAddress").value.trim() || null,
        google_maps_url: $("seasonMapUrl").value.trim() || null,
        livestream_url: $("seasonLivestreamUrl").value.trim() || null,
        gallery: [],
        teams: [], standings: [], matches: [], awards: {}
      };
    }

    const seasonId = $("pastSeasonSelect").value;
    if (!seasonId) throw new Error(UI.t("Hãy chọn mùa giải đã qua cần nhập dữ liệu."));
    if (state.teams.length < 2) throw new Error(UI.t("Mùa giải đã qua cần ít nhất 2 đội."));
    const normalizedTeamNames = state.teams.map(team => normalizeName(team.name));
    if (normalizedTeamNames.some(name => !name)) throw new Error(UI.t("Tất cả đội phải có tên."));
    if (new Set(normalizedTeamNames).size !== normalizedTeamNames.length) throw new Error(UI.t("Tên đội bị trùng. Mỗi đội phải có tên riêng."));

    const allPlayerIds = [];
    state.teams.forEach(team => {
      if (!team.players.length) throw new Error(UI.msg`Đội "${team.name}" chưa có cầu thủ.`);
      team.players.forEach(player => allPlayerIds.push(player.player_id));
    });
    if (allPlayerIds.some(id => !id)) throw new Error(UI.t("Có cầu thủ chưa được chọn từ database."));
    if (new Set(allPlayerIds).size !== allPlayerIds.length) throw new Error(UI.t("Một cầu thủ đang được xếp vào nhiều đội trong cùng mùa giải."));

    if (teamCount !== null && teamCount !== state.teams.length) {
      throw new Error(UI.msg`Số đội khai báo (${teamCount}) phải bằng số đội đã tạo (${state.teams.length}).`);
    }

    const standings = collectStandings();
    if (standings.length) {
      const ranks = new Set();
      standings.forEach((row, index) => {
        const values = [row.played, row.won, row.drawn, row.lost, row.goal_difference, row.points];
        if (values.some(value => value === undefined || value === null || value === "" || !Number.isInteger(Number(value)))) {
          throw new Error(UI.msg`Bảng xếp hạng: vui lòng nhập đủ số liệu cho ${state.teams[index].name}.`);
        }
        if ([row.played, row.won, row.drawn, row.lost, row.points].some(value => Number(value) < 0)) {
          throw new Error(UI.msg`Bảng xếp hạng: số trận, thắng, hòa, thua và điểm không được âm (${state.teams[index].name}).`);
        }
        if (Number(row.won) + Number(row.drawn) + Number(row.lost) !== Number(row.played)) {
          throw new Error(UI.msg`Bảng xếp hạng: Thắng + Hòa + Thua phải bằng Số trận (${state.teams[index].name}).`);
        }
        ranks.add(index + 1);
      });
    }

    let matches = [];
    if (!$("skipMatches").checked) {
      if (!state.matches.length) throw new Error(UI.t("Đã chọn nhập kết quả trận đấu nhưng chưa thêm trận nào."));
      matches = state.matches.map((match, index) => {
        if (!match.home_team_key || !match.away_team_key) throw new Error(UI.msg`Trận ${index + 1}: hãy chọn đủ đội nhà và đội khách.`);
        if (match.home_team_key === match.away_team_key) throw new Error(UI.msg`Trận ${index + 1}: đội nhà và đội khách không được trùng nhau.`);
        if (match.home_score === "" || match.away_score === "" || match.home_score === null || match.away_score === null ||
            !Number.isInteger(Number(match.home_score)) || !Number.isInteger(Number(match.away_score)) ||
            Number(match.home_score) < 0 || Number(match.away_score) < 0) {
          throw new Error(UI.msg`Trận ${index + 1}: tỷ số phải là hai số nguyên không âm.`);
        }
        return {
          match_number: index + 1,
          round_name: match.round_name || "Đi",
          home_team_key: match.home_team_key,
          away_team_key: match.away_team_key,
          home_score: Number(match.home_score),
          away_score: Number(match.away_score)
        };
      });
    }

    const awards = {};
    if (!$("skipAwards").checked) {
      const champion = $("awardChampion").value;
      if (!champion) throw new Error(UI.t("Kết quả giải đấu: bắt buộc chọn đội vô địch."));
      if ((state.awards.legacy_unresolved || []).length) {
        throw new Error(UI.t("Có danh hiệu cũ chưa khớp danh mục cầu thủ. Hãy thêm cầu thủ vào database rồi tải lại mùa giải."));
      }
      awards.champion_team_key = champion;
      awards.top_scorer_player_ids = awardPlayerIds("top_scorer");
      awards.best_player_id = state.awards.best_player_id || null;
      awards.best_goalkeeper_id = state.awards.best_goalkeeper_id || null;

      const selectedAwardIds = [
        ...awards.top_scorer_player_ids,
        awards.best_player_id,
        awards.best_goalkeeper_id
      ].filter(Boolean);
      const missingAwardPlayer = selectedAwardIds.find(id => !state.players.some(player => player.id === id));
      if (missingAwardPlayer) throw new Error(UI.t("Có cầu thủ trong danh hiệu không còn trong danh mục database. Hãy chọn lại."));
    }

    const galleryCount = state.existingGallery.length + state.galleryFiles.length;
    if (galleryCount < 1) throw new Error(UI.t("Mùa giải đã qua bắt buộc phải có ít nhất một hình ảnh."));
    if (teamCount !== null && teamCount !== state.teams.length) throw new Error(UI.t("Số đội không khớp danh sách đội."));

    return {
      mode,
      season_id: seasonId,
      team_count: state.teams.length,
      format: $("seasonFormat").value || null,
      match_count: matchCount ?? (matches.length || null),
      start_date: $("seasonStartDate").value || null,
      end_date: $("seasonEndDate").value || null,
      venue_name: $("seasonVenue").value.trim() || null,
      venue_address: $("seasonVenueAddress").value.trim() || null,
      google_maps_url: $("seasonMapUrl").value.trim() || null,
      livestream_url: $("seasonLivestreamUrl").value.trim() || null,
      teams: state.teams.map(team => ({
        key: team.key,
        name: team.name.trim(),
        players: team.players.map(player => ({ player_id: player.player_id }))
      })),
      standings,
      matches,
      awards,
      gallery: state.existingGallery.map(item => item.url)
    };
  }

  async function handleSeasonSave(event) {
    event.preventDefault();
    const button = $("saveSeasonButton");
    button.disabled = true;
    button.textContent = UI.t("Đang lưu...");
    setMessage("seasonMessage", "");
    const uploadedPaths = [];
    let createdSeasonId = null;
    let creatingOngoingSeason = false;
    try {
      const payload = validateSeasonForm();
      const contentLocale=$("seasonInputLanguage").value;
      const changedTextFields=[];
      for(const field of ["venue_name","venue_address"]){
        const old=payload.mode==="past"&&state.loadedTextFields?.[field];
        if(old && (payload[field]||"")===(old.displayed||""))payload[field]=old.source;
        else changedTextFields.push(field);
      }
      creatingOngoingSeason = payload.mode === "new";
      const seasonNumber = payload.mode === "past"
        ? Number(state.seasons.find(item => item.id === payload.season_id)?.season_number || 0)
        : (state.seasons.reduce((max, item) => Math.max(max, Number(item.season_number) || 0), 0) + 1);

      for (const file of state.galleryFiles) {
        // Upload the original File object unchanged; gallery thumbnails are CSS-only previews.
        const uploaded = await window.TFC.uploadSeasonAsset(file, `seasons/${seasonNumber}/gallery`);
        uploadedPaths.push(uploaded.path);
        payload.gallery.push(uploaded.url);
      }

      const savedId = await window.TFC.saveSeason(payload);
      if (payload.mode === "new") createdSeasonId = savedId;
      if (creatingOngoingSeason) {
        await window.TFC.setNewSeasonStatus(savedId, "ongoing");
      }
      const translationResult=await window.TFC.translateSeasonAfterSave(savedId,contentLocale,changedTextFields);
      const savedTitle = payload.mode === "past"
        ? (state.seasons.find(item => item.id === payload.season_id)?.title || UI.t("Mùa giải"))
        : UI.msg`Mùa ${seasonNumber}`;

      clearNewGalleryFiles();
      setMessage("seasonMessage", UI.msg`Đã lưu ${savedTitle}. Đang quay về Dashboard...`, "success");
      window.dispatchEvent(new CustomEvent("tfc:season-saved", { detail: { title: savedTitle, id: savedId, translationPending:translationResult.pending } }));
      await loadSeasons();
      resetSeasonEditor();
      showTool("home");
    } catch (error) {
      if (uploadedPaths.length) await window.TFC.removeSeasonAssets(uploadedPaths);
      if (createdSeasonId && creatingOngoingSeason) {
        await loadSeasons().catch(() => {});
        setMessage("seasonMessage", UI.msg`Mùa giải đã được tạo nhưng chưa chuyển được sang trạng thái đang diễn ra: ${error.message}. Hãy thử cập nhật lại trạng thái.`, "error");
      } else {
        setMessage("seasonMessage", UI.msg`Không lưu được mùa giải: ${error.message}`, "error");
      }
      button.disabled = false;
      button.textContent = UI.t("Lưu mùa giải");
      return;
    }
    button.disabled = false;
    button.textContent = UI.t("Lưu mùa giải");
  }

  function handlePlayerNameInput() {
    const name = $("playerName").value;
    const normalized = normalizeName(name);
    const duplicate = normalized && state.players.some(player => normalizeName(player.display_name) === normalized);
    const hint = $("playerDuplicateMessage");
    if (duplicate) {
      hint.textContent = UI.t("Tên cầu thủ này đã tồn tại. Hãy kiểm tra danh mục bên dưới.");
      hint.classList.add("is-error");
    } else {
      hint.textContent = UI.t("Tên từ 2–60 ký tự. Hệ thống sẽ kiểm tra trùng tên.");
      hint.classList.remove("is-error");
    }
  }

  async function handlePlayerSave(event) {
    event.preventDefault();
    const button = $("savePlayerButton");
    button.disabled = true;
    button.textContent = UI.t("Đang lưu...");
    setMessage("playerMessage", "");
    try {
      const name = $("playerName").value.replace(/\s+/g, " ").trim();
      const image = $("playerPhoto").files[0];
      if (name.length < 2 || name.length > 60) throw new Error(UI.t("Tên cầu thủ phải từ 2 đến 60 ký tự."));
      if (!/^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N}\s.,'’\-_/()&+#]{1,59}$/u.test(name)) {
        throw new Error(UI.t("Tên có thể gồm chữ cái, số, dấu cách, dấu chấm, gạch nối và một số ký tự thông dụng."));
      }
      if (state.players.some(player => normalizeName(player.display_name) === normalizeName(name))) {
        throw new Error(UI.msg`Cầu thủ "${name}" đã tồn tại trong database.`);
      }
      const created = await window.TFC.createPlayer(name, image);
      await loadPlayers();
      $("playerForm").reset();
      $("playerPhotoPreviewWrap").hidden = true;
      if (state.playerPhotoObjectUrl) URL.revokeObjectURL(state.playerPhotoObjectUrl);
      state.playerPhotoObjectUrl = null;
      setMessage("playerMessage", UI.msg`Đã thêm cầu thủ "${created.display_name}" vào database.`, "success");
      $("playerDuplicateMessage").textContent = UI.t("Tên từ 2–60 ký tự. Hệ thống sẽ kiểm tra trùng tên.");
      $("playerDuplicateMessage").classList.remove("is-error");
    } catch (error) {
      setMessage("playerMessage", UI.msg`Không thêm được cầu thủ: ${error.message}`, "error");
    } finally {
      button.disabled = false;
      button.textContent = UI.t("Lưu cầu thủ");
    }
  }


  function liveSeasonName(season) {
    return TFCContent.title(season);
  }

  async function loadLiveSeasonChoices() {
    state.liveBundle = null;
    $("liveSeasonWorkspace").hidden = true;
    $("liveSeasonGateMessage").textContent = "";
    $("liveSeasonNoOngoing").hidden = true;
    $("liveSeasonPicker").hidden = false;

    const seasons = await window.TFC.listSeasons();
    state.seasons = seasons;
    const ongoing = seasons.filter(season => season.status === "ongoing");
    const select = $("liveSeasonSelect");

    if (!ongoing.length) {
      select.innerHTML = UI.t("<option value=\"\">-- Không có mùa đang diễn ra --</option>");
      $("liveSeasonPicker").hidden = true;
      $("liveSeasonNoOngoing").hidden = false;
      return;
    }

    select.innerHTML = UI.t("<option value=\"\">-- Chọn mùa giải --</option>") + ongoing.map(season =>
      `<option value="${escapeHtml(season.id)}">${escapeHtml(liveSeasonName(season))}</option>`
    ).join("");
    if (ongoing.length === 1) select.value = ongoing[0].id;
    setMessage("liveSeasonGateMessage", ongoing.length === 1
      ? UI.t("Tìm thấy một mùa giải đang diễn ra.")
      : UI.msg`Tìm thấy ${ongoing.length} mùa giải đang diễn ra. Hãy chọn mùa cần cập nhật.`);
  }

  function rosterForTeam(teamId) {
    const bundlePlayers = state.liveBundle?.players || [];
    const seen = new Set();
    return bundlePlayers.filter(player => {
      if (player.team_id !== teamId || !player.player_id || seen.has(player.player_id)) return false;
      seen.add(player.player_id);
      return true;
    }).sort((a, b) => String(a.player_name || "").localeCompare(String(b.player_name || ""), "vi"));
  }

  function populateLiveAwardSelects() {
    const allPlayers = [];
    const seen = new Set();
    (state.liveBundle?.players || []).forEach(player => {
      if (!player.player_id || seen.has(player.player_id)) return;
      seen.add(player.player_id);
      allPlayers.push(player);
    });
    allPlayers.sort((a, b) => String(a.player_name || "").localeCompare(String(b.player_name || ""), "vi"));
    const options = UI.t("<option value=\"\">-- Chọn cầu thủ --</option>") + allPlayers.map(player =>
      `<option value="${escapeHtml(player.player_id)}">${escapeHtml(player.player_name)}</option>`
    ).join("");
    $("liveBestPlayer").innerHTML = options;
    $("liveBestGoalkeeper").innerHTML = options;

    const bestPlayer = (state.liveBundle.awards || []).find(item => item.award_type === "best_player");
    const bestGoalkeeper = (state.liveBundle.awards || []).find(item => item.award_type === "best_goalkeeper");
    $("liveBestPlayer").value = bestPlayer?.player_id || "";
    $("liveBestGoalkeeper").value = bestGoalkeeper?.player_id || "";
  }

  function renderLiveGoalPicker(match, teamId, label) {
    const roster = rosterForTeam(teamId);
    const options = roster.map(player =>
      `<option value="${escapeHtml(player.player_id)}">${escapeHtml(player.player_name)}</option>`
    ).join("");
    return UI.msg`
      <div class="live-goal-picker" data-goal-picker="${escapeHtml(teamId)}" hidden>
        <label class="season-field">Tìm cầu thủ ghi bàn cho ${escapeHtml(label)}
          <input type="search" data-goal-search="${escapeHtml(teamId)}" placeholder="Gõ tên để tìm nhanh..." autocomplete="off">
        </label>
        <select size="5" data-goal-player="${escapeHtml(teamId)}" aria-label="Chọn cầu thủ ghi bàn">
          ${options || UI.t("<option value=\"\">Đội chưa có cầu thủ trong database</option>")}
        </select>
        <button type="button" class="admin-primary" data-action="confirm-live-goal" data-match-id="${escapeHtml(match.id)}" data-team-id="${escapeHtml(teamId)}">Xác nhận bàn thắng</button>
      </div>
    `;
  }

  function renderLiveMatches() {
    const target = $("liveMatchesList");
    const bundle = state.liveBundle;
    if (!target || !bundle) return;

    const teamsById = new Map(bundle.teams.map(team => [team.id, team]));
    const matches = [...bundle.matches].sort((a, b) =>
      (Number(a.sort_order) - Number(b.sort_order)) ||
      ((Number(a.match_number) || 999999) - (Number(b.match_number) || 999999)) ||
      String(a.created_at || "").localeCompare(String(b.created_at || ""))
    );
    const nextMatch = matches.find(match => match.status !== "completed") || null;
    const completedCount = matches.filter(match => match.status === "completed").length;
    $("liveMatchProgress").textContent = UI.msg`${completedCount} / ${matches.length} trận`;

    target.innerHTML = matches.map((match, index) => {
      const home = teamsById.get(match.home_team_id);
      const away = teamsById.get(match.away_team_id);
      const isCurrent = nextMatch?.id === match.id;
      const isCompleted = match.status === "completed";
      const waitingForQualifier = (!match.home_team_id || !match.away_team_id) &&
        !!(match.home_qualifier || match.away_qualifier);
      const canEdit = isCurrent && !waitingForQualifier &&
        !!match.home_team_id && !!match.away_team_id &&
        ["scheduled", "in_progress"].includes(match.status);
      const homeScore = Number(match.home_score ?? 0);
      const awayScore = Number(match.away_score ?? 0);
      const statusText = isCompleted ? UI.t("Đã kết thúc")
        : waitingForQualifier ? UI.t("Chờ xác định đội")
        : canEdit ? (match.status === "in_progress" ? UI.t("Đang cập nhật") : UI.t("Chờ cập nhật"))
        : isCurrent ? UI.t("Cần xử lý trạng thái")
        : UI.t("Chờ trận trước");
      const qualifierNames = {
        A1: UI.t("Nhất bảng A"), B2: UI.t("Nhì bảng B"), B1: UI.t("Nhất bảng B"), A2: UI.t("Nhì bảng A"),
        "Losing SF1": UI.t("Thua bán kết 1"), "Losing SF2": UI.t("Thua bán kết 2"),
        "Winning SF1": UI.t("Thắng bán kết 1"), "Winning SF2": UI.t("Thắng bán kết 2")
      };
      const homeLabel = home?.team_name || qualifierNames[match.home_qualifier] || UI.t("Đội nhà");
      const awayLabel = away?.team_name || qualifierNames[match.away_qualifier] || UI.t("Đội khách");
      const isKnockoutMatch = ["semifinal", "third_place", "final"].includes(match.stage_type);
      const needsPenaltyWinner = canEdit && isKnockoutMatch && homeScore === awayScore;
      const goals = (bundle.goals || []).filter(goal => goal.match_id === match.id);
      const goalRows = goals.map(goal => {
        const teamName = teamsById.get(goal.team_id)?.team_name || UI.t("Đội");
        return `<div class="live-goal-event">
          <span>⚽ <span data-player-profile="${escapeHtml(goal.player_id)}" role="button" tabindex="0">${escapeHtml(goal.player_name)}</span> <small>(${escapeHtml(teamName)})</small></span>
          ${canEdit ? UI.msg`<button type="button" class="text-danger-button" data-action="remove-live-goal" data-goal-id="${escapeHtml(goal.id)}" title="Gỡ bàn thắng">Gỡ</button>` : ""}
        </div>`;
      }).join("");

      return UI.msg`
        <article class="live-match-card ${isCompleted ? "is-completed" : canEdit ? "is-current" : "is-locked"}">
          <div class="live-match-card-head">
            <strong>Trận ${escapeHtml(match.match_number || index + 1)}${match.round_name ? ` · ${escapeHtml(TFCContent.fixed(match.round_name))}` : ""}</strong>
            <span class="season-status ${isCompleted ? "season-status-completed" : canEdit ? "season-status-ongoing" : "season-status-upcoming"}">${statusText}</span>
          </div>
          <div class="live-scoreboard">
            <div><strong>${escapeHtml(homeLabel)}</strong><span>${homeScore}</span></div>
            <b>:</b>
            <div><strong>${escapeHtml(awayLabel)}</strong><span>${awayScore}</span></div>
          </div>
          ${goalRows ? `<div class="live-goal-events">${goalRows}</div>` : UI.t("<p class=\"muted tiny live-no-goals\">Chưa ghi nhận người ghi bàn.</p>")}
          ${canEdit ? UI.msg`
            <div class="live-score-actions">
              <div class="live-score-side">
                <button type="button" class="admin-secondary" data-action="open-live-goal-picker" data-team-id="${escapeHtml(match.home_team_id)}">＋ Bàn thắng · ${escapeHtml(homeLabel)}</button>
                ${renderLiveGoalPicker(match, match.home_team_id, homeLabel)}
              </div>
              <div class="live-score-side">
                <button type="button" class="admin-secondary" data-action="open-live-goal-picker" data-team-id="${escapeHtml(match.away_team_id)}">＋ Bàn thắng · ${escapeHtml(awayLabel)}</button>
                ${renderLiveGoalPicker(match, match.away_team_id, awayLabel)}
              </div>
            </div>
            ${needsPenaltyWinner ? UI.msg`
              <label class="field-hint">Tỷ số hòa: chọn đội thắng sau loạt luân lưu
                <select data-knockout-winner="${escapeHtml(match.id)}">
                  <option value="">-- Chọn đội thắng --</option>
                  <option value="${escapeHtml(match.home_team_id)}">${escapeHtml(homeLabel)}</option>
                  <option value="${escapeHtml(match.away_team_id)}">${escapeHtml(awayLabel)}</option>
                </select>
              </label>
            ` : ""}
            <button type="button" class="admin-primary live-complete-match" data-action="complete-live-match" data-match-id="${escapeHtml(match.id)}">Xác nhận trận đấu kết thúc →</button>
          ` : waitingForQualifier
            ? UI.t("<p class=\"muted tiny\">Suất thi đấu sẽ tự xác định sau khi hoàn tất vòng trước.</p>")
            : isCurrent ? UI.t("<p class=\"field-hint is-error\">Trận đấu đang bị hoãn hoặc hủy. Cần xử lý trạng thái trận trước khi đi tiếp.</p>")
            : isCompleted ? "" : UI.t("<p class=\"muted tiny\">Trận này sẽ mở sau khi trận phía trên kết thúc.</p>")}
        </article>
      `;
    }).join("");

    if (!matches.length) {
      target.innerHTML = UI.t("<div class=\"live-empty-state\"><strong>Chưa có lịch thi đấu trong database.</strong><p class=\"muted tiny\">Vui lòng chia team & bảng đấu cho mùa giải trước.</p></div>");
    } else if (completedCount === matches.length) {
      target.insertAdjacentHTML("beforeend", UI.t("<div class=\"live-all-complete\">Đã hoàn thành toàn bộ lịch thi đấu. Có thể xác nhận kết thúc giải đấu.</div>"));
    }

    $("finishLiveSeasonButton").disabled = !matches.length || completedCount !== matches.length;
  }

  async function loadLiveSeasonWorkspace() {
    const seasonId = $("liveSeasonSelect").value;
    if (!seasonId) {
      setMessage("liveSeasonGateMessage", UI.t("Hãy chọn mùa giải cần cập nhật."), "error");
      return;
    }
    state.liveBundle = null;
    const button = $("loadLiveSeasonButton");
    button.disabled = true;
    button.textContent = UI.t("Đang kiểm tra...");
    setMessage("liveSeasonGateMessage", "");
    $("liveSeasonWorkspace").hidden = true;
    try {
      const bundle = await window.TFC.getSeasonBundle(seasonId);
      const rosterPlayers = (bundle.players || []).filter(player => player.player_id);
      const teamsHavePlayers = bundle.teams.length >= 2 &&
        bundle.teams.every(team => rosterPlayers.some(player => player.team_id === team.id));
      const teamsMatchDeclaredCount = !bundle.season.team_count ||
        Number(bundle.season.team_count) === bundle.teams.length;
      const fixturesAreValid = bundle.matches.length > 0 && bundle.matches.every(match => {
        const hasTeams = match.home_team_id && match.away_team_id &&
          match.home_team_id !== match.away_team_id;
        const isValidQualifier = ["semifinal", "third_place", "final"].includes(match.stage_type) &&
          !match.home_team_id && !match.away_team_id &&
          !!match.home_qualifier && !!match.away_qualifier;
        return hasTeams || isValidQualifier;
      });
      if (bundle.teams.length < 2 || !fixturesAreValid || !teamsMatchDeclaredCount) {
        throw new Error(UI.t("Vui lòng chia team & bảng đấu cho mùa giải trước."));
      }
      if (!teamsHavePlayers) {
        throw new Error(UI.t("Đã có danh sách đội nhưng chưa có danh sách cầu thủ từ database cho từng đội. Vui lòng hoàn tất chia team & bảng đấu trước."));
      }
      state.liveBundle = bundle;
      $("liveSeasonTitle").textContent = liveSeasonName(bundle.season);
      const livestream = bundle.media.find(item => item.media_type === "livestream");
      $("liveLivestreamUrl").value = livestream?.media_url || "";
      populateLiveAwardSelects();
      renderLiveMatches();
      $("liveSeasonWorkspace").hidden = false;
      setMessage("liveSeasonGateMessage", UI.t("Đã kiểm tra đội hình và lịch thi đấu. Có thể cập nhật."), "success");
    } catch (error) {
      setMessage("liveSeasonGateMessage", error.message, "error");
    } finally {
      button.disabled = false;
      button.textContent = UI.t("Tiếp tục →");
    }
  }

  async function refreshLiveSeasonBundle() {
    if (!state.liveBundle?.season?.id) return;
    state.liveBundle = await window.TFC.getSeasonBundle(state.liveBundle.season.id);
    populateLiveAwardSelects();
    renderLiveMatches();
  }

  async function saveLiveLivestream() {
    const button = $("saveLiveLivestreamButton");
    const url = $("liveLivestreamUrl").value.trim();
    if (url && !isValidUrl(url)) {
      setMessage("liveLivestreamMessage", UI.t("Link livestream không hợp lệ. Hãy nhập URL http hoặc https."), "error");
      return;
    }
    button.disabled = true;
    button.textContent = UI.t("Đang lưu...");
    setMessage("liveLivestreamMessage", "");
    try {
      await window.TFC.updateSeasonLivestream(state.liveBundle.season.id, url);
      await refreshLiveSeasonBundle();
      setMessage("liveLivestreamMessage", url ? UI.t("Đã cập nhật link livestream. Viewer sẽ nhận link mới khi tải lại trang.") : UI.t("Đã gỡ link livestream."), "success");
    } catch (error) {
      setMessage("liveLivestreamMessage", UI.msg`Không lưu được link: ${error.message}`, "error");
    } finally {
      button.disabled = false;
      button.textContent = UI.t("Lưu link");
    }
  }

  async function handleLiveMatchesClick(event) {
    const button = event.target.closest("[data-action]");
    if (!button) return;
    const action = button.dataset.action;

    if (action === "open-live-goal-picker") {
      const teamId = button.dataset.teamId;
      const picker = $("liveMatchesList").querySelector(`[data-goal-picker="${teamId}"]`);
      if (!picker) return;
      const willOpen = picker.hidden;
      $("liveMatchesList").querySelectorAll("[data-goal-picker]").forEach(item => { item.hidden = true; });
      picker.hidden = !willOpen;
      if (willOpen) picker.querySelector("input[type=search]")?.focus();
      return;
    }

    if (action === "confirm-live-goal") {
      const teamId = button.dataset.teamId;
      const matchId = button.dataset.matchId;
      const select = $("liveMatchesList").querySelector(`[data-goal-player="${teamId}"]`);
      if (!select?.value) {
        setMessage("liveMatchMessage", UI.t("Hãy tìm và chọn cầu thủ ghi bàn trước."), "error");
        return;
      }
      button.disabled = true;
      button.textContent = UI.t("Đang lưu...");
      try {
        await window.TFC.addMatchGoal(matchId, teamId, select.value);
      } catch (error) {
        setMessage("liveMatchMessage", UI.msg`Không cập nhật được bàn thắng: ${error.message}`, "error");
        button.disabled = false;
        button.textContent = UI.t("Xác nhận bàn thắng");
        return;
      }
      try {
        await refreshLiveSeasonBundle();
        setMessage("liveMatchMessage", UI.t("Đã cộng 1 bàn thắng và lưu người ghi bàn."), "success");
      } catch (error) {
        setMessage("liveMatchMessage", UI.msg`Bàn thắng đã được lưu. Không tải lại được dữ liệu hiển thị: ${error.message}. Hãy tải lại phần quản lý trước khi thao tác tiếp.`, "error");
      }
      return;
    }

    if (action === "remove-live-goal") {
      if (!window.confirm(UI.t("Gỡ bàn thắng này và trừ lại tỷ số?"))) return;
      button.disabled = true;
      try {
        await window.TFC.removeMatchGoal(button.dataset.goalId);
        await refreshLiveSeasonBundle();
        setMessage("liveMatchMessage", UI.t("Đã gỡ bàn thắng và cập nhật lại tỷ số."), "success");
      } catch (error) {
        setMessage("liveMatchMessage", UI.msg`Không gỡ được bàn thắng: ${error.message}`, "error");
        button.disabled = false;
      }
      return;
    }

    if (action === "complete-live-match") {
      if (!window.confirm(UI.t("Xác nhận trận đấu đã kết thúc? Sau bước này trận sẽ bị khóa và mở trận kế tiếp."))) return;
      button.disabled = true;
      button.textContent = UI.t("Đang xác nhận...");
      const winnerSelect = $("liveMatchesList").querySelector(`[data-knockout-winner="${button.dataset.matchId}"]`);
      if (winnerSelect && !winnerSelect.value) {
        setMessage("liveMatchMessage", UI.t("Trận knock-out đang hòa. Hãy chọn đội thắng sau loạt luân lưu."), "error");
        return;
      }
      try {
        await window.TFC.completeSeasonMatch(button.dataset.matchId, winnerSelect?.value || null);
      } catch (error) {
        setMessage("liveMatchMessage", UI.msg`Không thể kết thúc trận: ${error.message}`, "error");
        button.disabled = false;
        button.textContent = UI.t("Xác nhận trận đấu kết thúc →");
        return;
      }
      try {
        await refreshLiveSeasonBundle();
        setMessage("liveMatchMessage", UI.t("Đã kết thúc trận. Trận tiếp theo đã được mở."), "success");
      } catch (error) {
        setMessage("liveMatchMessage", UI.msg`Trận đã được kết thúc trong database, nhưng không tải lại được giao diện: ${error.message}. Hãy tải lại phần quản lý trước khi thao tác tiếp.`, "error");
      }
    }
  }

  async function finishLiveSeason() {
    const button = $("finishLiveSeasonButton");
    const bestPlayerId = $("liveBestPlayer").value;
    const bestGoalkeeperId = $("liveBestGoalkeeper").value;
    if (!window.confirm(UI.t("Xác nhận kết thúc toàn bộ mùa giải? Hệ thống sẽ tự tính đội vô địch và tất cả cầu thủ đồng vua phá lưới. Hai danh hiệu cá nhân có thể để trống."))) return;
    button.disabled = true;
    button.textContent = UI.t("Đang kết thúc...");
    setMessage("finishLiveSeasonMessage", "");
    try {
      await window.TFC.finishOngoingSeason(state.liveBundle.season.id, bestPlayerId, bestGoalkeeperId);
      await loadSeasons();
      state.liveBundle = null;
      showTool("home");
      window.alert(UI.t("Đã kết thúc mùa giải! Đội vô địch và danh sách vua phá lưới đã được tự động tính từ dữ liệu trận đấu. Các hình ảnh có thể bổ sung sau."));
    } catch (error) {
      setMessage("finishLiveSeasonMessage", UI.msg`Không thể kết thúc mùa giải: ${error.message}`, "error");
    } finally {
      button.disabled = false;
      button.textContent = UI.t("Xác nhận giải đấu kết thúc");
    }
  }

  function wireEvents() {
    $("openSeasonCreate").addEventListener("click", () => {
      resetSeasonEditor();
      showTool("create");
      updateModeUI();
    });
    $("seasonExistingList").addEventListener("click", handleExistingSeasonListClick);
    $("openSeasonLiveUpdate").addEventListener("click", () => showTool("live"));
    $("loadLiveSeasonButton").addEventListener("click", loadLiveSeasonWorkspace);
    $("saveLiveLivestreamButton").addEventListener("click", saveLiveLivestream);
    $("liveMatchesList").addEventListener("click", handleLiveMatchesClick);
    $("liveMatchesList").addEventListener("input", event => {
      const teamId = event.target.dataset.goalSearch;
      if (!teamId) return;
      const select = $("liveMatchesList").querySelector(`[data-goal-player="${teamId}"]`);
      const query = normalizeName(event.target.value);
      Array.from(select?.options || []).forEach(option => {
        option.hidden = !!query && !normalizeName(option.textContent).includes(query);
      });
      const firstVisible = Array.from(select?.options || []).find(option => !option.hidden && option.value);
      if (firstVisible && !Array.from(select.options).some(option => option.selected && !option.hidden)) {
        select.value = firstVisible.value;
      }
    });
    $("finishLiveSeasonButton").addEventListener("click", finishLiveSeason);
    $("openPlayerCreate").addEventListener("click", () => showTool("player"));
    document.querySelectorAll("[data-back-season-home]").forEach(button => button.addEventListener("click", () => showTool("home")));

    $("playerForm").addEventListener("submit", handlePlayerSave);
    $("playerName").addEventListener("input", handlePlayerNameInput);
    $("playerSearch").addEventListener("input", renderPlayerCatalog);
    let photoPlayerId = null, photoBusy = false;
    $("playerCatalog").addEventListener("click", event => {
      const button = event.target.closest("[data-catalog-photo]");
      if (!button || photoBusy) return;
      photoPlayerId = button.dataset.catalogPhoto;
      $("catalogPhotoInput").value = "";
      $("catalogPhotoInput").click();
    });
    $("catalogPhotoInput").addEventListener("change", async () => {
      const file = $("catalogPhotoInput").files[0], id = photoPlayerId;
      if (!file || !id || photoBusy) return;
      photoBusy = true;
      setMessage("catalogPhotoMessage", UI.t("Đang tải ảnh..."));
      try {
        await window.TFC.updatePlayerPhoto(id, file);
        await loadPlayers();
        setMessage("catalogPhotoMessage", UI.t("Đã cập nhật ảnh cầu thủ."), "success");
      } catch (error) { setMessage("catalogPhotoMessage", error.message, "error"); }
      finally { photoBusy = false; $("catalogPhotoInput").value = ""; }
    });
    $("clearPlayerPhoto").addEventListener("click",()=>{ $("playerPhoto").value="";$("playerPhoto").dispatchEvent(new Event("change")); });
    $("playerPhoto").addEventListener("change", () => {
      const file = $("playerPhoto").files[0];
      if (state.playerPhotoObjectUrl) URL.revokeObjectURL(state.playerPhotoObjectUrl);
      state.playerPhotoObjectUrl = file ? URL.createObjectURL(file) : null;
      $("playerPhotoPreviewWrap").hidden = !file;
      if (file) $("playerPhotoPreview").src = state.playerPhotoObjectUrl;
    });

    $("seasonMode").addEventListener("change", updateModeUI);
    $("seasonTeamCount").addEventListener("input", updateSeasonFormatAvailability);
    $("pastSeasonSelect").addEventListener("change", loadSelectedSeason);
    $("addTeamButton").addEventListener("click", () => {
      syncTeamNamesFromDOM();
      state.teams.push(newTeam());
      renderTeams();
    });
    $("seasonTeamsEditor").addEventListener("input", event => {
      const key = event.target.dataset.teamName;
      if (!key) return;
      const team = state.teams.find(item => item.key === key);
      if (team) {
        team.name = event.target.value;
        $("seasonTeamCount").value = String(state.teams.length);
        renderStandings();
        renderMatches();
        renderAwards();
      }
    });
    $("seasonTeamsEditor").addEventListener("change", event => {
      const key = event.target.dataset.teamName;
      if (!key) return;
      const team = state.teams.find(item => item.key === key);
      if (team) team.name = event.target.value;
    });
    $("seasonTeamsEditor").addEventListener("click", event => {
      const button = event.target.closest("[data-action]");
      if (!button) return;

      // The team editor is re-rendered after adding/removing a player or team.
      // Read current input values first so no typed team name is discarded.
      syncTeamNamesFromDOM();

      const teamKey = button.dataset.teamKey;
      const team = state.teams.find(item => item.key === teamKey);
      if (button.dataset.action === "remove-team") {
        state.teams = state.teams.filter(item => item.key !== teamKey);
        renderTeams();
      } else if (button.dataset.action === "remove-player" && team) {
        team.players.splice(Number(button.dataset.playerIndex), 1);
        renderTeams();
      } else if (button.dataset.action === "add-player-to-team" && team) {
        const select = $("seasonTeamsEditor").querySelector(`[data-player-select="${teamKey}"]`);
        const player = state.players.find(item => item.id === select?.value);
        if (!player) {
          setMessage("seasonMessage", UI.t("Chọn một cầu thủ trong danh mục trước."), "error");
          return;
        }
        if (state.teams.some(other => other.players.some(item => item.player_id === player.id))) {
          setMessage("seasonMessage", UI.msg`${player.display_name} đã nằm trong một đội của mùa này.`, "error");
          return;
        }
        team.players.push({ player_id: player.id, display_name: player.display_name, photo_url: player.photo_url });
        renderTeams();
        setMessage("seasonMessage", "");
      }
    });

    $("skipStandings").addEventListener("change", renderStandings);
    $("standingsEntry").addEventListener("input", event => {
      const teamKey = event.target.dataset.teamKey;
      const field = event.target.dataset.standingField;
      if (!teamKey || !field) return;
      state.standings[teamKey] ||= {};
      state.standings[teamKey][field] = event.target.value;
    });

    $("skipMatches").addEventListener("change", () => {
      if (!$("skipMatches").checked && !state.matches.length) {
        state.matches.push({ round_name: "Đi", home_team_key: "", away_team_key: "", home_score: "", away_score: "" });
      }
      renderMatches();
    });
    $("addMatchButton").addEventListener("click", () => {
      $("skipMatches").checked = false;
      state.matches.push({ round_name: "Đi", home_team_key: "", away_team_key: "", home_score: "", away_score: "" });
      renderMatches();
    });
    $("matchesEntry").addEventListener("input", event => {
      const row = event.target.closest("[data-match-index]");
      const field = event.target.dataset.matchField;
      if (!row || !field) return;
      state.matches[Number(row.dataset.matchIndex)][field] = event.target.value;
    });
    $("matchesEntry").addEventListener("change", event => {
      const row = event.target.closest("[data-match-index]");
      const field = event.target.dataset.matchField;
      if (!row || !field) return;
      state.matches[Number(row.dataset.matchIndex)][field] = event.target.value;
    });
    $("matchesEntry").addEventListener("click", event => {
      const button = event.target.closest('[data-action="remove-match"]');
      if (!button) return;
      state.matches.splice(Number(button.dataset.matchIndex), 1);
      renderMatches();
    });

    $("skipAwards").addEventListener("change", renderAwards);
    $("awardsEntry").addEventListener("change", event => {
      if (event.target.id === "awardChampion") state.awards.champion_team_key = event.target.value;
    });
    $("awardsEntry").addEventListener("focusin", event => {
      const search = event.target.closest("[data-award-search]");
      if (!search) return;
      const root = search.closest("[data-award-picker]");
      root.classList.add("is-open");
      renderAwardPlayerPicker(root.dataset.awardPicker);
    });
    $("awardsEntry").addEventListener("input", event => {
      const search = event.target.closest("[data-award-search]");
      if (!search) return;
      const root = search.closest("[data-award-picker]");
      root.classList.add("is-open");
      renderAwardPlayerPicker(root.dataset.awardPicker);
    });
    $("awardsEntry").addEventListener("click", event => {
      const selectButton = event.target.closest("[data-award-select]");
      if (selectButton) {
        selectAwardPlayer(selectButton.dataset.awardSelect, selectButton.dataset.playerId);
        return;
      }
      const removeButton = event.target.closest("[data-award-remove]");
      if (removeButton) {
        removeAwardPlayer(removeButton.dataset.awardRemove, removeButton.dataset.playerId);
        return;
      }
      const root = event.target.closest("[data-award-picker]");
      if (root) {
        root.classList.add("is-open");
        renderAwardPlayerPicker(root.dataset.awardPicker);
      }
    });
    document.addEventListener("click", event => {
      if (event.target.closest("[data-award-picker]")) return;
      document.querySelectorAll("[data-award-picker].is-open").forEach(root => {
        root.classList.remove("is-open");
        const options = root.querySelector("[data-award-options]");
        if (options) options.hidden = true;
      });
    });

    $("seasonGalleryFiles").addEventListener("change", event => {
      const files = Array.from(event.target.files || []);
      const invalid = files.find(file => !["image/jpeg","image/png","image/webp","image/gif"].includes(file.type) || file.size <= 0 || file.size > 10 * 1024 * 1024);
      if (invalid) {
        setMessage("seasonMessage", UI.msg`File "${invalid.name}" không hợp lệ hoặc vượt quá 10 MB.`, "error");
        event.target.value = "";
        return;
      }
      state.galleryFiles.push(...files);
      event.target.value = "";
      renderGallery();
    });
    $("seasonGalleryPreview").addEventListener("click", event => {
      const button = event.target.closest("[data-action]");
      if (!button) return;
      const index = Number(button.dataset.galleryIndex);
      if (button.dataset.action === "remove-existing-gallery") state.existingGallery.splice(index, 1);
      if (button.dataset.action === "remove-new-gallery") {
        const removed = state.galleryFiles.splice(index, 1)[0];
        const previewUrl = removed && state.galleryPreviewUrls.get(removed);
        if (previewUrl) URL.revokeObjectURL(previewUrl);
      }
      renderGallery();
    });

    $("seasonForm").addEventListener("submit", handleSeasonSave);
  }

  async function init() {
    if (state.initialized) return;
    state.initialized = true;
    wireEvents();
    try {
      $("seasonDbState").textContent = UI.t("Đang tải dữ liệu...");
      await Promise.all([loadPlayers(), loadSeasons()]);
      $("seasonDbState").textContent = UI.t("Database đã kết nối");
    } catch (error) {
      $("seasonDbState").textContent = UI.t("Lỗi database");
      $("seasonExistingList").innerHTML = UI.msg`<p class="muted tiny">Không tải được dữ liệu. Kiểm tra đã chạy seasons_admin_migration.sql chưa. Chi tiết: ${escapeHtml(error.message)}</p>`;
      setMessage("seasonMessage", UI.msg`Không tải được dữ liệu mùa giải: ${error.message}`, "error");
    }
  }

  async function openHome() {
    await init();
    showTool("home");
    loadSeasons().catch(error => console.warn(error));
  }

  window.TFCSeasons = { init, openHome };
})();
