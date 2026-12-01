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
    const { data: { user } } = await client.auth.getUser();
    if (!user) return false;
    const { data, error } = await client.from("admin_users").select("user_id").eq("user_id", user.id).maybeSingle();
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
    async signOut() { if (client) await client.auth.signOut(); },
    async loadRules() {
      if (!client) return null;
      const { data, error } = await client.from("site_content").select("content_html").eq("content_key", "rules").maybeSingle();
      if (error) throw error;
      return data?.content_html ?? null;
    },
    async saveRules(html) {
      if (!client) throw new Error("Chưa kết nối database.");
      if (!(await isAdmin())) throw new Error("Phiên đăng nhập không có quyền admin.");
      const { error } = await client.from("site_content").upsert({ content_key: "rules", content_html: html, updated_at: new Date().toISOString() }, { onConflict: "content_key" });
      if (error) throw error;
    }
  };
})();
