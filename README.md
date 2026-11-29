# Retours terrain

Application française mobile-first destinée aux délégués médicaux : saisie vocale, textuelle ou par photo de document sans étape de validation, structuration anonymisée, alertes de pharmacovigilance et tableau de bord marketing.

## Architecture

Le produit déployable est une seule application Next.js 15 (App Router, TypeScript) dans `web/`. Les routes API exécutent le pipeline IA côté serveur et enregistrent les données dans Supabase (PostgreSQL, Auth, RLS). Le traitement d'un retour est lancé après la réponse HTTP afin de ne pas bloquer l'écran de saisie.

Le pipeline TypeScript dans `web/src/lib/ai/` transcrit l'audio en français, extrait les éléments essentiels des documents photographiés, anonymise le texte avant l'appel au LLM de structuration, rapproche les produits du catalogue Sothema et structure le retour. Les photos sont traitées en mémoire et ne sont pas conservées par défaut (`STORE_IMAGES=false`). Les modes `mock` sont déterministes et fonctionnent sans clé. L'audio est temporaire et le texte non anonymisé n'est pas enregistré.

Les MSR travaillent depuis « Mes médecins » (`/`) avec un espace et un historique par médecin, ainsi qu'un retour rapide sans rattachement. Les managers disposent d'une vue limitée à leur territoire. Le tableau marketing comprend les filtres organisationnels et la couverture des portefeuilles.

Voir [l'architecture détaillée](./docs/architecture.md), l'[alignement CRM et l'import](./docs/CRM_ALIGNMENT.md), la [note de confidentialité](./docs/privacy.md) et le [guide Vercel](./docs/DEPLOY.md).

## Démarrage local ou dans Codespaces

Prérequis : Node.js 20.9 ou plus récent et un projet Supabase. Dans Codespaces, ouvrir le dépôt avec le devcontainer ; l'application web utilise le port 3000.

```sh
cd web
cp .env.example .env.local
npm install
```

Renseignez dans `web/.env.local` au minimum `NEXT_PUBLIC_SUPABASE_URL` et `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Pour le seed et les routes serveur, renseignez aussi `SUPABASE_SERVICE_ROLE_KEY`. Gardez `LLM_PROVIDER=mock`, `STT_PROVIDER=mock` et `VISION_PROVIDER=mock` pour tester sans fournisseur externe. Le seed a également besoin de `DEMO_USER_PASSWORD` (12 caractères minimum).

Pour un projet Supabase neuf, appliquez une seule fois le contenu complet de `supabase/schema.sql` dans **Supabase → SQL Editor**. Pour un projet existant, appliquez `supabase/migrations/20261129010000_territories_doctors.sql` dans le SQL Editor. Ensuite, relancez le seed depuis `web/` :

```sh
npm run seed
npm run dev
```

Ouvrez `http://localhost:3000`. Les comptes de démonstration sont `msr.demo@example.test`, `manager.demo@example.test`, `marketing.demo@example.test`, `pharmacovigilance.demo@example.test` et `admin.demo@example.test`. Ils partagent le mot de passe configuré dans `DEMO_USER_PASSWORD`. Réservés aux environnements de démonstration ; ne pas les utiliser en production.

Les variables et les étapes de configuration Vercel/Supabase Auth sont détaillées dans [docs/DEPLOY.md](./docs/DEPLOY.md). Ne commitez jamais `.env.local` ni une clé Supabase.

### Données CRM et import

Les médecins de démonstration sont fictifs. L'administration permet de gérer les territoires, médecins, rattachements manager/MSR et portefeuilles. Pour charger un export CRM, utilisez les modèles [médecins](./supabase/data/doctors_template.csv) et [portefeuilles](./supabase/data/portfolios_template.csv) depuis l'onglet « Import CSV » de `/admin`. Les colonnes et règles de rapprochement sont décrites dans [docs/CRM_ALIGNMENT.md](./docs/CRM_ALIGNMENT.md).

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

Le jeu d'évaluation contient 40 retours français fictifs associés à des marques réellement présentes au catalogue, couvrant les 16 segments, et 4 cas photo fictifs (notice, concurrent, document illisible, anonymisation). `npm run evaluate` exécute le pipeline avec les mocks et vérifie aussi le rappel des événements indésirables. Il échoue si un événement attendu n'est pas détecté ; les scores concernent ces jeux de test, pas une garantie sur des retours réels.

## Power BI

Le schéma fournit les vues PostgreSQL `powerbi_feedback_overview`, `powerbi_feedback_daily` et `v_doctor_coverage`. Elles exposent notamment territoire, manager, MSR, médecin/spécialité/ville, couverture et mesures agrégées, sans texte libre dans les vues Power BI. Les privilèges de reporting limitent l'accès aux colonnes nécessaires.

Dans Power BI, utilisez le connecteur PostgreSQL avec l'hôte, la base, le port et le mode SSL du projet Supabase, puis sélectionnez ces vues dans le schéma `public`. Configurez un compte de reporting dédié et accordez-lui le rôle `powerbi_reader` ; n'utilisez ni la clé `service_role` ni un compte propriétaire. Les vues et les privilèges sont définis dans [supabase/schema.sql](./supabase/schema.sql).
