# Déploiement sur Vercel

## Importer le dépôt

1. Importez `Vidjannagni/projet-inno` dans Vercel et sélectionnez **Next.js**.
2. Définissez **Root Directory** sur `web` et activez l'installation automatique.
3. Utilisez Node.js 20 ou plus récent. La commande de build est `npm run build`.
4. Pour un nouveau projet Supabase, appliquez une seule fois le contenu complet de `supabase/schema.sql` dans le SQL Editor. Pour un projet existant, exécutez `supabase/migrations/20261129010000_territories_doctors.sql` dans le SQL Editor. La migration est idempotente ; ne relancez pas le schéma complet sur une base déjà initialisée.
5. Ajoutez les variables ci-dessous dans **Settings → Environment Variables**. Configurez-les séparément pour **Production** et **Preview**. Pour isoler les essais, préférez un projet Supabase dédié aux previews.

| Variable | Obligatoire | Valeur / usage |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Oui | URL du projet Supabase |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Oui | Clé publique `anon` du projet |
| `SUPABASE_SERVICE_ROLE_KEY` | Oui | Clé serveur uniquement ; ne jamais la préfixer par `NEXT_PUBLIC_` |
| `LLM_PROVIDER` | Non | `mock` par défaut, ou `deepseek`, `mistral`, `anthropic` |
| `LLM_API_KEY` | Selon le fournisseur | Clé du fournisseur LLM sélectionné |
| `LLM_BASE_URL` | Non | URL personnalisée, notamment pour DeepSeek/OpenAI-compatible |
| `LLM_MODEL` | Non | Remplace le modèle par défaut |
| `STT_PROVIDER` | Non | `mock` par défaut, ou `groq`, `openai` |
| `STT_API_KEY` | Selon le fournisseur | Clé du fournisseur de transcription |
| `VISION_PROVIDER` | Non | `mock` par défaut, ou `anthropic`, `openai`, `mistral`, `gemini` |
| `VISION_API_KEY` | Selon le fournisseur | Clé privée du fournisseur de vision sélectionné |
| `VISION_BASE_URL` | Non | URL personnalisée du fournisseur de vision |
| `VISION_MODEL` | Non | Modèle de vision ; défauts économiques : Haiku (Anthropic), `gpt-4o-mini` (OpenAI), Pixtral 12B (Mistral), Flash (Gemini) |
| `VISION_MOCK_FIXTURE` | Non | Fixture déterministe : `posology`, `competitor` ou `unreadable` |
| `STORE_IMAGES` | Non | `false` par défaut ; `true` conserve les images dans le bucket Supabase privé |
| `REVIEW_CONFIDENCE_THRESHOLD` | Non | Seuil de vérification, `0.7` par défaut |
| `PRODUCT_MATCH_THRESHOLD` | Non | Seuil de rapprochement produit, `0.8` par défaut |

`LLM_PROVIDER=mock`, `STT_PROVIDER=mock` et `VISION_PROVIDER=mock` permettent de tester sans clés externes. Le mock vision fournit une notice Sothema fictive, une brochure concurrente fictive ou un document illisible selon `VISION_MOCK_FIXTURE`. Les modèles par défaut des fournisseurs vision sont `claude-3-5-haiku-latest`, `gpt-4o-mini`, `pixtral-12b-2409` et `gemini-2.0-flash`; confirmez leur disponibilité et leur tarification auprès du fournisseur avant activation. Après toute modification d'une variable, redéployez pour qu'elle soit prise en compte.

Les photos sont réduites côté navigateur et limitées côté serveur à trois fichiers JPEG/PNG/WebP, 950 Ko par image, et 4,5 Mo pour la requête. Avec `STORE_IMAGES=false`, elles ne sont ni téléversées dans Storage ni conservées après extraction. Avec `true`, le serveur les place dans le bucket privé `feedback-images`; les politiques n'autorisent la lecture que par l'auteur et l'administration. Configurez une suppression quotidienne des objets âgés de plus de 30 jours dans Supabase Cron (exécution SQL avec un rôle d'administration) :

