import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const projectUrl = Deno.env.get("SUPABASE_URL")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const buckets = new Map<string, { count: number; resetAt: number }>();

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

function reply(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

function allowedOrigin(origin: string | null) {
  if (!origin) return true;
  try {
    const url = new URL(origin);
    const host = url.hostname.toLowerCase();
    const isStudyPreview = host.endsWith(".vercel.app") && host.startsWith("study-");
    // Permit this Nafas project's preview URLs only; do not allow arbitrary
    // Vercel-hosted origins to call the privileged signup function.
    const isNafasPreview = /^nafas-[a-z0-9-]+-omar-947f\\.vercel\\.app$/.test(host);
    const isNafasProjectDomain = host === "nafas-five-gray.vercel.app";
    return url.protocol === "https:" && (isStudyPreview || isNafasPreview || isNafasProjectDomain || host === "study.vercel.app")
      || url.protocol === "http:" && (host === "localhost" || host === "127.0.0.1");
  } catch {
    return false;
  }
}

async function admin(path: string, method: string, body?: unknown) {
  const response = await fetch(`${projectUrl}/auth/v1/admin/${path}`, {
    method,
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const msg = typeof data.message === "string" ? data.message : typeof data.msg === "string" ? data.msg : "Auth admin request failed";
    throw new Error(msg);
  }
  return data;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
  if (req.method !== "POST") return reply(405, { error: "Method not allowed" });
  if (!allowedOrigin(req.headers.get("origin"))) return reply(403, { error: "Origin not allowed" });

  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const now = Date.now();
  const entry = buckets.get(forwarded);
  if (entry && entry.resetAt > now && entry.count >= 8) {
    return reply(429, { error: "Too many signup attempts. Try again later." });
  }
  if (!entry || entry.resetAt <= now) buckets.set(forwarded, { count: 1, resetAt: now + 10 * 60_000 });
  else entry.count += 1;

  let payload: { email?: unknown; password?: unknown };
  try { payload = await req.json(); } catch { return reply(400, { error: "Invalid JSON" }); }
  const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
  const password = typeof payload.password === "string" ? payload.password : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return reply(400, { error: "Enter a valid email address." });
  if (password.length < 8 || password.length > 128) return reply(400, { error: "Password must be 8 to 128 characters." });

  try {
    const listed = await admin("users?per_page=1000&page=1", "GET");
    const users = Array.isArray(listed.users) ? listed.users : [];
    const existing = users.find((user: { email?: string }) => user.email?.toLowerCase() === email);

    if (existing) {
      if (existing.email_confirmed_at || existing.confirmed_at) {
        return reply(200, { existingAccount: true });
      }
      // Recover an earlier unconfirmed account without sending another email:
      // set the submitted password and mark its email as confirmed.
      await admin(`users/${encodeURIComponent(existing.id)}`, "PUT", { password, email_confirm: true });
      return reply(200, { existingAccount: false, recoveredUnconfirmed: true });
    }

    await admin("users", "POST", { email, password, email_confirm: true, user_metadata: {} });
    return reply(200, { existingAccount: false });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not create account";
    return reply(400, { error: message });
  }
});