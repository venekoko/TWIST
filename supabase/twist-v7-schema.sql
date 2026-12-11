-- TWIST V7 : stockage isolé des résultats du mode à l'aveugle.
-- À exécuter une seule fois dans le SQL Editor du projet Supabase Studio Neon.

create table if not exists public.twist_private_results (
  id bigint generated always as identity primary key,
  draw_id uuid not null,
  participant_name text not null,
  recipient_name text not null,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 days')
);

alter table public.twist_private_results enable row level security;

-- Aucun accès direct depuis le navigateur. Seule l'Edge Function,
-- qui utilise la clé service_role conservée dans les secrets serveur,
-- peut lire ou écrire cette table.
revoke all on table public.twist_private_results from anon, authenticated;
grant all on table public.twist_private_results to service_role;

create index if not exists twist_private_results_draw_id_idx
  on public.twist_private_results (draw_id);
