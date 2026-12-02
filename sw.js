/* Ose Demander — service worker
   Rend le site installable et utilisable hors connexion.
   Pour publier une mise à jour importante, change simplement la version ci-dessous. */
const VERSION = "ose-v61";
const CORE = [
  "./",
  "./index.html",
  "./mentions-legales.html",
  "./manifest.webmanifest",
  "./manifest-en.webmanifest",
  "./fonts/bricolage-grotesque.woff2",
  "./fonts/caveat.woff2",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/apple-touch-icon.png",
  "./icons/favicon-64.png",
  // Fichiers chargés à part par index.html : l'empreinte de leur contenu (?v=) est écrite par node outils/csp.mjs.
  // Gardés dès l'installation : une invitation ouverte une fois s'affiche sans réseau, scènes comprises.
  "./app/scenes.js?v=7028073faf",
  "./app/creer.js?v=5334c6f9b7",
  "./app/demo.js?v=d7cad7a9e1",
  "./app/scanner.js?v=e0a728b274",
  "./app/story.js?v=944253ddb4",
  "./app/groupe-orga.js?v=8107b2da42",
  "./app/groupe-invite.js?v=ac88f4dd0f",
  "./app/groupe-commun.js?v=66e41f012b",
  "./app/mascotte.js?v=2a0d05d102",
  "./app/mascotte-amour.js?v=1a0b341c7f",
  "./app/mascotte-bebe.js?v=8ead6835c3",
  "./app/mascotte-honneur.js?v=090c7a1757",
  "./app/mascotte-paques.js?v=8fae96399e",
  "./app/mascotte-amis.js?v=33350a37f7",
  "./app/mascotte-surprises.js?v=797a854f33",
  "./app/mascotte-musique.js?v=d81590a839",
  "./app/mascotte-halloween.js?v=14d66a36ae",
  "./app/mascotte-groupe.js?v=02e3d92d0f",
  "./app/mascotte-souvenirs.js?v=b15db67c8f",
  "./app/mascotte-ecrans.js?v=a81701c4bf",
  "./app/mascotte-accueil.js?v=e1bc86b472",
  "./app/mascotte-famille.js?v=288e5ea016",
  "./app/mascotte-annonce.js?v=301bc232b1",
  "./app/mascotte-anniv.js?v=f31db918ec",
  "./app/mascotte-galette.js?v=3ce6f5a9ac",
  "./app/mascotte-reveillon.js?v=bfe3ce99d4",
  "./app/mascotte-neutre.js?v=639426aca2",
  "./app/mascotte-noel.js?v=333cca8d65",
  "./app/creer.css?v=c0de04a413",
  "./lang/en.json?v=11d30e669b"
];

self.addEventListener("install", event => {
  event.waitUntil(caches.open(VERSION).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // on ne touche jamais aux autres sites
  // Plan du site et consignes aux moteurs de recherche : toujours la version du serveur, jamais de cache
  if (url.pathname === "/sitemap.xml" || url.pathname === "/robots.txt") return;

  // Pages (accueil, pages d'occasion comme /invitation-saint-valentin/, mentions) : réseau d'abord (pour avoir
  // toujours la dernière version), gardées à chaque visite ; hors connexion, la page gardée, sinon l'accueil.
  // Le contenu des invitations est après le « # » : il n'est jamais envoyé ni mis en cache.
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req).then(res => {
        if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); } // jamais une page 404
        return res;
      }).catch(() => caches.match(req).then(r => r || caches.match("./index.html")))
    );
    return;
  }

  // Polices, icônes, images : cache d'abord, puis réseau.
  event.respondWith(
    caches.match(req).then(cached => cached || fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
      return res;
    }))
  );
});

/* ---------- Notifications de réponse (voir « Notifications de réponse » dans index.html) ----------
   Le message reçu contient l'identifiant de la notification et la réponse chiffrée par la personne invitée.
   La clé est sur cet appareil (IndexedDB « ose-notifs », magasin « cles ») : la réponse est déchiffrée ici,
   enregistrée dans « reponses » (la page l'ajoute à « Mes invitations »), puis affichée. Rien n'est envoyé nulle part. */
