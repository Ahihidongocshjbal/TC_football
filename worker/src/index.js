const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const MAX_SIZE = 10 * 1024 * 1024;

function corsHeaders(origin) {
  return {
    "Access-Control-Allow-Origin": origin || "*",
    "Access-Control-Allow-Methods": "PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "86400"
  };
}

function json(body, status, origin) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...corsHeaders(origin) }
  });
}

async function requireAdmin(request, env) {
  const auth = request.headers.get("Authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!token) return { ok: false, status: 401 };

  const userResp = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
    headers: { Authorization: `Bearer ${token}`, apikey: env.SUPABASE_ANON_KEY }
  });
  if (!userResp.ok) return { ok: false, status: 401 };
  const user = await userResp.json();
  const userId = user?.id;
  if (!userId) return { ok: false, status: 401 };

  const adminResp = await fetch(
    `${env.SUPABASE_URL}/rest/v1/admin_users?select=user_id&user_id=eq.${encodeURIComponent(userId)}`,
    { headers: { Authorization: `Bearer ${token}`, apikey: env.SUPABASE_ANON_KEY } }
  );
  if (!adminResp.ok) return { ok: false, status: 403 };
  const rows = await adminResp.json();
  if (!Array.isArray(rows) || rows.length === 0) return { ok: false, status: 403 };

  return { ok: true };
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin");
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }

    if (request.method === "PUT" && url.pathname.startsWith("/upload/")) {
      const auth = await requireAdmin(request, env);
      if (!auth.ok) return json({ error: "unauthorized" }, auth.status, origin);

      const path = decodeURIComponent(url.pathname.slice("/upload/".length));
      if (!path) return json({ error: "missing path" }, 400, origin);

      const contentType = request.headers.get("Content-Type") || "";
      if (!ALLOWED_TYPES.includes(contentType)) {
        return json({ error: "unsupported content type" }, 400, origin);
      }
      const contentLength = Number(request.headers.get("Content-Length") || "0");
      if (!contentLength || contentLength > MAX_SIZE) {
        return json({ error: "invalid file size" }, 400, origin);
      }

      await env.BUCKET.put(path, request.body, { httpMetadata: { contentType } });
      return json({ path, url: `${env.R2_PUBLIC_BASE}/${path}` }, 200, origin);
    }

    if (request.method === "DELETE" && url.pathname === "/object") {
      const auth = await requireAdmin(request, env);
      if (!auth.ok) return json({ error: "unauthorized" }, auth.status, origin);

      const body = await request.json().catch(() => null);
      const paths = Array.isArray(body?.paths) ? body.paths.filter(Boolean) : [];
      if (!paths.length) return json({ error: "missing paths" }, 400, origin);

      await Promise.all(paths.map(path => env.BUCKET.delete(path)));
      return json({ ok: true }, 200, origin);
    }

    return json({ error: "not found" }, 404, origin);
  }
};
