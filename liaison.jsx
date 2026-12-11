import { useEffect, useState } from "react";
import { doc, getDoc, setDoc, serverTimestamp } from "firebase/firestore";
import { db } from "./firebase";
import { PAYS, appName, detectPays } from "./data";

export const getResidence = () => { try { return JSON.parse(localStorage.getItem("residence")) || null; } catch { return null; } };
const applyView = (r) => { localStorage.setItem("pays", r.pays); if (r.ville) localStorage.setItem("ville", r.ville); window.dispatchEvent(new Event("pays")); };

// Enregistre le pays de résidence (jamais effacé automatiquement) et le partage avec l'écosystème Link.
export async function saveResidence(user, res, source, confirme) {
  const r = { pays: res.pays, ville: res.ville || "", source, ...(confirme ? { confirme } : {}) };
  localStorage.setItem("residence", JSON.stringify(r)); applyView(r);
  try {
    await setDoc(doc(db, "nova_users", user.uid), { residence: { ...r, date: Date.now() } }, { merge: true });
    await setDoc(doc(db, "ecosysteme", user.uid), { email: user.email || "", nova: true, novaRegion: { pays: r.pays, ville: r.ville }, majPar: "nova", maj: serverTimestamp() }, { merge: true });
  } catch { /* hors ligne ou règles pas à jour : réessayé à la prochaine connexion */ }
}

// Nom affiché : « NOVA Togo », « NOVA Bénin »… selon le pays vu.
export function useAppName() {
  const [n, setN] = useState(() => appName(localStorage.getItem("pays") || "Togo"));
  useEffect(() => {
    const h = () => { const v = appName(localStorage.getItem("pays") || "Togo"); setN(v); document.title = v; };
    h(); window.addEventListener("pays", h); return () => window.removeEventListener("pays", h);
  }, []);
  return n;
}

// Écran « Vérification de votre compte… » puis choix du pays de résidence.
export function LiaisonGate({ user }) {
  const [phase, setPhase] = useState("idle"); const [link, setLink] = useState(null);
  const [p, setP] = useState("Togo"); const [v, setV] = useState(""); const [geo, setGeo] = useState(null); const [msg, setMsg] = useState("");
  useEffect(() => {
    if (!user) { setPhase("idle"); return undefined; }
    const fresh = sessionStorage.getItem("fresh_login") === "1";
    if (!fresh && getResidence()) { setPhase("idle"); return undefined; }
    setPhase("check"); let off = false;
    (async () => {
      const t0 = Date.now(); let nova = null, eco = null;
      try { nova = (await getDoc(doc(db, "nova_users", user.uid))).data()?.residence || null; } catch { /* ignoré */ }
      try { eco = (await getDoc(doc(db, "ecosysteme", user.uid))).data() || null; } catch { /* ignoré */ }
      await new Promise((r) => setTimeout(r, Math.max(0, 2200 - (Date.now() - t0))));
      if (off) return;
      sessionStorage.removeItem("fresh_login");
      const lr = eco && eco.lienAutorise !== false ? eco.linkRegion : null;
      if (nova && nova.pays && (!lr || !lr.pays || lr.pays === nova.pays || nova.confirme === lr.pays)) { localStorage.setItem("residence", JSON.stringify(nova)); applyView(nova); setPhase("idle"); return; }
      if (lr && lr.pays && PAYS[lr.pays]) { setLink(lr); setPhase("keep"); } else setPhase("ask");
    })();
    return () => { off = true; };
  }, [user?.uid]);
  if (!user || phase === "idle") return null;
  const done = async (res, source, confirme) => { await saveResidence(user, res, source, confirme); setPhase("idle"); };
  const useGeo = () => {
    if (!navigator.geolocation) return setMsg("Localisation indisponible : choisis ton pays.");
    setMsg("Recherche de ta position…");
    navigator.geolocation.getCurrentPosition((pos) => { const d = detectPays(pos.coords.latitude, pos.coords.longitude); if (d) { setGeo(d); setMsg(""); setPhase("geo"); } else setMsg("Pays non reconnu : choisis-le manuellement."); }, () => setMsg("Localisation refusée : choisis ton pays."), { timeout: 15000, maximumAge: 600000 });
  };
  return (
    <div className="lia"><div className="lia-card glass">
      {phase === "check" && <><div className="spin" /><b style={{ fontSize: 20 }}>Vérification de votre compte…</b><div className="meta" style={{ marginTop: 8 }}>Quelques secondes.</div></>}
      {phase === "keep" && link && <>
        <b style={{ fontSize: 20 }}>On a trouvé que tu vis à {[link.ville, link.pays].filter(Boolean).join(", ")}.</b>
        <p className="meta">Tu veux garder cette région pour NOVA World aussi ?</p>
        <div className="row" style={{ justifyContent: "center" }}><button className="btn" onClick={() => done({ pays: link.pays, ville: link.ville }, "link", link.pays)}>Oui, garder</button><button className="btn line" onClick={() => { setP(link.pays); setPhase("manual"); }}>Non, changer</button></div></>}
      {phase === "ask" && <>
        <b style={{ fontSize: 20 }}>Dans quel pays vis-tu ?</b>
        <p className="meta">Pour te montrer les bons prestataires.</p>
        <div className="row" style={{ justifyContent: "center", flexDirection: "column" }}><button className="btn" onClick={() => setPhase("manual")}>Choisir manuellement</button><button className="btn line" onClick={useGeo}>Utiliser ma localisation</button></div>
        {msg && <div className="meta" style={{ marginTop: 10 }}>{msg}</div>}</>}
      {phase === "manual" && <>
        <b style={{ fontSize: 20 }}>Ton pays de résidence</b>
        <select value={p} onChange={(e) => { setP(e.target.value); setV(""); }} style={{ marginTop: 12 }}>{Object.keys(PAYS).map((x) => <option key={x}>{x}</option>)}</select>
        <select value={v} onChange={(e) => setV(e.target.value)}><option value="">Ma ville (facultatif)</option>{PAYS[p].v.map((x) => <option key={x}>{x}</option>)}</select>
        <button className="btn big" onClick={() => done({ pays: p, ville: v || PAYS[p].v[0] }, "manuel", link && link.pays)}>Valider</button></>}
      {phase === "geo" && geo && <>
        <b style={{ fontSize: 20 }}>Tu vis à {geo.ville}, {geo.pays} ?</b>
        <div className="row" style={{ justifyContent: "center", marginTop: 12 }}><button className="btn" onClick={() => done({ pays: geo.pays, ville: geo.ville }, "gps")}>Oui</button><button className="btn line" onClick={() => { setP(geo.pays); setPhase("manual"); }}>Non, choisir</button></div></>}
    </div></div>
  );
}

