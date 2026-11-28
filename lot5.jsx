import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { collection, doc, getDoc, getDocs, setDoc, serverTimestamp } from "firebase/firestore";
import QRCode from "qrcode";
import { db } from "./firebase";
import { compress } from "./extra.jsx";
import { Ic } from "./icons.jsx";

// ---------- Badge « Vérifié » : demande facultative, décidée par l'administrateur ----------
export function VerifBtn({ shop, user }) {
  const [st, setSt] = useState(null); const [busy, setBusy] = useState(false);
  useEffect(() => { getDoc(doc(db, "verifications", shop.id)).then((d) => setSt(d.exists() ? d.data().statut : "aucune")).catch(() => setSt("aucune")); }, [shop.id]);
  if (shop.verifie) return <span className="chip okc"><Ic n="check" /> Boutique vérifiée</span>;
  if (st === "en_attente") return <span className="chip gold">Vérification en cours</span>;
  const send = async (e) => {
    const f = e.target.files[0]; if (!f) return; setBusy(true);
    try { await setDoc(doc(db, "verifications", shop.id), { ownerId: user.uid, shopNom: shop.nom, piece: await compress(f, 900, 0.7), statut: "en_attente", date: serverTimestamp() }); setSt("en_attente"); alert("Demande envoyée. L'administrateur va la contrôler."); }
    catch (x) { alert("Envoi impossible (" + (x.code || "erreur") + ")."); } finally { setBusy(false); }
  };
  return (
    <div><div className="meta">Facultatif : envoie une photo de ta pièce d'identité pour obtenir le badge « Vérifié ». Elle n'est vue que par l'administrateur.{st === "refusee" ? " Ta dernière demande a été refusée : tu peux en envoyer une nouvelle." : ""}</div>
      <label className="btn sm line" style={{ marginTop: 6 }}>{busy ? "Envoi…" : "Demander le badge Vérifié"}<input type="file" accept="image/*" hidden onChange={send} /></label></div>
  );
}

// ---------- Liste de contrôle d'une boutique ----------
export function Checklist({ shop, user }) {
  const [n, setN] = useState(null);
  useEffect(() => { getDocs(collection(db, "shops", shop.id, "products")).then((s) => setN(s.size)).catch(() => setN(0)); }, [shop.id]);
  const steps = [
    ["Photo de la boutique", !!(shop.thumb || shop.photo), "/parametres"],
    ["Position enregistrée", shop.lat != null, "/parametres"],
    ["Horaires d'ouverture", !!shop.h, "/parametres"],
    ["Au moins un produit ou service", (n || 0) > 0, "/boutique/" + shop.id],
    ["Description d'au moins 20 caractères", (shop.description || "").length >= 20, "/parametres"],
    ["Boutique validée", shop.statut === "valide", null],
  ];
  const done = steps.filter((s) => s[1]).length, pct = Math.round((done / steps.length) * 100);
  return (
    <div className="check">
      <div className="row between"><b>Ma boutique : {pct}% complète</b><Link className="link" to="/guide">Guide</Link></div>
      <div className="fbar"><i style={{ width: pct + "%" }} /></div>
      {steps.map(([l, ok, to]) => <div key={l} className="check-row"><Ic n={ok ? "check" : "clock"} /><span style={{ opacity: ok ? 0.7 : 1, flex: 1 }}>{l}</span>{!ok && to && <Link className="link" to={to}>Faire</Link>}</div>)}
      <div style={{ marginTop: 8 }}><VerifBtn shop={shop} user={user} /></div>
      <Link className="btn sm line" style={{ marginTop: 8, display: "inline-block" }} to={"/affiche/" + shop.id}>Affiche avec QR code</Link>
    </div>
  );
}

// ---------- Guide du commerçant ----------
const GUIDE = [
  ["1. Crée ton compte", "Inscris-toi avec Google ou ton email. C'est gratuit.", "/connexion", "Se connecter"],
  ["2. Inscris ta boutique", "Dans Profil, touche « + En créer une ». Choisis ton métier et remplis les informations demandées. Ta boutique est validée sous 24 h.", "/devenir-commercant", "Inscrire ma boutique"],
  ["3. Complète ta fiche", "Ajoute une photo, enregistre la position, les horaires et au moins un produit avec photos. Une boutique complète reçoit beaucoup plus d'appels.", "/parametres", "Ouvrir les paramètres"],
  ["4. Reçois des clients", "Imprime ton affiche avec QR code et colle-la chez toi. Passe en Premium pour apparaître en haut des listes.", "/profil", "Voir ma boutique"],
];
export function Guide() {
  return (
    <div className="wrap"><h2>Guide du commerçant</h2>
      {GUIDE.map(([t, tx, to, lb]) => <div className="card" key={t}><b style={{ fontSize: 18 }}>{t}</b><div className="meta" style={{ margin: "6px 0 10px" }}>{tx}</div><Link className="btn sm" to={to}>{lb}</Link></div>)}
    </div>
  );
}

