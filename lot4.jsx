import { useEffect, useRef, useState } from "react";
import { collection, doc, getDoc, getDocs, addDoc, updateDoc, onSnapshot, query, where, serverTimestamp } from "firebase/firestore";
import { db } from "./firebase";
import { DOM_OF } from "./data";
import { Ic } from "./icons.jsx";

const digits = (n) => String(n || "").replace(/\D/g, "");

// ---------- Signal taxi / livraison en direct (côté client) ----------
export function TaxiLive({ user, ville, depart, dest, typ, kind }) {
  const [reqs, setReqs] = useState([]); const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!user) { setReqs([]); return undefined; }
    return onSnapshot(query(collection(db, "taxi_requests"), where("clientId", "==", user.uid)), (s) => setReqs(s.docs.map((d) => ({ id: d.id, ...d.data() })).filter((r) => (r.statut === "ouverte" && Date.now() - (r.t || 0) < 15 * 60000) || (r.statut === "acceptee" && Date.now() - (r.t || 0) < 2 * 3600e3))), () => {});
  }, [user?.uid]);
  const cur = reqs.find((r) => r.kind === kind);
  const ask = async () => {
    if (!user) return alert("Connecte-toi pour appeler un chauffeur.");
    if (!depart || !dest) return alert("Écris où tu es et où tu vas.");
    setBusy(true);
    try { await addDoc(collection(db, "taxi_requests"), { clientId: user.uid, nom: (user.displayName || String(user.email).split("@")[0]).slice(0, 30), ville, depart: depart.slice(0, 80), dest: dest.slice(0, 80), type: typ, kind, statut: "ouverte", t: Date.now(), date: serverTimestamp() }); }
    catch (e) { alert("Demande impossible (" + (e.code || "erreur") + ")."); } finally { setBusy(false); }
  };
  const cancel = (r) => updateDoc(doc(db, "taxi_requests", r.id), { statut: "annulee" }).catch(() => {});
  if (cur) return (
    <div className="card gold-card">
      {cur.statut === "ouverte"
        ? <><b><span className="live-dot" /> En attente d'un chauffeur…</b><div className="meta">{cur.depart} → {cur.dest}</div><div className="meta">Les chauffeurs de {ville} voient ta demande en direct.</div></>
        : <><b>{cur.driverNom} accepte ta course</b><div className="meta">Plaque : {cur.plaque || "non renseignée"}</div><div className="row" style={{ marginTop: 8 }}><a className="btn sm" href={"tel:" + cur.driverTel}>Appeler</a><a className="btn sm wa" target="_blank" rel="noreferrer" href={"https://wa.me/" + digits(cur.driverTel)}>WhatsApp</a></div></>}
      <button className="btn sm line" style={{ marginTop: 8 }} onClick={() => cancel(cur)}>{cur.statut === "ouverte" ? "Annuler la demande" : "Terminer"}</button>
    </div>
  );
  return <button className="btn big" disabled={busy} onClick={ask} style={{ marginBottom: 14 }}><Ic n={kind === "Taxi" ? "car" : "box"} /> {kind === "Taxi" ? "Appeler un taxi maintenant" : "Demander un livreur maintenant"}</button>;
}

