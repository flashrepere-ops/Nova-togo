import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { collection, doc, getDoc, getDocs, addDoc, setDoc, updateDoc, deleteDoc, arrayUnion, onSnapshot, orderBy, query, where, serverTimestamp } from "firebase/firestore";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import QRCode from "qrcode";
import { db } from "./firebase";
import { fmt, dist, isPrem, STATUTS, JOURS } from "./data";
import { priceNow, useWatch, gps, km, compress, ReportBtn, Settings } from "./extra.jsx";
import { Ic } from "./icons.jsx";
import { Reservations } from "./lot4.jsx";
import { LiaisonCard } from "./liaison.jsx";

// ---------- Outils ----------
export const download = (name, text, type = "text/csv") => {
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
};
export const toCsv = (rows) => "\uFEFF" + rows.map((r) => r.map((c) => '"' + String(c ?? "").replace(/"/g, '""') + '"').join(",")).join("\n");

// ---------- Horaires par jour ----------
export function Horaires({ h, set }) {
  const v = h || { o: "08:00", f: "18:00", j: [1, 2, 3, 4, 5, 6] };
  const up = (p) => set({ ...v, ...p });
  return (
    <div className="card"><b>Horaires d'ouverture</b>
      <div className="row" style={{ margin: "8px 0" }}>
        <input type="time" value={v.o} onChange={(e) => up({ o: e.target.value })} style={{ width: "auto", marginBottom: 0 }} /><span>à</span>
        <input type="time" value={v.f} onChange={(e) => up({ f: e.target.value })} style={{ width: "auto", marginBottom: 0 }} />
      </div>
      <div className="chips">{JOURS.map((d, i) => <button type="button" key={d} className={"chip" + (v.j.includes(i) ? " on" : "")} onClick={() => up({ j: v.j.includes(i) ? v.j.filter((x) => x !== i) : [...v.j, i] })}>{d}</button>)}</div>
    </div>
  );
}

// ---------- Panier ----------
const KEY = "nova_cart";
export const getCart = () => { try { return JSON.parse(localStorage.getItem(KEY)) || { shopId: null, items: [] }; } catch { return { shopId: null, items: [] }; } };
const saveCart = (c) => { localStorage.setItem(KEY, JSON.stringify(c)); window.dispatchEvent(new Event("cart")); };
export const clearCart = () => saveCart({ shopId: null, items: [] });
export const useCart = () => {
  const [c, setC] = useState(getCart);
  useEffect(() => { const h = () => setC(getCart()); window.addEventListener("cart", h); return () => window.removeEventListener("cart", h); }, []);
  return c;
};
export const addToCart = (shop, x, variante) => {
  const c = getCart();
  if (c.shopId && c.shopId !== shop.id) { if (!confirm("Ton panier contient des articles d'une autre boutique. Le vider ?")) return; c.items = []; }
  c.shopId = shop.id; c.shopNom = shop.nom; c.wa = shop.whatsapp; c.owner = shop.ownerId;
  const k = x.id + "|" + (variante || ""), it = c.items.find((i) => i.k === k);
  if (it) it.q++; else c.items.push({ k, id: x.id, nom: x.nom, variante: variante || "", prix: priceNow(x), q: 1 });
  saveCart(c);
};

export function CartFab() {
  const c = useCart(); const n = c.items.reduce((a, i) => a + i.q, 0);
  if (!n) return null;
  return <Link to="/panier" className="cart-fab"><Ic n="box" /> {n}</Link>;
}

export function AddCart({ shop, x }) {
  const [v, setV] = useState("");
  const vars = (x.variantes || "").split(",").map((s) => s.trim()).filter(Boolean);
  if (x.stock !== undefined && x.stock !== null && x.stock !== "" && Number(x.stock) <= 0) return <span className="chip" style={{ marginTop: 8 }}>Épuisé</span>;
  return (
    <div className="row" style={{ marginTop: 8 }}>
      {vars.length > 0 && <select style={{ width: "auto", marginBottom: 0 }} value={v} onChange={(e) => setV(e.target.value)}><option value="">Choisir…</option>{vars.map((o) => <option key={o}>{o}</option>)}</select>}
      <button className="btn sm" onClick={() => { if (vars.length && !v) return alert("Choisis une option."); addToCart(shop, x, v); }}><Ic n="plus" /> Ajouter au panier</button>
    </div>
  );
}

export function Panier({ user }) {
  const c = useCart(); const nav = useNavigate();
  const [liv, setLiv] = useState(false); const [adr, setAdr] = useState(""); const [pay, setPay] = useState("Cash"); const [saved, setSaved] = useState([]); const [busy, setBusy] = useState(false);
  useEffect(() => { if (user) getDoc(doc(db, "nova_users", user.uid)).then((d) => d.exists() && setSaved(d.data().adresses || [])).catch(() => {}); }, [user?.uid]);
  const total = c.items.reduce((a, i) => a + i.prix * i.q, 0);
  const upd = (k, d) => { const n = getCart(); const it = n.items.find((i) => i.k === k); if (!it) return; it.q += d; if (it.q <= 0) n.items = n.items.filter((i) => i.k !== k); saveCart(n); };
  const send = async () => {
    if (!user) return alert("Connecte-toi pour commander.");
    if (liv && !adr.trim()) return alert("Écris ton adresse de livraison.");
    setBusy(true);
    try {
      const produit = c.items.map((i) => i.q + " × " + i.nom + (i.variante ? " (" + i.variante + ")" : "")).join(", ");
      await addDoc(collection(db, "orders"), { clientId: user.uid, client: user.displayName || user.email, shopId: c.shopId, shopOwnerId: c.owner, shopNom: c.shopNom, produit, items: c.items, total, livraison: liv, adresse: liv ? adr : "", paiement: pay, paye: false, statut: "envoyee", date: serverTimestamp() });
      if (liv && adr && !saved.includes(adr)) await setDoc(doc(db, "nova_users", user.uid), { adresses: arrayUnion(adr) }, { merge: true });
      const msg = "Bonjour, je commande : " + produit + ". Total : " + fmt(total) + ". " + (liv ? "Livraison à : " + adr : "Je viens chercher.") + " Paiement : " + pay + ". (NOVA-TOGO)";
      const w = c.wa; clearCart();
      window.open("https://wa.me/" + String(w || "").replace(/\D/g, "") + "?text=" + encodeURIComponent(msg));
      nav("/commandes");
    } catch (e) { alert("Commande non envoyée (" + (e.code || "erreur") + ")."); } finally { setBusy(false); }
  };
  if (!c.items.length) return <div className="wrap"><h2>Mon panier</h2><div className="card muted">Ton panier est vide.<br /><Link className="link" to="/">Découvrir les boutiques</Link></div></div>;
  return (
    <div className="wrap"><h2>Mon panier</h2><div className="sub" style={{ marginBottom: 10 }}>{c.shopNom}</div>
      {c.items.map((i) => (
        <div className="card row between" key={i.k}><div><b>{i.nom}</b>{i.variante && <span className="meta"> ({i.variante})</span>}<div className="prix">{fmt(i.prix * i.q)}</div></div>
          <div className="row" style={{ flexWrap: "nowrap" }}><button className="rb" onClick={() => upd(i.k, -1)}>−</button><b>{i.q}</b><button className="rb" onClick={() => upd(i.k, 1)}>+</button></div></div>))}
      <div className="card">
        <div className="row"><button className={"chip" + (!liv ? " on" : "")} onClick={() => setLiv(false)}>Je viens chercher</button><button className={"chip" + (liv ? " on" : "")} onClick={() => setLiv(true)}>Livrez-moi</button></div>
        {liv && <div style={{ marginTop: 10 }}>
          {saved.length > 0 && <select value="" onChange={(e) => setAdr(e.target.value)}><option value="">Mes adresses enregistrées…</option>{saved.map((a) => <option key={a}>{a}</option>)}</select>}
          <input placeholder="Adresse (quartier, repère)" value={adr} onChange={(e) => setAdr(e.target.value)} /></div>}
        <select value={pay} onChange={(e) => setPay(e.target.value)}><option>Cash</option><option>Flooz</option><option>Yas</option></select>
        <div className="row between"><b>Total</b><b className="prix">{fmt(total)}</b></div>
      </div>
      <button className="btn big" disabled={busy} onClick={send}>{busy ? "Envoi…" : "Envoyer la commande"}</button>
      <button className="btn line big" style={{ marginTop: 10 }} onClick={() => clearCart()}>Vider le panier</button>
    </div>
  );
}

// ---------- Commandes ----------
const NEXT = { envoyee: "recue", recue: "preparation", preparation: "route", route: "livree" };
export function Commandes({ user }) {
  const [mine, setMine] = useState([]); const [recv, setRecv] = useState([]); const [refs, setRefs] = useState(0);
  const load = () => {
    if (!user) return;
    const g = (f) => getDocs(query(collection(db, "orders"), where(f, "==", user.uid))).then((s) => s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (b.date?.seconds || 0) - (a.date?.seconds || 0)));
    g("clientId").then(setMine).catch(() => {}); g("shopOwnerId").then(setRecv).catch(() => {});
    getDocs(query(collection(db, "referrals"), where("parrainId", "==", user.uid))).then((s) => setRefs(s.size)).catch(() => {});
  };
  useEffect(load, [user?.uid]);
  if (!user) return <div className="wrap"><div className="card muted">Connecte-toi pour voir tes commandes.</div></div>;
  const pts = mine.filter((o) => o.statut === "livree").reduce((a, o) => a + Math.floor(o.total / 100), 0) + refs * 20;
  const niv = pts >= 500 ? "VIP OR" : pts >= 200 ? "VIP" : pts >= 50 ? "Fidèle" : "Nouveau";
  const next = (o) => { const n = NEXT[o.statut]; return n === "route" && !o.livraison ? "livree" : n; };
  const up = async (id, data) => { try { await updateDoc(doc(db, "orders", id), data); load(); } catch (e) { alert("Action refusée (" + (e.code || "erreur") + ")."); } };
  const cancel = async (o) => { const m = prompt("Motif de l'annulation ?"); if (m === null) return; await up(o.id, { statut: "annulee", motif: m.slice(0, 200) }); };
  const St = ({ s }) => <span className={"chip" + (s === "livree" ? " okc" : s === "annulee" ? "" : " gold")}>{STATUTS[s] || s}</span>;
  return (
    <div className="wrap">
      <div className="hero"><h1>{pts} points NOVA</h1>Niveau : <b>{niv}</b> • {refs} ami(s) invité(s) (+20 points chacun)<div style={{ fontSize: 13, marginTop: 6 }}>100 F dépensés = 1 point (commande livrée). 100 points = 1 livraison offerte, 200 points = 1 plat offert chez un partenaire.</div></div>
      <h2>Mes commandes</h2>
      {mine.length === 0 && <div className="muted">Aucune commande pour le moment.</div>}
      {mine.map((o) => (
        <div className="card" key={o.id}><div className="row between"><b>{o.shopNom}</b><St s={o.statut} /></div>
          <div className="meta">{o.produit}</div><div><span className="prix">{fmt(o.total)}</span> <span className="meta">• {o.livraison ? "Livraison" : "Retrait"} • {o.paiement || "Cash"}{o.paye ? " • payé" : ""}</span></div>
          {o.motif && <div className="meta">Motif : {o.motif}</div>}
          {["envoyee", "recue"].includes(o.statut) && <button className="btn sm line" style={{ marginTop: 8 }} onClick={() => cancel(o)}>Annuler la commande</button>}
        </div>))}
      {recv.length > 0 && <h2>Commandes reçues</h2>}
      {recv.map((o) => (
        <div className="card" key={o.id}><div className="row between"><b>{o.client}</b><St s={o.statut} /></div>
          <div className="meta">{o.produit}</div><div><span className="prix">{fmt(o.total)}</span> <span className="meta">• {o.livraison ? "Livraison : " + o.adresse : "Retrait"} • {o.paiement || "Cash"}{o.paye ? " • payé" : ""}</span></div>
          <div className="row" style={{ marginTop: 8 }}>
            {next(o) && <button className="btn sm" onClick={() => up(o.id, { statut: next(o) })}>Passer à : {STATUTS[next(o)]}</button>}
            {!o.paye && o.statut !== "annulee" && <button className="btn sm line" onClick={() => up(o.id, { paye: true })}>Marquer payé</button>}
            {o.statut !== "livree" && o.statut !== "annulee" && <button className="btn sm line" onClick={() => up(o.id, { statut: "annulee", motif: "Annulée par la boutique" })}>Refuser</button>}
          </div></div>))}
      <Reservations user={user} />
    </div>
  );
}

// ---------- Partage, QR code, signalements, statistiques ----------
export function ShareBox({ shop }) {
  const [qr, setQr] = useState("");
  const url = location.origin + location.pathname + "#/boutique/" + shop.id;
  const share = () => { const t = shop.nom + " sur NOVA-TOGO : " + url; if (navigator.share) navigator.share({ title: shop.nom, text: t, url }).catch(() => {}); else window.open("https://wa.me/?text=" + encodeURIComponent(t)); };
  return (<>
    <button type="button" className="btn-g" onClick={share}><Ic n="share" /> Partager</button>
    <button type="button" className="btn-g" onClick={async () => setQr(await QRCode.toDataURL(url, { width: 360, margin: 2 }))}>QR code</button>
    {qr && <div className="modal" onClick={() => setQr("")}><div className="card center" onClick={(e) => e.stopPropagation()}><b>{shop.nom}</b><img src={qr} alt="QR code de la boutique" style={{ width: 260, maxWidth: "100%" }} />
      <div className="row" style={{ justifyContent: "center" }}><a className="btn sm" href={qr} download={"qr-" + shop.nom + ".png"}>Télécharger</a><button className="btn sm line" onClick={() => window.print()}>Imprimer</button><button className="btn sm red" onClick={() => setQr("")}>Fermer</button></div></div></div>}
  </>);
}

export function ReviewTools({ shopId, r, user, onDone, mod, mine }) {
  const answer = async () => { const t = prompt("Ta réponse à cet avis :", r.reponse || ""); if (t === null) return; try { await updateDoc(doc(db, "shops", shopId, "reviews", r.id), { reponse: t.slice(0, 400), reponseDate: Date.now() }); onDone(); } catch { alert("Réponse impossible pour le moment."); } };
  return (
    <div>
      {r.photo && <img src={r.photo} alt="" style={{ width: "100%", maxWidth: 320, borderRadius: 14, margin: "8px 0" }} />}
      {r.reponse && <div className="reponse"><b>Réponse du commerçant</b><div>{r.reponse}</div></div>}
      <div className="row" style={{ marginTop: 6 }}>
        {mine && <button className="btn sm line" onClick={answer}>{r.reponse ? "Modifier ma réponse" : "Répondre"}</button>}
        <ReportBtn user={user} type="avis" shopId={shopId} cible={r.id} />
        {mod && <button className="btn sm red" onClick={async () => { if (confirm("Supprimer cet avis ?")) { await deleteDoc(doc(db, "shops", shopId, "reviews", r.id)); onDone(); } }}><Ic n="trash" /> Supprimer</button>}
      </div>
    </div>
  );
}

export function StatsCard({ shop }) {
  const [s, setS] = useState({});
  useEffect(() => { getDoc(doc(db, "stats", shop.id)).then((d) => d.exists() && setS(d.data())).catch(() => {}); }, [shop.id]);
  if (!isPrem(shop)) return <div className="card"><b><Ic n="star" /> Statistiques</b><div className="meta">Avec le Premium : nombre de vues, d'appels et de clics WhatsApp sur ta boutique.</div></div>;
  return <div className="card"><b>Statistiques de ta boutique</b><div className="tiles"><div className="glass tile"><b>{s.vues || 0}</b>Vues</div><div className="glass tile"><b>{s.appels || 0}</b>Appels</div><div className="glass tile"><b>{s.wa || 0}</b>WhatsApp</div></div></div>;
}

// ---------- Bandeaux : annonce de l'admin et sponsors ----------
export function Bandeaux({ ville }) {
  const [sp, setSp] = useState([]); const [an, setAn] = useState(null);
  useEffect(() => {
    getDocs(collection(db, "sponsors")).then((s) => setSp(s.docs.map((d) => ({ id: d.id, ...d.data() })).filter((b) => (!b.fin || b.fin > Date.now()) && (!b.ville || b.ville === ville)))).catch(() => {});
    getDoc(doc(db, "settings", "annonce")).then((d) => { const x = d.exists() ? d.data() : null; if (x && x.texte && (!x.fin || x.fin > Date.now())) setAn(x); }).catch(() => {});
  }, [ville]);
  return (<>
    {an && <div className="annonce"><Ic n="bell" /> {an.texte}</div>}
    {sp.slice(0, 2).map((b) => <a key={b.id} className="sponsor" href={b.lien || "#"} target="_blank" rel="noreferrer"><b>{b.titre}</b><span>{b.texte}</span><small>Sponsorisé</small></a>)}
  </>);
}

// ---------- Page « Voir tout » avec carte ----------
export function VoirTout() {
  const ville = localStorage.getItem("ville") || "Lomé";
  const [shops, setShops] = useState([]); const [pos, start] = useWatch();
  const el = useRef(null); const map = useRef(null); const layer = useRef(null); const me = useRef(null);
  useEffect(() => { getDocs(query(collection(db, "shops"), where("statut", "==", "valide"), where("ville", "==", ville))).then((s) => setShops(s.docs.map((d) => ({ id: d.id, ...d.data() })))).catch(() => {}); }, [ville]);
  useEffect(() => {
    map.current = L.map(el.current).setView([6.1725, 1.2314], 13);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(map.current);
    layer.current = L.layerGroup().addTo(map.current);
    return () => { map.current.remove(); map.current = null; me.current = null; };
  }, []);
  useEffect(() => {
    if (!map.current) return; layer.current.clearLayers(); const pts = [];
    shops.filter((s) => s.lat != null).forEach((s) => {
      const m = L.marker([s.lat, s.lng], { icon: L.divIcon({ className: "lf-pin" + (isPrem(s) ? " prem" : ""), html: "<span></span>", iconSize: [26, 26], iconAnchor: [13, 26] }) });
      const pop = document.createElement("div"); pop.innerHTML = "<b></b><br><small></small><br><a></a>";
      pop.querySelector("b").textContent = s.nom; pop.querySelector("small").textContent = s.categorie + " • " + s.quartier;
      const a = pop.querySelector("a"); a.textContent = "Voir la fiche"; a.href = "#/boutique/" + s.id;
      m.bindPopup(pop); m.addTo(layer.current); pts.push([s.lat, s.lng]);
    });
    if (pts.length) map.current.fitBounds(pts, { padding: [40, 40], maxZoom: 16 });
  }, [shops]);
  useEffect(() => {
    if (!map.current || !pos) return;
    if (me.current) me.current.setLatLng([pos.lat, pos.lng]);
    else { me.current = L.circleMarker([pos.lat, pos.lng], { radius: 9, color: "#fff", weight: 3, fillColor: "#FF6B35", fillOpacity: 1 }).addTo(map.current); map.current.setView([pos.lat, pos.lng], 15); }
  }, [pos]);
  const list = shops.map((s) => (pos && s.lat != null ? { ...s, km: km(pos, s) } : s)).sort((a, b) => (a.km ?? 9e9) - (b.km ?? 9e9));
  return (
    <div className="wrap"><div className="row between"><h2>Tous les prestataires • {ville}</h2><button className="chip" onClick={start}><Ic n="pin" /> Ma position</button></div>
      <div ref={el} className="bigmap" />
      <div className="meta" style={{ margin: "8px 0" }}>{shops.filter((s) => s.lat != null).length} prestataire(s) sur la carte sur {shops.length}</div>
      {list.map((s) => <Link key={s.id} className="glass rowlink" to={"/boutique/" + s.id}><b>{s.nom}<span className="meta"> • {s.categorie}</span></b>{s.km != null && <span className="chip">{dist(s.km)}</span>}<span>›</span></Link>)}
    </div>
  );
}

// ---------- Messages non lus et notifications ----------
export function useBadges(user) {
  const [b, setB] = useState({});
  useEffect(() => {
    if (!user) { setB({}); return; }
    let off = false;
    const run = async () => {
      try {
        const rs = await Promise.all(["clientId", "ownerId"].map((f) => getDocs(query(collection(db, "chats"), where(f, "==", user.uid)))));
        const seen = new Set(); let m = 0;
        rs.forEach((s) => s.docs.forEach((d) => { if (seen.has(d.id)) return; seen.add(d.id); const l = d.data().last; if (l && l.from !== user.uid && l.t > Number(localStorage.getItem("lu_" + d.id) || 0)) m++; }));
        const o = await getDocs(query(collection(db, "orders"), where("shopOwnerId", "==", user.uid), where("statut", "==", "envoyee")));
        if (!off) setB({ "/messages": m, "/commandes": o.size });
      } catch { /* ignoré */ }
    };
    run(); const id = setInterval(run, 45000);
    return () => { off = true; clearInterval(id); };
  }, [user?.uid]);
  return b;
}

export function Notifications({ user }) {
  const b = useBadges(user); const [shops, setShops] = useState([]); const [an, setAn] = useState(null);
  useEffect(() => {
    if (user) getDocs(query(collection(db, "shops"), where("ownerId", "==", user.uid))).then((s) => setShops(s.docs.map((d) => ({ id: d.id, ...d.data() })))).catch(() => {});
    getDoc(doc(db, "settings", "annonce")).then((d) => { const x = d.exists() ? d.data() : null; if (x && x.texte && (!x.fin || x.fin > Date.now())) setAn(x); }).catch(() => {});
  }, [user?.uid]);
  if (!user) return <div className="wrap"><div className="card muted">Connecte-toi pour voir tes notifications.</div></div>;
  const items = [];
  if (an) items.push(["bell", an.texte, "/"]);
  if (b["/messages"]) items.push(["chat", b["/messages"] + " message(s) non lu(s)", "/messages"]);
  if (b["/commandes"]) items.push(["box", b["/commandes"] + " commande(s) à traiter", "/commandes"]);
  shops.forEach((s) => {
    if (s.statut === "en_attente") items.push(["clock", "« " + s.nom + " » attend la validation de l'administrateur", "/profil"]);
    if (s.premium && s.premium_fin) { const j = Math.ceil((s.premium_fin - Date.now()) / 864e5); if (j <= 3) items.push(["crown", j > 0 ? "Ton Premium « " + s.nom + " » se termine dans " + j + " jour(s)" : "Ton Premium « " + s.nom + " » a expiré", "/boutique/" + s.id]); }
  });
  return (
    <div className="wrap"><h2>Notifications</h2>
      {items.length === 0 && <div className="muted">Rien de nouveau pour le moment.</div>}
      {items.map(([ic, tx, to], i) => <Link key={i} className="glass rowlink" to={to}><span className="ico" style={{ background: "linear-gradient(135deg,#7C3AED,#FF6B35)" }}><Ic n={ic} /></span><b>{tx}</b><span>›</span></Link>)}
    </div>
  );
}

// ---------- Chat complet : photos, réponses rapides, « Vu », anti-spam ----------
const QUICK = ["Bonjour, oui c'est disponible.", "Merci, je reviens vers vous rapidement.", "Quelle est votre adresse ?", "Votre commande est prête."];
export function ChatPro({ user }) {
  const { shopId, clientId } = useParams();
  const [msgs, setMsgs] = useState([]); const [t, setT] = useState(""); const [nom, setNom] = useState(""); const [err, setErr] = useState(""); const [chat, setChat] = useState({}); const [owner, setOwner] = useState(false);
  const last = useRef(0); const cid = shopId + "_" + clientId;
  useEffect(() => {
    if (!user) return undefined; let un, un2;
    getDoc(doc(db, "shops", shopId)).then(async (s) => {
      const sh = s.data(); setNom(sh.nom); setOwner(sh.ownerId === user.uid);
      await setDoc(doc(db, "chats", cid), { clientId, ownerId: sh.ownerId, shopNom: sh.nom, shopId, ...(user.uid === clientId ? { clientNom: user.displayName || user.email } : {}) }, { merge: true });
      un = onSnapshot(query(collection(db, "chats", cid, "msgs"), orderBy("date")), (q) => {
        setMsgs(q.docs.map((d) => ({ id: d.id, ...d.data() }))); localStorage.setItem("lu_" + cid, String(Date.now()));
        updateDoc(doc(db, "chats", cid), { ["vu." + user.uid]: Date.now() }).catch(() => {});
      });
      un2 = onSnapshot(doc(db, "chats", cid), (d) => setChat(d.data() || {}));
    }).catch(() => {});
    return () => { if (un) un(); if (un2) un2(); };
  }, [user?.uid, cid]);
  if (!user) return <div className="wrap"><div className="card muted">Connecte-toi pour écrire.</div></div>;
  const send = async (e, photo) => {
    if (e) e.preventDefault();
    const txt = t.trim(); if (!txt && !photo) return;
    if (Date.now() - last.current < 1200) return setErr("Doucement : attends une seconde entre deux messages.");
    last.current = Date.now(); setErr(""); setT("");
    try {
      await addDoc(collection(db, "chats", cid, "msgs"), { from: user.uid, ...(txt ? { text: txt } : {}), ...(photo ? { photo } : {}), date: serverTimestamp() });
      updateDoc(doc(db, "chats", cid), { last: { from: user.uid, t: Date.now(), txt: (txt || "Photo").slice(0, 60) } }).catch(() => {});
    } catch (x) { setT(txt); setErr(x.code === "permission-denied" ? "Message refusé : règles Firestore pas à jour, ou compte bloqué." : "Message non envoyé (" + (x.code || "erreur") + "). Réessaie."); }
  };
  const other = user.uid === clientId ? chat.ownerId : clientId;
  const vuAt = chat.vu?.[other] || 0;
  const lastMine = [...msgs].reverse().find((m) => m.from === user.uid);
  return (
    <div className="wrap"><h2><Ic n="chat" /> {nom}</h2>
      {msgs.map((m) => (
        <div key={m.id} style={{ display: "flex", justifyContent: m.from === user.uid ? "flex-end" : "flex-start" }}>
          <div className="card" style={{ maxWidth: "80%", marginBottom: 8, background: m.from === user.uid ? "var(--violet)" : "var(--card)", color: m.from === user.uid ? "#fff" : "var(--ink)" }}>
            {m.photo && <img src={m.photo} alt="" style={{ width: "100%", borderRadius: 14 }} />}{m.text}
            {lastMine && m.id === lastMine.id && vuAt >= (m.date?.toMillis?.() || 0) && vuAt > 0 && <div style={{ fontSize: 11, opacity: .8 }}>Vu</div>}
          </div></div>))}
      {owner && <div className="chips">{QUICK.map((q) => <button key={q} type="button" className="chip" onClick={() => setT(q)}>{q}</button>)}</div>}
      <form className="row" onSubmit={send} style={{ flexWrap: "nowrap" }}>
        <label className="rb" style={{ display: "grid", placeItems: "center", cursor: "pointer" }}><Ic n="plus" /><input type="file" accept="image/*" hidden onChange={async (e) => { if (e.target.files[0]) send(null, await compress(e.target.files[0])); }} /></label>
        <input style={{ flex: 1, marginBottom: 0 }} placeholder="Ton message" value={t} onChange={(e) => setT(e.target.value)} /><button className="btn">Envoyer</button>
      </form>
      {err && <div className="err" style={{ marginTop: 8 }}>{err}</div>}
    </div>
  );
}

// ---------- Paramètres : boutique, économie de données, légal ----------
export function MaBoutique({ user }) {
  const [shops, setShops] = useState([]); const [sel, setSel] = useState(""); const [h, setH] = useState(null); const [video, setVideo] = useState(""); const [desc, setDesc] = useState("");
  useEffect(() => { getDocs(query(collection(db, "shops"), where("ownerId", "==", user.uid))).then((s) => { const l = s.docs.map((d) => ({ id: d.id, ...d.data() })); setShops(l); if (l[0]) { setSel(l[0].id); setH(l[0].h || null); setVideo(l[0].video || ""); setDesc(l[0].description || ""); } }).catch(() => {}); }, [user.uid]);
  if (!shops.length) return null;
  const sh = shops.find((s) => s.id === sel) || shops[0];
  const pick = (id) => { const s = shops.find((x) => x.id === id); setSel(id); setH(s.h || null); setVideo(s.video || ""); setDesc(s.description || ""); };
  const save = async () => { try { await updateDoc(doc(db, "shops", sh.id), { h: h || null, horaires: h ? h.o + " - " + h.f : sh.horaires || "", video, description: desc }); alert("Boutique mise à jour."); } catch (e) { alert("Impossible (" + (e.code || "erreur") + ")."); } };
  return (
    <div className="wrap"><div className="card"><b>Ma boutique</b>
      {shops.length > 1 && <select value={sel} onChange={(e) => pick(e.target.value)}>{shops.map((s) => <option key={s.id} value={s.id}>{s.nom}</option>)}</select>}
      <textarea rows={3} placeholder="Description de ta boutique (au moins 20 caractères)" value={desc} onChange={(e) => setDesc(e.target.value)} />
      <Horaires h={h} set={setH} />
      <input placeholder="Lien vidéo (YouTube, TikTok…)" value={video} onChange={(e) => setVideo(e.target.value)} />
      <div className="row"><button className="btn" onClick={save}>Enregistrer</button>
        <button className="btn line" onClick={() => gps(async (p) => { await updateDoc(doc(db, "shops", sh.id), { lat: p.coords.latitude, lng: p.coords.longitude }); alert("Position de la boutique enregistrée."); })}><Ic n="pin" /> Mettre à jour la position</button></div></div>
      <StatsCard shop={sh} /></div>
  );
}

export function Preferences({ user }) {
  const [eco, setEco] = useState(localStorage.getItem("eco") === "1");
  const [snd, setSnd] = useState(localStorage.getItem("snd") !== "0");
  const toggle = () => { const n = !eco; setEco(n); localStorage.setItem("eco", n ? "1" : "0"); document.documentElement.classList.toggle("eco", n); };
  const exp = async () => {
    const out = { compte: { uid: user.uid, email: user.email, nom: user.displayName } };
    try {
      const u = await getDoc(doc(db, "nova_users", user.uid)); out.profil = u.exists() ? u.data() : {};
      out.favoris = (await getDocs(collection(db, "nova_users", user.uid, "favorites"))).docs.map((d) => d.data());
      out.commandes = (await getDocs(query(collection(db, "orders"), where("clientId", "==", user.uid)))).docs.map((d) => d.data());
    } catch { /* données partielles */ }
    download("mes-donnees-nova-togo.json", JSON.stringify(out, null, 2), "application/json");
  };
  return (
    <div className="wrap">
      <div className="card"><b>Économie de données</b><div className="meta" style={{ margin: "6px 0" }}>Coupe les animations et les images de carte pour consommer moins d'internet.</div><button className={"chip" + (eco ? " on" : "")} onClick={toggle}>{eco ? "Activée" : "Désactivée"}</button></div>
      <div className="card"><b>Son et vibration</b><div className="meta" style={{ margin: "6px 0" }}>Pour les demandes de taxi et de livraison en direct.</div><button className={"chip" + (snd ? " on" : "")} onClick={() => { const n = !snd; setSnd(n); localStorage.setItem("snd", n ? "1" : "0"); }}>{snd ? "Activés" : "Désactivés"}</button></div>
      <div className="card"><b>Informations légales</b>
        <div className="row" style={{ margin: "8px 0" }}><Link className="btn sm line" to="/conditions">Conditions d'utilisation</Link><Link className="btn sm line" to="/confidentialite">Confidentialité</Link><Link className="btn sm line" to="/charte">Charte du commerçant</Link><Link className="btn sm line" to="/aide">Aide et contact</Link></div>
        {user && <button className="btn line" onClick={exp}>Télécharger mes données</button>}</div>
    </div>
  );
}

export function Parametres({ user }) {
  return <><Settings user={user} />{user && <MaBoutique user={user} />}<LiaisonCard user={user} /><Preferences user={user} /></>;
}

// ---------- Pages légales (textes types à faire relire par un juriste) ----------
const LEGAL = {
  conditions: ["Conditions d'utilisation", ["NOVA-TOGO met en relation des clients et des prestataires (commerçants, chauffeurs, livreurs, artisans). NOVA-TOGO n'est pas partie aux ventes ni aux services : le prix, la qualité et la livraison relèvent du prestataire.", "Tu dois fournir des informations exactes à l'inscription et protéger ton mot de passe. Un compte peut être suspendu en cas d'abus, de fraude, de faux avis ou de contenu illégal.", "Le paiement se fait directement entre le client et le prestataire (espèces, Flooz, Yas). Le Premium est un abonnement mensuel payé à NOVA-TOGO, sans remboursement de la période en cours sauf erreur de notre part.", "Les avis doivent être honnêtes. Les insultes, les propos discriminatoires et les fausses informations sont interdits.", "Ces conditions peuvent évoluer. Les changements importants sont annoncés dans l'application."]],
  confidentialite: ["Politique de confidentialité", ["Nous enregistrons : ton nom, ton email, ton téléphone si tu le donnes, ta ville, tes favoris, tes commandes, tes messages et les photos que tu publies.", "Ta position GPS sert uniquement à afficher les distances et à trier les prestataires. Elle n'est pas enregistrée dans nos bases, sauf la position d'une boutique que son propriétaire enregistre volontairement.", "Les numéros WhatsApp des prestataires sont affichés pour que les clients puissent les contacter, avec leur accord à l'inscription.", "Nous ne vendons pas tes données. Elles sont stockées chez Google Firebase.", "Tu peux modifier ton profil, télécharger tes données et supprimer ton compte dans Paramètres. Pour toute question, écris à l'administrateur depuis l'application.", "Si tu demandes le badge Vérifié, la photo de ta pièce d'identité n'est vue que par l'administrateur, qui peut la supprimer après la vérification. Cette demande est facultative.", "Si tu utilises aussi Link-Messenger avec le même email, tes comptes sont liés automatiquement pour partager ta région de résidence et permettre à Link AI de chercher dans NOVA World pour toi. Tu peux désactiver ce lien à tout moment dans Paramètres > Écosystème Link."]],
  charte: ["Charte du commerçant", ["Je donne des informations exactes sur mon activité, mes prix et mes horaires.", "Je respecte les prix affichés et je livre ce que j'ai promis dans les délais annoncés.", "Je réponds poliment aux clients et je règle les litiges de bonne foi.", "Je ne publie pas de contenu choquant, trompeur ou illégal.", "Je comprends que ma boutique peut être masquée ou supprimée en cas de plaintes répétées ou d'abus."]],
};
export function Legal({ kind }) {
  const [titre, paras] = LEGAL[kind] || LEGAL.conditions;
  return <div className="wrap"><h2>{titre}</h2><div className="meta" style={{ marginBottom: 10 }}>Texte type. Il doit être relu et adapté par un juriste avant le lancement officiel.</div>{paras.map((p, i) => <div className="card" key={i}>{p}</div>)}<Link className="btn line big" to="/parametres">Retour</Link></div>;
}
