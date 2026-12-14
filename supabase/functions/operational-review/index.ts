import chemicals from "./chemicals-snapshot.ts";
import sewing from "./sewing-snapshot.ts";

const organization = "00000000-0000-0000-0000-000000000001";
const pages = {
  chemicals: { permission: "chemicals.dashboard.view", data: chemicals },
  sewing: { permission: "production.sewing.view", data: sewing },
};
const cors = {
  "Access-Control-Allow-Origin": "https://portal-sgq-gao.pages.dev",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};

Deno.serve(async (request) => {
  const empty = (status: number) => new Response(null, {status, headers: cors});
  if (request.method === "OPTIONS") return empty(204);
  if (request.method !== "POST") return empty(405);
  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return empty(401);

  try {
    const { module } = await request.json();
    if (module !== "chemicals" && module !== "sewing") return empty(404);
    const page = pages[module];
    const project = Deno.env.get("SUPABASE_URL");
    const apikey = Deno.env.get("SUPABASE_ANON_KEY");
    if (!project || !apikey) return empty(503);
    const headers = { apikey, Authorization: authorization };

    const user = await fetch(project + "/auth/v1/user", {headers});
    if (!user.ok) return empty(user.status >= 500 ? 503 : 401);
    const { id } = await user.json();
    if (!id) return empty(401);
    const membership = new URLSearchParams({
      select: "id", organization_id: "eq." + organization, profile_id: "eq." + id,
      active: "eq.true", all_units: "eq.true", limit: "1",
    });
    const [scope, permission] = await Promise.all([
      fetch(project + "/rest/v1/memberships?" + membership, {headers}),
      fetch(project + "/rest/v1/rpc/has_organization_permission", {
        method: "POST",
        headers: {...headers, "Content-Type": "application/json"},
        body: JSON.stringify({target_organization: organization, target_code: page.permission}),
      }),
    ]);
    if (!scope.ok || !permission.ok) return empty(403);
    if (!(await scope.json()).length || (await permission.json()) !== true) return empty(403);
    return new Response(Uint8Array.from(atob(page.data), (character) => character.charCodeAt(0)), {
      headers: {...cors, "Content-Type": "application/gzip"},
    });
  } catch {
    return empty(503);
  }
});
