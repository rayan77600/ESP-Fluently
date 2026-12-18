# Exploitation et revue de sécurité du 18 décembre 2026

## Démarrer en local

À la racine du dépôt, avec Node.js 24 et Docker Compose v2 récent, exécuter les commandes suivantes.

```sh
node scripts/init-dev.mjs
docker compose -f backend/docker-compose.yml up --build -d --wait --wait-timeout 240
node scripts/smoke.mjs
```

Le script crée `backend/.env` une seule fois à partir du modèle. Sur une ancienne installation, bien vérifier les variables et remplacer les anciennes valeurs avant de démarrer. Les ports écoutent uniquement sur la machine locale. Le projet Compose `fluently-dev` possède son propre volume PostgreSQL.

| Composant | Accès local |
| --- | --- |
| Next.js, connecté à NestJS | http://localhost:3001 |
| API, état de la base et Swagger | http://localhost:3000/api/health et http://localhost:3000/docs |
| PostgreSQL et pgAdmin | localhost:5432 et http://localhost:8080 |
| Conversation, recommandation, matchmaking, génération d’événements, analyse des retours | Ports 8001 à 8005 dans cet ordre, routes `/` et `/health` |

Dans pgAdmin, utiliser le nom de serveur interne `postgres` sur le port 5432. Les identifiants sont dans le fichier local. Chaque dossier de service définit son contexte de construction et son propre `.dockerignore`. Le `.gitignore` commun protège le dépôt.

```sh
docker compose -f backend/docker-compose.yml ps
docker compose -f backend/docker-compose.yml logs -f app frontend
docker compose -f backend/docker-compose.yml down
```

L’arrêt conserve les données. L’option `--volumes` efface les volumes associés et reste réservée à la CI jetable.

## Contrôles automatisés (4.1, 4.2 et 5.2)

[Fluently CI](../.github/workflows/ci.yml) s’exécute sur les push et les pull requests. Le jeton GitHub n’a qu’un accès en lecture au contenu. Aucune clé de staging n’est nécessaire.

- Frontend et backend exécutent `npm ci`, `npm audit --audit-level=high`, ESLint, Jest et le build. Next.js passe aussi la vérification TypeScript.
- Les tests HTTP NestJS utilisent PostgreSQL et refusent de démarrer en dehors de `NODE_ENV=test` et de la base `fluently_test`.
- Les cinq services Python passent Ruff. Pytest vérifie les résultats du matchmaking. Le contrôle HTTP vérifie aussi le nom et le statut de chaque service.
- Trivy recherche les secrets dans la copie de travail avant la génération du fichier local. La CI refuse le suivi de fichiers `.env` hors modèles. Elle bloque les failles élevées ou critiques avec correctif dans les dépendances et les sept images construites. Les rapports de vulnérabilités sont disponibles sept jours dans `trivy-reports`. Les deux images tierces PostgreSQL et pgAdmin sont utilisées en développement et ne font pas partie de ces sept images.
- Les contrôles vérifient le démarrage des neuf conteneurs, puis les images finales Node sur la base jetable déjà initialisée. Le test de prévisualisation vérifie également HSTS, CORS et la fermeture de Swagger.

Pour rejouer les tests de sécurité depuis la racine avec la stack démarrée, créer la base de test une seule fois, puis lancer Jest dans le conteneur de développement. Les commandes supposent le nom d’utilisateur local par défaut.

```sh
docker compose -f backend/docker-compose.yml exec -T postgres createdb -U fluently fluently_test
docker compose -f backend/docker-compose.yml exec -T -e NODE_ENV=test -e DB_NAME=fluently_test app npm run test:e2e -- --runInBand
```

## Secrets et rotation (5.1, R05)

Le générateur tire 32 octets aléatoires indépendants pour chaque valeur sensible. `JWT_SECRET`, `DB_PASSWORD` et `PGADMIN_DEFAULT_PASSWORD` restent hors Git et hors des images. Les variables publiques Next.js sont lisibles par le navigateur. Ne jamais y placer de secret ni publier la sortie complète de `docker compose config`.

