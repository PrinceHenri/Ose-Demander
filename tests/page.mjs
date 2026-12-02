/* Charge le script COMPLET de index.html (création, invitation, historique) avec une fausse page minimale,
   pour vérifier le HTML réellement produit par chaque écran (actions principales, titres, textes…).
   Rien n'est affiché : les zones #app et #main enregistrent ce qu'on y écrit, tout le reste est neutre.
   Les minuteries ne se déclenchent jamais (setTimeout ne fait rien). */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const INDEX = fileURLToPath(new URL("../index.html", import.meta.url));
const lireApp = f => readFileSync(fileURLToPath(new URL(`../app/${f}`, import.meta.url)), "utf8").replace(/\r\n/g, "\n");

/* Après le script de la page, les fichiers chargés à part (app/), comme si le navigateur les avait chargés :
   fichiers : [] = la page seule (réseau coupé à la première visite) ; ["scenes"] = une invitation sans la création.
   versions : versions déclarées par les fichiers (pour simuler un fichier d'une autre version que celle attendue).
   charge : réponse du « réseau » quand la page charge un fichier qui n'est pas là (url -> "ok" | "erreur", par défaut "erreur",
   comme réseau coupé) ; session : sessionStorage partagé entre deux chargements (rechargement simulé) ;
   stockage : localStorage (vide par défaut), à préremplir ou à relire par le test ; langues : navigator.languages (langue de
   l'appareil) ; search, hash : l'adresse au chargement (?lang=, #i=…). */
export function chargerPage({ share = false, ios = false, fichiers = ["scenes", "creer"], versions = {}, charge = () => "erreur", session = new Map(), stockage = new Map(), langues = null, search = "", hash = "" } = {}){
  const html = readFileSync(INDEX, "utf8").replace(/\r\n/g, "\n");
  let src = html.slice(html.indexOf("<script>") + "<script>".length, html.lastIndexOf("</script>"));
  const fin = src.lastIndexOf("\nroute();");
  if(fin < 0) throw new Error("index.html : appel final route(); introuvable");
  src = src.slice(0, fin) + src.slice(fin + "\nroute();".length); // on ne lance pas la page : les tests appellent les écrans eux-mêmes
  const declare = (txt, nom) => versions[nom] === undefined ? txt : txt.replace(new RegExp(`oseLoaded\\("${nom}", "[0-9a-f]*"\\)`), `oseLoaded("${nom}", "${versions[nom]}")`);
  for(const f of fichiers) src += "\n" + declare(lireApp(`${f}.js`), f);
  // Feuille de la création : sa version, lue par getComputedStyle comme dans le navigateur
  const cssV = !fichiers.includes("creer") ? "" : versions.creerCss ?? (lireApp("creer.css").match(/--ose-creer-css:"([0-9a-f]*)"/) || [])[1];

  const rien = () => {};
  // Objet « attrape-tout » : toute propriété ou tout appel renvoie un autre attrape-tout
  const neutre = () => new Proxy(function(){}, {
    get: (t, k) => k === Symbol.toPrimitive ? () => "" : k === "matches" ? false : k === "length" ? 0 : k === "then" ? undefined : neutre(),
    apply: () => neutre(), construct: () => neutre(), set: () => true
  });
  const zone = () => ({ innerHTML: "", querySelector: () => neutre(), querySelectorAll: () => [] });
  const zones = { "#app": zone(), "#main": zone(), "#scene": { ...zone(), className: "" } };
  const vus = []; // sélecteurs demandés à la page, dans l'ordre (pour vérifier où va le focus)
  const demandes = []; // fichiers que la page a demandés (balises script ou link ajoutées à la tête)
  const document = {
    title: "Ose Demander", hidden: false,
    querySelector: sel => { vus.push(sel); return zones[sel] || neutre(); }, querySelectorAll: () => [],
    getElementById: id => zones["#" + id] || neutre(), body: neutre(), documentElement: neutre(),
    createElement: tag => tag === "script" || tag === "link" ? { tag, dataset: {}, remove: rien } : neutre(),
    head: { insertAdjacentHTML: rien, appendChild: el => { const u = el.src || el.href; demandes.push(u); queueMicrotask(() => charge(u) === "ok" ? el.onload?.() : el.onerror?.()); return el; } },
    addEventListener: rien, removeEventListener: rien
  };
  const location = { origin: "http://localhost:8000", pathname: "/", hash, search, hostname: "localhost", protocol: "http:", href: "http://localhost:8000/",
    rechargements: 0, reload(){ this.rechargements++; } };
  const window = { CompressionStream, addEventListener: rien, devicePixelRatio: 1, location, scrollTo: rien };
  const navigator = { userAgent: ios ? "iPhone" : "Android", platform: "", maxTouchPoints: 0, ...(share ? { share: async () => {} } : {}), ...(langues ? { languages: langues, language: langues[0] } : {}) };
  // Historique simulé : une pile d'entrées {état, ancre} ; back / go / forward sont notés (pas d'événement popstate ici)
  const ancre = u => { const s = String(u ?? ""), i = s.indexOf("#"); return i < 0 ? "" : s.slice(i); };
  const pile = [{ state: null }], deplacements = [];
  let pos = 0;
  const history = {
    get state(){ return pile[pos].state; }, get length(){ return pile.length; }, pile, deplacements,
    replaceState(s, t, u){ pile[pos] = { state: s ?? null }; if(u !== undefined) location.hash = ancre(u); },
    pushState(s, t, u){ pile.splice(pos + 1); pile.push({ state: s ?? null }); pos++; if(u !== undefined) location.hash = ancre(u); },
    go(n){ deplacements.push(n); }, back(){ deplacements.push(-1); }, forward(){ deplacements.push(1); }
  };
  const globaux = {
    window, document, navigator, location, history,
    matchMedia: () => ({ matches: false }),
    localStorage: { getItem: k => stockage.has(k) ? stockage.get(k) : null, setItem: (k, v) => stockage.set(k, String(v)), removeItem: k => stockage.delete(k) },
    requestAnimationFrame: rien, cancelAnimationFrame: rien, addEventListener: rien,
    setTimeout: () => 0, clearTimeout: rien, setInterval: () => 0, clearInterval: rien,
    innerWidth: 400, innerHeight: 800, CompressionStream, DecompressionStream, alert: rien,
    getComputedStyle: () => ({ getPropertyValue: p => p === "--ose-creer-css" ? `"${cssV}"` : "" }),
    sessionStorage: { getItem: k => session.has(k) ? session.get(k) : null, setItem: (k, v) => session.set(k, String(v)) }
  };
  const f = new Function(...Object.keys(globaux),
    src + `\nreturn { lire: nom => eval(nom), ecrire: (nom, v) => eval(nom + " = v") };`);
  const P = f(...Object.values(globaux));
  return { ...P, zones, vus, navigator, demandes, location, stockage, history };
}

/* Boutons « action principale » visibles d'un morceau de HTML : bouton principal, Oui, installation.
   Un bouton de classe « hidden » est ignoré (retirer du HTML les blocs masqués avant l'appel). */
export const principales = html => {
  return [...html.matchAll(/<(?:button|a)\b[^>]*class="((?:btn primary|yes|install)(?:\s[^"]*)?)"[^>]*>([\s\S]*?)<\/(?:button|a)>/g)]
    .filter(m => !/\bhidden\b/.test(m[1])).map(m => m[2].replace(/<[^>]+>/g, "").trim());
};
