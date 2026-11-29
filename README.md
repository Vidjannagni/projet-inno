# Retours terrain

Application française mobile-first destinée aux délégués médicaux : saisie vocale ou textuelle sans étape de validation, structuration anonymisée, alertes de pharmacovigilance et tableau de bord marketing.

## Architecture

Le produit déployable est une seule application Next.js 15 (App Router, TypeScript) dans `web/`. Les routes API exécutent le pipeline IA côté serveur et enregistrent les données dans Supabase (PostgreSQL, Auth, RLS). Le traitement d'un retour est lancé après la réponse HTTP afin de ne pas bloquer l'écran de saisie.

Le pipeline TypeScript dans `web/src/lib/ai/` transcrit l'audio en français, anonymise le texte avant tout appel externe, rapproche les produits du catalogue Sothema et structure le retour. Le fournisseur `mock` est déterministe et fonctionne sans clé. L'audio est temporaire, n'est pas stocké et le texte non anonymisé n'est pas enregistré.

Voir [l'architecture détaillée](./docs/architecture.md) et le [guide Vercel](./docs/DEPLOY.md).

## Démarrage local ou dans Codespaces

Prérequis : Node.js 20.9 ou plus récent et un projet Supabase. Dans Codespaces, ouvrir le dépôt avec le devcontainer ; l'application web utilise le port 3000.

```sh
cd web
cp .env.example .env.local
npm install
```

Renseignez dans `web/.env.local` au minimum `NEXT_PUBLIC_SUPABASE_URL` et `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Pour le seed et les routes serveur, renseignez aussi `SUPABASE_SERVICE_ROLE_KEY`. Gardez `LLM_PROVIDER=mock` et `STT_PROVIDER=mock` pour tester sans fournisseur externe. Le seed a également besoin de `DEMO_USER_PASSWORD` (12 caractères minimum).

Appliquez le schéma une seule fois dans **Supabase → SQL Editor** en copiant le contenu complet de `supabase/schema.sql`. Puis, depuis `web/` :

```sh
npm run seed
npm run dev
```

Ouvrez `http://localhost:3000`. Les comptes de démonstration sont `msr.demo@example.test`, `manager.demo@example.test`, `marketing.demo@example.test`, `pharmacovigilance.demo@example.test` et `admin.demo@example.test`. Ils partagent le mot de passe configuré dans `DEMO_USER_PASSWORD`. Réservés aux environnements de démonstration ; ne pas les utiliser en production.

Les variables et les étapes de configuration Vercel/Supabase Auth sont détaillées dans [docs/DEPLOY.md](./docs/DEPLOY.md). Ne commitez jamais `.env.local` ni une clé Supabase.

## Catalogue de référence

Le seed lit, sans le modifier, `supabase/data/sothema_products.csv` et importe ses segments, marques et présentations. Les marques sont uniques par segment, pas globalement : `COQ PARACETAMOL` existe en Pédiatrie et en Pneumologie et une mention non contextualisée doit rester à vérifier. Il n'y a pas de produit de remplacement pour l'Urologie, absente de la source. Une marque concurrente hors catalogue est conservée comme concurrent et ne doit pas être forcée vers un produit Sothema.

Le rapprochement de produit est une aide à la structuration ; les scores faibles, ambiguïtés et autres motifs de doute sont signalés pour correction par marketing/manager. Voir [catalogue et anonymisation](./docs/architecture.md#catalogue-sothema-et-rapprochement).

## Tests et évaluation

Depuis `web/` :

```sh
npm test
npm run lint
npm run typecheck
npm run evaluate
npm run build
```

Le jeu d'évaluation contient 40 retours français fictifs associés à des marques réellement présentes au catalogue, couvrant les 16 segments. `npm run evaluate` exécute le pipeline avec le mock et affiche l'exactitude des catégories, des produits, des concurrents et des sentiments, ainsi que le rappel des événements indésirables. Il échoue si un événement attendu n'est pas détecté ; le score de 100 % concerne ce jeu de test, pas une garantie sur des retours réels.

## Power BI

Le schéma fournit les vues PostgreSQL `powerbi_feedback_overview` et `powerbi_feedback_daily`. Elles exposent notamment la date, la région, le produit, le segment thérapeutique, le sentiment, les catégories et les indicateurs de vérification/pharmacovigilance, sans texte libre. Les rôles RLS et les privilèges de reporting limitent l'accès aux colonnes nécessaires.

Dans Power BI, utilisez le connecteur PostgreSQL avec l'hôte, la base, le port et le mode SSL du projet Supabase, puis sélectionnez ces vues dans le schéma `public`. Configurez un compte de reporting dédié et accordez-lui le rôle `powerbi_reader` ; n'utilisez ni la clé `service_role` ni un compte propriétaire. Les vues et les privilèges sont définis dans [supabase/schema.sql](./supabase/schema.sql).
