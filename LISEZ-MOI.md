# Liaison NOVA World et Link-Messenger

## Principe
Même email = même personne. La liaison est automatique et invisible pour l'utilisateur,
mais elle est annoncée dans la politique de confidentialité et l'utilisateur peut la couper
(NOVA World > Paramètres > Écosystème Link).

## Architecture recommandée : un seul projet Firebase
Mets Link-Messenger dans le **même projet Firebase** que NOVA World (nova-togo).
- Firebase Authentication garde **un seul compte par email** : un utilisateur qui se connecte
  aux deux applications avec le même email a le **même identifiant (uid)**. Il n'y a rien à fusionner.
- Les deux applications partagent la même base Firestore. Garde des collections séparées :
  NOVA World utilise `shops`, `users`, `orders`… ; Link-Messenger doit utiliser d'autres noms
  (par exemple `lm_chats`, `lm_statuts`). N'utilise pas les collections de NOVA World.
- Ajoute les règles de sécurité de Link-Messenger dans le même fichier de règles Firestore.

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

**Règle à respecter : si `lienAutorise === false`, Link-Messenger et Link AI ne doivent pas utiliser les données NOVA World de cet utilisateur.**

## Côté Link-Messenger
1. Copie `declarer-compte-link.js` et appelle `declarerCompteLink(db, user, { pays, ville })` après chaque connexion.
2. NOVA World lit `linkRegion` à la première connexion et demande : « On a trouvé que tu vis à … Tu veux garder cette région pour NOVA World aussi ? ».

## Link AI : recherche dans NOVA World
1. Copie `nova-search.js` dans Link-Messenger.
2. Appel : `const r = await searchNova(db, { q: "plombier", uid: user.uid, max: 5 })`.
3. Résultat : liste de prestataires `{ id, nom, categorie, quartier, ville, whatsapp, note, avis, premium, ouvert, lien }`,
   classés par pertinence, Premium, note, favoris de l'utilisateur et ouverture.
4. Dans le chat, affiche le nom, la note, un bouton « Appeler » (`tel:`), « WhatsApp » et le `lien` vers la fiche.
5. Les boutiques validées sont lisibles par tous : une seule requête suffit, le résultat arrive en moins de 2 secondes.

## Si Link-Messenger est dans un autre projet Firebase
- La **recherche** reste possible : initialise une seconde application avec la configuration de NOVA World
  (`initializeApp(configNova, "nova")`) puis passe `getFirestore(appNova)` à `searchNova` (sans `uid`).
- La **liaison par email** et la **personnalisation** ne sont pas possibles sans serveur : il faut des fonctions
  Firebase (plan payant) qui vérifient l'email dans les deux projets. Cela demande un ordinateur.

## À prévoir ensuite
- Payer avec Link Pay dans NOVA World (commande, Premium) : à définir avec l'équipe de Link Pay.
- Ajouter une fonction serveur pour que Link AI agisse au nom de l'utilisateur (commander, réserver).