// ---------- Mode chauffeur : demandes en direct ----------
export function ChauffeurLive({ user, ville, kind }) {
  const [mine, setMine] = useState([]); const [reqs, setReqs] = useState([]);
  const seen = useRef(new Set()); const first = useRef(true);
  useEffect(() => { if (user) getDocs(query(collection(db, "shops"), where("ownerId", "==", user.uid))).then((s) => setMine(s.docs.map((d) => ({ id: d.id, ...d.data() })).filter((x) => x.statut === "valide" && (x.categorie || "").startsWith(kind)))).catch(() => {}); }, [user?.uid, kind]);
  const on = mine.length > 0;
  useEffect(() => {
    if (!on) return undefined;
    first.current = true;
    return onSnapshot(query(collection(db, "taxi_requests"), where("statut", "==", "ouverte"), where("ville", "==", ville)), (s) => {
      const l = s.docs.map((d) => ({ id: d.id, ...d.data() })).filter((r) => r.kind === kind && Date.now() - (r.t || 0) < 15 * 60000);
      setReqs(l);
      const fresh = l.filter((r) => !seen.current.has(r.id)); l.forEach((r) => seen.current.add(r.id));
      if (!first.current && fresh.length && localStorage.getItem("snd") !== "0") {
        try { if (navigator.vibrate) navigator.vibrate([200, 100, 200]); const c = new (window.AudioContext || window.webkitAudioContext)(); const o = c.createOscillator(); o.frequency.value = 880; o.connect(c.destination); o.start(); setTimeout(() => { o.stop(); c.close(); }, 350); } catch { /* son indisponible */ }
      }
      first.current = false;
    }, () => {});
  }, [on, ville, kind]);
  if (!on) return null;
  const sh = mine[0];
  const accept = async (r) => { try { await updateDoc(doc(db, "taxi_requests", r.id), { statut: "acceptee", driverId: user.uid, driverNom: sh.nom, driverTel: sh.whatsapp, plaque: sh.extra?.plaque || "" }); } catch (e) { alert("Impossible : la demande n'est plus disponible (" + (e.code || "erreur") + ")."); } };
  const dispo = async () => { await updateDoc(doc(db, "shops", sh.id), { dispo: !sh.dispo }); setMine(mine.map((x) => (x.id === sh.id ? { ...x, dispo: !x.dispo } : x))); };
  return (
    <div className="card"><div className="row between"><b>Mode chauffeur • {ville}</b><button className={"chip" + (sh.dispo ? " on" : "")} onClick={dispo}>{sh.dispo ? "Disponible" : "Indisponible"}</button></div>
      {reqs.length === 0 && <div className="meta" style={{ marginTop: 8 }}>Aucune demande pour le moment. Laisse cet écran ouvert : tu seras alerté.</div>}
      {reqs.map((r) => <div key={r.id} className="glass" style={{ padding: 12, marginTop: 8 }}><b>{r.nom}</b> <span className="meta">• {r.type}</span><div className="meta">{r.depart} → {r.dest}</div><button className="btn sm" style={{ marginTop: 8 }} onClick={() => accept(r)}>J'accepte</button></div>)}
    </div>
  );
}

// ---------- Réservation d'hôtel, inscription école, rendez-vous ----------
const SERV = ["Beauté et soins", "Santé et bien-être médical", "Bâtiment et construction", "Mécanique et automobile", "Mode et couture", "Services à domicile et entretien", "Juridique, finance et administration", "Électronique, informatique et télécom", "Événements, médias et divertissement", "Sport et loisirs", "Immobilier et logement", "Transport et mobilité"];
const TYPE = { hotel: "Réserver une chambre", ecole: "Demander une inscription", rdv: "Prendre rendez-vous" };
export function Reserver({ shop, user }) {
  const dom = DOM_OF[shop.categorie];
  const kind = dom === "Hébergement et tourisme" ? "hotel" : dom === "Éducation et formation" ? "ecole" : SERV.includes(dom) ? "rdv" : null;
  const [open, setOpen] = useState(false); const [f, setF] = useState({}); const [busy, setBusy] = useState(false);
  if (!kind || (user && shop.ownerId === user.uid)) return null;
  const today = new Date().toISOString().slice(0, 10);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const send = async (e) => {
    e.preventDefault(); if (!user) return alert("Connecte-toi d'abord.");
    setBusy(true);
    try { await addDoc(collection(db, "bookings"), { type: kind, clientId: user.uid, client: user.displayName || user.email, shopId: shop.id, shopOwnerId: shop.ownerId, shopNom: shop.nom, d: f, statut: "demandee", date: serverTimestamp() }); setOpen(false); setF({}); alert("Demande envoyée. Le prestataire te répondra."); }
    catch (x) { alert("Envoi impossible (" + (x.code || "erreur") + ")."); } finally { setBusy(false); }
  };
  return (<>
    <button type="button" className="btn big" style={{ marginBottom: 14 }} onClick={() => setOpen(true)}><Ic n="clock" /> {TYPE[kind]}</button>
    {open && <div className="modal" onClick={() => setOpen(false)}><form className="card" style={{ width: "100%", maxWidth: 420 }} onClick={(e) => e.stopPropagation()} onSubmit={send}>
      <b>{TYPE[kind]} • {shop.nom}</b>
      {kind === "hotel" && <><div className="meta">Arrivée</div><input required type="date" min={today} onChange={set("arrivee")} /><div className="meta">Départ</div><input required type="date" min={today} onChange={set("depart")} /><input required type="number" min="1" placeholder="Nombre de personnes" onChange={set("personnes")} /></>}
      {kind === "ecole" && <><input required placeholder="Nom de l'enfant" onChange={set("enfant")} /><input required placeholder="Classe ou niveau souhaité" onChange={set("niveau")} /></>}
      {kind === "rdv" && <><div className="meta">Date</div><input required type="date" min={today} onChange={set("jour")} /><div className="meta">Heure</div><input required type="time" onChange={set("heure")} /><input required placeholder="Service ou motif" onChange={set("motif")} /></>}
      <input placeholder="Message (facultatif)" onChange={set("note")} />
      <div className="row"><button className="btn" disabled={busy}>Envoyer</button><button type="button" className="btn line" onClick={() => setOpen(false)}>Fermer</button></div>
    </form></div>}
  </>);
}

const LBL = { demandee: "Demandée", acceptee: "Acceptée", refusee: "Refusée", annulee: "Annulée", terminee: "Terminée" };
const detail = (b) => (b.type === "hotel" ? "Du " + b.d.arrivee + " au " + b.d.depart + " • " + b.d.personnes + " pers." : b.type === "ecole" ? "Inscription de " + b.d.enfant + " (" + b.d.niveau + ")" : b.d.jour + " à " + b.d.heure + " • " + b.d.motif);
const soon = (b) => { const t = new Date((b.d.jour || b.d.arrivee) + "T" + (b.d.heure || "12:00")).getTime(); return b.statut === "acceptee" && t - Date.now() > 0 && t - Date.now() < 864e5; };
export function Reservations({ user }) {
  const [mine, setMine] = useState([]); const [recv, setRecv] = useState([]);
  const load = () => {
    const g = (f) => getDocs(query(collection(db, "bookings"), where(f, "==", user.uid))).then((s) => s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (b.date?.seconds || 0) - (a.date?.seconds || 0)));
    g("clientId").then(setMine).catch(() => {}); g("shopOwnerId").then(setRecv).catch(() => {});
  };
  useEffect(() => { if (user) load(); }, [user?.uid]);
  if (!user || (!mine.length && !recv.length)) return null;
  const up = async (id, data) => { try { await updateDoc(doc(db, "bookings", id), data); load(); } catch (e) { alert("Action refusée (" + (e.code || "erreur") + ")."); } };
  return (<>
    {mine.length > 0 && <h2>Mes réservations et rendez-vous</h2>}
    {mine.map((b) => <div className="card" key={b.id}><div className="row between"><b>{b.shopNom}</b><span className={"chip" + (b.statut === "acceptee" ? " okc" : "")}>{LBL[b.statut]}</span></div><div className="meta">{detail(b)}</div>
      {soon(b) && <div className="ok" style={{ marginTop: 6 }}>Rappel : c'est dans moins de 24 h.</div>}
      {["demandee", "acceptee"].includes(b.statut) && <button className="btn sm line" style={{ marginTop: 8 }} onClick={() => { const m = prompt("Motif de l'annulation ?"); if (m !== null) up(b.id, { statut: "annulee", motif: m.slice(0, 200) }); }}>Annuler</button>}</div>)}
    {recv.length > 0 && <h2>Demandes de réservation reçues</h2>}
    {recv.map((b) => <div className="card" key={b.id}><div className="row between"><b>{b.client}</b><span className={"chip" + (b.statut === "acceptee" ? " okc" : "")}>{LBL[b.statut]}</span></div><div className="meta">{detail(b)}</div>{b.d.note && <div className="meta">« {b.d.note} »</div>}
      <div className="row" style={{ marginTop: 8 }}>{b.statut === "demandee" && <><button className="btn sm" onClick={() => up(b.id, { statut: "acceptee" })}>Accepter</button><button className="btn sm line" onClick={() => up(b.id, { statut: "refusee" })}>Refuser</button></>}{b.statut === "acceptee" && <button className="btn sm line" onClick={() => up(b.id, { statut: "terminee" })}>Marquer terminée</button>}</div></div>)}
  </>);
}

// ---------- Installation, hors ligne, aide ----------
export function InstallBtn() {
  const [ev, setEv] = useState(null); const [done, setDone] = useState(false);
  const standalone = typeof window !== "undefined" && (window.matchMedia("(display-mode: standalone)").matches || navigator.standalone);
  useEffect(() => {
    const h = (e) => { e.preventDefault(); setEv(e); }; const d = () => setDone(true);
    window.addEventListener("beforeinstallprompt", h); window.addEventListener("appinstalled", d);
    return () => { window.removeEventListener("beforeinstallprompt", h); window.removeEventListener("appinstalled", d); };
  }, []);
  if (standalone || done) return null;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  if (!ev && !ios) return null;
  return <button className="btn big" style={{ marginBottom: 14 }} onClick={async () => { if (ev) { ev.prompt(); await ev.userChoice; setEv(null); } else alert("Sur iPhone : touche le bouton Partager, puis « Sur l'écran d'accueil », puis Ajouter."); }}><Ic n="plus" /> Télécharger l'app NOVA-TOGO</button>;
}

export function OfflineBar() {
  const [off, setOff] = useState(typeof navigator !== "undefined" && !navigator.onLine);
  useEffect(() => { const a = () => setOff(true), b = () => setOff(false); window.addEventListener("offline", a); window.addEventListener("online", b); return () => { window.removeEventListener("offline", a); window.removeEventListener("online", b); }; }, []);
  if (!off) return null;
  return <div className="offbar">Tu es hors ligne : les pages déjà vues restent disponibles.</div>;
}

const FAQ = [
  ["Comment commander ?", "Ouvre la fiche d'une boutique, touche « Ajouter au panier », puis « Envoyer la commande ». Elle part au commerçant dans l'app et par WhatsApp."],
  ["Comment payer ?", "Le paiement se fait directement avec le commerçant : espèces, Flooz ou Yas. L'app ne garde pas ton argent."],
  ["Comment devenir commerçant, taximan ou livreur ?", "Dans Profil, touche « En créer une ». Choisis ton métier, remplis les informations demandées et attends la validation (24 h)."],
  ["À quoi sert le Premium ?", "Ta boutique passe en haut des listes avec un badge doré, tu peux publier plus de produits et tu vois tes statistiques."],
  ["Pourquoi la distance ne s'affiche pas ?", "Autorise la position pour le site (cadenas à côté de l'adresse > Autorisations > Position). Le prestataire doit aussi avoir enregistré la position de sa boutique."],
  ["Comment modifier mon profil ou mes photos ?", "Ouvre Profil > Paramètres : tu peux changer ton nom, ta photo, ta ville, tes photos de boutique et d'articles."],
  ["Comment signaler un problème ?", "Touche « Signaler » sur la boutique, l'avis ou le chauffeur concerné, ou écris-nous avec les boutons ci-dessous."],
  ["Comment supprimer mon compte ?", "Dans Paramètres, touche « Supprimer » en bas de la page. Tu peux d'abord télécharger tes données."],
];
export function Aide() {
  const [c, setC] = useState({ whatsapp: "+22872230580", email: "" }); const [o, setO] = useState(-1);
  useEffect(() => { getDoc(doc(db, "settings", "app")).then((d) => d.exists() && setC((x) => ({ whatsapp: d.data().whatsapp || x.whatsapp, email: d.data().email || x.email }))).catch(() => {}); }, []);
  return (
    <div className="wrap"><h2>Aide et contact</h2>
      {FAQ.map(([q, a], i) => <div className="card" key={q}><button className="faq-q" onClick={() => setO(o === i ? -1 : i)}><b>{q}</b><span>{o === i ? "−" : "+"}</span></button>{o === i && <div className="meta" style={{ marginTop: 8 }}>{a}</div>}</div>)}
      <div className="row"><a className="btn wa" target="_blank" rel="noreferrer" href={"https://wa.me/" + digits(c.whatsapp)}><Ic n="whatsapp" /> Écrire sur WhatsApp</a>{c.email && <a className="btn line" href={"mailto:" + c.email}>Écrire par email</a>}</div>
    </div>
  );
}
