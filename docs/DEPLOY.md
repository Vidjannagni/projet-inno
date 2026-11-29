# Déploiement sur Vercel

## Importer le dépôt

1. Importez `Vidjannagni/projet-inno` dans Vercel et sélectionnez **Next.js**.
2. Définissez **Root Directory** sur `web` et activez l'installation automatique.
3. Utilisez Node.js 20 ou plus récent. La commande de build est `npm run build`.
4. Pour un nouveau projet Supabase, appliquez une seule fois le contenu complet de `supabase/schema.sql` dans le SQL Editor. Pour un projet existant ayant déjà le schéma de base, exécutez successivement `supabase/migrations/002_territories_doctors.sql`, `003_insight_crm_scope.sql` puis `004_admin_territory_assignments.sql`. Les migrations sont idempotentes ; ne relancez pas le schéma complet sur une base déjà initialisée.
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
| `REVIEW_CONFIDENCE_THRESHOLD` | Non | Seuil de vérification, `0.7` par défaut |
| `PRODUCT_MATCH_THRESHOLD` | Non | Seuil de rapprochement produit, `0.8` par défaut |

`LLM_PROVIDER=mock` et `STT_PROVIDER=mock` permettent de tester sans clés externes. Le mode mock ne convient qu'à la démonstration. Après toute modification d'une variable, redéployez pour qu'elle soit prise en compte.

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

Le seed lit le catalogue versionné dans `supabase/data/sothema_products.csv` et envoie les données directement au projet configuré. Après application du schéma ou des migrations ci-dessus, relancez `npm run seed` pour créer ou mettre à jour les territoires, les comptes de démonstration, les médecins fictifs et leurs portefeuilles. Vérifiez l'environnement avant de l'exécuter : le seed cible directement le projet configuré.

L'import des médecins/portefeuilles est disponible dans `/admin`. Les colonnes obligatoires, règles de validation et modèles fictifs sont documentés dans [CRM_ALIGNMENT.md](./CRM_ALIGNMENT.md).

## Vérification après déploiement

1. Ouvrez `/api/health` et vérifiez `status: "ok"`, le SHA court, les fournisseurs actifs, le nombre de produits et `supabase_reachable: true`.
2. Connectez-vous sur `/login` avec un compte MSR de test.
3. Envoyez un retour texte, puis vérifiez son statut dans « Mes derniers retours » et sa présence sur `/dashboard`.
4. Envoyez une note vocale de moins de 90 secondes et vérifiez son traitement.
5. Envoyez un retour mentionnant un événement indésirable et vérifiez la création de l'alerte sur `/alerts`.
6. Vérifiez les filtres par segment, les motifs « à vérifier », la correction d'un retour et la génération d'une synthèse sur `/dashboard`.

## Journaux et retour arrière

- Dans le projet Vercel, **Deployments → déploiement concerné → Building** contient les journaux de build.
- Pour les erreurs d'exécution, ouvrez le déploiement puis **Functions → Logs**. Les routes API écrivent les erreurs de traitement dans les journaux serveur.
- Pour revenir en arrière, choisissez un déploiement sain dans **Deployments** et utilisez **Promote to Production**. Les modifications de base de données ne sont pas annulées avec le code : traitez-les séparément avec une migration corrective si nécessaire.
