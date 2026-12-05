# PharmaRadar

PharmaRadar est la nouvelle plateforme Sothema de collecte et d'exploitation des remontées terrain : une application mobile Expo pour les délégués, un portail marketing Next.js et une API Node/Express. L'application historique `web/` reste disponible pendant la transition et ne sera pas supprimée avant validation du scénario de bout en bout.

## Architecture

- [`mobile/`](./mobile/) : connexion Supabase, portefeuille médecins, observations texte/audio/photo et biométrie locale facultative.
- [`backend/`](./backend/) : API TypeScript, contrôle des rôles côté serveur, synchronisation Supabase et pipeline IA/testé.
- [`portal/`](./portal/) : cockpit marketing, preuves d'actions, filtres, correction, médias privés, export CSV et administration. Actualisation automatique toutes les 3 secondes.
- [`shared/theme.json`](./shared/theme.json) : tokens visuels utilisés par le mobile et le portail.
- [`supabase/`](./supabase/) : schéma, migrations et catalogue Sothema [`sothema_products.csv`](./supabase/data/sothema_products.csv).
- [`web/`](./web/) : application historique conservée; son code n'est pas le démarrage recommandé pour PharmaRadar.

Documentation de contexte : [architecture](./docs/architecture.md), [alignement CRM](./docs/CRM_ALIGNMENT.md), [confidentialité historique](./docs/privacy.md) et [déploiement historique](./docs/DEPLOY.md). Les deux derniers guides décrivent surtout `web/`; suivez les instructions ci-dessous pour les nouvelles applications.

## Démarrage local

Prérequis : Node.js 20.9+, npm et un projet Supabase. Le téléphone et le PC doivent être sur le même réseau Wi-Fi. Le backend écoute sur `0.0.0.0:4000`; utilisez l'adresse IP locale du PC dans la configuration mobile, pas `localhost`.

### 1. Supabase

Pour une base neuve, appliquez le schéma initial `supabase/schema.sql`. Pour une base issue de l'application historique, appliquez les migrations manquantes, notamment `20261129010000_territories_doctors.sql`, puis les migrations PharmaRadar :

```text
supabase/migrations/20261205000000_pharmaradar_media.sql
supabase/migrations/20261205001000_pharmaradar_decision_actions.sql
```

Les migrations créent un bucket média privé, les journaux d'accès, les références de rétention et les actions décisionnelles liées à leurs preuves. N'appliquez-les qu'au projet Supabase voulu. Le catalogue `supabase/data/sothema_products.csv` est conservé tel quel.

Pour un essai avec les comptes et données fictifs déjà fournis, configurez `web/.env.local` à partir de `web/.env.example`, renseignez les URL Supabase, la clé `service_role` et un `DEMO_USER_PASSWORD`, puis lancez `npm run seed` depuis `web/`. Les comptes de test incluent `msr.demo@example.test` et `marketing.demo@example.test`; le mot de passe est celui défini dans cette variable. Réservez ce seed aux environnements de démonstration et activez les badges « Démo » dans les deux clients.

### 2. Backend

```sh
cd backend
npm install
cp .env.example .env
npm run dev
```

Renseignez `SUPABASE_URL`, `SUPABASE_ANON_KEY` et `SUPABASE_SERVICE_ROLE_KEY` dans `backend/.env`. La clé `service_role` reste exclusivement côté serveur; ne la copiez jamais dans le portail ou l'application mobile. Le fichier d'exemple configure les mocks et un texte de transcription fictif pour le scénario concurrent/formation. Gardez les mocks actifs pour les essais locaux.

### 3. Portail marketing

Dans un autre terminal :

```sh
cd portal
npm install
cp .env.example .env.local
npm run dev
```

Le portail démarre sur `http://localhost:3001`. L’exemple `.env.example` active le mode Démo public en lecture seule avec des exemples fictifs; lancez `npm run dev:demo` pour l’ouvrir sans connexion Supabase. Pour utiliser des données réelles, configurez Supabase et l’API, puis mettez `NEXT_PUBLIC_DEMO_MODE=false` dans `.env.local` et démarrez avec `npm run dev`. Ne désactivez pas l’authentification sur un environnement contenant des données réelles.

### 4. Mobile avec Expo Go

Dans `mobile/.env`, renseignez les variables Expo publiques et l'adresse LAN du PC :

```dotenv
EXPO_PUBLIC_API_URL=http://192.168.1.20:4000
EXPO_PUBLIC_SUPABASE_URL=https://<projet>.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=<clé anon publique>
EXPO_PUBLIC_DEMO_MODE=true
```

Remplacez l'adresse IP par celle de votre ordinateur. Puis lancez :

```sh
cd mobile
npm install
npx expo start --lan
```

Scannez le QR code avec Expo Go. L’exemple `.env.example` active le mode Démo public en lecture seule; lancez `npm run start:demo` pour afficher les exemples sans connexion Supabase. Texte, médias et envois sont désactivés en Démo. Pour le fonctionnement réel, mettez `EXPO_PUBLIC_DEMO_MODE=false` dans `.env` et configurez l’API/Supabase. Sans le mode Démo, le micro et la caméra utilisent des modules disponibles dans Expo Go et l’envoi photo demande une confirmation de confidentialité. `expo-local-authentication` permet l'authentification biométrique de l'appareil sans envoyer ni stocker de visage. Limite : Face ID sur iOS ne peut pas être validé dans Expo Go; il faut un development build. L'application désactive cette option Face ID dans Expo Go et conserve la connexion par mot de passe.

## Vérification

Exécutez les contrôles depuis chaque application :

```sh
(cd backend && npm test && npm run lint && npm run typecheck)
(cd portal && npm test && npm run lint && npm run typecheck && npm run build)
(cd mobile && npm run lint && npm run typecheck && npx expo export --platform android)
```

Scénario de validation : connecter un compte `msr`, enregistrer une note vocale disant « Un concurrent propose une formation à un médecin », vérifier sa remontée et son classement dans le portail, ouvrir l'action du cockpit et sa preuve, puis exporter le CSV. Le traitement mock de transcription est paramétrable via `STT_MOCK_TRANSCRIPT`. Le parcours complet nécessite un projet Supabase configuré avec les migrations et les comptes/portefeuilles appropriés; il n'a pas lieu automatiquement pendant les tests unitaires.

## Sécurité et limites

- Les routes API et les données Supabase restent protégées par rôle : `msr` pour le mobile et son portefeuille, `marketing`/`admin` pour le portail. Les modes publics Démo n’utilisent aucune donnée réelle et sont en lecture seule.
- Les données libres sont anonymisées avant tout appel à un LLM externe. Les photos terrain ne sont pas envoyées à un fournisseur vision externe : le traitement vision externe reste bloqué tant qu'une étape de suppression des identifiants visuels n'est pas disponible.
- Les médias sont stockés dans un bucket privé, conservés 30 jours par défaut (`MEDIA_RETENTION_DAYS`) et leur accès est journalisé. Le mobile et le backend exigent une confirmation avant l'envoi d'une photo; cette attestation n'est pas une détection automatique. Ne photographiez jamais un patient, une ordonnance nominative ou une donnée identifiante.
- Les jeux de démonstration doivent contenir uniquement des données fictives et être signalés par « Démo ». Aucun indicateur ne doit être fabriqué.
- Les logos officiels PharmaRadar/Sothema ne sont pas présents dans le dépôt; les interfaces affichent les noms en texte jusqu'à réception des fichiers dans `assets/`.
