# Confidentialité et données personnelles

Cette note décrit les protections applicatives et ne constitue pas un avis juridique. L'organisation doit valider les bases légales, les durées de conservation, l'information des personnes concernées et les formalités applicables au Maroc (loi 09-08) et, le cas échéant, au RGPD.

## Données des médecins

Le répertoire ne conserve que les champs nécessaires à la préparation et au suivi des visites : nom professionnel, spécialité, ville, territoire, secteur (public/privé/mixte), priorité, état actif et référence CRM externe. L'application n'a pas de champ pour le téléphone, l'e-mail ou l'adresse du médecin. N'ajoutez pas de coordonnées à `doctors` ni aux modèles CSV.

Un MSR peut lire les médecins de son portefeuille actif; un manager est limité à son équipe/territoire; marketing et administration ont les accès nécessaires à leurs fonctions. La pharmacovigilance ne voit que les médecins liés à un retour avec alerte. Ces règles sont appliquées en base par RLS, en plus des contrôles d'interface. L'accès administrateur aux médecins et aux portefeuilles est inscrit dans `audit_log`.

Les identifiants `external_ref` sont des références métier du CRM, non des coordonnées. Les données de démonstration — comptes, médecins, retours — doivent rester fictives.

## Retours et anonymisation

L'audio est transitoire : il n'est pas écrit dans la base et est écarté après transcription. Le texte original non anonymisé n'est pas persisté. Les retours gardent seulement `raw_text_anonymized` et les champs structurés utiles, dont les catégories, le sentiment, la confiance et, si nécessaire, un extrait d'événement indésirable.

L'anonymisation par règles et le rapprochement des médecins réduisent les identifiants directs avant l'appel LLM, mais ne garantissent pas la suppression de toute donnée personnelle. Un nom inhabituel ou une formulation ambiguë peut échapper aux règles. Limitez les détails identifiants dans le texte libre; utilisez `doctor_id` plutôt que de répéter le nom du médecin.

Le retour rapide sans médecin reste permis. L'identifiant médecin et le territoire/manager dénormalisés ne doivent pas être considérés comme des données d'identification clinique.

## Mesures d'accès et d'exploitation

- RLS est activé pour les tables métier; les politiques de portefeuille et de territoire sont définies dans `supabase/migrations/20261129010000_territories_doctors.sql`.
- Le service-role est réservé au serveur et au seed, jamais au navigateur ou à Power BI.
- Les corrections, affectations et changements de médecins/portefeuilles sont audités dans `audit_log`.
- Les secrets résident dans les variables d'environnement non versionnées; ne pas commiter `.env.local`.
- Les durées de conservation et procédures d'effacement doivent être fixées par l'organisation avant production. Les références étrangères utilisent des suppressions préservant l'historique lorsque cela est possible.

## Contrôle RLS

Suivez les blocs SQL de vérification MSR/manager dans [CRM_ALIGNMENT.md](./CRM_ALIGNMENT.md). Validez aussi avec des sessions Auth réelles après toute modification des politiques ou de l'organisation.
