import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-twist-organizer-token",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: corsHeaders });
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '\"': "&quot;", "'": "&#39;",
  }[char] ?? char));
}

function safeEqual(a: string, b: string) {
  const encoder = new TextEncoder();
  const left = encoder.encode(a);
  const right = encoder.encode(b);
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i++) diff |= left[i] ^ right[i];
  return diff === 0;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Méthode non autorisée." }, 405);

  const organizerToken = Deno.env.get("TWIST_ORGANIZER_TOKEN");
  const suppliedToken = req.headers.get("x-twist-organizer-token") ?? "";
  if (!organizerToken || !safeEqual(suppliedToken, organizerToken)) {
    return json({ error: "Accès organisateur refusé." }, 401);
  }

  const resendKey = Deno.env.get("RESEND_API_KEY");
  const fromEmail = Deno.env.get("TWIST_FROM_EMAIL");
  if (!resendKey || !fromEmail) {
    return json({ error: "Configuration e-mail incomplète dans les secrets Supabase." }, 503);
  }

  try {
    const body = await req.json();
    const to = typeof body.to === "string" ? body.to.trim() : "";
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const recipient = typeof body.recipient === "string" ? body.recipient.trim() : "";

    if (to.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
      return json({ error: "Adresse e-mail invalide." }, 400);
    }
    if (!name || name.length > 60 || !recipient || recipient.length > 60) {
      return json({ error: "Informations du participant invalides." }, 400);
    }

    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${resendKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: `TWIST <${fromEmail}>`,
        to: [to],
        subject: "🎁 Ta surprise TWIST est prête !",
        html: `<div style="font-family:Arial,sans-serif;background:#08080d;color:#f7f6fb;padding:32px;border-radius:18px;max-width:560px;margin:auto"><h1 style="color:#f341dd">Bonjour ${escapeHtml(name)} ! 🎁</h1><p>Le tirage TWIST a parlé : cette année, tu as le plaisir d’offrir un cadeau à :</p><div style="font-size:30px;font-weight:bold;color:#53ddff;padding:18px 0">${escapeHtml(recipient)}</div><p>Garde bien cette jolie surprise secrète et amuse-toi à préparer ton cadeau ! ✨</p><p style="color:#aaa5b5">À très vite,<br>TWIST</p></div>`,
        text: `Bonjour ${name} !\n\nCette année, tu as le plaisir d’offrir un cadeau à ${recipient}.\n\nGarde bien cette jolie surprise secrète !\n\nTWIST`,
      }),
    });

    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      return json({ error: "Le fournisseur e-mail a refusé l’envoi. Vérifie le domaine expéditeur et la clé Resend." }, 502);
    }
    return json({ ok: true, id: result.id });
  } catch {
    return json({ error: "Requête invalide ou erreur pendant l’envoi." }, 400);
  }
});
