# Alignement CRM et import des portefeuilles

## Espace médecin

L'identifiant `doctors.external_ref` est la clé exportée par le CRM source. Elle est conservée pour l'import et les rapprochements, pas comme donnée affichée au MSR. Un médecin actif est affecté à un ou plusieurs MSR par `msr_doctors`; la fréquence de visite est facultative.

- `/` affiche « Mes médecins » : recherche, filtres spécialité/priorité et visites dues en tête.
- `/medecins/[id]` est l'espace dédié, avec capture déjà liée au médecin et historique des retours de l'utilisateur connecté.
- « Retour rapide » reste disponible sans médecin associé.
- `/historique` filtre les retours personnels par médecin.
- Manager : `/manager`, `/manager/msr/[id]` et `/manager/medecins/[id]` sont limités par RLS à l'équipe et au territoire.
- Les champs de révision/confiance restent réservés au back-office.

Le nom du médecin sélectionné est attaché par son identifiant métier; il n'est pas réextrait à partir du texte. Le texte libre est anonymisé avant l'appel IA. Le trigger `feedbacks_fill_hierarchy` détermine côté base le manager et le territoire de l'auteur et vérifie le portefeuille. L'API vérifie aussi le portefeuille avant insertion.

## Importer un export CRM

Dans `/admin` → « Import CSV », choisissez le type d'import puis un fichier UTF-8 séparé par des virgules. Les en-têtes doivent correspondre exactement aux modèles versionnés:

- `supabase/data/doctors_template.csv` : `external_ref,full_name,specialty,city,territory,sector,priority`
- `supabase/data/portfolios_template.csv` : `msr_email,doctor_external_ref,visit_frequency_days`

Les lignes des modèles sont des exemples entièrement fictifs. Ne les remplacez pas par des données de production dans le dépôt.

### Médecins

- `external_ref`, nom et spécialité sont obligatoires. La référence doit être unique dans le fichier.
- `territory` est facultatif; s'il est fourni, il doit correspondre au nom d'un territoire déjà créé (comparaison sans tenir compte de la casse).
- `sector` accepte `public`, `private`, `mixed` ou vide; la priorité accepte `A`, `B` ou `C`.
- L'import fait un upsert sur `external_ref`; il conserve notamment l'état actif/inactif existant en l'absence de colonne d'état dans le modèle.

### Portefeuilles

- `msr_email` doit correspondre au compte Auth d'un profil `msr`.
- `doctor_external_ref` doit correspondre à un médecin actif.
- `visit_frequency_days` peut être vide ou un entier strictement positif.
- Une ligne existante est mise à jour par la clé `(msr_id, doctor_id)`.

Le rapport indique les lignes créées, mises à jour ou rejetées, avec le numéro de ligne et la raison du rejet. L'import est limité à 2 000 lignes par fichier. Les changements effectués par l'administration sont inscrits dans `audit_log`.

Ordre de chargement initial : créer les territoires, importer les médecins, puis les portefeuilles. Les managers et MSR doivent exister dans Supabase Auth et dans `profiles` avant l'import des portefeuilles. L'onglet « Affectations » lie également chaque MSR à son manager et son territoire; le changement de territoire d'un manager synchronise son équipe et est audité.

## Vérification de l'isolation RLS

Après le seed, remplacez les identifiants ci-dessous par ceux de deux MSR et d'un manager de Casablanca, ainsi que l'identifiant du territoire de Rabat. À exécuter dans le SQL Editor Supabase; chaque bloc utilise le rôle `authenticated`, simule le sujet JWT puis annule la transaction.

```sql
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '<UUID_MSR_CASABLANCA_A>', true);
select id from public.feedbacks
where msr_id = '<UUID_MSR_CASABLANCA_B>';
-- Attendu : zéro ligne.
select id from public.doctors
where id in (
  select doctor_id from public.msr_doctors
  where msr_id = '<UUID_MSR_CASABLANCA_B>'
);
-- Attendu : zéro ligne, sauf médecin partagé dans le portefeuille du MSR A.
rollback;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '<UUID_MANAGER_CASABLANCA>', true);
select id from public.feedbacks
where territory_id = '<UUID_TERRITOIRE_RABAT>';
-- Attendu : zéro ligne.
select id from public.doctors
where territory_id = '<UUID_TERRITOIRE_RABAT>';
-- Attendu : zéro ligne.
rollback;
```

Pour le cas « médecin partagé », choisissez un médecin affecté uniquement au MSR B pour vérifier le refus. Les tests fonctionnels de `POST /api/feedback` couvrent aussi le rejet 403 d'un médecin hors portefeuille.
