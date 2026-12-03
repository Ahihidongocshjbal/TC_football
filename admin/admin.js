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
  let editorLanguage = TFCContent.lang();
  let saveBusy = false;
  const languageInput = $("rulesInputLanguage");
  languageInput.value = editorLanguage;

  function renderMarkdown(markdown) {
    if (!window.marked?.parse) {
      preview.textContent = UI.t("Không tải được Markdown renderer. Hãy tải lại trang.");
      return;
    }
    const html = window.marked.parse(String(markdown || ""));
    preview.innerHTML = window.DOMPurify ? window.DOMPurify.sanitize(html) : html;
  }

  function updateEditorStatus() {
    const value = markdownEditor.value || "";
    const lines = value.length ? value.split(/\r\n|\r|\n/).length : 0;
    $("markdownLineCount").textContent = UI.msg`${lines} dòng`;
    saveState.textContent = value === originalMarkdown ? UI.t("Đã đồng bộ") : UI.t("Có thay đổi chưa lưu");
    saveState.classList.toggle("is-dirty", value !== originalMarkdown);
    renderMarkdown(value);
  }

  function showOverview() {
    $("overviewPanel").hidden = false;
    $("rulesPanel").hidden = true;
    $("seasonsPanel").hidden = true;
    $("teamDraftPanel").hidden = true;
  }

  function showRulesEditor() {
    $("overviewPanel").hidden = true;
    $("seasonsPanel").hidden = true;
    $("teamDraftPanel").hidden = true;
    $("rulesPanel").hidden = false;
    if (!editorLoaded) loadEditor();
  }

  function showSeasonsManager() {
    $("overviewPanel").hidden = true;
    $("rulesPanel").hidden = true;
    $("teamDraftPanel").hidden = true;
    $("seasonsPanel").hidden = false;
    window.TFCSeasons?.openHome();
  }

  function showTeamDraft() {
    $("overviewPanel").hidden = true;
    $("rulesPanel").hidden = true;
    $("seasonsPanel").hidden = true;
    $("teamDraftPanel").hidden = false;
    const frame = $("teamDraftAdminFrame");
    if (!frame.dataset.loaded) {
      frame.src = `../team-draft.html?embedded=1&lang=${encodeURIComponent(TFCContent.lang())}`;
      frame.dataset.loaded = "true";
    }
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

  async function fetchBundledMarkdown(locale) {
    const response = await fetch(locale==="en"?"../rule.en.md":"../rule.md", { cache: "no-store" });
    if (!response.ok) throw new Error(UI.msg`Không đọc được rule.md (${response.status}).`);
    return response.text();
  }

  async function loadEditor(requestedLanguage=languageInput.value) {
    if (loadInProgress) return;
    loadInProgress = true;
    saveButton.disabled=true;languageInput.disabled=true;
    saveMessage.textContent = "";
    saveState.textContent = UI.t("Đang tải...");
    try {
      const row = await window.TFC.loadRulesDocument();
      let markdown, missing=false;
      if (row?.content_markdown != null) {
        const selected = TFCContent.read(row,"content_markdown",requestedLanguage);
        markdown=selected.text;editorLanguage=selected.language;missing=selected.missing;
      } else {
        markdown=await fetchBundledMarkdown(requestedLanguage);editorLanguage=requestedLanguage;
      }
      languageInput.value=editorLanguage;
      markdownEditor.value = markdown;
      originalMarkdown = markdown;
      editorLoaded = true;
      updateEditorStatus();
      saveMessage.textContent = missing ? UI.t("Chưa có bản dịch. Đang sửa bản gốc; lưu lại để thử dịch.") : UI.t("Đã tải luật. Chỉnh Markdown bên trái, xem trước bên phải.");
      saveMessage.style.color = "var(--admin-muted)";
    } catch (error) {
      saveState.textContent = UI.t("Chưa tải được");
      saveMessage.style.color = "var(--admin-danger)";
      saveMessage.textContent = UI.msg`Không tải được luật: ${error.message}`;
    } finally {
      loadInProgress = false;
      saveButton.disabled=!editorLoaded;languageInput.disabled=false;
    }
  }

  function downloadMarkdown() {
    const blob = new Blob([markdownEditor.value], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = editorLanguage==="en"?"rule.en.md":"rule.md";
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
    button.textContent = UI.t("Đang đăng nhập...");
    message.textContent = "";
    try {
      await window.TFC.signIn($("username").value, $("password").value);
      showDashboard();
    } catch (error) {
      message.textContent = error.message || UI.t("Đăng nhập thất bại.");
    } finally {
      button.disabled = false;
      button.textContent = UI.t("Đăng nhập");
    }
  });

  $("logoutButton").addEventListener("click", async () => {
    await window.TFC.signOut();
    showLogin();
  });

  $("openRulesEditor").addEventListener("click", showRulesEditor);
  $("openSeasonsManager").addEventListener("click", showSeasonsManager);
  $("openTeamDraft").addEventListener("click", showTeamDraft);
  $("backToOverviewFromTeamDraft").addEventListener("click", showOverview);
  $("backToOverviewFromRules").addEventListener("click", showOverview);
  $("backToOverviewFromSeasons").addEventListener("click", showOverview);

  window.addEventListener("tfc:season-saved", event => {
    const notice = $("dashboardNotice");
    const title = event.detail?.title || UI.t("Mùa giải");
    notice.textContent = UI.msg`Đã lưu ${title} thành công vào database.` + (event.detail?.translationPending ? " " + TFC.translationWarning() : "");
    notice.hidden = false;
    showOverview();
  });

  languageInput.addEventListener("change",()=>{
    const wanted=languageInput.value;
    if(saveBusy||loadInProgress){languageInput.value=editorLanguage;return;}
    if(markdownEditor.value!==originalMarkdown&&!window.confirm(UI.t("Các thay đổi chưa lưu sẽ bị bỏ. Đổi ngôn ngữ luật?"))){languageInput.value=editorLanguage;return;}
    loadEditor(wanted);
  });
  markdownEditor.addEventListener("input", updateEditorStatus);
  const adminLanguage=$("adminLanguage");adminLanguage.value=TFCContent.lang();
  adminLanguage.addEventListener("change",()=>{
    if(saveBusy||loadInProgress||$("translateExistingButton").disabled||!window.confirm(UI.t("Đổi ngôn ngữ quản trị sẽ tải lại trang. Hãy lưu nội dung đang chỉnh sửa trước khi tiếp tục. Tiếp tục?"))){adminLanguage.value=TFCContent.lang();return;}
    localStorage.setItem("tfc-language",adminLanguage.value);location.reload();
  });
  $("translateExistingButton").addEventListener("click",async()=>{
    const button=$("translateExistingButton"),status=$("translationProgress");
    if(button.disabled)return;
    if(!window.confirm(UI.t("Dịch nội dung công khai còn thiếu bằng Gemini? Không gửi ảnh, tên cầu thủ hoặc dữ liệu đăng nhập.")))return;
    button.disabled=true;status.textContent=UI.t("Đang dịch...");
    try{
      const result=await TFC.translateExistingContent(({processed,pending})=>{status.textContent=`${processed} / ${pending}`;});
      status.textContent=UI.msg`Đã kiểm tra ${result.processed} bản ghi; ${result.pending} bản ghi đang chờ dịch.`;
      editorLoaded=false;
    }catch(error){status.textContent=UI.msg`Không hoàn tất dịch: ${error.message}`;}
    finally{button.disabled=false;}
  });
  $("downloadRulesButton").addEventListener("click", downloadMarkdown);
  $("reloadRulesButton").addEventListener("click", async () => {
    if (markdownEditor.value !== originalMarkdown && !window.confirm(UI.t("Các thay đổi chưa lưu sẽ bị bỏ. Tải lại nội dung từ database?"))) return;
    await loadEditor();
  });

  saveButton.addEventListener("click", async () => {
    if (!editorLoaded || saveBusy || loadInProgress) return;
    saveBusy=true;languageInput.disabled=true;markdownEditor.disabled=true;
    saveButton.disabled = true;
    saveButton.textContent = UI.t("Đang lưu...");
    saveMessage.textContent = "";
    try {
      const result=await window.TFC.saveRulesMarkdown(markdownEditor.value,editorLanguage);
      originalMarkdown = markdownEditor.value;
      updateEditorStatus();
      saveState.textContent = UI.t("Đã lưu thành công");
      saveMessage.style.color = "var(--admin-accent)";
      saveMessage.textContent = UI.t("Đã lưu Markdown vào Supabase.");

      // Show a success notice on the dashboard, then return to Overview.
      const notice = $("dashboardNotice");
      notice.textContent = UI.t("Đã lưu luật thi đấu thành công.") + (result.pending ? " " + TFC.translationWarning() : "");
      notice.hidden = false;
      showOverview();
    } catch (error) {
      saveState.textContent = UI.t("Lưu thất bại");
      saveMessage.style.color = "var(--admin-danger)";
      saveMessage.textContent = UI.msg`Lưu thất bại: ${error.message}`;
    } finally {
      saveBusy=false;languageInput.disabled=false;markdownEditor.disabled=false;
      saveButton.disabled = false;
      saveButton.textContent = UI.t("Lưu thay đổi");
    }
  });

  window.addEventListener("message", event => {
    if (event.origin !== location.origin || event.data?.type !== "team-height") return;
    const frame = $("teamDraftAdminFrame");
    if (!frame || !Number.isFinite(event.data.height)) return;
    frame.style.height = `${Math.max(900, Math.ceil(event.data.height))}px`;
  });

  (async () => {
    if (!window.TFC.configured) {
      showLogin(UI.t("Website chưa được kết nối Supabase. Hãy hoàn tất cấu hình database."));
      return;
    }
    try {
      if (await window.TFC.isAdmin()) showDashboard();
      else showLogin();
    } catch (error) {
      console.error("Could not verify admin session.", error);
      showLogin(UI.t("Không thể xác minh phiên đăng nhập. Vui lòng thử đăng nhập lại."));
    }
  })();
})();
