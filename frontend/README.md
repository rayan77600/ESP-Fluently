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
| FRONT-04 | `/events/[id]/checkin` | Check-in par QR code : le participant accepté affiche son QR (avec code de secours) sur la page de l'événement ; l'hôte scanne à la caméra ou saisit le code, avec retour visuel et vibration, et voit la liste des arrivées |
| FRONT-05 | `/events/[id]` | Chat de groupe en temps réel (Socket.io) : historique, envoi avec affichage immédiat, indicateur « … écrit », état de connexion, notification quand l'onglet est en arrière-plan ; réservé à l'hôte et aux participants acceptés |

En mode mock, l'adresse `deja.inscrit@fluently.app` simule une erreur 409 (compte existant).
L'événement « Tapas y conversación » est complet, pour tester ce cas. Après une inscription en mode mock,
vous êtes l'hôte de « Atelier de conversation » : son scanner accepte les codes de démonstration
`FLY-7-DEMO1` à `FLY-7-DEMO9`.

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

| Check-in — participant | `GET /events/:id/checkin/qr` → `{ qrToken, expiresAt }` | **À créer côté backend.** Jeton court et signé, réservé aux participations `accepted` |
| Check-in — hôte | `POST /events/:id/checkin` `{ qr_token }` → `{ participant, checkedInAt }` | **À créer côté backend (BACK-07).** Erreurs attendues : 400 invalide ou expiré, 403 pas l'hôte, 409 déjà enregistré |
| Chat — connexion | Socket.io, namespace `/chat` sur l'origine de l'API (sans `/api`), JWT dans `auth.token` | **À créer côté backend.** Transports `websocket` puis `polling` |
| Chat — rejoindre | `chat:join { eventId }` → ack `{ ok, data: Message[] }` | **À créer côté backend.** Refus si l'utilisateur n'est ni l'hôte ni participant accepté |
| Chat — envoyer | `chat:message { eventId, content }` → ack `{ ok, data: Message }`, diffusé à la salle en `chat:message` | **À créer côté backend.** `Message = { id, eventId, content, sentAt, author }` |
| Chat — saisie | `chat:typing { eventId, typing }`, diffusé en `chat:typing { eventId, user, typing }` | **À créer côté backend** |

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
