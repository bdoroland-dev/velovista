# VeloVista — déploiement Netlify

## Déployer le site complet (recommandé)

Le dossier contient la page mobile et une Edge Function pour l’OAuth Strava. L’Edge Function garde le Client Secret hors du navigateur. Pour la publier, décompresse le ZIP, ouvre un terminal dans le dossier `VeloVista-Netlify`, connecte-toi à Netlify avec `npx netlify-cli@latest login`, puis lance `npx netlify-cli@latest deploy --prod`. Si Netlify demande un site, crée-le ou lie-le à ton compte. La version CLI doit être récente (12.2.8 ou plus).

Après le premier déploiement, ouvre les variables d’environnement du site dans Netlify et ajoute avec le scope **Functions** :

- `STRAVA_CLIENT_ID` : le Client ID de ton application Strava.
- `STRAVA_CLIENT_SECRET` : son secret, à garder confidentiel.
- `SESSION_SECRET` : une valeur aléatoire longue (au moins 32 caractères).

Redéploie ensuite le site. Dans Strava > Paramètres API, indique le domaine Netlify de ton site dans **Authorization Callback Domain**. Le retour OAuth est `https://TON-SITE.netlify.app/auth/callback`.

## Déploiement par glisser-déposer

Netlify Drop peut publier uniquement l’aperçu statique : décompresse ce ZIP puis dépose le dossier `public`. La connexion Strava nécessite le déploiement complet par CLI ou Git, car le glisser-déposer ne publie pas l’Edge Function.

## Données

La page affiche des activités fictives en mode aperçu jusqu’à la connexion Strava. Les activités synchronisées restent dans le stockage local du navigateur. La session Strava est chiffrée et placée dans un cookie sécurisé HttpOnly.