**Anciennes installations** — Un fichier de configuration et un compte administrateur prédéfini ont existé dans Git. Toute valeur réutilisée doit être considérée comme exposée. La suppression des fichiers de la branche laisse subsister les anciens commits et les comptes des bases préexistantes.

1. Inventorier les environnements et comptes concernés, désactiver ou réinitialiser l’ancien compte administrateur et examiner les accès. Aucun administrateur n’est créé au démarrage. Toute attribution initiale du rôle doit être validée par un responsable de la base.
2. Remplacer les mots de passe dans PostgreSQL et pgAdmin puis dans le gestionnaire de secrets de chaque environnement. Modifier uniquement le fichier local ne change pas le mot de passe d’un volume initialisé.
3. Générer une nouvelle clé JWT par environnement et redémarrer les instances ensemble. Les anciennes sessions deviennent invalides. Vérifier la connexion, la réponse 401 aux anciens jetons et la santé de l’API.
4. Signaler toute exposition passée à l’équipe. Coordonner séparément un éventuel nettoyage d’historique pour éviter d’écraser des branches de travail.

## Revue JWT et rôles (5.3 et 5.4, ENF-02 et ENF-03)

L’API accepte un jeton Bearer signé en HS256, émis par `fluently-api` pour `fluently-web`, valable au maximum 24 h. Le sujet est un identifiant numérique. Le rôle est relu en base à chaque requête authentifiée. La suppression d’un compte et la révocation d’un rôle prennent effet sans attendre l’expiration du jeton.

| Accès contrôlé | Droit attendu |
| --- | --- |
| Visiteur | Lire les langues et événements publics, sans les demandes en attente ni les coordonnées privées des membres. |
| Inscription et profil | Le serveur impose `user` à l’inscription. Les champs supplémentaires, dont `role`, sont refusés. Chacun modifie son propre profil. |
| Membre | Demander ou annuler sa participation et consulter sa demande. La création du premier événement attribue le rôle `host` dans la même transaction, sans rétrograder un administrateur. |
| Hôte | Modifier ou supprimer ses événements et traiter les demandes qui s’y rapportent. Le serveur compare le propriétaire à l’identité authentifiée. |
| Administrateur | Lister les utilisateurs et gérer le catalogue des langues. Les règles de propriété des événements restent applicables. |

Les [tests HTTP](../backend/test/app.e2e-spec.ts) vérifient notamment les refus 400, 401 et 403, le retrait immédiat des droits, la protection des données de profil, les réponses 413 et 429 et les en-têtes HTTP. Les [tests de configuration](../backend/src/app.controller.spec.ts) couvrent les secrets invalides, les origines interdites et l’indisponibilité de la base.

Les mots de passe sont hachés avec bcrypt et limités à 72 octets. L’API utilise Helmet, des origines explicites, la validation des requêtes, des paramètres SQL liés et une limite de corps de 64 Kio. Par adresse IP et par route, le plafond est de 120 requêtes par minute, abaissé à 5 inscriptions et 10 connexions.

### Limites et préparation du staging (4.3, échéance du 8 janvier 2027)

- Le navigateur stocke le jeton dans `localStorage`. Une faille XSS pourrait le lire. Les requêtes authentifiées utilisent l’en-tête Authorization. Si des cookies de session sont introduits, prévoir HttpOnly, Secure, SameSite et une protection CSRF adaptée.
- La limitation est en mémoire par instance. Avant plusieurs réplicas, prévoir un stockage partagé et configurer la confiance envers le proxy uniquement pour les intermédiaires connus.
- Le fichier [de prévisualisation](../backend/docker-compose.preview.yml) cible la CI éphémère. Le staging permanent nécessite une cible HTTPS, des secrets distincts, un schéma PostgreSQL migré et un mécanisme de déploiement avec retour arrière. La synchronisation automatique du schéma est désactivée en staging et en production. Construire le frontend avec la véritable URL publique de l’API et déclarer l’origine HTTPS du site dans `CORS_ORIGINS`.
