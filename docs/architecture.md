# Architecture PharmaRadar et référence historique

## Architecture PharmaRadar v2

- `backend/` est l'API Node.js, Express et TypeScript. Elle vérifie les jetons Supabase, impose les rôles côté serveur et exécute le pipeline IA.
- `portal/` est le cockpit marketing Next.js. Ses lectures sont actualisées sans rechargement toutes les trois secondes.
- `mobile/` est l'application Expo Router des délégués. Elle envoie texte, audio ou photo sans écran de classement.
- `shared/theme.json` contient les tokens de marque consommés par le portail et le mobile.
- `supabase/` conserve PostgreSQL, Auth, RLS, le catalogue `data/sothema_products.csv` et les migrations. Les médias sont dans un bucket privé; `MEDIA_RETENTION_DAYS` règle la conservation (30 jours par défaut) et chaque lecture de média est journalisée.
- `web/` reste l'application historique et n'est pas retirée avant validation du scénario de bout en bout de PharmaRadar.

Les profils mobiles sont limités au rôle `msr` et à leur portefeuille; le portail accepte `marketing` et `admin`. Les vérifications du backend sont la frontière d'autorisation, pas l'affichage conditionnel dans les clients.

Le pipeline `backend/src/lib/ai/` reprend les modules et tests de l'application historique. `STT_PROVIDER=mock`, `LLM_PROVIDER=mock` et `VISION_PROVIDER=mock` permettent de tester sans fournisseur externe. Le texte est anonymisé avant tout appel à un LLM externe. Le traitement vision externe est bloqué pour les photos téléversées tant qu'elles n'ont pas fait l'objet d'un traitement d'anonymisation compatible; ne configurez pas un fournisseur vision externe pour les images terrain.

Le mobile et l'API exigent également une confirmation explicite de confidentialité pour chaque photo. Cette confirmation n'est pas une analyse automatique du contenu; la consigne interdit les photos de patients et de documents identifiants.

Le catalogue Sothema est lu depuis `supabase/data/sothema_products.csv`. Les actions du cockpit sont persistées et portent les identifiants de leurs observations sources; le portail affiche les preuves correspondantes.

## Architecture historique (`web/`)

Les éléments ci-dessous documentent l'application conservée dans `web/`; ils ne décrivent pas les nouveaux parcours backend/mobile/portal. Le déploiement historique reste disponible pendant la transition.

Cette application utilise Next.js App Router, TypeScript et des routes API. `web/src/lib/ai/` contient une copie antérieure du pipeline côté serveur. `evaluation/` conserve ses cas fictifs et son programme d'évaluation.

Dans l'application historique, `POST /api/feedback` crée d'abord un retour à l'état `pending` et répond `202`. `after()` poursuit le traitement : transcription éventuelle, extraction vision, anonymisation, rapprochement produit, structuration et création éventuelle d'une alerte. Un échec est enregistré avec le statut `error`.

Dans cette version historique, `llm.ts` est le point d'appel aux fournisseurs LLM et valide les sorties par schéma. Les modes `mock` existent pour la transcription, la vision et la structuration.

## Catalogue Sothema et rapprochement

La référence versionnée est `supabase/data/sothema_products.csv` (UTF-8 ; colonnes `segment,brand,form_hint,presentations`). Le script `npm run seed` la lit pour créer/mettre à jour les segments et produits. Le catalogue n'est pas lu par les routes de l'application et ne doit pas être édité par le seed.

La clé produit est le couple **segment + marque** : une marque peut apparaître dans plusieurs segments. En particulier, `COQ PARACETAMOL` est présent en Pédiatrie et en Pneumologie. Si le texte ne permet pas de trancher le segment, aucun segment ne doit être deviné et le retour est marqué `product_ambiguous` pour vérification. La source ne contient pas l'Urologie ; aucun produit ou segment de remplacement ne doit être inventé.

Le rapprochement classe jusqu'à trois candidats à partir d'une normalisation, de correspondances exactes/préfixes, d'une distance d'édition et d'une clé phonétique française. Le prompt de structuration ne peut sélectionner qu'un candidat ou `null`. Les concurrents absents du catalogue restent dans `competitor_mentioned`, jamais dans `product_id`. Les scores faibles, l'absence de produit lorsqu'un médicament est évoqué, l'ambiguïté et l'absence de catégorie produisent des motifs de vérification. La correction marketing est limitée au catalogue et est auditée.

## Anonymisation : portée et limites

Avant tout appel à un LLM externe, `anonymize.ts` masque par règles les adresses électroniques, les numéros de téléphone (dont formats marocains), les adresses postales reconnues et les noms suivant certains titres/honorifiques ou formes telles que « patient X », « Mme X » et « M. X ». Les marques du catalogue sont temporairement protégées pendant cette opération afin de ne pas être supprimées.

