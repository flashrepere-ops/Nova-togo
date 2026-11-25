import { useEffect, useState } from "react";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "./firebase";
import { FR_STRINGS } from "./strings.js";

export const LANGS = { fr: "Français", en: "English", ee: "Eʋegbe (Ewe)", kbp: "Kabiyè", fon: "Fon", tw: "Twi", mos: "Mooré" };

// Base anglaise : l'admin peut la compléter ou la corriger dans Admin > Traductions.
export const EN_BASE = {
  "Accueil": "Home", "Commandes": "Orders", "Favoris": "Favorites", "Chat": "Chat", "Profil": "Profile",
  "Rechercher un service…": "Search for a service…", "Voix": "Voice", "Catégories": "Categories", "Tout": "All", "Tous": "All",
  "Prestataires à proximité": "Providers near you", "Voir tout ›": "See all ›", "Voir plus": "See more", "Filtres": "Filters",
  "Plus proches": "Nearest", "Ouvert maintenant": "Open now", "Ouvert": "Open", "Fermé": "Closed", "Recommandés": "Recommended", "Mieux notés": "Top rated",
  "Tous les quartiers": "All neighborhoods", "Appeler": "Call", "WhatsApp": "WhatsApp", "Écrire": "Write", "Partager": "Share", "Signaler": "Report",
  "Itinéraire": "Directions", "Favori": "Favorite", "Produits et services": "Products and services", "Aucun produit pour le moment": "No products yet",
  "Avis": "Reviews", "Évaluation globale": "Overall rating", "Donnez votre avis": "Leave a review", "Ton avis": "Your review", "Publier mon avis": "Post my review",
  "Ajouter au panier": "Add to cart", "Épuisé": "Sold out", "Mon panier": "My cart", "Ton panier est vide.": "Your cart is empty.", "Je viens chercher": "I will pick up",
  "Livrez-moi": "Deliver to me", "Total": "Total", "Envoyer la commande": "Send the order", "Vider le panier": "Empty the cart", "Mes commandes": "My orders",
  "Commandes reçues": "Orders received", "Annuler la commande": "Cancel the order", "Marquer payé": "Mark as paid", "Refuser": "Decline",
  "Envoyée": "Sent", "Reçue": "Received", "En préparation": "Preparing", "En route": "On the way", "Livrée": "Delivered", "Annulée": "Cancelled",
  "Se connecter": "Log in", "Se déconnecter": "Log out", "Mon compte": "My account", "Mes messages": "My messages", "Paramètres": "Settings",
  "Inviter un ami sur WhatsApp": "Invite a friend on WhatsApp", "Mes boutiques": "My shops", "Pas encore de boutique": "No shop yet", "+ En créer une": "+ Create one",
  "Administration": "Administration", "Panneau admin": "Admin panel", "Boutique": "Shop", "Messages": "Messages", "Rechercher une conversation": "Search a conversation",
  "Écrire un message": "Write a message", "Envoyer": "Send", "Mes favoris": "My favorites", "Aucun favori": "No favorites",
  "Touche le cœur sur une boutique pour l'ajouter ici": "Tap the heart on a shop to add it here", "Explorer les boutiques": "Explore shops",
  "Où vas-tu ?": "Where are you going?", "Appeler un taxi maintenant": "Call a taxi now", "Demander un livreur maintenant": "Request a delivery rider now",
  "En attente d'un chauffeur…": "Waiting for a driver…", "Annuler la demande": "Cancel the request", "Terminer": "Finish", "Mode chauffeur": "Driver mode",
  "Disponible": "Available", "Indisponible": "Unavailable", "J'accepte": "I accept", "Urgence": "Emergency", "PARTAGER MA POSITION": "SHARE MY LOCATION",
  "Police": "Police", "Pompiers": "Fire brigade", "Hôpital": "Hospital", "Pharmacie de garde": "On-duty pharmacy", "Non renseigné": "Not provided",
  "Notifications": "Notifications", "Rien de nouveau pour le moment.": "Nothing new for now.", "Aide et contact": "Help and contact",
  "Comment commander ?": "How do I order?", "Comment payer ?": "How do I pay?", "Écrire sur WhatsApp": "Write on WhatsApp", "Écrire par email": "Write by email",
  "Langue": "Language", "Taille du texte": "Text size", "Petit": "Small", "Moyen": "Medium", "Grand": "Large", "Très grand": "Extra large",
  "Mode clair / sombre": "Light / dark mode", "Supprimer mon compte": "Delete my account", "Supprimer": "Delete", "Enregistrer": "Save",
  "Mon profil": "My profile", "Enregistrer mon profil": "Save my profile", "Changer mon mot de passe": "Change my password",
  "Économie de données": "Data saver", "Informations légales": "Legal information", "Conditions d'utilisation": "Terms of use",
  "Confidentialité": "Privacy", "Charte du commerçant": "Merchant charter", "Télécharger mes données": "Download my data",
  "Passe en Premium": "Go Premium", "Payer le Premium": "Pay for Premium", "Essai gratuit 7 jours": "7-day free trial", "J'ai un code promo": "I have a promo code",
  "Inscrire ma boutique": "Register my shop", "INSCRIRE MA BOUTIQUE": "REGISTER MY SHOP", "Nom de la boutique": "Shop name", "Quartier": "Neighborhood",
  "Description": "Description", "Horaires d'ouverture": "Opening hours", "Statistiques de ta boutique": "Your shop statistics", "Vues": "Views", "Appels": "Calls",
  "Réserver une chambre": "Book a room", "Demander une inscription": "Request enrollment", "Prendre rendez-vous": "Book an appointment",
  "Télécharger l'app NOVA-TOGO": "Install the NOVA-TOGO app", "Connexion": "Log in", "Créer un compte gratuit": "Create a free account",
  "Continuer avec Google": "Continue with Google", "Mot de passe oublié ?": "Forgot password?", "Nom complet": "Full name", "Mot de passe": "Password",
  "Du nouveau": "What's new", "Chargement…": "Loading…", "Retour": "Back", "Fermer": "Close", "Annuler": "Cancel", "Accepter": "Accept",
};

