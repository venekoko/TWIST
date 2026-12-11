import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-twist-organizer-token",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: corsHeaders });
}
function safeEqual(a: string, b: string) {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  if (x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}
function cleanName(value: unknown) {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
}
function randomToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = "";
  bytes.forEach((b) => binary += String.fromCharCode(b));
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function shuffled<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
function makeAssignment(names: string[], restrictions: {from:string;to:string}[]) {
  const result: Record<string,string> = {};
  const order = shuffled(names);
  const forbidden = new Set(restrictions.map(r => `${r.from}\u0000${r.to}`));
  function solve(index: number, available: string[]): boolean {
    if (index === order.length) return true;
    const giver = order[index];
    const candidates = shuffled(available.filter(receiver =>
      receiver !== giver && !forbidden.has(`${giver}\u0000${receiver}`)
    ));
    for (const receiver of candidates) {
      result[giver] = receiver;
      const rest = available.filter(x => x !== receiver);
      const possible = order.slice(index + 1).every(person =>
        rest.some(x => x !== person && !forbidden.has(`${person}\u0000${x}`))
      );
      if (possible && solve(index + 1, rest)) return true;
      delete result[giver];
    }
    return false;
  }
  return solve(0, [...names]) ? result : null;
}

async function supabaseRequest(path: string, init: RequestInit = {}) {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("Configuration serveur Supabase incomplète.");
  return await fetch(`${url}/rest/v1/${path}`, {
    ...init,
    headers: {
      "apikey": key,
      "Authorization": `Bearer ${key}`,
      "Content-Type": "application/json",
      "Prefer": "return=minimal",
      ...(init.headers || {}),
    },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Méthode non autorisée." }, 405);

  try {
    const body = await req.json();
    if (body?.action === "reveal") {
      const token = typeof body.token === "string" ? body.token : "";
      if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) return json({ error: "Lien secret invalide." }, 400);
      const tokenHash = await sha256(token);
      const now = encodeURIComponent(new Date().toISOString());
      const query = `twist_private_results?token_hash=eq.${tokenHash}&expires_at=gt.${now}&select=participant_name,recipient_name&limit=1`;
      const response = await supabaseRequest(query, { method: "GET", headers: { "Prefer": "return=representation" } });
      if (!response.ok) return json({ error: "Impossible de vérifier ce lien pour le moment." }, 503);
      const rows = await response.json();
      if (!Array.isArray(rows) || rows.length !== 1) return json({ error: "Ce lien est invalide ou n’existe plus." }, 404);
      return json({ name: rows[0].participant_name, recipient: rows[0].recipient_name });
    }

    if (body?.action !== "create") return json({ error: "Action inconnue." }, 400);
    const expected = Deno.env.get("TWIST_ORGANIZER_TOKEN") ?? "";
    const supplied = req.headers.get("x-twist-organizer-token") ?? "";
    if (!expected || !safeEqual(expected, supplied)) return json({ error: "Accès organisateur refusé." }, 401);

    const raw = Array.isArray(body.participants) ? body.participants : [];
    if (raw.length < 2 || raw.length > 50) return json({ error: "Le tirage doit contenir entre 2 et 50 participants." }, 400);
    const participants = raw.map((p: any) => ({
      name: cleanName(p?.name),
      email: typeof p?.email === "string" ? p.email.trim() : "",
    }));
    if (participants.some((p: any) => !p.name || p.name.length > 60 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email) || p.email.length > 254)) {
      return json({ error: "Vérifie les prénoms et les adresses e-mail de tous les participants." }, 400);
    }
    const names = participants.map((p: any) => p.name);
    if (new Set(names.map((n: string) => n.toLocaleLowerCase("fr"))).size !== names.length) {
      return json({ error: "Chaque participant doit avoir un prénom distinct. Ajoute une initiale si nécessaire." }, 400);
    }
    if (new Set(participants.map((p: any) => p.email.toLowerCase())).size !== participants.length) {
      return json({ error: "Chaque participant doit utiliser une adresse e-mail différente." }, 400);
    }
    const organizerName = cleanName(body.organizerName);
    if (!names.includes(organizerName)) return json({ error: "Choisis ton prénom dans la liste des participants." }, 400);

    const restrictions = Array.isArray(body.restrictions)
      ? body.restrictions.map((r: any) => ({ from: cleanName(r?.from), to: cleanName(r?.to) }))
        .filter((r: any) => names.includes(r.from) && names.includes(r.to) && r.from !== r.to)
      : [];
    const assignment = makeAssignment(names, restrictions);
    if (!assignment) return json({ error: "Ces restrictions ne permettent pas de créer un tirage. Retire une restriction et réessaie." }, 409);

    let siteUrl: URL;
    try {
      siteUrl = new URL(String(body.siteUrl || ""));
      if (!["https:", "http:"].includes(siteUrl.protocol)) throw new Error();
      siteUrl.search = "";
      siteUrl.hash = "";
    } catch {
      return json({ error: "Adresse du site invalide. Ouvre TWIST depuis son adresse publiée." }, 400);
    }

    const drawId = crypto.randomUUID();
    const rows = [];
    const links = [];
    for (const person of participants) {
      const token = randomToken();
      rows.push({
        draw_id: drawId,
        participant_name: person.name,
        recipient_name: assignment[person.name],
        token_hash: await sha256(token),
        expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      });
      if (person.name !== organizerName) {
        const link = new URL(siteUrl.toString());
        link.searchParams.set("twist", token);
        links.push({ name: person.name, email: person.email, url: link.toString() });
      }
    }

    const inserted = await supabaseRequest("twist_private_results", {
      method: "POST",
      body: JSON.stringify(rows),
    });
    if (!inserted.ok) {
      const detail = await inserted.text().catch(() => "");
      console.error("TWIST insert failed", inserted.status, detail.slice(0, 300));
      return json({ error: "Le stockage sécurisé n’est pas encore prêt. Vérifie la table et les secrets Supabase." }, 503);
    }
    return json({
      ok: true,
      organizerResult: assignment[organizerName],
      links,
    });
  } catch (error) {
    console.error("TWIST blind function error", error);
    return json({ error: "Une erreur serveur est survenue. Réessaie dans un instant." }, 500);
  }
});