Cette anonymisation est déterministe mais **ne remplace pas un outil de détection d'entités ou une revue humaine**. Une formulation inhabituelle, une faute de transcription, un nom sans titre, une adresse partielle ou un identifiant non prévu par les règles peut ne pas être détecté. À l'inverse, une expression ressemblant à un nom/adresse peut être masquée à tort. Les marques ne sont protégées que si elles figurent dans le catalogue actif transmis au pipeline.

Évitez d'inclure des informations directement identifiantes dans les retours. Les règles réduisent le risque avant transmission, mais ne garantissent pas la suppression de toute donnée personnelle. L'application conserve uniquement le texte anonymisé et ne stocke jamais le fichier audio.

## Données, rôles et reporting

PostgreSQL stocke profils/rôles, segments thérapeutiques, produits, catégories, retours structurés, alertes, corrections et synthèses. Le schéma/RLS conserve les rôles historiques manager et pharmacovigilance pour `web/`; l'API PharmaRadar n'accepte que `msr`, `marketing` et `admin`. Les MSR sont limités à leurs observations et à leur portefeuille; marketing/admin ont accès aux données du portail. Le service-role Supabase est réservé au code serveur et au seed.

## Territoires et portefeuille médecins

Chaque manager est rattaché à un territoire. Les profils MSR portent le manager et le territoire de rattachement. `doctors` conserve uniquement le nom professionnel, la spécialité, la ville, le territoire, le secteur, la priorité et la référence CRM externe. `msr_doctors` définit le portefeuille et la fréquence de visite. Un retour peut être associé à un médecin ou rester un retour rapide sans médecin.

Le trigger `feedbacks_fill_hierarchy` copie le territoire et le manager du profil MSR lors de l'insertion. Il refuse un médecin qui n'appartient pas au portefeuille. Les politiques RLS limitent les médecins visibles pour un MSR à son portefeuille, et les données manager à son équipe/territoire. L'interface applique en plus les mêmes limites; les pages d'un médecin non autorisé retournent 404.

```mermaid
erDiagram
  TERRITORIES ||--o{ TERRITORIES : parent
  TERRITORIES ||--o{ PROFILES : "affecte"
  PROFILES ||--o{ PROFILES : "manager de"
  PROFILES ||--o{ MSR_DOCTORS : "portefeuille MSR"
  DOCTORS ||--o{ MSR_DOCTORS : "médecin du portefeuille"
  PROFILES ||--o{ FEEDBACKS : "auteur MSR"
  DOCTORS o|--o{ FEEDBACKS : "retour pour"
  FEEDBACKS ||--o{ ALERTS : "pharmacovigilance"
  FEEDBACKS ||--o{ FEEDBACK_CATEGORIES : "catégorisé"
  CATEGORIES ||--o{ FEEDBACK_CATEGORIES : "taxonomie"

  TERRITORIES {
    uuid id PK
    text name
    text kind
    uuid parent_id FK
  }
  PROFILES {
    uuid id PK
    text role
    uuid manager_id FK
    uuid territory_id FK
  }
  DOCTORS {
    uuid id PK
    text full_name
    text specialty
    text city
    uuid territory_id FK
    text priority
    text external_ref
  }
  MSR_DOCTORS {
    uuid msr_id PK,FK
    uuid doctor_id PK,FK
    int visit_frequency_days
  }
  FEEDBACKS {
    uuid id PK
    uuid msr_id FK
    uuid doctor_id FK
    uuid manager_id FK
    uuid territory_id FK
    text raw_text_anonymized
  }
```

Le tableau dashboard applique les filtres de territoire, manager, MSR, spécialité et médecin aux vues analytiques. `v_doctor_coverage` et les vues `powerbi_feedback_*` sont destinées au reporting connecté à PostgreSQL.

Les vues `powerbi_feedback_overview` et `powerbi_feedback_daily` présentent les produits et segments, ainsi que les mesures de reporting, sans le texte libre. Le compte Power BI doit utiliser un rôle de lecture dédié (`powerbi_reader`) et une connexion protégée ; ne jamais utiliser la clé service-role ou un compte propriétaire. La procédure est décrite dans le [README](../README.md#power-bi).

## Vérifications locales

Depuis `web/`, lancer `npm test`, `npm run lint`, `npm run typecheck`, `npm run evaluate` et `npm run build`. Le seed (`npm run seed`) requiert un `.env.local` configuré et cible directement le projet Supabase indiqué ; il est idempotent.