const NOTIF_DB = "ose-notifs";
/* Textes des notifications : le français sert de clé à la traduction, comme Tx() dans index.html. {nom} = variable.
   Langue : celle rangée par la page dans IndexedDB (magasin « reglages ») ; la personne invitée (révélation, rappel 3 h avant) :
   son choix, sinon la langue de son appareil ; la personne qui crée (réponses, groupe) : son choix, sinon le français. */
let EN = null, LOC = "fr-FR";
function Tx(s, v){ const t = EN && EN.get(s); if(t) s = t; return v ? s.replace(/\{(\w+)\}/g, (m, k) => k in v ? v[k] : m) : s; }
function langValider(o){
  const m = new Map(), vars = s => [...new Set(s.match(/\{\w+\}/g) || [])].sort().join(); // mêmes variables (sans compter les répétitions)
  if(!o || typeof o !== "object" || Array.isArray(o)) return m;
  for(const [k, v] of Object.entries(o)){
    if(m.size >= 5000) break;
    if(typeof v !== "string" || k.length > 600 || !v.trim() || v.length > k.length * 3 + 40 || /[<>&"`\\]/.test(v)
      || vars(v) !== vars(k) || v.split("|").length !== k.split("|").length) continue;
    m.set(k, v);
  }
  return m;
}
async function langue(cote) {
  let r = null;
  try { r = await notifStore("reglages", "readonly", st => st.get("langue")); } catch (e) {}
  const lang = r && (r.choix === "fr" || r.choix === "en") ? r.choix : cote === "invite" && r && r.appareil === "en" ? "en" : "fr";
  EN = null; LOC = "fr-FR";
  if (lang !== "en") return;
  try {
    // Gardé dès l'installation (CORE) : aucune requête au moment d'une notification ; absent, le texte reste en français
    const res = await caches.match(CORE.find(c => c.startsWith("./lang/en.json")));
    const m = langValider(await res.json());
    if (m.size) { EN = m; LOC = r && typeof r.locale === "string" && /^en(-[A-Za-z0-9]{2,8})*$/.test(r.locale) ? r.locale : "en-US"; }
  } catch (e) {}
}
// Heure : « 20 h », « 20 h 05 » ; en anglais selon la variante de l'appareil (« 8:05 PM », « 20:05 »)
const heureL = (h, m) => LOC === "fr-FR" ? h + " h" + (m ? " " + String(m).padStart(2, "0") : "") : new Date(2000, 0, 1, h, m).toLocaleTimeString(LOC, { hour: "numeric", minute: "2-digit" });
const b64d = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - s.length % 4) % 4)), c => c.charCodeAt(0));
function notifDb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(NOTIF_DB, 5); // 2 : notifications de révélation (« revelations ») ; 3 : rappels 3 h avant (« rdv ») ; 4 : groupes (« groupes ») ; 5 : langue (« reglages »)
    r.onupgradeneeded = () => { const db = r.result, mk = (n, k) => { if (!db.objectStoreNames.contains(n)) db.createObjectStore(n, { keyPath: k }); };
      mk("cles", "nid"); mk("reponses", "nid"); mk("revelations", "id"); mk("rdv", "id"); mk("groupes", "id"); mk("reglages", "k"); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
async function notifStore(store, mode, fn) {
  const db = await notifDb();
  try { return await new Promise((res, rej) => { const tx = db.transaction(store, mode), q = fn(tx.objectStore(store)); tx.oncomplete = () => res(q && q.result); tx.onerror = () => rej(tx.error); }); }
  finally { db.close(); }
}
async function openReply(key, nid, c) {
  const blob = b64d(c);
  if (blob.length < 29 || blob[0] !== 1) throw new Error("format");
  const k = await crypto.subtle.importKey("raw", b64d(key), "AES-GCM", false, ["decrypt"]);
  const p = await crypto.subtle.decrypt({ name: "AES-GCM", iv: blob.subarray(1, 13), additionalData: new TextEncoder().encode(nid) }, k, blob.subarray(13));
  const x = JSON.parse(new TextDecoder().decode(p));
  if (!x || (x.r !== "o" && x.r !== "n")) throw new Error("réponse");
  return { r: x.r, s: Number.isInteger(x.s) && x.s >= 0 && x.s < 3 ? x.s : null };
}
const frWhen = w => {
  const [y, m, d] = w[0].split("-").map(Number), [h, mi] = w[1].split(":");
  return Tx("{date} à {heure}", { date: new Date(y, m - 1, d).toLocaleDateString(LOC, { weekday: "long", day: "numeric", month: "long" }), heure: heureL(+h, +mi) });
};
/* Notification de révélation : le message ne contient que l'identifiant ; le lien à rouvrir (le lien de rappel, qui joue la
   mise en scène des surprises) a été rangé sur cet appareil. Le texte ne dévoile jamais la surprise. */
async function onReveal(id) {
  await langue("invite");
  let url = "./";
  try {
    const x = /^[A-Za-z0-9_-]{22}$/.test(id) ? await notifStore("revelations", "readonly", st => st.get(id)) : null;
    if (x && typeof x.lien === "string" && new URL(x.lien).origin === self.location.origin) url = x.lien;
    // Les entrées passées depuis plus de 7 jours sont oubliées
    const vieilles = (await notifStore("revelations", "readonly", st => st.getAll())).filter(e => e.heure < Date.now() - 7 * 864e5);
    if (vieilles.length) await notifStore("revelations", "readwrite", st => { for (const e of vieilles) st.delete(e.id); });
  } catch (e) {}
  await self.registration.showNotification(Tx("🔓 Ta surprise est prête !"), { body: Tx("Touche pour la découvrir."), icon: "icons/icon-192.png", badge: "icons/favicon-64.png", tag: "rv-" + id, data: { url } });
}
/* Rappel « 3 h avant » : le message ne contient que l'identifiant ; titre, heure et lieu ont été rangés sur cet appareil.
   Sans eux (données effacées entre-temps), une notification générique. */
const hFr = ms => { const x = new Date(ms); return heureL(x.getHours(), x.getMinutes()); };
const dansFr = min => { const m = Math.max(5, Math.round(min / 5) * 5), h = Math.floor(m / 60), r = m % 60;
  return h ? (r ? Tx("{h} h {m}", { h, m: String(r).padStart(2, "0") }) : Tx("{h} h", { h })) : Tx("{m} min", { m: r }); };
function rdvTexte(x, now = Date.now()) {
  if (!x || typeof x.titre !== "string" || !x.titre || !Number.isFinite(x.rdv)) return { title: Tx("⏰ Ton rendez-vous approche"), body: Tx("Touche pour le retrouver dans « Mes invitations ».") };
  const min = (x.rdv - now) / 60000, lieu = typeof x.lieu === "string" ? x.lieu.slice(0, 80) : "";
  return { title: min >= 5 ? Tx("⏰ Dans {duree} : {titre}", { duree: dansFr(min), titre: x.titre.slice(0, 80) }) : Tx("⏰ C'est l'heure : {titre}", { titre: x.titre.slice(0, 80) }),
    body: lieu ? Tx("Rendez-vous à {heure}, {lieu}.", { heure: hFr(x.rdv), lieu }) : Tx("Rendez-vous à {heure}.", { heure: hFr(x.rdv) }) };
}
async function onRdv(id) {
  await langue("invite");
  let x = null;
  try {
    x = /^[A-Za-z0-9_-]{22}$/.test(id) ? await notifStore("rdv", "readonly", st => st.get(id)) : null;
    // Parti : l'entrée est oubliée, avec celles dont le rendez-vous est passé depuis plus d'un jour
    const vieilles = (await notifStore("rdv", "readonly", st => st.getAll())).filter(e => e.id === id || !(e.rdv > Date.now() - 864e5));
    if (vieilles.length) await notifStore("rdv", "readwrite", st => { for (const e of vieilles) st.delete(e.id); });
  } catch (e) {}
  const t = rdvTexte(x);
  await self.registration.showNotification(t.title, { body: t.body, icon: "icons/icon-192.png", badge: "icons/favicon-64.png", tag: "rdv-" + id, data: { url: "./#mes-invitations" } });
}
/* Invitation de groupe : nouvelles réponses (au plus une notification toutes les 15 minutes par groupe). Le message ne contient
   que l'identifiant du groupe et le nombre ; la question et le nom du groupe ont été rangés sur cet appareil à l'activation. */
function grpTexte(x, n) {
  const k = Number.isInteger(n) && n > 0 && n <= 1000 ? n : 0;
  if (x && typeof x.q === "string" && x.q) {
    const v = { n: k, question: x.q.slice(0, 80), groupe: typeof x.t === "string" ? x.t.slice(0, 30) : "" };
    return { title: k > 1 ? Tx("{n} nouvelles réponses à « {question} »", v) : Tx("Nouvelle réponse à « {question} »", v),
      body: v.groupe ? Tx("Pour {groupe}. Touche pour les voir.", v) : Tx("Touche pour les voir.") };
  }
  return { title: k > 1 ? Tx("{n} nouvelles réponses à ton invitation", { n: k }) : Tx("Nouvelle réponse à ton invitation"), body: Tx("Touche pour les voir dans « Mes invitations ».") };
}
async function onGroupe(id, n) {
  await langue("createur");
  let x = null;
  try { x = /^[A-Za-z0-9_-]{22}$/.test(id) ? await notifStore("groupes", "readonly", st => st.get(id)) : null; } catch (e) {}
  const t = grpTexte(x, n);
  // Même étiquette pour un groupe : une nouvelle notification remplace la précédente
  await self.registration.showNotification(t.title, { body: t.body, icon: "icons/icon-192.png", badge: "icons/favicon-64.png", tag: "grp-" + id,
    data: { url: x ? "./#groupe=" + id : "./#mes-invitations" } });
}
async function onPush(event) {
  let m = null; try { m = event.data ? event.data.json() : null; } catch (e) {}
  if (m && m.k === "rv") return onReveal(String(m.i || ""));
  if (m && m.k === "rdv") return onRdv(String(m.i || ""));
  if (m && m.k === "grp") return onGroupe(String(m.i || ""), m.n);
  await langue("createur"); // réponse à une invitation
  let title = "Ose Demander", body = Tx("Tu as reçu une réponse à une de tes invitations.");
  const nid = m && typeof m.i === "string" && /^[A-Za-z0-9_-]{22}$/.test(m.i) ? m.i : null;
  try {
    const info = nid && typeof m.c === "string" ? await notifStore("cles", "readonly", st => st.get(nid)) : null;
    if (info) {
      const rep = await openReply(info.key, nid, m.c);
      await notifStore("reponses", "readwrite", st => st.put({ nid, r: rep.r, s: rep.s, at: new Date().toISOString() }));
      // Page déjà ouverte : « Mes invitations » se met à jour tout de suite
      self.clients.matchAll({ type: "window" }).then(l => l.forEach(c => c.postMessage({ type: "ose-reponse" }))).catch(() => {});
      const to = String(info.to || "").slice(0, 30), when = Array.isArray(info.when) ? info.when : [];
      const w = rep.s !== null && when[rep.s] ? when[rep.s] : when.length === 1 ? when[0] : null;
      if (rep.r === "o") { title = Tx("{prenom} a répondu oui 🎉", { prenom: to }); body = w ? Tx("Rendez-vous {quand}.", { quand: frWhen(w) }) : Tx("Retrouve sa réponse dans « Mes invitations »."); }
      else { title = Tx("{prenom} a répondu non", { prenom: to }); body = Tx("Merci d'avoir osé demander 💛"); }
    }
  } catch (e) {}
  // Une notification est toujours affichée (exigé par les navigateurs pour chaque message reçu)
  await self.registration.showNotification(title, { body, icon: "icons/icon-192.png", badge: "icons/favicon-64.png", tag: nid || "ose-reponse", data: { url: "./#mes-invitations" } });
}
self.addEventListener("push", event => event.waitUntil(onPush(event)));
// Toucher la notification : « Mes invitations », dans une fenêtre déjà ouverte si possible
self.addEventListener("notificationclick", event => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || "./#mes-invitations", self.location.href).href;
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
    const c = list.find(w => new URL(w.url).origin === self.location.origin);
    if (c) return c.navigate(url).then(w => (w || c).focus()).catch(() => c.focus());
    return self.clients.openWindow(url);
  }));
});
