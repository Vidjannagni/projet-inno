# Architecture, territoires et anonymisation

## Architecture applicative

- `web/` est l'unique application déployable : Next.js 15 App Router, TypeScript, interface mobile-first et routes API. La racine Vercel est `web/`.
- `web/src/lib/ai/` contient le traitement IA TypeScript, exécuté exclusivement côté serveur. Les schémas de sortie sont validés avec Zod.
- `supabase/` contient le schéma PostgreSQL, les migrations, les politiques RLS, les vues Power BI et le script de seed.
- `evaluation/` contient les cas fictifs et le programme TypeScript exécuté par `npm run evaluate`.

La route `POST /api/feedback` crée d'abord un retour à l'état `pending` et répond `202`. `after()` poursuit ensuite le traitement : transcription éventuelle, extraction vision de 1 à 3 photos, anonymisation, rapprochement produit, structuration, mise à jour du retour et création d'une alerte si un événement indésirable est détecté. Un échec est enregistré avec le statut `error`. Aucun audio brut ni texte non anonymisé n'est persisté; les photos sont éphémères par défaut.

`llm.ts` est l'unique point d'appel aux fournisseurs LLM, via `fetch`. Il valide le JSON par schéma et réessaie une fois en cas de réponse invalide. `LLM_PROVIDER=mock` est le choix par défaut ; DeepSeek, Mistral et Anthropic sont sélectionnables par configuration. La transcription française utilise `STT_PROVIDER=mock`, `groq` ou `openai`. Les modes mock permettent la démonstration et les tests sans clé ni coût externe.

`vision.ts` est le seul module qui appelle les fournisseurs d'image (Anthropic, OpenAI, Mistral ou Gemini) via `fetch`, avec une validation Zod stricte et un nouvel essai sur JSON invalide. `VISION_PROVIDER=mock` est le défaut. L'image est transmise directement au fournisseur vision configuré; les champs extraits passent ensuite par l'anonymiseur avant le LLM de structuration. `STORE_IMAGES=false` évite tout stockage de l'image; l'option de stockage utilise le bucket privé et une rétention de 30 jours.

## Catalogue Sothema et rapprochement

La référence versionnée est `supabase/data/sothema_products.csv` (UTF-8 ; colonnes `segment,brand,form_hint,presentations`). Le script `npm run seed` la lit pour créer/mettre à jour les segments et produits. Le catalogue n'est pas lu par les routes de l'application et ne doit pas être édité par le seed.

La clé produit est le couple **segment + marque** : une marque peut apparaître dans plusieurs segments. En particulier, `COQ PARACETAMOL` est présent en Pédiatrie et en Pneumologie. Si le texte ne permet pas de trancher le segment, aucun segment ne doit être deviné et le retour est marqué `product_ambiguous` pour vérification. La source ne contient pas l'Urologie ; aucun produit ou segment de remplacement ne doit être inventé.

Le rapprochement classe jusqu'à trois candidats à partir d'une normalisation, de correspondances exactes/préfixes, d'une distance d'édition et d'une clé phonétique française. Le prompt de structuration ne peut sélectionner qu'un candidat ou `null`. Les concurrents absents du catalogue restent dans `competitor_mentioned`, jamais dans `product_id`. Les scores faibles, l'absence de produit lorsqu'un médicament est évoqué, l'ambiguïté et l'absence de catégorie produisent des motifs de vérification. La correction marketing est limitée au catalogue et est auditée.

## Anonymisation : portée et limites

Avant tout appel à un LLM externe, `anonymize.ts` masque par règles les adresses électroniques, les numéros de téléphone (dont formats marocains), les adresses postales reconnues et les noms suivant certains titres/honorifiques ou formes telles que « patient X », « Mme X » et « M. X ». Les marques du catalogue sont temporairement protégées pendant cette opération afin de ne pas être supprimées.

Cette anonymisation est déterministe mais **ne remplace pas un outil de détection d'entités ou une revue humaine**. Une formulation inhabituelle, une faute de transcription, un nom sans titre, une adresse partielle ou un identifiant non prévu par les règles peut ne pas être détecté. À l'inverse, une expression ressemblant à un nom/adresse peut être masquée à tort. Les marques ne sont protégées que si elles figurent dans le catalogue actif transmis au pipeline.

Évitez d'inclure des informations directement identifiantes dans les retours. Les règles réduisent le risque avant transmission, mais ne garantissent pas la suppression de toute donnée personnelle. L'application conserve uniquement le texte anonymisé et ne stocke jamais le fichier audio.

## Données, rôles et reporting

PostgreSQL stocke profils/rôles, segments thérapeutiques, produits, catégories, retours structurés, alertes, corrections et synthèses. Les politiques RLS limitent l'accès des MSR à leurs retours, des managers à leur équipe, et des rôles spécialisés à leurs fonctions. Le service-role Supabase est réservé au code serveur et au seed.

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
