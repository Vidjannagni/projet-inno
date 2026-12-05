# Portail PharmaRadar

Consultez le guide de lancement à la racine dans [`README.md`](../README.md).

Pour ouvrir la présentation publique avec des données exclusivement fictives :

```sh
npm run dev:demo
```

Le portail de démonstration est en lecture seule et n’accède pas à Supabase. Pour utiliser des données réelles, configurez l’API et Supabase, définissez `NEXT_PUBLIC_DEMO_MODE=false` dans `.env.local`, puis lancez `npm run dev`. Les rôles marketing/admin sont alors vérifiés par le backend.