// Voyage : on propose de voir le pays visité, sans jamais effacer le pays de résidence.
export function TravelWatcher({ user }) {
  const [ask, setAsk] = useState(null);
  useEffect(() => {
    if (!user || !navigator.geolocation || !navigator.permissions) return undefined;
    const res = getResidence(); if (!res) return undefined;
    let off = false;
    navigator.permissions.query({ name: "geolocation" }).then((r) => {
      if (r.state !== "granted") return;
      navigator.geolocation.getCurrentPosition((pos) => {
        if (off) return;
        const d = detectPays(pos.coords.latitude, pos.coords.longitude);
        if (!d || d.pays === res.pays || localStorage.getItem("pays") === d.pays) return;
        const key = "voy_" + d.pays + "_" + new Date().toISOString().slice(0, 10);
        if (localStorage.getItem(key)) return;
        localStorage.setItem(key, "1"); setAsk(d);
      }, () => {}, { timeout: 15000, maximumAge: 600000 });
    }).catch(() => {});
    return () => { off = true; };
  }, [user?.uid]);
  const res = getResidence();
  if (!ask || !res) return null;
  return (
    <div className="lia"><div className="lia-card glass">
      <b style={{ fontSize: 20 }}>Tu veux voir {appName(ask.pays)} pour ton voyage, ou garder ton {appName(res.pays)} ?</b>
      <div className="row" style={{ justifyContent: "center", marginTop: 14 }}>
        <button className="btn" onClick={() => { applyView({ pays: ask.pays, ville: ask.ville }); setAsk(null); }}>Voir {appName(ask.pays)}</button>
        <button className="btn line" onClick={() => setAsk(null)}>Garder {appName(res.pays)}</button></div>
    </div></div>
  );
}

// Bandeau permanent pendant un voyage, pour revenir en un geste au pays de résidence.
export function ModeVoyage() {
  const [, tick] = useState(0);
  useEffect(() => { const h = () => tick((x) => x + 1); window.addEventListener("pays", h); return () => window.removeEventListener("pays", h); }, []);
  const res = getResidence(), cur = localStorage.getItem("pays");
  if (!res || !cur || cur === res.pays) return null;
  return <div className="travelbar">Mode voyage : tu vois {appName(cur)}. <button onClick={() => applyView(res)}>Revenir à {appName(res.pays)}</button></div>;
}

// Paramètres : pays de résidence, état de la liaison et choix de l'utilisateur.
export function LiaisonCard({ user }) {
  const [eco, setEco] = useState(null); const [edit, setEdit] = useState(false); const res = getResidence(); const [p, setP] = useState(res?.pays || "Togo");
  useEffect(() => { if (user) getDoc(doc(db, "ecosysteme", user.uid)).then((d) => setEco(d.exists() ? d.data() : {})).catch(() => setEco({})); }, [user?.uid]);
  if (!user) return null;
  const ok = !eco || eco.lienAutorise !== false;
  const toggle = async () => { try { await setDoc(doc(db, "ecosysteme", user.uid), { email: user.email || "", lienAutorise: !ok, majPar: "nova", maj: serverTimestamp() }, { merge: true }); setEco({ ...(eco || {}), lienAutorise: !ok }); } catch { alert("Réglage impossible pour le moment."); } };
  return (
    <div className="wrap"><div className="card"><b>Écosystème Link</b>
      <div className="meta" style={{ margin: "6px 0" }}>Pays de résidence : <b>{res ? [res.ville, res.pays].filter(Boolean).join(", ") : "non défini"}</b> • {appName(localStorage.getItem("pays") || "Togo")}</div>
      {!edit && <button className="btn sm line" onClick={() => setEdit(true)}>Changer mon pays de résidence</button>}
      {edit && <div className="row"><select style={{ width: "auto", marginBottom: 0 }} value={p} onChange={(e) => setP(e.target.value)}>{Object.keys(PAYS).map((x) => <option key={x}>{x}</option>)}</select><button className="btn sm" onClick={async () => { await saveResidence(user, { pays: p, ville: PAYS[p].v[0] }, "manuel"); setEdit(false); }}>Valider</button></div>}
      <div className="meta" style={{ margin: "10px 0 6px" }}>{eco && eco.linkMessenger ? "Ton compte est lié à Link-Messenger (même email)." : "Aucun compte Link-Messenger lié pour le moment."}</div>
      <button className={"chip" + (ok ? " on" : "")} onClick={toggle}>{ok ? "Link-Messenger et Link AI peuvent utiliser mon compte NOVA" : "Liaison désactivée"}</button></div></div>
  );
}
