# Petit Bac Online (étape 1)
## Configuration Firebase
1. console.firebase.google.com : créer un projet puis ajouter une application Web.
2. Authentication > Méthode de connexion : activer « Anonyme ».
3. Realtime Database : créer la base (mode verrouillé).
4. Copier la configuration dans public/js/config.js (avec databaseURL).
5. `npm i -g firebase-tools`, `firebase login`, `firebase use --add`, `firebase deploy`.

## Test
Ouvrir l’adresse sur deux appareils, créer une salle, rejoindre, se déclarer prêts, lancer.

## Limite actuelle
Les scores sont calculés par l’appareil de l’hôte : un hôte malveillant peut tricher.
L’étape 2 déplacera ce calcul sur un serveur FastAPI (Firebase Admin).

## Étapes suivantes
Serveur de score, comptes e-mail/Google, profils, statistiques et historique,
nettoyage des salons expirés, joueurs connectés, choix manuel du thème.
