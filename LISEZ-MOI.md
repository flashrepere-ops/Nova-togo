# Liaison NOVA World et Link-Messenger (même projet Firebase)

## Décision
NOVA World est installée dans le **projet Firebase de Link-Messenger**. Les deux applications partagent :
- **Authentication** : un seul compte par email, donc le même identifiant (uid) dans les deux applications.
- **Firestore** : une seule base, avec des collections séparées.
- **Un seul fichier de règles** (`firestore.rules`), qui contient les règles de Link-Messenger (inchangées) et celles de NOVA World.

## Collections : qui utilise quoi
| Application | Collections |
|---|---|
| Link-Messenger | `users`, `conversations`, `groups`, `statuses`, `wallets`, `businesses`, `linklove_*`, `announcements` |
| NOVA World | `shops`, `nova_users`, `orders`, `chats`, `stories`, `reports`, `bookings`, `taxi_requests`, `settings`, `stats`, `presence`, `ecosysteme`… |
| Partagées | `admins`, `banned`, `wallets` (Link Pay / NOVA Pay), `ecosysteme` |

**Important : NOVA World ne touche jamais à `users`.** Ses données de profil sont dans `nova_users` (lisible seulement par la personne et l'admin).
Link-Messenger ne doit pas écrire dans les collections de NOVA World.

## Le document de liaison : `ecosysteme/{uid}`
| Champ | Écrit par | Contenu |
|---|---|---|
| `email` | les deux | email du compte |
| `linkMessenger` | Link-Messenger | `true` si le compte existe dans Link-Messenger |
| `linkRegion` | Link-Messenger | `{ pays, ville }` : région de résidence dans Link-Messenger |
| `nova` | NOVA World | `true` si le compte existe dans NOVA World |
| `novaRegion` | NOVA World | `{ pays, ville }` : région choisie pour NOVA World |
| `lienAutorise` | NOVA World | `false` si l'utilisateur a coupé la liaison |
| `majPar`, `maj` | les deux | dernier écrivain et date |

**Si `lienAutorise === false`, Link-Messenger et Link AI ne doivent pas utiliser les données NOVA World de cet utilisateur.**
Les noms de pays doivent être écrits comme dans NOVA World : Togo, Bénin, Ghana, Nigeria, Côte d'Ivoire, Sénégal, Mali, Burkina.

## Côté Link-Messenger
1. Copie `declarer-compte-link.js` et appelle `declarerCompteLink(db, user, { pays, ville })` après chaque connexion.
2. NOVA World lit `linkRegion` à la première connexion et demande : « On a trouvé que tu vis à … Tu veux garder cette région pour NOVA World aussi ? ».

## Link AI : recherche dans NOVA World
1. Copie `nova-search.js` dans Link-Messenger.
2. Appel : `const r = await searchNova(db, { q: "plombier", uid: user.uid, max: 5 })`.
3. Résultat : `{ id, nom, categorie, quartier, ville, whatsapp, note, avis, premium, ouvert, lien }`, classé par pertinence, Premium, note, favoris et ouverture.
4. Dans le chat, affiche le nom, la note, « Appeler » (`tel:`), « WhatsApp » et le `lien` vers la fiche.
5. Une seule requête sur les boutiques validées : le résultat arrive en moins de 2 secondes.

## Administrateurs
Le fichier de règles utilise la définition de Link-Messenger : un document `admins/{uid}` **ou** l'email de l'administrateur **vérifié**.
Pour NOVA World, connecte-toi avec Google (email vérifié) ou crée le document `admins/{ton uid}` dans la console Firebase.

## À prévoir ensuite
- Payer avec Link Pay dans NOVA World (commande, Premium) via la collection `wallets`, qui ne s'écrit que côté serveur.
- Une fonction serveur pour que Link AI agisse au nom de l'utilisateur (commander, réserver).
