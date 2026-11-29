# Retours terrain

Application mobile-first de collecte des retours de visite médicale, de structuration IA anonymisée, de suivi pharmacovigilance et d'analyse marketing. L'interface et les sorties IA sont en français.

## Démarrage dans Codespaces

1. Ouvrir le dépôt dans un Codespace et sélectionner le devcontainer `retours-terrain`. Les services web et IA démarrent sur les ports `3000` et `8000`.
2. Créer un projet Supabase (recommandé pour Codespaces) ou démarrer une instance locale avec le Supabase CLI et Docker.
3. Copier `.env.example` vers `.env` à la racine. Renseigner les clés de l'instance Supabase et laisser `LLM_PROVIDER=mock` pour utiliser la démo sans clé IA.
4. Appliquer les migrations puis initialiser les données de démonstration (voir ci-dessous).
5. Ouvrir le port `3000` dans l'onglet **Ports** de Codespaces et se connecter avec un compte de démonstration.

L'instance locale Supabase peut être démarrée avec `npx supabase start` si le Codespace dispose d'un moteur Docker utilisable. Exécuter `npx supabase db reset` depuis la racine pour appliquer toutes les migrations. Pour un projet Supabase hébergé, lier le projet avec `npx supabase link --project-ref <référence>` puis appliquer les migrations avec `npx supabase db push`.

Les clients Supabase du navigateur utilisent `NEXT_PUBLIC_SUPABASE_URL`. En Codespaces, utilisez l'URL de l'API Supabase accessible depuis le navigateur (URL du port transféré pour une instance locale). Les appels serveur utilisent la même URL. `AI_SERVICE_URL` vaut `http://ai-service:8000` dans Docker Compose.

### Développement hors conteneur

```sh
cp .env.example .env
cd web && cp .env.example .env.local && npm install && npm run dev
```

Dans un autre terminal :

```sh
cd ai-service
python3.12 -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

Pour démarrer les deux applications avec Docker Compose : `docker compose up --build`. Les migrations Supabase et le seed sont exécutés séparément.

## Configuration

- `.env.example` : variables utilisées par Docker Compose.
- `web/.env.example` : variables pour lancer Next.js directement.
- `ai-service/.env.example` : variables documentées pour le service IA.
- `supabase/.env.example` : variables nécessaires au seed de démonstration.

Le mode par défaut `LLM_PROVIDER=mock` ne nécessite aucune clé et n'effectue aucun appel à un fournisseur externe. Il permet de tester le parcours et la démonstration, mais ses extractions sont volontairement simples. Pour Mistral, renseigner `MISTRAL_API_KEY` et définir `LLM_PROVIDER=mistral`. Pour Anthropic, définir `LLM_PROVIDER=anthropic` et renseigner `ANTHROPIC_API_KEY` : Haiku structure les retours et Sonnet rédige les synthèses. Les clés ne doivent jamais être ajoutées au dépôt.

Le modèle Whisper français `small` est téléchargé au premier traitement audio ; son exécution CPU peut prendre plus de quelques secondes. L'anonymisation Presidio est exécutée avant toute transmission à un LLM. Le fichier audio n'est conservé que temporairement pendant la transcription, puis supprimé.

## Migrations et comptes de démonstration

Le script crée les cinq rôles (MSR, manager, marketing, pharmacovigilance et admin), quatre produits, la taxonomie et 30 retours fictifs, dont des cas d'événements indésirables qui créent des alertes.

```sh
cp supabase/.env.example supabase/.env
# Définir SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY et DEMO_USER_PASSWORD
node --env-file=supabase/.env supabase/seed-demo.mjs
```

`DEMO_USER_PASSWORD` doit respecter les exigences Auth de Supabase et contenir au moins 12 caractères pour être utilisé dans l'administration. Les comptes ont pour adresses `msr.demo@example.test`, `manager.demo@example.test`, `marketing.demo@example.test`, `pharmacovigilance.demo@example.test` et `admin.demo@example.test`. Ils partagent le mot de passe de démonstration défini dans l'environnement. Ne pas utiliser ces identifiants en production.

## Fonctionnalités

- **MSR (`/`)** : note vocale MediaRecorder ou texte, envoi immédiat et traitement asynchrone.
- **Marketing et manager (`/dashboard`)** : filtres, indicateurs, graphiques, retours à vérifier, corrections auditées et synthèse IA des filtres sélectionnés.
- **Pharmacovigilance (`/alerts`)** : consultation des alertes d'événements indésirables et marquage comme traité.
- **Administration (`/admin`)** : création et gestion des utilisateurs/rôles, rattachement des MSR, gestion des produits et activation des catégories.
- **PWA** : manifeste et service worker pour l'installation uniquement ; aucun fonctionnement hors ligne.

Les vues PostgreSQL `powerbi_feedback_overview` et `powerbi_feedback_daily` sont destinées au reporting. La migration crée le rôle sans connexion `powerbi_reader`, limité aux colonnes de reporting et aux lignes nécessaires aux vues. Pour Power BI, créer un compte de connexion dédié, lui attribuer ce rôle et ne pas utiliser la clé `service_role` ni un compte propriétaire :

```sql
create role powerbi_login login password '<mot-de-passe-unique>';
grant powerbi_reader to powerbi_login;
```

Dans Power BI, choisir le connecteur PostgreSQL et utiliser les informations hôte, base, port et SSL de la chaîne de connexion Supabase du projet. Les vues apparaissent dans le schéma `public`. La connexion ne peut pas lire le texte des retours, les profils, les corrections ni les alertes.

## Tests et évaluation

```sh
cd web
npm test
npm run lint
npm run typecheck
npm run build

cd ../ai-service
pytest -q
python ../evaluation/evaluate.py
```

Le jeu d'évaluation contient 40 retours français fictifs avec sorties attendues. Le script affiche la précision de catégorie, l'extraction des produits/concurrents/sentiments et le rappel des événements indésirables. Il quitte avec une erreur si le rappel des événements indésirables n'est pas de 100 %. Sans configuration, il utilise le fournisseur `mock`.

## Organisation

- `web/` : Next.js App Router, UI, API serveur et tests Vitest.
- `ai-service/` : FastAPI, transcription, anonymisation, structuration et synthèses.
- `supabase/migrations/` : schéma, politiques RLS, fonctions et vues SQL.
- `supabase/seed-demo.mjs` : données fictives de démonstration.
- `evaluation/` : jeu de données et script d'évaluation.
- `docs/` : notes d'architecture.
