# Fluently — Frontend

Application web Next.js (App Router) + TypeScript + Tailwind CSS.

## Démarrage

```bash
cd frontend
npm install
cp .env.example .env.local   # optionnel
npm run dev                  # http://localhost:3000
```

Sans `NEXT_PUBLIC_API_URL`, l'application tourne sur des **mocks** (`src/lib/mocks`) pour permettre
le développement en parallèle du backend. Pour appeler la vraie API, renseignez l'URL du backend NestJS
avec son préfixe : `NEXT_PUBLIC_API_URL=http://localhost:3000/api`.

Le backend écoute lui aussi sur le port 3000 : lancez alors le frontend sur un autre port
(`npm run dev -- -p 3001`).

## Scripts

| Commande | Rôle |
|---|---|
| `npm run dev` | Serveur de développement |
| `npm run build` | Build de production |
| `npm run lint` | ESLint |
| `npm run typecheck` | Vérification TypeScript |
| `npm test` | Tests unitaires (Jest + Testing Library) |
| `npm run test:coverage` | Tests + couverture (seuil 70 %, cf. DoD) |

## Écrans

| Ticket | Route | Description |
|---|---|---|
| FRONT-01 | `/register` | Inscription (prénom, nom, e-mail, mot de passe, langues) : validation client, appel `POST /auth/register`, gestion des erreurs API, redirection vers `/profile/setup` |
| FRONT-02 | `/` | Découverte : liste d'événements, filtres (ville, langue, type, date) synchronisés dans l'URL, appel `GET /events`, états de chargement / erreur / vide, pagination |
| FRONT-03 | `/events/[id]` | Détail d'un événement : hôte, langues, participants, derniers messages du chat, album photo, bouton « Rejoindre » (demande de participation) avec gestion complet / déjà inscrit / non connecté |

En mode mock, l'adresse `deja.inscrit@fluently.app` simule une erreur 409 (compte existant).
L'événement « Tapas y conversación » est complet, pour tester ce cas.

## Contrat d'API

Le frontend suit le backend tel qu'il existe (`feature/backend-initial-setup`). Les réponses brutes
(entités TypeORM) sont converties vers les types du frontend dans `src/lib/api/backend.ts` : si le
backend évolue, c'est le seul fichier à adapter.

| Écran | Appel | Remarques |
|---|---|---|
| Inscription | `POST /auth/register` `{ email, password, firstName, lastName }` → `{ access_token, user }` | Les langues choisies sont ensuite ajoutées via `GET /languages` + `POST /users/languages` (niveau « débutant » par défaut) |
| Découverte | `GET /events?city=` → `Event[]` | Le backend ne filtre que par ville et ne pagine pas : langue, date et pagination sont appliquées côté client |
| Détail | `GET /events/:id` | Photos et messages ne sont pas encore renvoyés par cet endpoint |
| Rejoindre | `POST /participations/events/:id/join` | Crée une demande `pending` ; seules les participations `accepted` comptent dans les places |

Attendu côté backend pour aller plus loin (BACK-05) : filtres `language`, `type`, `date` et pagination
sur `GET /events`, champ `type` sur l'événement, photos et derniers messages dans `GET /events/:id`.

## Structure

```
src/
  app/            routes (App Router)
  components/     composants UI par domaine (auth, events, ui)
  lib/api/        client HTTP + appels par ressource
  lib/mocks/      données de démonstration
  lib/validation/ validation des formulaires
  types/          types partagés (alignés sur l'UML)
  __tests__/      tests Jest
```
