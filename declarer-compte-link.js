// ============================================================================
// À appeler dans Link-Messenger après la connexion de l'utilisateur.
// Il déclare le compte dans l'écosystème et partage la région de résidence.
// NOVA World lit ce document au moment de la connexion de l'utilisateur.
// ============================================================================
import { doc, setDoc, serverTimestamp } from "firebase/firestore";

export async function declarerCompteLink(db, user, region) {
  const data = { email: user.email || "", linkMessenger: true, majPar: "link", maj: serverTimestamp() };
  if (region && region.pays) data.linkRegion = { pays: region.pays, ville: region.ville || "" };
  await setDoc(doc(db, "ecosysteme", user.uid), data, { merge: true });
}
