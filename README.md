# Studio Stats

Tableau de bord TikTok pour Feuille2Cedric et Histoire2Cinema. Il affiche les tendances par compte ainsi que le classement et les relevés des vidéos.

L’application s’ouvre en mode démo. Pour commencer avec tes chiffres, importe un CSV depuis le tableau de bord ou saisis un relevé. Tu peux ajouter d’autres profils avec **Ajouter un compte**. Les données saisies ou importées restent dans le stockage local du navigateur. L’export CSV permet d’en conserver une copie.

Le site statique est publié avec GitHub Pages depuis la racine de la branche `main`.

## Synchronisation TikTok en sandbox

1. Crée une application sur [TikTok for Developers](https://developers.tiktok.com/), puis une [sandbox](https://developers.tiktok.com/docs/en/add-a-sandbox). Ajoute tes deux comptes dans **Target users** et active **Login Kit**, **Display API** et les permissions `user.info.basic`, `user.info.profile`, `user.info.stats` et `video.list`.
2. Crée ou choisis un projet Supabase. Applique la migration `supabase/migrations/20261202000100_tiktok_sync.sql` avec le CLI (`supabase link`, puis `supabase db push`). Dans le projet TikTok, déclare l’URL de retour exacte `https://<projet>.supabase.co/functions/v1/tiktok-sync/callback`.
3. Configure les secrets **TIKTOK_CLIENT_KEY**, **TIKTOK_CLIENT_SECRET**, **STUDIO_SYNC_KEY** et **STUDIO_APP_URL** dans les réglages des Edge Functions. Génère **STUDIO_SYNC_KEY** avec un générateur de mots de passe, avec au moins 32 caractères aléatoires. **STUDIO_APP_URL** est l’adresse GitHub Pages finissant par `/studio-stats/`. Déploie avec `supabase functions deploy tiktok-sync --no-verify-jwt`. La fonction vérifie la clé de synchronisation sur les routes privées et valide un état à usage unique au retour de TikTok.
4. Le serveur du déploiement est défini dans `app.js` (`syncEndpoint`). Dans **Synchronisation** sur Studio Stats, renseigne la clé de synchronisation, sélectionne un compte et clique sur son bouton d’autorisation. Vérifie le compte affiché sur l’écran de consentement TikTok. Le premier relevé est demandé au retour de l’autorisation. **Actualiser les relevés** permet de vérifier la collecte et de récupérer l’historique.
5. Pour automatiser la collecte, ajoute les secrets Vault `studio_sync_url` et `studio_sync_key`, puis exécute `supabase/schedule.sql` dans le SQL Editor. La tâche interroge TikTok chaque heure à la minute 15 et actualise le relevé du jour, heure de Paris. L’historique conserve un relevé par jour et par compte. Le tableau de bord récupère les relevés des 35 derniers jours à l’ouverture, puis toutes les cinq minutes si l’onglet est visible et la session active.

Pour retrouver tes relevés après avoir fermé le navigateur, utilise **Se souvenir de cet appareil** dans **Synchronisation**. Le serveur délivre un accès en lecture valable un an. **Administrer les comptes** permet de saisir la clé principale pour modifier les autorisations ou demander un nouveau relevé immédiatement.

Les nouveaux relevés portent sur les vidéos publiques. Les favoris restent disponibles via la saisie ou le CSV. Le premier relevé sert de référence pour calculer les vues gagnées le lendemain. Les anciennes vidéos importées avec un identifiant local apparaissent à part si leur identifiant TikTok ne correspond pas. Les données de la sandbox servent à tester l’intégration. TikTok soumet l’utilisation en production à [ses critères d’approbation](https://developers.tiktok.com/docs/en/app-review-guidelines).
