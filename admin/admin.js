(() => {
  const $ = id => document.getElementById(id);
  const authLoading = $("authLoading");
  const loginPanel = $("loginPanel");
  const dashboard = $("dashboard");
  const markdownEditor = $("rulesMarkdownEditor");
  const preview = $("rulesPreview");
  const saveButton = $("saveRulesButton");
  const saveMessage = $("saveMessage");
  const saveState = $("saveState");
  let originalMarkdown = "";
  let loadInProgress = false;
  let editorLoaded = false;

  function renderMarkdown(markdown) {
    if (!window.marked?.parse) {
      preview.textContent = "Không tải được Markdown renderer. Hãy tải lại trang.";
      return;
    }
    const html = window.marked.parse(String(markdown || ""));
    preview.innerHTML = window.DOMPurify ? window.DOMPurify.sanitize(html) : html;
  }

  function updateEditorStatus() {
    const value = markdownEditor.value || "";
    const lines = value.length ? value.split(/\r\n|\r|\n/).length : 0;
    $("markdownLineCount").textContent = `${lines} dòng`;
    saveState.textContent = value === originalMarkdown ? "Đã đồng bộ" : "Có thay đổi chưa lưu";
    saveState.classList.toggle("is-dirty", value !== originalMarkdown);
    renderMarkdown(value);
  }

  function showOverview() {
    $("overviewPanel").hidden = false;
    $("rulesPanel").hidden = true;
    $("seasonsPanel").hidden = true;
  }

  function showRulesEditor() {
    $("overviewPanel").hidden = true;
    $("seasonsPanel").hidden = true;
    $("rulesPanel").hidden = false;
    if (!editorLoaded) loadEditor();
  }

  function showSeasonsManager() {
    $("overviewPanel").hidden = true;
    $("rulesPanel").hidden = true;
    $("seasonsPanel").hidden = false;
    window.TFCSeasons?.openHome();
  }

  function showDashboard() {
    authLoading.hidden = true;
    loginPanel.hidden = true;
    dashboard.hidden = false;
    showOverview();
  }

  function showLogin(message = "") {
    authLoading.hidden = true;
    loginPanel.hidden = false;
    dashboard.hidden = true;
    if (message) $("loginMessage").textContent = message;
  }

  async function fetchBundledMarkdown() {
    const response = await fetch("../rule.md", { cache: "no-store" });
    if (!response.ok) throw new Error(`Không đọc được rule.md (${response.status}).`);
    return response.text();
  }

  async function loadEditor() {
    if (loadInProgress) return;
    loadInProgress = true;
    saveMessage.textContent = "";
    saveState.textContent = "Đang tải...";
    try {
      let markdown = await window.TFC.loadRulesMarkdown();
      if (markdown === null) {
        markdown = await fetchBundledMarkdown();
      }
      markdownEditor.value = markdown;
      originalMarkdown = markdown;
      editorLoaded = true;
      updateEditorStatus();
      saveMessage.textContent = "Đã tải luật. Chỉnh Markdown bên trái, xem trước bên phải.";
      saveMessage.style.color = "var(--admin-muted)";
    } catch (error) {
      saveState.textContent = "Chưa tải được";
      saveMessage.style.color = "var(--admin-danger)";
      saveMessage.textContent = `Không tải được luật: ${error.message}`;
    } finally {
      loadInProgress = false;
    }
  }

  function downloadMarkdown() {
    const blob = new Blob([markdownEditor.value], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "rule.md";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  $("loginForm").addEventListener("submit", async event => {
    event.preventDefault();
    const button = $("loginButton");
    const message = $("loginMessage");
    button.disabled = true;
    button.textContent = "Đang đăng nhập...";
    message.textContent = "";
    try {
      await window.TFC.signIn($("username").value, $("password").value);
      showDashboard();
    } catch (error) {
      message.textContent = error.message || "Đăng nhập thất bại.";
    } finally {
      button.disabled = false;
      button.textContent = "Đăng nhập";
    }
  });

  $("logoutButton").addEventListener("click", async () => {
    await window.TFC.signOut();
    showLogin();
  });

  $("openRulesEditor").addEventListener("click", showRulesEditor);
  $("openSeasonsManager").addEventListener("click", showSeasonsManager);
  $("backToOverviewFromRules").addEventListener("click", showOverview);
  $("backToOverviewFromSeasons").addEventListener("click", showOverview);

  window.addEventListener("tfc:season-saved", event => {
    const notice = $("dashboardNotice");
    const title = event.detail?.title || "Mùa giải";
    notice.textContent = `Đã lưu ${title} thành công vào database.`;
    notice.hidden = false;
    showOverview();
  });

  markdownEditor.addEventListener("input", updateEditorStatus);
  $("downloadRulesButton").addEventListener("click", downloadMarkdown);
  $("reloadRulesButton").addEventListener("click", async () => {
    if (markdownEditor.value !== originalMarkdown && !window.confirm("Các thay đổi chưa lưu sẽ bị bỏ. Tải lại nội dung từ database?")) return;
    await loadEditor();
  });

  saveButton.addEventListener("click", async () => {
    saveButton.disabled = true;
    saveButton.textContent = "Đang lưu...";
    saveMessage.textContent = "";
    try {
      await window.TFC.saveRulesMarkdown(markdownEditor.value);
      originalMarkdown = markdownEditor.value;
      updateEditorStatus();
      saveState.textContent = "Đã lưu thành công";
      saveMessage.style.color = "var(--admin-accent)";
      saveMessage.textContent = "Đã lưu Markdown vào Supabase.";

      // Show a success notice on the dashboard, then return to Overview.
      const notice = $("dashboardNotice");
      notice.textContent = "Đã lưu luật thi đấu thành công.";
      notice.hidden = false;
      showOverview();
    } catch (error) {
      saveState.textContent = "Lưu thất bại";
      saveMessage.style.color = "var(--admin-danger)";
      saveMessage.textContent = `Lưu thất bại: ${error.message}`;
    } finally {
      saveButton.disabled = false;
      saveButton.textContent = "Lưu thay đổi";
    }
  });

  (async () => {
    if (!window.TFC.configured) {
      showLogin("Website chưa được kết nối Supabase. Hãy hoàn tất cấu hình database.");
      return;
    }
    try {
      if (await window.TFC.isAdmin()) showDashboard();
      else showLogin();
    } catch (error) {
      console.error("Could not verify admin session.", error);
      showLogin("Không thể xác minh phiên đăng nhập. Vui lòng thử đăng nhập lại.");
    }
  })();
})();
