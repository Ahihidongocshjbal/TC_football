(() => {
  const cfg = window.TFC_SUPABASE_CONFIG || {};
  const configured = /^https:\/\/.+\.supabase\.co$/.test(cfg.url || "") && !!cfg.anonKey && !String(cfg.anonKey).includes("YOUR_");
  let client = null;
  if (configured && window.supabase?.createClient) client = window.supabase.createClient(cfg.url, cfg.anonKey);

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
