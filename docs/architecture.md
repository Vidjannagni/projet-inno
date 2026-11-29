# Architecture initiale

- `web/` : application Next.js (App Router) avec Tailwind CSS.
- `ai-service/` : service FastAPI, prêt à recevoir le pipeline IA dans la phase 2.
- `supabase/migrations/` : schéma PostgreSQL, rôles, politiques RLS et vues Power BI.
- `supabase/seed-demo.mjs` : création idempotente des comptes et des données de démonstration.
- `.devcontainer/` et `docker-compose.yml` : démarrage des services web (3000) et IA (8000).

Les comptes du seed sont réservés au développement. Définissez un mot de passe via
`DEMO_USER_PASSWORD`; aucun mot de passe ou secret n'est conservé dans le dépôt.

Pour préparer le seed, copiez `supabase/.env.example` dans `supabase/.env`, renseignez
les variables locales, puis lancez `node --env-file=supabase/.env supabase/seed-demo.mjs`.