const tr = (n, map) => { const raw = n.nodeValue, k = raw.trim(); if (k && map[k] && map[k] !== k) n.nodeValue = raw.replace(k, map[k]); };
const apply = (root, map) => {
  if (root.nodeType === 3) return tr(root, map);
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let n;
  while ((n = w.nextNode())) tr(n, map);
  if (root.querySelectorAll) root.querySelectorAll("[placeholder]").forEach((el) => { const p = el.getAttribute("placeholder"); if (map[p]) el.setAttribute("placeholder", map[p]); });
};

// Traduit l'interface à la volée avec le dictionnaire de la langue choisie.
export function useLang() {
  useEffect(() => {
    const lang = localStorage.getItem("lang") || "fr";
    if (lang === "fr") return undefined;
    document.documentElement.lang = lang;
    let map = lang === "en" ? { ...EN_BASE } : {}; let obs;
    const run = () => {
      apply(document.body, map);
      obs = new MutationObserver((ms) => ms.forEach((m) => {
        if (m.type === "characterData") tr(m.target, map);
        else m.addedNodes.forEach((a) => { if (a.nodeType === 1 || a.nodeType === 3) apply(a, map); });
      }));
      obs.observe(document.body, { childList: true, subtree: true, characterData: true });
    };
    getDoc(doc(db, "settings", "trad_" + lang)).then((d) => { if (d.exists()) map = { ...map, ...(d.data().map || {}) }; }).catch(() => {}).finally(run);
    return () => { if (obs) obs.disconnect(); };
  }, []);
}

// Éditeur de traductions pour l'admin : chaque langue est enregistrée dans settings/trad_<code>.
export function TradEditor() {
  const [lang, setLang] = useState("en"); const [map, setMap] = useState({}); const [q, setQ] = useState(""); const [msg, setMsg] = useState("");
  useEffect(() => { setMap({}); setMsg(""); getDoc(doc(db, "settings", "trad_" + lang)).then((d) => setMap(d.exists() ? d.data().map || {} : lang === "en" ? EN_BASE : {})).catch(() => {}); }, [lang]);
  const all = FR_STRINGS.filter((s) => !q || s.toLowerCase().includes(q.toLowerCase()));
  const done = FR_STRINGS.filter((s) => map[s]).length;
  const save = async () => {
    try { await setDoc(doc(db, "settings", "trad_" + lang), { map: Object.fromEntries(Object.entries(map).filter(([, v]) => v && v.trim())) }); setMsg("Traductions enregistrées. Les utilisateurs les voient après rechargement."); }
    catch (e) { setMsg("Enregistrement refusé (" + (e.code || "erreur") + ")."); }
  };
  return (
    <div className="card"><b>Traductions de l'interface</b>
      <div className="meta" style={{ margin: "6px 0" }}>Choisis une langue, écris la traduction en face de chaque texte, puis enregistre. Les messages d'alerte (fenêtres) restent en français.</div>
      <select value={lang} onChange={(e) => setLang(e.target.value)}>{Object.entries(LANGS).filter(([k]) => k !== "fr").map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      <div className="meta">{done} traduit(s) sur {FR_STRINGS.length}</div>
      <input placeholder="Chercher un texte" value={q} onChange={(e) => setQ(e.target.value)} />
      {all.slice(0, 60).map((s) => <div key={s} style={{ marginBottom: 8 }}><div className="meta">{s}</div><input value={map[s] || ""} onChange={(e) => setMap({ ...map, [s]: e.target.value })} /></div>)}
      {all.length > 60 && <div className="meta">{all.length - 60} autre(s) : affine la recherche pour les voir.</div>}
      <button className="btn big" onClick={save}>Enregistrer cette langue</button>{msg && <div className="ok" style={{ marginTop: 8 }}>{msg}</div>}
    </div>
  );
}