// ---------- Affiche à imprimer ou à télécharger ----------
export function Affiche() {
  const { id } = useParams(); const [shop, setShop] = useState(null); const [qr, setQr] = useState("");
  const url = location.origin + location.pathname + "#/boutique/" + id;
  useEffect(() => { getDoc(doc(db, "shops", id)).then((d) => d.exists() && setShop({ id, ...d.data() })).catch(() => {}); QRCode.toDataURL(url, { width: 640, margin: 1 }).then(setQr).catch(() => {}); }, [id]);
  if (!shop) return <div className="muted">Chargement…</div>;
  const png = async () => {
    const c = document.createElement("canvas"); c.width = 1240; c.height = 1754; const x = c.getContext("2d");
    const g = x.createLinearGradient(0, 0, 1240, 1754); g.addColorStop(0, "#4C1D95"); g.addColorStop(1, "#FF6B35"); x.fillStyle = g; x.fillRect(0, 0, 1240, 1754);
    x.fillStyle = "#fff"; x.textAlign = "center"; x.font = "bold 84px sans-serif"; x.fillText("NOVA-TOGO", 620, 170);
    x.font = "bold " + (shop.nom.length > 20 ? 82 : 110) + "px sans-serif"; x.fillText(shop.nom, 620, 360);
    x.font = "52px sans-serif"; x.fillText(shop.categorie + " • " + shop.ville, 620, 440);
    x.fillStyle = "#fff"; x.fillRect(220, 520, 800, 800);
    const im = new Image(); await new Promise((r) => { im.onload = r; im.src = qr; }); x.drawImage(im, 250, 550, 740, 740);
    x.fillStyle = "#fff"; x.font = "bold 58px sans-serif"; x.fillText("Scanne pour voir nos produits,", 620, 1430); x.fillText("appeler ou commander", 620, 1500);
    x.font = "54px sans-serif"; x.fillText(shop.whatsapp || "", 620, 1600); x.font = "34px sans-serif"; x.fillText("Disponible sur l'application NOVA-TOGO", 620, 1680);
    const a = document.createElement("a"); a.href = c.toDataURL("image/png"); a.download = "affiche-" + shop.nom + ".png"; a.click();
  };
  return (
    <div className="poster-wrap wrap">
      <div className="poster"><b className="poster-brand">NOVA-TOGO</b><h1>{shop.nom}</h1><div className="poster-sub">{shop.categorie} • {shop.ville}</div>
        {qr && <img src={qr} alt="QR code" />}<p>Scanne pour voir nos produits, appeler ou commander</p><div className="poster-tel">{shop.whatsapp}</div></div>
      <div className="row noprint" style={{ marginTop: 14, justifyContent: "center" }}>
        <button className="btn" onClick={() => { document.body.classList.add("print-poster"); window.print(); document.body.classList.remove("print-poster"); }}>Imprimer</button>
        <button className="btn line" onClick={png}>Télécharger l'image</button><Link className="btn line" to="/profil">Retour</Link></div>
    </div>
  );
}

// ---------- Liste de tests pour l'admin ----------
const TESTS = [
  ["Comptes", ["Créer un compte avec email et mot de passe", "Se connecter avec Google", "Recevoir l'email de mot de passe oublié", "Modifier mon profil et ma photo"]],
  ["Boutique", ["Inscrire une boutique avec photo, position et horaires", "La valider depuis l'admin", "Ajouter un produit avec photos, prix promo et stock", "Voir la liste de contrôle à 100 %", "Imprimer ou télécharger l'affiche QR"]],
  ["Client", ["Chercher un métier et un synonyme (zémidjan)", "Filtrer Ouvert maintenant et par quartier", "Voir la distance changer en marchant", "Ajouter une boutique en favori", "Passer une commande avec le panier", "Suivre les statuts jusqu'à Livrée", "Annuler une commande avec motif", "Laisser un avis avec photo et recevoir la réponse"]],
  ["Taxi et réservations", ["Demander un taxi depuis un téléphone et l'accepter depuis un autre", "Réserver une chambre ou un rendez-vous et l'accepter", "Partager un trajet par WhatsApp"]],
  ["Chat", ["Envoyer un message et une photo", "Voir « Vu » et les messages non lus", "Utiliser une réponse rapide"]],
  ["Admin", ["Activer, renouveler et retirer un Premium", "Envoyer un reçu et un message WhatsApp", "Accepter un essai et un code promo", "Traiter un signalement", "Voir les visiteurs actifs en direct", "Exporter un fichier CSV", "Lancer « Tester la base de données »"]],
  ["Application", ["Mode sombre et mode clair", "Passer l'app en anglais", "Activer l'économie de données", "Couper le réseau et rouvrir une page déjà vue", "Installer l'app sur l'écran d'accueil", "Ouvrir l'app sur ordinateur"]],
];
export function TestList() {
  const [d, setD] = useState(() => { try { return JSON.parse(localStorage.getItem("tests")) || {}; } catch { return {}; } });
  const toggle = (k) => { const n = { ...d, [k]: !d[k] }; setD(n); localStorage.setItem("tests", JSON.stringify(n)); };
  const all = TESTS.flatMap(([, l]) => l), done = all.filter((k) => d[k]).length;
  return (
    <div className="card"><b>Liste de tests avant le lancement</b><div className="meta" style={{ margin: "6px 0" }}>{done} test(s) réussi(s) sur {all.length}. Tes cases sont gardées sur cet appareil.</div>
      <div className="fbar"><i style={{ width: Math.round((done / all.length) * 100) + "%" }} /></div>
      {TESTS.map(([g, l]) => <div key={g} style={{ marginTop: 12 }}><b>{g}</b>{l.map((k) => <label key={k} className="test-row"><input type="checkbox" checked={!!d[k]} onChange={() => toggle(k)} /><span>{k}</span></label>)}</div>)}
    </div>
  );
}