```sql
delete from storage.objects
where bucket_id = 'feedback-images'
  and created_at < now() - interval '30 days';
```

Le fournisseur vision reçoit les images et le prompt d'extraction configuré; les champs extraits sont ensuite anonymisés avant persistance et avant l'appel au fournisseur LLM de structuration. La configuration ne contacte que le fournisseur nommé par `VISION_PROVIDER`. Vérifiez la localisation, la rétention et les conditions contractuelles de traitement des images avec le fournisseur choisi.

## Supabase Auth

Dans **Authentication → URL Configuration** :

- **Site URL** : domaine de production, par exemple `https://retours.exemple.fr`.
- **Redirect URLs** : ajoutez le domaine de production (`https://retours.exemple.fr/**`) et le motif Preview propre au projet Vercel (`https://<projet>-*-<equipe>.vercel.app/**`). Remplacez les éléments entre chevrons par les noms exacts affichés dans les URL de déploiement Vercel.

Évitez un joker couvrant tous les domaines `vercel.app`. La connexion actuelle utilise le formulaire `/login`; ces URL servent aussi aux liens et redirections Auth de Supabase.

## Déploiements continus

Chaque push sur la branche de production déclenche un déploiement Production. Les pushes sur les autres branches et les pull requests créent des déploiements Preview. Vérifiez le domaine et le projet Supabase associés avant d'y saisir des retours de démonstration.

## Seed sur le projet hébergé

Depuis votre poste ou le Codespace, créez `web/.env.local` à partir de `web/.env.example`, puis renseignez l'URL Supabase, la clé `SUPABASE_SERVICE_ROLE_KEY` et `DEMO_USER_PASSWORD`. Ce fichier est ignoré par Git. Exécutez ensuite :

```sh
cd web
npm run seed
```

Le seed lit le catalogue versionné dans `supabase/data/sothema_products.csv` et envoie les données directement au projet configuré. Après application du schéma ou de la migration ci-dessus, relancez `npm run seed` pour créer ou mettre à jour les territoires, les comptes de démonstration, les médecins fictifs et leurs portefeuilles. Vérifiez l'environnement avant de l'exécuter : le seed cible directement le projet configuré.

L'import des médecins/portefeuilles est disponible dans `/admin`. Les colonnes obligatoires, règles de validation et modèles fictifs sont documentés dans [CRM_ALIGNMENT.md](./CRM_ALIGNMENT.md).

## Vérification après déploiement

1. Ouvrez `/api/health` et vérifiez `status: "ok"`, le SHA court, les fournisseurs actifs, le nombre de produits et `supabase_reachable: true`.
2. Connectez-vous sur `/login` avec un compte MSR de test.
3. Envoyez un retour texte, puis vérifiez son statut dans « Mes derniers retours » et sa présence sur `/dashboard`.
4. Envoyez une note vocale de moins de 90 secondes et vérifiez son traitement.
5. Envoyez un retour mentionnant un événement indésirable et vérifiez la création de l'alerte sur `/alerts`.
6. Sur un espace médecin, joignez une photo d'un document fictif; vérifiez le retour `photo` ou `mixed`, l'extraction et le statut `document_unreadable` avec la fixture correspondante.
7. Vérifiez les filtres par segment, les motifs « à vérifier », la correction d'un retour et la génération d'une synthèse sur `/dashboard`.

## Journaux et retour arrière

- Dans le projet Vercel, **Deployments → déploiement concerné → Building** contient les journaux de build.
- Pour les erreurs d'exécution, ouvrez le déploiement puis **Functions → Logs**. Les routes API écrivent les erreurs de traitement dans les journaux serveur.
- Pour revenir en arrière, choisissez un déploiement sain dans **Deployments** et utilisez **Promote to Production**. Les modifications de base de données ne sont pas annulées avec le code : traitez-les séparément avec une migration corrective si nécessaire.
