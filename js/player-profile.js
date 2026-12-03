(() => {
  const $ = id => document.getElementById(id);
  const lang = () => window.siteLang || window.TFCContent?.lang?.() || document.documentElement.lang || "vi";
  const text = (vi, en) => lang() === "en" ? en : vi;
  const esc = value => String(value ?? "").replace(/[&<>"']/g, ch => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[ch]));
  const safeUrl = value => {
    if (!String(value || "").trim()) return "";
    try { const url = new URL(String(value || ""), location.href); return ["http:","https:"].includes(url.protocol) ? url.href : ""; }
    catch { return ""; }
  };
  let profiles = null;
  let loadPromise = null;
  let searchTerm = "";

  function ensureModal() {
    let modal = $("playerProfileModal");
    if (modal) return modal;
    modal = document.createElement("div");
    modal.id = "playerProfileModal";
    modal.className = "player-profile-backdrop";
    modal.hidden = true;
    modal.innerHTML = `
      <section class="player-profile-dialog" role="dialog" aria-modal="true" aria-labelledby="playerProfileName">
        <button type="button" class="player-profile-close" data-profile-close aria-label="Close">×</button>
        <div id="playerProfileContent"></div>
      </section>`;
    modal.addEventListener("click", event => {
      if (event.target === modal || event.target.closest("[data-profile-close]")) closeProfile();
    });
    document.addEventListener("keydown", event => {
      if (event.key === "Escape" && !modal.hidden) closeProfile();
    });
    document.body.append(modal);
    return modal;
  }

  function renderAvatar(player, className = "player-profile-avatar") {
    const photo = safeUrl(player.photo_url);
    return photo
      ? `<img class="${className}" src="${esc(photo)}" alt="${esc(player.display_name)}" loading="lazy">`
      : `<span class="${className} player-profile-avatar-fallback" aria-hidden="true">${esc(String(player.display_name || "?").trim().split(/\s+/).slice(-2).map(part => part[0] || "").join("").toUpperCase())}</span>`;
  }

  function seasonLabel(season) {
    return window.TFCContent?.title?.(season, lang()) ||
      season?.title || (season?.season_number ? `${text("Mùa","Season")} ${season.season_number}` : text("Mùa giải","Season"));
  }
  function awardLabel(award) {
    const labels = {
      top_scorer: ["Vua phá lưới", "Top scorer"],
      best_player: ["Cầu thủ xuất sắc nhất", "Best player"],
      best_goalkeeper: ["Thủ môn xuất sắc nhất", "Best goalkeeper"]
    };
    const pair = labels[award.award_type];
    return pair ? text(pair[0], pair[1]) : (award.label || award.award_type || "");
  }

  function renderProfile(profile) {
    const awards = profile.awards || [];
    const champions = profile.champion_seasons || [];
    const content = $("playerProfileContent");
    content.innerHTML = `
      <header class="player-profile-heading">
        ${renderAvatar(profile, "player-profile-hero-avatar")}
        <div class="player-profile-heading-copy">
          <p class="player-profile-eyebrow">TRUECHIP FOOTBALL · PLAYER PROFILE</p>
          <h2 id="playerProfileName">${esc(profile.display_name)}</h2>
          <span>${text("Hồ sơ cầu thủ","Player profile")}</span>
        </div>
      </header>
      <div class="player-profile-stats">
        <article><span>🏟️</span><strong>${Number(profile.season_count) || 0}</strong><small>${text("Mùa tham dự","Seasons played")}</small></article>
        <article><span>⚽</span><strong>${Number(profile.total_goals) || 0}</strong><small>${text("Bàn thắng","Goals scored")}</small></article>
      </div>
      <section class="player-profile-section">
        <h3>🏅 ${text("Danh hiệu cá nhân","Individual awards")}</h3>
        ${awards.length ? `<ul class="player-profile-awards">${awards.map(award => `
          <li><span class="player-profile-award-name">${esc(awardLabel(award))}</span><small>${esc(seasonLabel(award))}</small></li>
        `).join("")}</ul>` : `<p class="player-profile-empty">${text("Chưa có danh hiệu cá nhân được ghi nhận.","No individual awards recorded.")}</p>`}
      </section>
      <section class="player-profile-section">
        <h3>🏆 ${text("Các mùa vô địch","Championship seasons")}</h3>
        ${champions.length ? `<div class="player-profile-champions">${champions.map(season => `<span>${esc(seasonLabel(season))}</span>`).join("")}</div>` : `<p class="player-profile-empty">${text("Chưa có mùa vô địch được ghi nhận.","No championship seasons recorded.")}</p>`}
      </section>
      <section class="player-profile-section player-profile-seasons">
        <h3>📅 ${text("Các mùa đã tham dự","Seasons played")}</h3>
        ${(profile.seasons || []).length ? `<div class="player-profile-champions">${profile.seasons.map(season => `<span>${esc(seasonLabel(season))}</span>`).join("")}</div>` : `<p class="player-profile-empty">${text("Chưa có dữ liệu tham dự mùa giải.","No season participation data.")}</p>`}
      </section>`;
    const modal = ensureModal();
    modal.hidden = false;
    document.body.classList.add("player-profile-open");
    modal.querySelector(".player-profile-close")?.focus();
  }

  function closeProfile() {
    const modal = $("playerProfileModal");
    if (!modal) return;
    modal.hidden = true;
    document.body.classList.remove("player-profile-open");
  }

  async function loadProfiles(force = false) {
    if (profiles && !force) return profiles;
    if (loadPromise && !force) return loadPromise;
    loadPromise = window.TFC.getPublicPlayerProfiles().then(rows => {
      profiles = Array.isArray(rows) ? rows : [];
      return profiles;
    }).finally(() => { loadPromise = null; });
    return loadPromise;
  }

  async function openProfile(playerIdOrName) {
    try {
      const rows = await loadProfiles();
      const wanted = String(playerIdOrName || "");
      const normalize = value => String(value || "").toLowerCase().replace(/\s+/g, " ").trim();
      const normalizeLoose = value => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "d").toLowerCase().replace(/\s+/g, " ").trim();
      const exact = rows.find(item => normalize(item.display_name) === normalize(wanted));
      const looseMatches = rows.filter(item => normalizeLoose(item.display_name) === normalizeLoose(wanted));
      const profile = rows.find(item => item.id === wanted) || exact || (looseMatches.length === 1 ? looseMatches[0] : null);
      if (!profile) {
        window.alert(text("Không tìm thấy hồ sơ cầu thủ trong database.","Player profile not found in the database."));
        return;
      }
      renderProfile(profile);
    } catch (error) {
      console.error("Could not load player profile:", error);
      window.alert(text("Không tải được thông tin cầu thủ: ","Could not load player profile: ") + (error.message || ""));
    }
  }

  function renderOverall() {
    const grid = $("overallPlayerGrid");
    if (!grid) return;
    const count = $("overallPlayerCount");
    const rows = profiles || [];
    const query = searchTerm.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
    const filtered = rows.filter(player => !query || player.display_name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().includes(query));
    if (count) count.textContent = text(`${filtered.length} cầu thủ`,` ${filtered.length} players`).trim();
    if (!rows.length) {
      grid.innerHTML = `<p class="overall-state">${text("Chưa có cầu thủ trong database.","No players found in the database.")}</p>`;
      return;
    }
    if (!filtered.length) {
      grid.innerHTML = `<p class="overall-state">${text("Không tìm thấy cầu thủ phù hợp.","No matching players found.")}</p>`;
      return;
    }
    grid.innerHTML = filtered.map(player => `
      <button type="button" class="overall-player-card" data-player-profile="${esc(player.id)}">
        ${renderAvatar(player, "overall-player-avatar")}
        <span class="overall-player-copy">
          <strong>${esc(player.display_name)}</strong>
          <small>${Number(player.season_count) || 0} ${text("mùa tham dự","seasons")} · ${Number(player.total_goals) || 0} ${text("bàn thắng","goals")}</small>
        </span>
        <span class="overall-player-arrow" aria-hidden="true">↗</span>
      </button>
    `).join("");
  }

  async function showOverall() {
    const grid = $("overallPlayerGrid");
    if (!grid) return;
    if (!profiles) grid.innerHTML = `<p class="overall-state">${text("Đang tải danh sách cầu thủ...","Loading player directory...")}</p>`;
    try {
      await loadProfiles();
      renderOverall();
    } catch (error) {
      console.error("Could not load player directory:", error);
      grid.innerHTML = `<p class="overall-state">${text("Không tải được danh sách cầu thủ: ","Could not load player directory: ")}${esc(error.message || "")}</p>`;
    }
  }

  document.addEventListener("click", event => {
    const trigger = event.target.closest("[data-player-profile], [data-player-name]");
    if (!trigger) return;
    const value = trigger.dataset.playerProfile || trigger.dataset.playerName;
    if (!value) return;
    event.preventDefault();
    event.stopPropagation();
    openProfile(value);
  });

  document.addEventListener("keydown", event => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const trigger = event.target.closest("[data-player-profile], [data-player-name]");
    if (!trigger || trigger.tagName === "BUTTON") return;
    const value = trigger.dataset.playerProfile || trigger.dataset.playerName;
    if (!value) return;
    event.preventDefault();
    event.stopPropagation();
    openProfile(value);
  });

  $("overallPlayerSearch")?.addEventListener("input", event => {
    searchTerm = event.target.value || "";
    renderOverall();
  });

  window.TFCPlayerProfiles = {
    load: loadProfiles,
    open: openProfile,
    close: closeProfile,
    showOverall,
    refresh: async () => { await loadProfiles(true); renderOverall(); }
  };
  ensureModal();
})();
