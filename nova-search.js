// ============================================================================
// NOVA World : recherche pour Link AI (à copier dans Link-Messenger)
// ----------------------------------------------------------------------------
// Fonctionne avec le SDK modulaire Firebase. Une seule requête sur les boutiques
// validées de la ville, puis un classement sur l'appareil : quelques secondes.
//
// Utilisation :
//   import { searchNova } from "./nova-search.js";
//   const r = await searchNova(db, { q: "plombier", uid: user.uid, max: 5 });
//
//  - db  : Firestore du projet NOVA World (même projet que Link-Messenger, ou une
//          seconde instance créée avec la configuration de NOVA World).
//  - uid : identifiant de l'utilisateur connecté. S'il est donné et si le compte
//          est dans le même projet, la recherche utilise sa région et ses favoris.
// ============================================================================
import { collection, doc, getDoc, getDocs, limit, query, where } from "firebase/firestore";

export const SITE = "https://flashrepere-ops.github.io/nova-togo/"; // adresse de NOVA World

const norm = (x) => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const SYN = {
  zemidjan: ["Taxi Moto"], zem: ["Taxi Moto"], moto: ["Taxi Moto", "Location de moto", "Mécanicien moto"], taxi: ["Taxi Moto", "Taxi Voiture", "Taxi-brousse"],
  pagne: ["Vendeur de pagnes et tissus"], wax: ["Vendeur de pagnes et tissus"], coiffeuse: ["Coiffure", "Tresseuse"], coiffeur: ["Coiffure", "Barbier"],
  docteur: ["Médecin généraliste", "Clinique", "Hôpital"], medecin: ["Médecin généraliste", "Clinique", "Hôpital"], medicament: ["Pharmacie"],
  manger: ["Restaurant", "Maquis", "Vendeuse de foufou"], foufou: ["Vendeuse de foufou"], hotel: ["Hôtel", "Auberge"], chambre: ["Hôtel", "Auberge", "Chambre à louer"],
  maison: ["Location de maison", "Vente de maison"], terrain: ["Vente de terrain"], courant: ["Électricien"], eau: ["Plombier"], reparer: ["Réparateur de téléphones", "Mécanicien"],
  telephone: ["Réparateur de téléphones", "Vendeur de téléphones"], mariage: ["Organisateur de mariages", "Salle des fêtes"], photo: ["Photographe"], livraison: ["Livreur", "Coursier"],
  gaz: ["Vendeur de gaz"], banque: ["Banque", "Microfinance"], argent: ["Transfert d'argent", "Agent mobile money"],
};
const expand = (q) => { const s = norm(q).trim(); if (!s) return []; const out = [s]; Object.entries(SYN).forEach(([k, l]) => { if (s.includes(k)) l.forEach((c) => out.push(norm(c))); }); return out; };
const ouvert = (s) => {
  const h = s.h; if (!h || !h.o || !h.f) return null;
  const d = new Date(); if (h.j && !h.j.includes(d.getDay())) return false;
  const p = (x) => { const [a, b] = x.split(":"); return Number(a) * 60 + Number(b); };
  const m = d.getHours() * 60 + d.getMinutes(), o = p(h.o), f = p(h.f);
  return f > o ? m >= o && m < f : m >= o || m < f;
};
const premium = (s) => !!s.premium && (!s.premium_fin || s.premium_fin > Date.now());

export async function searchNova(db, { q = "", ville, uid, max = 5 } = {}) {
  let v = ville;
  if (!v && uid) {
    try { const e = (await getDoc(doc(db, "ecosysteme", uid))).data() || {}; v = (e.novaRegion || e.linkRegion || {}).ville; } catch { /* région inconnue */ }
    if (!v) { try { v = ((await getDoc(doc(db, "nova_users", uid))).data() || {}).residence?.ville; } catch { /* région inconnue */ } }
  }
  if (!v) v = "Lomé";
  const snap = await getDocs(query(collection(db, "shops"), where("statut", "==", "valide"), where("ville", "==", v), limit(200)));
  let fav = new Set();
  if (uid) { try { fav = new Set((await getDocs(collection(db, "nova_users", uid, "favorites"))).docs.map((d) => d.id)); } catch { /* favoris non lisibles */ } }
  const terms = expand(q);
  const rows = snap.docs.map((d) => {
    const s = { id: d.id, ...d.data() };
    const hay = norm([s.nom, s.description, s.categorie, s.quartier, ...Object.values(s.extra || {})].join(" "));
    let score = 0; terms.forEach((t, i) => { if (hay.includes(t)) score += i === 0 ? 3 : 2; });
    if (terms.length && !score) return null;
    const note = s.noteCount ? s.noteSum / s.noteCount : 0, open = ouvert(s);
    score += (premium(s) ? (s.plus ? 2 : 1) : 0) + note / 5 + (fav.has(s.id) ? 2 : 0) + (open ? 0.5 : 0);
    return { score, id: s.id, nom: s.nom, categorie: s.categorie, quartier: s.quartier, ville: s.ville, whatsapp: s.whatsapp, note: note ? Number(note.toFixed(1)) : null, avis: s.noteCount || 0, premium: premium(s), ouvert: open, lien: SITE + "#/boutique/" + s.id };
  }).filter(Boolean);
  return rows.sort((a, b) => b.score - a.score).slice(0, max).map(({ score, ...r }) => r);
}
