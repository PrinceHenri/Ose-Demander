/* Banc de test d'Ose Demander — une seule commande, depuis la racine du dépôt :
     node tests/run.mjs
   Options : --graine=N (rejoue un tirage aléatoire précis), --nombre=N (invitations aléatoires, 400 par défaut).
   À faire passer avant chaque commit. Aucune dépendance : Node 18 ou plus récent. */
import assert from "node:assert/strict";
import { deflateRawSync, inflateRawSync, gzipSync } from "node:zlib";
import { readFileSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { charger } from "./charger.mjs";
import { REFERENCES } from "./references.mjs";
import * as FIGE from "./tables-figees.mjs";
import { chargerPage, principales } from "./page.mjs";

const RACINE = fileURLToPath(new URL("..", import.meta.url));
const arg = (nom, def) => { const a = process.argv.find(x => x.startsWith(`--${nom}=`)); return a ? Number(a.split("=")[1]) : def; };
const GRAINE = arg("graine", Date.now() % 1e9), NOMBRE = arg("nombre", 400);

// Trois navigateurs simulés : récent, sans CompressionStream, sans DecompressionStream (décompression de secours)
const L = charger(), Lplat = charger({ compression: false }), Lsecours = charger({ decompression: false });
const DECODEURS = [["navigateur récent", L], ["décompression de secours", Lsecours]];
// Fonction des textes de sw.js (Tx), à placer devant un morceau de sw.js évalué seul
const TX_SW = (s => s.slice(s.indexOf("let EN = null, LOC"), s.indexOf("const b64d")))(readFileSync(RACINE + "sw.js", "utf8"));

/* ---------- Mini-lanceur ---------- */
let ok = 0, ko = 0, section = "";
const echecs = [];
function titre(t){ section = t; console.log(`\n${t}`); }
async function test(nom, fn){
  try{ await fn(); ok++; }
  catch(e){ ko++; echecs.push(`${section} › ${nom}`); console.log(`  ✗ ${nom}\n    ${String(e?.message ?? e).split("\n").slice(0, 14).join("\n    ")}`); }
}
const pareil = (obtenu, attendu, quoi = "résultat") => {
  if(JSON.stringify(obtenu) !== JSON.stringify(attendu)){
    assert.deepStrictEqual(obtenu, attendu, `${quoi} différent`); // affiche le détail
    assert.fail(`${quoi} : mêmes valeurs mais ordre des champs différent`);
  }
};
const utf8 = s => new TextEncoder().encode(s);
const plat = (prefixe, obj) => prefixe + L.b64url(utf8(typeof obj === "string" ? obj : JSON.stringify(obj)));
const zip = (prefixe, obj) => prefixe + L.b64url(new Uint8Array(deflateRawSync(utf8(typeof obj === "string" ? obj : JSON.stringify(obj)))));

/* =========================================================
   1. Liens de référence figés : ils doivent toujours se relire à l'identique
   ========================================================= */
titre(`1. Liens de référence (${REFERENCES.length})`);
for(const r of REFERENCES){
  await test(r.nom, async () => {
    assert.match(r.lien, /^[zpyx]/);
    for(const [qui, X] of DECODEURS) pareil(await X.decodeData(r.lien), r.attendu, `Relecture (${qui})`);
    for(const [chemin, texte] of Object.entries(r.reveles || {})){
      const [champ, i] = chemin.split(".");
      const it = i === undefined ? r.attendu[champ] : r.attendu[champ][+i];
      assert.equal(L.unscramble(it.e), texte, `texte révélé de ${chemin}`);
    }
    // Recréer le lien à partir de l'invitation relue redonne la même invitation
    pareil(await L.decodeData(await L.encodeData(r.attendu)), r.attendu, "Ré-encodage");
  });
}
await test("Les quatre formats (z, p, y, x) et les cinq tons du Non sont couverts", () => {
  assert.deepEqual([...new Set(REFERENCES.map(r => r.lien[0]))].sort(), ["p", "x", "y", "z"]);
  const tons = new Set(REFERENCES.map(r => r.attendu.tn || "taquin"));
  for(const t of FIGE.NO_TONES.map(t => t.id)) assert.ok(tons.has(t), `ton ${t} absent des références`);
  for(const k of ["p", "sl", "l", "rv", "ix"]) assert.ok(REFERENCES.some(r => r.attendu[k]), `aucune référence avec « ${k} »`);
  for(const f of ["p", "y"]) assert.ok(REFERENCES.some(r => r.attendu.ix && r.lien[0] === f), `aucune introduction au format ${f}`);
  for(const f of ["p", "y", "z"]) assert.ok(REFERENCES.some(r => r.attendu.rv && r.lien[0] === f), `aucun lien de rappel au format ${f}`);
});

/* =========================================================
   2. Invitations aléatoires : encodage puis décodage = invitation validée d'origine
   ========================================================= */
titre(`2. Invitations aléatoires (${NOMBRE}, graine ${GRAINE})`);
function aleatoire(graine){ let a = graine >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const rnd = aleatoire(GRAINE);
const ent = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const pile = p => rnd() < p;
const un = arr => arr[ent(0, arr.length - 1)];
const MORCEAUX = [..."abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789", ..."éèêàçùôîïÉÇ", " ", " ", " ", ..."'?!.,-:()&<>\"/", "💛", "🎉", "œ", "€"];
function texte(max, vide = 0.2){
  if(pile(vide)) return "";
  const n = ent(1, max); let s = un([..."ABCDEFGHIJKLMNOPQRSTUVWXYZÉÇ"]);
  while(s.length < n){ const m = un(MORCEAUX); if(s.length + m.length > n) break; s += m; }
  return s;
}
const PHRASES = Object.values(FIGE.LINK_PHRASES);
const deux = n => String(n).padStart(2, "0");
const heure = () => `${deux(ent(0, 23))}:${deux(un([0, 0, 15, 30, 45, ent(0, 59)]))}`;
const jour = (de = 2026, a = 2030) => `${ent(de, a)}-${deux(ent(1, 12))}-${deux(ent(1, 28))}`;
const moment = () => `${jour()}T${heure()}`;
function element(max){
  const v = un(["v", "s", "r"]);
  if(v === "v"){ const x = texte(max); return x ? { v, x } : undefined; }
  if(v === "s") return { v, h: texte(100, 0.5) || undefined };
  return { v, h: texte(100, 0.5) || undefined, at: moment(), e: L.scramble(texte(max, 0)) };
}
function invitation(){
  const o = un(Object.keys(L.OCC));
  const d = { f: texte(30, 0), t: texte(30, 0), o, th: un(L.THEMES).id, q: pile(.5) ? un(PHRASES.slice(0, 17)) : texte(80, 0),
    n: un(L.NO_MODES).id, c: un(L.CHANNELS).id };
  if(o === "libre") d.of = texte(40);
  if(pile(.7)) d.tn = un(L.NO_TONES).id;
  if(pile(.3)) d.an = un(["n", "d", "0"]);
  if(pile(.3)) d.ac = un(L.ACCENTS).id;
  if(pile(.4)) d.em = un(L.EMOJIS);
  if(pile(.3)) d.sg = texte(30, 0);
  if(pile(.2)) d.so = 0;
  if(d.c === "wa" || d.c === "sms") d.ci = un(["06 00 00 00 ", "+33 6 00 00 00 ", "06.00.00.00."]) + deux(ent(0, 99));
  else if(d.c !== "any") d.ci = un(["", "@"]) + "exemple." + ent(1, 999);
  if(pile(.6)){ d.m = pile(.5) ? un(PHRASES.slice(17)) : texte(300, 0); if(pile(.3)) d.mh = 1; }
  if(pile(.35)){
    d.p = Array.from({ length: ent(1, 6) }, () => {
      const v = un(["v", "s", "r"]), h = heure();
      if(v === "s") return { h, v, i: texte(100, .5) || undefined };
      if(v === "r") return { h, v, i: texte(100, .5) || undefined, at: moment(), e: L.scramble(JSON.stringify({ a: texte(80, 0), l: texte(120) })) };
      return { h, v, a: texte(80, .1), l: texte(120, .4) || undefined };
    });
    if(pile(.5)) d.en = heure(); if(pile(.5)) d.me = texte(100, 0); if(pile(.5)) d.br = texte(100, 0);
  } else {
    d.a = element(120); const l = element(120); if(l) d.l = l; if(pile(.4)) d.dt = texte(200, 0);
  }
  if(pile(.3)) d.sl = Array.from({ length: ent(2, 3) }, () => [jour(), heure()]);
  else { d.d = pile(.05) ? jour(2025, 2025) : jour(); d.h = heure(); } // 2025 : hors plage du format compact
  if(pile(.1)) d.rv = 1; // ouverture depuis le rappel d'agenda
  if(pile(.4)) d.ix = +un(Object.keys(FIGE.LINK_INTRO)); // introduction scénarisée
  return JSON.parse(JSON.stringify(d)); // comme le navigateur : les champs « undefined » disparaissent
}
let compact = 0, ancien = 0, tropLong = 0;
for(let k = 0; k < NOMBRE; k++){
  const d = invitation(), attendu = L.sanitize(d);
  await test(`Invitation n° ${k + 1}`, async () => {
    pareil(L.sanitize(JSON.parse(JSON.stringify(attendu))), attendu, "Validation répétée (sanitize doit être stable)");
    const avant2026 = (attendu.d || "").startsWith("2025");
    for(const [qui, E] of [["compressé", L], ["non compressé", Lplat]]){
      const lien = await E.encodeData(d);
      if(lien.length > L.MAX_LINK){ tropLong++; assert.fail(`lien ${qui} de ${lien.length} caractères (> ${L.MAX_LINK}) : il ne s'ouvrirait pas\n${JSON.stringify(d)}`); }
      const attenduPrefixe = avant2026 ? (qui === "compressé" ? /^[zp]/ : /^p/) : (qui === "compressé" ? /^[yx]/ : /^x/);
      assert.match(lien, attenduPrefixe, `préfixe inattendu (${qui})`);
      lien[0] === "y" || lien[0] === "x" ? compact++ : ancien++;
      for(const [qui2, X] of DECODEURS) pareil(await X.decodeData(lien), attendu, `Relecture ${qui} (${qui2})`);
    }
  });
}
console.log(`  ${compact} liens au format compact, ${ancien} à l'ancien format`);

await test("Décompression de secours = décompression du navigateur (blocs stockés, codes fixes et dynamiques)", async () => {
  for(let k = 0; k < 120; k++){
    let s = ""; const n = ent(0, 19000);
    while(s.length < n) s += pile(.5) ? texte(40, 0) : s.slice(ent(0, Math.max(0, s.length - 1)), ent(0, s.length)); // répétitions lointaines
    const brut = utf8(s.slice(0, n)).slice(0, L.MAX_DATA);
    for(const level of [0, 1, 6, 9]){
      const z = new Uint8Array(deflateRawSync(brut, { level }));
      assert.deepEqual(Lsecours.inflate(z, L.MAX_DATA), brut, `niveau ${level}, ${brut.length} octets`);
    }
  }
});

/* =========================================================
   3. Liens trafiqués : refusés (« Ce lien est incomplet »), jamais de plantage
   ========================================================= */
titre("3. Liens trafiqués");
const BASE = { f: "Alex", t: "Sam", q: 1, a: [], w: 440000 }; // compact minimal valide
const BASE_ANCIEN = { f: "Alex", t: "Sam", o: "date", th: "amour", q: "Ça te dit un rendez-vous avec moi ?", n: "fuit", c: "any", a: { v: "s" }, d: "2026-11-14", h: "20:00" };
await test("Les liens de base (avant trafic) sont acceptés", async () => {
  for(const [, X] of DECODEURS){ await X.decodeData(plat("x", BASE)); await X.decodeData(plat("p", BASE_ANCIEN)); await X.decodeData(zip("y", BASE)); }
});
const sans = (o, ...k) => { const c = { ...o }; k.forEach(x => delete c[x]); return c; };
const P = { h: "10:00", v: "s" };
const TRAFIQUES = [
  // Forme du lien
  ["Lien vide", ""],
  ["Préfixe inconnu", plat("q", BASE)],
  ["Préfixe seul", "y"],
  ["Caractères interdits", "y" + "abc$%^"],
  ["Lien trop long", "x" + "A".repeat(8001)],
  ["Base64 valide mais octets au hasard (y)", "y" + L.b64url(Uint8Array.from({ length: 64 }, (_, i) => (i * 97 + 13) & 255))],
  ["Base64 valide mais octets au hasard (z)", "z" + L.b64url(Uint8Array.from({ length: 64 }, (_, i) => (i * 31 + 7) & 255))],
  ["Pas du JSON (x)", plat("x", "bonjour")],
  ["JSON tableau", plat("x", "[1,2]")],
  ["JSON null", plat("p", "null")],
  ["JSON nombre", plat("p", "42")],
  ["Bombe de décompression (y)", zip("y", { ...BASE, s: "a".repeat(30000) })],
  ["Bombe de décompression (z)", zip("z", { ...BASE_ANCIEN, m: "a".repeat(30000) })],
  // Format compact : strict
  ["Clé inconnue", plat("x", { ...BASE, zz: 1 })],
  ["Clé __proto__", plat("x", "{\"__proto__\":{\"f\":\"x\"}," + JSON.stringify(BASE).slice(1))],
  ["Prénom qui n'est pas un texte", plat("x", { ...BASE, f: 5 })],
  ["Prénom vide", plat("x", { ...BASE, f: "  " })],
  ["Destinataire manquant", plat("x", sans(BASE, "t"))],
  ["Code de question inconnu", plat("x", { ...BASE, q: 999 })],
  ["Code de question non entier", plat("x", { ...BASE, q: 1.5 })],
  ["Code d'occasion inconnu", plat("x", { ...BASE, o: 99 })],
  ["Occasion en texte au lieu d'un code", plat("x", { ...BASE, o: "date" })],
  ["Code de thème inconnu", plat("x", { ...BASE, T: 99 })],
  ["Code de Non inconnu", plat("x", { ...BASE, n: 0 })],
  ["Code de ton inconnu", plat("x", { ...BASE, N: 9 })],
  ["Ton en texte au lieu d'un code", plat("x", { ...BASE, N: "drole" })],
  ["Code d'accent inconnu", plat("x", { ...BASE, C: 42 })],
  ["Code d'emoji inconnu", plat("x", { ...BASE, E: 99 })],
  ["Occasion libre (F) sans l'occasion « libre »", plat("x", { ...BASE, F: "Fête" })],
  ["Message caché (H) sans message", plat("x", { ...BASE, H: 1 })],
  ["H différent de 1", plat("x", { ...BASE, m: "Salut", H: 2 })],
  ["Son (S) différent de 0", plat("x", { ...BASE, S: 1 })],
  ["Canal sans identifiant", plat("x", { ...BASE, c: 2 })],
  ["Identifiant sans canal", plat("x", { ...BASE, i: "06 00 00 00 00" })],
  ["Élément « a » manquant (sans programme)", plat("x", sans(BASE, "a"))],
  ["Élément à 2 cases", plat("x", { ...BASE, a: ["x", "y"] })],
  ["Élément à 4 cases", plat("x", { ...BASE, a: ["x", 1, "y", "z"] })],
  ["Élément révélé avec date négative", plat("x", { ...BASE, l: ["x", -5, "abc"] })],
  ["Programme et élément « a » ensemble", plat("x", { ...BASE, p: [["10:00", 1]] })],
  ["Programme vide", plat("x", { ...sans(BASE, "a"), p: [] })],
  ["Programme de 7 étapes", plat("x", { ...sans(BASE, "a"), p: Array(7).fill(["10:00", 1]) })],
  ["Étape de type inconnu", plat("x", { ...sans(BASE, "a"), p: [["10:00", 7]] })],
  ["Étape révélée incomplète", plat("x", { ...sans(BASE, "a"), p: [["10:00", 2, "i", 5]] })],
  ["Étape surprise trop longue", plat("x", { ...sans(BASE, "a"), p: [["10:00", 1, "i", "x"]] })],
  ["Heure de fin hors journée", plat("x", { ...sans(BASE, "a"), p: [["10:00", 1]], e: 1440 })],
  ["Heure de fin sans programme", plat("x", { ...BASE, e: 60 })],
  ["Date (w) manquante", plat("x", sans(BASE, "w"))],
  ["Date négative", plat("x", { ...BASE, w: -1 })],
  ["Date non entière", plat("x", { ...BASE, w: 1.5 })],
  ["Date au-delà de la limite", plat("x", { ...BASE, w: L.LINK_TMAX + 1 })],
  ["Date en texte", plat("x", { ...BASE, w: "2026-11-14" })],
  ["Créneaux et date ensemble", plat("x", { ...BASE, L: [1, 2] })],
  ["Un seul créneau", plat("x", { ...sans(BASE, "w"), L: [1] })],
  ["Quatre créneaux", plat("x", { ...sans(BASE, "w"), L: [1, 2, 3, 4] })],
  ["Compact trafiqué puis compressé (y)", zip("y", { ...BASE, o: 99 })],
  // Indicateur « ouverture pour la révélation » : seule la valeur 1 est acceptée
  ["Rappel : R = 2", plat("x", { ...BASE, R: 2 })],
  ["Rappel : R = 0", plat("x", { ...BASE, R: 0 })],
  ["Rappel : R en texte", plat("x", { ...BASE, R: "1" })],
  ["Rappel : R = true", plat("x", { ...BASE, R: true })],
  ["Rappel : R = null", plat("x", { ...BASE, R: null })],
  ["Rappel : R = [1]", plat("x", { ...BASE, R: [1] })],
  ["Rappel : rv (nom de l'ancien format) dans un lien compact", plat("x", { ...BASE, rv: 1 })],
  ["Rappel : R = 2, compressé (y)", zip("y", { ...BASE, R: 2 })],
  // Introduction : seulement un code connu de LINK_INTRO
  ["Code d'introduction inconnu", plat("x", { ...BASE, I: 999 })],
  ["Code d'introduction 0", plat("x", { ...BASE, I: 0 })],
  ["Code d'introduction non entier", plat("x", { ...BASE, I: 1.5 })],
  ["Introduction en texte au lieu d'un code", plat("x", { ...BASE, I: "1" })],
  ["Introduction : textes écrits dans le lien", plat("x", { ...BASE, I: ["Salut…", "C'est moi."] })],
  ["Introduction : ix (nom de l'ancien format) dans un lien compact", plat("x", { ...BASE, ix: 1 })],
  ["Code d'introduction inconnu, compressé (y)", zip("y", { ...BASE, I: 999 })],
  // Ancien format : champs indispensables
  ["Ancien : prénom manquant", plat("p", sans(BASE_ANCIEN, "f"))],
  ["Ancien : question manquante", plat("p", sans(BASE_ANCIEN, "q"))],
  ["Ancien : question qui n'est pas un texte", plat("p", { ...BASE_ANCIEN, q: 1 })],
  ["Ancien : date au mauvais format", plat("p", { ...BASE_ANCIEN, d: "14/11/2026" })],
  ["Ancien : heure au mauvais format", plat("p", { ...BASE_ANCIEN, h: "20h" })],
  ["Ancien : date manquante", plat("p", sans(BASE_ANCIEN, "d"))],
  ["Ancien : programme vide", plat("p", { ...sans(BASE_ANCIEN, "a"), p: [] })],
  ["Ancien : programme sans étape valable", plat("p", { ...sans(BASE_ANCIEN, "a"), p: [null, 3, "x"] })],
  ["Ancien : un seul créneau et pas de date", plat("p", { ...sans(BASE_ANCIEN, "d", "h"), sl: [["2026-11-14", "20:00"]] })],
  ["Ancien : tableau au lieu d'un objet", plat("p", [BASE_ANCIEN])],
  ["Ancien trafiqué puis compressé (z)", zip("z", sans(BASE_ANCIEN, "t"))]
];
// Liens de référence coupés (copie incomplète)
for(const r of REFERENCES.slice(0, 6)) for(const fin of [Math.floor(r.lien.length / 2), r.lien.length - 3])
  TRAFIQUES.push([`Coupé à ${fin}/${r.lien.length} : ${r.nom.slice(0, 40)}…`, r.lien.slice(0, fin)]);
for(const [nom, lien] of TRAFIQUES){
  await test(nom, async () => {
    for(const [qui, X] of DECODEURS){
      let lu; try{ lu = await X.decodeData(lien); }catch(e){ continue; }
      assert.fail(`accepté (${qui}) alors qu'il devait être refusé : ${JSON.stringify(lu).slice(0, 200)}`);
    }
  });
}
console.log(`  ${TRAFIQUES.length} liens trafiqués essayés`);

/* Ancien format : les valeurs inconnues ou invalides sont nettoyées (champ ignoré ou valeur par défaut) */
titre("3 bis. Ancien format : valeurs nettoyées");
const NETTOYES = [
  ["Champs inconnus ignorés", { ...BASE_ANCIEN, zz: 1, script: "<script>" }, BASE_ANCIEN],
  ["Prénom tronqué à 30 caractères, espaces retirés", { ...BASE_ANCIEN, f: "  " + "A".repeat(50) }, { ...BASE_ANCIEN, f: "A".repeat(28) }],
  ["Numéro invalide : canal remis à « Peu importe »", { ...BASE_ANCIEN, c: "wa", ci: "pas un numéro" }, BASE_ANCIEN],
  ["Listes fermées : valeurs inconnues ignorées ou par défaut",
    { ...BASE_ANCIEN, o: "inconnue", th: "rouge", n: "explose", tn: "méchant", an: "x", ac: "rouge", em: "🐍", c: "telegram" },
    { ...BASE_ANCIEN, o: "juste", th: "base" }],
  ["Ton « taquin » jamais conservé (valeur par défaut)", { ...BASE_ANCIEN, tn: "taquin" }, BASE_ANCIEN],
  ["Révélation sans date valable : devient une surprise", { ...BASE_ANCIEN, l: { v: "r", h: "Indice", at: "demain", e: "abc" } }, { ...BASE_ANCIEN, l: { v: "s", h: "Indice" } }],
  ["Révélation au texte brouillé invalide : devient une surprise", { ...BASE_ANCIEN, l: { v: "r", at: "2026-11-14T10:00", e: "a b" } }, { ...BASE_ANCIEN, l: { v: "s", h: "" } }],
  ["Un seul créneau valable : la date simple est gardée", { ...BASE_ANCIEN, sl: [["2026-11-14", "20:00"], ["mauvais", "20:00"]] }, BASE_ANCIEN],
  ["Indicateur de rappel invalide (rv ≠ 1) : lien normal", { ...BASE_ANCIEN, rv: 2 }, BASE_ANCIEN],
  ["Indicateur de rappel en texte : lien normal", { ...BASE_ANCIEN, rv: "1" }, BASE_ANCIEN],
  ["Indicateur de rappel à true : lien normal", { ...BASE_ANCIEN, rv: true }, BASE_ANCIEN],
  ["Indicateur au nom du format compact (R) dans l'ancien format : ignoré", { ...BASE_ANCIEN, R: 1 }, BASE_ANCIEN],
  ["Code d'introduction inconnu : directement la question", { ...BASE_ANCIEN, ix: 999 }, BASE_ANCIEN],
  ["Introduction en texte : ignorée", { ...BASE_ANCIEN, ix: "1" }, BASE_ANCIEN],
  ["Introduction écrite en toutes lettres : ignorée", { ...BASE_ANCIEN, ix: ["Salut…", "C'est moi."] }, BASE_ANCIEN],
  ["Introduction au nom du format compact (I) dans l'ancien format : ignorée", { ...BASE_ANCIEN, I: 1 }, BASE_ANCIEN]
];
const normal = d => { const x = { f: d.f, t: d.t, q: d.q, o: d.o, th: d.th, n: d.n, an: "n", c: "any", a: d.a.h !== undefined ? d.a : { v: "s", h: "" } }; if(d.l) x.l = d.l; x.d = d.d; x.h = d.h; return x; };
for(const [nom, entree, sortie] of NETTOYES){
  await test(nom, async () => {
    for(const [qui, X] of DECODEURS) pareil(await X.decodeData(plat("p", entree)), normal(sortie), `Relecture (${qui})`);
  });
}

/* =========================================================
   4. Tables de codes : aucun code existant ne change de texte
   ========================================================= */
titre("4. Tables de codes");
await test("Le script complet de la page se lit sans erreur (syntaxe, noms déclarés deux fois)", () => {
  const html = readFileSync(RACINE + "index.html", "utf8");
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  assert.ok(scripts.length >= 1, "aucun script dans index.html");
  for(const s of scripts) new Function(s); // lève une erreur si le script ne peut pas être lu par le navigateur
});
const TABLES = [
  ["LINK_PHRASES", "questions et messages"], ["LINK_OCC", "occasions"], ["LINK_TH", "thèmes"], ["LINK_NO", "comportements du Non"],
  ["LINK_TONE", "tons du Non"], ["LINK_CH", "canaux"], ["LINK_AN", "animations"], ["LINK_AC", "accents"], ["LINK_EM", "emojis"]
];
for(const [nom, quoi] of TABLES){
  await test(`${nom} (${quoi}) : codes existants inchangés, pas de doublon`, () => {
    const fige = FIGE[nom], actuel = L[nom];
    for(const [code, val] of Object.entries(fige))
      assert.equal(actuel[code], val, `le code ${code} de ${nom} a changé ou disparu (attendu ${JSON.stringify(val)})`);
    for(const code of Object.keys(actuel)) assert.match(code, /^[1-9]\d*$/, `code ${code} invalide`);
    const vals = Object.values(actuel);
    assert.equal(new Set(vals).size, vals.length, `valeur en double dans ${nom}`);
  });
}
await test("LINK_INTRO (introductions) : les deux cartes de chaque code inchangées, pas de doublon", () => {
  for(const [code, cartes] of Object.entries(FIGE.LINK_INTRO))
    assert.deepEqual(L.LINK_INTRO[code], cartes, `les cartes du code ${code} ont changé ou disparu`);
  for(const [code, cartes] of Object.entries(L.LINK_INTRO)){
    assert.match(code, /^[1-9]\d*$/, `code ${code} invalide`);
    assert.ok(Array.isArray(cartes) && cartes.length >= 1 && cartes.length <= 3 && cartes.every(c => typeof c === "string" && c.trim()), `code ${code} : 1 à 3 cartes de texte`);
  }
  const vals = Object.values(L.LINK_INTRO).map(c => JSON.stringify(c));
  assert.equal(new Set(vals).size, vals.length, "introduction en double");
});
await test("LINK_KEYS : aucune clé retirée, pas de doublon ; origine des dates inchangée", () => {
  for(const k of FIGE.LINK_KEYS) assert.ok(L.LINK_KEYS.includes(k), `clé ${k} retirée`);
  assert.equal(new Set(L.LINK_KEYS).size, L.LINK_KEYS.length);
  assert.equal(L.LINK_T0, FIGE.LINK_T0);
});
await test("Textes des tons du Non inchangés", () => {
  for(const t of FIGE.NO_TONES){
    const a = L.NO_TONES.find(x => x.id === t.id);
    assert.ok(a, `ton ${t.id} supprimé`);
    pareil(a, t, `Textes du ton ${t.id}`);
  }
  assert.equal(L.NO_TONES[0].id, "taquin", "taquin doit rester le ton par défaut (premier de la liste)");
});
const memes = (codes, ids, quoi) => {
  const c = Object.values(codes);
  for(const id of ids) assert.ok(c.includes(id), `${quoi} « ${id} » sans code : ses liens resteraient à l'ancien format`);
  for(const v of c) assert.ok(ids.includes(v), `code vers ${quoi} « ${v} » inexistant(e) : les anciens liens ne s'ouvriraient plus`);
};
await test("Chaque code correspond à une valeur existante, et chaque valeur a un code", () => {
  memes(L.LINK_OCC, Object.keys(L.OCC), "occasion");
  memes(L.LINK_TH, L.THEMES.map(t => t.id), "thème");
  memes(L.LINK_NO, L.NO_MODES.map(m => m.id), "Non");
  memes(L.LINK_TONE, L.NO_TONES.map(t => t.id), "ton");
  memes(L.LINK_CH, L.CHANNELS.map(c => c.id), "canal");
  memes(L.LINK_AC, L.ACCENTS.map(a => a.id), "accent");
  memes(L.LINK_EM, L.EMOJIS, "emoji");
  memes(L.LINK_AN, ["n", "d", "0"], "animation");
});
await test("Questions des occasions et textes des modèles présents dans LINK_PHRASES (liens courts)", () => {
  const ph = Object.values(L.LINK_PHRASES);
  for(const o of Object.values(L.OCC)) assert.ok(ph.includes(o.q), `question de l'occasion ${o.id} sans code`);
  const html = readFileSync(RACINE + "app/creer.js", "utf8"); // les modèles sont dans le code de la création
  const bloc = html.slice(html.indexOf("const TEMPLATES = ["), html.indexOf("];", html.indexOf("const TEMPLATES = [")));
  const textes = [...bloc.matchAll(/\b(?:q|msg):"([^"]*)"/g)].map(m => m[1]);
  assert.ok(textes.length >= 10, "modèles introuvables dans app/creer.js");
  for(const t of textes) assert.ok(ph.includes(t), `texte de modèle sans code : ${t}`);
});

/* =========================================================
   5. Aucune donnée personnelle ni aucun secret
   ========================================================= */
titre("5. Données personnelles et secrets");
const SECRETS = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, "clé privée"],
  [/\bgh[pousr]_[A-Za-z0-9]{30,}/, "jeton GitHub"],
  [/\bgithub_pat_[A-Za-z0-9_]{20,}/, "jeton GitHub"],
  [/\bAKIA[0-9A-Z]{16}\b/, "clé AWS"],
  [/\bAIza[0-9A-Za-z_-]{35}\b/, "clé Google"],
  [/\bsk-(?:ant-)?[A-Za-z0-9_-]{24,}/, "clé d'API"],
  [/\bxox[baprs]-[A-Za-z0-9-]{10,}/, "jeton Slack"],
  [/(?:password|passwd|mot_de_passe|api[_-]?key|secret|token)\s*[:=]\s*["'][^"'\s]{8,}["']/i, "mot de passe ou clé en clair"]
];
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
const TELEPHONE = /(?:\+33\s?|\b0)[1-9](?:[\s.-]?\d{2}){4}\b/g;
const telFictif = t => /^(?:33|0)[67]0000000\d$/.test(t.replace(/\D/g, "")); // 06 00 00 00 0x
const fichiersTests = readdirSync(fileURLToPath(new URL(".", import.meta.url))).map(f => "tests/" + f);
let suivis = [];
try{ suivis = execFileSync("git", ["ls-files"], { cwd: RACINE, encoding: "utf8" }).split("\n").filter(Boolean); }catch(e){ console.log("  (git introuvable : seuls les fichiers de test sont vérifiés pour les secrets)"); }
const TEXTE = /\.(?:html|js|mjs|json|md|txt|webmanifest|css|svg)$|^CNAME$/;
await test("Aucun secret dans les fichiers du dépôt et des tests", () => {
  for(const f of new Set([...suivis.filter(f => TEXTE.test(f)), ...fichiersTests])){
    const txt = readFileSync(RACINE + f, "utf8");
    for(const [re, quoi] of SECRETS){ const m = txt.match(re); assert.ok(!m, `${quoi} possible dans ${f} : ${m?.[0].slice(0, 12)}…`); }
  }
});
await test("Aucune adresse e-mail ni vrai numéro de téléphone dans les tests (liens décodés compris)", async () => {
  const decodes = [];
  for(const r of REFERENCES){ const d = await L.decodeData(r.lien); decodes.push(JSON.stringify(d), ...Object.values(r.reveles || {})); }
  const sources = [...fichiersTests.map(f => [f, readFileSync(RACINE + f, "utf8")]), ["liens de référence décodés", decodes.join("\n")]];
  for(const [f, txt] of sources){
    const mails = txt.match(EMAIL) || [];
    assert.deepEqual(mails, [], `adresse e-mail dans ${f}`);
    const tels = (txt.match(TELEPHONE) || []).filter(t => !telFictif(t));
    assert.deepEqual(tels, [], `numéro de téléphone non fictif dans ${f} (utiliser 06 00 00 00 0x)`);
  }
});

/* =========================================================
   6. Rappel d'agenda : lien allégé et révélations
   ========================================================= */
titre("6. Rappel d'agenda");
// Texte JSON réellement contenu dans un lien (après décompression), pour y chercher l'identifiant du créateur
const contenuBrut = lien => { const b = L.unb64url(lien.slice(1)); return Buffer.from(lien[0] === "y" || lien[0] === "z" ? inflateRawSync(b) : b).toString("utf8"); };
const ID_CREATEUR = ["06 00 00 00 07", "+33 6 00 00 00 08", "@exemple_createur", "exemple.createur"];
await test("Lien de rappel : jamais d'identifiant du créateur, quel que soit le canal (y, x, z, p)", async () => {
  for(const ch of L.CHANNELS.filter(c => c.id !== "any")) for(const id of ID_CREATEUR){
    if((ch.id === "wa" || ch.id === "sms") !== /\d{2} \d{2}/.test(id)) continue; // numéro pour WhatsApp/SMS, nom d'utilisateur sinon
    const d = L.sanitize({ ...BASE_ANCIEN, c: ch.id, ci: id, l: { v: "r", at: "2026-11-14T18:00", e: L.scramble("Lieu de l'Exemple") } });
    assert.equal(d.ci, id, "l'invitation de départ doit contenir l'identifiant");
    for(const date of ["2026-11-14", "2025-11-14"]) for(const [, E] of [["compressé", L], ["non compressé", Lplat]]){
      const lien = await E.encodeData(L.reminderData({ ...d, d: date }, null));
      assert.ok(!contenuBrut(lien).includes(id), `identifiant « ${id} » présent dans le lien ${lien[0]}`);
      const lu = await L.decodeData(lien);
      assert.equal(lu.c, "any"); assert.equal(lu.ci, undefined); assert.equal(lu.rv, 1);
    }
  }
});
await test(`Lien de rappel : ${Math.min(NOMBRE, 400)} invitations aléatoires, tout ce qui sert à la révélation est gardé`, async () => {
  for(let k = 0; k < Math.min(NOMBRE, 400); k++){
    const d = L.sanitize(invitation()), slot = d.sl ? ent(0, d.sl.length - 1) : null;
    const r = L.reminderData(d, slot);
    // Attendu : la même invitation, sans canal ni identifiant, avec le créneau choisi, et l'indicateur
    const attendu = { ...d, c: "any", rv: 1 }; delete attendu.ci;
    if(d.sl){ delete attendu.sl; attendu.d = d.sl[slot][0]; attendu.h = d.sl[slot][1]; }
    pareil(JSON.parse(JSON.stringify(r)), L.sanitize(JSON.parse(JSON.stringify(attendu))), `Rappel de l'invitation ${k + 1}`);
    for(const [kk] of L.revealKeys(d)) assert.ok(L.revealKeys(r).some(([x]) => x === kk), `révélation ${kk} perdue`);
    const lien = await L.encodeData(r);
    if(d.ci) assert.ok(!contenuBrut(lien).includes(d.ci), `identifiant du créateur dans le lien de rappel ${k + 1}`);
    pareil(await Lsecours.decodeData(lien), r, `Relecture du rappel ${k + 1}`);
    pareil(L.reminderData(r, null), r, "Un rappel de rappel doit être identique");
  }
});
// Plan de révélation : waiting (cadenas + compte à rebours), staged (mise en scène), shown (affichage direct)
const H = 3600e3, AT = "2026-11-14T18:00", T = new Date(AT).getTime();
const avecRev = (extra = {}) => L.sanitize({ ...BASE_ANCIEN, a: { v: "r", at: AT, e: L.scramble("Dîner") }, l: { v: "r", at: "2026-11-14T19:00", e: L.scramble("Ici") }, ...extra });
const PLANS = [
  ["Lien normal, avant l'heure : cadenas et compte à rebours", avecRev(), T - H, "n", { shown: [], staged: [], waiting: ["a", "l"] }],
  ["Rappel, avant l'heure : cadenas et compte à rebours", avecRev({ rv: 1 }), T - 60e3, "n", { shown: [], staged: [], waiting: ["a", "l"] }],
  ["Rappel, heure atteinte pile : mise en scène", avecRev({ rv: 1 }), T, "n", { shown: [], staged: ["a"], waiting: ["l"] }],
  ["Rappel, après l'heure : mise en scène de chaque surprise, dans l'ordre", avecRev({ rv: 1 }), T + 2 * H, "n", { shown: [], staged: ["a", "l"], waiting: [] }],
  ["Rappel, trois jours après : mise en scène quand même", avecRev({ rv: 1 }), T + 72 * H, "n", { shown: [], staged: ["a", "l"], waiting: [] }],
  ["Lien normal, révélée depuis moins de 24 h : mise en scène", avecRev(), T + 23 * H, "n", { shown: [], staged: ["a", "l"], waiting: [] }],
  ["Lien normal, 24 h pile pour l'une, moins pour l'autre", avecRev(), T + 24 * H, "n", { shown: ["a"], staged: ["l"], waiting: [] }],
  ["Lien normal, révélée depuis plus de 24 h : affichage direct", avecRev(), T + 30 * H, "n", { shown: ["a", "l"], staged: [], waiting: [] }],
  ["Animation douce : mise en scène gardée (en plus discret)", avecRev({ rv: 1 }), T + H / 2, "d", { shown: [], staged: ["a"], waiting: ["l"] }],
  ["Animations coupées : affichage direct, même depuis le rappel", avecRev({ rv: 1 }), T + 2 * H, "0", { shown: ["a", "l"], staged: [], waiting: [] }],
  ["Animations coupées, avant l'heure : compte à rebours", avecRev(), T - H, "0", { shown: [], staged: [], waiting: ["a", "l"] }],
  ["Visible ou surprise simple : jamais de mise en scène", L.sanitize({ ...BASE_ANCIEN, a: { v: "v", x: "Dîner" }, l: { v: "s", h: "Indice" }, rv: 1 }), T, "n", { shown: [], staged: [], waiting: [] }],
  ["Programme : seules les étapes révélées, dans l'ordre", L.sanitize({ ...sans(BASE_ANCIEN, "a"), rv: 1, p: [
      { h: "10:00", v: "r", at: "2026-11-14T20:00", e: L.scramble("{}") }, { h: "12:00", v: "v", a: "Déjeuner" },
      { h: "14:00", v: "r", at: AT, e: L.scramble("{}") }, { h: "16:00", v: "s" }, { h: "18:00", v: "r", at: "2026-11-14T08:00", e: L.scramble("{}") } ] }),
    T + H, "n", { shown: [], staged: ["p2", "p4"], waiting: ["p0"] }]
];
for(const [nom, d, now, anim, attendu] of PLANS) await test(nom, () => pareil(L.revealPlan(d, now, anim), attendu, "Plan de révélation"));
await test("Le délai de 24 h vaut bien 24 heures", () => assert.equal(L.REVEAL_FRESH, 24 * H));

// Événements « Ta surprise de … se révèle 🔓 » : un par révélation encore à venir
const ENC = s => L.scramble(JSON.stringify({ a: s, l: "Lieu de l'Exemple" }));
const TROIS = L.sanitize({ ...sans(BASE_ANCIEN, "a"), c: "wa", ci: "06 00 00 00 07", p: [
  { h: "10:00", v: "r", i: "Prévois un pull", at: "2026-11-14T08:00", e: ENC("Balade") },
  { h: "12:00", v: "v", a: "Déjeuner" },
  { h: "14:00", v: "r", at: "2026-11-14T13:30", e: ENC("Musée") },
  { h: "18:00", v: "r", i: "Ça brille", at: "2026-11-14T17:45", e: ENC("Concert") } ] });
const LIEN_RAPPEL = "https://osedemander.fr/#i=" + await L.encodeData(L.reminderData(TROIS, null));
const heureLocale = at => new Date(at).getTime();
await test("Rappels de révélation : un événement par révélation à venir, à l'heure exacte, deux alertes", () => {
  const evs = L.revealEvents(TROIS, heureLocale("2026-11-14T09:00"), LIEN_RAPPEL);
  assert.deepEqual(evs.map(e => e.key), ["p2", "p3"], "seules les révélations encore à venir, dans l'ordre");
  for(const [ev, at] of [[evs[0], "2026-11-14T13:30"], [evs[1], "2026-11-14T17:45"]]){
    assert.equal(ev.title, "Ta surprise de Alex se révèle 🔓");
    assert.equal(ev.start.getTime(), heureLocale(at), "début à l'heure exacte de la révélation");
    assert.equal(ev.end - ev.start, L.REVEAL_EVENT_MIN * 60e3);
    assert.deepEqual([...ev.alarms], [10, 0], "alertes : 10 minutes avant et à l'heure exacte");
    assert.ok(ev.desc.includes(LIEN_RAPPEL), "lien de rappel dans la description");
    assert.equal(ev.url, LIEN_RAPPEL);
  }
  assert.ok(evs[1].desc.startsWith("Indice : Ça brille"), "l'indice (déjà visible sur la carte) est repris");
  assert.ok(!evs[0].desc.includes("Indice"), "pas d'indice inventé");
});
await test("Rappels de révélation : toutes avant la première, aucune après la dernière, rien sans révélation", () => {
  assert.deepEqual(L.revealEvents(TROIS, heureLocale("2026-11-14T07:00"), LIEN_RAPPEL).map(e => e.key), ["p0", "p2", "p3"]);
  assert.deepEqual(L.revealEvents(TROIS, heureLocale("2026-11-14T17:45"), LIEN_RAPPEL), [], "à l'heure pile, la révélation n'est plus « à venir »");
  assert.deepEqual(L.revealEvents(L.sanitize({ ...BASE_ANCIEN, a: { v: "v", x: "Dîner" }, l: { v: "s", h: "Indice" } }), 0, LIEN_RAPPEL), []);
  const simple = L.sanitize({ ...BASE_ANCIEN, a: { v: "r", h: "Devine", at: AT, e: L.scramble("Dîner") }, l: { v: "r", at: "2026-11-14T19:00", e: L.scramble("Ici") } });
  assert.deepEqual(L.revealEvents(simple, T - H, LIEN_RAPPEL).map(e => e.key), ["a", "l"]);
});
await test("Rappels de révélation : jamais l'identifiant ni le canal du créateur (événements, .ics, lien)", async () => {
  const evs = L.revealEvents(TROIS, heureLocale("2026-11-14T07:00"), LIEN_RAPPEL), ics = L.icsText(evs);
  for(const txt of [JSON.stringify(evs), ics.replace(/\r\n /g, ""), contenuBrut(LIEN_RAPPEL.split("#i=")[1])])
    assert.ok(!txt.includes("06 00 00 00 07"), "identifiant du créateur présent");
  const lu = await L.decodeData(LIEN_RAPPEL.split("#i=")[1]);
  assert.equal(lu.c, "any"); assert.equal(lu.ci, undefined); assert.equal(lu.rv, 1);
  assert.equal(L.revealKeys(lu).length, 3, "le lien de rappel garde les trois révélations");
});
await test("Fichier .ics : un VEVENT par révélation, deux VALARM chacun, lignes de 75 octets au plus", () => {
  const evs = L.revealEvents(TROIS, heureLocale("2026-11-14T07:00"), LIEN_RAPPEL);
  const ics = L.icsText(evs, new Date(Date.UTC(2026, 9, 15, 12, 0)));
  const lignes = ics.split("\r\n"), plat = ics.replace(/\r\n /g, "");
  assert.ok(!/[^\r]\n/.test(ics), "fins de ligne CRLF uniquement");
  for(const l of lignes) assert.ok(Buffer.byteLength(l) <= 75, `ligne trop longue (${Buffer.byteLength(l)} octets)`);
  const compte = re => (plat.match(re) || []).length;
  assert.equal(compte(/^BEGIN:VEVENT$/gm), 3);
  assert.equal(compte(/^BEGIN:VALARM$/gm), 6);
  assert.equal(compte(/^TRIGGER:-PT10M$/gm), 3);
  assert.equal(compte(/^TRIGGER:PT0M$/gm), 3);
  assert.equal(compte(/^ACTION:DISPLAY$/gm), 6);
  for(const d of ["20261114T080000", "20261114T133000", "20261114T174500"]) assert.ok(plat.includes(`DTSTART:${d}`), `DTSTART ${d}`);
  assert.equal(compte(new RegExp(`^URL:${LIEN_RAPPEL.replace(/[.?*+^$()[\]{}|\\]/g, "\\$&")}$`, "gm")), 3, "lien complet après dépliage");
  assert.ok(plat.includes("SUMMARY:Ta surprise de Alex se révèle 🔓"));
  assert.ok(plat.includes("DTSTAMP:20261015T120000Z"));
  assert.equal(new Set(plat.match(/^UID:.*$/gm)).size, 3, "identifiants d'événement distincts");
});
await test("Fichier .ics : caractères spéciaux échappés, événement du rendez-vous sans alerte", () => {
  const ev = { start: new Date(2026, 10, 14, 20, 0), end: new Date(2026, 10, 14, 22, 0), title: "Dîner, cinéma; et\\ plus", loc: "", desc: "Ligne 1\nLigne 2", url: "" };
  const plat = L.icsText([ev]).replace(/\r\n /g, "");
  assert.ok(plat.includes("SUMMARY:Dîner\\, cinéma\\; et\\\\ plus"));
  assert.ok(plat.includes("DESCRIPTION:Ligne 1\\nLigne 2"));
  assert.ok(!plat.includes("VALARM") && !plat.includes("URL:"), "pas d'alerte ni de lien s'il n'y en a pas");
});

/* =========================================================
   7. Contrastes : 4,5:1 pour le texte, 3:1 pour les grands textes et les éléments graphiques
   ========================================================= */
titre("7. Contrastes des thèmes");
// Variables CSS de chaque thème, lues dans index.html (:root = base, puis [data-theme="…"])
// Styles de la page et de la création (app/creer.css, chargée avec app/creer.js)
const CSS = (() => { const h = readFileSync(RACINE + "index.html", "utf8"); return h.slice(h.indexOf("<style>"), h.indexOf("</style>")) + "\n" + readFileSync(RACINE + "app/creer.css", "utf8").replace(/\r\n/g, "\n"); })();
const varsDe = bloc => Object.fromEntries([...bloc.matchAll(/--([a-z-]+)\s*:\s*(#[0-9A-Fa-f]{6})/g)].map(m => [m[1], m[2].toUpperCase()]));
const RACINE_CSS = varsDe(CSS.match(/:root(?:,\[data-theme\])?\{([^}]*--bg:[^}]*)\}/)[1]);
const THEME_CSS = Object.fromEntries(L.THEMES.map(t => {
  const m = t.id === "base" ? [null, ""] : CSS.match(new RegExp(`\\[data-theme="${t.id}"\\]\\{([^}]*)\\}`));
  assert.ok(m, `thème ${t.id} absent du CSS`);
  return [t.id, { ...RACINE_CSS, ...varsDe(m[1]) }];
}));
const ratio = (a, b) => Math.round(L.contrast(a, b) * 100) / 100;
const exige = (quoi, a, b, min) => { const r = ratio(a, b); assert.ok(r >= min, `${quoi} : ${a} sur ${b} = ${r}:1 (minimum ${min}:1)`); };
for(const t of L.THEMES){
  await test(`Thème ${t.name} : texte ≥ 4,5:1, sceau et éléments graphiques ≥ 3:1`, () => {
    const v = THEME_CSS[t.id], fonds = [["fond", v.bg], ["surface", v.surface], ["fond doux", v.soft]];
    for(const [nom, f] of fonds){
      exige(`encre sur ${nom}`, v.ink, f, 4.5);
      exige(`texte atténué sur ${nom}`, v.muted, f, 4.5);
      exige(`accent texte (liens, compte à rebours) sur ${nom}`, v["accent-text"], f, 4.5);
    }
    exige("texte des boutons sur leur fond", v["accent-ink"], v["accent-btn"], 4.5);
    exige("initiale du sceau (grand texte gras)", v["accent-seal"], v.ink, 3);
    for(const [nom, f] of fonds) exige(`contour de focus sur ${nom}`, v["accent-text"], f, 3);
  });
  await test(`Thème ${t.name} : variantes = calcul de readable(), table THEMES = CSS`, () => {
    const v = THEME_CSS[t.id];
    assert.equal(t.c, v.bg); assert.equal(t.a, v.accent); assert.equal(t.s || "#FFFFFF", v.surface); assert.equal(t.so, v.soft); assert.equal(t.i, v.ink);
    assert.equal(v["accent-text"], L.readable(v.accent, [v.bg, v.surface, v.soft], 4.5), "--accent-text");
    assert.equal(v["accent-btn"], L.readable(v.accent, [v["accent-ink"]], 4.5), "--accent-btn");
    assert.equal(v["accent-seal"], L.readable(v.accent, [v.ink], 3), "--accent-seal");
  });
}
await test("Couleurs d'accent facultatives : chaque combinaison autorisée respecte les mêmes seuils", () => {
  let n = 0;
  for(const t of L.THEMES) for(const a of L.ACCENTS){
    const x = L.accentVars(t.id, a.id);
    assert.equal(!!x, L.accentOk(t.id, a.id));
    if(!x) continue; n++;
    const v = THEME_CSS[t.id], ou = `${t.name} + ${a.name}`;
    assert.equal(x.accent, a.c, "le remplissage garde la couleur choisie");
    for(const f of [v.bg, v.surface, v.soft]){ exige(`${ou} : accent texte`, x.text, f, 4.5); }
    exige(`${ou} : texte des boutons`, x.ink, x.btn, 4.5);
    exige(`${ou} : sceau`, x.seal, v.ink, 3);
  }
  assert.ok(n >= 20, `seulement ${n} combinaisons autorisées`);
});
await test("Règles CSS : le texte n'utilise jamais l'accent brut, les boutons utilisent --accent-btn", () => {
  const regles = [...CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => [m[1].trim(), m[2]]);
  const DECOR_PERMIS = [".logo .q"]; // le « ? » du logo : logotype, exempté
  for(const [sel, decl] of regles){
    if(/(^|;)\s*color\s*:\s*var\(--accent\)/.test(decl)) assert.ok(DECOR_PERMIS.includes(sel), `${sel} : texte en var(--accent), utiliser var(--accent-text)`);
    assert.ok(!/outline[^;]*var\(--accent\)/.test(decl), `${sel} : contour en var(--accent)`);
    assert.ok(!/border-color\s*:\s*var\(--accent\)/.test(decl), `${sel} : bordure de focus en var(--accent)`);
    if(/color\s*:\s*var\(--accent-ink\)/.test(decl)) assert.ok(/background\s*:\s*var\(--accent-btn\)/.test(decl), `${sel} : texte --accent-ink sans fond --accent-btn`);
  }
  assert.ok(regles.some(([s, d]) => s === ":focus-visible" && d.includes("var(--accent-text)")), "focus visible");
});
await test("Messages d'erreur lisibles", () => {
  exige("erreur", "#B3122E", "#FFE3E8", 4.5);
  exige("erreur (Mystère)", "#FFD0D8", "#4A1F3A", 4.5);
  for(const t of L.THEMES.filter(t => !t.s)) exige(`bouton danger (${t.name})`, "#B3122E", THEME_CSS[t.id].surface, 4.5);
});

/* =========================================================
   8. Écrans : HTML réellement produit par la page complète (skill ose-design)
   ========================================================= */
titre("8. Écrans");
const PAGE = chargerPage();
PAGE.ecrire("SEASON_TODAY", "2026-10-15"); // date fixe : les écrans de la création dépendent des saisons
const INV = (extra = {}) => PAGE.lire("sanitize")({ f: "Alex", t: "Sam", o: "date", th: "amour", q: "Ça te dit un rendez-vous avec moi ?", n: "fuit",
  c: "wa", ci: "06 00 00 00 01", m: "Prépare ton plus beau sourire.", a: { v: "v", x: "Dîner" }, d: "2026-11-14", h: "20:00", ...extra });
const ouvrir = (d, slot = null, mode = "yes") => {
  PAGE.ecrire("D", d); PAGE.ecrire("chosenSlot", slot); PAGE.ecrire("afterMode", mode);
  PAGE.ecrire("remState", "ok"); PAGE.ecrire("remLink", "http://localhost:8000/#i=yExemple");
  PAGE.lire("initReveals")();
};
const apresOui = () => PAGE.lire("afterHTML")("C'est un oui !", "");

// O1 : la réponse n'est transmise qu'une fois envoyée, il faut le dire et le mettre en avant
await test("Après le Oui : « Dernière étape », l'envoi juste sous le titre, seule action principale", () => {
  ouvrir(INV());
  const h = apresOui();
  assert.ok(h.includes("<strong>Dernière étape :</strong> envoie ta réponse à Alex. Tant qu'elle n'est pas partie, Alex ne sait rien."));
  assert.ok(!h.includes("aux anges"), "plus de phrase laissant croire que la réponse est partie");
  assert.ok(h.indexOf('id="reply"') < h.indexOf('id="details"'), "le bouton de réponse vient avant les détails");
  assert.ok(h.indexOf('id="reply"') < h.indexOf('id="actions"'), "et avant l'agenda");
  assert.deepEqual(principales(h), ["Répondre sur WhatsApp"], "une seule action principale : la réponse");
});
await test("Après le Oui avec créneaux : choisir le créneau, puis envoyer", () => {
  ouvrir(INV({ d: undefined, h: undefined, sl: [["2026-11-14", "20:00"], ["2026-11-21", "20:00"]] }));
  assert.ok(apresOui().includes("choisis ton créneau plus bas, puis envoie ta réponse à Alex"));
  ouvrir(INV({ d: undefined, h: undefined, sl: [["2026-11-14", "20:00"], ["2026-11-21", "20:00"]] }), 1);
  assert.ok(apresOui().includes("Dernière étape :</strong> envoie ta réponse"));
});
await test("Carte ouverte depuis le rappel d'agenda : « Si ce n'est pas déjà fait », une seule action principale", () => {
  ouvrir(PAGE.lire("reminderData")(INV(), null), null, "reminder");
  const h = PAGE.lire("ticketHTML")(PAGE.lire("afterHTML")("Ton invitation", "Avec Alex"));
  assert.ok(h.includes("Si ce n'est pas déjà fait, envoie ta réponse à Alex."));
  assert.deepEqual(principales(h), ["Envoyer ma réponse"]);
});

// I1 : le vrai refus est une action essentielle, donc une vraie cible tactile
const regleCSS = sel => { const m = CSS.match(new RegExp(`(?:^|[\\n}])\\s*${sel.replace(/[.[\]()]/g, "\\$&")}\\{([^}]*)\\}`)); return m ? m[1] : ""; };
await test("Vrai refus : cible de 44 px au moins, toujours discrète", () => {
  const r = regleCSS(".refuse");
  const h = +(r.match(/min-height:(\d+)px/) || [])[1];
  assert.ok(h >= 44, `.refuse : min-height ${h || "absent"} (44 px minimum)`);
  assert.ok(r.includes("color:var(--muted)"), "le refus reste discret (texte atténué)");
  assert.ok(!/background:var\(--accent/.test(r), "le refus n'est jamais une action principale");
});
await test("Le Non qui s'enfuit ne se pose ni sur le Oui ni sur le vrai refus", () => {
  const src = PAGE.lire("bindNo").toString();
  assert.ok(src.includes('$("#refuse")') && src.includes("covers(rf,x,y)") && src.includes("covers(yr,x,y)"));
});
await test("Écran de refus : pas de flèche décorative", () => {
  assert.ok(!/[←→]/.test(PAGE.lire("openRefuse").toString()));
});

// C1 : le moment d'envoyer le lien
const PAGE_PARTAGE = chargerPage({ share: true });
PAGE_PARTAGE.ecrire("SEASON_TODAY", "2026-10-15");
const etape4 = (P, lien) => {
  const S = P.lire("S");
  Object.assign(S, { step: 4, from: "Alex", to: "Sam", link: lien });
  P.lire("renderCreator")();
  let h = P.zones["#app"].innerHTML;
  if(!lien) h = h.replace(P.lire("readyHTML")(), ""); // carte « lien prêt » masquée : retirée avant de compter
  return h;
};
const LIEN_EX = "http://localhost:8000/#i=y" + "A".repeat(400);
await test("Création, avant le lien : une seule action principale « Créer mon lien », carte masquée", () => {
  const h = etape4(PAGE, "");
  assert.ok(PAGE.zones["#app"].innerHTML.includes('id="result" class="ready hidden"'), "carte du lien masquée");
  assert.deepEqual(principales(h), ["Créer mon lien"]);
});
await test("Lien prêt (sans partage natif) : « Copier le lien » seule action principale, adresse repliée", () => {
  const h = etape4(PAGE, LIEN_EX);
  assert.deepEqual(principales(h), ["Copier le lien"]);
  assert.ok(h.includes('class="linkbox one" id="linkbox"'), "adresse repliée sur une ligne");
  assert.ok(h.includes("Afficher le lien en entier") && h.includes('aria-expanded="false"'));
  assert.ok(h.includes("Copie-le, puis colle-le dans ta conversation avec Sam."));
  assert.ok(h.includes("Ton lien est prêt 💌"));
});
await test("Lien prêt (partage natif) : « Partager le lien » principale, message envoyé visible", () => {
  const h = etape4(PAGE_PARTAGE, LIEN_EX);
  assert.deepEqual(principales(h), ["Partager le lien"]);
  assert.ok(h.includes("il partira avec le message « Sam, j&#39;ai une question pour toi 💌 »"));
  assert.ok(h.includes('id="copy">Copier le lien</button>'), "copie toujours possible, en secondaire");
});
await test("Partage : le texte affiché est exactement celui envoyé", () => {
  const src = PAGE.lire("bindCreator").toString();
  assert.ok(src.includes("text:shareText()"));
});

// A1 : l'accueil montre le produit (mini-billet vivant)
await test("Accueil : mini-billet vivant, le Oui est la seule action principale", () => {
  const h = PAGE.lire("homeHTML")();
  assert.ok(/class="ticket demo-ticket"/.test(h) && h.includes('id="demoNo"'), "mini-billet avec Oui et Non");
  assert.ok(h.indexOf("demo-ticket") < h.indexOf("home-cards"), "le billet vient avant les cartes");
  assert.deepEqual(principales(h), ["Oui"]);
  assert.ok(h.includes('aria-label="Oui : créer mon invitation"'), "le Oui dit ce qu'il fait");
  assert.ok(/id="demoTease" aria-live="polite"/.test(h), "les phrases du Non sont annoncées");
});
await test("Accueil : le Non respecte les animations coupées, le Oui mène aux modèles", () => {
  const src = PAGE.lire("bindDemoTicket").toString();
  assert.ok(src.includes('REDUCED || S.anim==="0"') && src.includes("if(still()) return;"), "pas de mouvement si animations coupées");
  assert.ok(src.includes("go(1)"), "le Oui ouvre le choix du modèle");
  assert.ok(src.includes('noTone("taquin")'), "phrases du ton taquin (existantes)");
});

// T1 : à chaque changement d'écran, le focus va au titre du nouvel écran
const dernierFocus = (P, action) => { P.vus.length = 0; action(); return P.vus.filter(s => s !== "#app" && s !== "#main").pop(); };
await test("Chaque écran a un titre qui peut recevoir le focus (tabindex=-1)", () => {
  const S = PAGE.lire("S");
  const ecrans = [["accueil", () => PAGE.lire("homeHTML")(), /<h1 tabindex="-1">/]];
  for(const n of [1, 2, 3, 4]) ecrans.push([`étape ${n}`, () => { Object.assign(S, { step: n, from: "Alex", to: "Sam", link: "" }); PAGE.lire("renderCreator")(); return PAGE.zones["#app"].innerHTML; }, /<h2 tabindex="-1">/]);
  ecrans.push(["enveloppe", () => { ouvrir(INV()); PAGE.lire("renderEnvelope")(); return PAGE.zones["#app"].innerHTML; }, /class="env-from" tabindex="-1"/]);
  ecrans.push(["question", () => { PAGE.lire("renderInvite")(); return PAGE.zones["#app"].innerHTML; }, /<h1 class="question" tabindex="-1">/]);
  ecrans.push(["après le Oui", () => apresOui(), /<h1 class="question" tabindex="-1"/]);
  for(const [nom, rendu, re] of ecrans) assert.match(rendu(), re, `titre focalisable : ${nom}`);
  assert.ok(regleCSS('[tabindex="-1"]:focus').includes("outline:none"), "pas de contour sur un titre focalisé");
});
await test("Changements d'écran : le focus va au bon titre", () => {
  const S = PAGE.lire("S"); Object.assign(S, { from: "Alex", to: "Sam" });
  assert.equal(dernierFocus(PAGE, () => PAGE.lire("go")(2)), ".panel h2", "création : étape suivante");
  assert.equal(dernierFocus(PAGE, () => PAGE.lire("go")("home")), ".hero h1", "retour à l'accueil");
  ouvrir(INV());
  assert.equal(dernierFocus(PAGE, () => PAGE.lire("renderEnvelope")()), ".env-from", "enveloppe");
  assert.equal(dernierFocus(PAGE, () => PAGE.lire("renderInvite")()), ".question", "question");
  PAGE.ecrire("yesDone", false); PAGE.ecrire("refused", false);
  PAGE.vus.length = 0; PAGE.lire("sayYes")();
  assert.ok(PAGE.vus.includes("#main .question"), "après le Oui : le titre « C'est un oui ! » (le bouton Oui a disparu)");
  ouvrir(PAGE.lire("reminderData")(INV(), null), null, "reminder");
  assert.equal(dernierFocus(PAGE, () => PAGE.lire("renderReminder")()), ".question", "carte ouverte depuis le rappel");
});
await test("Réaffichage après un choix : le focus revient sur le même contrôle", () => {
  const src = PAGE.lire("bindCreator").toString();
  assert.ok(src.includes("const k=focusKey(b);") && src.includes('refocus(k, ".panel h2")'), "options de la création");
  assert.ok(src.includes('refocus("#choose")') && src.includes('focusScreen(".ready-title")'), "créneaux au choix, lien prêt");
  const apres = PAGE.lire("bindAfter").toString();
  assert.ok(apres.includes('refocus("#repick")') && apres.includes('refocus("[data-pick]")'), "choix du créneau après le Oui");
});

// Règles du skill ose-design, sur tous les écrans
await test("Règle : une seule action principale par écran", () => {
  const S = PAGE.lire("S"), app = () => PAGE.zones["#app"].innerHTML;
  const ecrans = [["accueil", PAGE.lire("homeHTML")()]];
  for(const n of [1, 2, 3, 4]){ Object.assign(S, { step: n, from: "Alex", to: "Sam", link: "" }); PAGE.lire("renderCreator")(); ecrans.push([`création, étape ${n}`, app().replace(PAGE.lire("readyHTML")(), "")]); }
  ecrans.push(["création, lien prêt", etape4(PAGE, LIEN_EX)], ["création, lien prêt (partage)", etape4(PAGE_PARTAGE, LIEN_EX)]);
  ouvrir(INV());
  PAGE.lire("renderEnvelope")(); ecrans.push(["enveloppe", app()]);
  PAGE.ecrire("yesDone", false); PAGE.ecrire("refused", false);
  PAGE.lire("renderInvite")(); ecrans.push(["question", app()]);
  PAGE.lire("openRefuse")(); ecrans.push(["vrai refus", PAGE.zones["#main"].innerHTML]);
  ecrans.push(["après le Oui", apresOui()]);
  ouvrir(PAGE.lire("reminderData")(INV(), null), null, "reminder");
  PAGE.lire("renderReminder")(); ecrans.push(["carte du rappel", app()]);
  PAGE.lire("renderHistory")(); ecrans.push(["mes invitations", app()]);
  for(const [nom, h] of ecrans){ const p = principales(h); assert.ok(p.length <= 1, `${nom} : ${p.length} actions principales (${p.join(", ")})`); }
});
await test("Règle : pas de nouvelle flèche décorative ni de séparateur « · »", () => {
  const n = (readFileSync(RACINE + "index.html", "utf8").match(/[→←]| · /g) || []).length;
  assert.ok(n <= 14, `${n} flèches ou « · » dans index.html (14 au plus, à retirer au point T2 de l'audit)`);
});

/* =========================================================
   9. Scènes illustrées (fond des écrans de la personne invitée)
   ========================================================= */
titre("9. Scènes illustrées");
const SCENES = PAGE.lire("SCENES"), sceneZone = PAGE.zones["#scene"];
const reglesScene = [...CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => [m[1].trim().split("\n").pop().trim(), m[2]]).filter(([s]) => /(#scene|scene-sign|\.sc-|\.sg-)/.test(s));
const declScene = sel => (reglesScene.find(([s]) => s === sel) || [, ""])[1];
const varDe = (sel, prop) => (declScene(sel).match(new RegExp(`${prop}:var\\(--([a-z-]+)\\)`)) || [])[1];
await test("Scènes : une scène (décor + élément vedette) pour chaque thème", () => {
  assert.deepEqual(Object.keys(SCENES).sort(), L.THEMES.map(t => t.id).sort());
  for(const [id, sc] of Object.entries(SCENES)) assert.ok(sc.wall.includes("<svg") && sc.sign.includes("<svg"), `${id} : décor ou élément vedette manquant`);
});
await test("Scènes : uniquement les couleurs du thème, aucune image externe, poids léger", () => {
  assert.ok(reglesScene.length > 20, "règles CSS des scènes introuvables");
  for(const [sel, decl] of reglesScene) assert.ok(!/#[0-9A-Fa-f]{3,6}\b|rgba?\(/.test(decl), `${sel} : couleur écrite en dur (utiliser les variables du thème)`);
  let total = 0;
  for(const [id, sc] of Object.entries(SCENES)){
    const tout = sc.wall + sc.sign; total += tout.length;
    assert.ok(!/<image|href="http|url\(http|data:image\/(png|jpe?g|webp)/i.test(tout), `${id} : image externe ou photo`);
    assert.ok(!/(fill|stroke)="#|style="[^"]*(fill|stroke|color)/.test(tout), `${id} : couleur écrite dans le SVG (passer par une classe CSS)`);
    assert.ok(tout.length < 8000, `${id} : scène trop lourde (${tout.length} caractères)`);
  }
  assert.ok(total < 140000, `scènes trop lourdes au total (${total} caractères)`);
  // Règle du projet : index.html tel qu'il est téléchargé (compressé en gzip) reste sous 150 Ko ; au-delà, scènes en fichiers séparés
  const gz = gzipSync(readFileSync(RACINE + "index.html"), { level: 6 }).length;
  assert.ok(gz < 150 * 1024, `index.html compressé : ${(gz / 1024).toFixed(1)} Ko (150 Ko au plus : reparler des fichiers de scène séparés)`);
});
await test("Décor de fond : ton sur ton, texte et texte atténué lisibles (≥ 4,5:1) dans chaque thème", () => {
  const surfaces = [".sc-bg", ".sc-a", ".sc-b", ".sc-speck-d"].map(s => varDe(s, "fill"));
  assert.ok(surfaces.every(Boolean), "couleurs du décor introuvables");
  for(const [sel] of [[".sc-out"], [".sc-line"]]){
    const w = +(declScene(sel).match(/stroke-width:([\d.]+)/) || [])[1];
    assert.ok(w && w <= 2, `${sel} : trait de ${w} px (2 px au plus : la couleur --line ne sert qu'aux traits fins)`);
  }
  for(const [id, sc] of Object.entries(SCENES)){
    const classes = new Set([...sc.wall.matchAll(/class="([^"]+)"/g)].flatMap(m => m[1].split(" ")));
    for(const c of classes) assert.ok(/^(sc-(bg|a|b|out|line|dash|speck-[ld])|hs-wide)$/.test(c), `${id} : classe « ${c} » dans le décor de fond (réservée à l'élément vedette ?)`);
    const v = THEME_CSS[id];
    for(const c of surfaces){ exige(`${id} : encre sur --${c}`, v.ink, v[c], 4.5); exige(`${id} : texte atténué sur --${c}`, v.muted, v[c], 4.5); }
  }
});
await test("Éléments vedettes : textes à l'encre sur panneau, police de l'interface", () => {
  assert.equal(varDe(".sg-text", "fill"), "ink"); assert.equal(varDe(".sg-t-acc", "fill"), "accent-text");
  assert.ok(declScene(".sg-text").includes("font-family:var(--display)") && declScene(".sc-neon text").includes("font-family:var(--display)"), "Caveat réservée à l'écriture manuscrite");
  for(const [id, sc] of Object.entries(SCENES)){
    for(const m of sc.sign.matchAll(/<text class="([^"]+)"/g)) assert.ok(/^(sg-text|sc-neon-big|sc-neon-small)$/.test(m[1]), `${id} : texte de classe « ${m[1]} »`);
    const v = THEME_CSS[id];
    exige(`${id} : texte des panneaux`, v.ink, v.surface, 4.5);
    exige(`${id} : « ? » en accent`, v["accent-text"], v.surface, 4.5);
  }
  exige("Mystère : néon sur le mur", THEME_CSS.mystere.accent, THEME_CSS.mystere.bg, 4.5);
});
await test("Chaque thème : décor derrière l'enveloppe et l'invitation, élément vedette au-dessus", () => {
  for(const t of L.THEMES){
    ouvrir(INV({ th: t.id }));
    PAGE.lire("renderEnvelope")();
    let h = PAGE.zones["#app"].innerHTML;
    assert.equal(sceneZone.className, `scene-${t.id}`, `${t.name} : décor derrière l'enveloppe`);
    assert.ok(sceneZone.innerHTML === SCENES[t.id].wall);
    assert.ok(h.includes('class="scene-sign anim-n" aria-hidden="true"') && h.indexOf("scene-sign") < h.indexOf("env-from"), `${t.name} : élément vedette avant le titre`);
    PAGE.lire("renderInvite")();
    h = PAGE.zones["#app"].innerHTML;
    assert.equal(sceneZone.className, `scene-${t.id}`, `${t.name} : décor derrière l'invitation`);
    assert.ok(h.indexOf("scene-sign") < h.indexOf('class="ticket'), `${t.name} : élément vedette au-dessus du billet`);
    assert.ok(/class="ticket[^"]*"[\s\S]*class="question"[\s\S]*id="yes"/.test(h), `${t.name} : question et boutons sur le billet`);
  }
  assert.ok(regleCSS(".ticket").includes("background:var(--surface)"), "billet au fond uni");
  ouvrir(INV({ th: "mystere" })); PAGE.lire("renderEnvelope")();
  assert.ok(PAGE.zones["#app"].innerHTML.includes("Chut<tspan"), "Mystère : enseigne néon");
});
await test("Création : scène atténuée pendant la saisie, entière sur l'aperçu", () => {
  const S = PAGE.lire("S"), app = () => PAGE.zones["#app"].innerHTML;
  for(const t of L.THEMES){
    Object.assign(S, { step: "home", theme: t.id, from: "Alex", to: "Sam", link: "", anim: "n" });
    PAGE.lire("renderCreator")();
    // Accueil : son fond (dégradé, aurore, voile de catégorie) ; écrans en Lilas : fond calme (section 79)
    assert.equal(sceneZone.className, "scene-home fd-home anim-n", `${t.name}, accueil : son propre fond`);
    assert.ok(sceneZone.innerHTML.includes('class="fd-aur"') && sceneZone.innerHTML.includes('class="hs-tint"'), `${t.name}, accueil : aurore et voile`);
    S.step = 1; PAGE.lire("renderCreator")();
    assert.equal(sceneZone.className, "fd-calme", `${t.name}, étape 1 (choix du modèle) : fond calme Lilas, même après un retour`);
    for(const step of [2, 3]){
      S.step = step; PAGE.lire("renderCreator")();
      if(t.id === "base"){ assert.equal(sceneZone.className, "fd-calme", `Lilas, étape ${step} : fond calme`); continue; }
      assert.equal(sceneZone.className, `scene-${t.id} dim`, `${t.name}, étape ${step} : scène atténuée`);
      assert.equal(sceneZone.innerHTML, SCENES[t.id].wall);
    }
    S.step = 4; PAGE.lire("renderCreator")();
    assert.equal(sceneZone.className, t.id === "base" ? "fd-calme" : `scene-${t.id}`, `${t.name}, aperçu : scène entière (fond calme en Lilas)`);
    const h = app(), pv = h.slice(h.indexOf('class="pv-stage"'));
    assert.ok(h.includes('class="pv-stage"'), `${t.name} : l'aperçu montre la scène`);
    assert.ok(pv.includes(`<div class="scene-sign anim-n" aria-hidden="true">${SCENES[t.id].sign}</div>`), `${t.name} : élément vedette identique`);
    assert.ok(pv.indexOf("scene-sign") < pv.indexOf('class="ticket'), `${t.name} : élément vedette au-dessus du billet`);
    assert.ok(/<svg width="100%" height="100%"[^>]*><defs><pattern id="s\d+-sc-/.test(pv) || pv.includes('<rect class="sc-bg"'), `${t.name} : décor de fond dans l'aperçu`);
  }
  PAGE.lire("renderHistory")(); assert.equal(sceneZone.innerHTML, "", "pas de scène sur « Mes invitations »");
  const tpl = PAGE.lire("TEMPLATES").find(x => x.theme === "monanniv");
  Object.assign(S, { step: 1 }); PAGE.lire("applyTemplate")(tpl.id); S.step = 2; PAGE.lire("renderCreator")();
  assert.equal(sceneZone.className, "scene-monanniv dim", "le modèle choisi change aussitôt la scène");
  S.theme = "mystere"; S.step = 4; PAGE.lire("renderCreator")();
  assert.equal(sceneZone.className, "scene-mystere", "le thème choisi change aussitôt la scène");
  assert.ok(PAGE.lire("bindCreator").toString().includes('on("[data-th]"'), "le choix du thème réaffiche l'écran");
});
await test("Création : scène atténuée lisible (texte et texte atténué ≥ 4,5:1)", () => {
  const a = +(regleCSS("#scene.dim svg").match(/opacity:([\d.]+)/) || [])[1];
  assert.ok(a > 0 && a <= .5, `opacité de la scène atténuée : ${a}`);
  assert.ok(regleCSS("#scene").includes("background:var(--bg)"), "la scène atténuée se fond dans --bg");
  const mix = (f, c) => "#" + [1, 3, 5].map(i => Math.round(parseInt(f.slice(i, i + 2), 16) * (1 - a) + parseInt(c.slice(i, i + 2), 16) * a).toString(16).padStart(2, "0")).join("").toUpperCase();
  for(const t of L.THEMES){ const v = THEME_CSS[t.id];
    for(const c of ["bg", "soft", "surface"]){ exige(`${t.name} : encre sur --${c} atténué`, v.ink, mix(v.bg, v[c]), 4.5); exige(`${t.name} : texte atténué sur --${c} atténué`, v.muted, mix(v.bg, v[c]), 4.5); }
  }
});
await test("Miniatures : une par carte de catégorie et de modèle, immobiles, identifiants uniques", () => {
  const S = PAGE.lire("S"), CATS = PAGE.lire("HOME_CATS"), TPL = PAGE.lire("TEMPLATES");
  const minis = h => [...h.matchAll(/<span class="mini" data-theme="([a-z]+)">/g)].map(m => m[1]);
  const uniques = (nom, h) => { const ids = [...h.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]); assert.equal(new Set(ids).size, ids.length, `${nom} : identifiant en double`); };
  const home = PAGE.lire("homeHTML")();
  assert.deepEqual(minis(home.slice(home.indexOf('class="home-cards"'))), CATS.map(c => c.theme), "accueil : une miniature par catégorie");
  for(const c of CATS) assert.equal(TPL.find(t => t.cat === c.cat && !PAGE.lire("SEASONS")[t.occ]).theme, c.theme, `${c.cat} : miniature du thème de son premier modèle`);
  uniques("accueil", home);
  for(const c of CATS){
    Object.assign(S, { step: 1, tplCat: c.cat, link: "" }); PAGE.lire("renderCreator")();
    const h = PAGE.zones["#app"].innerHTML, liste = PAGE.lire("catTemplates")(c.cat);
    assert.deepEqual(minis(h), [...liste.map(t => t.theme), "base"], `${c.cat} : une miniature par modèle, et « Partir de zéro »`);
    assert.ok(h.includes('data-tpl="zero"'), `${c.cat} : « Partir de zéro » visible`);
    assert.ok(!/anim-[nd]/.test(h.slice(h.indexOf('class="tpls"'))), `${c.cat} : miniatures immobiles`);
    uniques(`modèles ${c.cat}`, h);
  }
  assert.ok(CSS.includes(":root,[data-theme]{"), "chaque miniature garde les couleurs de son thème dans une page d'un autre thème (Mystère compris)");
});
await test("Choisis un modèle : pas de filtre « Tous », Amour par défaut, catégorie de l'accueil", () => {
  const S = PAGE.lire("S");
  Object.assign(S, { step: 1, tplCat: "Tous" }); PAGE.lire("renderCreator")();
  const h = PAGE.zones["#app"].innerHTML;
  assert.ok(!h.includes('data-cat="Tous"'), "filtre « Tous » retiré");
  assert.ok(h.includes('data-cat="Amour" aria-pressed="true"'), "Amour ouvert par défaut");
  assert.ok(/<button type="button" class="chip" data-cat="Famille" aria-pressed="false">/.test(h), "filtres : vrais boutons, accessibles au clavier");
  const src = PAGE.lire("bindCreator").toString(), demo = PAGE.lire("bindDemoTicket").toString();
  assert.ok(src.includes("S.tplCat=b.dataset.home; go(1)"), "carte de l'accueil : sa catégorie");
  assert.ok(demo.includes('S.tplCat="Amour"') && !/Tous/.test(src + demo), "sinon Amour");
});
await test("Scène de l'accueil : ton sur ton, légère, immobile, version simplifiée sur téléphone", () => {
  const H = PAGE.lire("HOME_SCENE");
  assert.ok(H.length < 8000, `scène de l'accueil trop lourde (${H.length} caractères)`);
  assert.ok(!/<image|href="http|url\(http|data:image|(fill|stroke)="#|style="|<animate|<set\b/.test(H), "ni image, ni couleur écrite, ni animation SVG");
  const classes = new Set([...H.matchAll(/class="([^"]+)"/g)].flatMap(m => m[1].split(" ")));
  for(const c of classes) assert.ok(/^(sc-(bg|a|b|out|line|dash|speck-[ld])|hs-(wide|tint))$/.test(c), `classe « ${c} » dans la scène de l'accueil (ton sur ton seulement)`);
  for(const m of H.matchAll(/transform="scale\(([\d.]+)\)"/g)) assert.ok(+m[1] <= 1 || H.includes('vector-effect="non-scaling-stroke" transform="scale(' + m[1]), "trait agrandi au-delà de 2 px");
  for(const mot of ["sc-courrier", "hs-wide", "hs-tint", "M0-78v-32a34 26"]) assert.ok(H.includes(mot), `élément manquant : ${mot}`);
  const hors = H.replace(/<g class="hs-wide">[\s\S]*?<\/g><svg x="74%"/, "");
  assert.ok(hors.includes("M0-78v-32a34 26") && !hors.includes('x="90%"'), "téléphone : boîte aux lettres gardée, éléments des côtés retirés");
  assert.ok(/@media \(max-width:640px\)\{#scene \.hs-wide\{display:none\}\}/.test(CSS), "éléments des côtés masqués sur téléphone");
  for(const sel of [".sc-dash", ".hs-tint", "#scene.tinted .hs-tint"]) assert.ok(!/animation\s*:/.test(regleCSS(sel)), `${sel} : aucune animation`);
  const h = PAGE.lire("homeHTML")();
  assert.ok(h.indexOf("demo-ticket") < h.indexOf("home-cards") && !/scene-sign/.test(h), "le mini-billet reste l'élément principal");
});
await test("Scène de l'accueil : couleur de la catégorie au survol, au focus et au toucher, textes lisibles", () => {
  const a = +(regleCSS("#scene.tinted .hs-tint").match(/opacity:([\d.]+)/) || [])[1];
  assert.ok(a > 0 && a <= .2, `opacité du voile : ${a}`);
  assert.ok(regleCSS(".hs-tint").includes("fill:var(--tint,none)") && regleCSS(".hs-tint").includes("opacity:0"), "voile invisible au repos");
  assert.ok(CSS.includes("#scene.tinted .sc-line,#scene.tinted .sc-out{stroke:var(--tint)}"), "contours fins à la couleur de la catégorie (aucun texte ne repose dessus)");
  const mix = (f, c) => "#" + [1, 3, 5].map(i => Math.round(parseInt(f.slice(i, i + 2), 16) * (1 - a) + parseInt(c.slice(i, i + 2), 16) * a).toString(16).padStart(2, "0")).join("").toUpperCase();
  // couleurs des catégories, et des thèmes de saison (bandeau de saison de l'accueil)
  const voiles = [...PAGE.lire("HOME_CATS").map(c => ({cat: c.cat, teinte: PAGE.lire("TEINTE_FAMILLE")[c.cat] || L.THEMES.find(t => t.id === c.theme).a})),
    ...L.THEMES.filter(t => t.season).map(t => ({cat: t.name, teinte: PAGE.lire("TEINTE_SAISON")[t.id] || t.a}))];
  assert.ok(voiles.length >= 13, "catégories et saisons");
  // reflets bien distincts (distance OKLab) : entre familles (≥ 0,07), et pour chaque saison, de chaque famille et de chaque autre saison (≥ 0,11)
  const lin = v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
  const oklab = h => { const [r, g, b] = [1, 3, 5].map(i => lin(parseInt(h.slice(i, i + 2), 16)));
    const l = Math.cbrt(.4122214708 * r + .5363015252 * g + 5.14459929e-2 * b), m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b), s = Math.cbrt(8.83024619e-2 * r + .2817188376 * g + .6299787005 * b);
    return [.2104542553 * l + .793617785 * m - 4.0720468e-3 * s, 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, 2.59040371e-2 * l + .7827717662 * m - .808675766 * s]; };
  const ecart = (a, b) => { const x = oklab(a), y = oklab(b); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); };
  const nf = PAGE.lire("HOME_CATS").length;
  assert.deepEqual(Object.keys(PAGE.lire("TEINTE_SAISON")).sort(), L.THEMES.filter(t => t.season).map(t => t.id).sort(), "une couleur de reflet choisie pour chaque saison");
  for(let i = 0; i < voiles.length; i++) for(let j = i + 1; j < voiles.length; j++)
    assert.ok(ecart(voiles[i].teinte, voiles[j].teinte) >= (j < nf ? .07 : .11), `reflets trop proches : ${voiles[i].cat} et ${voiles[j].cat}`);
  for(const cat of voiles){
    const teinte = cat.teinte;
    for(const t of L.THEMES){ const v = THEME_CSS[t.id];
      for(const c of ["bg", "soft", "surface"]){
        exige(`${t.name}, voile ${cat.cat} : encre sur --${c}`, v.ink, mix(v[c], teinte), 4.5);
        exige(`${t.name}, voile ${cat.cat} : texte atténué sur --${c}`, v.muted, mix(v[c], teinte), 4.5);
      }
    }
  }
  const src = PAGE.lire("bindCreator").toString();
  for(const ev of ["pointerenter", "pointerleave", "focus", "blur", "touchstart"]) assert.ok(src.includes(`"${ev}"`), `carte de catégorie : ${ev}`);
  assert.ok(src.includes('$$(".season [data-season]")') && src.includes('teinte(b.closest(".season"), TEINTE_SAISON[t.theme] || t.theme, b)'), "bandeau de saison : même couleur de scène");
  assert.ok(PAGE.lire("tintScene").toString().includes('"scene-home"'), "voile seulement sur la scène de l'accueil");
});
await test("Accueil : plus de bloc « Privé par conception », lien « Confidentialité » vers les mentions légales", () => {
  const h = PAGE.lire("homeHTML")();
  assert.ok(!/privacy|Privé par conception/.test(h), "bloc retiré");
  const S = PAGE.lire("S"); Object.assign(S, { step: "home" }); PAGE.lire("renderCreator")();
  const app = PAGE.zones["#app"].innerHTML;
  assert.ok(app.includes(`<a href="/mentions-legales.html#confidentialite">Confidentialité</a>`) && app.includes("© 2026 Ose Demander — Rien n'est stocké en clair en ligne."), "pied de page : « Confidentialité » et la phrase du bas");
  assert.ok(!/\.privacy/.test(CSS), "styles du bloc retirés");
  const ml = readFileSync(RACINE + "mentions-legales.html", "utf8"), sec = ml.slice(ml.indexOf('id="confidentialite"'), ml.indexOf('id="donnees"'));
  assert.ok(sec.length > 100, "section #confidentialite des mentions légales");
  for(const idee of ["tient dans son lien", "Pas de compte", "reste sur votre appareil"]) assert.ok(sec.includes(idee), `section Confidentialité : « ${idee} »`);
  assert.ok(!/pas de serveur|aucun serveur|sans serveur/i.test(sec), "formulations qui resteront vraies avec un serveur de liens courts chiffrés");
});
await test("Scènes : immobiles en animations « Aucune » et avec « moins de mouvement »", () => {
  ouvrir(INV({ th: "fete", an: "0" })); PAGE.lire("renderEnvelope")();
  assert.ok(PAGE.zones["#app"].innerHTML.includes('class="scene-sign anim-0"'));
  for(const [sel, decl] of reglesScene) if(/animation\s*:/.test(decl)) assert.ok(/\.anim-(n|d)\b/.test(sel), `${sel} : animation hors des niveaux Normales / Discrètes`);
  assert.ok(!/<animate|<set\b/.test(Object.values(SCENES).map(s => s.wall + s.sign).join("")), "pas d'animation SVG interne (incontrôlable)");
  assert.ok(CSS.includes("@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}"), "règle globale « moins de mouvement »");
});
await test("Textes des éléments vedettes : tutoiement, neutres, sans flèche ni « · »", () => {
  const textes = Object.values(SCENES).flatMap(s => [...s.sign.matchAll(/<text[^>]*>([\s\S]*?)<\/text>/g)].map(m => m[1].replace(/<[^>]+>/g, "")));
  assert.ok(textes.length >= 8);
  for(const t of textes){
    assert.ok(!/[→←]| · /.test(t), `« ${t} » : flèche ou « · »`);
    assert.ok(!/(?<![-\p{L}])(vous|votre|vos)(?![-\p{L}])/iu.test(t), `« ${t} » : vouvoiement`);
    assert.ok(!/·|\(e\)|\b(ravie?|prête?|invitée?)\b/i.test(t), `« ${t} » : formulation genrée`);
  }
});

/* =========================================================
   10. Saisons : occasions proposées à la création seulement pendant leur période, chaque année
   ========================================================= */
titre("10. Saisons");
const SAISONS = PAGE.lire("SEASONS"), fenetre = PAGE.lire("seasonWindow"), saisonA = PAGE.lire("seasonAt"), ouverte = PAGE.lire("seasonOpen");
const jourJ = (f, y) => PAGE.lire("isoDay")(f(y));
const decale = (iso, n) => new Date(Date.parse(iso + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
await test("Pâques : dates connues (calendrier grégorien)", () => {
  const paques = { 2000: "2000-04-23", 2008: "2008-03-23", 2011: "2011-04-24", 2019: "2019-04-21", 2024: "2024-03-31", 2025: "2025-04-20",
    2026: "2026-04-05", 2027: "2027-03-28", 2028: "2028-04-16", 2038: "2038-04-25", 2285: "2285-03-22" };
  for(const [y, d] of Object.entries(paques)) assert.equal(jourJ(PAGE.lire("easter"), +y), d, `Pâques ${y}`);
});
await test("Fête des mères (repoussée si Pentecôte) et fête des pères", () => {
  const meres = { 2009: "2009-06-07", 2020: "2020-06-07", 2024: "2024-05-26", 2025: "2025-05-25", 2026: "2026-05-31", 2027: "2027-05-30", 2028: "2028-05-28" };
  for(const [y, d] of Object.entries(meres)) assert.equal(jourJ(PAGE.lire("mothersDay"), +y), d, `fête des mères ${y}`);
  const peres = { 2024: "2024-06-16", 2025: "2025-06-15", 2026: "2026-06-21", 2027: "2027-06-20" };
  for(const [y, d] of Object.entries(peres)) assert.equal(fenetre("peres", +y).day, d, `fête des pères ${y}`);
});
await test("Périodes attendues (dont deux années à cheval et dates variables)", () => {
  const attendu = [
    ["galette", 2027, "2026-12-15", "2027-01-31"], ["valentin", 2027, "2027-01-01", "2027-02-28"], ["valentin", 2028, "2028-01-01", "2028-02-29"],
    ["paques", 2027, "2027-02-28", "2027-04-04"], ["paques", 2026, "2026-03-08", "2026-04-12"],
    ["meres", 2027, "2027-05-01", "2027-06-06"], ["meres", 2020, "2020-05-01", "2020-06-14"], ["peres", 2027, "2027-05-15", "2027-06-27"],
    ["musique", 2027, "2027-06-01", "2027-06-30"], ["halloween", 2026, "2026-10-01", "2026-11-05"],
    ["noel", 2026, "2026-11-01", "2026-12-31"], ["reveillon", 2026, "2026-12-01", "2027-01-10"]
  ];
  for(const [id, y, from, to] of attendu){ const w = fenetre(id, y); assert.deepEqual([w.from, w.to], [from, to], `${id} ${y}`); }
});
await test("Premier et dernier jour inclus, veille et lendemain exclus, de 2000 à 2100", () => {
  for(const id of Object.keys(SAISONS)) for(let y = 2000; y <= 2100; y++){
    const w = fenetre(id, y);
    assert.ok(w.from <= w.day && w.day <= w.to, `${id} ${y} : le jour J est dans la période`);
    assert.ok(saisonA(id, w.from) && saisonA(id, w.to) && saisonA(id, w.day), `${id} ${y} : ouverte du ${w.from} au ${w.to}`);
    assert.ok(!saisonA(id, decale(w.from, -1)) && !saisonA(id, decale(w.to, 1)), `${id} ${y} : fermée la veille et le lendemain`);
  }
});
await test("Années bissextiles et chevauchement de deux années", () => {
  const cas = [
    ["valentin", "2028-02-29", true], ["valentin", "2028-03-01", false], ["valentin", "2027-02-28", true], ["valentin", "2027-03-01", false],
    ["valentin", "2100-02-28", true], ["valentin", "2100-03-01", false], ["valentin", "2026-12-31", false],
    ["galette", "2026-12-14", false], ["galette", "2026-12-15", true], ["galette", "2027-01-01", true], ["galette", "2027-01-31", true], ["galette", "2027-02-01", false],
    ["reveillon", "2026-11-30", false], ["reveillon", "2026-12-31", true], ["reveillon", "2027-01-01", true], ["reveillon", "2027-01-10", true], ["reveillon", "2027-01-11", false],
    ["noel", "2026-12-31", true], ["noel", "2027-01-01", false], ["halloween", "2026-11-05", true], ["halloween", "2026-11-06", false]
  ];
  for(const [id, iso, ok] of cas) assert.equal(!!saisonA(id, iso), ok, `${id} le ${iso}`);
  assert.equal(saisonA("reveillon", "2027-01-05").day, "2026-12-31", "réveillon de janvier : celui du 31 décembre précédent");
  assert.equal(saisonA("galette", "2026-12-20").day, "2027-01-06", "galette de décembre : celle du 6 janvier suivant");
});
await test("Occasions ouvertes selon la date du jour ; permanentes toute l'année", () => {
  const ouvertes = iso => Object.keys(SAISONS).filter(id => saisonA(id, iso)).sort();
  assert.deepEqual(ouvertes("2026-10-15"), ["halloween"]);
  assert.deepEqual(ouvertes("2026-11-03"), ["halloween", "noel"]);
  assert.deepEqual(ouvertes("2027-01-05"), ["galette", "reveillon", "valentin"]);
  assert.deepEqual(ouvertes("2026-08-15"), []);
  for(const id of ["date", "annivamour", "couple", "grands", "annivfam", "sortie", "annivami", "temoin", "surprise", "pardon", "juste", "libre"])
    for(const iso of ["2026-01-01", "2026-08-15", "2026-12-31"]) assert.ok(ouverte(id, iso), `${id} : permanente`);
  assert.ok(!SAISONS.grands, "la fête des grands-parents reste permanente");
});
await test("Le décodage des liens ne dépend jamais de la date", () => {
  for(const nom of ["sanitize", "unpackLink", "packLink", "decodeLink"]){
    let src = ""; try{ src = PAGE.lire(nom).toString(); }catch(e){ continue; }
    assert.ok(!/season|SEASONS|todayISO\(\)/.test(src), `${nom} ne doit pas regarder la date du jour`);
  }
});

await test("Création selon la date : modèles, descriptions, occasions, emojis", () => {
  const S = PAGE.lire("S"), cat = c => PAGE.lire("catTemplates")(c).map(t => t.id), desc = PAGE.lire("catDesc");
  const le = iso => PAGE.ecrire("SEASON_TODAY", iso);
  le("2026-08-15");
  assert.deepEqual(cat("Amour"), ["rdv", "annivamour", "couple", "weekend", "dinerspecial"], "août : pas de Saint-Valentin");
  assert.deepEqual(cat("Famille"), ["annivfam", "nouvelle", "parrain", "babyshower", "repasfam"], "août : ni fête des mères ni fête des pères");
  assert.equal(desc("Amour"), "Rendez-vous, anniversaire de mon amour, couple");
  assert.equal(desc("Famille"), "Anniversaire en famille, grande nouvelle, parrain ou marraine");
  assert.ok(PAGE.lire("catTemplates")("Amour", "valentin").some(t => t.id === "valentin"), "modèle choisi gardé après la fin de sa saison");
  le("2027-01-20");
  assert.deepEqual(cat("Amour"), ["valentin", "rdv", "annivamour", "couple", "weekend", "dinerspecial"], "janvier : Saint-Valentin en tête");
  assert.equal(desc("Amour"), "Saint-Valentin, rendez-vous, anniversaire de mon amour");
  le("2027-05-20");
  assert.deepEqual(cat("Famille"), ["meres", "peres", "annivfam", "nouvelle", "parrain", "babyshower", "repasfam"], "mai : jour J le plus proche d'abord");
  le("2026-08-15");
  Object.assign(S, { step: 4, occ: "date", tpl: "rdv", from: "Alex", to: "Sam", link: "", moreOpen: true, open: new Set(["occ", "style"]) });
  PAGE.lire("renderCreator")();
  let h = PAGE.zones["#app"].innerHTML;
  assert.ok(!/data-occ="(valentin|meres|peres)"/.test(h) && h.includes('data-occ="annivfam"') && h.includes('data-occ="date"'), "occasions hors saison masquées, permanentes gardées");
  S.occ = "valentin"; PAGE.lire("renderCreator")(); h = PAGE.zones["#app"].innerHTML;
  assert.ok(h.includes('data-occ="valentin" aria-pressed="true"'), "occasion déjà choisie gardée");
  const ouvert = PAGE.lire("emojiOpen");
  assert.ok(ouvert("🌹") && ouvert("🌷") && ouvert("👔"), "emojis déjà proposés toute l'année : gardés");
  assert.ok(!ouvert("🎃") && !ouvert("🎄"), "août : emojis de saison masqués");
  le("2026-10-15"); assert.ok(ouvert("🎃") && !ouvert("🎄"));
  le("2026-12-20"); assert.ok(ouvert("🎄") && ouvert("🥂") && ouvert("👑") && !ouvert("🎃"));
  Object.assign(S, { step: "home", occ: "juste", tpl: "", moreOpen: false, open: new Set() });
  le("2026-10-15");
});
await test("Bandeau de saison : une seule occasion, la plus proche, textes selon le jour J", () => {
  const le = iso => PAGE.ecrire("SEASON_TODAY", iso), home = () => PAGE.lire("homeHTML")();
  le("2026-08-15"); assert.ok(!home().includes('class="season"'), "août : pas de bandeau");
  const cas = [["2027-01-20", "valentin", "Bientôt la Saint-Valentin"], ["2027-02-14", "valentin", "C'est la Saint-Valentin aujourd'hui"],
    ["2027-02-20", "valentin", "Il est encore temps de la fêter"], ["2027-05-20", "meres", "Bientôt la fête des mères"], ["2027-06-10", "peres", "Bientôt la fête des pères"]];
  for(const [iso, id, txt] of cas){
    le(iso); const h = home();
    assert.equal((h.match(/class="season"/g) || []).length, 1, `${iso} : un seul bandeau`);
    assert.ok(h.includes(`data-season="${id}"`) && h.includes(`${txt.replace(/'/g, "&#39;")} <span aria-hidden="true">`), `${iso} : ${txt}`);
    assert.deepEqual(principales(h), ["Oui"], `${iso} : le Oui reste la seule action principale`);
    assert.ok(h.indexOf("demo-ticket") < h.indexOf('class="season"') && h.indexOf('class="season"') < h.indexOf("home-cards"), "sous le mini-billet, avant les cartes");
  }
  for(const s of Object.values(PAGE.lire("SEASONS"))) for(const t of s.ban) assert.ok(!/[→←]| · /.test(t) && t.length <= 60, `texte du bandeau : ${t}`);
  assert.ok(PAGE.lire("bindCreator").toString().includes('$$("[data-season]")'), "le bouton ouvre le modèle");
  le("2026-10-15");
});

await test("Thèmes de saison : proposés en période, toujours affichés dans une invitation reçue, décor complet", () => {
  const S = PAGE.lire("S"), SAIS = PAGE.lire("SEASONS"), DECOR = PAGE.lire("DECOR"), le = iso => PAGE.ecrire("SEASON_TODAY", iso);
  const style = () => { Object.assign(S, { step: 4, from: "Alex", to: "Sam", link: "", moreOpen: true, open: new Set(["style"]) }); PAGE.lire("renderCreator")(); return PAGE.zones["#app"].innerHTML; };
  const saisonniers = L.THEMES.filter(t => t.season);
  assert.ok(saisonniers.length >= 1, "aucun thème de saison");
  for(const t of saisonniers){
    assert.ok(SAIS[t.season], `${t.name} : saison ${t.season} inconnue`);
    const w = fenetre(t.season, 2026), hors = decale(w.to, 1);
    le(hors); S.theme = "base";
    assert.ok(!style().includes(`data-th="${t.id}"`), `${t.name} : masqué à la création hors saison (${hors})`);
    S.theme = t.id; assert.ok(style().includes(`data-th="${t.id}" aria-pressed="true"`), `${t.name} : gardé s'il est déjà choisi`);
    le(w.day); S.theme = "base"; assert.ok(style().includes(`data-th="${t.id}"`), `${t.name} : proposé pendant sa saison`);
    le(hors); ouvrir(INV({ th: t.id })); PAGE.lire("renderEnvelope")();
    assert.equal(sceneZone.className, `scene-${t.id}`, `${t.name} : invitation reçue hors saison, avec son thème`);
  }
  const formes = PAGE.lire("Decor").toString ? readFileSync(RACINE + "index.html", "utf8") : "";
  for(const t of L.THEMES){
    const d = DECOR[t.id]; assert.ok(d, `${t.name} : décor animé manquant`);
    for(const k of [].concat(d.shape, d.burst || [])){
      if(k.startsWith("e:")) assert.equal([...new Intl.Segmenter().segment(k.slice(2))].length, 1, `${t.name} : « ${k} » doit être un seul emoji`);
      else assert.ok(formes.includes(`case "${k}"`), `${t.name} : forme « ${k} » non dessinée`);
    }
    assert.ok(["fall", "break", "pop", "gust", "scatter"].includes(d.react || "fall"), `${t.name} : réaction au Non inconnue`);
  }
  Object.assign(S, { step: "home", theme: "base", moreOpen: false, open: new Set() }); le("2026-10-15");
});

await test("Modèles de saison : catégorie, première position, « De saison », bandeau, disparition hors saison", () => {
  const CATEGORIE = { valentin: "Amour", noel: "Famille", paques: "Famille", meres: "Famille", peres: "Famille",
    halloween: "Amis", reveillon: "Amis", galette: "Amis", musique: "Amis" };
  const TPL = PAGE.lire("TEMPLATES"), SAIS = PAGE.lire("SEASONS"), S = PAGE.lire("S"), le = iso => PAGE.ecrire("SEASON_TODAY", iso);
  assert.deepEqual(Object.keys(CATEGORIE).sort(), Object.keys(SAIS).sort(), "une catégorie prévue pour chaque saison");
  for(const id of Object.keys(SAIS)) assert.ok(TPL.some(t => t.occ === id), `saison ${id} sans modèle`);
  const etape1 = cat => { Object.assign(S, { step: 1, tplCat: cat, tpl: "", link: "" }); PAGE.lire("renderCreator")(); return PAGE.zones["#app"].innerHTML; };
  for(const t of TPL.filter(t => SAIS[t.occ])){
    assert.equal(t.cat, CATEGORIE[t.occ], `${t.label} : catégorie`);
    assert.ok(t.q && t.msg && t.no && t.tone && t.em, `${t.label} : question, message, Non, ton et emoji`);
    assert.equal(t.theme, t.occ, `${t.label} : thème de saison`);
    const o = PAGE.lire("OCC")[t.occ]; assert.equal(o.createTheme || o.theme, t.theme, `${t.label} : l'occasion choisie seule donne aussi le thème de saison`);
    const w = fenetre(t.occ, 2027);
    for(const iso of [w.from, w.day, w.to]){
      le(iso); const h = etape1(t.cat), cartes = [...h.matchAll(/data-tpl="([a-z]+)"/g)].map(m => m[1]);
      const saison = cartes.filter(id => id !== "zero" && SAIS[TPL.find(x => x.id === id).occ]);
      assert.deepEqual(cartes.slice(0, saison.length), saison, `${t.label} le ${iso} : modèles de saison avant les permanents`);
      assert.ok(saison.includes(t.id), `${t.label} le ${iso} : proposé`);
      if(iso === w.day) assert.equal(cartes[0], t.id, `${t.label} : en première position le jour J`);
      const carte = h.slice(h.indexOf(`data-tpl="${t.id}"`), h.indexOf("</button>", h.indexOf(`data-tpl="${t.id}"`)));
      assert.ok(carte.includes('<span class="tpl-tag">De saison</span>'), `${t.label} : étiquette « De saison »`);
    }
    le(w.day);
    assert.equal(PAGE.lire("seasonPick")().t.id, t.id, `${t.label} : le bandeau du jour J ouvre ce modèle`);
    assert.ok(PAGE.lire("homeHTML")().includes(`data-season="${t.id}"`));
    for(const iso of [decale(w.from, -1), decale(w.to, 1)]){
      le(iso);
      assert.ok(!etape1(t.cat).includes(`data-tpl="${t.id}"`), `${t.label} le ${iso} : modèle absent hors saison`);
      assert.ok(!PAGE.lire("homeHTML")().includes(`data-season="${t.id}"`), `${t.label} le ${iso} : pas de bandeau`);
    }
  }
  le("2026-10-15"); const h = etape1("Amis");
  assert.equal((h.match(/class="tpl-tag"/g) || []).length, 1, "seuls les modèles de saison portent l'étiquette");
  const clic = PAGE.lire("bindCreator").toString();
  assert.ok(clic.includes('$$("[data-season]")') && clic.includes("S.tplCat=t.cat; applyTemplate(t.id); go(2);"), "le bandeau ouvre directement le modèle");
  for(const [iso, id] of [["2026-11-03", "noel"], ["2026-12-20", "noel"], ["2026-12-27", "reveillon"], ["2026-10-31", "halloween"], ["2027-05-20", "meres"], ["2027-06-05", "peres"]]){
    le(iso); assert.equal(PAGE.lire("seasonPick")().t.id, id, `${iso} : bandeau ${id} (jour J à venir le plus proche)`);
  }
  le("2026-12-20"); assert.deepEqual(PAGE.lire("catTemplates")("Amis").slice(0, 1).map(t => t.id), ["reveillon"], "décembre : réveillon en tête des Amis");
  le("2027-06-05"); assert.deepEqual(PAGE.lire("catTemplates")("Famille").map(t => t.id), ["peres", "meres", "annivfam", "nouvelle", "parrain", "babyshower", "repasfam"], "juin : fête des pères (à venir) avant fête des mères (passée)");
  Object.assign(S, { step: "home", tplCat: "Amour", tpl: "" }); le("2026-10-15");
});

await test("Saint-Valentin, fêtes des mères et des pères : anciens liens inchangés, nouveaux avec le thème de saison", async () => {
  const OCC = PAGE.lire("OCC"), enc = PAGE.lire("encodeData"), dec = PAGE.lire("decodeData");
  for(const [occ, ancien] of [["valentin", "amour"], ["meres", "maman"], ["peres", "papa"]]){
    assert.equal(OCC[occ].theme, ancien, `${occ} : thème de décodage inchangé`);
    const base = { f: "Alex", t: "Sam", o: occ, q: OCC[occ].q, n: "fuit", c: "any", a: { v: "s" }, d: "2027-02-14", h: "20:00" };
    const vieux = await enc({ ...base, th: ancien }), neuf = await enc({ ...base, th: occ });
    assert.equal((await dec(vieux)).th, ancien, `${occ} : un lien au thème ${ancien} se rouvre au thème ${ancien}`);
    assert.equal((await dec(neuf)).th, occ, `${occ} : un lien au thème de saison se rouvre au thème de saison`);
    assert.ok(neuf !== vieux, `${occ} : le thème de saison est écrit dans le lien`);
  }
});

await test("Saint-Valentin et fête des mères : cupidons, coupes, mamans ; flèche qui traverse le cœur", () => {
  const DECOR = PAGE.lire("DECOR"), SIGN = PAGE.lire("SCENES").valentin.sign, ouvert = PAGE.lire("emojiOpen"), le = iso => PAGE.ecrire("SEASON_TODAY", iso);
  for(const e of ["e:👼", "e:🥂", "e:💘", "e:🌹"]) assert.ok(DECOR.valentin.shape.includes(e), `Saint-Valentin : ${e} dans le décor animé`);
  for(const e of ["e:🤰", "e:🤱", "e:👩‍👧", "e:💐"]) assert.ok(DECOR.meres.shape.includes(e), `fête des mères : ${e} dans le décor animé`);
  assert.ok(SIGN.includes('class="sg-float sg-cupid"'), "cupidon dessiné sur l'élément vedette");
  const hampe = SIGN.indexOf('<path class="sg-wire" d="M40.0 142.0'), coeur = SIGN.indexOf('<path class="sg-acc sg-out" d="M130 156'), pointe = SIGN.lastIndexOf('<path class="sg-ink sg-out" d="M232.0 40.0');
  assert.ok(hampe >= 0 && coeur > hampe && pointe > coeur, "la hampe passe derrière le cœur, la pointe ressort devant");
  le("2027-02-01"); assert.ok(ouvert("🥂") && ouvert("💘") && !ouvert("🤰"), "février : coupes et cœur fléché proposés");
  le("2026-12-20"); assert.ok(ouvert("🥂") && !ouvert("💘"), "décembre : coupes (réveillon), pas de cœur fléché");
  le("2027-05-20"); assert.ok(ouvert("🤰") && ouvert("🤱") && ouvert("💐"), "mai : emojis maman proposés");
  le("2026-10-15");
});

await test("Saisons qui se chevauchent : même jour J départagé par l'ordre des modèles", () => {
  const ids = Object.keys(SAISONS), ordre = PAGE.lire("seasonOrder");
  // Seule coïncidence possible : fête des pères (3e dimanche de juin) le 21 juin, jour de la fête de la musique
  const egales = [];
  for(let y = 2000; y <= 2100; y++){
    const jours = ids.map(id => [id, fenetre(id, y).day]);
    for(const [i, [a, da]] of jours.entries()) for(const [b, db] of jours.slice(i + 1)) if(da === db) egales.push(`${y}:${[a, b].sort().join("+")}`);
  }
  assert.ok(egales.length > 0 && egales.every(e => e.endsWith(":musique+peres")), `jours J identiques inattendus : ${egales.filter(e => !e.endsWith(":musique+peres")).join(", ")}`);
  assert.ok(egales.includes("2026:musique+peres") && egales.includes("2037:musique+peres"), "21 juin 2026 et 2037 : fête des pères et fête de la musique");
  PAGE.ecrire("SEASON_TODAY", "2037-06-21");
  assert.equal(PAGE.lire("seasonPick")().t.id, "peres", "même jour J : la fête des pères (avant dans la liste des modèles) a le bandeau");
  assert.equal(PAGE.lire("catTemplates")("Amis")[0].id, "musique", "la fête de la musique reste en tête des Amis");
  assert.equal(PAGE.lire("catTemplates")("Famille")[0].id, "peres", "la fête des pères reste en tête de la Famille");
  PAGE.ecrire("SEASON_TODAY", "2026-10-15");
  assert.equal(ordre("2027-01-06", "2027-01-06", "2027-01-01"), 0, "même jour J : égalité, départagée par l'appelant");
  assert.equal(ordre("2027-01-06", "2027-02-14", "2027-01-01"), -1, "à venir : le plus proche d'abord");
  assert.equal(ordre("2026-12-31", "2027-01-06", "2027-01-02"), 1, "un jour J passé après un jour J à venir");
  assert.equal(ordre("2026-12-25", "2026-12-31", "2027-01-08"), 1, "passés : le plus récent d'abord");
  for(const nom of ["catTemplates", "seasonPick"]) assert.ok(/indexOf\(/.test(PAGE.lire(nom).toString()), `${nom} : départage par l'ordre des modèles`);
});

/* =========================================================
   11. Occasions permanentes (liste révisée le 2026-10-16) et ambiances
   ========================================================= */
titre("11. Occasions permanentes et ambiances");
await test("Occasions proposées à la création : liste révisée ; les autres masquées mais toujours décodées", () => {
  const S = PAGE.lire("S"), OCC = PAGE.lire("OCC"), LINK_OCC = PAGE.lire("LINK_OCC"), le = iso => PAGE.ecrire("SEASON_TODAY", iso);
  le("2026-08-15");
  Object.assign(S, { step: 4, occ: "date", tpl: "rdv", from: "Alex", to: "Sam", link: "", moreOpen: true, open: new Set(["occ"]) });
  PAGE.lire("renderCreator")();
  let h = PAGE.zones["#app"].innerHTML;
  const puces = [...h.matchAll(/data-occ="([a-z]+)"/g)].map(m => m[1]);
  assert.deepEqual(puces, ["date", "annivamour", "couple", "weekend", "dinerspecial", "annivfam", "nouvelle", "parrain", "babyshower", "repasfam", "monanniv", "temoin", "evc", "cremaillere", "soiree", "voyage", "fetesurprise", "surprise", "voyagesurprise", "libre"], "puces d'occasion en août (sans les saisons)");
  for(const id of ["mariage", "grands", "sortie", "annivami", "pardon", "juste"]){
    assert.ok(!puces.includes(id), `${id} masquée à la création`);
    assert.ok(OCC[id] && Object.values(LINK_OCC).includes(id), `${id} toujours décodée`);
  }
  PAGE.lire("applyTemplate")("zero"); S.step = 4; PAGE.lire("renderCreator")(); h = PAGE.zones["#app"].innerHTML;
  assert.equal(S.occ, "juste", "« Partir de zéro » garde « Juste comme ça » en coulisse");
  assert.ok(!h.includes('data-occ="juste"'), "« Juste comme ça » : jamais en puce, même choisie");
  S.occ = "grands"; PAGE.lire("renderCreator")(); assert.ok(PAGE.zones["#app"].innerHTML.includes('data-occ="grands" aria-pressed="true"'), "occasion masquée déjà choisie : gardée");
  const tpl = c => PAGE.lire("catTemplates")(c).map(t => t.id);
  assert.deepEqual([tpl("Amour"), tpl("Famille"), tpl("Amis"), tpl("Surprise")], [["rdv", "annivamour", "couple", "weekend", "dinerspecial"], ["annivfam", "nouvelle", "parrain", "babyshower", "repasfam"], ["monanniv", "temoin", "evc", "cremaillere", "soiree", "voyage"], ["fetesurprise", "mystere", "voyagesurprise"]], "modèles permanents (les 4 lots)");
  const TPL = PAGE.lire("TEMPLATES");
  assert.equal(TPL.find(t => t.id === "couple").label, "Notre anniversaire de couple");
  assert.equal(TPL.find(t => t.id === "mystere").label, "Une journée surprise");
  assert.ok(!TPL.some(t => ["grands", "anniv", "diner"].includes(t.id)) && !TPL.some(t => ["sortie", "annivami", "grands", "pardon"].includes(t.occ)), "anciens modèles retirés");
  assert.equal(TPL.find(t => t.id === "soiree").occ, "soiree", "« Une soirée » : nouvelle occasion, plus « Une sortie entre amis »");
  Object.assign(S, { step: "home", occ: "juste", tpl: "", moreOpen: false, open: new Set() }); le("2026-10-15");
});
await test("Ambiances : occasions existantes au thème de décodage inchangé, nouvelles nées avec leur thème", async () => {
  const OCC = PAGE.lire("OCC"), TPL = PAGE.lire("TEMPLATES"), enc = PAGE.lire("encodeData"), dec = PAGE.lire("decodeData");
  for(const [occ, ancien, ambiance] of [["date", "amour", "date"], ["annivfam", "fete", "annivfam"], ["temoin", "amis", "temoin"], ["annivamour", "amour", "annivamour"], ["couple", "amour", "couple"], ["surprise", "mystere", "journeesurprise"]]){
    assert.equal(OCC[occ].theme, ancien, `${occ} : thème de décodage inchangé`);
    assert.equal(OCC[occ].createTheme, ambiance, `${occ} : ambiance à la création`);
    const base = { f: "Alex", t: "Sam", o: occ, q: OCC[occ].q, n: "fuit", c: "any", a: { v: "s" }, d: "2027-02-14", h: "20:00" };
    assert.equal((await dec(await enc({ ...base, th: ancien }))).th, ancien, `${occ} : ancien lien inchangé`);
    assert.equal((await dec(await enc({ ...base, th: ambiance }))).th, ambiance, `${occ} : nouveau lien avec l'ambiance`);
  }
  for(const occ of ["monanniv", "fetesurprise", "weekend", "dinerspecial", "nouvelle", "parrain", "babyshower", "repasfam", "evc", "cremaillere", "soiree", "voyage", "voyagesurprise"]) assert.equal(OCC[occ].theme, occ, `${occ} : née avec son ambiance`);
  for(const t of TPL.filter(t => ["rdv", "annivfam", "monanniv", "temoin", "fetesurprise", "annivamour", "couple", "weekend", "dinerspecial", "nouvelle", "parrain", "babyshower", "repasfam", "evc", "cremaillere", "soiree", "voyage", "mystere", "voyagesurprise"].includes(t.id))){
    assert.equal(t.theme, OCC[t.occ].createTheme || OCC[t.occ].theme, `${t.label} : modèle et occasion donnent la même ambiance`);
    assert.ok(L.THEMES.some(x => x.id === t.theme) && PAGE.lire("SCENES")[t.theme] && PAGE.lire("DECOR")[t.theme], `${t.label} : thème, scène et décor`);
  }
  for(const c of PAGE.lire("HOME_CATS")) assert.equal(PAGE.lire("catTemplates")(c.cat).find(t => !PAGE.lire("SEASONS")[t.occ]).theme, c.theme, `${c.cat} : miniature de l'accueil = ambiance du premier modèle`);
});
await test("Introductions : 2 cartes par occasion gardée (permanente ou de saison), courtes, tutoyées, neutres", () => {
  const I = PAGE.lire("INTROS"), IO = PAGE.lire("INTRO_OCC");
  assert.deepEqual(Object.keys(I), ["date", "annivamour", "couple", "weekend", "dinerspecial", "annivfam", "nouvelle", "parrain", "babyshower", "repasfam",
    "monanniv", "temoin", "evc", "cremaillere", "soiree", "voyage", "fetesurprise", "surprise", "voyagesurprise",
    "halloween", "noel", "reveillon", "galette", "valentin", "paques", "meres", "peres", "musique"]);
  for(const [o, c] of Object.entries(IO)){
    assert.ok(PAGE.lire("OCC")[o], `${o} : occasion inconnue`);
    assert.deepEqual(I[o], L.LINK_INTRO[c], `${o} : cartes du code ${c}`);
  }
  for(const t of PAGE.lire("TEMPLATES")) assert.ok(IO[t.occ], `${t.label} : introduction enregistrée (modèles de saison compris)`);
  for(const [id, cartes] of Object.entries(I)){
    assert.equal(cartes.length, 2, `${id} : deux cartes`);
    for(const c of cartes){
      assert.ok(c.length <= 50, `${id} : « ${c} » trop long`);
      assert.ok(!/[→←]| · |(?<![-\p{L}])(vous|votre|vos)(?![-\p{L}])|\b(prête?|invitée?|ravie?)\b/iu.test(c), `${id} : « ${c} »`);
    }
  }
});

/* =========================================================
   12. Introduction scénarisée (cartes après l'enveloppe)
   ========================================================= */
titre("12. Introduction scénarisée");
const avecIntro = (ix = 1, extra = {}) => INV({ ix, ...extra });
const ecranIntro = d => { ouvrir(d); PAGE.lire("renderIntro")(); return PAGE.zones["#app"].innerHTML; };
await test("Écran des cartes : titre focalisable, une seule action principale, « Passer » de 44 px", () => {
  PAGE.vus.length = 0;
  const h = ecranIntro(avecIntro(1));
  assert.match(h, /<h1 class="intro-text" tabindex="-1">J&#39;ai une idée derrière la tête…<\/h1>/, "première carte en titre focalisable");
  assert.ok(PAGE.vus.includes(".intro-text"), "le focus va à la première carte");
  assert.deepEqual(principales(h), ["La suite"]);
  assert.ok(h.includes('id="introSkip"') && h.includes(">Passer</button>"), "bouton « Passer »");
  assert.ok(+(regleCSS(".intro-skip").match(/min-height:(\d+)px/) || [])[1] >= 44, "« Passer » : 44 px au moins");
  assert.ok(/data-card="1" aria-hidden="true"/.test(h), "la carte suivante est cachée aux lecteurs d'écran");
  assert.ok(regleCSS(".intro-card.under .intro-text").includes("opacity:0"), "la carte suivante ne se lit pas par transparence");
  assert.ok(h.includes(PAGE.lire("SAFETY")()), "mention anti-phishing");
  assert.ok(!/[←→]| · /.test(h), "ni flèche ni « · »");
});
await test("Cartes : le prénom remplace {pour}, échappé", () => {
  ouvrir(avecIntro(1, { t: "<b>Sam</b>" }));
  const t = PAGE.lire("introText")("Coucou {pour}, {pour} !");
  assert.equal(t, "Coucou &lt;b&gt;Sam&lt;/b&gt;, &lt;b&gt;Sam&lt;/b&gt; !");
});
await test("Chaque code d'introduction s'affiche (thème de son occasion), cartes courtes", () => {
  const IO = PAGE.lire("INTRO_OCC"), OCC = PAGE.lire("OCC");
  for(const [o, c] of Object.entries(IO)){
    const h = ecranIntro(avecIntro(c, { o, th: OCC[o].createTheme || OCC[o].theme }));
    for(const carte of L.LINK_INTRO[c]) assert.ok(h.includes(PAGE.lire("esc")(carte)), `${o} : « ${carte} » affichée`);
    assert.equal((h.match(/class="intro-card/g) || []).length, L.LINK_INTRO[c].length, `${o} : une carte par texte`);
  }
});
await test("Enveloppe : introduction si le lien en a une, sinon directement la question", () => {
  const src = PAGE.lire("renderEnvelope").toString();
  assert.ok(src.includes("D.ix ? renderIntro : renderInvite"));
});
await test("Le délai du vrai refus démarre à la question, pas pendant l'introduction", () => {
  const src = PAGE.lire("renderIntro").toString() + PAGE.lire("introNext").toString();
  assert.ok(!src.includes("refuseTimer") && !src.includes("showRefuseLink"), "aucune minuterie de refus dans l'introduction");
  assert.ok(src.includes("renderInvite()"), "« Passer » et la dernière carte mènent à la question");
  assert.ok(PAGE.lire("renderInvite").toString().includes("refuseTimer=setTimeout(showRefuseLink, REFUSE_DELAY)"));
});
await test("Trois niveaux d'animation : classe de l'écran, affichage direct en « Aucune »", () => {
  for(const an of ["n", "d", "0"]) assert.ok(ecranIntro(avecIntro(1, { an })).includes(`class="intro-screen anim-${an}"`), `niveau ${an}`);
  assert.ok(PAGE.lire("introNext").toString().includes('invAnim()==="0") top.remove()'), "« Aucune » : la carte disparaît sans attendre");
  assert.ok(regleCSS(".intro-screen.anim-0 .intro-card,.intro-screen.anim-0 .intro-text").includes("transition:none"), "« Aucune » : aucune transition");
  assert.ok(!/\.intro-screen\.anim-0[^{]*\{[^}]*animation:(?!none)/.test(CSS), "« Aucune » : aucune animation");
});
await test("Rappel d'agenda : jamais d'introduction (directement la carte)", () => {
  const src = PAGE.lire("route").toString();
  assert.ok(src.includes("if(D.rv){ Sound.init(); renderReminder(); } else renderEnvelope();"));
});
await test("Création : introduction activée avec un modèle, absente en partant de zéro, désactivable", async () => {
  const S = PAGE.lire("S"), app = PAGE.lire("applyTemplate"), lien = PAGE.lire("buildLink"), dec = PAGE.lire("decodeData");
  const lire = async () => { const u = await lien(); return dec(u.slice(u.indexOf("#i=") + 3)); };
  Object.assign(S, { from: "Alex", to: "Sam", date: "2027-10-31", time: "20:00", choose: false, mode: "one" });
  app("halloween"); assert.equal((await lire()).ix, 20, "Halloween : code 20");
  app("rdv"); assert.equal((await lire()).ix, 1, "Proposer un date : code 1");
  S.intro = false; assert.equal((await lire()).ix, undefined, "désactivée : rien dans le lien");
  app("zero"); assert.equal((await lire()).ix, undefined, "partir de zéro : pas d'introduction");
  S.occ = "libre"; S.occFree = "Fête"; S.intro = true; assert.equal((await lire()).ix, undefined, "occasion sans introduction : rien dans le lien");
  app("rdv"); Object.assign(S, { step: 4, link: "" }); PAGE.lire("renderCreator")();
  const h = PAGE.zones["#app"].innerHTML;
  assert.ok(h.includes('id="intro" checked') && h.includes("Montrer deux cartes avant la question"), "case à cocher dans « Les mots »");
  assert.ok(h.includes("<b>Introduction</b><span>« J&#39;ai une idée derrière la tête… » puis « Et elle te concerne. »</span>"), "récapitulatif");
  Object.assign(S, { step: "home", occ: "juste", tpl: "", intro: false });
});
await test("« Voir un exemple » montre l'introduction", () => {
  assert.equal(PAGE.lire("demoData")().ix, PAGE.lire("INTRO_OCC").date);
});

/* =========================================================
   13. Logo de saison : décor du « ? » et icône de l'onglet pendant les grands événements
   ========================================================= */
titre("13. Logo de saison");
const LOGO = PAGE.lire("LOGO_PERIODS"), logoA = PAGE.lire("logoAt"), logoH = PAGE.lire("logoHTML"), fav = PAGE.lire("logoFavicon"), fenLogo = PAGE.lire("periodWindow");
await test("Périodes attendues (dates fixes, à cheval sur deux années, Pâques et fêtes calculées)", () => {
  const attendu = [
    ["rose", 2026, "2026-10-01", "2026-10-31"], ["halloween", 2026, "2026-10-20", "2026-11-05"], ["noel", 2026, "2026-12-01", "2026-12-26"],
    ["reveillon", 2026, "2026-12-27", "2027-01-05"], ["galette", 2027, "2027-01-06", "2027-01-31"], ["valentin", 2027, "2027-02-01", "2027-02-15"],
    ["paques", 2026, "2026-03-29", "2026-04-06"], ["paques", 2027, "2027-03-21", "2027-03-29"], ["paques", 2038, "2038-04-18", "2038-04-26"],
    ["meres", 2026, "2026-05-24", "2026-06-01"], ["meres", 2020, "2020-05-31", "2020-06-08"],
    ["peres", 2026, "2026-06-14", "2026-06-22"], ["peres", 2025, "2025-06-08", "2025-06-16"], ["musique", 2026, "2026-06-15", "2026-06-21"]
  ];
  for(const [id, y, from, to] of attendu){ const w = fenLogo(LOGO[id], y); assert.deepEqual([w.from, w.to], [from, to], `${id} ${y}`); }
});
await test("Mêmes jours J que le calendrier des saisons", () => {
  for(const id of Object.keys(LOGO)) if(SAISONS[id]) for(const y of [2026, 2027, 2038]) assert.equal(fenLogo(LOGO[id], y).day, fenetre(id, y).day, `${id} ${y}`);
});
await test("Premier et dernier jour inclus, veille et lendemain exclus, de 2000 à 2100", () => {
  for(const id of Object.keys(LOGO)) for(let y = 2000; y <= 2100; y++){
    const w = fenLogo(LOGO[id], y);
    assert.ok(logoA(w.from).includes(id) && logoA(w.to).includes(id), `${id} ${y} : ouverte du ${w.from} au ${w.to}`);
    assert.ok(!logoA(decale(w.from, -1)).includes(id) && !logoA(decale(w.to, 1)).includes(id), `${id} ${y} : fermée la veille et le lendemain`);
  }
});
await test("Chevauchements : décors combinés, jamais deux décors à la même place (2000 à 2100)", () => {
  const cas = { "2026-10-19": ["rose"], "2026-10-20": ["rose", "halloween"], "2026-10-31": ["rose", "halloween"], "2026-11-01": ["halloween"],
    "2026-11-06": [], "2026-12-26": ["noel"], "2026-12-27": ["reveillon"], "2027-01-05": ["reveillon"], "2027-01-06": ["galette"],
    "2027-02-15": ["valentin"], "2027-02-16": [], "2026-06-16": ["peres", "musique"], "2020-06-08": ["meres"], "2026-08-15": [] };
  for(const [iso, ids] of Object.entries(cas)) assert.deepEqual(logoA(iso), ids, iso);
  const vus = new Set();
  for(let t = Date.UTC(2000, 0, 1); t <= Date.UTC(2100, 11, 31); t += 864e5){
    const ids = logoA(new Date(t).toISOString().slice(0, 10)); if(ids.length < 2 || vus.has(ids.join())) continue;
    vus.add(ids.join());
    const places = ids.flatMap(id => (LOGO[id].deco || []).map(d => d[0]));
    assert.equal(new Set(places).size, places.length, `${ids.join(" + ")} : deux décors à la même place`);
  }
  assert.ok(vus.has("rose,halloween") && vus.has("peres,musique"), "chevauchements rencontrés");
});
await test("Hors période : le logo habituel, inchangé ; icône de l'onglet habituelle", () => {
  assert.equal(logoH("2026-08-15"), `<a class="logo" href="./">Ose Demander<span class="q">?</span></a>`);
  assert.equal(fav("2026-08-15"), null);
});
await test("Chaque période : décor, texte pour les lecteurs d'écran, icône de l'onglet propre", () => {
  const icones = new Set();
  for(const id of Object.keys(LOGO)){
    const iso = fenLogo(LOGO[id], 2027).day, ids = logoA(iso), h = logoH(iso);
    assert.ok(ids.includes(id), `${id} ouverte le ${iso}`);
    assert.ok(h.includes(`aria-label="Ose Demander, édition ${PAGE.lire("esc")(PAGE.lire("logoName")(ids))}"`), `${id} : texte pour les lecteurs d'écran`);
    for(const [place, art] of LOGO[id].deco || []) assert.ok(h.includes(`class="lg-deco lg-${place} lg-a-${art}" viewBox="${PAGE.lire("LOGO_ART")[art][0]}" aria-hidden="true"`), `${id} : ${art}`);
    assert.equal((h.match(/<svg/g) || []).length, (h.match(/aria-hidden="true" focusable="false"/g) || []).length, `${id} : décors cachés aux lecteurs d'écran`);
    assert.ok(!/[←→]| · /.test(h), `${id} : ni flèche ni « · »`);
    let seul = fenLogo(LOGO[id], 2027).from; while(logoA(seul).join() !== id) seul = decale(seul, 1); // un jour où elle est seule
    const f = fav(seul); assert.ok(f.startsWith("data:image/svg+xml,"), `${id} : icône SVG`); icones.add(f);
  }
  assert.equal(icones.size, Object.keys(LOGO).length, "une icône différente par période");
  for(const f of icones){
    const n = (decodeURIComponent(f).match(/<svg/g) || []).length;
    assert.ok(n === 2 || n === 3, "l'enveloppe, le motif au centre du cachet, au plus un accessoire sur le coin");
  }
});
await test("Chevauchements : l'icône de l'onglet montre l'événement dont le jour J est le plus proche", () => {
  const principal = PAGE.lire("logoMain");
  assert.equal(principal("2026-10-19"), "rose");
  assert.equal(principal("2026-10-25"), "halloween", "fin octobre : Halloween");
  assert.equal(fav("2026-10-25"), fav("2026-11-02"), "même icône qu'Halloween seul");
  assert.equal(principal("2026-06-16"), "peres", "égalité (21 juin) : l'ordre de LOGO_PERIODS");
  assert.equal(principal("2028-06-17"), "peres"); assert.equal(principal("2028-06-20"), "musique");
  assert.equal(principal("2026-08-15"), null);
  assert.ok(logoH("2026-10-25").includes('aria-label="Ose Demander, édition Octobre rose et Halloween"'), "chevauchement : les deux noms");
  assert.ok(logoH("2027-02-10").includes("lg-nodot") && logoH("2026-10-25").includes("lg-nodot") && !logoH("2026-12-10").includes("lg-nodot"), "le point disparaît seulement quand un décor le remplace");
});
await test("Octobre rose : ruban cliquable vers la page de la Ligue contre le cancer, dans un nouvel onglet", () => {
  const h = logoH("2026-10-05");
  assert.ok(h.includes(`<a class="lg-ribbon lg-anim" href="https://www.ligue-cancer.net/nos-missions/le-depistage-du-cancer/depistage-du-cancer-du-sein" target="_blank" rel="noopener noreferrer"`));
  assert.ok(h.includes('aria-label="Octobre rose : s&#39;informer sur le dépistage du cancer du sein (nouvel onglet)"') || h.includes("aria-label=\"Octobre rose : s'informer sur le dépistage du cancer du sein (nouvel onglet)\""));
  assert.ok(h.indexOf("lg-ribbon") > h.indexOf("</a>"), "le ruban est un lien à part (pas un lien dans le lien)");
  assert.ok(+(regleCSS(".lg-ribbon").match(/min-height:(\d+)px/) || [])[1] >= 44, "ruban : 44 px de haut");
  assert.ok(!logoH("2026-11-02").includes("lg-ribbon"), "pas de ruban hors octobre");
});
await test("Animation au survol : absente en « Aucune », coupée par « moins de mouvement »", () => {
  assert.ok(logoH("2026-10-25", true).includes('class="logo lg-anim"'));
  assert.ok(!logoH("2026-10-25", false).includes("lg-anim"), "« Aucune » : pas d'animation");
  assert.ok(/\.lg-anim:hover \.lg-deco[^{]*\{animation:lg-wiggle/.test(CSS), "animation seulement sous .lg-anim");
  assert.ok(!/(^|[\n}])\s*\.lg-(deco|ribbon)[^{]*\{[^}]*animation:/.test(CSS.replace(/\.lg-anim:hover[^{]*\{[^}]*\}/, "")), "aucune animation hors survol");
  assert.ok(CSS.includes("@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}"));
  const S = PAGE.lire("S"); S.anim = "0"; PAGE.ecrire("SEASON_TODAY", "2026-10-25");
  assert.ok(!PAGE.lire("topHTML")(false).includes("lg-anim"), "en-tête : réglage d'animation de l'invitation respecté");
  S.anim = "n"; assert.ok(PAGE.lire("topHTML")(false).includes("édition Octobre rose et Halloween"), "en-tête : logo de la date du jour");
  PAGE.ecrire("SEASON_TODAY", "2026-10-15");
});

/* =========================================================
   14. Enveloppes décorées : décor et cachet selon l'occasion (jamais la date), rien dans le lien
   ========================================================= */
titre("14. Enveloppes décorées");
const DECO = PAGE.lire("ENV_DECO"), sceau = PAGE.lire("sealHTML"), decoEnv = PAGE.lire("envDecoHTML");
const enveloppe = (extra = {}) => { ouvrir(INV(extra)); PAGE.lire("renderEnvelope")(); const h = PAGE.zones["#app"].innerHTML; return h.slice(h.indexOf('class="envelope'), h.indexOf("</button>", h.indexOf('class="envelope'))); };
await test("Les 9 occasions saisonnières ont leur décor ; cachets citrouille, cœur, doré, couronne", () => {
  assert.deepEqual(Object.keys(DECO).sort(), ["galette", "halloween", "meres", "musique", "noel", "paques", "peres", "reveillon", "valentin"]);
  for(const o of Object.keys(DECO)) assert.ok(PAGE.lire("OCC")[o] && SAISONS[o], `${o} : occasion saisonnière`);
  const formes = { halloween: "pumpkin", valentin: "heart", reveillon: "gold", galette: "crown" };
  for(const [o, f] of Object.entries(formes)) assert.ok(enveloppe({ o, th: o }).includes(`class="seal shaped seal-${f} "`), `${o} : cachet ${f}`);
});
await test("Halloween : toiles dans les coins, araignée qui descend du rabat, cachet citrouille", () => {
  const h = enveloppe({ o: "halloween", th: "halloween" });
  assert.equal((h.match(/class="ed-web"/g) || []).length, 2, "deux toiles");
  assert.ok(h.includes('class="ed-thread"') && h.includes('class="ed-spider"'), "araignée au bout de son fil");
  assert.ok(h.includes("seal-pumpkin"));
});
await test("Le décor suit l'occasion, jamais la date du jour", () => {
  const vus = new Set();
  for(const iso of ["2026-10-31", "2027-04-15", "2027-08-15"]){ PAGE.ecrire("SEASON_TODAY", iso); vus.add(enveloppe({ o: "halloween", th: "base" })); }
  PAGE.ecrire("SEASON_TODAY", "2026-10-15");
  assert.equal(vus.size, 1, "même enveloppe toute l'année");
  assert.ok([...vus][0].includes("env-deco"), "décor même avec un autre thème que celui de l'occasion");
});
await test("Occasions sans décor : enveloppe inchangée", () => {
  const h = enveloppe({ o: "date", th: "amour" });
  assert.ok(!h.includes("env-deco") && !h.includes("shaped"));
  assert.ok(h.includes('<span class="seal " aria-hidden="true">A</span>'), "cachet habituel à l'initiale");
  assert.ok(enveloppe({ o: "date", th: "amour", em: "🌹" }).includes('<span class="seal emoji" aria-hidden="true">🌹</span>'), "cachet habituel à l'emoji");
});
await test("Occasions Surprise : enveloppe neutre, cachet 💌 même avec un emoji choisi", () => {
  for(const o of ["fetesurprise", "surprise", "voyagesurprise"]){
    const h = enveloppe({ o, th: "mystere", em: "🎁" });
    assert.ok(h.includes('<span class="seal emoji" aria-hidden="true">💌</span>') && !h.includes("🎁"), `${o} : 💌`);
    assert.ok(!h.includes("env-deco"), `${o} : pas de décor`);
  }
  const tpl = PAGE.lire("TEMPLATES").filter(t => t.cat === "Surprise").map(t => t.occ).sort();
  assert.deepEqual(tpl, [...PAGE.lire("ENV_NEUTRAL")].sort(), "toutes les occasions de la catégorie Surprise");
});
await test("Emoji ou initiale gardés sur le cachet décoré", () => {
  assert.ok(enveloppe({ o: "halloween", th: "halloween", em: "🎃" }).includes('<span class="seal-t">🎃</span>'));
  assert.ok(enveloppe({ o: "valentin", th: "valentin" }).includes('<span class="seal-t">A</span>'));
  assert.ok(sceau("halloween", "", "<").includes('<span class="seal-t">&lt;</span>'), "initiale échappée");
});
await test("Décor : caché aux lecteurs d'écran, sur les bords, effacé à l'ouverture (prénom lisible)", () => {
  for(const o of Object.keys(DECO)){
    const d = decoEnv(o, "n");
    assert.ok(d.startsWith('<svg class="env-deco ed-n" viewBox="0 0 300 200" aria-hidden="true" focusable="false">'), o);
    assert.ok(!/\sid="/.test(d), `${o} : aucun identifiant (pas de doublon possible)`);
    assert.ok(d.length < 4000, `${o} : dessin compact (${d.length} caractères)`);
  }
  assert.ok(regleCSS(".envelope.open .env-deco").includes("opacity:0"), "effacé à l'ouverture");
  assert.ok(regleCSS(".env-deco").includes("pointer-events:none"), "ne gêne pas le toucher de l'enveloppe");
});
await test("Trois niveaux d'animation : classe du calque, rien en « Aucune » ni avec « moins de mouvement »", () => {
  for(const an of ["n", "d", "0"]) assert.ok(enveloppe({ o: "noel", th: "noel", an }).includes(`class="env-deco ed-${an}"`), an);
  assert.ok(!/\.ed-0[^{]*\{[^}]*animation/.test(CSS), "aucune animation en « Aucune »");
  for(const r of CSS.match(/[^}]*\{[^}]*animation:ed-[^}]*\}/g) || []) assert.ok(/\.ed-[nd]\b|\.wiggle|\.beat-d/.test(r), `animation seulement en n ou d : ${r.trim().slice(0, 60)}`);
});
await test("Décors toujours derrière le contenu et transparents aux clics (scènes, cachets, enveloppe, logo)", () => {
  // Le contenu passe au-dessus des couches fixes du décor
  assert.ok(regleCSS(".wrap,.inv").includes("position:relative;z-index:1"), "création et invitation au-dessus du décor");
  for(const sel of [".env-screen", ".intro-screen"]) assert.ok(/position:relative;z-index:1/.test(regleCSS(sel)), `${sel} au-dessus du décor`);
  // Toute couche décorative laisse passer les clics
  for(const sel of ["#scene", "#decor", "#confetti", ".scene-sign", ".env-deco", ".seal-shape", ".lg-deco"])
    assert.ok(regleCSS(sel).includes("pointer-events:none"), `${sel} : pointer-events:none`);
  // Un dessin en position absolue reste dans son cachet : le cachet de l'aperçu ne doit jamais être « static »
  // (bug du 2026-10-17 : la citrouille du cachet Halloween recouvrait tout le formulaire de l'aperçu)
  assert.ok(regleCSS(".seal-shape").includes("position:absolute"));
  for(const sel of [".seal", ".pv-env .seal"]) assert.ok(/position:(relative|absolute)/.test(regleCSS(sel)), `${sel} : conteneur positionné`);
  assert.ok(!/position:static/.test(regleCSS(".pv-env .seal")));
});
await test("Aperçu de la création : même cachet que l'enveloppe", () => {
  const S = PAGE.lire("S");
  Object.assign(S, { step: 4, from: "Alex", to: "Sam", occ: "halloween", em: "", link: "" });
  PAGE.lire("renderCreator")();
  assert.ok(PAGE.zones["#app"].innerHTML.includes('class="seal shaped seal-pumpkin "'));
  Object.assign(S, { step: "home", occ: "juste" });
});
await test("Rien ne change dans les liens : le décodage ignore le décor", () => {
  for(const nom of ["sanitize", "unpackLink", "packLink", "decodeData", "encodeData"]) assert.ok(!/ENV_DECO|sealHTML|envDeco/.test(PAGE.lire(nom).toString()), nom);
});

/* =========================================================
   15. Partager la surprise : version en lecture seule, montrée par la personne invitée après son Oui
   ========================================================= */
titre("15. Partager la surprise");
const partage = PAGE.lire("shareData");
const COMPLETE = () => INV({ m: "Prépare ton plus beau sourire.", mh: 1, a: { v: "r", h: "Tu vas adorer", at: "2027-02-13T18:00", e: L.scramble("Dîner") },
  l: { v: "v", x: "Restaurant de l'Exemple" }, dt: "Code de la porte 0000", ix: 1, d: undefined, h: undefined, sl: [["2027-02-13", "20:00"], ["2027-02-14", "20:00"]] });
await test("Version partagée : sans canal ni identifiant, sans lieu, détails, message caché ni texte brouillé", async () => {
  const d = partage(COMPLETE(), 1);
  assert.equal(d.vu, 1); assert.equal(d.c, "any");
  for(const k of ["ci", "l", "dt", "m", "mh", "ix", "rv", "sl", "pa"]) assert.ok(!(k in d), `« ${k} » retiré`);
  assert.deepEqual(d.a, { v: "s", h: "Tu vas adorer" }, "révélation programmée devenue « Surprise » (indice gardé)");
  assert.deepEqual([d.d, d.h], ["2027-02-14", "20:00"], "seul le créneau choisi");
  const lien = await L.encodeData(d), relu = await L.decodeData(lien);
  assert.deepEqual(relu, d, "le lien se relit à l'identique");
  const txt = JSON.stringify(relu);
  for(const secret of ["06 00 00 00 01", "Exemple", "0000", "sourire", "Dîner"]) assert.ok(!txt.includes(secret), `« ${secret} » absent du lien partagé`);
  assert.ok(!/"e":/.test(txt), "aucun texte brouillé");
});
await test("Version partagée d'un programme : lieux des étapes et point de départ retirés, message visible gardé", () => {
  const d = partage(INV({ a: undefined, m: "À bientôt", me: "Gare de l'Exemple", br: "Des baskets",
    p: [{ h: "10 h", v: "v", a: "Balade", l: "Parc de l'Exemple" }, { h: "16 h", v: "r", i: "Indice", at: "2027-01-01T16:00", e: L.scramble(JSON.stringify({ a: "Musée", l: "Musée de l'Exemple" })) }] }), 0);
  assert.deepEqual(d.p, [{ h: "10 h", v: "v", a: "Balade", l: "" }, { h: "16 h", v: "s", i: "Indice" }]);
  assert.ok(!("me" in d) && d.br === "Des baskets" && d.m === "À bientôt");
});
await test("Liens de référence : version partagée aux formats p et y, partage refusé", () => {
  for(const f of ["p", "y"]) assert.ok(REFERENCES.some(r => r.attendu.vu && r.lien[0] === f), `aucune version partagée au format ${f}`);
  assert.ok(REFERENCES.some(r => r.attendu.pa === 0), "aucun lien avec le partage refusé");
});
await test("Indicateurs stricts : V = 1 et P = 0 seulement", async () => {
  const c = L.packLink(partage(INV(), 0));
  assert.equal(c.V, 1);
  assert.throws(() => L.unpackLink({ ...c, V: 2 })); assert.throws(() => L.unpackLink({ ...c, P: 1 }));
  assert.ok(!("vu" in L.sanitize({ ...INV(), vu: 2 })) && !("pa" in L.sanitize({ ...INV(), pa: 1 })), "valeurs inattendues ignorées");
  assert.equal(L.sanitize({ ...INV(), pa: 0 }).pa, 0);
});
await test("Écran partagé : lecture seule, « Gardé secret 🤫 », une seule action principale, titre focalisable", () => {
  PAGE.vus.length = 0;
  ouvrir(partage(COMPLETE(), 0)); PAGE.lire("renderShared")();
  const h = PAGE.zones["#app"].innerHTML, main = h.slice(h.indexOf('<div class="pop-in">'), h.indexOf('<p class="foot">'));
  assert.ok(h.includes('<h1 class="question" tabindex="-1" style="margin-bottom:8px">Sam a dit oui ! 🎉</h1>'));
  assert.ok(PAGE.vus.includes(".question"), "focus sur le titre");
  assert.deepEqual(principales(h), ["Créer ma propre invitation"]);
  assert.ok(main.includes("<small>Lieu</small><strong>Gardé secret 🤫</strong>"));
  assert.ok(!/id="(yes|no|reply|copyR|refuse)"/.test(h), "aucun moyen de répondre");
  assert.ok(!h.includes("google.com/maps") && !h.includes("sourire"), "ni carte ni message caché");
  assert.ok(main.includes("«&nbsp;Ça te dit un rendez-vous avec moi ?&nbsp;»"), "la question citée, sans guillemet isolé en fin de ligne");
  assert.ok(h.includes(PAGE.lire("SAFETY")()), "mention anti-phishing");
  assert.ok(!/[←→]| · /.test(main), "ni flèche ni « · »");
  assert.ok(PAGE.lire("route").toString().includes("if(D.vu){ Sound.init(); renderShared(); }"), "le lien partagé ouvre cet écran");
});
await test("Après le Oui : « Partager en story » secondaire remplace « Partager la surprise » (plus aucun lien partagé n'est créé ; les anciens s'ouvrent toujours)", () => {
  const actions = (d, slot = null) => { ouvrir(d, slot); return PAGE.lire("actionsHTML")(); };
  const h = actions(INV());
  assert.ok(h.includes('<button type="button" class="btn" data-story="inv">Partager en story</button>'), "bouton secondaire");
  assert.ok(actions(INV({ pa: 0 })).includes("data-story"), "ancien réglage pa:0 : la story ne montre rien de l'invitation, toujours proposée");
  assert.ok(actions(INV({ d: undefined, h: undefined, sl: [["2026-11-14", "20:00"], ["2026-11-21", "20:00"]] })).includes("data-story"), "même avant le choix du créneau");
  assert.ok(!actions(INV({ vu: 1 })).includes("data-story"), "pas sur une version partagée (celle de quelqu'un d'autre)");
  assert.ok(!h.includes("shareSur") && !h.includes("Partager la surprise"));
  const prep = PAGE.lire("prepReminder").toString();
  assert.ok(!prep.includes("shareData"), "plus de lien partagé créé");
  ouvrir(INV()); PAGE.ecrire("remState", "ok");
  const page = PAGE.lire("ticketHTML")(PAGE.lire("afterHTML")("C'est un oui !", ""));
  assert.equal(principales(page).length, 1, "toujours une seule action principale (la réponse)");
});
await test("Création : plus de case « Autoriser le partage de la surprise » (pa n'est plus écrit) ; pa reste décodé pour les anciens liens", async () => {
  const S = PAGE.lire("S"), lien = PAGE.lire("buildLink"), dec = PAGE.lire("decodeData");
  const lire = async () => { const u = await lien(); return dec(u.slice(u.indexOf("#i=") + 3)); };
  Object.assign(S, { from: "Alex", to: "Sam", date: "2027-10-31", time: "20:00", choose: false, mode: "one", occ: "date", ch: "any", chId: "" });
  assert.ok(!("share" in S), "plus de réglage");
  assert.ok(!("pa" in await lire()), "rien dans le lien");
  Object.assign(S, { step: 4, link: "" }); S.open = new Set(["reply"]); PAGE.lire("renderCreator")();
  const h = PAGE.zones["#app"].innerHTML;
  assert.ok(!h.includes("allowShare") && !h.includes("<b>Partage</b>") && !h.includes("Autoriser le partage"), "ni case ni ligne du récapitulatif");
  assert.ok(L.LINK_KEYS.includes("P"), "pa toujours connu du décodage");
  Object.assign(S, { step: "home", occ: "juste" }); S.open = new Set();
});

/* =========================================================
   16. Textes neutres (ni masculin ni féminin pour les personnes)
   ========================================================= */
titre("16. Textes neutres");
await test("Bas des billets : « Invitation créée avec Ose Demander. »", () => {
  ouvrir(INV()); const h = PAGE.lire("ticketHTML")("");
  assert.ok(h.includes("<br>Invitation créée avec Ose Demander.<br>"));
  assert.ok(!/utilisateur d'Ose|créée par un/.test(h));
});
await test("Mentions légales : « la personne qui a créé l'invitation », jamais l'auteur, le créateur ou l'éditeur", () => {
  const ml = readFileSync(RACINE + "mentions-legales.html", "utf8");
  for(const mot of [/l'auteur/i, /créat(eur|rice)/i, /les utilisateurs/i, /l'éditeur/i, /seul responsable/i]) assert.ok(!mot.test(ml), `« ${mot.source} » trouvé`);
  assert.ok(ml.includes("la réponse n'est envoyée qu'à la personne qui a créé l'invitation"));
});

/* =========================================================
   17. Safari (iPhone, iPad, Mac)
   ========================================================= */
titre("17. Safari");
await test("« Tester l'invitation » : l'onglet s'ouvre pendant le toucher, avant toute attente", () => {
  const src = PAGE.lire("bindCreator").toString(), i = src.indexOf('$("#preview")');
  assert.ok(i >= 0, "bouton « Tester l'invitation » branché");
  const bloc = src.slice(i, src.indexOf("});", i));
  assert.ok(bloc.indexOf('window.open("","_blank")') >= 0 && bloc.indexOf('window.open("","_blank")') < bloc.indexOf("await"), "window.open avant le premier await (sinon Safari bloque l'onglet)");
  assert.ok(bloc.includes("w.location.href=url") && bloc.includes("w.opener=null"), "le lien est ensuite chargé dans cet onglet, sans lien vers la page de création");
});
await test("Aucune fenêtre ouverte après une attente ailleurs dans la page", () => {
  const html = readFileSync(RACINE + "index.html", "utf8");
  for(const m of html.matchAll(/await [^;]*;[^\n]*window\.open\(/g)) assert.fail(`window.open après await : ${m[0].slice(0, 80)}`);
});
await test("Champs de date et d'heure : jamais plus larges que leur cadre (Safari sur iPhone)", () => {
  assert.ok(regleCSS(".row2>.field").includes("min-width:0"));
  assert.ok(regleCSS("input.input[type=date],input.input[type=time]").includes("min-width:0;max-width:100%"));
  assert.ok(/@supports \(-webkit-touch-callout:none\)\{\s*input\.input\[type=date\],input\.input\[type=time\]\{-webkit-appearance:none;appearance:none;display:block/.test(CSS), "apparence native retirée sur iPhone et iPad");
});

/* =========================================================
   18. Liens courts : le Worker (worker/src/index.js), testé avec une vraie base SQLite et le vrai schéma
   ========================================================= */
titre("18. Liens courts : le Worker");
// Le module principal du Worker n'exporte que ses gestionnaires ; les règles (limites, SQL) sont dans regles.js
const WORKER_MAIN = await import(new URL("../worker/src/index.js", import.meta.url).href);
const WORKER = { ...(await import(new URL("../worker/src/regles.js", import.meta.url).href)), default: WORKER_MAIN.default };
let sqlite = null; try{ sqlite = await import("node:sqlite"); }catch{}
const SITE = "https://osedemander.fr";
// Base D1 simulée sur SQLite (mêmes appels que D1 : prepare().bind().run() / first())
const baseD1 = () => {
  const db = new sqlite.DatabaseSync(":memory:");
  db.exec(readFileSync(RACINE + "worker/schema.sql", "utf8"));
  let panne = false;
  return { db, panne: v => { panne = v; }, prepare: sql => ({ bind: (...a) => ({
    run: async () => { if(panne) throw new Error("D1_ERROR: quota"); db.prepare(sql.replace(/\?(\d)/g, "?")).run(...a); return { success: true }; },
    first: async () => { if(panne) throw new Error("D1_ERROR: quota"); return db.prepare(sql.replace(/\?(\d)/g, "?")).get(...a) || null; },
    all: async () => { if(panne) throw new Error("D1_ERROR: quota"); return { results: db.prepare(sql.replace(/\?(\d)/g, "?")).all(...a) }; }
  }) }) };
};
const ENV = (extra = {}) => ({ DB: baseD1(), ORIGINES: SITE, ...extra });
const appel = (env, methode, chemin, corps, origine = SITE, ip = "203.0.113.7") => WORKER.default.fetch(new Request("https://ose-liens.exemple.workers.dev" + chemin, {
  method: methode, headers: { ...(origine ? { Origin: origine } : {}), "CF-Connecting-IP": ip, ...(corps !== undefined ? { "Content-Type": "application/json" } : {}) },
  body: corps === undefined ? undefined : typeof corps === "string" ? corps : JSON.stringify(corps) }), env);
const ID_EX = "AAAAAAAAAAAAAAAAAAAAAA", JETON_EX = "B".repeat(43);
const empreinteDe = async j => Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(j))).toString("base64url");
const creer = async (env, id = ID_EX, ct = "Q2hpZmZyZQ", jeton = JETON_EX) => appel(env, "POST", "/v1/liens", { id, ct, del: await empreinteDe(jeton) });
const essaiWorker = (nom, f) => test(nom, async () => { if(!sqlite){ console.log("    (node:sqlite absent : test sauté, Node 22.5 ou plus requis)"); return; } await f(); });

await essaiWorker("Créer puis lire : 201, puis le contenu chiffré tel quel ; doublon refusé (409)", async () => {
  const env = ENV();
  const r = await creer(env); assert.equal(r.status, 201);
  const e = await r.json(); assert.ok(e.expire > Date.now() + 364 * 864e5 && e.expire <= Date.now() + 365 * 864e5, "expiration : 1 an");
  const l = await appel(env, "GET", "/v1/liens/" + ID_EX); assert.equal(l.status, 200); assert.deepEqual(await l.json(), { ct: "Q2hpZmZyZQ" });
  assert.equal((await creer(env, ID_EX, "QXV0cmU")).status, 409, "un lien existant n'est jamais écrasé");
});
await essaiWorker("Contenus refusés : identifiant mal formé, champ inconnu, plus de 16 Ko", async () => {
  const env = ENV(), del = await empreinteDe(JETON_EX);
  assert.equal((await appel(env, "POST", "/v1/liens", { id: "court", ct: "QQ", del })).status, 400);
  assert.equal((await appel(env, "POST", "/v1/liens", { id: ID_EX, ct: "QQ", del, x: 1 })).status, 400);
  assert.equal((await appel(env, "POST", "/v1/liens", { id: ID_EX, ct: "Q+Q=", del })).status, 400, "contenu hors base64url");
  assert.equal((await appel(env, "POST", "/v1/liens", { id: ID_EX, ct: "Q".repeat(WORKER.CT_MAX + 1), del })).status, 413, "16 Ko au plus");
  assert.equal((await appel(env, "POST", "/v1/liens", "x".repeat(WORKER.CORPS_MAX + 1))).status, 413);
  assert.equal((await appel(env, "POST", "/v1/liens", "pas du json")).status, 400);
  assert.equal((await creer(env, ID_EX, "Q".repeat(WORKER.CT_MAX))).status, 201, "exactement 16 Ko : accepté");
});
await essaiWorker("Introuvable : 404 (identifiant inconnu ou mal formé)", async () => {
  const env = ENV();
  assert.equal((await appel(env, "GET", "/v1/liens/" + "Z".repeat(22))).status, 404);
  assert.equal((await appel(env, "GET", "/v1/liens/../../etc")).status, 404);
  assert.equal((await appel(env, "GET", "/autre")).status, 404);
});
await essaiWorker("Suppression : jeton faux refusé (403), bon jeton accepté, puis « supprimé » (410)", async () => {
  const env = ENV(); await creer(env);
  assert.equal((await appel(env, "POST", `/v1/liens/${ID_EX}/supprimer`, { jeton: "C".repeat(43) })).status, 403, "jeton faux");
  assert.equal((await appel(env, "GET", "/v1/liens/" + ID_EX)).status, 200, "toujours lisible après un jeton faux");
  assert.equal((await appel(env, "POST", `/v1/liens/${ID_EX}/supprimer`, { jeton: JETON_EX })).status, 200, "bon jeton");
  const l = await appel(env, "GET", "/v1/liens/" + ID_EX); assert.equal(l.status, 410); assert.deepEqual(await l.json(), { raison: "supprime" });
  assert.equal(env.DB.db.prepare("SELECT ct FROM liens").get().ct, null, "contenu chiffré effacé de la base");
  assert.equal((await appel(env, "POST", `/v1/liens/${ID_EX}/supprimer`, { jeton: JETON_EX })).status, 410, "déjà supprimé");
  assert.equal((await appel(env, "POST", `/v1/liens/${"Z".repeat(22)}/supprimer`, { jeton: JETON_EX })).status, 404);
  assert.equal((await appel(env, "POST", `/v1/liens/${ID_EX}/supprimer`, { jeton: "court" })).status, 400);
});
await essaiWorker("Expiration : 410 « expiré » dès la date passée, contenu effacé par la tâche quotidienne, identifiant oublié un an plus tard", async () => {
  const env = ENV(); await creer(env);
  env.DB.db.prepare("UPDATE liens SET expire = ?").run(Date.now() - 1000);
  const l = await appel(env, "GET", "/v1/liens/" + ID_EX); assert.equal(l.status, 410); assert.deepEqual(await l.json(), { raison: "expire" });
  await WORKER.default.scheduled({}, env);
  assert.deepEqual({ ...env.DB.db.prepare("SELECT ct, etat FROM liens").get() }, { ct: null, etat: "expire" }, "contenu effacé");
  env.DB.db.prepare("UPDATE liens SET expire = ?").run(Date.now() - WORKER.GARDE - 1000);
  await WORKER.default.scheduled({}, env);
  assert.equal(env.DB.db.prepare("SELECT COUNT(*) AS n FROM liens").get().n, 0, "identifiant oublié");
  assert.equal((await appel(env, "GET", "/v1/liens/" + ID_EX)).status, 404);
});
await essaiWorker("CORS limité à osedemander.fr ; aucune réponse mise en cache (no-store)", async () => {
  const env = ENV(), reps = [];
  const o = await appel(env, "OPTIONS", "/v1/liens", undefined); reps.push(o);
  assert.equal(o.status, 204); assert.equal(o.headers.get("Access-Control-Allow-Origin"), SITE);
  const autre = await appel(env, "POST", "/v1/liens", { id: ID_EX, ct: "QQ", del: await empreinteDe(JETON_EX) }, "https://pirate.example"); reps.push(autre);
  assert.equal(autre.status, 403); assert.equal(autre.headers.get("Access-Control-Allow-Origin"), null, "aucune autorisation pour un autre site");
  assert.equal((await appel(env, "GET", "/v1/liens/" + ID_EX, undefined, "http://localhost:8000")).status, 403, "localhost refusé en production");
  reps.push(await creer(env), await appel(env, "GET", "/v1/liens/" + ID_EX), await appel(env, "GET", "/v1/liens/" + "Z".repeat(22)),
    await appel(env, "POST", `/v1/liens/${ID_EX}/supprimer`, { jeton: JETON_EX }), await appel(env, "GET", "/v1/liens/" + ID_EX));
  for(const r of reps) assert.equal(r.headers.get("Cache-Control"), "no-store", `réponse ${r.status} sans no-store`);
  assert.ok(reps.every(r => r.headers.get("Vary") === "Origin"));
});
await essaiWorker("Limite par adresse IP (429) et quota gratuit atteint (503, le site repasse au lien long)", async () => {
  const comptes = new Map(), limiteur = { limit: async ({ key }) => { const n = (comptes.get(key) || 0) + 1; comptes.set(key, n); return { success: n <= 2 }; } };
  const env = ENV({ LIMITE_CREATION: limiteur, LIMITE_LECTURE: limiteur }), del = await empreinteDe(JETON_EX);
  const c = i => appel(env, "POST", "/v1/liens", { id: String(i).padStart(22, "A"), ct: "QQ", del });
  assert.deepEqual([(await c(1)).status, (await c(2)).status, (await c(3)).status], [201, 201, 429]);
  assert.equal((await appel(env, "POST", "/v1/liens", { id: "9".padStart(22, "A"), ct: "QQ", del }, SITE, "198.51.100.9")).status, 201, "autre adresse : pas concernée");
  const env2 = ENV(); env2.DB.panne(true);
  assert.equal((await creer(env2)).status, 503); assert.equal((await appel(env2, "GET", "/v1/liens/" + ID_EX)).status, 503);
});
await test("Worker : le module principal n'exporte que ses gestionnaires (sinon Cloudflare refuse de le lancer)", () => {
  assert.deepEqual(Object.keys(WORKER_MAIN), ["default"]);
  assert.deepEqual(Object.keys(WORKER_MAIN.default).sort(), ["fetch", "scheduled"]);
});
await test("Worker : aucun journal, aucun secret, fichiers locaux ignorés", () => {
  const src = readFileSync(RACINE + "worker/src/index.js", "utf8") + readFileSync(RACINE + "worker/src/regles.js", "utf8"), toml = readFileSync(RACINE + "worker/wrangler.toml", "utf8");
  assert.ok(!/console\.|\.log\(/.test(src.replace(/\/\*[\s\S]*?\*\//g, "")), "aucun console.* dans le Worker");
  assert.ok(/\[observability\]\s*\nenabled = false/.test(toml), "journaux Cloudflare coupés");
  for(const motif of [/api[_-]?token/i, /secret\s*=/i, /password/i, /CLOUDFLARE_API/i, /account_id/i])
    assert.ok(!motif.test(toml) && !motif.test(src), `motif interdit ${motif}`);
  assert.ok(toml.includes('ORIGINES = "https://osedemander.fr"'), "CORS de production : osedemander.fr seulement");
  const gi = readFileSync(RACINE + "worker/.gitignore", "utf8");
  assert.ok(gi.includes(".wrangler/") && gi.includes(".dev.vars"));
});

/* =========================================================
   19. Liens courts : le site (chiffrement, création, ouverture, repli, suppression)
   Le « réseau » du banc envoie les requêtes au vrai Worker (base SQLite) et les enregistre toutes.
   ========================================================= */
titre("19. Liens courts : le site");
const LOCAL = "http://localhost:8000";
const reseau = (env = ENV({ ORIGINES: LOCAL })) => {
  const journal = [];
  const f = async (u, o = {}) => {
    journal.push({ url: u, body: o.body || "", headers: JSON.stringify(o.headers || {}) });
    assert.equal(o.cache, "no-store", "requête sans cache"); assert.equal(o.credentials, "omit");
    return WORKER.default.fetch(new Request(u.replace("http://localhost:8787", "https://ose-liens.exemple.workers.dev"),
      { method: o.method || "GET", headers: { ...(o.headers || {}), Origin: LOCAL, "CF-Connecting-IP": "203.0.113.9" }, body: o.body }), env);
  };
  return { env, journal, f };
};
const brancher = r => PAGE.ecrire("shortFetch", r.f);
const CODE_EX = async (extra = {}) => (await L.encodeData(INV(extra)));
await essaiWorker("Chiffrement : aller-retour, clé et identifiant de 128 bits, contenu lié à son identifiant", async () => {
  const seal = PAGE.lire("sealShort"), open = PAGE.lire("openShort"), code = await CODE_EX();
  const s = await seal(code);
  assert.match(s.id, /^[A-Za-z0-9_-]{22}$/); assert.match(s.key, /^[A-Za-z0-9_-]{22}$/);
  assert.equal(Buffer.from(s.key, "base64url").length, 16, "clé de 128 bits"); assert.equal(Buffer.from(s.id, "base64url").length, 16, "identifiant de 128 bits");
  assert.equal(await open(s.id, s.key, s.ct), code);
  assert.ok(!s.ct.includes(code.slice(1, 30)), "contenu illisible");
  await assert.rejects(open("B".repeat(22), s.key, s.ct), "déplacé sous un autre identifiant : refusé");
  await assert.rejects(open(s.id, (await seal(code)).key, s.ct), "autre clé : refusée");
  const s2 = await seal(code); assert.notEqual(s2.id, s.id); assert.notEqual(s2.ct, s.ct, "chaque lien a sa clé et son IV");
});
await essaiWorker("Création : lien #s=ID.CLÉ, la clé et l'invitation en clair ne partent jamais", async () => {
  const r = reseau(); brancher(r);
  const code = await CODE_EX(), sh = await PAGE.lire("createShort")(code, LOCAL + "/");
  assert.ok(sh, "lien court créé");
  const [, id, key] = sh.link.match(/^http:\/\/localhost:8000\/#s=([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{22})$/) || [];
  assert.ok(id && key, `format osedemander.fr/#s=ID.CLÉ : ${sh.link}`);
  assert.match(sh.jeton, /^[A-Za-z0-9_-]{43}$/);
  for(const req of r.journal){
    for(const secret of [key, sh.jeton, code.slice(1, 40), "Alex", "Sam"]) assert.ok(!(req.url + req.body + req.headers).includes(secret), `« ${secret.slice(0, 12)}… » envoyé au service`);
  }
  const ligne = r.env.DB.db.prepare("SELECT ct, del FROM liens WHERE id = ?").get(id);
  assert.ok(ligne && !ligne.ct.includes(code.slice(1, 30)), "la base ne contient que du chiffré");
  assert.equal(ligne.del, Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(sh.jeton))).toString("base64url"), "seulement l'empreinte du jeton");
  assert.equal(await PAGE.lire("readShort")(id, key), code, "relu à l'identique");
});
await essaiWorker("Repli sur le lien long : service absent, quota atteint (503), limite (429), délai dépassé, contenu trop gros", async () => {
  const cs = PAGE.lire("createShort"), code = await CODE_EX();
  for(const [nom, f] of [["réseau", async () => { throw new TypeError("Failed to fetch"); }], ["délai", async () => { throw new DOMException("délai", "AbortError"); }],
    ["503", async () => new Response("{}", { status: 503 })], ["429", async () => new Response("{}", { status: 429 })], ["400", async () => new Response("{}", { status: 400 })]]){
    PAGE.ecrire("shortFetch", f); assert.equal(await cs(code, LOCAL + "/"), null, nom);
  }
  const r = reseau(); brancher(r);
  assert.equal(await cs("y" + "A".repeat(8000), LOCAL + "/"), null, "plus long que MAX_LINK : lien long");
  assert.equal(await cs("pas un code", LOCAL + "/"), null);
  assert.equal(r.journal.length, 0, "rien n'est envoyé dans ces cas");
  assert.ok(PAGE.lire("route").toString().includes("readShort(ms[1], ms[2])"));
  const make = PAGE.lire("bindCreator").toString();
  assert.ok(make.includes("S.link = sh ? sh.link : long;") && make.includes("addToHistory(long, sh, notif)"), "création : le court si possible, sinon le long ; l'historique garde les deux");
});
// Ouvre un lien comme la page : location.hash puis route() ; renvoie le HTML affiché
const ouvrirLien = async lien => { PAGE.lire("location").hash = lien.slice(lien.indexOf("#")); await PAGE.lire("route")(); const h = PAGE.zones["#app"].innerHTML; PAGE.lire("location").hash = ""; return h; };
await essaiWorker("Ouverture d'un lien court : l'invitation, validée par sanitize", async () => {
  const r = reseau(); brancher(r);
  const sh = await PAGE.lire("createShort")(await CODE_EX(), LOCAL + "/");
  const h = await ouvrirLien(sh.link);
  assert.ok(h.includes('class="envelope') && h.includes("Alex t'a envoyé une invitation"), "enveloppe de l'invitation");
  assert.equal(PAGE.lire("D").f, "Alex");
  // Contenu chiffré valide mais invitation piégée : refusée par sanitize (« incomplet »)
  const seal = PAGE.lire("sealShort"), piege = "x" + Buffer.from(JSON.stringify({ f: "<b>", t: "Sam" })).toString("base64url"), s = await seal(piege);
  await r.env.DB.prepare(WORKER.SQL.creer).bind(s.id, s.ct, "D".repeat(43), Date.now() + 1e9).run();
  assert.ok((await ouvrirLien(`${LOCAL}/#s=${s.id}.${s.key}`)).includes("Ce lien est incomplet"));
  const s2 = await seal("<script>alert(1)</script>");
  await r.env.DB.prepare(WORKER.SQL.creer).bind(s2.id, s2.ct, "D".repeat(43), Date.now() + 1e9).run();
  assert.ok((await ouvrirLien(`${LOCAL}/#s=${s2.id}.${s2.key}`)).includes("Ce lien est incomplet"), "contenu qui n'est pas un code d'invitation : refusé");
});
await essaiWorker("Messages clairs : introuvable, expiré, supprimé, incomplet (clé fausse), service muet (avec « Réessayer »)", async () => {
  const r = reseau(); brancher(r);
  const sh = await PAGE.lire("createShort")(await CODE_EX(), LOCAL + "/"), [, id, key] = sh.link.match(/#s=([^.]+)\.(.+)$/);
  const titre = h => (h.match(/<h1 class="question" tabindex="-1">([^<]+)<\/h1>/) || [])[1];
  assert.equal(titre(await ouvrirLien(`${LOCAL}/#s=${"Z".repeat(22)}.${key}`)), "Ce lien est introuvable");
  assert.equal(titre(await ouvrirLien(`${LOCAL}/#s=${id}.${"A".repeat(22)}`)), "Ce lien est incomplet", "clé abîmée");
  r.env.DB.db.prepare("UPDATE liens SET expire = ? WHERE id = ?").run(Date.now() - 1, id);
  assert.equal(titre(await ouvrirLien(sh.link)), "Cette invitation a expiré");
  const sh2 = await PAGE.lire("createShort")(await CODE_EX(), LOCAL + "/");
  assert.equal(await PAGE.lire("deleteShort")(sh2.id, sh2.jeton), "ok");
  const h = await ouvrirLien(sh2.link);
  assert.equal(titre(h), "Cette invitation a été supprimée"); assert.ok(h.includes("La personne qui t'a envoyé cette invitation l'a retirée."));
  PAGE.ecrire("shortFetch", async () => { throw new TypeError("Failed to fetch"); });
  const muet = await ouvrirLien(sh2.link);
  assert.equal(titre(muet), "Le service ne répond pas");
  assert.deepEqual(principales(muet), ["Créer ma propre invitation"], "une seule action principale");
  assert.ok(muet.includes('<button type="button" class="btn" id="retry">Réessayer</button>'), "« Réessayer » en action secondaire");
  for(const k of ["introuvable", "expire", "supprime", "incomplet"]){ PAGE.lire("renderLinkError")(k); assert.equal(principales(PAGE.zones["#app"].innerHTML).length, 1, k); }
});
await essaiWorker("Suppression du lien en ligne : jeton faux refusé, bon jeton accepté, lien supprimé qui l'annonce", async () => {
  const r = reseau(); brancher(r);
  const del = PAGE.lire("deleteShort"), sh = await PAGE.lire("createShort")(await CODE_EX(), LOCAL + "/");
  assert.equal(await del(sh.id, "E".repeat(43)), "jeton", "jeton faux : refusé");
  assert.equal(await PAGE.lire("readShort")(sh.id, sh.link.split(".").pop()), await CODE_EX(), "toujours lisible après un jeton faux");
  assert.equal(await del(sh.id, sh.jeton), "ok");
  assert.equal(await del(sh.id, sh.jeton), "deja");
  await assert.rejects(PAGE.lire("readShort")(sh.id, sh.link.split(".").pop()), e => e.kind === "supprime");
  PAGE.ecrire("shortFetch", async () => { throw new TypeError("Failed to fetch"); });
  assert.equal(await del(sh.id, sh.jeton), "reseau");
  const src = PAGE.lire("unpublishShort").toString();
  assert.ok(src.includes("confirmSheet(") && src.indexOf("confirmSheet(") < src.indexOf("deleteShort("), "confirmation avant la suppression");
  assert.ok(src.includes("gone:true"), "l'historique note la suppression");
});
await test("« Mes invitations » : lien court, lien complet et jeton validés strictement ; bouton « Supprimer le lien en ligne »", () => {
  const ok = PAGE.lire("validEntry"), base = { id: "abc123", from: "Alex", to: "Sam", occ: "date", when: [["2026-11-14", "20:00"]], created: "2026-10-17T10:00:00.000Z" };
  const court = `${LOCAL}/#s=${"A".repeat(22)}.${"B".repeat(22)}`, long = `${LOCAL}/#i=yAAAA`;
  assert.ok(ok({ ...base, link: long }), "lien long seul");
  assert.ok(ok({ ...base, link: court, long, jeton: "C".repeat(43) }), "lien court, lien complet, jeton");
  assert.ok(ok({ ...base, link: court, long, jeton: "C".repeat(43), gone: true }), "supprimé en ligne");
  assert.ok(!ok({ ...base, link: court }), "lien court sans lien complet : refusé");
  assert.ok(!ok({ ...base, link: court, long: court }), "le lien complet doit être un #i=");
  assert.ok(!ok({ ...base, link: court, long, jeton: "court" }), "jeton mal formé");
  assert.ok(!ok({ ...base, link: court, long, gone: "oui" }));
  assert.ok(!ok({ ...base, link: long, jeton: "C".repeat(43) }), "jeton sans lien court");
  assert.ok(!ok({ ...base, link: `${LOCAL}/#s=court.cle` }));
  const rh = PAGE.lire("histCardEnv").toString(); // carte d'une invitation envoyée (onglet Envoyées)
  assert.ok(rh.includes('${it.jeton && !it.gone ? `<button type="button" class="btn sm danger" data-act="unpub">${Tx("Supprimer le lien en ligne")}</button>` : ""}'));
  assert.ok(PAGE.lire("duplicateInvitation").toString().includes("linkData(invLink(it))"), "dupliquer relit le lien complet (sans le service)");
});

/* =========================================================
   20. Liens courts du rappel d'agenda et de « Partager la surprise » (chacun son contenu allégé, chiffré)
   ========================================================= */
titre("20. Liens courts du rappel et du partage");
const attendre = async cond => { for(let i = 0; i < 200 && !cond(); i++) await new Promise(r => setTimeout(r, 10)); };
const relire = async lien => { const [, id, key] = lien.match(/#s=([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{22})$/) || []; assert.ok(id, `lien court attendu : ${lien.slice(0, 60)}`); return L.decodeData(await PAGE.lire("readShort")(id, key)); };
const apresOuiCourt = async d => { ouvrir(d); PAGE.ecrire("remState", "wait"); PAGE.lire("prepReminder")(); await attendre(() => PAGE.lire("remState") !== "wait"); return [PAGE.lire("remLink")]; };
await essaiWorker("Après le Oui : le rappel en lien court, avec son propre contenu allégé ; plus aucun lien de partage déposé", async () => {
  const r = reseau(); brancher(r);
  const d = INV({ m: "Secret", mh: 1, l: { v: "v", x: "Restaurant de l'Exemple" } });
  const [rem] = await apresOuiCourt(d);
  const dr = await relire(rem);
  assert.deepEqual(dr, PAGE.lire("reminderData")(d, null), "rappel : contenu de reminderData");
  assert.equal(dr.rv, 1); assert.ok(!("ci" in dr), "rappel : sans le numéro du créateur");
  assert.equal(r.journal.filter(q => q.body.includes('"ct"')).length, 1, "un seul dépôt : le rappel");
  for(const req of r.journal) assert.ok(!req.body.includes("Restaurant") && !req.url.includes(rem.split(".").pop()), "rien en clair, aucune clé envoyée");
});
await essaiWorker("Repli : service muet, le rappel garde le lien complet ; exemple : jamais de dépôt", async () => {
  PAGE.ecrire("shortFetch", async () => { throw new TypeError("Failed to fetch"); });
  const [rem] = await apresOuiCourt(INV());
  assert.ok(rem.includes("#i="), "lien complet");
  assert.equal((await L.decodeData(rem.split("#i=")[1])).rv, 1);
  const r = reseau(); brancher(r); PAGE.ecrire("EXAMPLE", true);
  const [rem2] = await apresOuiCourt(INV());
  PAGE.ecrire("EXAMPLE", false);
  assert.ok(rem2.includes("#i=") && r.journal.length === 0, "mode exemple : rien n'est déposé");
});
await essaiWorker("Carte ouverte depuis un lien de rappel court : ce même lien va dans l'agenda (aucun nouveau dépôt)", async () => {
  const r = reseau(); brancher(r);
  const d = PAGE.lire("reminderData")(INV(), null), sh = await PAGE.lire("createShort")(await L.encodeData(d), LOCAL + "/");
  const n = r.journal.length;
  PAGE.lire("location").hash = sh.link.slice(sh.link.indexOf("#"));
  const [rem] = await apresOuiCourt(d);
  PAGE.lire("location").hash = "";
  assert.equal(rem, sh.link);
  assert.equal(r.journal.filter(q => q.body.includes('"ct"')).length - n, 0, "aucun dépôt");
});
await test("Plus aucun lien « Partager la surprise » n'est créé (remplacé par la story, faite sur l'appareil)", () => {
  const src = PAGE.lire("prepReminder").toString();
  assert.ok(!src.includes("shareData") && !src.includes("shareState"));
});

/* =========================================================
   21. Liens courts : mentions légales et textes
   ========================================================= */
titre("21. Liens courts : mentions légales et textes");
await test("Mentions légales : Cloudflare, chiffrement, clé jamais envoyée, un an, suppression, ouvertures visibles", () => {
  const ml = readFileSync(RACINE + "mentions-legales.html", "utf8").replace(/\s+/g, " ");
  for(const t of ['<h3 id="liens-courts">Liens courts</h3>', "Cloudflare, Inc., une entreprise américaine", "elle n'est jamais envoyée",
    "supprimé automatiquement un an après la création", "« Supprimer le lien en ligne »", "seulement une empreinte",
    "l'identifiant du lien et l'adresse IP de l'appareil qui l'ouvre", "Le service ne tient aucun journal",
    "ne sont mises en cache ni par Cloudflare ni par le navigateur", "Rien n'est stocké en clair en ligne", "101 Townsend Street"].map(x => x.replace("seulement une empreinte", "n'en conserve qu'une empreinte")))
    assert.ok(ml.includes(t), `« ${t} » absent des mentions légales`);
  for(const t of ["ne possède ni base de données", "n'en stocke aucune sur un serveur", "Aucun serveur"]) assert.ok(!ml.includes(t), `« ${t} » n'est plus vrai`);
});
await test("Textes du site : « rien n'est stocké en clair en ligne », plus de « rien n'est envoyé à un serveur »", () => {
  const html = readFileSync(RACINE + "index.html", "utf8");
  assert.ok(html.includes("Sans compte, rien n'est stocké en clair en ligne."), "description de la page");
  assert.ok(!/Rien n'expire, rien n'est envoyé à un serveur|rien n'est stocké en ligne/.test(html));
  assert.ok(readFileSync(RACINE + "README.md", "utf8").includes("Rien n'est stocké en clair en ligne"));
});

/* =========================================================
   22. Identifiants uniques : un identifiant en double branche un bouton sur le mauvais élément
   (bug du 2026-10-17 : « Partager le lien » et la case « Autoriser le partage » portaient tous deux id="share")
   ========================================================= */
titre("22. Identifiants uniques");
const doublons = h => { const ids = [...h.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]); return [...new Set(ids.filter((x, i) => ids.indexOf(x) !== i))]; };
await test("Création : aucun identifiant en double, à chaque étape et avec chaque modèle (lien prêt compris)", () => {
  for(const P of [PAGE, PAGE_PARTAGE]){
    const S = P.lire("S");
    for(const tpl of P.lire("TEMPLATES").map(t => t.id).concat("zero")){
      P.lire("applyTemplate")(tpl);
      for(const step of ["home", 1, 2, 3, 4]){
        Object.assign(S, { from: "Alex", to: "Sam", step, link: step === 4 ? LIEN_EX : "", choose: false });
        P.lire("renderCreator")();
        const d = doublons(P.zones["#app"].innerHTML);
        assert.deepEqual(d, [], `${tpl}, étape ${step} : identifiants en double ${d.join(", ")}`);
      }
      S.choose = true; S.step = 3; P.lire("renderCreator")();
      assert.deepEqual(doublons(P.zones["#app"].innerHTML), [], `${tpl}, créneaux au choix`);
    }
    Object.assign(S, { step: "home", occ: "juste", choose: false, link: "" });
  }
});
await test("Invitation : aucun identifiant en double (enveloppe, question, après le Oui, rappel, version partagée)", () => {
  for(const [nom, f] of [["enveloppe", () => { ouvrir(INV()); PAGE.lire("renderEnvelope")(); }], ["question", () => { ouvrir(INV()); PAGE.lire("renderInvite")(); }],
    ["après le Oui", () => { ouvrir(INV()); PAGE.ecrire("shareState", "ok"); PAGE.zones["#app"].innerHTML = PAGE.lire("ticketHTML")(PAGE.lire("afterHTML")("C'est un oui !", "")); }],
    ["rappel", () => { ouvrir(PAGE.lire("reminderData")(INV(), null), null, "reminder"); PAGE.lire("renderReminder")(); }],
    ["version partagée", () => { ouvrir(PAGE.lire("shareData")(INV(), 0)); PAGE.lire("renderShared")(); }]]){
    f(); const d = doublons(PAGE.zones["#app"].innerHTML); assert.deepEqual(d, [], `${nom} : ${d.join(", ")}`);
  }
});
await test("« Partager le lien » est branché sur le bouton, la case de partage a son propre identifiant", () => {
  const src = PAGE.lire("bindCreator").toString(), lire = PAGE.lire("readAll").toString();
  assert.ok(src.includes('$("#share")?.addEventListener("click",()=>navigator.share('));
  assert.ok(!lire.includes("allowShare") && !lire.includes('$("#share")'), "plus de case de partage ; « share » reste l'identifiant du bouton");
});

/* =========================================================
   23. Pages d'un lien qui ne s'ouvre pas (supprimé, expiré, introuvable, incomplet, service muet)
   ========================================================= */
titre("23. Pages d'erreur des liens");
const ERREURS = { supprime: "Cette invitation a été supprimée", expire: "Cette invitation a expiré", introuvable: "Ce lien est introuvable", incomplet: "Ce lien est incomplet", reseau: "Le service ne répond pas" };
const pageErreur = (k, lv = "n") => { PAGE.vus.length = 0; PAGE.lire("renderLinkError")(k, lv); return PAGE.zones["#app"].innerHTML; };
await test("Chaque cas : titre focalisable, texte qui explique quoi faire, illustration cachée aux lecteurs d'écran", () => {
  for(const [k, t] of Object.entries(ERREURS)){
    const h = pageErreur(k);
    assert.ok(h.includes(`<h1 class="question" tabindex="-1">${t}</h1>`), k);
    assert.ok(PAGE.vus.includes(".question"), `${k} : le focus va au titre`);
    assert.ok(new RegExp(`<svg class="err-ill anim-n" viewBox="0 0 200 140" aria-hidden="true" focusable="false">`).test(h), `${k} : illustration décorative`);
    assert.ok(h.includes(`data-err="${k}"`), `${k} : illustration propre au cas`);
    const texte = (h.match(/<p class="err-text">([^<]+)<\/p>/) || [])[1] || "";
    assert.ok(texte.length > 60 && /demande|réessaie/i.test(texte), `${k} : dit quoi faire`);
    assert.ok(!/[←→]| · /.test(h), `${k} : ni flèche ni « · »`);
  }
  assert.equal(new Set(Object.values(PAGE.lire("ERR_ART"))).size, 5, "cinq illustrations différentes");
  assert.equal(PAGE.lire("LINK_ERRORS").supprime.p, "La personne qui t'a envoyé cette invitation l'a retirée. Si tu penses que c'est une erreur, demande-lui de te la renvoyer.");
});
await test("Actions : « Créer ma propre invitation » principale partout, « Réessayer » seulement quand le service ne répond pas", () => {
  for(const k of Object.keys(ERREURS)){
    const h = pageErreur(k);
    assert.deepEqual(principales(h), ["Créer ma propre invitation"], k);
    assert.equal(h.includes('id="retry"'), k === "reseau", `${k} : « Réessayer »`);
  }
  assert.ok(PAGE.lire("renderLinkError").toString().includes("route();"), "« Réessayer » relance l'ouverture du lien");
  assert.ok(pageErreur("inconnu").includes("Ce lien est incomplet"), "cas inconnu : incomplet");
});
await test("Scène de l'accueil en fond, décor animé, trois niveaux d'animation", () => {
  const src = PAGE.lire("renderLinkError").toString();
  assert.ok(src.includes('setTheme("base", lv, "", "home")'), "scène de l'accueil et décor animé au niveau choisi");
  assert.ok(src.includes('lv=REDUCED_ANIM ? "0" : "n"'), "« moins de mouvement » : aucune animation");
  for(const lv of ["n", "d", "0"]) assert.ok(pageErreur("reseau", lv).includes(`class="err-ill anim-${lv}"`), lv);
  assert.ok(!pageErreur("reseau", "0").includes("pop-in"), "« Aucune » : pas d'apparition animée");
  assert.ok(!/\.err-ill\.anim-0[^{]*\{[^}]*animation/.test(CSS), "aucune animation en « Aucune »");
  for(const r of CSS.match(/[^}]*\{[^}]*animation:ea-[^}]*\}/g) || []) assert.ok(/\.err-ill\.anim-[nd]/.test(r), `animation seulement en n ou d : ${r.trim().slice(0, 50)}`);
});

/* =========================================================
   24. QR code : encodeur du site, relu par un lecteur indépendant (tests/qr-lecteur.mjs)
   ========================================================= */
titre("24. QR code");
const { lireQR, capaciteOctets, NIVEAUX, VERSIONS_LUES, tableauCoherent } = await import(new URL("./qr-lecteur.mjs", import.meta.url).href);
const qr = PAGE.lire("qrEncode");
const relireQR = q => lireQR(q.size, q.dark);
const lienAuHasard = (n, graine) => { let x = graine, t = ""; const a = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"; while(t.length < n){ x = (x * 1103515245 + 12345) % 2147483648; t += a[x % 64]; } return t; };
await test("Capacités de la norme (mode octets) : tableau du lecteur et calcul de l'encodeur d'accord", () => {
  assert.ok(tableauCoherent(), "tableau du lecteur cohérent");
  const norme = { 1: [17, 14, 11, 7], 5: [106, 84, 60, 44], 6: [134, 106, 74, 58], 10: [271, 213, 151, 119], 20: [858, 666, 482, 382], 27: [1465, 1125, 805, 625], 29: [1628, 1264, 908, 698] };
  for(const [v, caps] of Object.entries(norme)) NIVEAUX.forEach((n, i) => assert.equal(capaciteOctets(+v, n), caps[i], `version ${v}-${n}`));
  const dc = PAGE.lire("qrDataCodewords");
  for(const v of VERSIONS_LUES) NIVEAUX.forEach((n, e) => assert.equal(Math.floor((dc(v, e) * 8 - 4 - (v < 10 ? 8 : 16)) / 8), capaciteOctets(v, n), `encodeur ${v}-${n}`));
});
await test("Reed-Solomon : exemple de la norme (« 01234567 », version 1-M)", () => {
  const donnees = [0x10, 0x20, 0x0C, 0x56, 0x61, 0x80, 0xEC, 0x11, 0xEC, 0x11, 0xEC, 0x11, 0xEC, 0x11, 0xEC, 0x11];
  assert.deepEqual(PAGE.lire("qrReedSolomon")(donnees, 10), [0xA5, 0x24, 0xD4, 0xC1, 0xED, 0x36, 0xC7, 0x87, 0x2C, 0x55]);
});
await test("Informations de format et de version : valeurs connues de la norme", () => {
  const fmt = q => [[8,0],[8,1],[8,2],[8,3],[8,4],[8,5],[8,7],[8,8],[7,8],[5,8],[4,8],[3,8],[2,8],[1,8],[0,8]].reduce((v, [x, y], i) => v | (q.dark(x, y) ? 1 << i : 0), 0);
  const connus = { L: "111011111000100", M: "101010000010010", Q: "011010101011111", H: "001011010001001" }; // masque 0
  for(const [n, bits] of Object.entries(connus)) assert.equal(fmt(qr("test", n, 0)).toString(2).padStart(15, "0"), bits, `format ${n}, masque 0`);
  const q7 = qr(lienAuHasard(110, 7), "M"); assert.equal(q7.version, 7);
  let v = 0; for(let i = 0; i < 18; i++) if(q7.dark(q7.size - 11 + i % 3, Math.floor(i / 3))) v |= 1 << i;
  assert.equal(v.toString(2).padStart(18, "0"), "000111110010010100", "information de version 7");
});
await test("Lien court : niveau Q, version 6 (41 × 41), relu à l'identique avec chacun des 8 masques", () => {
  const lien = "https://osedemander.fr/#s=" + lienAuHasard(22, 1) + "." + lienAuHasard(22, 2);
  const q = qr(lien, "Q"); assert.equal(q.version, 6); assert.equal(q.size, 41);
  assert.equal(relireQR(q).texte, lien);
  for(let m = 0; m < 8; m++){ const r = relireQR(qr(lien, "Q", m)); assert.equal(r.texte, lien, `masque ${m}`); assert.equal(r.masque, m); }
  for(const n of NIVEAUX) assert.equal(relireQR(qr(lien, n)).texte, lien, `niveau ${n}`);
});
await test("Liens complets jusqu'à 1 200 caractères (niveau M) : relus à l'identique, version 29 au plus", () => {
  for(let n = 30; n <= 1200; n += 47){
    const lien = "https://osedemander.fr/#i=y" + lienAuHasard(n - 27, n);
    const q = qr(lien, "M"); assert.ok(q && q.version <= 29, `${n} caractères : version ${q && q.version}`);
    assert.equal(relireQR(q).texte, lien, `${n} caractères`);
  }
  for(let m = 0; m < 8; m++){ const lien = "https://osedemander.fr/#i=y" + lienAuHasard(900, m); assert.equal(relireQR(qr(lien, "M", m)).texte, lien, `900 caractères, masque ${m}`); }
  assert.equal(qr("x".repeat(3000), "H"), null, "trop long : null");
});

/* =========================================================
   25. Partager en image : lien de l'image, dessin relu par le lecteur QR, rien de secret, Safari
   ========================================================= */
titre("25. Partager en image");
// Faux canevas : enregistre ce qui est peint (rectangles et textes)
const fauxCanevas = () => { const peint = [], textes = [];
  const base = { fillStyle: "", strokeStyle: "", font: "", lineWidth: 1, globalAlpha: 1, textAlign: "", textBaseline: "", lineCap: "",
    fillRect(x, y, w, h){ peint.push({ c: this.fillStyle, x, y, w, h }); }, fillText(t){ textes.push(t); }, measureText: t => ({ width: [...t].length * 30 }) };
  // Toute autre méthode du canevas (tracés, rotations, images…) : ne fait rien
  const ctx = new Proxy(base, { get: (t, k) => k in t ? t[k] : () => {} });
  return { canvas: { width: 0, height: 0, getContext: () => ctx }, peint, textes };
};
// Relit le QR code à partir des rectangles peints (un rectangle par module foncé). Les modules sous le logo ne sont pas peints :
// ils sont inconnus, et le lecteur doit les reconstituer (comme un téléphone), sinon le code ne se lit pas.
const relirePeint = (peint, q) => {
  const fonce = new Set(peint.filter(r => r.c === q.color && r.w === q.module).map(r => `${Math.round((r.x - q.x) / q.module)},${Math.round((r.y - q.y) / q.module)}`));
  const lg = q.logo, cache = lg ? (x, y) => x >= lg.from && x < lg.from + lg.size && y >= lg.from && y < lg.from + lg.size : () => false;
  return lireQR(q.size, (x, y) => fonce.has(`${x},${y}`), cache);
};
const DESSIN = { to: "Sam", th: "halloween", ac: "", occ: "halloween", em: "🎃", initial: "A" };
await test("Le dessin : dans chaque thème, en story et en carré, le QR code peint (logo compris) redonne exactement le lien", async () => {
  const court = "https://osedemander.fr/#s=" + lienAuHasard(22, 3) + "." + lienAuHasard(22, 4), long = "https://osedemander.fr/#i=y" + lienAuHasard(1100, 5);
  const themes = PAGE.lire("THEMES").map(t => t.id), contraste = PAGE.lire("contrast");
  for(const fmt of ["story", "carre"]) for(const [lien, niveau] of [[court, "Q"], [long, "M"]]) for(const th of themes){
    const f = fauxCanevas(), { qr: q } = await PAGE.lire("drawInviteImage")(fmt, { ...DESSIN, th, link: lien }, f.canvas);
    const r = relirePeint(f.peint, q), ou = `${fmt}, ${th}, ${lien.length} caractères`;
    assert.equal(r.texte, lien, ou); assert.equal(r.niveau, niveau, ou);
    if(lien === court){
      assert.ok(q.logo, `${ou} : logo sur le lien court`); assert.ok(r.effaces > 0, "les modules cachés sont bien reconstitués");
      assert.equal(r.version, 6, "version 6 : aucun motif d'alignement au centre");
      assert.ok(q.logo.size * q.logo.size / (q.size * q.size) <= .06, `logo : ${(100 * q.logo.size ** 2 / q.size ** 2).toFixed(1)} % des modules`);
    } else assert.equal(q.logo, null, `${ou} : pas de logo sur un code dense`);
    assert.ok(!f.peint.some(p => p.c === q.color && p.w === q.module && (p.x < q.x || p.y < q.y || p.x >= q.x + q.size * q.module || p.y >= q.y + q.size * q.module)), "rien dans la marge");
    assert.ok(q.module >= (lien === court ? 9 : 5), `${ou} : modules assez gros (${q.module} px)`);
    assert.ok(contraste(q.color, "#FFFFFF") >= 7, `${th} : QR code foncé sur blanc`);
  }
});
await test("Lecteur QR : sans reconstitution, un code au logo ne se lit pas ; au-delà de la capacité du niveau, illisible", () => {
  const q = qr("https://osedemander.fr/#s=" + lienAuHasard(22, 11) + "." + lienAuHasard(22, 12), "Q");
  const zone = k => { const L = Math.round(q.size * k) | 1, a = (q.size - L) / 2; return (x, y) => x >= a && x < a + L && y >= a && y < a + L; };
  const faux = z => (x, y) => z(x, y) ? !q.dark(x, y) : q.dark(x, y), logo = zone(.21);
  assert.throws(() => lireQR(q.size, faux(logo)), /abîmé/, "modules du logo lus tels quels : refusé");
  assert.equal(lireQR(q.size, faux(logo), logo).texte.length, 71);
  // Au-delà de la capacité du niveau (24 mots de code par bloc en Q, version 6) : illisible. 40 % des modules cachés au hasard (hors format)
  const hasard = (x, y) => !(x <= 8 && y <= 8) && !(x >= q.size - 8 && y <= 8) && !(x <= 8 && y >= q.size - 8) && ((x * 7919 + y * 104729) % 100) < 40;
  assert.throws(() => lireQR(q.size, q.dark, hasard), /trop de modules cachés/, "trop de modules cachés : illisible");
});
await test("L'image ne contient que le prénom, le texte prévu, le cachet et le pied (jamais la question, le message, le lieu, la date ni les coordonnées)", async () => {
  const f = fauxCanevas();
  await PAGE.lire("drawInviteImage")("story", { ...DESSIN, link: "https://osedemander.fr/#s=" + lienAuHasard(22, 6) + "." + lienAuHasard(22, 7) }, f.canvas);
  const permis = new Set(["🎃", "Scanne-moi", "osedemander.fr", "?"]);
  assert.equal(f.textes.filter(t => !permis.has(t)).join(" "), "Sam, j'ai une question pour toi\u00A0💌");
  const src = PAGE.lire("openImageSheet").toString();
  assert.ok(src.includes('{to:S.to, th:S.theme, ac:S.ac, occ:S.occ, em:S.em, initial:(S.from||"?").trim().charAt(0).toUpperCase(), link}'), "le dessin ne reçoit que ces champs");
  const f2 = fauxCanevas(); await PAGE.lire("drawInviteImage")("carre", { ...DESSIN, occ: "voyagesurprise", em: "🎁", link: "https://osedemander.fr/#s=" + lienAuHasard(22, 8) + "." + lienAuHasard(22, 9) }, f2.canvas);
  assert.ok(f2.textes.includes("💌") && !f2.textes.includes("🎁"), "occasion Surprise : cachet 💌");
});
await essaiWorker("« Retirer mes coordonnées » : lien court séparé, sans le canal ni l'identifiant (le numéro n'y est jamais)", async () => {
  const r = reseau(); brancher(r);
  const S = PAGE.lire("S"), d = INV({ c: "wa", ci: "06 00 00 00 01", l: { v: "v", x: "Salle de l'Exemple" } });
  const long = LOCAL + "/#i=" + await L.encodeData(d), sh = await PAGE.lire("createShort")(long.split("#i=")[1], LOCAL + "/");
  Object.assign(S, { link: sh.link, longLink: long, imgLinks: {}, chId: "06 00 00 00 01", to: "Sam" });
  const lienImage = await PAGE.lire("imageLink")(true);
  assert.ok(lienImage && lienImage !== sh.link && /#s=/.test(lienImage), "lien court séparé");
  const relu = await relire(lienImage);
  assert.equal(relu.c, "any"); assert.ok(!("ci" in relu), "aucun identifiant");
  assert.ok(!JSON.stringify(relu).includes("06 00 00 00 01"), "le numéro n'est nulle part");
  assert.equal(relu.l.x, "Salle de l'Exemple", "le reste de l'invitation est gardé");
  for(const q of r.journal) assert.ok(!q.body.includes("06 00 00 00 01"), "rien en clair envoyé");
  assert.equal(await PAGE.lire("imageLink")(false), sh.link, "sans l'option : le lien de l'invitation");
  assert.equal(await PAGE.lire("imageLink")(true), lienImage, "préparé une seule fois");
  Object.assign(S, { link: LOCAL + "/#i=y" + "A".repeat(1300), longLink: "", imgLinks: {} });
  assert.equal(await PAGE.lire("imageLink")(false), null, "plus de 1 200 caractères : pas d'image");
  Object.assign(S, { link: "", longLink: undefined, imgLinks: {}, chId: "" });
});
await test("Panneau : mention de confidentialité, image indisponible, Safari (aucune attente avant le partage), une action principale", () => {
  const src = PAGE.lire("openImageSheet").toString();
  assert.ok(src.includes("Toute personne qui scanne ce code peut ouvrir l'invitation, avec son lieu et sa date. Envoie l'image seulement aux personnes concernées."));
  assert.ok(src.includes(`<p class="img-q" id="imgWhoLbl">${"${"}Tx("Pour qui est cette image ?")}</p>`), "une seule question");
  assert.ok(src.includes(`<button type="button" data-who="groupe" aria-pressed="true">${"${"}Tx("Pour un groupe")}</button>`), "« Pour un groupe » par défaut");
  assert.ok(src.includes('<button type="button" data-who="perso" aria-pressed="false">${Tx("Pour {pour} uniquement", {pour:esc(S.to)})}</button>'));
  assert.ok(src.includes('const hasId=!grp && !!S.chId, hasNz=!grp && !!S.nz, ask=hasId||hasNz, st={fmt:"story", strip:true'), "seulement s'il y a des coordonnées ou une notification (jamais pour un groupe)");
  assert.ok(!src.includes("imgStrip"), "plus de case séparée");
  assert.equal(PAGE.lire("IMG_UNAVAILABLE")(), "L'image n'est pas disponible pour le moment. Réessaie dans quelques minutes.");
  const clic = src.slice(src.indexOf('send.addEventListener("click"'), src.indexOf('$("#imgClose", d)'));
  assert.ok(clic.includes("navigator.share({files:[st.file]") && !clic.includes("await"), "partage lancé pendant le toucher, fichier déjà prêt");
  assert.ok(src.includes('save.classList.toggle("primary", !canShare)') && src.includes("send.hidden=!canShare"), "une seule action principale");
  assert.ok(src.includes('focusScreen("#imgTitle")') && src.includes('e.key==="Escape"'), "focus et Échap");
});
await test("Carte « Ton lien est prêt » : « Partager en image » en action secondaire", () => {
  const h = PAGE_PARTAGE.lire("readyHTML")();
  assert.ok(h.includes('<button type="button" class="btn" id="imgOpen">Partager en image</button>'));
  assert.deepEqual(principales(h), ["Partager le lien"]);
});
await test("« Mes invitations » : lien de l'image et son jeton validés, supprimés avec le lien en ligne", () => {
  const ok = PAGE.lire("validEntry"), base = { id: "abc123", from: "Alex", to: "Sam", occ: "date", when: [["2026-11-14", "20:00"]], created: "2026-10-17T10:00:00.000Z",
    link: `${LOCAL}/#s=${"A".repeat(22)}.${"B".repeat(22)}`, long: `${LOCAL}/#i=yAAAA`, jeton: "C".repeat(43) };
  assert.ok(ok({ ...base, img: `${LOCAL}/#s=${"D".repeat(22)}.${"E".repeat(22)}`, imgJeton: "F".repeat(43) }));
  assert.ok(!ok({ ...base, img: `${LOCAL}/#s=${"D".repeat(22)}.${"E".repeat(22)}` }), "lien de l'image sans jeton");
  assert.ok(!ok({ ...base, imgJeton: "F".repeat(43) }), "jeton sans lien");
  assert.ok(!ok({ ...base, img: `${LOCAL}/#i=yAAAA`, imgJeton: "F".repeat(43) }), "l'image utilise toujours un lien court");
  assert.ok(PAGE.lire("unpublishShort").toString().includes("if(it.img && it.imgJeton) await deleteShort(shortId(it.img), it.imgJeton);"));
});

/* =========================================================
   26. Référencement : bases techniques (robots.txt, sitemap.xml, canonique, données structurées, invitations jamais indexées)
   ========================================================= */
titre("26. Référencement : bases");
const SITE_URL = "https://osedemander.fr/";
const lireFichier = f => readFileSync(RACINE + f, "utf8").replace(/\r\n/g, "\n"); // fins de ligne Windows possibles (git)
const pagesDuPlan = () => [...lireFichier("sitemap.xml").matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
await test("robots.txt : tout autorisé sauf tests, worker et outils ; adresse du plan du site", () => {
  const r = lireFichier("robots.txt");
  assert.match(r, /^User-agent: \*$/m);
  for(const d of ["/tests/", "/worker/", "/outils/"]) assert.ok(r.includes(`Disallow: ${d}\n`), `Disallow: ${d}`);
  assert.ok(!/^Disallow: \/$/m.test(r), "le site n'est jamais bloqué en entier");
  assert.ok(r.includes(`Sitemap: ${SITE_URL}sitemap.xml`));
});
await test("sitemap.xml : bien formé, adresses du site seulement, jamais d'invitation", () => {
  const x = lireFichier("sitemap.xml");
  assert.ok(x.startsWith('<?xml version="1.0" encoding="UTF-8"?>') && x.includes('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">') && x.trim().endsWith("</urlset>"));
  const locs = pagesDuPlan();
  assert.ok(locs.includes(SITE_URL) && locs.includes(SITE_URL + "mentions-legales.html"));
  assert.equal(new Set(locs).size, locs.length, "aucune adresse en double");
  for(const l of locs){ assert.ok(l.startsWith(SITE_URL) && !l.includes("#"), l); }
  assert.equal((x.match(/<url>/g) || []).length, (x.match(/<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/g) || []).length, "une date par adresse");
});
await test("Accueil : adresse canonique et données structurées (application web gratuite)", () => {
  const h = lireFichier("index.html");
  assert.ok(h.includes('<link rel="canonical" href="https://osedemander.fr/">'));
  const j = JSON.parse(h.match(/<script type="application\/ld\+json">([^<]+)<\/script>/)[1]);
  assert.equal(j["@type"], "WebApplication"); assert.equal(j.url, SITE_URL); assert.equal(j.inLanguage, "fr");
  assert.equal(j.isAccessibleForFree, true); assert.deepEqual(j.offers, { "@type": "Offer", price: "0", priceCurrency: "EUR" });
  assert.ok(lireFichier("mentions-legales.html").includes('<link rel="canonical" href="https://osedemander.fr/mentions-legales.html">'));
});
await test("Invitations jamais indexées : « noindex » dès qu'une invitation s'ouvre (#i=, #s=, exemple)", () => {
  const route = PAGE.lire("route").toString(), ni = PAGE.lire("setNoindex").toString();
  assert.ok(route.includes("setNoindex(!!(m || ms || EXAMPLE));"));
  assert.ok(ni.includes('m.content="noindex, nofollow"') && ni.includes("m.remove()"), "posé à l'ouverture, retiré au retour à la création");
  assert.ok(!/<meta name="robots"/.test(lireFichier("index.html")), "l'accueil lui-même reste indexable");
});

/* =========================================================
   27. Référencement : route #modele= (pages d'occasion) et liens « Idées d'invitations »
   ========================================================= */
titre("27. Référencement : route #modele=");
const ouvrirModele = async hash => { const S = PAGE.lire("S"); Object.assign(S, { step: "home", tpl: "" }); PAGE.lire("location").hash = hash; await PAGE.lire("route")(); return S; };
await test("#modele= ouvre directement le modèle (étape 2), comme un choix sur l'accueil, puis disparaît de l'adresse", async () => {
  for(const p of PAGE.lire("OCC_PAGES")){
    const S = await ouvrirModele("#modele=" + p.tpl);
    assert.equal(S.tpl, p.tpl, p.path); assert.equal(S.step, 2, `${p.path} : étape 2`);
    assert.equal(PAGE.lire("location").hash, "", `${p.path} : #modele= retiré de l'adresse`);
  }
});
await test("Modèles de saison ouverts toute l'année par lien, sans changer la liste proposée à la création", async () => {
  PAGE.ecrire("SEASON_TODAY", "2026-08-15");
  const S = await ouvrirModele("#modele=noel");
  assert.equal(S.tpl, "noel"); assert.equal(S.theme, "noel");
  assert.ok(!PAGE.lire("catTemplates")("Famille").map(t => t.id).includes("noel"), "en août, Noël reste absent de la liste");
  PAGE.ecrire("SEASON_TODAY", "2026-10-15");
});
await test("Identifiant inconnu ou piégé : l'accueil, rien n'est appliqué", async () => {
  for(const h of ["#modele=inconnu", "#modele=../../etc", "#modele=noel<script>", "#modele="]){
    const S = await ouvrirModele(h);
    assert.equal(S.step, "home", h); assert.equal(S.tpl, "", h);
  }
  PAGE.lire("location").hash = "";
});
await test("Accueil : colonne « Idées » du pied de page, un lien par page d'occasion, cibles de 44 px", () => {
  const S = PAGE.lire("S"); Object.assign(S, { step: "home" }); PAGE.lire("renderCreator")();
  const h = PAGE.zones["#app"].innerHTML, P = PAGE.lire("OCC_PAGES");
  assert.equal(P.length, 6);
  for(const p of P){ assert.ok(h.includes(`<a href="/${p.path}/">`), p.path); assert.ok(PAGE.lire("TEMPLATES").some(t => t.id === p.tpl), `${p.tpl} : modèle existant`); }
  assert.ok(+(regleCSS(".site-foot li a").match(/min-height:(\d+)px/) || [])[1] >= 44);
  assert.ok(h.includes('<h2 id="sfIdees">Idées</h2>'));
  assert.deepEqual(P.map(p => p.path).sort(), ["demande-parrain-marraine", "demande-temoin-mariage", "invitation-anniversaire", "invitation-repas-de-noel", "invitation-reveillon-nouvel-an", "invitation-saint-valentin"]);
  S.step = 2; PAGE.lire("renderCreator")(); assert.ok(!PAGE.zones["#app"].innerHTML.includes('class="site-foot"'), "seulement sur l'accueil");
  S.step = "home";
});

/* =========================================================
   28. Pages d'occasion et page 404 (outils/pages.mjs) : à jour, uniques, accessibles, légères, jamais d'invitation
   ========================================================= */
titre("28. Pages d'occasion");
const { fichiers: fabriquer } = await import(new URL("../outils/pages.mjs", import.meta.url).href);
const { PAGES: PAGES_OCC } = await import(new URL("../outils/pages-data.mjs", import.meta.url).href);
const FAB = fabriquer();
await test("Pages publiées à jour (identiques à ce que fabrique outils/pages.mjs)", () => {
  for(const [nom, contenu] of Object.entries(FAB)) assert.equal(lireFichier(nom).replace(/\r\n/g, "\n"), contenu, `${nom} : relancer « node outils/pages.mjs »`);
});
await test("Chaque page : titre et description uniques, adresse canonique, un seul h1, plan du site", () => {
  const titres = new Set(), descriptions = new Set(), plan = pagesDuPlan();
  for(const p of PAGES_OCC){
    const h = FAB[`${p.path}/index.html`], titre = h.match(/<title>([^<]+)<\/title>/)[1], desc = h.match(/<meta name="description" content="([^"]+)">/)[1];
    assert.ok(titre.length >= 30 && titre.length <= 65, `${p.path} : titre de ${titre.length} caractères`);
    assert.ok(desc.length >= 110 && desc.length <= 170, `${p.path} : description de ${desc.length} caractères`);
    assert.ok(!titres.has(titre) && !descriptions.has(desc), `${p.path} : titre et description uniques`); titres.add(titre); descriptions.add(desc);
    assert.ok(h.includes(`<link rel="canonical" href="${SITE_URL}${p.path}/">`), `${p.path} : canonique`);
    assert.equal((h.match(/<h1[ >]/g) || []).length, 1, `${p.path} : un seul h1`);
    assert.ok(plan.includes(`${SITE_URL}${p.path}/`), `${p.path} : dans le plan du site`);
    assert.ok(h.includes('<html lang="fr"'), "langue");
  }
});
await test("Données structurées : fil d'Ariane et questions fréquentes, identiques au texte de la page", () => {
  for(const p of PAGES_OCC){
    const h = FAB[`${p.path}/index.html`], j = JSON.parse(h.match(/<script type="application\/ld\+json">([^<]+)<\/script>/)[1]);
    const [fil, faq] = j["@graph"];
    assert.equal(fil["@type"], "BreadcrumbList"); assert.equal(fil.itemListElement[1].item, `${SITE_URL}${p.path}/`);
    assert.equal(faq["@type"], "FAQPage");
    assert.equal(faq.mainEntity.length, (h.match(/<details>/g) || []).length, `${p.path} : autant de questions que dans la page`);
  }
});
await test("Une seule action principale : « Créer mon invitation » vers le bon modèle (/#modele=)", () => {
  const T = PAGE.lire("TEMPLATES"), OP = PAGE.lire("OCC_PAGES");
  for(const p of PAGES_OCC){
    const h = FAB[`${p.path}/index.html`];
    assert.deepEqual(principales(h), ["Créer mon invitation"], p.path);
    assert.ok(h.includes(`<a class="btn primary" href="/#modele=${p.tpl}">`), `${p.path} : lien du modèle`);
    assert.ok(T.some(t => t.id === p.tpl), `${p.tpl} : modèle existant`);
    for(const [, id] of h.matchAll(/href="\/#modele=([a-z]+)"/g)) assert.ok(T.some(t => t.id === id), `${p.path} : modèle ${id}`);
    const o = OP.find(x => x.path === p.path); assert.ok(o && o.tpl === p.tpl && o.label === p.label, `${p.path} : même adresse, nom et modèle que OCC_PAGES (index.html)`);
  }
});
await test("Pages légères, sans appel extérieur, sans aucun lien d'invitation, textes neutres sans flèche", () => {
  for(const [nom, h] of Object.entries(FAB)){
    if(!nom.endsWith(".html")) continue;
    assert.ok(gzipSync(h).length < 20000, `${nom} : ${gzipSync(h).length} octets compressés`);
    for(const [, u] of h.matchAll(/(?:src|href)="([^"]+)"/g)) assert.ok(u.startsWith("/") || u.startsWith("#") || u.startsWith(SITE_URL) || u.startsWith("mailto:contact" + "@osedemander.fr"), `${nom} : ressource extérieure ${u}`);
    assert.ok(!/#i=|#s=/.test(h.replace(/href="\/(\?lang=en)?#exemple"/g, "")) && !/#exemple/.test(h.replace(/href="\/(\?lang=en)?#exemple"/g, "")), `${nom} : aucun lien d'invitation (seulement la démonstration « Voir un exemple »)`);
    assert.ok(!/<script(?! type="application\/ld\+json")/.test(h), `${nom} : aucun script (contenu lisible sans JavaScript)`);
    const texte = h.replace(/<style>[\s\S]*?<\/style>|<script[\s\S]*?<\/script>|<svg[\s\S]*?<\/svg>/g, "");
    assert.ok(!/[←→]| · /.test(texte), `${nom} : ni flèche ni « · »`);
    const mots = texte.replace(/<[^>]+>|&nbsp;/g, " ").split(/[\s,.;:!?«»()]+/);
    for(const m of ["Prêt", "prêt", "Prête", "prête", "invité", "invités", "Invité"]) assert.ok(!mots.includes(m), `${nom} : formulation genrée « ${m} »`);
  }
});
await test("Accessibilité : lien d'évitement, décor caché aux lecteurs d'écran, questions au clavier, cibles de 44 px", () => {
  for(const p of PAGES_OCC){
    const h = FAB[`${p.path}/index.html`];
    assert.ok(h.includes('<a class="skip" href="#contenu">Aller au contenu</a>') && h.includes('<main id="contenu">'));
    assert.ok(h.includes('<div id="scene" aria-hidden="true">') && h.includes('<div class="scene-sign anim-n" aria-hidden="true">'));
    assert.ok(/summary\{[^}]*min-height:48px/.test(h) && /\.site-foot li a\{[^}]*min-height:44px/.test(h) && /\.btn\{[^}]*min-height:50px/.test(h));
    assert.ok(h.includes("@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}"), "moins de mouvement");
  }
});
await test("Page 404 : jamais indexée, lien vers l'accueil et les idées d'invitations", () => {
  const h = FAB["404.html"];
  assert.ok(h.includes('<meta name="robots" content="noindex">') && !h.includes('rel="canonical"'));
  assert.deepEqual(principales(h), ["Créer ma propre invitation"]);
  for(const p of PAGES_OCC) assert.ok(h.includes(`<a href="/${p.path}/">`), p.path);
});

await test("Service worker : pages d'occasion gardées à la visite (jamais une 404), plan du site et robots.txt jamais en cache", () => {
  const sw = lireFichier("sw.js");
  assert.ok(sw.includes('if (url.pathname === "/sitemap.xml" || url.pathname === "/robots.txt") return;'), "plan du site et robots.txt : toujours le serveur");
  assert.ok(sw.includes('if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }'), "une page 404 n'est jamais gardée");
  assert.ok(sw.includes('.catch(() => caches.match(req).then(r => r || caches.match("./index.html")))'), "hors connexion : la page gardée, sinon l'accueil");
  assert.ok(!/invitation-|demande-/.test(sw.slice(sw.indexOf("const CORE"), sw.indexOf("];"))), "pages d'occasion non préchargées (installation légère)");
});

/* =========================================================
   29. Texte des décors lisible sans mise en page (moteurs de recherche, lecteurs d'écran, copier-coller)
   ========================================================= */
titre("29. Texte des décors");
// Lecture « à plat », comme un moteur de recherche : on retire les balises sans rien ajouter
const aPlat = svg => svg.replace(/<[^>]+>/g, "").replace(/&#39;/g, "'").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
await test("Scènes, page d'accueil et pages d'erreur : jamais deux lignes de texte collées", () => {
  const S = PAGE.lire("SCENES"), E = PAGE.lire("ERR_ART");
  const svgs = [...Object.entries(S).flatMap(([k, s]) => [[`${k} (élément vedette)`, s.sign], [`${k} (décor)`, s.wall]]), ...Object.entries(E).map(([k, s]) => [`erreur ${k}`, s])];
  for(const [nom, s] of svgs) assert.ok(!/<\/text>(?!\s)/.test(s), `${nom} : </text> suivi d'une autre balise sans espace`);
  assert.equal(aPlat(S.valentin.sign), "Un cœur pour toi");
  assert.equal(aPlat(S.noel.sign).replace(/ ?\?$/, ""), "Il reste une place à table");
});
await test("Pages d'occasion : le texte de l'élément vedette se lit avec ses espaces", () => {
  const attendu = { "invitation-saint-valentin": "Un cœur pour toi", "invitation-repas-de-noel": "Il reste une place à table", "invitation-reveillon-nouvel-an": "Bientôt minuit…",
    "demande-temoin-mariage": "À mes côtés ?", "demande-parrain-marraine": "Un rôle pour toi", "invitation-anniversaire": "C'est ma fête !" };
  for(const [p, phrase] of Object.entries(attendu)){
    const h = lireFichier(`${p}/index.html`), signe = h.slice(h.indexOf('<div class="scene-sign'), h.indexOf("</div>", h.indexOf('<div class="scene-sign')));
    assert.ok(aPlat(signe).includes(phrase), `${p} : « ${aPlat(signe)} » au lieu de « ${phrase} »`);
  }
});

/* =========================================================
   30. IndexNow : fichier de clé, adresses signalées, corps de la requête
   ========================================================= */
titre("30. IndexNow");
const IN = await import(new URL("../outils/indexnow.mjs", import.meta.url).href);
await test("Fichier de clé à la racine : un seul, nommé d'après la clé, qui contient exactement la clé", () => {
  const cles = readdirSync(RACINE).filter(f => /^[a-f0-9]{32}\.txt$/.test(f));
  assert.deepEqual(cles, [IN.FICHIER_CLE], "un seul fichier de clé, celui du script");
  assert.equal(lireFichier(IN.FICHIER_CLE).trim(), IN.CLE);
  assert.ok(/^[a-f0-9]{32}$/.test(IN.CLE), "clé de 32 caractères hexadécimaux (8 à 128 autorisés)");
  assert.ok(!pagesDuPlan().some(u => u.includes(IN.CLE)), "le fichier de clé n'est pas dans le plan du site");
});
await test("Adresses signalées : seulement celles du plan du site, d'après les fichiers modifiés", () => {
  const plan = pagesDuPlan();
  assert.deepEqual(IN.adressesModifiees(["index.html", "invitation-saint-valentin/index.html", "sw.js", "tests/run.mjs", "404.html", "outils/pages.mjs"], plan),
    [SITE_URL, SITE_URL + "invitation-saint-valentin/"], "accueil et page modifiée ; rien de technique");
  assert.deepEqual(IN.adressesModifiees(["mentions-legales.html"], plan), [SITE_URL + "mentions-legales.html"]);
  assert.deepEqual(IN.adressesModifiees(["README.md", "worker/src/index.js"], plan), [], "rien à signaler");
  assert.deepEqual(IN.adressesDuPlan(), plan);
});
await test("Corps de la requête : hôte, clé, emplacement de la clé, jamais d'invitation", () => {
  const c = IN.corps(pagesDuPlan());
  assert.equal(c.host, "osedemander.fr"); assert.equal(c.key, IN.CLE); assert.equal(c.keyLocation, `${SITE_URL}${IN.FICHIER_CLE}`);
  for(const u of c.urlList) assert.ok(u.startsWith(SITE_URL) && !u.includes("#"), u);
  assert.equal(IN.POINT, "https://api.indexnow.org/indexnow");
  const src = readFileSync(RACINE + "outils/indexnow.mjs", "utf8");
  assert.ok(src.indexOf("fetch(SITE + FICHIER_CLE") < src.indexOf("fetch(POINT"), "le fichier de clé est vérifié en ligne avant l'envoi");
});

/* =========================================================
   31. Retours et carte d'exemple de l'accueil
   ========================================================= */
titre("31. Retours et carte d'exemple");
await test("Choix du modèle : « Retour » en haut de l'étape (plus de bouton « Accueil » tout en bas)", () => {
  const S = PAGE.lire("S"); PAGE.lire("applyTemplate")("rdv");
  Object.assign(S, { step: 1 }); PAGE.lire("renderCreator")();
  const h = PAGE.zones["#app"].innerHTML;
  assert.ok(h.includes(PAGE.lire("retourHTML")({id:"back", fixe:false})) && h.includes('<button type="button" class="retour" id="back">') && !h.includes("retour-fixe"), "pastille « Retour » commune, pas fixe (elle masquait le contenu au défilement)");
  const actions = h.indexOf('class="top-actions"');
  assert.ok(actions > 0 && actions < h.indexOf('id="back"') && h.indexOf('id="back"') < h.indexOf('id="snd"') && h.indexOf('id="snd"') < h.indexOf('class="progress"'), "dans la ligne des boutons de l'en-tête, avant le son, en haut");
  assert.ok(!h.includes('class="nav"') && !h.includes(">Accueil</button>"), "plus rien tout en bas");
  assert.ok(+(regleCSS(".retour").match(/min-height:(\d+)px/) || [])[1] >= 44, "cible de 44 px");
  for(const step of [2, 3]){ S.step = step; PAGE.lire("renderCreator")(); const h2 = PAGE.zones["#app"].innerHTML;
    assert.ok(h2.includes('<button type="button" class="btn" id="back">Retour</button>') && !h2.includes("retour-fixe"), `étape ${step} : Retour en bas, à côté de Continuer, fond plein (plus de ghost)`); }
  S.step = "home";
  assert.ok(PAGE.lire("bindCreator").toString().includes('go(S.step===1 ? "home" : S.step-1)'), "Retour de l'étape 1 : l'accueil");
});
await test("« Voir un exemple » : un bouton « Retour » de 44 px vers l'accueil, texte lisible", () => {
  PAGE.ecrire("EXAMPLE", true); const b = PAGE.lire("demoBanner")(); PAGE.ecrire("EXAMPLE", false);
  assert.equal(b, `<p class="demo-banner">${PAGE.lire("retourHTML")({href:"./", fixe:false})} <span>Exemple : aucune réponse n'est envoyée.</span></p>`);
  assert.ok(b.includes('<a class="retour" href="./">') && +(regleCSS(".retour").match(/min-height:(\d+)px/) || [])[1] >= 44);
  assert.equal(PAGE.lire("demoBanner")(), "", "rien hors de l'exemple");
});
await test("Carte d'exemple de l'accueil : le Non reste toujours à 20 px au moins du Oui, même sur un téléphone étroit", () => {
  const src = PAGE.lire("bindDemoTicket").toString();
  assert.ok(src.includes('box.classList.add("dodging")') && src.includes("const G=20"), "zone agrandie et marge de 20 px");
  assert.ok(src.includes("x+r.width<=yl-G || x>=yl+y.width+G || t+r.height<=yt-G || t>=yt+y.height+G"), "position libre seulement hors de la marge du Oui");
  assert.ok(src.includes("const coins=[[0,H],[W,H],[0,0],[W,0]].filter(([a,c])=>libre(a,c))"), "repli sur un coin libre, jamais sur le Oui");
  assert.ok(CSS.includes("@media (max-width:560px){.demo-answer.dodging{min-height:176px;align-items:flex-start}}"));
});

/* =========================================================
   32. Appli Android (TWA) : configuration, aucun secret dans le dépôt, liaison avec le site
   ========================================================= */
titre("32. Appli Android");
const TWA = JSON.parse(lireFichier("android/twa-manifest.json")), MANIF = JSON.parse(lireFichier("manifest.webmanifest"));
await test("Configuration : paquet fr.osedemander.app, osedemander.fr, nom, couleurs et icônes du site, notifications de réponse", () => {
  assert.equal(TWA.packageId, "fr.osedemander.app"); assert.equal(TWA.host, "osedemander.fr");
  assert.equal(TWA.name, "Ose Demander"); assert.equal(TWA.launcherName, "Ose Demander");
  assert.equal(TWA.startUrl, "/"); assert.equal(TWA.display, "standalone"); assert.equal(TWA.enableNotifications, true, "notifications de réponse : Chrome les confie à l'appli (autorisation demandée seulement si la case est cochée)");
  assert.equal(TWA.themeColor, MANIF.theme_color); assert.equal(TWA.backgroundColor, MANIF.background_color);
  assert.equal(TWA.iconUrl, SITE_URL + "icons/icon-512.png"); assert.equal(TWA.maskableIconUrl, SITE_URL + "icons/maskable-512.png");
  assert.ok(Number.isInteger(TWA.appVersionCode) && TWA.appVersionCode >= 1, "numéro de version entier (à augmenter à chaque envoi)");
  assert.equal(TWA.webManifestUrl, SITE_URL + "manifest.webmanifest");
  // Petite icône des notifications : silhouette blanche sur fond transparent (une icône opaque donnerait un carré blanc dans la barre d'état)
  assert.equal(TWA.monochromeIconUrl, SITE_URL + "icons/monochrome-512.png");
  assert.ok(MANIF.icons.some(i => i.src === "icons/monochrome-512.png" && i.purpose === "monochrome"), "icône monochrome dans le manifeste du site");
  const mono = readFileSync(RACINE + "icons/monochrome-512.png");
  assert.deepEqual([mono.readUInt32BE(16), mono.readUInt32BE(20), mono[25]], [512, 512, 6], "512 × 512, RVBA (transparence)");
  assert.equal(TWA.enableSiteSettingsShortcut, true, "raccourci « Paramètres du site » activé (sinon R8 renomme ManageDataLauncherActivity et l'appli plante au démarrage)");
  assert.ok(TWA.minSdkVersion >= 24,"minSdkVersion 24 au moins (exigé par androidbrowserhelper, sinon bubblewrap build échoue)");
});
await test("Clé de signature : hors du dépôt, chemin relatif sans nom d'utilisateur, jamais suivie par Git", () => {
  const p = TWA.signingKey.path;
  assert.ok(p.startsWith("../../") && !/^[A-Za-z]:|Users|HENRI|home/i.test(p), `chemin hors du dépôt et anonyme : ${p}`);
  const gi = lireFichier(".gitignore");
  for(const r of ["*.keystore", "*.jks", "*.p12", "*.apk", "*.aab", "/android/*", "!/android/twa-manifest.json"]) assert.ok(gi.split("\n").includes(r), `.gitignore : ${r}`);
  const suivis = execFileSync("git", ["ls-files"], { cwd: RACINE, encoding: "utf8" }).split("\n");
  assert.ok(!suivis.some(f => /\.(keystore|jks|p12|pfx|apk|aab|idsig)$/i.test(f)), "aucune clé ni appli compilée suivie par Git");
  assert.deepEqual(suivis.filter(f => f.startsWith("android/")).sort(), ["android/README.md", "android/fiche/banniere-1024x500.png", "android/fiche/icone-512.png", "android/fiche/play-store-en.md", "android/fiche/play-store-fr.md", "android/twa-manifest.json"].filter(f => suivis.includes(f)).sort());
});
await test("Site : .well-known publié par GitHub Pages (_config.yml), projet Android exclu", () => {
  const c = lireFichier("_config.yml");
  assert.ok(/^include:\n  - \.well-known$/m.test(c), "include: .well-known");
  assert.ok(/^exclude:\n  - android$/m.test(c));
});
await test("Liaison (.well-known/assetlinks.json) : relie fr.osedemander.app à des empreintes SHA-256 valides", () => {
  let txt; try{ txt = lireFichier(".well-known/assetlinks.json"); }catch{ console.log("    (assetlinks.json pas encore créé : en attente de l'empreinte de la clé)"); return; }
  const j = JSON.parse(txt);
  assert.ok(Array.isArray(j) && j.length >= 1);
  for(const e of j){
    assert.deepEqual(e.relation, ["delegate_permission/common.handle_all_urls"]);
    assert.equal(e.target.namespace, "android_app"); assert.equal(e.target.package_name, "fr.osedemander.app");
    assert.ok(e.target.sha256_cert_fingerprints.length >= 1);
    for(const f of e.target.sha256_cert_fingerprints) assert.match(f, /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/, "empreinte SHA-256 en majuscules, octets séparés par « : »");
  }
  // Les deux empreintes : la clé locale (apk installé à la main) et Google Play App Signing (appli du Play Store)
  const fp = j[0].target.sha256_cert_fingerprints;
  assert.ok(fp.includes("21:E0:78:45:3E:FD:8C:3E:24:D1:69:17:48:83:F4:E8:B9:4E:68:59:64:62:31:BB:82:9A:32:30:B0:6F:6D:12"), "clé de signature locale");
  assert.ok(fp.includes("AD:2D:84:89:74:FE:65:DD:99:F8:8C:D2:E5:89:74:22:36:5E:FC:E3:75:E8:43:4B:34:63:A9:04:62:90:7A:29"), "Google Play App Signing");
  assert.equal(new Set(fp).size, fp.length, "aucune empreinte en double");
});
await test("Fiche du Play Store : icône 512 × 512 et bannière 1 024 × 500", () => {
  const taille = f => { const b = readFileSync(RACINE + f); return [b.readUInt32BE(16), b.readUInt32BE(20), b[25]]; }; // largeur, hauteur, type de couleur PNG
  assert.deepEqual(taille("android/fiche/icone-512.png"), [512, 512, 6], "icône : 512 × 512, PNG 32 bits (RVBA)");
  assert.deepEqual(taille("android/fiche/banniere-1024x500.png").slice(0, 2), [1024, 500]);
  assert.ok(taille("android/fiche/banniere-1024x500.png")[2] === 2, "bannière sans transparence");
  assert.ok(lireFichier("mentions-legales.html").includes('<h3 id="android">Application Android</h3>'), "mentions légales : l'appli Android");
});

/* =========================================================
   33. Thème sombre du téléphone : pas d'assombrissement forcé par Chrome
   ========================================================= */
titre("33. Thème sombre du téléphone");
const PAGES_HTML = ["index.html", "mentions-legales.html", ...Object.keys(FAB).filter(f => f.endsWith(".html"))];
await test("Chaque page se déclare « light dark » (sinon Chrome, en thème sombre, inverse ses couleurs, y compris dans l'appli Android)", () => {
  for(const p of PAGES_HTML){
    const h = lireFichier(p);
    assert.equal((h.match(/<meta name="color-scheme" content="light dark">/g) || []).length, 1, `${p} : balise color-scheme`);
  }
  const css = lireFichier("index.html");
  assert.ok(!/color-scheme:\s*(only )?light\b(?!\s+dark)/.test(css.replace(/content="light dark"/, "")), "aucun élément « clair seulement » : Chrome l'assombrirait quand même");
});
await test("Thème sombre du téléphone : cases à cocher dessinées, icônes de date lisibles dans les thèmes clairs et sombres", () => {
  const css = lireFichier("index.html");
  assert.ok(/\.check input\{-webkit-appearance:none;appearance:none;/.test(css), "cases à cocher aux couleurs du thème");
  assert.ok(css.includes("@media (prefers-color-scheme:dark){input::-webkit-calendar-picker-indicator{filter:invert(1)}}"));
  const sombres = [...css.matchAll(/\[data-theme="(\w+)"\] \.error/g)].map(m => m[1]); // thèmes sombres (variante sombre des erreurs)
  assert.ok(sombres.length >= 4);
  for(const t of sombres) assert.ok(css.includes(`[data-theme="${t}"] input::-webkit-calendar-picker-indicator`) && [",", "{"].some(c => css.includes(`[data-theme="${t}"] input${c}`)),`thème sombre ${t} : icônes claires`);
});
await test("Pages fabriquées : mots insécables avec espace en « &nbsp; » (un <span> perdait l'espace avant lui : « duNouvel An »)", () => {
  for(const [nom, h] of Object.entries(FAB)) assert.ok(!/<span class="nw">[^<]* [^<]*<\/span>/.test(h), `${nom} : espace dans un .nw`);
});

/* =========================================================
   34. Notifications de réponse : le Worker (Web Push chiffré, VAPID, un seul envoi, expiration, limites)
   Le « service de notification » est simulé : le banc intercepte l'envoi, le déchiffre comme l'appareil abonné
   (tests/webpush-lecteur.mjs, node:crypto) et vérifie la signature VAPID.
   ========================================================= */
titre("34. Notifications : le Worker");
const WP = await import(new URL("./webpush-lecteur.mjs", import.meta.url).href);
const PUSH = await import(new URL("../worker/src/push.js", import.meta.url).href);
// Clés de test, tirées à chaque passage (jamais les vraies : celles-ci sont des secrets Cloudflare)
const VAPID_TEST = await (async () => {
  const p = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign"]);
  return { pub: Buffer.from(await crypto.subtle.exportKey("raw", p.publicKey)).toString("base64url"), d: (await crypto.subtle.exportKey("jwk", p.privateKey)).d };
})();
const ENV_N = (extra = {}) => ENV({ VAPID_PUBLIQUE: VAPID_TEST.pub, VAPID_PRIVEE: VAPID_TEST.d, CLE_STOCKAGE: Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url"), ...extra });
const ENDPOINT_EX = "https://fcm.googleapis.com/fcm/send/exemple-abonnement-fictif";
const NID = "NNNNNNNNNNNNNNNNNNNNNN", REP_EX = "R".repeat(60);
// Service de notification simulé : enregistre chaque envoi et répond avec le code demandé
let envois = [], codePush = 201;
const vraiFetch = globalThis.fetch;
const avecPush = async f => {
  envois = []; codePush = 201;
  globalThis.fetch = async (url, o) => { envois.push({ url: String(url), headers: o.headers, corps: Buffer.from(o.body) }); return new Response(null, { status: codePush }); };
  try{ await f(); }finally{ globalThis.fetch = vraiFetch; }
};
const abonner = async (env, app, extra = {}) => appel(env, "POST", "/v1/notifs", { id: NID, abo: { endpoint: ENDPOINT_EX, keys: app.keys }, del: await empreinteDe(JETON_EX), expire: Date.now() + 30 * 864e5, ...extra });
const repondre = (env, c = REP_EX, id = NID, ip) => appel(env, "POST", `/v1/notifs/${id}/reponse`, { c }, SITE, ip);

await essaiWorker("S'abonner puis répondre : la notification part chiffrée (RFC 8291), signée (VAPID), avec seulement la réponse chiffrée", async () => {
  await avecPush(async () => {
    const env = ENV_N(), app = WP.appareil();
    const r = await abonner(env, app); assert.equal(r.status, 201);
    const rep = await repondre(env); assert.equal(rep.status, 200); assert.deepEqual(await rep.json(), { ok: true });
    assert.equal(envois.length, 1); const e = envois[0];
    assert.equal(e.url, ENDPOINT_EX);
    assert.equal(e.headers["Content-Encoding"], "aes128gcm"); assert.ok(+e.headers.TTL > 0 && +e.headers.TTL <= 7 * 86400);
    const rev = WP.verifierVapid(e.headers.Authorization, ENDPOINT_EX, VAPID_TEST.pub);
    assert.equal(rev.sub, WORKER.SUJET_VAPID); assert.match(rev.sub, /^mailto:contact.osedemander\.fr$/);
    const message = JSON.parse(WP.dechiffrer(app, e.corps));
    assert.deepEqual(message, { v: 1, i: NID, c: REP_EX }, "le message ne contient que l'identifiant et la réponse chiffrée par la personne invitée");
  });
});
await essaiWorker("Un seul envoi : l'abonnement est effacé dès l'envoi, puis « déjà envoyée » (410) ; identifiant oublié 30 jours après l'expiration", async () => {
  await avecPush(async () => {
    const env = ENV_N(); await abonner(env, WP.appareil()); await repondre(env);
    assert.deepEqual({ ...env.DB.db.prepare("SELECT abo, etat FROM notifs").get() }, { abo: null, etat: "envoye" }, "abonnement effacé de la base");
    const r2 = await repondre(env); assert.equal(r2.status, 410); assert.deepEqual(await r2.json(), { raison: "envoye" });
    assert.equal(envois.length, 1, "aucun second envoi");
    env.DB.db.prepare("UPDATE notifs SET expire = ?").run(Date.now() - WORKER.NOTIF_GARDE - 1000);
    await WORKER.default.scheduled({}, env);
    assert.equal(env.DB.db.prepare("SELECT COUNT(*) AS n FROM notifs").get().n, 0);
    assert.equal((await repondre(env)).status, 404);
  });
});
await essaiWorker("Abonnement chiffré au repos : ni l'adresse du service ni les clés de l'appareil ne sont lisibles dans la base", async () => {
  await avecPush(async () => {
    const env = ENV_N(), app = WP.appareil(); await abonner(env, app);
    const abo = env.DB.db.prepare("SELECT abo FROM notifs").get().abo;
    for(const fragment of ["fcm.googleapis.com", "exemple-abonnement", app.keys.p256dh.slice(0, 20), app.keys.auth]) assert.ok(!abo.includes(fragment), `en clair : ${fragment}`);
    assert.match(abo, /^[\w-]{16}\.[\w-]+$/);
    // Lié à son identifiant : recopié sur un autre identifiant, il ne s'ouvre pas
    await assert.rejects(PUSH.ouvrirAbo(abo, "M".repeat(22), env));
    assert.equal((await PUSH.ouvrirAbo(abo, NID, env)).endpoint, ENDPOINT_EX);
  });
});
await essaiWorker("Expiration : dernier créneau + 7 jours, un an au plus ; abonnement jamais utilisé effacé par la tâche quotidienne", async () => {
  await avecPush(async () => {
    const env = ENV_N();
    const r = await abonner(env, WP.appareil(), { expire: Date.now() + 3 * 365 * 864e5 });
    assert.ok((await r.json()).expire <= Date.now() + 365 * 864e5, "plafonné à un an");
    assert.equal((await abonner(ENV_N(), WP.appareil(), { expire: Date.now() - 1000 })).status, 400, "date passée refusée");
    env.DB.db.prepare("UPDATE notifs SET expire = ?").run(Date.now() - 1000);
    const rep = await repondre(env); assert.equal(rep.status, 410); assert.deepEqual(await rep.json(), { raison: "expire" });
    assert.equal(envois.length, 0, "rien n'est envoyé après l'expiration");
    const env2 = ENV_N(); await abonner(env2, WP.appareil());
    env2.DB.db.prepare("UPDATE notifs SET expire = ?").run(Date.now() - 1000);
    await WORKER.default.scheduled({}, env2);
    assert.deepEqual({ ...env2.DB.db.prepare("SELECT abo, etat FROM notifs").get() }, { abo: null, etat: "expire" });
  });
});
await essaiWorker("Appareil désabonné (404 / 410 du service) : abonnement effacé ; erreur passagère (500) : gardé, on peut réessayer (502)", async () => {
  await avecPush(async () => {
    const env = ENV_N(); await abonner(env, WP.appareil());
    codePush = 500; assert.equal((await repondre(env)).status, 502);
    assert.equal(env.DB.db.prepare("SELECT etat FROM notifs").get().etat, null, "gardé après une erreur passagère");
    codePush = 410; const r = await repondre(env); assert.equal(r.status, 410); assert.deepEqual(await r.json(), { raison: "expire" });
    assert.deepEqual({ ...env.DB.db.prepare("SELECT abo, etat FROM notifs").get() }, { abo: null, etat: "expire" });
  });
});
await essaiWorker("Renoncer : jeton faux refusé (403), bon jeton accepté, plus aucun envoi ensuite", async () => {
  await avecPush(async () => {
    const env = ENV_N(); await abonner(env, WP.appareil());
    assert.equal((await appel(env, "POST", `/v1/notifs/${NID}/supprimer`, { jeton: "C".repeat(43) })).status, 403);
    assert.equal((await appel(env, "POST", `/v1/notifs/${NID}/supprimer`, { jeton: JETON_EX })).status, 200);
    const r = await repondre(env); assert.equal(r.status, 410); assert.deepEqual(await r.json(), { raison: "supprime" });
    assert.equal(envois.length, 0);
  });
});
await essaiWorker("Validation stricte : service de notification inconnu, http, clés mal formées, champ en trop, réponse trop longue ou trop courte", async () => {
  await avecPush(async () => {
    const app = WP.appareil(), del = await empreinteDe(JETON_EX), exp = Date.now() + 864e5;
    const abo = (endpoint, keys = app.keys, plus = {}) => appel(ENV_N(), "POST", "/v1/notifs", { id: NID, abo: { endpoint, keys, ...plus }, del, expire: exp });
    for(const ep of ["https://exemple.com/push", "http://fcm.googleapis.com/fcm/send/x", "https://fcm.googleapis.com:8443/x", "https://fcm.googleapis.com.exemple.com/x", "https://u:p" + "@fcm.googleapis.com/x", "fcm.googleapis.com/x"])
      assert.equal((await abo(ep)).status, 400, ep);
    for(const ep of ["https://updates.push.services.mozilla.com/wpush/v2/x", "https://web.push.apple.com/x", "https://wns2-par02p.notify.windows.com/w/?token=x"])
      assert.equal((await abo(ep)).status, 201, ep);
    assert.equal((await abo(ENDPOINT_EX, { ...app.keys, p256dh: "A".repeat(87) })).status, 400, "pas un point P-256 non compressé");
    assert.equal((await abo(ENDPOINT_EX, { p256dh: app.keys.p256dh })).status, 400);
    assert.equal((await abo(ENDPOINT_EX, app.keys, { expirationTime: null })).status, 400, "champ en trop");
    assert.equal((await appel(ENV_N(), "POST", "/v1/notifs", { id: NID, abo: { endpoint: ENDPOINT_EX, keys: app.keys }, del, expire: exp, x: 1 })).status, 400);
    assert.equal((await appel(ENV_N(), "POST", "/v1/notifs", "x".repeat(WORKER.NOTIF_CORPS_MAX + 1))).status, 413);
    const env = ENV_N(); await abonner(env, app);
    assert.equal((await repondre(env, "R".repeat(WORKER.REPONSE_MAX + 1))).status, 400);
    assert.equal((await repondre(env, "R".repeat(20))).status, 400);
    assert.equal((await repondre(env, "R+R/".repeat(15))).status, 400, "hors base64url");
    assert.equal((await appel(env, "GET", `/v1/notifs/${NID}/reponse`)).status, 405, "aucune lecture");
    assert.equal((await appel(env, "GET", `/v1/notifs/${NID}`)).status, 404);
    assert.equal(envois.length, 0);
  });
});
await essaiWorker("Limites par adresse IP (429), clés absentes ou base indisponible (503)", async () => {
  await avecPush(async () => {
    const comptes = new Map(), limiteur = { limit: async ({ key }) => { const n = (comptes.get(key) || 0) + 1; comptes.set(key, n); return { success: n <= 2 }; } };
    const env = ENV_N({ LIMITE_ENVOI: limiteur }); await abonner(env, WP.appareil());
    codePush = 500;
    assert.deepEqual([(await repondre(env)).status, (await repondre(env)).status, (await repondre(env)).status], [502, 502, 429]);
    assert.equal((await repondre(env, REP_EX, NID, "198.51.100.9")).status, 502, "autre adresse : pas concernée");
    comptes.clear(); const env2 = ENV_N({ LIMITE_ABO: limiteur });
    const a = i => appel(env2, "POST", "/v1/notifs", { id: String(i).padStart(22, "N"), abo: { endpoint: ENDPOINT_EX, keys: WP.appareil().keys }, del: JETON_EX.slice(0, 43), expire: Date.now() + 864e5 });
    assert.deepEqual([(await a(1)).status, (await a(2)).status, (await a(3)).status], [201, 201, 429]);
    assert.equal((await abonner(ENV_N({ VAPID_PRIVEE: undefined }), WP.appareil())).status, 503, "sans clé VAPID");
    const env3 = ENV_N(); env3.DB.panne(true); assert.equal((await abonner(env3, WP.appareil())).status, 503);
  });
});
await test("Notifications : clés hors du dépôt (secrets Cloudflare), clé publique identique dans wrangler.toml et index.html", () => {
  const toml = readFileSync(RACINE + "worker/wrangler.toml", "utf8"), push = readFileSync(RACINE + "worker/src/push.js", "utf8");
  const pub = /^VAPID_PUBLIQUE = "([\w-]{87})"$/m.exec(toml);
  assert.ok(pub, "clé publique VAPID dans wrangler.toml");
  assert.ok(!/VAPID_PRIVEE\s*=|CLE_STOCKAGE\s*=/.test(toml), "jamais la clé privée ni la clé de stockage dans wrangler.toml");
  assert.ok(!/console\.|\.log\(/.test(push.replace(/\/\*[\s\S]*?\*\//g, "")), "aucun journal");
  // Aucune clé privée EC dans le dépôt : ni JWK « d », ni PEM
  const suivis = execFileSync("git", ["ls-files"], { cwd: RACINE, encoding: "utf8" }).split("\n").filter(f => /\.(js|mjs|json|toml|html|md|txt)$/.test(f));
  for(const f of suivis){ const t = readFileSync(RACINE + f, "utf8"); assert.ok(!/"d"\s*:\s*"[\w-]{43}"/.test(t) && !/BEGIN (EC )?PRIVATE KEY/.test(t), `clé privée possible dans ${f}`); }
  for(const r of ["LIMITE_ABO", "LIMITE_ENVOI"]) assert.ok(toml.includes(`name = "${r}"`), r);
  const sch = readFileSync(RACINE + "worker/schema.sql", "utf8");
  assert.ok(/CREATE TABLE IF NOT EXISTS notifs \(\s*id\s+TEXT PRIMARY KEY,\s*abo\s+TEXT,\s*del\s+TEXT NOT NULL,\s*expire INTEGER NOT NULL,\s*etat\s+TEXT\s*\)/.test(sch), "aucune colonne pour la réponse ni pour l'invitation");
});

/* =========================================================
   35. Notifications de réponse : le site (lien, confidentialité, écrans, envoi de bout en bout, historique, sw.js)
   ========================================================= */
titre("35. Notifications : le site");
const NZ_EX = "QUJDREVGR0hJSktMTU5PUA.ZXhlbXBsZS1kZS1jbGUxMg";
await test("Lien : champ nz / Z validé strictement ; jamais dans un rappel ni une version partagée", async () => {
  const d = INV({ nz: NZ_EX });
  assert.equal(d.nz, NZ_EX);
  assert.equal((await L.decodeData(await L.encodeData(d))).nz, NZ_EX, "aller-retour (format compact)");
  for(const faux of ["court.court", NZ_EX + "A", NZ_EX.replace(".", ":"), 12, null, NZ_EX + ".x"]) assert.ok(!("nz" in INV({ nz: faux })), `refusé : ${faux}`);
  assert.ok(!("nz" in L.sanitize({ ...INV(), nz: NZ_EX, rv: 1 })) && !("nz" in L.sanitize({ ...INV(), nz: NZ_EX, vu: 1 })), "ni rappel ni version partagée");
  const compact = c => L.decodeData("x" + Buffer.from(JSON.stringify(c)).toString("base64url"));
  const base = { f: "Alex", t: "Sam", q: 1, a: "Dîner", w: 600000 };
  assert.equal((await compact({ ...base, Z: NZ_EX })).nz, NZ_EX);
  await assert.rejects(compact({ ...base, Z: "court" }), "Z mal formé : lien refusé");
  await assert.rejects(compact({ ...base, Z: 5 }));
  assert.ok(L.LINK_KEYS.includes("Z"));
});
await test("Liens dérivés sans notification : rappel d'agenda, « Partager la surprise », image (avec ou sans coordonnées)", () => {
  const d = INV({ nz: NZ_EX, c: "wa", ci: "06 00 00 00 01" });
  assert.ok(!("nz" in PAGE.lire("reminderData")(d, 0)), "rappel");
  assert.ok(!("nz" in PAGE.lire("shareData")(d, 0)), "partage");
  const img = PAGE.lire("imageData");
  assert.ok(!("nz" in img(d)) && !("ci" in img(d)) && img(d).c === "any", "image « story ou groupe » : ni coordonnées ni notification");
});
await essaiWorker("Image « Pour qui ? » : « {prénom} uniquement » = le lien de l'invitation (coordonnées et notification) ; « story ou groupe » = lien séparé sans les deux", async () => {
  const r = reseau(); brancher(r);
  const S = PAGE.lire("S"), image = PAGE.lire("imageLink");
  try{
    // Notification seule (sans coordonnées)
    const d = INV({ nz: NZ_EX, c: "any" }), long = LOCAL + "/#i=" + await L.encodeData(d), sh = await PAGE.lire("createShort")(long.split("#i=")[1], LOCAL + "/");
    Object.assign(S, { link: sh.link, longLink: long, imgLinks: {}, chId: "", nz: NZ_EX, to: "Sam" });
    assert.equal(await image(false), sh.link, "pour Sam : le même lien court que le lien direct");
    assert.equal((await relire(await image(false))).nz, NZ_EX, "avec la notification");
    const groupe = await image(true);
    assert.ok(groupe !== sh.link && /#s=/.test(groupe), "story ou groupe : lien court séparé");
    assert.ok(!("nz" in await relire(groupe)), "sans la notification");
    // Rien à retirer : le même lien dans les deux cas, aucun dépôt de plus
    const d2 = INV({ c: "any" }), long2 = LOCAL + "/#i=" + await L.encodeData(d2), sh2 = await PAGE.lire("createShort")(long2.split("#i=")[1], LOCAL + "/");
    Object.assign(S, { link: sh2.link, longLink: long2, imgLinks: {}, chId: "", nz: "" });
    const n = r.journal.length;
    assert.equal(await image(true), sh2.link); assert.equal(r.journal.length, n, "aucun lien séparé inutile");
  } finally { Object.assign(S, { link: "", longLink: undefined, imgLinks: {}, chId: "", nz: "", to: "" }); }
  const note = PAGE.lire("imageWhoNote");
  Object.assign(S, { to: "Sam" });
  assert.equal(note(true, true, true), "L'image ouvre une version sans tes coordonnées ni la notification de réponse : elle peut circuler sans risque. La réponse se fera par le partage du téléphone.");
  assert.equal(note(true, false, true), "L'image ouvre une version sans la notification de réponse : elle peut circuler sans risque. La réponse se fera par le partage du téléphone.");
  assert.equal(note(false, true, true), "L'image ouvre l'invitation comme le lien direct, avec tes coordonnées et la notification de réponse. Envoie-la seulement à Sam.");
  assert.equal(note(false, false, true), "L'image ouvre l'invitation comme le lien direct, avec la notification de réponse. Envoie-la seulement à Sam.");
  assert.equal(note(false, true, false), "L'image ouvre l'invitation comme le lien direct, avec tes coordonnées. Envoie-la seulement à Sam.");
  Object.assign(S, { to: "" });
  assert.ok(PAGE.lire("bindCreator").toString().includes('S.nz = notif?.nz || "";'), "la notification du lien est retenue à la création");
});
await essaiWorker("Ouvrir une invitation avec notification n'appelle jamais le Worker (aucun suivi des ouvertures)", async () => {
  const r = reseau(); brancher(r);
  const lien = LOCAL + "/#i=" + await L.encodeData(INV({ nz: NZ_EX }));
  const h = await ouvrirLien(lien);
  assert.ok(h.includes('class="envelope'), "l'invitation s'ouvre");
  assert.equal(PAGE.lire("D").nz, NZ_EX);
  assert.equal(r.journal.length, 0, "aucune requête à l'ouverture");
});
await essaiWorker("Envoi de bout en bout : la page chiffre, le Worker transmet sans lire, l'appareil abonné déchiffre « oui » et le créneau, rien d'autre", async () => {
  await avecPush(async () => {
    const r = reseau(ENV_N({ ORIGINES: LOCAL })); brancher(r);
    const app = WP.appareil(), key = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("base64url"), nz = NID + "." + key;
    assert.equal((await appel(r.env, "POST", "/v1/notifs", { id: NID, abo: { endpoint: ENDPOINT_EX, keys: app.keys }, del: await empreinteDe(JETON_EX), expire: Date.now() + 864e5 }, LOCAL)).status, 201);
    const envoyer = PAGE.lire("sendNotif");
    assert.equal(await envoyer(nz, "o", 1), "ok");
    const corps = r.journal.at(-1).body;
    assert.ok(/^\{"c":"[\w-]+"\}$/.test(corps), "la requête ne contient que la réponse chiffrée");
    for(const clair of ['"r"', '"o"', "Alex", "Sam", key]) assert.ok(!corps.includes(clair), `en clair dans la requête : ${clair}`);
    const m = JSON.parse(WP.dechiffrer(app, envois[0].corps));
    // Ce que fait sw.js : AES-GCM avec la clé du lien, l'identifiant en données associées
    const blob = Buffer.from(m.c, "base64url"); assert.equal(blob[0], 1);
    const k = await crypto.subtle.importKey("raw", Buffer.from(key, "base64url"), "AES-GCM", false, ["decrypt"]);
    const rep = JSON.parse(Buffer.from(await crypto.subtle.decrypt({ name: "AES-GCM", iv: blob.subarray(1, 13), additionalData: Buffer.from(NID) }, k, blob.subarray(13))));
    assert.deepEqual(rep, { r: "o", s: 1 }, "seulement la réponse et le créneau");
    assert.equal(await envoyer(nz, "n", null), "deja", "second envoi : « déjà envoyée »");
    assert.equal(await envoyer("M".repeat(22) + "." + key, "o", null), "fini", "inconnu : plus possible");
    PAGE.ecrire("shortFetch", async () => { throw new TypeError("Failed to fetch"); });
    assert.equal(await envoyer(nz, "o", null), "reseau");
  });
});
await test("Fin de vie de l'abonnement : dernier créneau + 7 jours, un an au plus, jamais dans le passé", () => {
  const exp = PAGE.lire("notifExpire"), j = 864e5, iso = t => { const x = new Date(t); return [x.toISOString().slice(0, 10), "12:00"]; };
  const loin = Date.now() + 30 * j, plusLoin = Date.now() + 60 * j;
  const e = exp([iso(loin), iso(plusLoin)]);
  assert.ok(Math.abs(e - (new Date(iso(plusLoin)[0] + "T12:00").getTime() + 7 * j)) < 1000, "dernier créneau + 7 jours");
  assert.ok(exp([iso(Date.now() + 900 * j)]) <= Date.now() + 365 * j + 1000, "un an au plus");
  assert.ok(exp([["2020-01-01", "10:00"]]) > Date.now(), "jamais dans le passé");
});
await test("Création : case décochée par défaut, cochée si l'autorisation est déjà accordée ; messages clairs quand ce n'est pas possible", () => {
  const S = PAGE.lire("S"), html = PAGE.lire("notifHTML"), avant = PAGE.lire("notifSupport");
  const essai = (support, permission) => {
    globalThis.Notification = { permission }; PAGE.ecrire("notifSupport", () => support);
    Object.assign(S, { notif: undefined, to: "Sam", link: "" });
    return html();
  };
  try{
    let h = essai("ok", "default");
    assert.ok(h.includes("🔔 Me prévenir dès que Sam répond") && !/id="notifMe" checked/.test(h), "décochée par défaut");
    assert.ok(h.includes("Ton navigateur te demandera l'autorisation."));
    h = essai("ok", "granted");
    assert.ok(/id="notifMe" checked/.test(h), "déjà autorisé : cochée");
    h = essai("ios", "default");
    assert.ok(/id="notifMe"\s+disabled/.test(h) && h.includes("Sur iPhone, ajoute d'abord Ose Demander à ton écran d'accueil"));
    h = essai("refuse", "denied");
    assert.ok(h.includes("disabled") && h.includes("Les notifications sont bloquées pour ce site."));
    h = essai("non", "default");
    assert.ok(h.includes("disabled") && h.includes("Ce navigateur ne permet pas les notifications"));
    assert.deepEqual(principales(h), [], "aucune action principale de plus");
  } finally { delete globalThis.Notification; PAGE.ecrire("notifSupport", avant); Object.assign(S, { notif: undefined, to: "" }); }
  // Sans navigateur compatible (banc) : « non » ; iPhone hors de l'appli installée : « ios »
  assert.equal(PAGE.lire("notifSupport")(), "non");
  assert.equal(chargerPage({ ios: true }).lire("notifSupport")(), "ios");
  const make = PAGE.lire("bindCreator").toString();
  const avantAttente = make.slice(make.indexOf('$("#make")?.addEventListener'), make.indexOf("await perm"));
  assert.ok(avantAttente.includes("Notification.requestPermission()") && !avantAttente.includes("await "), "autorisation demandée pendant le toucher, avant toute attente (Safari)");
  assert.ok(make.includes("S.notif && notifSupport()===\"ok\""), "seulement si la case est cochée");
  assert.ok(make.includes("buildLink(notif?.nz)"));
});
await test("Personne invitée : « Prévenir … de ma réponse » en bouton secondaire, après le Oui et après un vrai refus ; états clairs", () => {
  const D0 = PAGE.lire("D"), html = PAGE.lire("notifBtnHTML");
  try{
    PAGE.ecrire("D", INV({ nz: NZ_EX })); PAGE.ecrire("notifSent", "");
    let h = html("o");
    assert.ok(h.includes('class="btn" id="notifR"') && h.includes("🔔 Prévenir Alex de ma réponse"), "bouton secondaire");
    assert.ok(h.includes("Seulement ta réponse et le créneau choisi, rien d'autre."));
    assert.ok(html("n").includes("Seulement ta réponse, sans ton message."), "refus : sans le texte écrit");
    assert.deepEqual(principales(h), []);
    PAGE.ecrire("notifSent", "ok"); assert.ok(html("o").includes("Notification envoyée à Alex.") && html("o").includes('role="status"'));
    PAGE.ecrire("notifSent", "deja"); assert.ok(html("o").includes("Ta réponse a déjà été envoyée en notification."));
    PAGE.ecrire("notifSent", "fini"); assert.ok(html("o").includes("Plus possible de prévenir Alex par notification : envoie ta réponse par message."));
    PAGE.ecrire("notifSent", "reseau"); assert.ok(html("o").includes("La notification n'est pas partie. Réessaie dans un instant.") && html("o").includes('id="notifR"'));
    PAGE.ecrire("D", INV()); PAGE.ecrire("notifSent", ""); assert.equal(html("o"), "", "sans notification demandée : rien");
  } finally { PAGE.ecrire("D", D0); PAGE.ecrire("notifSent", ""); }
  assert.ok(PAGE.lire("sendHTML").toString().includes('afterMode==="yes" ? `<div class="notif-box" id="notifBox">${notifBtnHTML("o")}</div>`'), "après le Oui (jamais depuis le rappel)");
  assert.ok(PAGE.lire("openRefuse").toString().includes('notifBtnHTML("n")'), "après un vrai refus");
  assert.ok(PAGE.lire("notifyReply").toString().includes('toast(Tx("Choisis d\'abord ton créneau"))'), "créneau choisi d'abord");
});
await test("Mes invitations : statut « Répondu : Oui / Non » gardé sur l'appareil, validé strictement, exporté", async () => {
  const lien = LOCAL + "/#i=" + await L.encodeData(INV({ nz: NZ_EX, sl: [["2027-03-12", "20:00"], ["2027-03-13", "19:30"]], d: undefined, h: undefined }));
  const d = await L.decodeData(lien.split("#i=")[1]);
  const e = PAGE.lire("entryFrom")(d, lien, undefined, undefined, { njeton: JETON_EX });
  assert.equal(e.nid, NZ_EX.slice(0, 22), "identifiant tiré du lien");
  const ok = PAGE.lire("validEntry");
  assert.ok(ok(e));
  const recu = { ...e, rep: "o", repAt: "2027-03-01T10:00:00.000Z", repSlot: 1 };
  assert.ok(ok(recu));
  for(const faux of [{ rep: "peut-être" }, { repSlot: 2 }, { repAt: "hier" }, { nid: "court" }, { njeton: "x" }, { rep: undefined }])
    assert.ok(!ok({ ...recu, ...faux }), `refusé : ${JSON.stringify(faux)}`);
  assert.ok(!ok({ ...e, nid: undefined, njeton: JETON_EX }), "pas de jeton sans identifiant");
  const aff = PAGE.lire("histReply");
  assert.ok(aff(recu).includes("Répondu : Oui 🎉, samedi 13 mars à 19 h 30"), aff(recu));
  assert.ok(aff({ ...recu, rep: "n", repSlot: undefined }).includes("Répondu : Non"));
  assert.ok(aff(e).includes("🔔 Notification activée sur cet appareil"));
  assert.equal(aff({ ...e, nid: undefined, njeton: undefined }), "");
  assert.ok(PAGE.lire("HIST_FIELDS").includes("rep"), "le statut part avec l'export");
});
await test("sw.js : notification toujours affichée, réponse déchiffrée sur l'appareil, aucun envoi ailleurs", () => {
  const sw = readFileSync(RACINE + "sw.js", "utf8"), push = sw.slice(sw.indexOf("Notifications de réponse"));
  assert.ok(push.includes('self.addEventListener("push"') && push.includes('self.addEventListener("notificationclick"'));
  assert.ok(push.includes("await self.registration.showNotification(title"), "toujours une notification (exigé par les navigateurs)");
  assert.ok(!/\bfetch\(/.test(push), "aucune requête réseau à la réception");
  assert.ok(push.includes("additionalData: new TextEncoder().encode(nid)"), "réponse liée à son identifiant");
  assert.ok(push.includes('a répondu oui 🎉') && push.includes('a répondu non') && push.includes("Merci d'avoir osé demander 💛"));
  assert.ok(push.includes('"./#mes-invitations"'), "le toucher ouvre « Mes invitations »");
  const idx = readFileSync(RACINE + "index.html", "utf8");
  assert.ok(idx.includes('const NOTIF_DB = "ose-notifs";') && sw.includes('const NOTIF_DB = "ose-notifs";'), "même base des deux côtés");
});
await test("Notifications : clé publique VAPID identique dans index.html et wrangler.toml", () => {
  const toml = readFileSync(RACINE + "worker/wrangler.toml", "utf8");
  assert.equal(PAGE.lire("PUSH_PUB"), /^VAPID_PUBLIQUE = "([\w-]{87})"$/m.exec(toml)[1]);
  assert.equal(Buffer.from(PAGE.lire("PUSH_PUB"), "base64url")[0], 4, "point P-256 non compressé");
});

await test("Mentions légales : notifications facultatives, ce qui est gardé, combien de temps, chiffrement de bout en bout, appli Android", () => {
  const ml = readFileSync(RACINE + "mentions-legales.html", "utf8").replace(/\s+/g, " ");
  for(const t of ['<h3 id="notifications">Notifications de réponse</h3>', "facultative et décochée par défaut", "Seuls sa réponse (oui ou non) et le créneau choisi",
    "Le message écrit pour un refus n'est jamais transmis", "elle n'est déchiffrée que sur votre appareil", "l'abonnement est effacé dès que la notification est partie",
    "sept jours après le dernier créneau proposé, et au plus tard un an", "Ouvrir une invitation n'envoie rien à ce service", "jamais dans le code publié",
    "Elle ne demande qu'une autorisation, celle d'afficher des notifications", "Notifications de réponse, seulement si vous les demandez.",
    "une question est posée : « Pour qui est cette image ? »", "Avec « Pour un groupe », choisi par défaut", "n'envoyez cette image qu'à la personne invitée"])
    assert.ok(ml.includes(t), `« ${t} » absent des mentions légales`);
  const rd = readFileSync(RACINE + "android/README.md", "utf8");
  assert.ok(rd.includes("Identifiants de l'appareil ou autres") && rd.includes("POST_NOTIFICATIONS"), "README : formulaire « Sécurité des données »");
});

/* =========================================================
   36. Page « Supprimer mes données » (lien demandé par la Play Console)
   ========================================================= */
titre("36. Supprimer mes données");
await test("Page /supprimer-mes-donnees/ : nom de l'appli, suppression soi-même, demande par e-mail, durées, liens", () => {
  const h = FAB["supprimer-mes-donnees/index.html"];
  assert.ok(h, "page fabriquée par outils/pages.mjs");
  const txt = h.replace(/<style>[\s\S]*?<\/style>|<svg[\s\S]*?<\/svg>/g, "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&#39;/g, "'").replace(/\s+/g, " ");
  for(const t of ["l'appli « Ose Demander », sur Google Play", "« Supprimer le lien en ligne »", "effacé automatiquement dès que la notification est partie",
    "« Retirer de l'historique »", "Il reste uniquement sur ton appareil", "« Effacer les données »", "le lien de l'invitation concernée",
    "dans un délai d'un mois au plus, comme le prévoit le RGPD", "un an au plus après la création du lien", "7 jours après le dernier créneau proposé",
    "Journaux : aucun.", "jamais conservée"])
    assert.ok(txt.includes(t), `« ${t} » absent`);
  assert.ok(h.includes('href="mailto:contact' + '@osedemander.fr?subject=Suppression%20de%20mes%20donn%C3%A9es"'), "lien e-mail avec objet");
  assert.ok(h.includes('href="/mentions-legales.html#confidentialite"'), "lien vers la confidentialité");
  assert.ok(h.includes('<a class="btn primary" href="/#mes-invitations">Ouvrir « Mes invitations »</a>'), "une action principale : Mes invitations");
  assert.equal((h.match(/class="btn primary"/g) || []).length, 1);
  assert.equal((h.match(/<h1[ >]/g) || []).length, 1);
  assert.ok(h.includes(`<link rel="canonical" href="${SITE_URL}supprimer-mes-donnees/">`));
  assert.ok(!/noindex/.test(h), "page indexable (la Play Console doit pouvoir l'ouvrir)");
  assert.ok(pagesDuPlan().includes(`${SITE_URL}supprimer-mes-donnees/`), "dans le plan du site");
  assert.ok(lireFichier("mentions-legales.html").includes('<a href="/supprimer-mes-donnees/">Supprimer mes données</a>'), "lien depuis les mentions légales");
  assert.ok(!/\b(prévenu|averti|informé)\b/.test(txt), "textes neutres");
});

/* =========================================================
   37. Notifications de révélation : le Worker (tâche planifiée à la minute, rien que l'identifiant, effacement, limites, temps de calcul)
   ========================================================= */
titre("37. Révélation : le Worker");
const RID = i => String(i).padStart(22, "R");
const minute = 60 * 1000;
const abonnerRappels = async (env, app, envois, extra = {}) => appel(env, "POST", "/v1/rappels", { abo: { endpoint: ENDPOINT_EX, keys: app.keys }, envois, del: await empreinteDe(JETON_EX), ...extra });
const passage = (env, quand = Date.now()) => WORKER.default.scheduled({ scheduledTime: quand }, env);
// Une ligne arrivée à échéance (heure dans le passé) : on recule l'heure prévue dans la base
const echeance = (env, id, avant = 0) => env.DB.db.prepare("UPDATE rappels SET heure = ?, prochain = ? WHERE id = ?").run(Date.now() - avant, Date.now() - avant, id);

await essaiWorker("S'abonner : une ligne par heure, abonnement chiffré, ni lien ni contenu ; rien n'est envoyé avant l'heure", async () => {
  await avecPush(async () => {
    const env = ENV_N(), app = WP.appareil();
    const r = await abonnerRappels(env, app, [{ id: RID(1), heure: Date.now() + 30 * minute }, { id: RID(2), heure: Date.now() + 90 * minute }]);
    assert.equal(r.status, 201); assert.deepEqual(await r.json(), { n: 2 });
    const lignes = env.DB.db.prepare("SELECT * FROM rappels ORDER BY id").all();
    assert.equal(lignes.length, 2);
    for(const l of lignes){
      assert.deepEqual(Object.keys(l).sort(), ["abo", "del", "etat", "heure", "id", "prochain"], "aucune colonne pour le lien, la clé ou la surprise");
      for(const clair of ["fcm.googleapis.com", app.keys.auth]) assert.ok(!l.abo.includes(clair), "abonnement chiffré");
    }
    await passage(env);
    assert.equal(envois.length, 0, "rien avant l'heure prévue");
  });
});
await essaiWorker("À l'heure : la notification part chiffrée et signée, avec seulement l'identifiant ; l'abonnement est effacé, jamais renvoyé", async () => {
  await avecPush(async () => {
    const env = ENV_N(), app = WP.appareil();
    await abonnerRappels(env, app, [{ id: RID(1), heure: Date.now() + 30 * minute }, { id: RID(2), heure: Date.now() + 90 * minute }]);
    echeance(env, RID(1));
    await passage(env);
    assert.equal(envois.length, 1, "seulement celle arrivée à échéance");
    WP.verifierVapid(envois[0].headers.Authorization, ENDPOINT_EX, VAPID_TEST.pub);
    assert.equal(envois[0].headers.Urgency, "high");
    assert.deepEqual(JSON.parse(WP.dechiffrer(app, envois[0].corps)), { v: 1, k: "rv", i: RID(1) }, "rien d'autre que l'identifiant");
    assert.deepEqual({ ...env.DB.db.prepare("SELECT abo, etat FROM rappels WHERE id = ?").get(RID(1)) }, { abo: null, etat: "envoye" });
    await passage(env); await passage(env);
    assert.equal(envois.length, 1, "jamais renvoyée");
  });
});
await essaiWorker(`Par passage : ${WORKER.RAPPEL_LOT} envois au plus, le reste part au passage suivant`, async () => {
  await avecPush(async () => {
    const env = ENV_N(), app = WP.appareil(), n = WORKER.RAPPEL_LOT + 3;
    for(let k = 0; k < n; k += 6) await abonnerRappels(env, app, Array.from({ length: Math.min(6, n - k) }, (_, j) => ({ id: RID(100 + k + j), heure: Date.now() + 30 * minute })));
    env.DB.db.prepare("UPDATE rappels SET heure = ?, prochain = ?").run(Date.now() - 1000, Date.now() - 1000);
    await passage(env); assert.equal(envois.length, WORKER.RAPPEL_LOT);
    await passage(env); assert.equal(envois.length, n);
  });
});
await essaiWorker("Temps de calcul d'un passage complet (chiffrement et signature) : loin de la limite de 10 ms de l'offre gratuite", async () => {
  await avecPush(async () => {
    const env = ENV_N(), app = WP.appareil(), mesures = [];
    for(let essai = 0; essai < 7; essai++){
      env.DB.db.exec("DELETE FROM rappels");
      await abonnerRappels(env, app, Array.from({ length: WORKER.RAPPEL_LOT }, (_, j) => ({ id: RID(200 + essai * 10 + j), heure: Date.now() + 30 * minute })));
      env.DB.db.prepare("UPDATE rappels SET heure = ?, prochain = ?").run(Date.now() - 1000, Date.now() - 1000);
      // Temps écoulé (majore le temps de calcul : ici rien n'attend le réseau) ; le compteur de calcul de Windows est trop grossier
      const avant = envois.length, t0 = performance.now(); await passage(env); mesures.push(performance.now() - t0);
      assert.equal(envois.length - avant, WORKER.RAPPEL_LOT, "le passage a bien envoyé le lot");
    }
    mesures.sort((a, b) => a - b);
    // Ce que Cloudflare compte (la base D1 tourne ailleurs) : par envoi, ouvrir l'abonnement et chiffrer le message ;
    // la signature VAPID, une fois par passage. Meilleur temps sur 50 essais (le moins perturbé par la machine).
    const abo = env.DB.db.prepare("SELECT abo, id FROM rappels LIMIT 1").get();
    const scelle = await PUSH.scellerAbo({ endpoint: ENDPOINT_EX, keys: app.keys }, RID(999), env), msg = new TextEncoder().encode(JSON.stringify({ v: 1, k: "rv", i: RID(999) }));
    // Mesure RELATIVE, fiable sur une machine chargée : chaque passage simulé (envois + signature) est chronométré juste à côté
    // d'un étalon de même nature (par envoi : un échange ECDH P-256 et un chiffrement AES-GCM ; une signature ECDSA P-256),
    // avec des clés fixes, sans le code du Worker. Une charge ralentit les deux pareil : le rapport passage / étalon ne bouge
    // presque pas. On garde la médiane de 60 rapports, ramenée en millisecondes de la machine de référence (ETALON_REF, mesuré
    // au calme). Un temps absolu, lui, échouait au hasard dès que la machine était occupée.
    const ETALON_REF = 1.0, sub = crypto.subtle;
    const ecdh = await sub.generateKey({ name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]), autre = await sub.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
    const ecdsa = await sub.generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]), aes = await sub.generateKey({ name: "AES-GCM", length: 128 }, false, ["encrypt"]);
    const charge = new Uint8Array(4096), iv = new Uint8Array(12);
    const etalon = async () => { const t = performance.now();
      for(let k = 0; k < WORKER.RAPPEL_LOT; k++){ await sub.deriveBits({ name: "ECDH", public: autre.publicKey }, ecdh.privateKey, 256); await sub.encrypt({ name: "AES-GCM", iv }, aes, charge); }
      await sub.sign({ name: "ECDSA", hash: "SHA-256" }, ecdsa.privateKey, charge.subarray(0, 200));
      return performance.now() - t; };
    const passageSeul = async () => {
      const t = performance.now();
      for(let k = 0; k < WORKER.RAPPEL_LOT; k++) await PUSH.chiffrerPush(await PUSH.ouvrirAbo(scelle, RID(999), env), msg);
      await PUSH.enteteVapid(ENDPOINT_EX, VAPID_TEST.pub, VAPID_TEST.d);
      return performance.now() - t;
    };
    const mediane = l => [...l].sort((a, b) => a - b)[l.length >> 1];
    await passageSeul(); await etalon(); // échauffement (compilation, clés)
    const rapports = [], bruts = [], etalons = [];
    for(let i = 0; i < 60; i++){ const p = await passageSeul(), e = await etalon(); rapports.push(p / e); bruts.push(p); etalons.push(e); }
    const estime = mediane(rapports) * ETALON_REF;
    console.log(`    (passage de ${WORKER.RAPPEL_LOT} envois : ${estime.toFixed(1)} ms ramenés à la machine de référence ; mesuré ici ${mediane(bruts).toFixed(1)} ms pour un étalon de ${mediane(etalons).toFixed(1)} ms ; passage complet avec la base simulée : ${mesures[3].toFixed(1)} ms)`);
    assert.ok(abo, "lot en base");
    assert.ok(estime <= 7, `${estime.toFixed(1)} ms de calcul (machine de référence) : trop près de la limite de 10 ms, réduire RAPPEL_LOT`);
    assert.ok(WORKER.RAPPEL_LOT >= 3 && WORKER.RAPPEL_LOT <= 6, "6 envois par passage au plus (~0,9 ms chacun)");
  });
});
await essaiWorker("Erreur passagère : nouvel essai 15 minutes plus tard ; appareil désabonné : effacé ; 7 jours après l'heure : effacé sans envoi", async () => {
  await avecPush(async () => {
    const env = ENV_N(), app = WP.appareil();
    await abonnerRappels(env, app, [{ id: RID(1), heure: Date.now() + 30 * minute }, { id: RID(2), heure: Date.now() + 30 * minute }, { id: RID(3), heure: Date.now() + 30 * minute }]);
    echeance(env, RID(1)); codePush = 503;
    await passage(env);
    const l = env.DB.db.prepare("SELECT etat, prochain, abo FROM rappels WHERE id = ?").get(RID(1));
    assert.equal(l.etat, null); assert.ok(l.abo); assert.ok(l.prochain > Date.now() + 14 * minute, "nouvel essai dans 15 minutes");
    await passage(env); assert.equal(envois.length, 1, "pas de nouvel essai avant 15 minutes");
    echeance(env, RID(2)); codePush = 410;
    await passage(env);
    assert.deepEqual({ ...env.DB.db.prepare("SELECT abo, etat FROM rappels WHERE id = ?").get(RID(2)) }, { abo: null, etat: "expire" });
    echeance(env, RID(3), WORKER.RAPPEL_GARDE + minute); const avant = envois.length;
    await passage(env);
    assert.equal(envois.length, avant, "trop tard : rien n'est envoyé");
    assert.deepEqual({ ...env.DB.db.prepare("SELECT abo, etat FROM rappels WHERE id = ?").get(RID(3)) }, { abo: null, etat: "expire" });
  });
});
await essaiWorker("Renoncer (case décochée) : jeton faux refusé, bon jeton accepté, rien n'est envoyé ensuite ; identifiants oubliés par le nettoyage quotidien", async () => {
  await avecPush(async () => {
    const env = ENV_N();
    await abonnerRappels(env, WP.appareil(), [{ id: RID(1), heure: Date.now() + 30 * minute }]);
    assert.equal((await appel(env, "POST", `/v1/rappels/${RID(1)}/supprimer`, { jeton: "C".repeat(43) })).status, 403);
    assert.equal((await appel(env, "POST", `/v1/rappels/${RID(1)}/supprimer`, { jeton: JETON_EX })).status, 200);
    assert.equal((await appel(env, "POST", `/v1/rappels/${RID(1)}/supprimer`, { jeton: JETON_EX })).status, 410);
    echeance(env, RID(1)); await passage(env);
    assert.equal(envois.length, 0);
    env.DB.db.prepare("UPDATE rappels SET heure = ?").run(Date.now() - WORKER.RAPPEL_GARDE - WORKER.NOTIF_GARDE - minute);
    await passage(env, Date.UTC(2026, 9, 21, 12, 0)); assert.equal(env.DB.db.prepare("SELECT COUNT(*) AS n FROM rappels").get().n, 1, "pas de nettoyage à midi");
    await passage(env, Date.UTC(2026, 9, 21, 3, 17)); assert.equal(env.DB.db.prepare("SELECT COUNT(*) AS n FROM rappels").get().n, 0, "nettoyage quotidien à 3 h 17 UTC");
  });
});
await essaiWorker("Validation stricte : 6 heures au plus, heure passée ou trop lointaine, doublons, champs en trop, service inconnu, taille ; aucune lecture", async () => {
  await avecPush(async () => {
    const app = WP.appareil(), h = Date.now() + 30 * minute, essai = (envois, extra) => abonnerRappels(ENV_N(), app, envois, extra);
    assert.equal((await essai(Array.from({ length: 7 }, (_, j) => ({ id: RID(j), heure: h })))).status, 400, "7 heures");
    assert.equal((await essai([])).status, 400);
    assert.equal((await essai([{ id: RID(1), heure: Date.now() - minute }])).status, 400, "heure passée");
    assert.equal((await essai([{ id: RID(1), heure: Date.now() + 10 * 1000 }])).status, 400, "moins d'une minute");
    assert.equal((await essai([{ id: RID(1), heure: Date.now() + 400 * 864e5 }])).status, 400, "plus d'un an");
    assert.equal((await essai([{ id: RID(1), heure: h }, { id: RID(1), heure: h + minute }])).status, 400, "identifiant en double");
    assert.equal((await essai([{ id: RID(1), heure: h, lien: "x" }])).status, 400, "champ en trop dans un envoi");
    assert.equal((await essai([{ id: RID(1), heure: h }], { lien: "https://osedemander.fr/#s=x" })).status, 400, "jamais de lien");
    assert.equal((await appel(ENV_N(), "POST", "/v1/rappels", { abo: { endpoint: "https://exemple.com/x", keys: app.keys }, envois: [{ id: RID(1), heure: h }], del: await empreinteDe(JETON_EX) })).status, 400);
    assert.equal((await appel(ENV_N(), "POST", "/v1/rappels", "x".repeat(WORKER.NOTIF_CORPS_MAX + 1))).status, 413);
    const env = ENV_N(); await abonnerRappels(env, app, [{ id: RID(1), heure: h }]);
    assert.equal((await abonnerRappels(env, app, [{ id: RID(1), heure: h }])).status, 409);
    assert.equal((await appel(env, "GET", "/v1/rappels")).status, 405, "aucune lecture");
    assert.equal((await appel(env, "GET", `/v1/rappels/${RID(1)}`)).status, 404);
    assert.equal(envois.length, 0);
  });
});
await essaiWorker("Limite par adresse IP (429), CORS limité et no-store, clés absentes (503)", async () => {
  const comptes = new Map(), limiteur = { limit: async ({ key }) => { const n = (comptes.get(key) || 0) + 1; comptes.set(key, n); return { success: n <= 2 }; } };
  const env = ENV_N({ LIMITE_ABO: limiteur }), app = WP.appareil(), h = Date.now() + 30 * minute;
  const st = [];
  for(let i = 0; i < 3; i++) st.push((await abonnerRappels(env, app, [{ id: RID(i), heure: h }])).status);
  assert.deepEqual(st, [201, 201, 429]);
  const autre = await appel(ENV_N(), "POST", "/v1/rappels", {}, "https://pirate.example"); assert.equal(autre.status, 403);
  const r = await abonnerRappels(ENV_N(), app, [{ id: RID(9), heure: h }]); assert.equal(r.headers.get("Cache-Control"), "no-store");
  assert.equal((await abonnerRappels(ENV_N({ VAPID_PRIVEE: undefined }), app, [{ id: RID(9), heure: h }])).status, 503);
});
await test("Tâche planifiée : une seule, chaque minute (offre gratuite) ; signature VAPID gardée en mémoire", () => {
  const toml = readFileSync(RACINE + "worker/wrangler.toml", "utf8");
  assert.ok(/^crons = \["\* \* \* \* \*"\]/m.test(toml), "chaque minute");
  assert.equal((toml.match(/^crons = /gm) || []).length, 1);
  const push = readFileSync(RACINE + "worker/src/push.js", "utf8");
  assert.ok(push.includes("Authorization: await vapid(abo.endpoint, env)") && push.includes("const vapidMemo = new Map();"));
});

/* =========================================================
   38. Notifications de révélation : le site (heures, corps envoyé, case, iPhone et navigateurs intégrés, sw.js)
   ========================================================= */
titre("38. Révélation : le site");
const atLocal = ms => { const x = new Date(ms), p = n => String(n).padStart(2, "0"); return `${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())}T${p(x.getHours())}:${p(x.getMinutes())}`; };
const INV_REV = (decalages = [3 * 3600e3]) => {
  const sc = PAGE.lire("scramble");
  if(decalages.length === 1) return INV({ a: { v: "r", h: "Indice de l'Exemple", at: atLocal(Date.now() + decalages[0]), e: sc("Dîner au Café de l'Exemple") } });
  return INV({ p: decalages.map((d, i) => ({ h: `${10 + i}:00`, v: "r", i: "", at: atLocal(Date.now() + d), e: sc(JSON.stringify({ a: "Étape de l'Exemple", l: "Salle de l'Exemple" })) })), a: undefined });
};
await test("Heures envoyées : seulement les révélations à venir (70 s au moins), sans doublon, 6 au plus, dans l'ordre", () => {
  const T = PAGE.lire("revealTimes"), h = 3600e3;
  assert.equal(T(INV_REV([3 * h])).length, 1);
  assert.deepEqual(T(INV_REV([-h, 2 * h])).length, 1, "révélation passée : ignorée");
  assert.equal(T(INV_REV([30 * 1000])).length, 0, "moins de 70 s : ignorée");
  assert.equal(T(INV_REV([2 * h, 2 * h, 5 * h])).length, 2, "même minute : une seule notification");
  const six = T(INV_REV([1, 2, 3, 4, 5, 6].map(k => k * h)));
  assert.equal(six.length, 6); assert.deepEqual([...six].sort((a, b) => a - b), six);
  assert.equal(T(INV()).length, 0, "sans « Révélé plus tard » : rien");
});
await essaiWorker("Ce qui part au serveur : l'abonnement, un identifiant aléatoire par heure, l'empreinte du jeton ; jamais le lien, les prénoms ni la surprise", async () => {
  await avecPush(async () => {
    const r = reseau(ENV_N({ ORIGINES: LOCAL })); brancher(r);
    const app = WP.appareil(), abo = { endpoint: ENDPOINT_EX, keys: app.keys }, d = INV_REV([2 * 3600e3, 4 * 3600e3]);
    const lien = LOCAL + "/#s=" + "L".repeat(22) + "." + "K".repeat(22), local = new Map(), avant = PAGE.lire("notifStore");
    // IndexedDB simulé : ce qui reste sur l'appareil
    PAGE.ecrire("notifStore", async (store, mode, fn) => { const st = { put: x => local.set(x.id, x), getAll: () => ({ result: [...local.values()] }), delete: id => local.delete(id) }; const q = fn(st); return q && q.result; });
    try{
      const etat = await PAGE.lire("scheduleReveal")(abo, PAGE.lire("revealTimes")(d), lien, "INV");
      assert.equal(etat, "ok");
      const q = r.journal.find(x => x.url.endsWith("/v1/rappels"));
      assert.ok(q, "une seule demande, vers /v1/rappels");
      const corps = JSON.parse(q.body);
      assert.deepEqual(Object.keys(corps).sort(), ["abo", "del", "envois"]);
      for(const e of corps.envois) assert.deepEqual(Object.keys(e).sort(), ["heure", "id"]);
      for(const secret of ["#s=", "L".repeat(22), "K".repeat(22), "Alex", "Sam", "Exemple", "Indice", lien]) assert.ok(!q.body.includes(secret), `envoyé au serveur : ${secret}`);
      assert.equal(local.size, 2, "le lien reste sur l'appareil, une entrée par heure");
      for(const x of local.values()){ assert.equal(x.lien, lien); assert.ok(corps.envois.some(e => e.id === x.id && e.heure === x.heure)); }
      // À l'heure, le message ne contient que l'identifiant rangé sur l'appareil
      r.env.DB.db.prepare("UPDATE rappels SET heure = ?, prochain = ?").run(Date.now() - 1000, Date.now() - 1000);
      await WORKER.default.scheduled({ scheduledTime: Date.now() }, r.env);
      assert.equal(envois.length, 2);
      for(const e of envois){ const m = JSON.parse(WP.dechiffrer(app, e.corps)); assert.equal(m.k, "rv"); assert.ok(local.has(m.i)); assert.deepEqual(Object.keys(m).sort(), ["i", "k", "v"]); }
      // Décocher : chaque abonnement est annulé avec le jeton, et oublié sur l'appareil
      const env2 = ENV_N({ ORIGINES: LOCAL }), r2 = reseau(env2); brancher(r2); local.clear();
      await PAGE.lire("scheduleReveal")(abo, PAGE.lire("revealTimes")(d), lien, "INV2");
      await PAGE.lire("cancelReveal")("INV2");
      assert.equal(local.size, 0);
      assert.equal(env2.DB.db.prepare("SELECT COUNT(*) AS n FROM rappels WHERE etat = 'supprime'").get().n, 2);
    } finally { PAGE.ecrire("notifStore", avant); }
  });
});
await essaiWorker("Ouvrir une invitation avec des révélations n'appelle jamais le service des notifications", async () => {
  const r = reseau(); brancher(r);
  await ouvrirLien(LOCAL + "/#i=" + await L.encodeData(INV_REV()));
  assert.ok(!r.journal.some(q => q.url.includes("/v1/rappels")), "aucune demande à l'ouverture");
});
await test("Carte après le Oui : la case (décochée, cochée, bloquée), jamais dans le rappel, la version partagée ni sans révélation à venir ; une seule action principale", () => {
  const ch = ["D", "afterMode", "remLink", "revNotif", "notifSupport", "chosenSlot"], avant = Object.fromEntries(ch.map(k => [k, PAGE.lire(k)]));
  const html = PAGE.lire("revealNotifHTML"), actions = PAGE.lire("actionsHTML");
  const regle = (d, mode, support, etat, permission = "default") => {
    globalThis.Notification = { permission };
    PAGE.ecrire("D", d); PAGE.ecrire("afterMode", mode); PAGE.ecrire("remLink", LOCAL + "/#s=" + "A".repeat(22) + "." + "B".repeat(22));
    PAGE.ecrire("revNotif", { etat, inv: "X" }); PAGE.ecrire("notifSupport", () => support); PAGE.ecrire("chosenSlot", null);
  };
  try{
    regle(INV_REV(), "yes", "ok", "off");
    let h = html();
    assert.ok(h.includes("🔔 Me prévenir quand la surprise se révèle") && !/id="revNotif" checked/.test(h), "décochée par défaut");
    assert.ok(h.includes("Une notification à l'heure de la révélation, sans rien dévoiler."));
    assert.deepEqual(principales(h), []);
    regle(INV_REV([2 * 3600e3, 5 * 3600e3]), "yes", "ok", "actif", "granted");
    h = html(); assert.ok(/id="revNotif" checked/.test(h) && h.includes("quand les surprises se révèlent") && h.includes("🔔 C'est noté : une notification à l'heure de chaque révélation, sans rien dévoiler."));
    regle(INV_REV(), "yes", "refuse", "off", "denied");
    h = html(); assert.ok(/disabled/.test(h) && h.includes("Les notifications sont bloquées pour ce site."));
    regle(INV_REV(), "yes", "ok", "reseau"); assert.ok(html().includes("La notification n'a pas pu être programmée.") && html().includes('role="alert"'));
    regle(INV_REV(), "reminder", "ok", "off"); assert.equal(html(), "", "rappel d'agenda : il a déjà ses alertes");
    regle({ ...INV_REV(), vu: 1 }, "yes", "ok", "off"); assert.equal(html(), "", "version partagée");
    regle(INV_REV([-3600e3]), "yes", "ok", "off"); assert.equal(html(), "", "heure passée : pas de case");
    regle(INV(), "yes", "ok", "off"); assert.equal(html(), "", "sans révélation");
    regle(INV_REV(), "yes", "ok", "off"); assert.equal(principales(actions()).length, 0, "aucune action principale ajoutée sous les détails");
  } finally { delete globalThis.Notification; for(const k of ch) PAGE.ecrire(k, avant[k]); }
});
await test("iPhone hors de l'appli, navigateurs intégrés : pas de case désactivée, mais le rappel d'agenda bien visible, avec une phrase", () => {
  const ch = ["D", "afterMode", "remLink", "revNotif", "notifSupport"], avant = Object.fromEntries(ch.map(k => [k, PAGE.lire(k)]));
  try{
    for(const support of ["ios", "integre", "non"]){
      PAGE.ecrire("D", INV_REV()); PAGE.ecrire("afterMode", "yes"); PAGE.ecrire("remLink", LOCAL + "/#s=" + "A".repeat(22) + "." + "B".repeat(22));
      PAGE.ecrire("revNotif", { etat: "off", inv: "X" }); PAGE.ecrire("notifSupport", () => support);
      assert.equal(PAGE.lire("revealNotifHTML")(), "", `${support} : pas de case`);
      const b = PAGE.lire("revealButtonsHTML")();
      assert.ok(b.startsWith('<p class="rev-agenda">Ajoute un rappel à ton agenda pour ne pas manquer la surprise.</p>'), `${support} : la phrase`);
      assert.ok(/class="btn"[^>]*>Me rappeler la révélation/.test(b) || b.includes('class="btn" id="calRev">Me rappeler la révélation'), `${support} : le bouton d'agenda, bien visible`);
    }
  } finally { for(const k of ch) PAGE.ecrire(k, avant[k]); }
  const P = chargerPage(), ua = ua => { P.navigator.userAgent = ua; return P.lire("isInAppBrowser")(); };
  for(const u of ["Mozilla/5.0 (iPhone) Instagram 300.0", "Mozilla/5.0 [FBAN/FBIOS;FBAV/400.0]", "Snapchat/12.0", "Mozilla/5.0 musical_ly_33.0 BytedanceWebview"]) assert.ok(ua(u), u);
  for(const u of ["Mozilla/5.0 (Linux; Android 14) Chrome/130.0 Mobile Safari/537.36", "Mozilla/5.0 (iPhone) Version/18.0 Mobile Safari/604.1"]) assert.ok(!ua(u), u);
  assert.equal((P.navigator.userAgent = "Instagram", P.lire("notifSupport")()), "integre");
});
await test("sw.js : « 🔓 Ta surprise est prête ! », rien de la surprise, aucune requête, le lien rangé sur l'appareil (même site) ; IndexedDB version 4 des deux côtés", () => {
  const sw = readFileSync(RACINE + "sw.js", "utf8"), rv = sw.slice(sw.indexOf("async function onReveal"), sw.indexOf("async function onPush"));
  assert.ok(rv.includes('showNotification(Tx("🔓 Ta surprise est prête !"), { body: Tx("Touche pour la découvrir.")'));
  assert.ok(!/\bfetch\(/.test(rv), "aucune requête");
  assert.ok(rv.includes("new URL(x.lien).origin === self.location.origin"), "n'ouvre qu'une page du site");
  assert.ok(sw.includes('if (m && m.k === "rv") return onReveal(String(m.i || ""));'));
  const idx = readFileSync(RACINE + "index.html", "utf8");
  assert.ok(idx.includes("indexedDB.open(NOTIF_DB,5)") && sw.includes("indexedDB.open(NOTIF_DB, 5)"), "même version de la base");
  assert.ok(idx.includes('mk("groupes","id")') && sw.includes('mk("groupes", "id")'), "magasin des groupes");
  assert.ok(idx.includes('mk("revelations","id")') && sw.includes('mk("revelations", "id")'));
  assert.ok(idx.includes('mk("rdv","id")') && sw.includes('mk("rdv", "id")'), "magasin des rappels 3 h avant");
});

await test("Création : phrase d'honnêteté sous « Révélé plus tard » (activité, lieu et chaque étape d'un programme)", () => {
  const H = "Le contenu est dans le lien, caché pour qu'on ne le voie pas par accident. Pour un secret absolu, choisis « Surprise » : rien n'est alors dans le lien.";
  const idx = readFileSync(RACINE + "app/creer.js", "utf8");
  assert.equal(idx.split(H).length - 1, 2, "élément simple et étape de programme");
  assert.ok(idx.includes('${it.v==="r" ? `<p class="vis-note">${Tx("' + H), "seulement quand « Révélé plus tard » est choisi");
});

await test("Mentions légales et page de suppression : la notification de révélation (rien que l'abonnement, l'heure, un identifiant ; durées ; iPhone)", () => {
  const ml = readFileSync(RACINE + "mentions-legales.html", "utf8").replace(/\s+/g, " ");
  for(const t of ['<h3 id="revelation">Notification de révélation</h3>', "Il ne reçoit jamais le lien de l'invitation, sa clé, les prénoms, ni le contenu de la surprise",
    "Le lien qui rouvre l'invitation reste uniquement sur votre appareil", "« 🔓 Ta surprise est prête ! »", "au plus tard sept jours après l'heure prévue",
    "Décocher la case l'efface tout de suite", "Notification de révélation, seulement si vous la demandez.", "« Me prévenir quand la surprise se révèle »"])
    assert.ok(ml.includes(t), `« ${t} » absent des mentions légales`);
  const sup = FAB["supprimer-mes-donnees/index.html"].replace(/&nbsp;/g, " ").replace(/&#39;/g, "'");
  for(const t of ["<h3>Une notification de révélation</h3>", "rouvre l'invitation et décoche la case", "jamais le lien ni la surprise"]) assert.ok(sup.includes(t), `« ${t} » absent de la page de suppression`);
});

/* =========================================================
   39. Pied de page (accueil, pages d'occasion, mentions légales, suppression des données, 404)
   ========================================================= */
titre("39. Pied de page");
const PIED = await import(new URL("../outils/pages.mjs", import.meta.url).href);
await test("Structure : footer, trois navigations nommées, liens attendus, phrase du bas, logo", () => {
  const f = PAGE.lire("footerHTML")({ logo: '<a class="logo" href="/">Ose Demander</a>' });
  assert.ok(f.startsWith('<footer class="site-foot"'));
  for(const [id, titre] of [["sfSite", "Ose Demander"], ["sfIdees", "Idées"], ["sfInfos", "Informations"]])
    assert.ok(f.includes(`<nav class="sf-col" aria-labelledby="${id}"><h2 id="${id}">${titre}</h2>`), titre);
  for(const [href, txt] of [["/#choisir", "Créer une invitation"], ["/#exemple", "Voir un exemple"], ["/#mes-invitations", "Mes invitations"], ["/#installer", "Installer l'appli"],
    ["/mentions-legales.html", "Mentions légales"], ["/mentions-legales.html#confidentialite", "Confidentialité"], ["/supprimer-mes-donnees/", "Supprimer mes données"]])
    assert.ok(f.includes(`<a href="${href}">${txt}</a>`), txt);
  for(const p of PAGE.lire("OCC_PAGES")) assert.ok(f.includes(`<a href="/${p.path}/">`), p.path);
  assert.ok(f.includes('<a href="mailto:contact' + '@osedemander.fr">Contact<span class="sf-mail">contact' + '@osedemander.fr</span></a>'));
  assert.ok(f.includes("Des invitations animées à envoyer par message. Gratuit, sans compte, sans pub."));
  assert.ok(f.includes('<p class="sf-bas">© 2026 Ose Demander — Rien n\'est stocké en clair en ligne.</p>'));
  assert.ok(!PAGE.lire("footerHTML")({ logo: "", installer: false }).includes("Installer l'appli"), "masqué dans l'appli installée");
  assert.deepEqual(principales(f), [], "aucune action principale dans le pied de page");
  assert.ok(!/[←→]| · /.test(f.replace(/<[^>]+>/g, "")), "ni flèche ni « · »");
});
await test("Contrastes (WCAG AA) : texte, texte atténué et titres sur le fond sombre, pour l'accent de chaque thème", () => {
  const c = PAGE.lire("contrast"), r = regleCSS(".site-foot"), v = n => (r.match(new RegExp(`--f-${n}:(#[0-9A-Fa-f]{6})`)) || [])[1];
  const bg = v("bg"); assert.equal(bg, PAGE.lire("FOOT_BG"));
  for(const n of ["ink", "mut", "acc"]) assert.ok(c(v(n), bg) >= 4.5, `--f-${n} : ${c(v(n), bg).toFixed(2)}:1`);
  const readable = PAGE.lire("readable");
  for(const t of PAGE.lire("THEMES")){ const a = readable(t.a, [bg], 4.5); assert.ok(c(a, bg) >= 4.5, `${t.id} : ${a}`); }
  for(const [nom, h] of Object.entries(FAB)){
    if(!nom.endsWith(".html")) continue;
    const acc = (h.match(/<footer class="site-foot" style="--f-acc:(#[0-9A-F]{6})">/) || [])[1];
    assert.ok(acc && c(acc, bg) >= 4.5, `${nom} : accent du pied de page`);
  }
});
await test("Partout : accueil, pages d'occasion, suppression des données, 404, mentions légales (à jour) ; plus de doublon « Idées d'invitations »", () => {
  const S = PAGE.lire("S"); Object.assign(S, { step: "home" }); PAGE.lire("renderCreator")();
  const accueil = PAGE.zones["#app"].innerHTML;
  assert.equal((accueil.match(/<footer class="site-foot"/g) || []).length, 1);
  assert.ok(!accueil.includes("Idées d'invitations"), "la rubrique de l'accueil est remplacée par la colonne « Idées »");
  assert.ok(accueil.includes('<div class="home-cards" id="choisir">'), "cible de « Créer une invitation »");
  for(const [nom, h] of Object.entries(FAB)){
    if(!nom.endsWith(".html")) continue;
    assert.equal((h.match(/<footer class="site-foot"/g) || []).length, 1, nom);
    assert.ok(!h.includes("Autres idées d'invitations") && !h.includes('class="ideas"'), `${nom} : pas de doublon`);
    assert.ok(h.includes(".site-foot{") && h.includes("@media (max-width:520px){.sf-in{grid-template-columns:1fr}}"), `${nom} : styles du pied de page`);
  }
  const ml = lireFichier("mentions-legales.html").replace(/\r\n/g, "\n");
  assert.equal(ml, PIED.piedMentions(ml), "mentions légales : pied de page à jour (relancer « node outils/pages.mjs »)");
  assert.equal((ml.match(/<footer class="site-foot"/g) || []).length, 1);
});
await test("Téléphone et clavier : colonnes les unes sous les autres, cibles de 44 px, focus visible ; routes #choisir et #installer", () => {
  assert.ok(+(regleCSS(".site-foot li a").match(/min-height:(\d+)px/) || [])[1] >= 44);
  assert.ok(regleCSS(".site-foot a:focus-visible").includes("outline:3px solid var(--f-acc)"));
  assert.ok(CSS.includes("@media (max-width:520px){.sf-in{grid-template-columns:1fr}}"));
  const route = PAGE.lire("route").toString();
  assert.ok(route.includes('location.hash==="#choisir" || location.hash==="#installer"') && route.includes("installHelp()"));
  assert.ok(PAGE.lire("installHelp").toString().includes("showIOSHelp(!isIOS())"), "aide à l'installation sur iPhone comme ailleurs");
});

await essaiWorker("L'image porte toujours un lien court : service muet, pas d'image (« Réessaie ») ; lien complet de l'invitation, un lien court est créé pour l'image", async () => {
  const S = PAGE.lire("S"), image = PAGE.lire("imageLink"), avant = PAGE.lire("shortFetch");
  try{
    const d = INV({ c: "any" }), long = LOCAL + "/#i=" + await L.encodeData(d);
    // Le lien de l'invitation est complet (service muet à la création), et le service ne répond toujours pas
    PAGE.ecrire("shortFetch", async () => { throw new TypeError("Failed to fetch"); });
    Object.assign(S, { link: long, longLink: long, imgLinks: {}, chId: "", nz: "", to: "Sam" });
    assert.equal(await image(false), null, "pas d'image au lien complet"); assert.equal(await image(true), null);
    assert.deepEqual(S.imgLinks, {}, "rien n'est gardé : un nouvel essai refait la demande");
    // Le service répond de nouveau : un lien court est créé pour l'image, puis réutilisé
    const r = reseau(); brancher(r);
    const l = await image(false);
    assert.ok(/#s=/.test(l), "lien court"); assert.equal((await relire(l)).f, "Alex", "la même invitation");
    assert.equal(await image(false), l, "préparé une seule fois");
  } finally { PAGE.ecrire("shortFetch", avant); Object.assign(S, { link: "", longLink: undefined, imgLinks: {}, chId: "", nz: "", to: "" }); }
  assert.ok(!PAGE.lire("imageLink").toString().includes('"#i="+code'), "jamais de lien complet dans une image");
});

/* =========================================================
   40. Confiance : security.txt (RFC 9116), « Signaler une faille », politique de sécurité du contenu (CSP)
   ========================================================= */
titre("40. Confiance et sécurité");
const CSP = await import(new URL("../outils/csp.mjs", import.meta.url).href);
await test("security.txt : contact, expiration dans moins d'un an (et pas dans moins de 30 jours), langues, adresse canonique, politique", () => {
  const txt = lireFichier(".well-known/security.txt"), champs = {};
  for(const l of txt.trim().split("\n")){ const m = l.match(/^([A-Za-z-]+): (.+)$/); assert.ok(m, `ligne mal formée : ${l}`); (champs[m[1]] ||= []).push(m[2]); }
  assert.deepEqual(Object.keys(champs).sort(), ["Canonical", "Contact", "Expires", "Policy", "Preferred-Languages"]);
  assert.deepEqual(champs.Contact, ["mailto:contact" + "@osedemander.fr"]);
  assert.equal(champs.Expires.length, 1, "une seule date d'expiration (RFC 9116)");
  assert.match(champs.Expires[0], /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/);
  const jours = (Date.parse(champs.Expires[0]) - Date.now()) / 864e5;
  assert.ok(jours >= 30, `security.txt expire dans ${Math.floor(jours)} jours : repousser « Expires » (moins d'un an) et publier`);
  assert.ok(jours <= 366, "Expires : moins d'un an (RFC 9116)");
  assert.equal(champs["Preferred-Languages"][0].split(",")[0].trim(), "fr");
  assert.deepEqual(champs.Canonical, ["https://osedemander.fr/.well-known/security.txt"]);
  assert.deepEqual(champs.Policy, ["https://osedemander.fr/mentions-legales.html#faille"]);
  assert.ok(/include:\s*\n\s*- \.well-known/.test(lireFichier("_config.yml")), "_config.yml publie .well-known");
});
await test("Mentions légales : section « Signaler une faille de sécurité », adresse de contact et lien vers security.txt", () => {
  const ml = lireFichier("mentions-legales.html"), i = ml.indexOf('<h2 id="faille">'), sec = ml.slice(i, ml.indexOf("<h2", i + 1));
  assert.ok(i > 0);
  assert.ok(sec.includes('href="mailto:contact' + '@osedemander.fr?subject=') && sec.includes('href="/.well-known/security.txt"'));
  assert.ok(!/[←→]| · /.test(sec.replace(/<[^>]+>/g, "")), "ni flèche ni « · »");
});
await test("CSP de l'accueil : balise en tête, empreinte du script à jour (sinon : node outils/csp.mjs), ni 'unsafe-inline' ni 'unsafe-eval' pour les scripts", () => {
  const html = lireFichier("index.html"), csp = CSP.cspDe(html);
  assert.ok(csp, "balise CSP absente");
  assert.ok(html.indexOf("Content-Security-Policy") < html.search(/<script|<style|<link/), "avant tout script, style ou lien");
  assert.equal(csp, CSP.cspAccueil(...CSP.empreintes(html)), "empreinte du script pas à jour : lancer « node outils/csp.mjs » (sinon le navigateur bloque tout le site)");
  const script = csp.split("; ").find(d => d.startsWith("script-src "));
  assert.ok(!/unsafe-inline|unsafe-eval|https?:|\*/.test(script), script);
  assert.ok(csp.startsWith("default-src 'none'"));
  for(const d of ["frame-ancestors", "report-uri", "sandbox"]) assert.ok(!csp.includes(d), `${d} est ignorée dans une balise meta`);
  const connect = csp.split("; ").find(d => d.startsWith("connect-src ")).split(" ");
  assert.ok(connect.includes("https://ose-liens.osedemander.workers.dev"), "le service des liens courts est autorisé");
  assert.ok(!/http:\/\//.test(csp), "aucune adresse en http:// (Observatory : csp-implemented-with-insecure-scheme)");
  assert.equal((html.match(/<script>/g) || []).length, 1, "un seul script de page (celui de l'empreinte)");
  assert.equal((html.match(/<script data-tete>/g) || []).length, 1, "un seul petit script de tête (préchargement)");
  assert.equal((html.match(/<script(?!>| data-tete>| type="application\/ld\+json">)/g) || []).length, 0, "aucun autre script intégré");
  assert.ok(script.split(" ").slice(1).every(x => x === "'self'" || /^'sha256-[A-Za-z0-9+/=]+'$/.test(x)), "script-src : 'self' et les empreintes seulement");
});
await test("Rien que la CSP bloquerait : ni gestionnaire on…= dans le HTML, ni javascript:, ni eval, ni appel à un autre domaine", () => {
  const html = lireFichier("index.html"), code = CSP.scriptPage(html);
  assert.ok(!/<[a-z][^>]*\son[a-z]+\s*=\s*["'{]/i.test(html), "attribut on…= (bloqué par la CSP) : utiliser addEventListener");
  assert.ok(!/javascript:/i.test(html));
  assert.ok(!/\beval\(|new Function\(|set(Timeout|Interval)\(\s*["'`]/.test(code));
  assert.ok(!/<script[^>]+src=|<iframe|<object|<embed/i.test(html));
  const appels = [...code.matchAll(/fetch\(\s*["'`](https?:\/\/[^/"'`]+)/g)].map(m => m[1]);
  for(const o of appels) assert.ok(CSP.CONNEXIONS.includes(o), `connexion à ${o} non autorisée par la CSP`);
});
await test("Pages statiques (occasions, 404, suppression, mentions légales) : CSP stricte ; seul script : celui des mentions légales, par son empreinte", () => {
  const pages = { ...Object.fromEntries(Object.entries(FAB).filter(([n]) => n.endsWith(".html"))), "mentions-legales.html": lireFichier("mentions-legales.html") };
  assert.ok(Object.keys(pages).length >= 9);
  for(const [nom, h] of Object.entries(pages)){
    const ml = nom === "mentions-legales.html";
    assert.equal(CSP.cspDe(h), ml ? CSP.cspMentions(CSP.empreinteMentions(h)) : CSP.CSP_STATIQUE, nom);
    assert.ok(h.indexOf("Content-Security-Policy") < h.search(/<script|<style|<link/), `${nom} : balise en tête`);
    assert.equal((h.match(/<script(?![^>]*type="application\/ld\+json")/g) || []).length, ml ? 1 : 0, `${nom} : scripts exécutés`);
  }
  assert.ok(!CSP.cspMentions("sha256-x").includes("unsafe-inline'; script") && !/script-src[^;]*unsafe-inline/.test(CSP.cspMentions("sha256-x")), "jamais 'unsafe-inline' pour un script");
});

/* =========================================================
   41. Motifs de l'enveloppe : selon le thème, rien dans le lien, hors du cachet, cachés aux lecteurs d'écran
   ========================================================= */
titre("41. Motifs de l'enveloppe");
const MOTIFS = PAGE.lire("ENVELOPE_MOTIFS"), motifHTML = PAGE.lire("envMotifHTML");
const PERMANENTS = ["base", "amour", "maman", "papa", "amis", "fete", "mystere"];
// Points d'ancrage d'un dessin (fins de segments, centres, coins), transformations des groupes comprises : de quoi vérifier les zones interdites
function pointsSVG(svg){
  const mul = (a, b) => [a[0]*b[0]+a[2]*b[1], a[1]*b[0]+a[3]*b[1], a[0]*b[2]+a[2]*b[3], a[1]*b[2]+a[3]*b[3], a[0]*b[4]+a[2]*b[5]+a[4], a[1]*b[4]+a[3]*b[5]+a[5]];
  const tf = s => { let m = [1,0,0,1,0,0];
    for(const [, f, a] of (s || "").matchAll(/(\w+)\(([^)]*)\)/g)){ const v = a.split(/[\s,]+/).filter(Boolean).map(Number);
      if(f === "translate") m = mul(m, [1,0,0,1,v[0],v[1]||0]);
      else if(f === "scale") m = mul(m, [v[0],0,0,v[1]??v[0],0,0]);
      else if(f === "rotate"){ const r = v[0]*Math.PI/180, c = Math.cos(r), s2 = Math.sin(r), [cx, cy] = [v[1]||0, v[2]||0];
        m = mul(mul(mul(m, [1,0,0,1,cx,cy]), [c,s2,-s2,c,0,0]), [1,0,0,1,-cx,-cy]); } }
    return m; };
  const pts = [], pile = [[1,0,0,1,0,0]], app = (m, x, y) => pts.push([m[0]*x+m[2]*y+m[4], m[1]*x+m[3]*y+m[5]]);
  for(const [, fin, nom, attrs, auto] of svg.matchAll(/<(\/?)(\w+)([^>]*?)(\/?)>/g)){
    if(fin){ pile.pop(); continue; }
    const at = n => (attrs.match(new RegExp(`\\s${n}="([^"]*)"`)) || [])[1], m = mul(pile.at(-1), tf(at("transform")));
    if(nom === "circle" || nom === "ellipse") app(m, +at("cx") || 0, +at("cy") || 0);
    if(nom === "rect"){ const x = +at("x"), y = +at("y"), w = +at("width"), h = +at("height"); for(const [a, b] of [[x,y],[x+w,y],[x,y+h],[x+w,y+h]]) app(m, a, b); }
    if(nom === "path"){ let cx = 0, cy = 0, sx = 0, sy = 0;
      const tok = at("d").match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/g); let cmd = "", i = 0; const n = () => +tok[i++];
      const NB = { m:2, l:2, h:1, v:1, c:6, s:4, q:4, t:2, a:7, z:0 };
      while(i < tok.length){ if(/[a-zA-Z]/.test(tok[i])) cmd = tok[i++]; const k = cmd.toLowerCase(), rel = cmd !== cmd.toUpperCase();
        if(k === "z"){ cx = sx; cy = sy; app(m, cx, cy); continue; }
        const v = Array.from({ length: NB[k] }, n), dx = rel ? cx : 0, dy = rel ? cy : 0;
        if(k === "h") cx = v[0] + dx; else if(k === "v") cy = v[0] + dy; else { cx = v.at(-2) + dx; cy = v.at(-1) + dy; }
        if(k === "m"){ sx = cx; sy = cy; cmd = rel ? "l" : "L"; }
        app(m, cx, cy); } }
    if(!auto && !["circle", "ellipse", "rect", "path"].includes(nom)) pile.push(m);
  }
  return pts;
}
await test("Les 7 thèmes permanents ont leur motif (style cadre ou trait, rabat et corps)", () => {
  for(const th of PERMANENTS){
    const m = MOTIFS[th]; assert.ok(m, th);
    assert.ok(["C", "T"].includes(m.style), `${th} : style`);
    assert.ok(m.flap && m.body, `${th} : rabat et corps`);
  }
  for(const th of Object.keys(MOTIFS)) assert.ok(PAGE.lire("THEMES").some(t => t.id === th), `${th} : thème connu`);
});
await test("SVG valide : balises équilibrées, attributs bien formés, aucun identifiant", () => {
  for(const [th, m] of Object.entries(MOTIFS)) for(const part of ["flap", "body"]){
    const s = motifHTML(part, th, "juste", "n"), pile = [];
    for(const [, fin, nom, , auto] of s.matchAll(/<(\/?)(\w+)((?:\s+[\w:-]+="[^"<>]*")*)\s*(\/?)>/g)){
      if(fin) assert.equal(pile.pop(), nom, `${th}.${part} : </${nom}>`); else if(!auto) pile.push(nom); }
    assert.equal(pile.length, 0, `${th}.${part} : balise non fermée`);
    assert.equal(s.replace(/<\/?\w+((?:\s+[\w:-]+="[^"<>]*")*)\s*\/?>/g, "").trim(), "", `${th}.${part} : texte ou balise mal formée`);
    assert.ok(!/\sid="|NaN|undefined/.test(s), `${th}.${part}`);
  }
});
await test("Chaque classe de motif a sa règle CSS (sinon la forme serait noire)", () => {
  const classes = new Set(Object.values(MOTIFS).flatMap(m => [m.flap, m.body]).join(" ").match(/em-[a-z0-9]+/g));
  assert.ok(classes.size > 8);
  for(const c of classes) assert.ok(new RegExp("[.]" + c + "(?![a-z0-9-])").test(CSS), `.${c} sans règle CSS`);
});
await test("Aucune couleur écrite en dur : classes du thème seulement", () => {
  for(const [th, m] of Object.entries(MOTIFS)) for(const part of ["flap", "body"])
    assert.ok(!/#[0-9a-f]{3,6}\b|rgba?\(|\s(fill|stroke)="(?!none")|(fill|stroke|color):/i.test(m[part]), `${th}.${part}`);
});
await test("Cachés aux lecteurs d'écran : aria-hidden, aucun texte lisible", () => {
  for(const th of Object.keys(MOTIFS)) for(const part of ["flap", "body"]){
    const s = motifHTML(part, th, "juste", "n");
    assert.ok(s.startsWith(`<g class="em em-${part} em-n" aria-hidden="true">`), `${th}.${part}`);
    assert.ok(!/<(text|title|desc|foreignObject|a)\b|aria-label|role=|tabindex/.test(s), `${th}.${part} : rien à lire`);
  }
  const h = enveloppe({ th: "amour" });
  for(const cl of ["env-front", "env-flap"]){ const i = h.indexOf(cl); assert.ok(i > 0 && /^[^>]*aria-hidden="true"/.test(h.slice(h.indexOf("<svg", i))), `${cl} : svg aria-hidden`); }
});
await test("Poids : moins de 2 Ko de code par motif en moyenne (2,5 Ko au plus), dessin produit compact", () => {
  // Code de chaque entrée dans index.html (ce que la page pèse) ; les formes semées par emSpray sont produites au chargement
  const src = lireFichier("index.html"), deb = src.indexOf("const ENVELOPE_MOTIFS = {"), fin = src.indexOf("\n};", deb), bloc = src.slice(deb, fin);
  const ths = Object.keys(MOTIFS), pos = ths.map(th => bloc.indexOf(`\n  ${th}: {`));
  assert.ok(pos.every(p => p > 0), "entrées trouvées");
  const poids = ths.map((th, i) => [th, (i + 1 < ths.length ? pos[i + 1] : bloc.length) - pos[i], MOTIFS[th].flap.length + MOTIFS[th].body.length]);
  const moy = poids.reduce((a, [, p]) => a + p, 0) / poids.length;
  console.log(`      code : ${poids.map(([th, p]) => `${th} ${(p / 1000).toFixed(2)}`).join(", ")} ; moyenne ${(moy / 1000).toFixed(2)} Ko`);
  console.log(`      dessin produit : ${poids.map(([th, , d]) => `${th} ${(d / 1000).toFixed(1)}`).join(", ")} Ko`);
  assert.ok(moy < 2000, `moyenne ${moy}`);
  for(const [th, p, d] of poids){ assert.ok(p < 2500, `${th} : ${p}`); assert.ok(d < 16000, `${th} : dessin de ${d} caractères`); }
});
await test("Zone dégagée : rien à moins de 45 du cachet, rien au-dessus du bord haut, débord léger ailleurs", () => {
  for(const [th, m] of Object.entries(MOTIFS)) for(const part of ["flap", "body"]){
    const pts = pointsSVG(m[part]); assert.ok(pts.length > 3, `${th}.${part} : points lus`);
    for(const [x, y] of pts){
      assert.ok(Math.hypot(x - 150, y - 110) >= 45, `${th}.${part} : (${x.toFixed(0)}, ${y.toFixed(0)}) trop près du cachet`);
      assert.ok(y >= 3, `${th}.${part} : (${x.toFixed(0)}, ${y.toFixed(0)}) au-dessus du bord haut`);
      assert.ok(x > -15 && x < 315 && y < 215, `${th}.${part} : (${x.toFixed(0)}, ${y.toFixed(0)}) déborde trop`);
      if(part === "body") assert.ok(y >= 2 + 116 * Math.min(x - 2, 298 - x) / 148 - 2, `${th}.body : (${x.toFixed(0)}, ${y.toFixed(0)}) au-dessus des plis (passerait sur le papier)`);
      if(part === "flap") assert.ok(y <= 2 + 112 * Math.min(x - 2, 298 - x) / 148 + 4, `${th}.flap : (${x.toFixed(0)}, ${y.toFixed(0)}) hors du rabat`);
    }
  }
});
await test("Teinte des motifs (--env-mark) : au moins 3:1 sur l'enveloppe, pour chaque thème et chaque accent", () => {
  const envMark = PAGE.lire("envMark"), contraste = PAGE.lire("contrast");
  for(const t of PAGE.lire("THEMES")) for(const a of [t.a, ...PAGE.lire("ACCENTS").filter(x => PAGE.lire("accentOk")(t.id, x.id)).map(x => x.c)])
    assert.ok(contraste(envMark(a), a) >= 3, `${t.id} / ${a}`);
  // setTheme la calcule depuis l'accent choisi (s'il est accepté), sinon depuis l'accent du thème
  const st = PAGE.lire("setTheme").toString();
  assert.ok(st.includes("const ea = v ? v.accent : (THEMES.find(t=>t.id===id)||THEMES[0]).a;") && st.includes('setProperty("--env-mark", envMark(ea))') && st.includes('setProperty("--env-hi", envHi(ea))'));
});
await test("Sur l'enveloppe : motif du thème au rabat et au corps ; une occasion décorée (ENV_DECO) garde son décor seul", () => {
  for(const th of PERMANENTS){
    const h = enveloppe({ th, o: "juste" });
    assert.ok(h.includes(`<g class="em em-body em-n"`) && h.includes(`<g class="em em-flap em-n"`), th);
    assert.ok(h.indexOf("em-flap") > h.indexOf("env-flap"), `${th} : motif du rabat dans le rabat`);
  }
  for(const o of Object.keys(DECO)){ const h = enveloppe({ th: "base", o }); assert.ok(!/class="em /.test(h) && h.includes("env-deco"), o); }
});
await test("Ancien lien figé : décodé, son enveloppe porte le motif de son thème", async () => {
  const r = REFERENCES[0]; assert.equal(r.attendu.th, "amour");
  const h = await ouvrirLien("https://osedemander.fr/#i=" + r.lien);
  assert.ok(h.includes('class="envelope') && h.includes(MOTIFS.amour.body.slice(0, 60)), "motif Amour");
});
await test("Mouvements : trois niveaux, balancement lent sans rotation continue, transform et opacity seulement", () => {
  for(const an of ["n", "d", "0"]) assert.ok(enveloppe({ th: "fete", o: "juste", an }).includes(`class="em em-flap em-${an}"`), an);
  const regles = CSS.match(/[^}]*\{[^{}]*animation:em-[^}]*\}/g) || [];
  assert.ok(regles.length >= 3);
  for(const r of regles) assert.ok(/\.em-n\b|\.em-d\b[^{]*\.em-1\b/.test(r), `seulement en n (ou l'élément .em-1 en d) : ${r.trim().slice(0, 70)}`);
  for(const [, nom, corps] of CSS.matchAll(/@keyframes (em-\w+)\{((?:[^{}]*\{[^}]*\})*)\}/g)){
    assert.ok(!/(transform|opacity)/.test(corps) || !/(?:^|[;{])(?!transform|opacity)[a-z-]+:/.test(corps.replace(/\{|\}/g, ";").replace(/[\d%,\s]+;/g, ";")), `${nom} : transform et opacity seulement`);
    for(const [, deg] of corps.matchAll(/rotate\((-?\d+)deg\)/g)) assert.ok(Math.abs(+deg) <= 10, `${nom} : pas de rotation continue (${deg}°)`);
  }
  assert.ok(regleCSS(".envelope.open .em-flap").includes("opacity:0"), "motif du rabat effacé à l'ouverture (jamais vu à l'envers)");
});
await test("Les 35 thèmes ont un décor : leur motif, ou pour un thème de saison le décor de son occasion (ENV_DECO)", () => {
  const TH = PAGE.lire("THEMES");
  assert.equal(TH.length, 35);
  for(const t of TH){
    if(t.season) assert.ok(DECO[t.id] && !MOTIFS[t.id], `${t.id} : décor de saison repris`);
    else assert.ok(MOTIFS[t.id], `${t.id} : motif`);
  }
  for(const t of TH.filter(x => x.season)){
    const h = enveloppe({ th: t.id, o: "juste" });
    assert.ok(h.includes('class="env-deco') && !/class="em /.test(h), `${t.id} : décor de saison sur une occasion ordinaire`);
  }
  assert.ok(enveloppe({ th: "halloween", o: "juste" }).includes('class="ed-web"'), "toiles d'Halloween");
  assert.ok(enveloppe({ th: "noel", o: "valentin" }).includes("seal-heart"), "l'occasion décorée garde son décor et son cachet");
});
await test("Image QR : l'enveloppe porte les motifs du thème, aux couleurs résolues", () => {
  const svg = PAGE.lire("envelopeSVG"), couleurs = PAGE.lire("imageColors");
  for(const th of Object.keys(MOTIFS)){
    const s = svg(couleurs(th, ""), "juste", null, th);
    assert.ok(s.includes('<g class="em em-body em-0"') && s.includes('<g class="em em-flap em-0"'), th);
    assert.ok(!s.includes("var("), `${th} : aucune variable CSS dans l'image`);
    const style = s.slice(s.indexOf("<style>"), s.indexOf("</style>"));
    for(const c of new Set(s.slice(s.indexOf("</style>")).match(/em-[a-z0-9]+/g)))
      if(!/^em-(body|flap|0|1|sw|swt|swc|br|tw|fl|hp)$/.test(c)) assert.ok(new RegExp("[.]" + c + "(?![a-z0-9-])").test(style), `${th} : .${c} sans couleur dans l'image`);
  }
  assert.ok(svg(couleurs("halloween", ""), "juste", "pumpkin", "halloween").includes('class="ed-web"'), "thème de saison : son décor");
  assert.ok(!svg(couleurs("amour", ""), "halloween", "pumpkin", "amour").includes('class="em '), "occasion décorée : pas de motif");
});
await test("Rien ne change dans les liens : le décodage ignore les motifs", () => {
  for(const nom of ["sanitize", "unpackLink", "packLink", "decodeData", "encodeData"]) assert.ok(!/ENVELOPE_MOTIFS|envMotif|envMark/.test(PAGE.lire(nom).toString()), nom);
});

/* =========================================================
   42. Fichiers à part : création (app/creer.js, app/creer.css) et scènes (app/scenes.js)
   ========================================================= */
titre("42. Fichiers à part");
const INV42 = { f: "Alex", t: "Sam", o: "date", th: "date", q: "Ça te dit un rendez-vous avec moi ?", n: "fuit", c: "any", d: "2027-11-14", h: "20:00" };
await test("Chaque fichier à part existe, porte la version attendue par index.html, et sw.js le garde dès l'installation", () => {
  const html = lireFichier("index.html"), sw = lireFichier("sw.js"), { out, versions } = CSP.miseAJour(lireFichier);
  assert.deepEqual(Object.keys(out), [], "versions pas à jour : lancer « node outils/csp.mjs »");
  const core = sw.slice(sw.indexOf("const CORE = ["), sw.indexOf("];", sw.indexOf("const CORE = [")));
  assert.ok(sw.includes("c.addAll(CORE)"), "la liste CORE est gardée à l'installation");
  for(const f of CSP.FICHIERS){
    const t = lireFichier(f.chemin), v = versions[f.nom];
    assert.ok(t.length > 300 && f.marque.test(t) && t.includes(f.pose(v)), `${f.chemin} : version déclarée`); // (une famille de mascottes peut être très courte)
    assert.ok(html.includes(`${f.nom}:"${v}"`), `index.html attend ${f.chemin} en ${v}`);
    assert.ok(core.includes(`"./${f.chemin}?v=${v}"`), `sw.js : ${f.chemin}?v=${v} dans CORE`);
  }
  assert.ok(html.includes(`<link rel="preload" href="app/scenes.js?v=${versions.scenes}" as="script">`), "scènes préchargées");
  const tete = CSP.scriptTete(html);
  assert.ok(tete.includes(`app/creer.js?v=${versions.creer}`) && tete.includes(`app/creer.css?v=${versions.creerCss}`), "création préchargée hors invitation");
  assert.ok(tete.includes("^#(i|s)=|^#exemple$"), "jamais pour une invitation");
});
await test("Aucun nom déclaré deux fois entre index.html et les fichiers à part ; l'ensemble se lit d'un seul tenant", async () => {
  const vm = await import("node:vm"), noms = new Map();
  const src = [["index.html", CSP.scriptPage(lireFichier("index.html"))], ["app/scenes.js", lireFichier("app/scenes.js")], ["app/creer.js", lireFichier("app/creer.js")]];
  for(const [f, t] of src) for(const m of t.matchAll(/^(?:async\s+)?(?:const|let|var|function|class)\s+([\w$]+)/gm)){
    assert.ok(!noms.has(m[1]), `${m[1]} déclaré dans ${noms.get(m[1])} et dans ${f}`); noms.set(m[1], f);
  }
  new vm.Script(src.map(x => x[1]).join("\n")); // une erreur de syntaxe ici = site cassé
  assert.ok(!/\bfunction renderCreator\b|\bconst TEMPLATES\b|\bfunction qrEncode\b/.test(src[0][1]), "la création n'est plus dans index.html");
  assert.ok(src[1][1].startsWith("/*") && src[1][1].includes("Object.assign(SCENES, {"), "scènes : remplissent la table vide de index.html");
});
await test("Styles : une règle n'est dans app/creer.css que si ses sélecteurs visent la création seulement", () => {
  const html = lireFichier("index.html"), s0 = html.indexOf("<style>"), s1 = html.indexOf("</style>");
  const ailleurs = new Set((html.slice(0, s0) + html.slice(s1) + lireFichier("app/scenes.js")).match(/[A-Za-z_][\w-]*/g));
  const creation = new Set(lireFichier("app/creer.js").match(/[A-Za-z_][\w-]*/g));
  const css = lireFichier("app/creer.css").replace(/\/\*[\s\S]*?\*\//g, "").replace(/@media[^{]*\{/g, "");
  let n = 0;
  for(const [, sel] of css.matchAll(/([^{}]+)\{[^{}]*\}/g)){
    if(sel.trim().startsWith(":root")) continue;
    for(const s of sel.split(",")){
      const toks = [...s.matchAll(/[.#]([A-Za-z_][\w-]*)/g)].map(m => m[1]);
      assert.ok(toks.some(t => creation.has(t) && !ailleurs.has(t)), `« ${s.trim()} » sert aussi hors de la création : sa place est dans index.html`);
    }
    n++;
  }
  assert.ok(n > 100, `${n} règles`);
});
await test("Une invitation s'affiche sans le code de la création : enveloppe, introduction, question, après le Oui, refus, rappel, partage", async () => {
  const P = chargerPage({ fichiers: ["scenes"] }), san = P.lire("sanitize");
  assert.equal(P.lire("typeof renderCreator"), "undefined", "app/creer.js absent");
  P.location.hash = "#i=" + await L.encodeData({ ...INV42, ix: 1 });
  await P.lire("route")();
  const h = P.zones["#app"].innerHTML;
  assert.ok(h.includes('class="envelope') && h.includes('class="em em-body') && h.includes('class="scene-sign'), "enveloppe, motifs et élément vedette");
  assert.ok(P.zones["#scene"].innerHTML.length > 500, "décor de la scène");
  P.lire("renderIntro")(); assert.ok(P.zones["#app"].innerHTML.includes("intro-card"), "introduction");
  P.lire("renderInvite")(); assert.ok(P.zones["#app"].innerHTML.includes('class="yes'), "question");
  assert.ok(P.lire("afterHTML")("C'est un oui !", "").includes("Dernière étape"), "après le Oui");
  P.lire("openRefuse")(); assert.ok(P.zones["#main"].innerHTML.includes("Répondre non"), "vrai refus");
  P.ecrire("D", san({ ...INV42, rv: 1 })); P.lire("renderReminder")(); assert.ok(P.zones["#app"].innerHTML.includes("ticket"), "rappel");
  P.ecrire("D", san({ ...INV42, vu: 1 })); P.lire("renderShared")(); assert.ok(P.zones["#app"].innerHTML.includes("Créer ma propre invitation"), "version partagée");
  assert.deepEqual(P.demandes, [], "rien d'autre n'est demandé au réseau");
});
await test("Réseau coupé après une première visite : sw.js sert la page et les scènes depuis son cache, l'invitation s'affiche", async () => {
  const caches = new Map(), poignees = {}, norm = r => new URL(typeof r === "string" ? r : r.url, "https://osedemander.fr/").href;
  let enLigne = true;
  const reseau = async r => { if(!enLigne) throw new TypeError("Failed to fetch");
    let p = new URL(norm(r)).pathname.slice(1); if(!p || p.endsWith("/")) p += "index.html";
    return new Response(lireFichier(p), { status: 200 }); };
  const boite = n => { if(!caches.has(n)) caches.set(n, new Map()); const c = caches.get(n);
    return { addAll: async l => { for(const u of l) c.set(norm(u), await reseau(u)); }, put: async (q, r) => { c.set(norm(q), r); }, match: async q => c.get(norm(q))?.clone() }; };
  const api = { open: async n => boite(n), keys: async () => [...caches.keys()], delete: async n => caches.delete(n),
    match: async q => { for(const c of caches.values()){ const r = c.get(norm(q)); if(r) return r.clone(); } } };
  const self = { location: new URL("https://osedemander.fr/sw.js"), addEventListener: (t, f) => { poignees[t] = f; }, skipWaiting: () => {}, clients: { claim: () => {} } };
  new Function("self", "caches", "fetch", lireFichier("sw.js"))(self, api, reseau);
  let attente; poignees.install({ waitUntil: p => { attente = p; } }); await attente;
  enLigne = false; // réseau coupé
  const demande = async (url, mode = "no-cors") => { let r; poignees.fetch({ request: { method: "GET", url, mode }, respondWith: p => { r = p; } }); return r && (await r).text(); };
  const { versions } = CSP.miseAJour(lireFichier);
  assert.equal(await demande("https://osedemander.fr/", "navigate"), lireFichier("index.html"), "la page, depuis le cache");
  for(const f of CSP.FICHIERS) assert.equal(await demande(`https://osedemander.fr/${f.chemin}?v=${versions[f.nom]}`), lireFichier(f.chemin), `${f.chemin}, depuis le cache`);
  // Ce que le cache a servi suffit à afficher l'invitation (page et scènes ; la création n'est pas demandée)
  const P = chargerPage({ fichiers: ["scenes"] });
  P.location.hash = "#i=" + await L.encodeData(INV42); await P.lire("route")();
  assert.ok(P.zones["#app"].innerHTML.includes('class="envelope') && P.zones["#scene"].innerHTML.length > 500);
});
await test("Échec de chargement : la création affiche « Réessayer » (jamais de page blanche) ; une invitation garde le fond du thème, sans erreur", async () => {
  const P = chargerPage({ fichiers: [] });
  await P.lire("route")();
  const h = P.zones["#app"].innerHTML;
  assert.ok(h.includes("La page ne s'est pas chargée") && h.includes('id="retry"'), "écran de repli");
  assert.deepEqual(principales(h), ["Réessayer"]);
  const n = P.demandes.length; await P.lire("route")();
  assert.ok(n >= 2 && P.demandes.length > n && P.demandes.at(-1).startsWith("app/"), "Réessayer redemande les fichiers");
  const Q = chargerPage({ fichiers: [] });
  Q.location.hash = "#i=" + await L.encodeData(INV42); await Q.lire("route")();
  const g = Q.zones["#app"].innerHTML;
  assert.ok(g.includes('class="envelope') && g.includes("scene-sign-slot") && !g.includes("ne s'est pas chargée"), "invitation sans scène");
  assert.equal(Q.zones["#scene"].innerHTML, "", "fond du thème seul");
});
await test("Fichier d'une autre version (page ancienne, fichier neuf) : un seul rechargement complet, puis un message clair", async () => {
  const session = new Map(), autre = { creer: "0000000000" };
  const P1 = chargerPage({ versions: autre, charge: () => "ok", session });
  await P1.lire("route")();
  assert.equal(P1.location.rechargements, 1, "rechargement automatique");
  // La page rechargée reçoit encore l'autre version : pas de deuxième rechargement (pas de boucle), un message
  const P2 = chargerPage({ versions: autre, charge: () => "ok", session });
  await P2.lire("route")();
  assert.equal(P2.location.rechargements, 0, "pas de boucle");
  const h = P2.zones["#app"].innerHTML;
  assert.ok(h.includes("Ose Demander vient d'être mis à jour") && h.includes("Recharge-la pour passer à la nouvelle version."));
  assert.deepEqual(principales(h), ["Recharger la page"]);
  // Plus d'une minute après, un nouveau rechargement automatique est permis
  session.set("ose-maj", String(Date.now() - 61000));
  const P3 = chargerPage({ versions: autre, charge: () => "ok", session }); await P3.lire("route")();
  assert.equal(P3.location.rechargements, 1);
  // Feuille de style d'une autre version : même règle
  const P4 = chargerPage({ versions: { creerCss: "0000000000" }, charge: () => "ok", session: new Map() }); await P4.lire("route")();
  assert.equal(P4.location.rechargements, 1, "creer.css");
  // Scènes d'une autre version sur une invitation : un rechargement, puis le fond du thème, jamais de message qui bloque
  const s2 = new Map(), Q1 = chargerPage({ versions: { scenes: "0000000000" }, charge: () => "ok", session: s2 });
  Q1.location.hash = "#i=" + await L.encodeData(INV42); await Q1.lire("route")();
  assert.equal(Q1.location.rechargements, 1);
  const Q2 = chargerPage({ versions: { scenes: "0000000000" }, charge: () => "ok", session: s2 });
  Q2.location.hash = Q1.location.hash; await Q2.lire("route")();
  assert.equal(Q2.location.rechargements, 0);
  assert.ok(Q2.zones["#app"].innerHTML.includes('class="envelope') && Q2.zones["#scene"].innerHTML === "", "invitation au fond du thème");
});
await test("Poids : index.html sous 108 Ko compressés en local (objectif en ligne : sous 110)", () => {
  const n = gzipSync(readFileSync(RACINE + "index.html"), { level: 6 }).length;
  console.log(`      index.html ${(n / 1000).toFixed(1)} Ko ; ${CSP.FICHIERS.map(f => `${f.chemin} ${(gzipSync(readFileSync(RACINE + f.chemin), { level: 6 }).length / 1000).toFixed(1)} Ko`).join(", ")} (compressés)`);
  assert.ok(n < 108000, `${n} octets`);
});

/* =========================================================
   43. « Mes invitations » : onglets Envoyées et Reçues
   Une invitation ouverte depuis son lien est gardée sur l'appareil (Reçues), jamais l'exemple, la version partagée,
   le rappel, une invitation de ses propres Envoyées ou un lien qu'on vient de tester. Export et import en version 2.
   ========================================================= */
titre("43. Mes invitations : Envoyées et Reçues");
const ouvrirRecue = async (stockage, extra = {}) => {
  const P = chargerPage({ charge: () => "ok", stockage }), code = await L.encodeData(INV(extra));
  P.location.hash = "#i=" + code; await P.lire("route")();
  return { P, code, lien: LOCAL + "/#i=" + code };
};
const recuesDe = stockage => JSON.parse(stockage.get("ose-recues") || "[]");
await test("Reçues : l'invitation ouverte est gardée sur l'appareil, une seule fois, et se valide strictement", async () => {
  const stockage = new Map(), { P, lien } = await ouvrirRecue(stockage);
  const r = recuesDe(stockage);
  assert.equal(r.length, 1);
  assert.deepEqual({ from: r[0].from, to: r[0].to, occ: r[0].occ, when: r[0].when, link: r[0].link, long: r[0].long },
    { from: "Alex", to: "Sam", occ: "date", when: [["2026-11-14", "20:00"]], link: lien, long: undefined });
  assert.ok(P.lire("validRecue")(r[0]), "entrée valide");
  await P.lire("route")();
  assert.equal(recuesDe(stockage).length, 1, "rouverte : pas de doublon");
  // Créneaux au choix : tous gardés
  const s2 = new Map(); await ouvrirRecue(s2, { d: undefined, h: undefined, sl: [["2027-03-12", "20:00"], ["2027-03-13", "19:30"]] });
  assert.deepEqual(recuesDe(s2)[0].when, [["2027-03-12", "20:00"], ["2027-03-13", "19:30"]]);
});
await test("Reçues : jamais l'exemple, la version partagée, le rappel d'agenda, une Envoyée de l'appareil ni un lien testé", async () => {
  const s1 = new Map(), P = chargerPage({ charge: () => "ok", stockage: s1 });
  P.location.hash = "#exemple"; await P.lire("route")();
  assert.ok(!s1.has("ose-recues"), "exemple");
  const s2 = new Map(); await ouvrirRecue(s2, { vu: 1 }); assert.equal(recuesDe(s2).length, 0, "version partagée");
  const s3 = new Map(); await ouvrirRecue(s3, { rv: 1 }); assert.equal(recuesDe(s3).length, 0, "rappel d'agenda");
  const code = await L.encodeData(INV()), lien = LOCAL + "/#i=" + code;
  const s4 = new Map([["ose-historique", JSON.stringify([{ link: lien }])]]); await ouvrirRecue(s4);
  assert.equal(recuesDe(s4).length, 0, "déjà dans les Envoyées (lien complet)");
  const court = `${LOCAL}/#s=${"A".repeat(22)}.${"B".repeat(22)}`;
  const s5 = new Map([["ose-historique", JSON.stringify([{ link: court, long: lien }])]]); await ouvrirRecue(s5);
  assert.equal(recuesDe(s5).length, 0, "déjà dans les Envoyées (lien court et son lien complet)");
  const s6 = new Map([["ose-testees", JSON.stringify([{ l: lien, t: Date.now() - 3600e3 }])]]); await ouvrirRecue(s6);
  assert.equal(recuesDe(s6).length, 0, "testé il y a une heure par sa créatrice ou son créateur");
  const s7 = new Map([["ose-testees", JSON.stringify([{ l: lien, t: Date.now() - 25 * 3600e3 }])]]); await ouvrirRecue(s7);
  assert.equal(recuesDe(s7).length, 1, "test de plus de 24 h : rangée normalement");
  const s8 = new Map([["ose-recues", "pas du json"], ["ose-historique", "{}"]]); await ouvrirRecue(s8);
  assert.equal(recuesDe(s8).length, 1, "stockage abîmé : remplacé sans erreur");
});
await test("Reçues : un lien court est gardé seul (jamais recopié en lien complet) ; champs inconnus ou liens étrangers refusés", async () => {
  const P = chargerPage(), ok = P.lire("validRecue"), entree = P.lire("recueEntry");
  const d = await L.decodeData(await L.encodeData(INV())), long = LOCAL + "/#i=" + await L.encodeData(INV());
  const court = `${LOCAL}/#s=${"A".repeat(22)}.${"B".repeat(22)}`;
  const e = entree(d, court, "2026-11-20T10:00:00.000Z", "abc123");
  assert.equal(e.link, court); assert.ok(!("long" in e), "pas de copie du lien complet : un lien expiré ou supprimé ne s’ouvre plus");
  assert.ok(ok(e) && ok(entree(d, long, "2026-11-20T10:00:00.000Z", "abc123")), "lien court ou lien complet");
  for(const faux of [{ long }, { jeton: "C".repeat(43) }, { rep: "o" }, { link: "https://exemple.fr/#i=yAAAA" }, { occ: "inconnue" }, { from: "" }, { created: "hier" }, { when: [] }])
    assert.ok(!ok({ ...e, ...faux }), `refusé : ${JSON.stringify(faux)}`);
  assert.ok(PAGE.lire("renderHistory").toString().includes(`location.assign(it.link)`), "« Ouvrir » passe par le lien gardé (même onglet)");
});
await test("Envoyées : une invitation qu'on crée quitte les Reçues ; « Tester l'invitation » note le lien 24 h", async () => {
  const stockage = new Map(), { P, lien } = await ouvrirRecue(stockage);
  assert.equal(recuesDe(stockage).length, 1);
  assert.ok(await P.lire("addToHistory")(lien), "ajoutée aux Envoyées");
  assert.equal(recuesDe(stockage).length, 0, "plus dans les Reçues");
  assert.equal(P.lire("loadHistory")().length, 1);
  P.lire("noteTestee")(lien); P.lire("noteTestee")(lien);
  const t = JSON.parse(stockage.get("ose-testees"));
  assert.equal(t.length, 1, "un seul exemplaire"); assert.equal(t[0].l, lien);
  assert.ok(P.lire("bindCreator").toString().includes("noteTestee(url);"), "noté au moment du test");
});
await test("Écran : deux onglets accessibles (Envoyées par défaut, Reçues si rien d'envoyé), mention de l'appareil, 44 px", async () => {
  const stockage = new Map(), { P } = await ouvrirRecue(stockage);
  P.lire("renderHistory")();
  let h = P.zones["#app"].innerHTML;
  assert.ok(h.includes('role="tablist"') && h.includes('role="tabpanel"'), "onglets");
  assert.ok(/id="tab-recues"[^>]*aria-selected="true"[^>]*tabindex="0"/.test(h), "rien d'envoyé : Reçues d'emblée");
  assert.ok(h.includes("Les invitations que tu ouvres sont gardées ici, sur cet appareil seulement. Personne n'en est averti."));
  assert.ok(h.includes("<p class=\"who\">De Alex</p>") && h.includes('data-act="open"') && h.includes("Retirer de l'historique"));
  assert.ok(!h.includes('data-act="copy"') && !h.includes('data-act="dup"'), "pas de copie ni de duplication d'une invitation reçue");
  const P2 = chargerPage({ stockage: new Map() }); P2.lire("renderHistory")();
  h = P2.zones["#app"].innerHTML;
  assert.ok(/id="tab-envoyees"[^>]*aria-selected="true"/.test(h) && h.includes("Quand tu cliques sur « Créer mon lien », elle s'ajoute ici."), "Envoyées par défaut");
  assert.ok(!h.includes(" · "), "pas de séparateur « · » ajouté par les onglets");
  const css = readFileSync(RACINE + "app/creer.css", "utf8");
  assert.ok(/\.hist-tabs button\{min-height:44px/.test(css) && css.includes('.hist-tabs button[aria-selected="true"]'));
  const rh = P.lire("renderHistory").toString();
  assert.ok(rh.includes('"ArrowRight"') && rh.includes('"ArrowLeft"'), "flèches du clavier");
});
await test("Export (version 2) et import : versions 1 et 2 acceptées, Reçues reconstruites et validées", async () => {
  const src = PAGE.lire("exportHistory").toString();
  assert.ok(src.includes("version:2") && src.includes("items, recues"), "export : Envoyées et Reçues");
  const P = chargerPage({ stockage: new Map() }), d = await L.decodeData(await L.encodeData(INV()));
  const long = LOCAL + "/#i=" + await L.encodeData(INV()), recue = P.lire("recueEntry")(d, long, "2026-11-20T10:00:00.000Z", "abc123");
  const fichier = obj => ({ size: 1000, text: async () => JSON.stringify(obj) });
  await P.lire("importHistory")(fichier({ app: "ose-demander", version: 2, items: [], recues: [recue, { ...recue, id: "pirate", rep: "o" }] }));
  assert.equal(recuesDe(P.stockage).length, 1, "une Reçue importée, l'entrée invalide ignorée");
  const court = { ...recue, id: "court1", link: `${LOCAL}/#s=${"A".repeat(22)}.${"B".repeat(22)}` };
  await P.lire("importHistory")(fichier({ app: "ose-demander", version: 2, items: [], recues: [court] }));
  assert.ok(recuesDe(P.stockage).some(x => x.link === court.link && !("long" in x)), "lien court importé tel quel, sans lien complet");
  await P.lire("importHistory")(fichier({ app: "ose-demander", version: 2, items: [], recues: [recue] }));
  assert.equal(recuesDe(P.stockage).length, 2, "réimport : pas de doublon (lien complet et lien court)");
  const P2 = chargerPage({ stockage: new Map() });
  await P2.lire("importHistory")(fichier({ app: "ose-demander", version: 1, items: [], recues: [recue] }));
  assert.ok(!P2.stockage.has("ose-recues"), "version 1 : pas de Reçues (format refusé)");
  await P2.lire("importHistory")(fichier({ app: "ose-demander", version: 1, items: [] }));
  await P2.lire("importHistory")(fichier({ app: "ose-demander", version: 3, items: [] }));
  assert.ok(!P2.stockage.has("ose-recues"));
  // Ancien historique (Envoyées seules, sans clé ose-recues) : lu tel quel, en Envoyées
  const ancien = { id: "abc123", from: "Alex", to: "Sam", occ: "date", when: [["2026-11-14", "20:00"]], created: "2026-10-17T10:00:00.000Z", link: long };
  const P3 = chargerPage({ stockage: new Map([["ose-historique", JSON.stringify([ancien])]]) });
  assert.equal(P3.lire("loadHistory")().length, 1); assert.equal(P3.lire("loadRecues")().length, 0);
});
await test("Mentions légales : l'onglet Reçues est décrit (appareil seulement, personne n'est averti, retrait possible)", () => {
  const m = readFileSync(RACINE + "mentions-legales.html", "utf8");
  const p = m.slice(m.indexOf('id="historique"'), m.indexOf("<h2>Contenu des invitations</h2>"));
  assert.ok(p.includes("Reçues") && p.includes("sur votre appareil seulement") && p.includes("personne n'en est averti") && p.includes("Retirer de l'historique"));
});

/* =========================================================
   44. « Mes invitations » : Acceptée, Refusée, « Ajouter à mon agenda » (alerte 3 h avant)
   ========================================================= */
titre("44. Mes invitations : statut et agenda");
await test("Reçues : Acceptée au Oui (titre et lieu tels qu'affichés), créneau noté au choix, Refusée au vrai refus, rien si l'on revient", async () => {
  const stockage = new Map(), { P } = await ouvrirRecue(stockage, { l: { v: "v", x: "Le café de l'Exemple" } });
  P.lire("sayYes")();
  let r = recuesDe(stockage)[0];
  assert.equal(r.rep, "o"); assert.equal(r.repSlot, 0);
  assert.deepEqual(r.ag, { t: "Dîner avec Alex", l: "Le café de l'Exemple", e: "" });
  assert.ok(P.lire("validRecue")(r), "entrée valide");
  // Plusieurs créneaux : Acceptée tout de suite, le créneau quand il est choisi
  const s2 = new Map(), { P: P2 } = await ouvrirRecue(s2, { d: undefined, h: undefined, sl: [["2027-03-12", "20:00"], ["2027-03-13", "19:30"]] });
  P2.lire("sayYes")();
  assert.equal(recuesDe(s2)[0].rep, "o"); assert.equal(recuesDe(s2)[0].repSlot, undefined);
  P2.ecrire("chosenSlot", 1); P2.lire("noteReponse")("o");
  assert.equal(recuesDe(s2)[0].repSlot, 1);
  assert.ok(P.lire("bindAfter").toString().includes('if(afterMode==="yes") noteReponse("o");'), "au choix et au changement de créneau");
  // Vrai refus, puis retour en arrière
  const s3 = new Map(), { P: P3 } = await ouvrirRecue(s3);
  P3.lire("openRefuse")();
  r = recuesDe(s3)[0];
  assert.equal(r.rep, "n"); assert.equal(r.ag, undefined); assert.ok(P3.lire("validRecue")(r));
  P3.lire("noteReponse")("");
  assert.equal(recuesDe(s3)[0].rep, undefined, "revenu en arrière : plus de statut");
  assert.ok(P.lire("openRefuse").toString().includes('noteReponse(""); renderInvite();'), "« Finalement, je reviens en arrière »");
  // Une surprise ne va jamais dans l'agenda de la personne invitée
  const s4 = new Map(), { P: P4 } = await ouvrirRecue(s4, { a: { v: "s", h: "Prévois une tenue" }, l: { v: "s" } });
  P4.lire("sayYes")();
  assert.deepEqual(recuesDe(s4)[0].ag, { t: "Surprise avec Alex", l: "", e: "" });
});
await test("Validation : statut des Reçues et acceptation notée à la main (Envoyées), champs stricts", async () => {
  const P = chargerPage(), ok = P.lire("validRecue"), okE = P.lire("validEntry");
  const d = await L.decodeData(await L.encodeData(INV({ d: undefined, h: undefined, sl: [["2027-03-12", "20:00"], ["2027-03-13", "19:30"]] })));
  const lien = LOCAL + "/#i=" + await L.encodeData(INV()), base = P.lire("recueEntry")(d, lien, "2026-11-20T10:00:00.000Z", "abc123");
  const acc = { ...base, rep: "o", repAt: "2026-11-21T10:00:00.000Z", repSlot: 1, ag: { t: "Dîner avec Alex", l: "", e: "23:00" } };
  assert.ok(ok(acc) && ok({ ...acc, repSlot: undefined }) && ok({ ...base, rep: "n", repAt: acc.repAt }));
  for(const faux of [{ rep: "peut-être" }, { repSlot: 2 }, { repAt: "hier" }, { ag: undefined }, { ag: { t: "", l: "", e: "" } }, { ag: { t: "x", l: "", e: "23h" } },
    { ag: { t: "x", l: "", e: "", url: "https://exemple.fr" } }, { ag: { t: "x".repeat(141), l: "", e: "" } }])
    assert.ok(!ok({ ...acc, ...faux }), `refusé : ${JSON.stringify(faux)}`);
  assert.ok(!ok({ ...base, rep: "n", repAt: acc.repAt, ag: acc.ag }), "Refusée : pas d'agenda");
  assert.ok(!ok({ ...base, repAt: acc.repAt }), "pas de date sans statut");
  const env = { id: "abc123", from: "Alex", to: "Sam", occ: "date", when: [["2027-03-12", "20:00"], ["2027-03-13", "19:30"]], created: "2026-10-17T10:00:00.000Z", link: lien };
  assert.ok(okE({ ...env, ok: "2026-11-21T10:00:00.000Z", okSlot: 1 }) && okE({ ...env, ok: "2026-11-21T10:00:00.000Z" }));
  for(const faux of [{ okSlot: 0 }, { ok: "hier" }, { ok: "2026-11-21T10:00:00.000Z", okSlot: 2 }, { ok: true }])
    assert.ok(!okE({ ...env, ...faux }), `refusé : ${JSON.stringify(faux)}`);
  assert.ok(P.lire("HIST_FIELDS").includes("ok") && P.lire("entryFrom").toString().includes("if(extra.ok)"), "l'acceptation part avec l'export et revient à l'import");
});
await test("Cartes : « Marquer comme acceptée », Acceptée (notification ou à la main), Refusée, « Ajouter à mon agenda » seulement avec un créneau", async () => {
  const P = chargerPage(), lien = LOCAL + "/#i=" + await L.encodeData(INV());
  const env = { id: "abc123", from: "Alex", to: "Sam", occ: "date", when: [["2027-03-12", "20:00"]], created: "2026-10-17T10:00:00.000Z", link: lien };
  const carte = P.lire("histCardEnv"), carteR = P.lire("histCardRecue");
  let h = carte(env);
  assert.ok(h.includes('data-act="ok">Marquer comme acceptée') && !h.includes('data-act="cal"'), "pas encore de réponse");
  h = carte({ ...env, ok: "2026-11-21T10:00:00.000Z", okSlot: 0 });
  assert.ok(h.includes("Acceptée 🎉, vendredi 12 mars à 20 h") && h.includes('data-act="cal">Ajouter à mon agenda') && h.includes('data-act="unok"') && !h.includes('data-act="ok"'));
  h = carte({ ...env, nid: "A".repeat(22), rep: "o", repAt: "2026-11-21T10:00:00.000Z" });
  assert.ok(h.includes("Répondu : Oui 🎉") && h.includes('data-act="cal"') && !h.includes('data-act="ok"'), "Oui reçu par notification");
  h = carte({ ...env, nid: "A".repeat(22), rep: "n", repAt: "2026-11-21T10:00:00.000Z" });
  assert.ok(h.includes("Répondu : Non") && !h.includes('data-act="cal"') && !h.includes('data-act="ok"'), "Non reçu : ni agenda ni « acceptée »");
  const deux = { ...env, when: [["2027-03-12", "20:00"], ["2027-03-13", "19:30"]], ok: "2026-11-21T10:00:00.000Z" };
  assert.ok(!carte(deux).includes('data-act="cal"'), "plusieurs créneaux, aucun choisi : pas d'agenda");
  const rec = { id: "abc124", from: "Alex", to: "Sam", occ: "date", when: [["2027-03-12", "20:00"]], created: "2026-11-20T10:00:00.000Z", link: lien };
  assert.ok(!carteR(rec).includes("Acceptée") && !carteR(rec).includes('data-act="cal"'));
  h = carteR({ ...rec, rep: "o", repAt: "2026-11-21T10:00:00.000Z", repSlot: 0, ag: { t: "Dîner avec Alex", l: "", e: "" } });
  assert.ok(h.includes("Acceptée 🎉, vendredi 12 mars à 20 h") && h.includes('data-act="cal"'));
  h = carteR({ ...rec, rep: "n", repAt: "2026-11-21T10:00:00.000Z" });
  assert.ok(h.includes('class="rep rep-n">Refusée</p>') && !h.includes('data-act="cal"'), "Refusée : ni compte à rebours ni agenda");
  assert.ok(P.lire("renderHistory").toString().includes('choixSheet(Tx("Quel créneau ?")'), "plusieurs créneaux : on demande lequel");
});
await test("Agenda : fichier .ics avec une alerte 3 h avant ; Reçues = ce que la personne invitée a vu ; Envoyées = ce qui a été écrit", async () => {
  const P = chargerPage(), ics = P.lire("icsText");
  const rec = { id: "abc124", from: "Alex", to: "Sam", occ: "date", when: [["2027-03-12", "20:00"]], created: "2026-11-20T10:00:00.000Z",
    link: LOCAL + "/#i=yAAAA", rep: "o", repAt: "2026-11-21T10:00:00.000Z", repSlot: 0, ag: { t: "Dîner avec Alex", l: "Le café de l'Exemple", e: "23:30" } };
  let t = ics([P.lire("eventRecue")(rec)]);
  for(const ligne of ["DTSTART:20270312T200000", "DTEND:20270312T233000", "SUMMARY:Dîner avec Alex", "LOCATION:Le café de l'Exemple", "TRIGGER:-PT180M"])
    assert.ok(t.includes(ligne), ligne);
  // Envoyée : une activité « Révélé plus tard » est déchiffrée pour la personne qui l'a créée ; une « Surprise » reste « Surprise »
  const lien = LOCAL + "/#i=" + await L.encodeData(INV({ a: { v: "r", h: "Une table", at: "2027-03-12T18:00", e: L.scramble("Dîner aux chandelles") }, l: { v: "s", h: "Pas loin" } }));
  const d = await L.decodeData(lien.split("#i=")[1]);
  const env = P.lire("entryFrom")(d, lien, "2026-10-17T10:00:00.000Z", "abc123", { ok: "2026-11-21T10:00:00.000Z" });
  t = ics([await P.lire("eventEnvoyee")(env)]);
  assert.ok(t.includes("SUMMARY:Dîner aux chandelles avec Sam") && !t.includes("LOCATION:") && t.includes("TRIGGER:-PT180M"), t);
  // Invitation ouverte : « Ajouter à mon agenda » (fichier .ics) a aussi l'alerte 3 h avant
  ouvrir(INV()); assert.deepEqual(PAGE.lire("calEvent")().alarms, [180]);
  assert.ok(PAGE.lire("googleCalUrl")().startsWith("https://calendar.google.com/"), "le lien Google Agenda reste possible (sans alerte)");
});
await test("Import : une Reçue acceptée garde son statut et son agenda", async () => {
  const P = chargerPage({ stockage: new Map() }), d = await L.decodeData(await L.encodeData(INV()));
  const lien = LOCAL + "/#i=" + await L.encodeData(INV());
  const rec = { ...P.lire("recueEntry")(d, lien, "2026-11-20T10:00:00.000Z", "abc123"), rep: "o", repAt: "2026-11-21T10:00:00.000Z", repSlot: 0, ag: { t: "Dîner avec Alex", l: "", e: "" } };
  await P.lire("importHistory")({ size: 1000, text: async () => JSON.stringify({ app: "ose-demander", version: 2, items: [], recues: [rec] }) });
  const r = recuesDe(P.stockage)[0];
  assert.equal(r.rep, "o"); assert.deepEqual(r.ag, rec.ag);
});

/* =========================================================
   45. « Mes invitations » : compte à rebours des rendez-vous acceptés
   ========================================================= */
titre("45. Mes invitations : compte à rebours");
await test("Calcul : avant le jour J, le jour J jusqu'à l'heure, « C'est l'heure ! » jusqu'à minuit, puis « Passé » ; sans heure, toute la journée", () => {
  const P = chargerPage(), rb = P.lire("rebours"), le = (j, h, m = 0, s = 0, ms = 0) => new Date(2027, 2, j, h, m, s, ms);
  assert.deepEqual(rb("2027-03-12", "20:00", le(10, 18)), { etat: "avant", j: 2, h: 2, m: 0, s: 0 });
  assert.deepEqual(rb("2027-03-12", "20:00", le(11, 23, 59, 59)), { etat: "avant", j: 0, h: 20, m: 0, s: 1 }, "la veille : pas encore le jour J");
  assert.deepEqual(rb("2027-03-12", "20:00", le(12, 8, 30)), { etat: "jour", j: 0, h: 11, m: 30, s: 0 });
  assert.deepEqual(rb("2027-03-12", "20:00", le(12, 19, 59, 59, 500)), { etat: "jour", j: 0, h: 0, m: 0, s: 1 }, "seconde entamée : arrondie au-dessus");
  assert.equal(rb("2027-03-12", "20:00", le(12, 20)).etat, "heure");
  assert.equal(rb("2027-03-12", "20:00", le(12, 23, 59, 59)).etat, "heure");
  assert.equal(rb("2027-03-12", "20:00", le(13, 0)).etat, "passe", "le lendemain");
  assert.equal(rb("2027-03-12", "", le(11, 12)).etat, "avant");
  assert.deepEqual(rb("2027-03-12", "", le(12, 23)), { etat: "jour" }, "sans heure : « C'est aujourd'hui ! » toute la journée");
  assert.equal(rb("2027-03-12", "", le(13, 0, 0, 1)).etat, "passe");
});
await test("Affichage : chiffres cachés aux lecteurs d'écran, texte équivalent pour eux, « Passé » en souvenir", () => {
  const P = chargerPage(), html = P.lire("reboursHTML"), parle = P.lire("reboursParle");
  const it = { when: [["2027-03-12", "20:00"]] }, le = (j, h, m = 0) => new Date(2027, 2, j, h, m);
  let h = html(it, 0, le(10, 18));
  assert.ok(h.includes(">Dans</p>") && h.includes('class="rb-chiffres" aria-hidden="true"') && h.includes("<b>2</b> j") && h.includes("<b>02</b> h"));
  assert.ok(h.includes('<p class="sr rb-sr">Dans 2 jours et 2 heures</p>') && h.includes('data-etat="avant"'));
  h = html(it, 0, le(12, 18, 55));
  assert.ok(h.includes("C'est aujourd'hui !") && !h.includes("<b>0</b> j") && h.includes("<b>01</b> h") && h.includes("<b>05</b> min"), "le jour J : les heures jusqu'au rendez-vous");
  h = html(it, 0, le(12, 21)); assert.ok(h.includes("C'est l'heure !") && !h.includes("rb-chiffres"));
  h = html(it, 0, le(14, 9)); assert.ok(h.includes(">Passé</p>") && h.includes("Souvenir du vendredi 12 mars") && !h.includes("rb-chiffres"));
  assert.ok(html({ when: [["2027-03-12", ""]] }, 0, le(12, 9)).includes("C'est aujourd'hui !") && !html({ when: [["2027-03-12", ""]] }, 0, le(12, 9)).includes("rb-chiffres"), "sans heure : pas de chiffres le jour J");
  assert.equal(parle({ j: 1, h: 1, m: 1, s: 0 }), "Dans 1 jour, 1 heure et 1 minute");
  assert.equal(parle({ j: 0, h: 0, m: 5, s: 9 }), "Dans 5 minutes");
  assert.equal(parle({ j: 0, h: 0, m: 0, s: 42 }), "Dans moins d'une minute");
});
await test("Cartes : seulement une invitation acceptée dont le créneau est connu (jamais une Refusée ni un Non)", async () => {
  const P = chargerPage(), lien = LOCAL + "/#i=" + await L.encodeData(INV());
  const env = { id: "abc123", from: "Alex", to: "Sam", occ: "date", when: [["2027-03-12", "20:00"]], created: "2026-10-17T10:00:00.000Z", link: lien };
  const carte = P.lire("histCardEnv"), carteR = P.lire("histCardRecue");
  assert.ok(!carte(env).includes("hist-rebours"), "pas encore acceptée");
  assert.ok(carte({ ...env, ok: "2026-11-21T10:00:00.000Z" }).includes('class="hist-rebours"'));
  assert.ok(!carte({ ...env, nid: "A".repeat(22), rep: "n", repAt: "2026-11-21T10:00:00.000Z" }).includes("hist-rebours"), "Non reçu");
  assert.ok(!carte({ ...env, when: [["2027-03-12", "20:00"], ["2027-03-13", "19:30"]], ok: "2026-11-21T10:00:00.000Z" }).includes("hist-rebours"), "créneau inconnu");
  const rec = { ...env, id: "abc124" };
  assert.ok(carteR({ ...rec, rep: "o", repAt: "2026-11-21T10:00:00.000Z", repSlot: 0, ag: { t: "Dîner avec Alex", l: "", e: "" } }).includes("hist-rebours"));
  assert.ok(!carteR({ ...rec, rep: "n", repAt: "2026-11-21T10:00:00.000Z" }).includes("hist-rebours"), "Refusée");
  // Rendez-vous passé : « Passé » en souvenir, plus d'agenda à proposer
  const passe = carte({ ...env, when: [["2020-03-12", "20:00"]], ok: "2020-03-01T10:00:00.000Z" });
  assert.ok(passe.includes(">Passé</p>") && !passe.includes('data-act="cal"'), "passé : pas d'agenda");
});
await test("Mise à jour : un seul minuteur, cartes visibles seulement, rien quand l'onglet est caché, arrêt en quittant la page ; aucune animation", () => {
  const src = PAGE.lire("startRebours").toString();
  assert.ok(src.includes("clearInterval(reboursTimer)") && src.includes("IntersectionObserver") && src.includes("if(document.hidden) return;"));
  assert.ok(src.includes('location.hash!=="#mes-invitations"') && src.includes("},1000);"), "une fois par seconde, arrêté hors de la page");
  assert.ok(src.includes("if(r.etat!==c.dataset.etat)"), "changement d'étape : la carte est refaite");
  assert.ok(PAGE.lire("renderHistory").toString().includes("startRebours();"));
  const css = readFileSync(RACINE + "app/creer.css", "utf8").split(/\r?\n/).filter(l => /^\.(hist-rebours|rb-)/.test(l));
  assert.ok(css.length >= 6 && css.every(l => !/animation|transition/.test(l)), "aucune animation");
  assert.ok(css.some(l => l.includes("tabular-nums")), "chiffres de largeur fixe");
});

/* =========================================================
   46. « Mes invitations » : une invitation à la fois, en glissant de gauche à droite
   ========================================================= */
titre("46. Mes invitations : défilement de gauche à droite");
await test("Plusieurs invitations : carrousel accessible (« 2 sur 5 »), boutons de 44 px ; une seule : liste simple", async () => {
  const P = chargerPage(), liste = P.lire("histListeHTML"), lien = LOCAL + "/#i=" + await L.encodeData(INV());
  const rec = i => ({ id: "abc12" + i, from: "Alex", to: "Sam", occ: "date", when: [["2027-03-12", "20:00"]], created: "2026-11-20T10:00:00.000Z", link: lien });
  let h = liste([rec(1), rec(2), rec(3)], true);
  assert.ok(h.includes('class="hist hist-defile"') && h.includes('aria-roledescription="carrousel" aria-label="Invitations reçues"'));
  assert.ok(h.includes('aria-roledescription="diapositive" aria-label="2 sur 3" data-id="abc122"'), "chaque carte annonce sa place");
  assert.ok(h.includes('id="defPrec">Précédente') && h.includes('id="defSuiv">Suivante') && h.includes('id="defPos" aria-live="polite">1 sur 3'));
  assert.ok(!/[←→‹›]/.test(h), "pas de flèches décoratives");
  assert.ok(liste([rec(1), rec(2)], false).includes('aria-label="Invitations envoyées"'), "aussi pour les Envoyées");
  h = liste([rec(1)], true);
  assert.ok(!h.includes("hist-defile") && !h.includes("defPrec"), "une seule invitation : pas de carrousel");
});
await test("Défilement natif calé, position gardée par onglet, « moins de mouvement » respecté, flèches du clavier", () => {
  const css = readFileSync(RACINE + "app/creer.css", "utf8");
  assert.ok(/\.hist-defile\{[^}]*overflow-x:auto;scroll-snap-type:x mandatory/.test(css) && /\.hist-defile>li\{flex:0 0 86%;scroll-snap-align:start/.test(css), "une carte calée, la suivante dépasse");
  assert.ok(/\.defile-nav \.btn\{min-height:44px\}/.test(css));
  const src = PAGE.lire("bindDefile").toString();
  assert.ok(src.includes('REDUCED_ANIM ? "auto" : "smooth"'), "moins de mouvement : pas de glissement animé");
  assert.ok(src.includes("histPos[tab]=i") && src.includes('aller(Math.min(histPos[tab], n-1), "auto")'), "position gardée quand l'écran est refait");
  assert.ok(src.includes('"ArrowLeft"') && src.includes('"ArrowRight"') && src.includes('{passive:true}'));
  assert.ok(PAGE.lire("renderHistory").toString().includes("bindDefile(recues);"));
});

/* =========================================================
   47. Démo du premier lancement (app/demo.js)
   ========================================================= */
titre("47. Démo du premier lancement");
await test("Affichée seulement au premier passage sur l'accueil (jamais avec un lien, ni quand l'appareil a déjà un historique)", async () => {
  const P = chargerPage({ stockage: new Map() }), voir = P.lire("demoAVoir"), S = P.lire("S");
  S.step = "home"; P.location.hash = "";
  assert.equal(voir(), true, "premier passage");
  for(const h of ["#choisir", "#exemple", "#mes-invitations", "#i=yAAAA", "#s=abc.def", "#modele=rdv"]){ P.location.hash = h; assert.equal(voir(), false, h); }
  P.location.hash = ""; S.step = 2; assert.equal(voir(), false, "pendant la création"); S.step = "home";
  P.stockage.set("ose-demo-vu", "1"); assert.equal(voir(), false, "déjà vue");
  const Q = chargerPage({ stockage: new Map([["ose-historique", JSON.stringify([{ id: "x" }])]]) }); Q.lire("S").step = "home";
  assert.equal(Q.lire("demoAVoir")(), false, "des invitations envoyées");
  const R = chargerPage({ stockage: new Map([["ose-recues", JSON.stringify([{ id: "x" }])]]) }); R.lire("S").step = "home";
  assert.equal(R.lire("demoAVoir")(), false, "des invitations reçues");
});
await test("Chargée à la demande : accueil d'un premier lancement et exemple seulement ; jamais pour une invitation", async () => {
  const demande = P => P.demandes.some(u => /app\/demo\.js\?v=[0-9a-f]{10}$/.test(u));
  const P1 = chargerPage({ stockage: new Map(), charge: () => "ok" }); await P1.lire("route")();
  assert.ok(demande(P1), "premier lancement");
  const P2 = chargerPage({ stockage: new Map([["ose-demo-vu", "1"]]), charge: () => "ok" }); await P2.lire("route")();
  assert.ok(!demande(P2), "déjà vue : pas chargée");
  const P3 = chargerPage({ stockage: new Map(), charge: () => "ok" }); P3.location.hash = "#i=" + await L.encodeData(INV()); await P3.lire("route")();
  assert.ok(!demande(P3), "invitation : jamais");
  const P4 = chargerPage({ stockage: new Map(), charge: () => "ok" }); P4.location.hash = "#exemple"; await P4.lire("route")();
  assert.ok(demande(P4), "exemple : pour « À toi de créer la tienne »");
  const src = PAGE.lire("sayYes").toString() + PAGE.lire("openRefuse").toString();
  assert.ok(src.includes('if(EXAMPLE) document.dispatchEvent(new CustomEvent("ose:exemple", {detail:"oui"}))') && src.includes('{detail:"non"}'), "fin de l'exemple : au Oui et au vrai refus");
});
await test("Fichier à part : versionné, précaché par sw.js, textes regroupés, boutons et accessibilité", () => {
  const demo = readFileSync(RACINE + "app/demo.js", "utf8"), sw = readFileSync(RACINE + "sw.js", "utf8"), html = readFileSync(RACINE + "index.html", "utf8");
  const v = (demo.match(/oseLoaded\("demo", "([0-9a-f]{10})"\)/) || [])[1];
  assert.ok(v && sw.includes(`"./app/demo.js?v=${v}"`) && html.includes(`demo:"${v}"`), "même version dans le fichier, sw.js et index.html");
  assert.ok(CSP.FICHIERS.some(f => f.chemin === "app/demo.js"), "versionné par outils/csp.mjs");
  const textes = demo.slice(demo.indexOf("const DEMO_TEXTES"), demo.indexOf("};", demo.indexOf("const DEMO_TEXTES")));
  for(const t of ["Voir un exemple", "Créer directement", "Passer", "À toi de créer la tienne", "Revoir l'exemple"]) assert.ok(textes.includes(`"${t}"`), t);
  assert.ok(/"demo\.[a-z.]+": "/.test(textes) && !demo.slice(demo.indexOf("function demoFenetre")).includes("Voir un exemple"), "textes seulement dans DEMO_TEXTES (prêts pour lang/en.json)");
  assert.ok(demo.includes('setAttribute("role","dialog")') && demo.includes('setAttribute("aria-modal","true")') && demo.includes('d.querySelector("h3").focus()') && demo.includes('e.key==="Escape"'));
  assert.equal((demo.match(/, "primary", /g) || []).length, 2, "une seule action principale par fenêtre");
  assert.ok(demo.includes("min-height:44px") && demo.includes("localStorage.setItem(DEMO_KEY"), "« Passer » 44 px ; déjà vue retenue");
  assert.ok(demo.includes('invAnim()==="0"'), "animations coupées : la fin s'affiche tout de suite");
  assert.ok(gzipSync(demo).length < 3000, "petit fichier");
});
await test("« Voir un exemple » (pied de page) et « Revoir l'exemple » (Mes invitations) mènent à l'exemple", () => {
  assert.ok(PAGE.lire("renderHistory").toString().includes('<a href="#exemple">${Tx("Revoir l\'exemple")}</a>'));
  assert.ok(PAGE.lire("footerHTML").toString().includes('lien(app+"#exemple",Tx("Voir un exemple"))') && readFileSync(RACINE + "app/creer.js", "utf8").includes('app="/"'));
});

/* =========================================================
   48. Rappel « 3 h avant » : le Worker (table rdv, rien que l'heure et l'abonnement, ligne supprimée après l'envoi, limites, budget partagé)
   ========================================================= */
titre("48. Rappel 3 h avant : le Worker");
const DID = i => String(i).padStart(22, "D");
const ENDPOINT_EX2 = "https://fcm.googleapis.com/fcm/send/autre-abonnement-fictif";
const programmerRdv = async (env, app, id, heure, extra = {}, endpoint = ENDPOINT_EX) =>
  appel(env, "POST", "/v1/rdv", { id, abo: { endpoint, keys: app.keys }, heure, del: await empreinteDe(JETON_EX), ...extra });
const rdvDu = (env, id, avant = 0) => env.DB.db.prepare("UPDATE rdv SET heure = ?, prochain = ? WHERE id = ?").run(Date.now() - avant, Date.now() - avant, id);
const lignesRdv = env => env.DB.db.prepare("SELECT COUNT(*) AS n FROM rdv").get().n;

await essaiWorker("Programmer : une ligne, abonnement chiffré, empreinte illisible, ni lien ni titre ni lieu ; rien avant l'heure", async () => {
  await avecPush(async () => {
    const env = ENV_N(), app = WP.appareil();
    const r = await programmerRdv(env, app, DID(1), Date.now() + 60 * minute);
    assert.equal(r.status, 201); assert.deepEqual(await r.json(), { ok: true });
    const l = env.DB.db.prepare("SELECT * FROM rdv").get();
    assert.deepEqual(Object.keys(l).sort(), ["abo", "aboh", "del", "heure", "id", "prochain"], "aucune colonne pour le lien, le titre, le lieu ou les prénoms");
    for(const clair of ["fcm.googleapis.com", "exemple-abonnement-fictif", app.keys.auth]){ assert.ok(!l.abo.includes(clair), "abonnement chiffré"); assert.ok(!l.aboh.includes(clair), "empreinte illisible"); }
    assert.match(l.aboh, /^[A-Za-z0-9_-]{43}$/);
    const env2 = ENV_N(); await programmerRdv(env2, app, DID(1), Date.now() + 60 * minute);
    assert.notEqual(env2.DB.db.prepare("SELECT aboh FROM rdv").get().aboh, l.aboh, "empreinte liée au secret CLE_STOCKAGE");
    await passage(env);
    assert.equal(envois.length, 0, "rien avant l'heure prévue");
  });
});
await essaiWorker("À l'heure : la notification part chiffrée et signée avec seulement l'identifiant, puis la ligne est SUPPRIMÉE (jamais renvoyée)", async () => {
  await avecPush(async () => {
    const env = ENV_N(), app = WP.appareil();
    await programmerRdv(env, app, DID(1), Date.now() + 60 * minute); await programmerRdv(env, app, DID(2), Date.now() + 90 * minute);
    rdvDu(env, DID(1));
    await passage(env);
    assert.equal(envois.length, 1, "seulement celui arrivé à échéance");
    WP.verifierVapid(envois[0].headers.Authorization, ENDPOINT_EX, VAPID_TEST.pub);
    assert.deepEqual(JSON.parse(WP.dechiffrer(app, envois[0].corps)), { v: 1, k: "rdv", i: DID(1) }, "rien d'autre que l'identifiant");
    assert.equal(env.DB.db.prepare("SELECT COUNT(*) AS n FROM rdv WHERE id = ?").get(DID(1)).n, 0, "ligne supprimée après l'envoi");
    assert.equal(lignesRdv(env), 1);
    await passage(env); await passage(env);
    assert.equal(envois.length, 1, "jamais renvoyé");
  });
});
await essaiWorker(`${WORKER.RDV_PAR_ABO} rappels en attente au plus par abonnement (429 « trop ») ; un autre appareil n'est pas bloqué ; une place se libère à l'annulation`, async () => {
  await avecPush(async () => {
    const env = ENV_N(), app = WP.appareil(), h = Date.now() + 60 * minute;
    for(let i = 0; i < WORKER.RDV_PAR_ABO; i++) assert.equal((await programmerRdv(env, app, DID(i), h + i * minute)).status, 201);
    const trop = await programmerRdv(env, app, DID(50), h);
    assert.equal(trop.status, 429); assert.deepEqual(await trop.json(), { erreur: "trop" });
    assert.equal((await programmerRdv(env, WP.appareil(), DID(51), h, {}, ENDPOINT_EX2)).status, 201, "autre appareil");
    assert.equal((await appel(env, "POST", `/v1/rdv/${DID(0)}/supprimer`, { jeton: JETON_EX })).status, 200);
    assert.equal((await programmerRdv(env, app, DID(52), h)).status, 201, "place libérée");
    assert.ok(WORKER.RDV_PAR_ABO >= 5 && WORKER.RDV_PAR_ABO <= 20);
  });
});
await essaiWorker(`Budget partagé avec les révélations : ${WORKER.RAPPEL_LOT} envois au plus par passage en tout, révélations d'abord, le reste à la minute suivante`, async () => {
  await avecPush(async () => {
    const env = ENV_N(), app = WP.appareil();
    await abonnerRappels(env, app, [{ id: RID(1), heure: Date.now() + 30 * minute }, { id: RID(2), heure: Date.now() + 30 * minute }]);
    env.DB.db.prepare("UPDATE rappels SET heure = ?, prochain = ?").run(Date.now() - 1000, Date.now() - 1000);
    for(let i = 0; i < WORKER.RAPPEL_LOT; i++){ await programmerRdv(env, app, DID(i), Date.now() + 60 * minute); rdvDu(env, DID(i), 1000); }
    await passage(env);
    assert.equal(envois.length, WORKER.RAPPEL_LOT, "budget du passage respecté");
    const k = envois.map(e => JSON.parse(WP.dechiffrer(app, e.corps)).k);
    assert.deepEqual(k.slice(0, 2), ["rv", "rv"], "révélations d'abord");
    await passage(env);
    assert.equal(envois.length, 2 + WORKER.RAPPEL_LOT, "le reste part au passage suivant");
    assert.equal(lignesRdv(env), 0);
  });
});
await essaiWorker("Erreur passagère : nouvel essai 5 minutes plus tard ; appareil désabonné : supprimé ; 2 h après l'heure : supprimé sans envoi", async () => {
  await avecPush(async () => {
    const env = ENV_N(), app = WP.appareil();
    for(const i of [1, 2, 3]) await programmerRdv(env, app, DID(i), Date.now() + 60 * minute);
    rdvDu(env, DID(1)); codePush = 503;
    await passage(env);
    const l = env.DB.db.prepare("SELECT prochain FROM rdv WHERE id = ?").get(DID(1));
    assert.ok(l && l.prochain > Date.now() + 4 * minute && l.prochain <= Date.now() + 5 * minute, "nouvel essai dans 5 minutes");
    await passage(env); assert.equal(envois.length, 1, "pas de nouvel essai avant 5 minutes");
    rdvDu(env, DID(2)); codePush = 410;
    await passage(env);
    assert.equal(env.DB.db.prepare("SELECT COUNT(*) AS n FROM rdv WHERE id = ?").get(DID(2)).n, 0, "désabonné : supprimé");
    rdvDu(env, DID(3), WORKER.RDV_GARDE + minute); const avant = envois.length;
    await passage(env);
    assert.equal(envois.length, avant, "trop tard : rien n'est envoyé");
    assert.equal(env.DB.db.prepare("SELECT COUNT(*) AS n FROM rdv WHERE id = ?").get(DID(3)).n, 0, "trop tard : supprimé");
    assert.equal(WORKER.RDV_GARDE, 2 * 3600e3);
  });
});
await essaiWorker("Renoncer : jeton faux refusé, bon jeton accepté (ligne supprimée), ensuite 404 et rien n'est envoyé ; nettoyage quotidien", async () => {
  await avecPush(async () => {
    const env = ENV_N(), app = WP.appareil();
    await programmerRdv(env, app, DID(1), Date.now() + 60 * minute);
    assert.equal((await appel(env, "POST", `/v1/rdv/${DID(1)}/supprimer`, { jeton: "C".repeat(43) })).status, 403);
    assert.equal((await appel(env, "POST", `/v1/rdv/${DID(1)}/supprimer`, { jeton: JETON_EX })).status, 200);
    assert.equal(lignesRdv(env), 0, "ligne supprimée, pas seulement marquée");
    assert.equal((await appel(env, "POST", `/v1/rdv/${DID(1)}/supprimer`, { jeton: JETON_EX })).status, 404);
    await passage(env); assert.equal(envois.length, 0);
    // Filet de sécurité : une ligne oubliée (heure dépassée de plus de 2 h) disparaît au nettoyage quotidien
    await programmerRdv(env, app, DID(2), Date.now() + 60 * minute);
    env.DB.db.prepare("UPDATE rdv SET heure = ?, prochain = ?").run(Date.now() - WORKER.RDV_GARDE - minute, Date.now() + 864e5);
    await passage(env, Date.UTC(2026, 10, 22, 12, 0)); assert.equal(lignesRdv(env), 1, "pas de nettoyage à midi");
    await passage(env, Date.UTC(2026, 10, 22, 3, 17)); assert.equal(lignesRdv(env), 0, "nettoyage quotidien à 3 h 17 UTC");
  });
});
await essaiWorker("Validation stricte : heure passée, à moins d'une minute ou à plus d'un an, champs en trop (lien, titre, lieu), service inconnu, taille, doublon ; aucune lecture", async () => {
  await avecPush(async () => {
    const app = WP.appareil(), h = Date.now() + 60 * minute, essai = (heure, extra) => programmerRdv(ENV_N(), app, DID(1), heure, extra);
    assert.equal((await essai(Date.now() - minute)).status, 400, "heure passée");
    assert.equal((await essai(Date.now() + 10 * 1000)).status, 400, "moins d'une minute");
    assert.equal((await essai(Date.now() + 400 * 864e5)).status, 400, "plus d'un an");
    assert.equal((await essai(h + 0.5)).status, 400, "heure entière");
    for(const k of ["lien", "titre", "lieu", "texte", "c"]) assert.equal((await essai(h, { [k]: "x" })).status, 400, `jamais de champ « ${k} »`);
    assert.equal((await programmerRdv(ENV_N(), app, "court", h)).status, 400, "identifiant de 22 caractères");
    assert.equal((await programmerRdv(ENV_N(), app, DID(1), h, {}, "https://exemple.com/x")).status, 400, "service de notification inconnu");
    assert.equal((await appel(ENV_N(), "POST", "/v1/rdv", "x".repeat(WORKER.NOTIF_CORPS_MAX + 1))).status, 413);
    const env = ENV_N(); await programmerRdv(env, app, DID(1), h);
    assert.equal((await programmerRdv(env, app, DID(1), h)).status, 409);
    assert.equal((await appel(env, "GET", "/v1/rdv")).status, 405, "aucune lecture");
    assert.equal((await appel(env, "GET", `/v1/rdv/${DID(1)}`)).status, 404);
    assert.equal((await programmerRdv(ENV_N({ CLE_STOCKAGE: undefined }), app, DID(1), h)).status, 503);
    assert.equal((await appel(ENV_N(), "POST", "/v1/rdv", {}, "https://pirate.example")).status, 403, "CORS : seul le site");
    assert.equal(envois.length, 0);
  });
});
await test("Schéma : table rdv sans colonne de contenu, index sur l'heure et l'empreinte ; requêtes SQL de regles.js seulement", () => {
  const sql = readFileSync(RACINE + "worker/schema.sql", "utf8"), t = sql.slice(sql.indexOf("CREATE TABLE IF NOT EXISTS rdv"));
  assert.deepEqual([...t.slice(0, t.indexOf(");")).matchAll(/^\s+([a-z]+)\s+(TEXT|INTEGER)/gm)].map(m => m[1]), ["id", "abo", "aboh", "del", "heure", "prochain"]);
  assert.ok(t.includes("CREATE INDEX IF NOT EXISTS rdv_prochain") && t.includes("CREATE INDEX IF NOT EXISTS rdv_aboh"));
  const src = readFileSync(RACINE + "worker/src/index.js", "utf8");
  assert.ok(!/prepare\("/.test(src), "aucune requête écrite en dur dans index.js");
  assert.ok(src.includes("await envoyerRdv(env, maintenant, RAPPEL_LOT - faits);"), "budget partagé");
});

/* =========================================================
   49. Rappel « 3 h avant » : le site (quand la case est proposée, ce qui part au serveur, états, sw.js, Mes invitations)
   ========================================================= */
titre("49. Rappel 3 h avant : le site");
// IndexedDB simulé (magasin « rdv ») : ce qui reste sur l'appareil
const avecMagasin = async f => {
  const local = new Map(), avant = PAGE.lire("notifStore");
  PAGE.ecrire("notifStore", async (store, mode, fn) => { const st = { put: x => local.set(x.id, x), getAll: () => ({ result: [...local.values()] }), get: id => ({ result: local.get(id) }), delete: id => local.delete(id) }; const q = fn(st); return q && q.result; });
  try{ await f(local); } finally { PAGE.ecrire("notifStore", avant); }
};
await test("Proposé seulement si le rendez-vous a une heure et est dans plus de 3 h", () => {
  const ms = PAGE.lire("rdvMs"), ok = PAGE.lire("rdv3Possible"), h = 3600e3;
  const at = d => { const x = new Date(Date.now() + d), p = n => String(n).padStart(2, "0"); return [`${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())}`, `${p(x.getHours())}:${p(x.getMinutes())}`]; };
  assert.ok(ok(ms(...at(4 * h))), "dans 4 h : proposé");
  assert.ok(!ok(ms(...at(3 * h - 5 * 60e3))), "dans moins de 3 h : pas proposé");
  assert.ok(!ok(ms(...at(-h))), "passé");
  assert.ok(Number.isNaN(ms("2026-12-24", "")) && !ok(ms("2026-12-24", "")), "sans heure : pas de rappel");
  assert.ok(Number.isNaN(ms("x", "20:00")));
});
await essaiWorker("Ce qui part au serveur : l'abonnement, un identifiant, l'heure d'envoi et l'empreinte du jeton ; titre, lieu et prénoms restent sur l'appareil", async () => {
  await avecPush(async () => {
    await avecMagasin(async local => {
      const r = reseau(ENV_N({ ORIGINES: LOCAL })); brancher(r);
      const app = WP.appareil(), abo = { endpoint: ENDPOINT_EX, keys: app.keys }, rdv = Date.now() + 5 * 3600e3;
      const texte = { titre: "Dîner avec Sam", lieu: "Café de l'Exemple" };
      assert.equal(await PAGE.lire("scheduleRdv3")(abo, "r:abc", rdv, texte), "ok");
      const q = r.journal.find(x => x.url.endsWith("/v1/rdv"));
      assert.ok(q, "une demande, vers /v1/rdv");
      const corps = JSON.parse(q.body);
      assert.deepEqual(Object.keys(corps).sort(), ["abo", "del", "heure", "id"]);
      assert.equal(corps.heure, rdv - 3 * 3600e3, "3 h avant");
      for(const secret of ["Dîner", "Sam", "Exemple", "r:abc"]) assert.ok(!q.body.includes(secret), `envoyé au serveur : ${secret}`);
      const x = [...local.values()][0];
      assert.deepEqual({ cle: x.cle, rdv: x.rdv, titre: x.titre, lieu: x.lieu, id: x.id }, { cle: "r:abc", rdv, ...texte, id: corps.id }, "rangé sur l'appareil");
      // À l'heure : rien que l'identifiant ; la ligne du serveur disparaît
      r.env.DB.db.prepare("UPDATE rdv SET heure = ?, prochain = ?").run(Date.now() - 1000, Date.now() - 1000);
      await WORKER.default.scheduled({ scheduledTime: Date.now() }, r.env);
      assert.deepEqual(JSON.parse(WP.dechiffrer(app, envois[0].corps)), { v: 1, k: "rdv", i: corps.id });
      assert.equal(r.env.DB.db.prepare("SELECT COUNT(*) AS n FROM rdv").get().n, 0);
      // Décocher : annulé en ligne avec le jeton, oublié sur l'appareil
      local.clear();
      await PAGE.lire("scheduleRdv3")(abo, "e:xyz", rdv, texte);
      await PAGE.lire("cancelRdv3")("e:xyz");
      assert.equal(local.size, 0);
      assert.equal(r.env.DB.db.prepare("SELECT COUNT(*) AS n FROM rdv").get().n, 0, "annulé en ligne");
      // 10 en attente : le 11e est refusé (« trop »), rien n'est rangé
      for(let i = 0; i < WORKER.RDV_PAR_ABO; i++) assert.equal(await PAGE.lire("scheduleRdv3")(abo, "e:" + i, rdv + i * 60e3, texte), "ok");
      assert.equal(await PAGE.lire("scheduleRdv3")(abo, "e:11", rdv, texte), "trop");
      assert.equal(local.size, WORKER.RDV_PAR_ABO);
      assert.equal(await PAGE.lire("scheduleRdv3")(abo, "e:12", Date.now() + 2 * 3600e3, texte), "reseau", "moins de 3 h : rien n'est demandé");
    });
  });
});
await test("La case : décochée, cochée, bloquée, erreurs annoncées ; aucune action principale ; rien sans état", () => {
  const html = PAGE.lire("rdv3HTML"), avant = { st: PAGE.lire("rdv3St"), sup: PAGE.lire("notifSupport") };
  const regle = (etat, support = "ok") => { PAGE.ecrire("rdv3St", { "r:1": etat }); PAGE.ecrire("notifSupport", () => support); return html("r:1"); };
  try{
    let h = regle("off");
    assert.ok(h.includes("⏰ Me rappeler 3 h avant") && !/checked/.test(h) && h.includes("Une notification sur cet appareil, 3 h avant le rendez-vous."));
    assert.deepEqual(principales(h), []);
    h = regle("actif"); assert.ok(/checked/.test(h) && h.includes("C'est noté") && h.includes('role="status"'));
    h = regle("attente"); assert.ok(/checked/.test(h) && /disabled/.test(h));
    h = regle("off", "refuse"); assert.ok(/disabled/.test(h) && h.includes("Les notifications sont bloquées pour ce site."));
    h = regle("reseau"); assert.ok(h.includes("n'a pas pu être programmé") && h.includes('role="alert"'));
    h = regle("trop"); assert.ok(h.includes("déjà 10 rappels en attente") && h.includes('role="alert"'));
    PAGE.ecrire("rdv3St", {}); assert.equal(html("r:1"), "");
  } finally { PAGE.ecrire("rdv3St", avant.st); PAGE.ecrire("notifSupport", avant.sup); }
});
await test("État de la case : iPhone hors appli et navigateurs intégrés sans case ; déjà programmé = cochée même à moins de 3 h ; sinon proposée au-delà de 3 h", async () => {
  const sync = PAGE.lire("syncRdv3"), avant = PAGE.lire("notifSupport"), loin = Date.now() + 5 * 3600e3, proche = Date.now() + 3600e3;
  try{
    await avecMagasin(async local => {
      for(const sup of ["ios", "integre", "non"]){ PAGE.ecrire("notifSupport", () => sup); await sync("r:a", loin); assert.equal(PAGE.lire("rdv3St")["r:a"], undefined, sup); }
      PAGE.ecrire("notifSupport", () => "ok");
      await sync("r:a", loin); assert.equal(PAGE.lire("rdv3St")["r:a"], "off");
      await sync("r:b", proche); assert.equal(PAGE.lire("rdv3St")["r:b"], undefined, "moins de 3 h : pas proposée");
      local.set("X", { id: "X", cle: "r:b", heure: Date.now() + 60e3, rdv: proche });
      await sync("r:b", proche); assert.equal(PAGE.lire("rdv3St")["r:b"], "actif", "déjà programmé : cochée");
    });
  } finally { PAGE.ecrire("notifSupport", avant); }
});
await test("sw.js : texte composé sur l'appareil (« ⏰ Dans 3 h : … », heure, lieu), générique sans données ; aucune requête ; « Mes invitations »", () => {
  const sw = readFileSync(RACINE + "sw.js", "utf8");
  const bloc = sw.slice(sw.indexOf("const hFr"), sw.indexOf("async function onRdv"));
  const texte = new Function(TX_SW + bloc + "\nreturn rdvTexte;")();
  const rdv = new Date(2026, 11, 24, 20, 0).getTime();
  assert.deepEqual(texte({ titre: "Dîner avec Sam", lieu: "Café de l'Exemple", rdv }, rdv - 3 * 3600e3), { title: "⏰ Dans 3 h : Dîner avec Sam", body: "Rendez-vous à 20 h, Café de l'Exemple." });
  assert.deepEqual(texte({ titre: "Surprise avec Alex", lieu: "", rdv: rdv + 30 * 60e3 }, rdv - 2 * 3600e3 + 30 * 60e3 + 60e3), { title: "⏰ Dans 2 h : Surprise avec Alex", body: "Rendez-vous à 20 h 30." }, "envoi retardé : la durée suit");
  assert.equal(texte({ titre: "Dîner avec Sam", lieu: "", rdv }, rdv - 60e3).title, "⏰ C'est l'heure : Dîner avec Sam");
  assert.equal(texte({ titre: "Dîner avec Sam", lieu: "", rdv }, rdv - 45 * 60e3).title, "⏰ Dans 45 min : Dîner avec Sam");
  assert.deepEqual(texte(null), { title: "⏰ Ton rendez-vous approche", body: "Touche pour le retrouver dans « Mes invitations »." });
  const on = sw.slice(sw.indexOf("async function onRdv"), sw.indexOf("async function onPush"));
  assert.ok(!/\bfetch\(/.test(bloc + on), "aucune requête");
  assert.ok(on.includes('data: { url: "./#mes-invitations" }') && on.includes('tag: "rdv-" + id'));
  assert.ok(sw.includes('if (m && m.k === "rdv") return onRdv(String(m.i || ""));'));
});
await test("Mes invitations : place de la case sur les cartes acceptées au créneau connu, jamais sur une Refusée ni sans réponse", () => {
  const recue = PAGE.lire("histCardRecue"), env = PAGE.lire("histCardEnv"), j = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10);
  const base = { id: "c1", from: "Alex", to: "Sam", occ: "date", when: [[j, "20:00"]], link: LOCAL + "/#s=" + "A".repeat(22) + "." + "B".repeat(22), created: new Date().toISOString() };
  const avant = PAGE.lire("rdv3St");
  try{
    PAGE.ecrire("rdv3St", { "r:c1": "off", "e:c1": "actif" });
    assert.ok(recue({ ...base, rep: "o", repSlot: 0, ag: { t: "Dîner avec Alex", l: "", e: "" } }).includes('data-rdv3-slot="r:c1"'));
    assert.ok(recue({ ...base, rep: "o", repSlot: 0, ag: { t: "x", l: "", e: "" } }).includes("⏰ Me rappeler 3 h avant"));
    assert.ok(!recue({ ...base, rep: "n" }).includes("data-rdv3"), "Refusée");
    assert.ok(!recue(base).includes("data-rdv3"), "sans réponse");
    assert.ok(env({ ...base, ok: new Date().toISOString(), okSlot: 0 }).includes('data-rdv3-slot="e:c1"'), "Envoyée marquée acceptée");
    assert.ok(!env(base).includes("data-rdv3"), "Envoyée sans réponse");
  } finally { PAGE.ecrire("rdv3St", avant); }
  const src = readFileSync(RACINE + "app/creer.js", "utf8");
  for(const t of ['cancelRdv3("r:"+id);', 'cancelRdv3("e:"+id);', 'for(const it of list) cancelRdv3((recues ? "r:" : "e:")+it.id);'])
    assert.ok(src.includes(t), `annulé quand l'invitation est retirée ou n'est plus acceptée : ${t}`);
});
await test("Après le Oui : même case que sur la carte des Reçues ; une réponse changée (créneau, retour en arrière, refus) annule l'ancien rappel", () => {
  assert.ok(PAGE.lire("actionsHTML").toString().includes('(rdv3Cle ? rdv3HTML(rdv3Cle) : "")'));
  const s = PAGE.lire("syncRdv3After").toString();
  assert.ok(s.includes('afterMode==="yes" && !EXAMPLE && !D.vu && !D.rv && recueLien') && s.includes('const cle="r:"+x.id;'), "ni exemple, ni rappel d'agenda, ni version partagée");
  assert.ok(PAGE.lire("noteReponse").toString().includes('cancelRdv3("r:"+x.id)'));
});
await essaiWorker("Ouvrir une invitation n'appelle jamais le service des rappels", async () => {
  const r = reseau(); brancher(r);
  await ouvrirLien(LOCAL + "/#i=" + await L.encodeData(INV()));
  assert.ok(!r.journal.some(q => q.url.includes("/v1/rdv")), "aucune demande à l'ouverture");
});

/* =========================================================
   50. Invitation de groupe : le Worker (blocs chiffrés seulement, clé de gestion, jetons, clôture, limites, expiration, notifications regroupées)
   ========================================================= */
titre("50. Invitation de groupe : le Worker");
const GID = "GGGGGGGGGGGGGGGGGGGGGG", GESTION = "M".repeat(43), JREP = "J".repeat(43);
const RPID = i => String(i).padStart(22, "P");
const BLOB = (c = "B") => c.repeat(300);
const creerGroupe = async (env, extra = {}) => appel(env, "POST", "/v1/groupes", { id: GID, ct: "Q2hpZmZyZQ", gestion: await empreinteDe(GESTION), expire: Date.now() + 90 * 864e5, ...extra });
const repondreGroupe = async (env, rid = RPID(1), blob = BLOB(), ip) => appel(env, "POST", `/v1/groupes/${GID}/reponses`, { rid, blob, edit: await empreinteDe(JREP) }, SITE, ip);
const gerer = (env, action, corps = {}) => appel(env, "POST", `/v1/groupes/${GID}/${action}`, { gestion: GESTION, ...corps });

await essaiWorker("Créer : l'invitation chiffrée (lien court) et le groupe, ni prénom ni contenu lisible ; un an au plus ; identifiant déjà pris refusé", async () => {
  const env = ENV_N();
  const r = await creerGroupe(env, { expire: Date.now() + 500 * 864e5 });
  assert.equal(r.status, 201);
  assert.ok((await r.json()).expire <= Date.now() + WORKER.GROUPE_DUREE_MAX, "un an au plus");
  const g = env.DB.db.prepare("SELECT * FROM groupes").get();
  assert.deepEqual(Object.keys(g).sort(), ["abo", "cree", "etat", "expire", "ferme", "gestion", "id", "notif_der", "notif_n"], "aucune colonne de contenu");
  assert.equal(g.gestion, await empreinteDe(GESTION), "seulement l'empreinte de la clé de gestion");
  assert.equal(env.DB.db.prepare("SELECT ct FROM liens WHERE id = ?").get(GID).ct, "Q2hpZmZyZQ", "invitation = lien court chiffré");
  const l = await appel(env, "GET", `/v1/liens/${GID}`);
  assert.deepEqual(await l.json(), { ct: "Q2hpZmZyZQ" }, "lue par la route des liens courts");
  assert.equal((await creerGroupe(env)).status, 409);
  assert.equal((await creerGroupe(ENV_N(), { expire: Date.now() - 1000 })).status, 400, "échéance passée");
  assert.equal((await creerGroupe(ENV_N(), { nom: "Soirée" })).status, 400, "champ en trop");
});
await essaiWorker("Répondre : bloc chiffré gardé tel quel (2 Ko au plus), empreinte du jeton ; formats refusés ; même identifiant refusé", async () => {
  const env = ENV_N(); await creerGroupe(env);
  assert.equal((await repondreGroupe(env)).status, 201);
  const r = env.DB.db.prepare("SELECT * FROM reponses").get();
  assert.deepEqual(Object.keys(r).sort(), ["blob", "edit", "groupe_id", "id", "maj"]);
  assert.equal(r.blob, BLOB()); assert.equal(r.edit, await empreinteDe(JREP), "seulement l'empreinte du jeton");
  assert.equal((await repondreGroupe(env)).status, 409, "un identifiant de réponse ne sert qu'une fois");
  assert.equal((await repondreGroupe(env, RPID(2), "B".repeat(WORKER.GROUPE_BLOB_MAX + 1))).status, 400, "plus de 2 Ko");
  assert.equal((await repondreGroupe(env, RPID(2), "B".repeat(50))).status, 400, "trop court pour être chiffré");
  assert.equal((await repondreGroupe(env, RPID(2), "B+/=".repeat(60))).status, 400, "pas du base64url");
  assert.equal((await appel(env, "POST", `/v1/groupes/${GID}/reponses`, { rid: RPID(3), blob: BLOB(), edit: await empreinteDe(JREP), prenom: "Sam" })).status, 400, "jamais de prénom en clair");
  assert.equal((await appel(env, "POST", `/v1/groupes/${"X".repeat(22)}/reponses`, { rid: RPID(4), blob: BLOB(), edit: await empreinteDe(JREP) })).status, 404);
  assert.equal(WORKER.GROUPE_BLOB_MAX, 2048);
});
await essaiWorker("Modifier sa réponse : bon jeton seulement (comparaison en temps constant), jamais la réponse d'un autre groupe", async () => {
  const env = ENV_N(); await creerGroupe(env); await repondreGroupe(env);
  const modifier = (jeton, blob = BLOB("C"), gid = GID) => appel(env, "POST", `/v1/groupes/${gid}/reponses/${RPID(1)}/modifier`, { blob, jeton });
  assert.equal((await modifier("K".repeat(43))).status, 403, "mauvais jeton");
  assert.equal(env.DB.db.prepare("SELECT blob FROM reponses").get().blob, BLOB(), "rien n'a changé");
  assert.equal((await modifier(JREP)).status, 200);
  assert.equal(env.DB.db.prepare("SELECT blob FROM reponses").get().blob, BLOB("C"));
  assert.equal(env.DB.db.prepare("SELECT COUNT(*) AS n FROM reponses").get().n, 1, "modifiée, pas ajoutée");
  await appel(env, "POST", "/v1/groupes", { id: "H".repeat(22), ct: "Q2hpZmZyZQ", gestion: await empreinteDe(GESTION), expire: Date.now() + 864e5 });
  assert.equal((await modifier(JREP, BLOB("D"), "H".repeat(22))).status, 404, "la réponse n'appartient pas à ce groupe");
  assert.ok(readFileSync(RACINE + "worker/src/groupes.js", "utf8").includes("egal(await empreinte(x.jeton), r.edit)"));
});
await essaiWorker("Organisateur : lire, clôturer, rouvrir, supprimer une réponse, seulement avec la clé de gestion (dans le corps, jamais dans l'adresse)", async () => {
  const env = ENV_N(); await creerGroupe(env); await repondreGroupe(env); await repondreGroupe(env, RPID(2), BLOB("C"));
  assert.equal((await appel(env, "POST", `/v1/groupes/${GID}/lire`, { gestion: "N".repeat(43) })).status, 403, "mauvaise clé");
  assert.equal((await appel(env, "POST", `/v1/groupes/${GID}/lire`, {})).status, 400);
  const l = await gerer(env, "lire"); assert.equal(l.status, 200);
  const x = await l.json();
  assert.equal(x.ferme, false); assert.deepEqual(x.reponses.map(r => [r.rid, r.blob]).sort(), [[RPID(1), BLOB()], [RPID(2), BLOB("C")]]);
  for(const r of x.reponses) assert.deepEqual(Object.keys(r).sort(), ["blob", "maj", "rid"]);
  // Clôturer : plus de réponse ni de modification, et la personne invitée le voit à l'ouverture
  assert.deepEqual(await (await gerer(env, "cloturer", { ferme: true })).json(), { ferme: true });
  assert.equal((await repondreGroupe(env, RPID(3))).status, 423);
  assert.equal((await appel(env, "POST", `/v1/groupes/${GID}/reponses/${RPID(1)}/modifier`, { blob: BLOB("E"), jeton: JREP })).status, 423);
  assert.deepEqual(await (await appel(env, "GET", `/v1/liens/${GID}`)).json(), { ct: "Q2hpZmZyZQ", ferme: true });
  assert.equal((await (await gerer(env, "lire")).json()).ferme, true);
  assert.equal((await gerer(env, "cloturer", { ferme: "oui" })).status, 400);
  // Rouvrir
  await gerer(env, "cloturer", { ferme: false });
  assert.equal((await repondreGroupe(env, RPID(3))).status, 201, "rouvert");
  // Supprimer une réponse
  assert.equal((await appel(env, "POST", `/v1/groupes/${GID}/reponses/${RPID(2)}/supprimer`, { gestion: "N".repeat(43) })).status, 403);
  assert.equal((await appel(env, "POST", `/v1/groupes/${GID}/reponses/${RPID(2)}/supprimer`, { gestion: GESTION })).status, 200);
  assert.deepEqual((await (await gerer(env, "lire")).json()).reponses.map(r => r.rid).sort(), [RPID(1), RPID(3)]);
  assert.equal((await appel(env, "GET", `/v1/groupes/${GID}/lire`)).status, 405, "aucune lecture par GET (la clé ne passe jamais dans l'adresse)");
});
await essaiWorker(`${WORKER.GROUPE_REP_MAX} réponses au plus par groupe (429 « plein »)`, async () => {
  const env = ENV_N(); await creerGroupe(env);
  const edit = await empreinteDe(JREP), maintenant = Date.now();
  for(let i = 0; i < WORKER.GROUPE_REP_MAX; i++) env.DB.db.prepare("INSERT INTO reponses (id, groupe_id, blob, edit, maj) VALUES (?, ?, ?, ?, ?)").run(RPID(1000 + i), GID, BLOB(), edit, maintenant);
  const r = await repondreGroupe(env, RPID(1));
  assert.equal(r.status, 429); assert.deepEqual(await r.json(), { erreur: "plein" });
  assert.equal(WORKER.GROUPE_REP_MAX, 100);
});
await essaiWorker("Supprimer l'invitation : réponses, contenu chiffré et abonnement effacés ; ensuite « supprimée » partout ; identifiant oublié 30 jours plus tard", async () => {
  const env = ENV_N(); await creerGroupe(env); await repondreGroupe(env);
  await gerer(env, "abo", { abo: { endpoint: ENDPOINT_EX, keys: WP.appareil().keys } });
  assert.equal((await appel(env, "POST", `/v1/groupes/${GID}/supprimer`, { gestion: "N".repeat(43) })).status, 403);
  assert.equal((await gerer(env, "supprimer")).status, 200);
  assert.equal(env.DB.db.prepare("SELECT COUNT(*) AS n FROM reponses").get().n, 0, "réponses effacées");
  assert.deepEqual({ ...env.DB.db.prepare("SELECT ct, etat FROM liens").get() }, { ct: null, etat: "supprime" }, "invitation effacée");
  assert.deepEqual({ ...env.DB.db.prepare("SELECT abo, etat FROM groupes").get() }, { abo: null, etat: "supprime" });
  assert.deepEqual(await (await appel(env, "GET", `/v1/liens/${GID}`)).json(), { raison: "supprime" });
  assert.deepEqual(await (await repondreGroupe(env, RPID(2))).json(), { raison: "supprime" });
  assert.equal((await gerer(env, "lire")).status, 410);
  env.DB.db.prepare("UPDATE groupes SET expire = ?").run(Date.now() - WORKER.GROUPE_GARDE - 60e3);
  await WORKER.default.scheduled({}, env);
  assert.equal(env.DB.db.prepare("SELECT COUNT(*) AS n FROM groupes").get().n, 0, "oublié");
});
await essaiWorker("Expiration : réponses refusées dès l'échéance (410), puis réponses et abonnement effacés par la tâche quotidienne", async () => {
  const env = ENV_N(); await creerGroupe(env); await repondreGroupe(env);
  env.DB.db.prepare("UPDATE groupes SET expire = ?").run(Date.now() - 1000);
  env.DB.db.prepare("UPDATE liens SET expire = ?").run(Date.now() - 1000);
  assert.deepEqual(await (await repondreGroupe(env, RPID(2))).json(), { raison: "expire" });
  assert.equal((await appel(env, "POST", `/v1/groupes/${GID}/reponses/${RPID(1)}/modifier`, { blob: BLOB("C"), jeton: JREP })).status, 410);
  assert.equal((await gerer(env, "lire")).status, 410);
  await passage(env, Date.UTC(2026, 10, 24, 12, 0));
  assert.equal(env.DB.db.prepare("SELECT COUNT(*) AS n FROM reponses").get().n, 1, "pas de nettoyage à midi");
  await passage(env, Date.UTC(2026, 10, 24, 3, 17));
  assert.equal(env.DB.db.prepare("SELECT COUNT(*) AS n FROM reponses").get().n, 0, "réponses effacées");
  assert.equal(env.DB.db.prepare("SELECT etat FROM groupes").get().etat, "expire");
  assert.equal(env.DB.db.prepare("SELECT ct FROM liens").get().ct, null, "invitation effacée");
});
await essaiWorker("Notifications regroupées : rien sans abonnement ; « n » réponses nouvelles ou modifiées en un envoi, au plus un toutes les 15 minutes ; appareil désabonné : effacé", async () => {
  await avecPush(async () => {
    const env = ENV_N(), app = WP.appareil(); await creerGroupe(env);
    await repondreGroupe(env, RPID(1)); await passage(env);
    assert.equal(envois.length, 0, "sans abonnement : rien");
    assert.equal(env.DB.db.prepare("SELECT notif_n FROM groupes").get().notif_n, 0);
    assert.equal((await gerer(env, "abo", { abo: { endpoint: "https://exemple.com/x", keys: app.keys } })).status, 400);
    assert.equal((await gerer(env, "abo", { abo: { endpoint: ENDPOINT_EX, keys: app.keys } })).status, 200);
    assert.ok(!env.DB.db.prepare("SELECT abo FROM groupes").get().abo.includes("fcm.googleapis.com"), "abonnement chiffré");
    await repondreGroupe(env, RPID(2)); await repondreGroupe(env, RPID(3));
    await appel(env, "POST", `/v1/groupes/${GID}/reponses/${RPID(1)}/modifier`, { blob: BLOB("C"), jeton: JREP });
    await passage(env);
    assert.equal(envois.length, 1);
    WP.verifierVapid(envois[0].headers.Authorization, ENDPOINT_EX, VAPID_TEST.pub);
    assert.deepEqual(JSON.parse(WP.dechiffrer(app, envois[0].corps)), { v: 1, k: "grp", i: GID, n: 3 }, "rien que l'identifiant et le nombre");
    await repondreGroupe(env, RPID(4)); await passage(env);
    assert.equal(envois.length, 1, "pas avant 15 minutes");
    env.DB.db.prepare("UPDATE groupes SET notif_der = ?").run(Date.now() - WORKER.GROUPE_NOTIF_ECART - 1000);
    await passage(env);
    assert.equal(envois.length, 2); assert.equal(JSON.parse(WP.dechiffrer(app, envois[1].corps)).n, 1);
    // Appareil désabonné
    codePush = 410; await repondreGroupe(env, RPID(5));
    env.DB.db.prepare("UPDATE groupes SET notif_der = ?").run(Date.now() - WORKER.GROUPE_NOTIF_ECART - 1000);
    await passage(env);
    assert.equal(env.DB.db.prepare("SELECT abo FROM groupes").get().abo, null);
    // Couper les notifications
    await gerer(env, "abo", { abo: { endpoint: ENDPOINT_EX, keys: app.keys } }); await gerer(env, "abo", { abo: null });
    assert.equal(env.DB.db.prepare("SELECT abo FROM groupes").get().abo, null);
    assert.equal(WORKER.GROUPE_NOTIF_ECART, 15 * 60e3);
  });
});
await essaiWorker("Budget partagé : révélations, rappels et groupes, RAPPEL_LOT envois au plus par passage en tout", async () => {
  await avecPush(async () => {
    const env = ENV_N(), app = WP.appareil();
    for(let i = 0; i < WORKER.RAPPEL_LOT; i++){ await programmerRdv(env, app, DID(i), Date.now() + 3600e3); rdvDu(env, DID(i), 1000); }
    await creerGroupe(env); await gerer(env, "abo", { abo: { endpoint: ENDPOINT_EX, keys: app.keys } }); await repondreGroupe(env);
    await passage(env);
    assert.equal(envois.length, WORKER.RAPPEL_LOT, "budget du passage respecté");
    await passage(env);
    assert.equal(envois.length, WORKER.RAPPEL_LOT + 1, "le groupe part au passage suivant");
    assert.equal(JSON.parse(WP.dechiffrer(app, envois.at(-1).corps)).k, "grp");
  });
});
await essaiWorker("Limites par adresse IP, CORS limité au site, routes inconnues", async () => {
  const comptes = new Map(), limiteur = { limit: async ({ key }) => { const n = (comptes.get(key) || 0) + 1; comptes.set(key, n); return { success: n <= 2 }; } };
  const env = ENV_N({ LIMITE_ENVOI: limiteur }); await creerGroupe(env);
  const st = []; for(let i = 0; i < 3; i++) st.push((await repondreGroupe(env, RPID(10 + i))).status);
  assert.deepEqual(st, [201, 201, 429]);
  assert.equal((await appel(ENV_N(), "POST", "/v1/groupes", {}, "https://pirate.example")).status, 403);
  assert.equal((await appel(env, "POST", `/v1/groupes/${GID}/autre`, { gestion: GESTION })).status, 404);
  assert.equal((await appel(env, "POST", `/v1/groupes/${GID}`, { gestion: GESTION })).status, 404);
  const env2 = ENV_N(); await creerGroupe(env2);
  assert.equal((await appel(env2, "POST", `/v1/groupes/${GID}/reponses`, "x".repeat(WORKER.GROUPE_CORPS_MAX + 1))).status, 413);
  const src = readFileSync(RACINE + "worker/src/index.js", "utf8");
  assert.ok(src.includes("await envoyerGroupes(env, maintenant, RAPPEL_LOT - faits - faitsRdv);") && src.includes("await nettoyerGroupes(env, maintenant);"));
});

/* =========================================================
   51. Invitation de groupe : le chiffrement (app/groupe-commun.js)
   ========================================================= */
titre("51. Invitation de groupe : le chiffrement");
const PG = chargerPage({ fichiers: ["scenes", "creer", "groupe-commun"] });
const G = nom => PG.lire(nom);
const GSUB = crypto.subtle, GB64 = b => Buffer.from(b).toString("base64url");
// Chiffrement écrit à part (d'après la description du format), pour vérifier le format et la validation après déchiffrement
async function scellerAPart(gid, rid, contenu, gp){
  const pub = await GSUB.importKey("raw", Buffer.from(gp, "base64url"), { name: "ECDH", namedCurve: "P-256" }, false, []);
  const eph = await GSUB.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const s = await GSUB.deriveBits({ name: "ECDH", public: pub }, eph.privateKey, 256);
  const k = await GSUB.importKey("raw", await GSUB.deriveBits({ name: "HKDF", hash: "SHA-256", salt: new TextEncoder().encode(gid), info: new TextEncoder().encode("ose-reponse") },
    await GSUB.importKey("raw", s, "HKDF", false, ["deriveBits"]), 128), "AES-GCM", false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const c = new Uint8Array(await GSUB.encrypt({ name: "AES-GCM", iv, additionalData: new TextEncoder().encode(gid + "." + rid) }, k, new TextEncoder().encode(contenu)));
  const e = new Uint8Array(await GSUB.exportKey("raw", eph.publicKey));
  return GB64(Buffer.concat([Buffer.from([1]), e, iv, c]));
}
const GID2 = "GGGGGGGGGGGGGGGGGGGGGG", RID_A = "AAAAAAAAAAAAAAAAAAAAAA", RID_B = "BBBBBBBBBBBBBBBBBBBBBB";

await test("Liens : #g=ID.CLÉ (48 caractères) et #ga=ID.CLÉ.D ; tout autre format refusé", () => {
  const lire = G("grpLireHash"), id = "I".repeat(22), key = "K".repeat(22), d = "D".repeat(43);
  const inv = G("grpLienInvite")("https://osedemander.fr/", id, key), orga = G("grpLienOrga")("https://osedemander.fr/", id, key, d);
  assert.equal(inv.slice(inv.indexOf("#")).length, 48, "lien invités aussi court qu'un lien court");
  assert.deepEqual(lire(inv.slice(inv.indexOf("#"))), { mode: "invite", id, key });
  assert.deepEqual(lire(orga.slice(orga.indexOf("#"))), { mode: "orga", id, key, d });
  for(const h of ["#g=" + id, "#g=" + id + "." + key + ".x", "#ga=" + id + "." + key, "#ga=" + id + "." + key + "." + d + "x", "#s=" + id + "." + key, "#i=yAAA", "", "#g=" + id + "." + key + "+"])
    assert.equal(lire(h), null, h);
});
await test("Paire de clés WebCrypto : d (43) et gp (87, point non compressé) ; clé de gestion tirée de d, stable, 43 caractères", async () => {
  const { d, gp } = await G("grpCles")(), autre = await G("grpCles")();
  assert.match(d, /^[A-Za-z0-9_-]{43}$/); assert.match(gp, /^[A-Za-z0-9_-]{87}$/);
  assert.equal(Buffer.from(gp, "base64url")[0], 4);
  const g1 = await G("grpGestion")(d);
  assert.match(g1, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(await G("grpGestion")(d), g1, "toujours la même pour un même d");
  assert.notEqual(await G("grpGestion")(autre.d), g1);
  // Calcul indépendant : HKDF-SHA-256(d, sel vide, « ose-gestion »)
  const ref = GB64(await GSUB.deriveBits({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(0), info: new TextEncoder().encode("ose-gestion") },
    await GSUB.importKey("raw", Buffer.from(d, "base64url"), "HKDF", false, ["deriveBits"]), 256));
  assert.equal(g1, ref);
  assert.notEqual(g1, d, "la clé de gestion n'est pas d");
  await assert.rejects(G("grpGestion")("court"));
  assert.ok(!readFileSync(RACINE + "app/groupe-commun.js", "utf8").match(/BigInt|modPow|\bn\s*\*\*/), "aucun calcul elliptique maison");
});
await test("Aller-retour : une réponse chiffrée vers gp se déchiffre avec la clé rebâtie depuis le lien #ga= (d) ; mauvaise clé, autre place, autre groupe, bloc altéré : refusés", async () => {
  const { d, gp } = await G("grpCles")(), autre = await G("grpCles")();
  const rep = { p: "Sam", r: "o", a: 2, m: "Avec plaisir !" };
  const blob = await G("grpSceller")(GID2, RID_A, rep, gp);
  const priv = await G("grpClePrivee")(d, gp);
  assert.deepEqual(await G("grpOuvrir")(GID2, RID_A, blob, priv), rep);
  assert.equal(await G("grpOuvrir")(GID2, RID_A, blob, await G("grpClePrivee")(autre.d, autre.gp)), null, "mauvaise clé");
  assert.equal(await G("grpOuvrir")(GID2, RID_B, blob, priv), null, "recopiée à une autre place");
  assert.equal(await G("grpOuvrir")("HHHHHHHHHHHHHHHHHHHHHH", RID_A, blob, priv), null, "recopiée dans un autre groupe");
  const b = Buffer.from(blob, "base64url"); b[90] ^= 1;
  assert.equal(await G("grpOuvrir")(GID2, RID_A, GB64(b), priv), null, "bloc altéré");
  assert.equal(await G("grpOuvrir")(GID2, RID_A, "x", priv), null);
  // Format vérifié par un chiffrement écrit à part
  assert.deepEqual(await G("grpOuvrir")(GID2, RID_A, await scellerAPart(GID2, RID_A, JSON.stringify(rep), gp), priv), rep);
  assert.equal(Buffer.from(blob, "base64url")[0], 1, "version 1");
  // Chaque envoi tire une nouvelle clé éphémère : deux fois la même réponse donne deux blocs différents
  assert.notEqual(await G("grpSceller")(GID2, RID_A, rep, gp), blob);
});
await test("Lien organisateur : d qui ne correspond pas à gp, ou mal formé, refusé (« lien organisateur invalide ») ; le bon d est accepté", async () => {
  const { d, gp } = await G("grpCles")(), autre = await G("grpCles")(), verifier = G("grpVerifierOrga");
  const priv = await verifier(GID2, d, gp);
  assert.deepEqual(await G("grpOuvrir")(GID2, RID_A, await G("grpSceller")(GID2, RID_A, { p: "Lou", r: "p", a: 0 }, gp), priv), { p: "Lou", r: "p", a: 0, m: "" });
  for(const mauvais of [autre.d, "A".repeat(43), "court"])
    await assert.rejects(verifier(GID2, mauvais, gp), e => e.kind === "orga-invalide", mauvais.slice(0, 6));
  await assert.rejects(verifier(GID2, d, "x".repeat(87)), e => e.kind === "orga-invalide", "gp invalide");
});
await test("Validation stricte des réponses, à l'envoi et après déchiffrement : prénom obligatoire (Non compris), 40 caractères, Oui/Peut-être/Non, 0 à 5 accompagnants (0 pour un Non), petit mot de 200", async () => {
  const v = G("grpValider");
  assert.deepEqual(v({ p: "  Sam ", r: "n" }), { p: "Sam", r: "n", a: 0, m: "" });
  assert.deepEqual(v({ p: "Zoé", r: "p", a: 5, m: "À bientôt\nbises" }), { p: "Zoé", r: "p", a: 5, m: "À bientôt\nbises" });
  assert.equal(v({ p: "😀".repeat(40), r: "o" }).p.length, 80, "40 caractères (emojis compris)");
  for(const [x, pourquoi] of [[{ r: "o" }, "sans prénom"], [{ p: "  ", r: "n" }, "prénom vide, même pour un Non"], [{ p: "a".repeat(41), r: "o" }, "41 caractères"],
    [{ p: "Sam", r: "x" }, "réponse inconnue"], [{ p: "Sam", r: "o", a: 6 }, "6 accompagnants"], [{ p: "Sam", r: "o", a: -1 }, "négatif"], [{ p: "Sam", r: "o", a: 1.5 }, "pas entier"],
    [{ p: "Sam", r: "n", a: 1 }, "accompagnant avec un Non"], [{ p: "Sam", r: "o", m: "x".repeat(201) }, "petit mot trop long"], [{ p: "Sam", r: "o", lien: "x" }, "champ inconnu"],
    [{ p: "Sa\u0000m", r: "o" }, "caractère de contrôle"], [{ p: 3, r: "o" }, "type"], [[], "tableau"], [null, "vide"]])
    assert.equal(v(x), null, pourquoi);
  // Après déchiffrement : un contenu bien chiffré mais invalide est écarté
  const { d, gp } = await G("grpCles")(), priv = await G("grpClePrivee")(d, gp);
  for(const c of ['{"p":"Sam","r":"o","a":9}', '{"p":"","r":"n"}', '{"p":"Sam","r":"o","x":1}', "pas du JSON", '"Sam"'])
    assert.equal(await G("grpOuvrir")(GID2, RID_A, await scellerAPart(GID2, RID_A, c, gp), priv), null, c);
  await assert.rejects(G("grpSceller")(GID2, RID_A, { p: "", r: "n" }, gp), "rien n'est chiffré sans prénom");
});
await test("Taille : réponse la plus longue sous 2 Ko ; longueur du prénom et du petit mot masquée (contenu complété)", async () => {
  const { gp } = await G("grpCles")(), sc = (rep) => G("grpSceller")(GID2, RID_A, rep, gp);
  const max = await sc({ p: "😀".repeat(40), r: "o", a: 5, m: "\"".repeat(100) + "😀".repeat(100) });
  assert.ok(max.length <= 2048, `${max.length} caractères`);
  assert.equal((await sc({ p: "Al", r: "o" })).length, (await sc({ p: "Maximilienne", r: "n", m: "On sera là" })).length, "même taille");
});
await test("Échéance : dernier créneau + 3 mois ; sans date, 6 mois après la création ; un an au plus", () => {
  const e = G("grpExpire"), now = new Date(2026, 10, 24, 12).getTime();
  const mois = (t, n) => { const x = new Date(t); x.setMonth(x.getMonth() + n); return x.getTime(); };
  assert.equal(e([["2026-12-24", "20:00"], ["2026-12-31", "21:00"]], now), mois(new Date(2026, 11, 31, 21).getTime(), 3), "dernier créneau + 3 mois");
  assert.equal(e([], now), mois(now, 6), "sans date : 6 mois");
  assert.equal(e([["", ""]], now), mois(now, 6));
  assert.equal(e([["2027-11-01", "20:00"]], now), now + 365 * 864e5, "un an au plus");
  assert.equal(e([["2020-01-01", "20:00"]], now), now + 864e5, "date passée : un jour");
});
await test("Résumé : Oui, Peut-être, Non, personnes attendues avec les accompagnants", () => {
  assert.deepEqual(G("grpResume")([{ r: "o", a: 2 }, { r: "o", a: 0 }, { r: "p", a: 1 }, { r: "n", a: 0 }]), { o: 2, p: 1, n: 1, personnes: 4, peutEtre: 2 });
});
await essaiWorker("Avec le service : créer, répondre, modifier (mauvais jeton refusé), lire et déchiffrer, clôturer, supprimer ; ni prénom ni d n'est envoyé", async () => {
  const r = reseau(ENV_N({ ORIGINES: LOCAL })), avant = PG.lire("shortFetch"); PG.ecrire("shortFetch", r.f);
  try{
    const { d, gp } = await G("grpCles")(), code = await L.encodeData(INV());
    const c = await G("grpCreer")(code, d, Date.now() + 90 * 864e5, LOCAL + "/");
    assert.equal(c.etat, "ok");
    assert.ok(c.invite.endsWith(`#g=${c.id}.${c.key}`) && c.orga.endsWith(`#ga=${c.id}.${c.key}.${d}`));
    const priv = await G("grpVerifierOrga")(c.id, d, gp);
    const a = await G("grpRepondre")(c.id, { p: "Sam", r: "o", a: 1, m: "Super" }, gp);
    const b = await G("grpRepondre")(c.id, { p: "Alex", r: "n" }, gp);
    assert.equal(a.etat, "ok"); assert.equal(b.etat, "ok");
    assert.equal((await G("grpRepondre")(c.id, { p: "", r: "n" }, gp)).etat, "contenu", "prénom obligatoire");
    assert.equal((await G("grpModifier")(c.id, a.rid, b.jeton, { p: "Sam", r: "n" }, gp)).etat, "jeton", "jeton d'une autre réponse");
    assert.equal((await G("grpModifier")(c.id, a.rid, a.jeton, { p: "Sam", r: "p", a: 0 }, gp)).etat, "ok");
    let l = await G("grpLire")(c.id, d, priv);
    assert.equal(l.etat, "ok"); assert.equal(l.ignorees, 0);
    assert.deepEqual(l.reponses.map(x => [x.p, x.r, x.a]).sort(), [["Alex", "n", 0], ["Sam", "p", 0]]);
    assert.equal((await G("grpLire")(c.id, (await G("grpCles")()).d, priv)).etat, "jeton", "mauvaise clé de gestion");
    // Ce qui a circulé : jamais un prénom, un petit mot, ni d ; à la création, seulement l'empreinte de la clé de gestion
    const tout = r.journal.map(q => q.body).join("\n");
    for(const s of ["Sam", "Alex", "Super", d]) assert.ok(!tout.includes(s), `envoyé : ${s}`);
    assert.ok(!r.journal[0].body.includes(await G("grpGestion")(d)), "création : empreinte seulement");
    for(const ligne of r.env.DB.db.prepare("SELECT blob FROM reponses").all()) assert.ok(!/Sam|Alex/.test(ligne.blob));
    // Clôturer, rouvrir, supprimer
    assert.equal(await G("grpCloturer")(c.id, d, true), "ok");
    assert.equal((await G("grpRepondre")(c.id, { p: "Lou", r: "o" }, gp)).etat, "ferme");
    assert.equal((await G("grpModifier")(c.id, a.rid, a.jeton, { p: "Sam", r: "o" }, gp)).etat, "ferme");
    assert.equal(await G("grpCloturer")(c.id, d, false), "ok");
    assert.equal(await G("grpSupprimerReponse")(c.id, d, b.rid), "ok");
    assert.equal((await G("grpLire")(c.id, d, priv)).reponses.length, 1);
    assert.equal(await G("grpSupprimer")(c.id, d), "ok");
    assert.equal((await G("grpLire")(c.id, d, priv)).etat, "supprime");
    assert.equal((await G("grpRepondre")(c.id, { p: "Lou", r: "o" }, gp)).etat, "supprime");
    // Une réponse déposée avec une autre clé publique (invitation falsifiée ailleurs) est écartée et comptée
    const c2 = await G("grpCreer")(code, d, Date.now() + 864e5 * 30, LOCAL + "/");
    await G("grpRepondre")(c2.id, { p: "Zoé", r: "o" }, (await G("grpCles")()).gp);
    l = await G("grpLire")(c2.id, d, priv);
    assert.deepEqual([l.reponses.length, l.ignorees], [0, 1]);
  } finally { PG.ecrire("shortFetch", avant); }
});
await test("Fichier à part : chargé à la demande, versionné, précaché par sw.js ; index.html ne fait que le déclarer", () => {
  const f = readFileSync(RACINE + "app/groupe-commun.js", "utf8"), sw = readFileSync(RACINE + "sw.js", "utf8"), html = readFileSync(RACINE + "index.html", "utf8");
  const v = (f.match(/oseLoaded\("groupeCommun", "([0-9a-f]{10})"\)/) || [])[1];
  assert.ok(v && sw.includes(`"./app/groupe-commun.js?v=${v}"`) && html.includes(`groupeCommun:"${v}"`), "même version partout");
  assert.equal(PG.lire("oseUrl")("groupeCommun"), `app/groupe-commun.js?v=${v}`);
  assert.ok(CSP.FICHIERS.some(x => x.chemin === "app/groupe-commun.js"));
  assert.ok(!html.includes("grpSceller") && !html.includes("grpOuvrir"), "le chiffrement des groupes n'est pas dans index.html");
  assert.ok(gzipSync(f).length < 6000, `${gzipSync(f).length} octets compressés`);
});

/* =========================================================
   52. Invitation de groupe : la création (champ gp, « Plusieurs personnes », deux liens, Mes invitations, export et import)
   ========================================================= */
titre("52. Invitation de groupe : la création");
const GP_EX = "BAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
await test("Lien : gp gardé (format compact G et ancien format) ; il impose la réponse par le lien (ni canal, ni coordonnées, ni notification individuelle)", async () => {
  const d = await L.decodeData(await L.encodeData(INV({ gp: GP_EX, c: "wa", ci: "06 00 00 00 01", nz: "QUJDREVGR0hJSktMTU5PUA.ZXhlbXBsZS1kZS1jbGUxMg" })));
  assert.equal(d.gp, GP_EX); assert.equal(d.c, "any"); assert.equal(d.ci, undefined); assert.equal(d.nz, undefined);
  assert.equal(L.sanitize(INV({ gp: "court" })).gp, undefined, "clé mal formée : ignorée");
  assert.equal(L.sanitize(INV({ gp: GP_EX, rv: 1 })).gp, undefined, "jamais dans un rappel d'agenda");
  assert.equal(L.sanitize(INV({ gp: GP_EX, vu: 1 })).gp, undefined, "jamais dans une version partagée");
  assert.ok(L.LINK_KEYS.includes("G") && FIGE.LINK_KEYS.includes("G"));
  const pack = L.packLink(L.sanitize(INV({ gp: GP_EX })));
  assert.equal(pack.G, GP_EX);
  for(const autre of [{ Z: "QUJDREVGR0hJSktMTU5PUA.ZXhlbXBsZS1kZS1jbGUxMg" }, { c: 1, i: "06 00 00 00 01" }, {}]){
    const c = { ...pack, ...autre }; if(!Object.keys(autre).length) c.G = "x";
    assert.throws(() => L.unpackLink(c), JSON.stringify(autre));
  }
  const PP = chargerPage();
  assert.equal(PP.lire("reminderData")({ ...L.sanitize(INV({ gp: GP_EX })) }, 0).gp, undefined, "rappel d'agenda : sans groupe");
  assert.equal(PP.lire("shareData")({ ...L.sanitize(INV({ gp: GP_EX })) }, 0).gp, undefined, "version partagée : sans groupe");
});
await test("Étape 2 : « Une personne » ou « Plusieurs personnes » ; en groupe, « Pour qui ? » (le nom du groupe s'affiche sur l'enveloppe)", () => {
  const P = chargerPage(), S = P.lire("S");
  Object.assign(S, { step: 2, groupe: false, to: "", from: "" }); P.lire("renderCreator")();
  let h = P.zones["#app"].innerHTML;
  assert.ok(h.includes('data-groupe="0" aria-pressed="true">Une personne') && h.includes('data-groupe="1" aria-pressed="false">Plusieurs personnes'));
  assert.ok(h.includes("<span>Son prénom</span>"));
  S.groupe = true; P.lire("renderCreator")(); h = P.zones["#app"].innerHTML;
  assert.ok(h.includes("<span>Pour qui ?</span>") && h.includes('placeholder="Ex. La bande"') && h.includes("chaque personne répondra avec son prénom"));
  assert.ok(!/·e\b|·s\b/.test(h), "pas de point médian");
});
await test("Étape 4 en groupe : ni canal ni partage de la surprise ni notification individuelle ; récapitulatif « Chaque personne répond depuis le lien »", () => {
  const P = chargerPage(), S = P.lire("S");
  Object.assign(S, { step: 4, occ: "soiree", tpl: "soiree", from: "Alex", to: "La bande", groupe: true, link: "", moreOpen: true, open: new Set(["reply"]), date: "2027-02-13", time: "20:00" });
  P.lire("renderCreator")();
  const h = P.zones["#app"].innerHTML;
  assert.ok(h.includes("Chaque personne répond depuis le lien") && h.includes("Les réponses ne se lisent qu'avec ton lien organisateur."));
  assert.ok(!h.includes("Comment veux-tu recevoir la réponse ?") && !h.includes("allowShare") && !h.includes("Me prévenir dès que"));
  assert.ok(h.includes("🔔 Me prévenir des nouvelles réponses"), "notification de groupe à la place (étape 6)");
  assert.deepEqual(principales(h.replace(/<[^>]*class="[^"]*hidden[^"]*"[\s\S]*?<\/div>/g, "")).filter(t => t === "Créer mon lien"), ["Créer mon lien"]);
});
await essaiWorker("Créer en groupe : paire de clés, invitation chiffrée avec la clé publique, lien invités #g= et lien organisateur #ga= ; rangée dans les Envoyées ; rien de lisible en ligne", async () => {
  const stockage = new Map(), P = chargerPage({ fichiers: ["scenes", "creer", "groupe-commun"], stockage });
  const r = reseau(ENV_N({ ORIGINES: LOCAL })); P.ecrire("shortFetch", r.f);
  const S = P.lire("S");
  Object.assign(S, { step: 4, occ: "soiree", tpl: "soiree", theme: "soiree", from: "Alex", to: "La bande", groupe: true, q: "Tu viens à ma soirée ?", date: "2027-02-13", time: "20:00",
    act: { v: "v", x: "Soirée chez Alex", h: "", at: "" }, lieu: { v: "v", x: "Salle de l'Exemple", h: "", at: "" } });
  await P.lire("makeGroupe")();
  assert.match(S.link, /^http:\/\/localhost:8000\/#g=[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{22}$/);
  assert.match(S.orgaLink, /^http:\/\/localhost:8000\/#ga=[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}$/);
  const [, id, key] = S.link.match(/#g=(.{22})\.(.{22})/), d = S.orgaLink.slice(-43);
  assert.ok(S.orgaLink.includes(`#ga=${id}.${key}.`), "même groupe, même clé");
  // En ligne : l'invitation chiffrée (avec la clé publique dedans), l'empreinte de la clé de gestion ; ni prénom ni d
  const q = r.journal.find(x => x.url.endsWith("/v1/groupes"));
  for(const s of ["Alex", "La bande", "Exemple", d, key]) assert.ok(!q.body.includes(s), `envoyé : ${s}`);
  const code = await P.lire("openShort")(id, key, r.env.DB.db.prepare("SELECT ct FROM liens WHERE id = ?").get(id).ct);
  const inv = await L.decodeData(code);
  assert.equal(inv.t, "La bande"); assert.match(inv.gp, /^[A-Za-z0-9_-]{87}$/); assert.equal(inv.c, "any");
  await P.lire("grpVerifierOrga")(id, d, inv.gp); // le lien organisateur lit bien les réponses de ce groupe
  // Échéance : dernier créneau + 3 mois
  const g = r.env.DB.db.prepare("SELECT expire FROM groupes WHERE id = ?").get(id);
  assert.equal(g.expire, P.lire("grpExpire")([["2027-02-13", "20:00"]]));
  // Mes invitations
  const hist = JSON.parse(stockage.get("ose-historique"));
  assert.equal(hist.length, 1);
  assert.deepEqual({ link: hist[0].link, orga: hist[0].orga, to: hist[0].to, occ: hist[0].occ }, { link: S.link, orga: S.orgaLink, to: "La bande", occ: "soiree" });
  for(const k of ["long", "jeton", "nid", "ok"]) assert.equal(hist[0][k], undefined);
  // Service muet : un message clair, pas de lien
  const P2 = chargerPage({ fichiers: ["scenes", "creer", "groupe-commun"] }); P2.ecrire("shortFetch", async () => { throw new TypeError("Failed to fetch"); });
  Object.assign(P2.lire("S"), { ...S, link: "", orgaLink: "" });
  await P2.lire("makeGroupe")();
  assert.equal(P2.lire("S").link, ""); assert.equal(P2.lire("GROUPE_ERREUR")(), "Le service des invitations de groupe ne répond pas. Réessaie dans un instant.");
});
await test("Carte « Ton lien est prêt » en groupe : une seule action principale, le lien organisateur à part avec l'avertissement, pas d'image", () => {
  const P = chargerPage({ share: true }), S = P.lire("S");
  Object.assign(S, { groupe: true, to: "La bande", link: LOCAL + "/#g=" + "A".repeat(22) + "." + "B".repeat(22), orgaLink: "x" });
  const h = P.lire("readyHTML")();
  assert.deepEqual(principales(h), ["Partager le lien"]);
  assert.ok(h.includes("Ton lien organisateur") && h.includes("🔑 Garde ce lien pour toi : il permet de lire les réponses."));
  assert.ok(h.includes("Copier mon lien organisateur") && h.includes("M'envoyer ce lien"));
  assert.ok(h.includes("«&nbsp;La bande, j&#39;ai une question pour vous 💌&nbsp;»"));
  assert.ok(h.includes('id="imgOpen">Partager en image'), "image avec QR code du lien invités");
  assert.ok(!h.includes("#ga="), "le lien organisateur n'est jamais affiché en clair sur la carte");
  const sans = chargerPage(); Object.assign(sans.lire("S"), { groupe: true, to: "La bande", link: "x" });
  assert.deepEqual(principales(sans.lire("readyHTML")()), ["Copier le lien"], "sans partage natif : Copier");
});
await test("Mes invitations : entrée de groupe validée strictement (deux liens du même groupe, rien d'autre) ; pastille « Groupe » ; export et import", async () => {
  const P = chargerPage(), v = P.lire("validEntry");
  const id = "I".repeat(22), key = "K".repeat(22), d = "D".repeat(43), base = "http://localhost:8000/";
  const e = { id: "abc123def", from: "Alex", to: "La bande", occ: "soiree", when: [["2027-02-13", "20:00"]], link: base + `#g=${id}.${key}`, orga: base + `#ga=${id}.${key}.${d}`, created: new Date().toISOString() };
  assert.ok(v(e));
  assert.ok(!v({ ...e, orga: base + `#ga=${"J".repeat(22)}.${key}.${d}` }), "lien organisateur d'un autre groupe");
  assert.ok(!v({ ...e, orga: base + `#ga=${id}.${"L".repeat(22)}.${d}` }), "autre clé");
  assert.ok(!v({ ...e, orga: "https://exemple.com/#ga=" + `${id}.${key}.${d}` }), "autre site");
  assert.ok(!v({ ...e, orga: undefined }), "lien organisateur manquant");
  assert.ok(!v({ ...e, link: base + "#s=" + id + "." + key }), "pas un lien de groupe");
  for(const k of ["nid", "ok", "jeton", "long"]) assert.ok(!v({ ...e, [k]: k === "ok" ? new Date().toISOString() : "x".repeat(k === "jeton" ? 43 : 22) }), `champ ${k}`);
  const carte = P.lire("histCardEnv")(e);
  assert.ok(carte.includes('<span class="tag-groupe">Groupe</span>') && carte.includes('data-act="orga"'));
  assert.equal((carte.match(/class="btn sm primary"/g) || []).length, 1, "une seule action principale");
  assert.ok(carte.includes('class="btn sm primary" data-act="voir">Voir les réponses'));
  for(const non of ['data-act="ok"', 'data-act="cal"', 'data-act="dup"', 'data-act="unpub"', "hist-rebours"]) assert.ok(!carte.includes(non), non);
  // Export puis import sur un autre appareil : l'entrée de groupe revient telle quelle, clé comprise
  const stockage = new Map([["ose-historique", JSON.stringify([e])]]), A = chargerPage({ stockage });
  const items = A.lire("loadHistory")();
  assert.equal(items.length, 1);
  const fichier = JSON.stringify({ app: "ose-demander", version: 2, exported: new Date().toISOString(), items, recues: [] });
  const stockage2 = new Map(), B = chargerPage({ stockage: stockage2 });
  await B.lire("importHistory")({ size: fichier.length, text: async () => fichier });
  const apres = JSON.parse(stockage2.get("ose-historique"));
  assert.equal(apres.length, 1); assert.equal(apres[0].orga, e.orga); assert.equal(apres[0].link, e.link);
  const faux = JSON.stringify({ app: "ose-demander", version: 2, items: [{ ...e, orga: base + `#ga=${"J".repeat(22)}.${key}.${d}` }], recues: [] }), stockage3 = new Map();
  await chargerPage({ stockage: stockage3 }).lire("importHistory")({ size: faux.length, text: async () => faux });
  assert.equal(stockage3.get("ose-historique"), undefined, "entrée incohérente refusée à l'import");
});

/* =========================================================
   53. Invitation de groupe : la personne invitée (lien #g=, formulaire, envoi, modification, messages, Reçues)
   ========================================================= */
titre("53. Invitation de groupe : la personne invitée");
const FICH_GRP = ["scenes", "creer", "groupe-commun", "groupe-invite"];
// Un groupe créé pour de bon auprès du Worker du banc : {r, id, key, d, gp, lien}
async function groupeDeTest(extra = {}){
  const r = reseau(ENV_N({ ORIGINES: LOCAL })), P = chargerPage({ fichiers: FICH_GRP }); P.ecrire("shortFetch", r.f);
  const { d, gp } = await P.lire("grpCles")(), code = await L.encodeData(INV({ gp, t: "La bande", ...extra }));
  const c = await P.lire("grpCreer")(code, d, Date.now() + 60 * 864e5, LOCAL + "/");
  return { r, id: c.id, key: c.key, d, gp, lien: c.invite };
}
// Ouvre un lien dans une page neuve (stockage local fourni), branchée sur le même Worker
async function ouvrirGroupe(g, lien = g.lien, stockage = new Map()){
  const P = chargerPage({ fichiers: FICH_GRP, stockage }); P.ecrire("shortFetch", g.r.f);
  P.location.hash = lien.slice(lien.indexOf("#")); await P.lire("route")();
  return P;
}
await essaiWorker("Ouvrir #g= : l'invitation habituelle (enveloppe), en mode groupe ; rangée dans les Reçues avec son lien de groupe ; aucune demande en dehors de la lecture", async () => {
  const g = await groupeDeTest(), stockage = new Map(), avant = g.r.journal.length;
  const P = await ouvrirGroupe(g, g.lien, stockage);
  assert.ok(P.zones["#app"].innerHTML.includes('class="envelope'), "même enveloppe animée");
  assert.deepEqual(P.lire("GRP"), { id: g.id, key: g.key, ferme: false });
  assert.equal(P.lire("D").gp, g.gp);
  const r = JSON.parse(stockage.get("ose-recues"));
  assert.equal(r.length, 1); assert.ok(r[0].link.endsWith(`#g=${g.id}.${g.key}`), "lien de groupe gardé tel quel");
  assert.deepEqual(g.r.journal.slice(avant).map(q => q.url.replace(/^.*\/v1\//, "")), [`liens/${g.id}`], "une seule demande : lire l'invitation");
});
await essaiWorker("Le même contenu ouvert par #s= reste une invitation ordinaire ; un #g= sans clé publique est refusé", async () => {
  const g = await groupeDeTest();
  const P = await ouvrirGroupe(g, LOCAL + `/#s=${g.id}.${g.key}`);
  assert.equal(P.lire("GRP"), null); assert.equal(P.lire("D").gp, undefined, "clé publique retirée hors #g=");
  // Un lien court ordinaire (sans gp) ouvert comme un groupe
  const sh = await P.lire("createShort")(await CODE_EX(), LOCAL + "/");
  const id = sh.link.match(/#s=(.{22})\.(.{22})/);
  const Q = await ouvrirGroupe(g, LOCAL + `/#g=${id[1]}.${id[2]}`);
  assert.equal(Q.lire("GRP"), null);
  assert.ok(/Ce lien est incomplet/.test(Q.zones["#app"].innerHTML), "lien refusé, message d'erreur");
});
await essaiWorker("Oui : le formulaire (prénom, Oui / Peut-être / Non, personnes avec toi, petit mot), une seule action principale ; vrai refus : Non choisi, sans personnes", async () => {
  const g = await groupeDeTest(), P = await ouvrirGroupe(g);
  P.lire("renderInvite")(); P.lire("sayYes")(); await new Promise(r => setTimeout(r, 0)); await P.lire("groupeForm")("o");
  let h = P.zones["#main"].innerHTML;
  assert.ok(h.includes("C&#39;est un oui !") && h.includes("Ton prénom") && h.includes('autocomplete="given-name"'));
  assert.ok(h.includes('data-grp-r="o" aria-pressed="true">Oui') && h.includes('data-grp-r="p" aria-pressed="false">Peut-être') && h.includes('data-grp-r="n" aria-pressed="false">Non'));
  assert.ok(h.includes("Combien de personnes viennent avec toi ?") && h.includes(">Aucune</option>") && h.includes('<option value="5"'));
  assert.ok(h.includes("Un petit mot (facultatif)") && h.includes('maxlength="200"') && h.includes('maxlength="40"'));
  assert.deepEqual(principales(h), ["Envoyer ma réponse"]);
  assert.ok(h.includes("<strong>Dernière étape :</strong> envoie ta réponse à Alex."));
  assert.ok(h.includes("Seule la personne qui organise pourra lire ta réponse"));
  assert.ok(!h.includes('id="reply"') && !h.includes("Copier ma réponse"), "pas d'envoi par message pour un groupe");
  await P.lire("groupeForm")("n"); h = P.zones["#main"].innerHTML;
  assert.ok(h.includes("Répondre non") && h.includes('data-grp-r="n" aria-pressed="true"') && /grp-avec hidden/.test(h));
  assert.ok(h.includes("Finalement, je reviens en arrière"));
  assert.equal(JSON.parse(P.stockage.get("ose-recues"))[0].rep, undefined, "rien n'est noté avant l'envoi");
});
await essaiWorker("Envoyer puis modifier depuis le même appareil : une seule réponse en ligne, lisible par l'organisateur ; Reçues : Acceptée, puis Peut-être", async () => {
  const g = await groupeDeTest(), P = await ouvrirGroupe(g), env = P.lire("grpEnvoyer");
  assert.deepEqual(await env({ p: "", r: "o" }), { etat: "contenu" }, "prénom obligatoire");
  let x = await env({ p: "Sam", r: "o", a: 2, m: "Avec plaisir" });
  assert.equal(x.etat, "ok");
  const lire = async () => (await P.lire("grpLire")(g.id, g.d, await P.lire("grpClePrivee")(g.d, g.gp))).reponses.map(r => [r.p, r.r, r.a, r.m]);
  assert.deepEqual(await lire(), [["Sam", "o", 2, "Avec plaisir"]]);
  let recue = JSON.parse(P.stockage.get("ose-recues"))[0];
  assert.deepEqual([recue.gr, recue.rep, recue.repSlot, !!recue.ag], ["o", "o", 0, true], "Acceptée, avec l'agenda");
  assert.ok(P.lire("validRecue")(recue));
  const garde = JSON.parse(P.stockage.get("ose-groupe-rep"))[g.id];
  assert.match(garde.rid, /^[A-Za-z0-9_-]{22}$/); assert.match(garde.jeton, /^[A-Za-z0-9_-]{43}$/);
  x = await env({ p: "Sam", r: "p", a: 1, m: "" });
  assert.equal(x.etat, "ok");
  assert.deepEqual(await lire(), [["Sam", "p", 1, ""]], "modifiée, jamais en double");
  assert.equal(g.r.env.DB.db.prepare("SELECT COUNT(*) AS n FROM reponses").get().n, 1);
  recue = JSON.parse(P.stockage.get("ose-recues"))[0];
  assert.deepEqual([recue.gr, recue.rep], ["p", undefined]);
  assert.ok(P.lire("validRecue")(recue)); assert.ok(P.lire("statutRecue")(recue).includes("Peut-être"));
  // Rouvrir le lien sur le même appareil : le formulaire est prérempli, « Modifier ma réponse »
  const Q = await ouvrirGroupe(g, g.lien, P.stockage);
  await Q.lire("groupeForm")("o");
  const h = Q.zones["#main"].innerHTML;
  assert.ok(h.includes('value="Sam"') && h.includes('data-grp-r="p" aria-pressed="true"') && h.includes('<option value="1" selected>'));
  assert.deepEqual(principales(h), ["Modifier ma réponse"]);
  // Écran après l'envoi
  Q.lire("renderGroupeEnvoye")({ p: "Sam", r: "o", a: 2, m: "" });
  assert.ok(Q.zones["#main"].innerHTML.includes("Alex a bien reçu ta réponse : oui, avec 2 personnes."));
});
await essaiWorker("Messages : réponses clôturées (dès l'ouverture), réponse retirée par l'organisateur, invitation supprimée, groupe complet, service muet", async () => {
  const g = await groupeDeTest(), P = await ouvrirGroupe(g), env = P.lire("grpEnvoyer"), T = P.lire("GRP_TEXTES");
  await env({ p: "Sam", r: "o" });
  const rid = JSON.parse(P.stockage.get("ose-groupe-rep"))[g.id].rid;
  // Retirée par l'organisateur : l'appareil l'oublie, la suivante est une nouvelle réponse
  await P.lire("grpSupprimerReponse")(g.id, g.d, rid);
  assert.deepEqual(await env({ p: "Sam", r: "n" }), { etat: "retiree" });
  assert.equal(JSON.parse(P.stockage.get("ose-groupe-rep"))[g.id], undefined);
  assert.equal((await env({ p: "Sam", r: "n" })).etat, "ok");
  // Clôturées : à l'ouverture, pas de formulaire pour une première réponse
  await P.lire("grpCloturer")(g.id, g.d, true);
  const Q = await ouvrirGroupe(g);
  assert.equal(Q.lire("GRP").ferme, true, "le lien court signale la clôture");
  await Q.lire("groupeForm")("o");
  assert.ok(Q.zones["#main"].innerHTML.includes("Les réponses sont closes : Alex ne prend plus de réponses pour cette invitation.") && !Q.zones["#main"].innerHTML.includes("grpEnvoyer"));
  assert.equal((await env({ p: "Sam", r: "o" })).etat, "ferme", "modification refusée aussi");
  await P.lire("grpCloturer")(g.id, g.d, false);
  // Supprimée, complète, service muet : messages prévus
  await P.lire("grpSupprimer")(g.id, g.d);
  assert.equal((await env({ p: "Sam", r: "o" })).etat, "supprime");
  for(const k of ["ferme", "expire", "supprime", "plein", "limite", "reseau", "retiree"]) assert.ok(T["grp.err." + k], k);
  assert.equal(P.lire("grpT")("grp.err.plein"), "Cette invitation a déjà reçu 100 réponses : il n'est plus possible d'en ajouter.");
  const R = chargerPage({ fichiers: FICH_GRP }); R.ecrire("shortFetch", async () => { throw new TypeError("Failed to fetch"); });
  R.ecrire("GRP", { id: g.id, key: g.key, ferme: false }); R.ecrire("D", L.sanitize(INV({ gp: g.gp })));
  assert.equal((await R.lire("grpEnvoyer")({ p: "Sam", r: "o" })).etat, "reseau");
});
await test("Reçues : réponse de groupe validée strictement, gardée à l'import ; création en groupe : un seul créneau", async () => {
  const P = chargerPage(), v = P.lire("validRecue"), base = LOCAL + "/", id = "I".repeat(22), key = "K".repeat(22);
  const e = { id: "abc123def", from: "Alex", to: "La bande", occ: "soiree", when: [["2027-02-13", "20:00"]], link: base + `#g=${id}.${key}`, created: new Date().toISOString() };
  assert.ok(v(e)); assert.ok(v({ ...e, gr: "p" }));
  assert.ok(v({ ...e, gr: "o", rep: "o", repAt: new Date().toISOString(), repSlot: 0, ag: { t: "Soirée avec Alex", l: "", e: "" } }));
  assert.ok(!v({ ...e, gr: "x" }), "réponse inconnue");
  assert.ok(!v({ ...e, gr: "p", rep: "o", repAt: new Date().toISOString(), ag: { t: "x", l: "", e: "" } }), "Peut-être n'est pas Acceptée");
  assert.ok(!v({ ...e, link: base + "#s=" + id + "." + key, gr: "p" }), "gr seulement pour un groupe");
  const f = JSON.stringify({ app: "ose-demander", version: 2, items: [], recues: [{ ...e, gr: "p" }] }), st = new Map();
  await chargerPage({ stockage: st }).lire("importHistory")({ size: f.length, text: async () => f });
  assert.equal(JSON.parse(st.get("ose-recues"))[0].gr, "p", "lien de groupe gardé tel quel à l'import");
  const C = chargerPage(), S = C.lire("S");
  Object.assign(S, { step: 3, groupe: true, choose: true, mode: "one" }); C.lire("renderCreator")();
  assert.ok(!C.zones["#app"].innerHTML.includes('id="choose"') && S.choose === false, "pas de choix de créneau pour un groupe");
});
await test("Fichier à part : chargé au Oui (préparé à l'ouverture), versionné, précaché ; textes regroupés, neutres", () => {
  const f = readFileSync(RACINE + "app/groupe-invite.js", "utf8"), sw = readFileSync(RACINE + "sw.js", "utf8"), html = readFileSync(RACINE + "index.html", "utf8");
  const v = (f.match(/oseLoaded\("groupeInvite", "([0-9a-f]{10})"\)/) || [])[1];
  assert.ok(v && sw.includes(`"./app/groupe-invite.js?v=${v}"`) && html.includes(`groupeInvite:"${v}"`));
  assert.ok(CSP.FICHIERS.some(x => x.chemin === "app/groupe-invite.js"));
  const textes = f.slice(f.indexOf("const GRP_TEXTES"), f.indexOf("};", f.indexOf("const GRP_TEXTES")));
  assert.ok(/"grp\.[a-z.0-9]+": "/.test(textes));
  assert.ok(!/·e\b|accompagné|seul\b|prévenu/.test(textes), "textes neutres");
  assert.ok(gzipSync(f).length < 5000, `${gzipSync(f).length} octets compressés`);
});

/* =========================================================
   54. Invitation de groupe : le tableau de bord de l'organisateur (#ga=, #groupe=, compteurs, liste, résumé)
   ========================================================= */
titre("54. Invitation de groupe : le tableau de bord");
const FICH_ORGA = ["scenes", "creer", "groupe-commun", "groupe-orga"];
async function tableauDeTest(g, arg, stockage = new Map()){
  const P = chargerPage({ fichiers: FICH_ORGA, stockage }); P.ecrire("shortFetch", g.r.f);
  await P.lire("renderTableau")(arg);
  return P;
}
async function repondreA(g, reps){
  const P = chargerPage({ fichiers: ["scenes", "creer", "groupe-commun"] }); P.ecrire("shortFetch", g.r.f);
  for(const rep of reps) assert.equal((await P.lire("grpRepondre")(g.id, rep, g.gp)).etat, "ok");
}
await essaiWorker("Lien organisateur sur un autre appareil : réponses déchiffrées, compteurs, personnes attendues ; l'invitation rejoint les Envoyées ; la clé quitte l'adresse", async () => {
  const g = await groupeDeTest();
  await repondreA(g, [{ p: "Sam", r: "o", a: 2, m: "Avec plaisir" }, { p: "Lou", r: "p", a: 1 }, { p: "Zoé", r: "o" }, { p: "Max", r: "n" }]);
  const stockage = new Map(), P = await tableauDeTest(g, { id: g.id, key: g.key, d: g.d }, stockage);
  const h = P.zones["#app"].innerHTML;
  assert.ok(h.includes("Les réponses") && h.includes("Pour La bande, de Alex"));
  assert.ok(/grp-cpt-o"><b>2<\/b>/.test(h) && /grp-cpt-p"><b>1<\/b>/.test(h) && /grp-cpt-n"><b>1<\/b>/.test(h), "2 oui, 1 peut-être, 1 non");
  assert.ok(h.includes("4 personnes attendues, accompagnants compris.") && h.includes("Et 2 peut-être."), "Oui avec accompagnants : 3 + 1");
  for(const t of ["<b>Sam</b>", "avec 2 personnes", "Avec plaisir", "<b>Lou</b>", "avec 1 personne<", "<b>Zoé</b>", "<b>Max</b>"]) assert.ok(h.includes(t), t);
  assert.ok(h.indexOf("<b>Sam</b>") < h.indexOf("<b>Lou</b>") && h.indexOf("<b>Lou</b>") < h.indexOf("<b>Max</b>"), "Oui, puis Peut-être, puis Non");
  assert.equal((h.match(/class="btn sm primary"/g) || []).length, 1); assert.ok(h.includes('id="orgaMaj">Actualiser'));
  for(const t of ["Copier le lien du groupe", "Clôturer les réponses", "Supprimer l&#39;invitation", 'data-suppr="']) assert.ok(h.includes(t), t);
  assert.ok(h.includes("Réponses ouvertes"));
  const hist = JSON.parse(stockage.get("ose-historique"));
  assert.equal(hist.length, 1, "ajoutée aux Envoyées de cet appareil");
  assert.ok(hist[0].orga.endsWith(`#ga=${g.id}.${g.key}.${g.d}`));
  assert.deepEqual(hist[0].grs, { o: 2, p: 1, n: 1, pers: 4 }, "résumé gardé (des nombres seulement)");
  assert.ok(!P.location.hash.includes(g.d), "la clé privée ne reste pas dans l'adresse");
  assert.ok(P.lire("renderTableau").toString().includes('history.replaceState(history.state, "", location.pathname+"#groupe="+id)'));
  // Rouvert par #groupe=ID : relu dans « Mes invitations »
  const Q = await tableauDeTest(g, { id: g.id }, stockage);
  assert.ok(/grp-cpt-o"><b>2<\/b>/.test(Q.zones["#app"].innerHTML));
  // Carte des Envoyées : le résumé et « Voir les réponses »
  const carte = Q.lire("histCardEnv")(hist[0]);
  assert.ok(carte.includes("2 oui, 1 peut-être, 1 non") && carte.includes('class="btn sm primary" data-act="voir">Voir les réponses'));
});
await essaiWorker("Lien organisateur invalide (clé d'un autre groupe) : message clair, rien n'est ajouté ; #groupe= inconnu sur cet appareil ; invitation supprimée", async () => {
  const g = await groupeDeTest(), autre = await chargerPage({ fichiers: FICH_ORGA }).lire("grpCles")();
  const stockage = new Map(), P = await tableauDeTest(g, { id: g.id, key: g.key, d: autre.d }, stockage);
  assert.ok(P.zones["#app"].innerHTML.includes("Lien organisateur invalide") && P.zones["#app"].innerHTML.includes("Ce lien ne permet pas de lire les réponses de cette invitation."));
  assert.equal(stockage.get("ose-historique"), undefined, "rien n'est ajouté");
  const Q = await tableauDeTest(g, { id: g.id });
  assert.ok(Q.zones["#app"].innerHTML.includes("n&#39;est pas dans « Mes invitations » sur cet appareil"));
  const R0 = chargerPage({ fichiers: FICH_ORGA }); R0.ecrire("shortFetch", g.r.f); await R0.lire("grpSupprimer")(g.id, g.d);
  const R = await tableauDeTest(g, { id: g.id, key: g.key, d: g.d });
  assert.ok(R.zones["#app"].innerHTML.includes("Cette invitation a été supprimée : ses réponses ont été effacées."));
});
await essaiWorker("Réponses closes, liste vide, réponse illisible écartée et comptée", async () => {
  const g = await groupeDeTest();
  const P0 = chargerPage({ fichiers: FICH_ORGA }); P0.ecrire("shortFetch", g.r.f);
  let P = await tableauDeTest(g, { id: g.id, key: g.key, d: g.d });
  assert.ok(P.zones["#app"].innerHTML.includes("Aucune réponse pour l&#39;instant."));
  await P0.lire("grpCloturer")(g.id, g.d, true);
  // Une réponse chiffrée vers une autre clé publique (illisible pour cet organisateur)
  g.r.env.DB.db.prepare("INSERT INTO reponses (id, groupe_id, blob, edit, maj) VALUES (?, ?, ?, ?, ?)").run("X".repeat(22), g.id,
    await P0.lire("grpSceller")(g.id, "X".repeat(22), { p: "Intrus", r: "o" }, (await P0.lire("grpCles")()).gp), "E".repeat(43), Date.now());
  P = await tableauDeTest(g, { id: g.id, key: g.key, d: g.d });
  const h = P.zones["#app"].innerHTML;
  assert.ok(h.includes("Réponses closes") && h.includes('id="orgaClos">Rouvrir les réponses'));
  assert.ok(h.includes("1 réponse illisible écartée.") && !h.includes("Intrus"));
});
await test("Envoyées : résumé validé strictement (des nombres, 100 réponses au plus)", () => {
  const P = chargerPage(), v = P.lire("validEntry"), base = LOCAL + "/", id = "I".repeat(22), key = "K".repeat(22);
  const e = { id: "abc123def", from: "Alex", to: "La bande", occ: "soiree", when: [["2027-02-13", "20:00"]], link: base + `#g=${id}.${key}`, orga: base + `#ga=${id}.${key}.${"D".repeat(43)}`, created: new Date().toISOString() };
  assert.ok(v({ ...e, grs: { o: 8, p: 3, n: 2, pers: 14 } }));
  for(const grs of [{ o: 1, p: 0, n: 0 }, { o: 1, p: 0, n: 0, pers: 1, x: 1 }, { o: -1, p: 0, n: 0, pers: 0 }, { o: 90, p: 10, n: 1, pers: 1 }, { o: "1", p: 0, n: 0, pers: 1 }, [1]])
    assert.ok(!v({ ...e, grs }), JSON.stringify(grs));
  assert.ok(!v({ ...e, link: base + "#s=" + id + "." + key, orga: undefined, grs: { o: 1, p: 0, n: 0, pers: 1 } }), "résumé seulement pour un groupe");
});
await test("Fichier à part : chargé pour #ga= et #groupe=, versionné, précaché ; textes regroupés ; route", () => {
  const f = readFileSync(RACINE + "app/groupe-orga.js", "utf8"), sw = readFileSync(RACINE + "sw.js", "utf8"), html = readFileSync(RACINE + "index.html", "utf8");
  const v = (f.match(/oseLoaded\("groupeOrga", "([0-9a-f]{10})"\)/) || [])[1];
  assert.ok(v && sw.includes(`"./app/groupe-orga.js?v=${v}"`) && html.includes(`groupeOrga:"${v}"`));
  assert.ok(CSP.FICHIERS.some(x => x.chemin === "app/groupe-orga.js"));
  assert.ok(html.includes('renderTableau(mga ? {id:mga[1], key:mga[2], d:mga[3]} : {id:mgt[1]})'));
  assert.ok(/"orga\.[a-z.]+": "/.test(f.slice(f.indexOf("const ORGA_TEXTES"), f.indexOf("};", f.indexOf("const ORGA_TEXTES")))));
  assert.ok(gzipSync(f).length < 6000, `${gzipSync(f).length} octets compressés`);
  assert.ok(!html.includes("renderTableau(") || html.indexOf("renderTableau(") > html.indexOf("CRÉATEUR"), "le tableau de bord n'est pas dans la partie de la personne invitée");
});

/* =========================================================
   55. Invitation de groupe : notifications des nouvelles réponses (abonnement avec la clé de gestion, texte composé sur l'appareil)
   ========================================================= */
titre("55. Invitation de groupe : notifications");
// Page de l'organisateur avec un IndexedDB simulé et un abonnement Web Push de test
function pageNotif(g, app, stockage = new Map()){
  const P = chargerPage({ fichiers: ["scenes", "creer", "groupe-commun", "groupe-orga"], stockage }), local = new Map();
  P.ecrire("shortFetch", g.r.f);
  P.ecrire("notifStore", async (store, mode, fn) => { if(store !== "groupes") return undefined;
    const st = { put: x => local.set(x.id, x), get: id => ({ result: local.get(id) }), delete: id => local.delete(id), getAll: () => ({ result: [...local.values()] }) }; const q = fn(st); return q && q.result; });
  P.ecrire("pushAbo", async () => ({ endpoint: ENDPOINT_EX, keys: app.keys }));
  return { P, local };
}
await essaiWorker("Activer : l'abonnement part au service avec la clé de gestion ; la question et le nom du groupe restent sur l'appareil ; une réponse = une notification « grp » avec le nombre", async () => {
  await avecPush(async () => {
    const g = await groupeDeTest({ q: "Tu viens à ma soirée ?" }), app = WP.appareil(), { P, local } = pageNotif(g, app);
    const avant = g.r.journal.length;
    assert.equal(await P.lire("grpNotifActiver")(g.id, g.d, { q: "Tu viens à ma soirée ?", t: "La bande" }), "ok");
    const q = g.r.journal.slice(avant).find(x => x.url.endsWith(`/v1/groupes/${g.id}/abo`));
    assert.ok(q, "une demande vers /abo");
    for(const s of ["soirée", "La bande", g.d]) assert.ok(!q.body.includes(s), `envoyé : ${s}`);
    assert.deepEqual(local.get(g.id), { id: g.id, q: "Tu viens à ma soirée ?", t: "La bande" }, "rangé sur l'appareil");
    assert.equal(await P.lire("grpNotifActive")(g.id), true);
    const ligne = g.r.env.DB.db.prepare("SELECT abo FROM groupes WHERE id = ?").get(g.id);
    assert.ok(ligne.abo && !ligne.abo.includes("fcm.googleapis.com"), "abonnement chiffré au repos");
    // Deux réponses, un passage de la tâche planifiée : une seule notification, avec le nombre
    await repondreA(g, [{ p: "Sam", r: "o" }, { p: "Lou", r: "n" }]);
    await WORKER.default.scheduled({ scheduledTime: Date.now() }, g.r.env);
    assert.equal(envois.length, 1);
    assert.deepEqual(JSON.parse(WP.dechiffrer(app, envois[0].corps)), { v: 1, k: "grp", i: g.id, n: 2 }, "rien que l'identifiant et le nombre");
    // Couper : abonnement effacé en ligne et sur l'appareil
    assert.equal(await P.lire("grpNotifCouper")(g.id, g.d), "ok");
    assert.equal(g.r.env.DB.db.prepare("SELECT abo FROM groupes WHERE id = ?").get(g.id).abo, null);
    assert.equal(local.size, 0); assert.equal(await P.lire("grpNotifActive")(g.id), false);
    await repondreA(g, [{ p: "Zoé", r: "o" }]);
    g.r.env.DB.db.prepare("UPDATE groupes SET notif_der = ?").run(Date.now() - 16 * 60e3);
    await WORKER.default.scheduled({ scheduledTime: Date.now() }, g.r.env);
    assert.equal(envois.length, 1, "plus rien après avoir coupé");
  });
});
await test("sw.js : « 3 nouvelles réponses à « … » », « Pour {groupe}. Touche pour les voir. » ; générique sans données ; ouvre les réponses ; aucune requête", () => {
  const sw = readFileSync(RACINE + "sw.js", "utf8");
  const bloc = sw.slice(sw.indexOf("function grpTexte"), sw.indexOf("async function onGroupe"));
  const t = new Function(TX_SW + bloc + "\nreturn grpTexte;")(), x = { q: "Tu viens à ma soirée ?", t: "La bande" };
  assert.deepEqual(t(x, 3), { title: "3 nouvelles réponses à « Tu viens à ma soirée ? »", body: "Pour La bande. Touche pour les voir." });
  assert.equal(t(x, 1).title, "Nouvelle réponse à « Tu viens à ma soirée ? »");
  assert.equal(t(x, "9").title, "Nouvelle réponse à « Tu viens à ma soirée ? »", "nombre invalide : ignoré");
  assert.deepEqual(t(null, 2), { title: "2 nouvelles réponses à ton invitation", body: "Touche pour les voir dans « Mes invitations »." });
  const on = sw.slice(sw.indexOf("async function onGroupe"), sw.indexOf("async function onPush"));
  assert.ok(!/\bfetch\(/.test(bloc + on), "aucune requête");
  assert.ok(on.includes('tag: "grp-" + id') && on.includes('url: x ? "./#groupe=" + id : "./#mes-invitations"'));
  assert.ok(sw.includes('if (m && m.k === "grp") return onGroupe(String(m.i || ""), m.n);'));
});
await essaiWorker("Création : la case « Me prévenir des nouvelles réponses » ; autorisation demandée pendant le toucher, avant toute attente ; l'abonnement suit la création", async () => {
  await avecPush(async () => {
    const C = chargerPage(), S = C.lire("S");
    globalThis.Notification = { permission: "default", requestPermission: async () => "granted" };
    C.ecrire("notifSupport", () => "ok");
    Object.assign(S, { groupe: true, to: "La bande", link: "", notif: true });
    const h = C.lire("notifHTML")();
    assert.ok(h.includes("🔔 Me prévenir des nouvelles réponses") && h.includes("Au plus une notification toutes les 15 minutes"));
    C.ecrire("notifSupport", () => "non"); S.notif = undefined;
    assert.ok(C.lire("notifHTML")().includes("ouvre « Mes invitations » pour voir les réponses") && /disabled/.test(C.lire("notifHTML")()));
    const src = C.lire("makeGroupe").toString();
    assert.ok(src.indexOf("Notification.requestPermission()") < src.indexOf("await "), "autorisation avant toute attente (Safari)");
    // Création réelle avec notification
    const r = reseau(ENV_N({ ORIGINES: LOCAL })), app = WP.appareil(), stockage = new Map();
    const { P, local } = pageNotif({ r }, app, stockage);
    P.ecrire("notifSupport", () => "ok"); globalThis.Notification = { permission: "granted" };
    Object.assign(P.lire("S"), { step: 4, occ: "soiree", tpl: "soiree", theme: "soiree", from: "Alex", to: "La bande", groupe: true, notif: true, q: "Tu viens à ma soirée ?",
      date: "2027-02-13", time: "20:00", act: { v: "v", x: "Soirée", h: "", at: "" }, lieu: { v: "v", x: "", h: "", at: "" } });
    await P.lire("makeGroupe")();
    const id = P.lire("S").link.match(/#g=(.{22})/)[1];
    assert.ok(r.env.DB.db.prepare("SELECT abo FROM groupes WHERE id = ?").get(id).abo, "abonné dès la création");
    assert.deepEqual(local.get(id), { id, q: "Tu viens à ma soirée ?", t: "La bande" });
    delete globalThis.Notification;
  });
});
await test("Tableau de bord : la case (comme la révélation), pas de case sans notifications ; abonnement local oublié quand l'invitation est supprimée", () => {
  const f = readFileSync(RACINE + "app/groupe-orga.js", "utf8");
  assert.ok(f.includes('if(!["ok","refuse"].includes(st)){ box.innerHTML=""; return; }'), "iPhone hors appli, navigateurs intégrés : pas de case");
  assert.ok(f.includes('class="rev-notif"') && f.includes('id="orgaNotif"'));
  assert.ok(f.includes('await notifStore("groupes","readwrite",st=>st.delete(g.id))'));
  const T = chargerPage({ fichiers: ["scenes", "creer", "groupe-commun", "groupe-orga"] }).lire("ORGA_TEXTES");
  assert.equal(T["orga.notif"], "🔔 Me prévenir des nouvelles réponses");
});

/* =========================================================
   56. Invitation de groupe : mentions légales et « Supprimer mes données »
   ========================================================= */
titre("56. Invitation de groupe : textes légaux");
await test("Mentions légales : section « Invitations de groupe » (deux liens, chiffrement, durées, notifications) ; page de suppression à jour", () => {
  const ml = lireFichier("mentions-legales.html"), sup = FAB["supprimer-mes-donnees/index.html"];
  const txt = h => h.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&#39;/g, "'").replace(/\s+/g, " ");
  assert.ok(ml.includes('<h3 id="groupes">Invitations de groupe</h3>'));
  for(const t of ["Le lien organisateur (osedemander.fr/#ga=…) est à garder pour vous", "Cette clé n'est jamais envoyée au service",
    "trois mois après la date de l'événement (six mois après la création s'il n'y a pas de date)", "Une invitation reçoit 100 réponses au plus",
    "au plus une notification toutes les 15 minutes", "Ouvrir le lien du groupe n'envoie qu'une demande", "« Me prévenir des nouvelles réponses »"])
    assert.ok(txt(ml).includes(t), t);
  for(const t of ["Une invitation de groupe", "« Supprimer l'invitation »", "touche « Supprimer ma réponse », dans l'invitation ou dans « Mes invitations », onglet Reçues", "Invitation de groupe : l'invitation et les réponses sont chiffrées"])
    assert.ok(txt(sup).includes(t), t);
  assert.ok(!/vous seul\b|organisateur seul\b/.test(ml), "formulations neutres");
});

/* =========================================================
   57. Invitation de groupe : « Supprimer ma réponse » (personne invitée, avec son jeton)
   ========================================================= */
titre("57. Invitation de groupe : supprimer ma réponse");
await essaiWorker("Worker : retirer avec le bon jeton seulement (temps constant), même clôturé ; jamais la réponse d'un autre groupe ; invitation supprimée : 410", async () => {
  const env = ENV_N(); await creerGroupe(env); await repondreGroupe(env); await repondreGroupe(env, RPID(2));
  const retirer = (jeton, rid = RPID(1), gid = GID, extra = {}) => appel(env, "POST", `/v1/groupes/${gid}/reponses/${rid}/retirer`, { jeton, ...extra });
  assert.equal((await retirer("K".repeat(43))).status, 403, "mauvais jeton");
  assert.equal((await retirer(JREP, RPID(1), GID, { blob: BLOB() })).status, 400, "champ en trop");
  await gerer(env, "cloturer", { ferme: true });
  assert.equal((await retirer(JREP)).status, 200, "même une fois les réponses closes");
  assert.equal(env.DB.db.prepare("SELECT COUNT(*) AS n FROM reponses WHERE id = ?").get(RPID(1)).n, 0, "effacée en ligne");
  assert.equal((await retirer(JREP)).status, 404, "déjà effacée");
  await appel(env, "POST", "/v1/groupes", { id: "H".repeat(22), ct: "Q2hpZmZyZQ", gestion: await empreinteDe(GESTION), expire: Date.now() + 864e5 });
  assert.equal((await retirer(JREP, RPID(2), "H".repeat(22))).status, 404, "pas dans ce groupe");
  await gerer(env, "supprimer");
  assert.equal((await retirer(JREP, RPID(2))).status, 410);
  assert.ok(readFileSync(RACINE + "worker/src/groupes.js", "utf8").includes('if(actionRep === "retirer"){'));
});
await essaiWorker("Site : supprimer sa réponse l'efface en ligne et sur l'appareil (statut des Reçues compris) ; la suivante est une nouvelle réponse ; bouton seulement si cet appareil a répondu", async () => {
  const g = await groupeDeTest(), P = await ouvrirGroupe(g);
  await P.lire("groupeForm")("o");
  assert.ok(!P.zones["#main"].innerHTML.includes("Supprimer ma réponse"), "pas avant d'avoir répondu");
  assert.equal((await P.lire("grpEnvoyer")({ p: "Sam", r: "o" })).etat, "ok");
  await P.lire("groupeForm")("o");
  assert.ok(P.zones["#main"].innerHTML.includes('id="grpRetirer">Supprimer ma réponse'), "dans le formulaire");
  P.lire("renderGroupeEnvoye")({ p: "Sam", r: "o", a: 0, m: "" });
  assert.ok(P.zones["#main"].innerHTML.includes('id="grpRetirer">Supprimer ma réponse'), "après l'envoi");
  assert.equal(await P.lire("grpRetirerMienne")(), "ok");
  assert.equal(g.r.env.DB.db.prepare("SELECT COUNT(*) AS n FROM reponses").get().n, 0);
  assert.equal(JSON.parse(P.stockage.get("ose-groupe-rep"))[g.id], undefined);
  const recue = JSON.parse(P.stockage.get("ose-recues"))[0];
  assert.deepEqual([recue.gr, recue.rep, recue.ag], [undefined, undefined, undefined], "plus de statut");
  assert.ok(P.lire("validRecue")(recue));
  assert.equal((await P.lire("grpEnvoyer")({ p: "Sam", r: "n" })).etat, "ok", "nouvelle réponse possible");
  assert.equal(g.r.env.DB.db.prepare("SELECT COUNT(*) AS n FROM reponses").get().n, 1);
  // Reçues : le bouton, avec confirmation
  const it = JSON.parse(P.stockage.get("ose-recues"))[0];
  assert.ok(P.lire("histCardRecue")(it).includes('data-act="retirer">Supprimer ma réponse'));
  P.ecrire("confirmSheet", async () => true); P.ecrire("renderHistory", () => {});
  await P.lire("retirerRecue")(it);
  assert.equal(g.r.env.DB.db.prepare("SELECT COUNT(*) AS n FROM reponses").get().n, 0, "effacée depuis les Reçues");
  const apres = JSON.parse(P.stockage.get("ose-recues"))[0];
  assert.equal(apres.gr, undefined); assert.ok(!P.lire("histCardRecue")(apres).includes('data-act="retirer"'), "plus de bouton");
  assert.ok(P.lire("retirerRecue").toString().includes("confirmSheet("), "toujours après une confirmation");
  assert.ok(P.lire("grpRetirerUI").toString().includes("grpConfirmer("));
});
await test("Textes : mentions légales et « Supprimer mes données »", () => {
  const ml = lireFichier("mentions-legales.html"), sup = FAB["supprimer-mes-donnees/index.html"].replace(/&#39;/g, "'").replace(/&nbsp;/g, " ");
  assert.ok(ml.includes("La personne qui a répondu peut aussi supprimer sa réponse depuis l'appareil qui l'a envoyée (« Supprimer ma réponse »), même une fois les réponses closes"));
  assert.ok(sup.includes("Depuis un autre appareil, seule la personne qui organise peut la supprimer"));
});

/* =========================================================
   58. Invitation de groupe : image avec QR code (lien invités #g= seulement, jamais #ga=)
   ========================================================= */
titre("58. Invitation de groupe : image avec QR code");
const LIEN_G = "https://osedemander.fr/#g=" + lienAuHasard(22, 31) + "." + lienAuHasard(22, 32);
const LIEN_GA = "https://osedemander.fr/#ga=" + lienAuHasard(22, 31) + "." + lienAuHasard(22, 32) + "." + lienAuHasard(43, 33);
// Échoue si une image de groupe contient « #ga= » : dans le QR code relu (modules peints) ou dans un texte peint
const sansOrga = (f, q, ou) => {
  const lu = relirePeint(f.peint, q).texte;
  assert.ok(!lu.includes("#ga="), `${ou} : le QR code contient le lien organisateur`);
  assert.ok(!f.textes.some(t => String(t).includes("#ga=") || String(t).includes("ga=")), `${ou} : un texte contient le lien organisateur`);
  return lu;
};
await test("Dessin d'un groupe : chaque thème, story et carré ; le QR code peint (logo compris) redonne exactement le lien invités ; « pour vous » ; jamais #ga=", async () => {
  for(const fmt of ["story", "carre"]) for(const th of PAGE.lire("THEMES").map(t => t.id)){
    const f = fauxCanevas(), { qr: q } = await PAGE.lire("drawInviteImage")(fmt, { ...DESSIN, to: "La bande", th, link: LIEN_G, groupe: true }, f.canvas);
    const ou = `${fmt}, ${th}`;
    assert.equal(sansOrga(f, q, ou), LIEN_G, ou);
    assert.ok(q.logo, `${ou} : lien court, logo au centre`);
  }
  const f = fauxCanevas(); await PAGE.lire("drawInviteImage")("story", { ...DESSIN, to: "La bande", link: LIEN_G, groupe: true }, f.canvas);
  assert.ok(f.textes.join(" ").includes("question pour vous") && !f.textes.join(" ").includes("pour toi"), "« pour vous » pour un groupe");
  await assert.rejects(PAGE.lire("drawInviteImage")("story", { ...DESSIN, link: LIEN_GA, groupe: true }, fauxCanevas().canvas), /lien organisateur/, "le dessin refuse un lien organisateur");
});
await test("Le panneau d'un groupe ne prend que le lien invités : grpImageLien refuse #ga=, #s=, #i= et tout autre lien", () => {
  const P = chargerPage(), lien = P.lire("grpImageLien"), base = LOCAL + "/";
  assert.equal(lien(base + "#g=" + "A".repeat(22) + "." + "B".repeat(22)), base + "#g=" + "A".repeat(22) + "." + "B".repeat(22));
  for(const l of [base + "#ga=" + "A".repeat(22) + "." + "B".repeat(22) + "." + "D".repeat(43), base + "#g=" + "A".repeat(22) + "." + "B".repeat(22) + "#ga=x",
    base + "#s=" + "A".repeat(22) + "." + "B".repeat(22), base + "#i=yAAA", "https://exemple.com/", null])
    assert.equal(lien(l), null, String(l));
  const src = P.lire("openImageSheet").toString();
  assert.ok(src.includes("link = grp ? grpImageLien(grp.link) : await imageLink(st.strip)"), "groupe : jamais le lien de l'invitation en cours ni un lien séparé");
  assert.ok(src.includes("const hasId=!grp && !!S.chId, hasNz=!grp && !!S.nz"), "pas de question « Pour qui ? » pour un groupe");
  const orga = readFileSync(RACINE + "app/groupe-orga.js", "utf8");
  assert.ok(orga.includes("openImageSheet(e.currentTarget, {link:g.invite,"), "tableau : le lien invités");
  assert.ok(!/openImageSheet\([^)]*g\.d|openImageSheet\([^)]*orga/.test(orga), "jamais la clé ni le lien organisateur");
});
await essaiWorker("Envoyées et carte « Ton lien est prêt » : le bouton ; l'image d'un groupe créé pour de bon se relit et ouvre le lien invités", async () => {
  const g = await groupeDeTest(), P = chargerPage({ fichiers: ["scenes", "creer", "groupe-commun"] }); P.ecrire("shortFetch", g.r.f);
  const it = { id: "abc123def", from: "Alex", to: "La bande", occ: "date", when: [["2027-02-13", "20:00"]], link: LOCAL + `/#g=${g.id}.${g.key}`, orga: LOCAL + `/#ga=${g.id}.${g.key}.${g.d}`, created: new Date().toISOString() };
  assert.ok(P.lire("histCardEnv")(it).includes('data-act="qr">QR code du lien invités'));
  const ctx = await P.lire("grpImageCtx")(it);
  assert.equal(ctx.link, it.link); assert.equal(ctx.to, "La bande");
  for(const v of Object.values(ctx)) assert.ok(!String(v).includes(g.d), "la clé privée n'est jamais dans le contexte du dessin");
  const f = fauxCanevas(), { qr: q } = await P.lire("drawInviteImage")("carre", { ...ctx, initial: "A", groupe: true }, f.canvas);
  const lu = sansOrga(f, q, "groupe réel");
  assert.equal(lu, it.link, "le QR code ouvre le lien invités");
  // Le lien relu ouvre bien l'invitation de groupe (formulaire de réponse)
  const Q = await ouvrirGroupe(g, lu);
  assert.deepEqual(Q.lire("GRP"), { id: g.id, key: g.key, ferme: false });
  // Carte « Ton lien est prêt » en groupe : « Partager en image » à côté du lien du groupe ; une seule action principale
  const C = chargerPage({ share: true }); Object.assign(C.lire("S"), { groupe: true, to: "La bande", link: it.link, orgaLink: it.orga });
  const h = C.lire("readyHTML")();
  assert.ok(h.includes('id="imgOpen">Partager en image') && h.indexOf("imgOpen") < h.indexOf("orga-box"));
  assert.deepEqual(principales(h), ["Partager le lien"]);
  assert.ok(!h.includes("#ga="));
  assert.ok(C.lire("bindCreator").toString().includes("openImageSheet(e.currentTarget, S.groupe ? grpImageDeS() : null)"));
  assert.ok(!C.lire("grpImageDeS").toString().includes("orgaLink"), "le dessin ne reçoit jamais le lien organisateur");
});

/* =========================================================
   59. Scanner une invitation (app/scanner.js) : filtre strict, décodage des images de l'appli, caméra, jsQR
   ========================================================= */
titre("59. Scanner une invitation");
const PSC = chargerPage({ fichiers: ["scenes", "creer", "scanner"] });
const jsQRnode = (await import("node:module")).createRequire(import.meta.url)("../app/vendor/jsqr.js");
await test("Filtre : #i=, #s= et #g= de https://osedemander.fr/ acceptés ; tout le reste refusé (domaine, sous-domaine piégé, http, port, ?, chemin, #ga=, javascript:, texte)", () => {
  const f = PSC.lire("scanLien"), id = "A".repeat(22), k = "B".repeat(22), code = "yq1ZKU7JScsxJrVDSUSpRslLySVRISsxLSVXSUcpXsjI21lEqVLIyM9NRSlSyUgrOzyw6vDJVITkjtUoBqikHJJ6Yk5OqkJKqkKPuWpGaW5AD0l6uZGVqYWFuZKCj5K5kpeTkSBOgVAsA";
  for(const [l, h] of [[`https://osedemander.fr/#s=${id}.${k}`, `#s=${id}.${k}`], [`https://osedemander.fr/#g=${id}.${k}`, `#g=${id}.${k}`],
    [`https://osedemander.fr/#i=${code}`, `#i=${code}`], [`https://osedemander.fr/index.html#s=${id}.${k}`, `#s=${id}.${k}`], [` https://osedemander.fr/#s=${id}.${k}\n`, `#s=${id}.${k}`]])
    assert.equal(f(l), h, l);
  const refuses = [`https://osedemander.fr/#ga=${id}.${k}.${"D".repeat(43)}`, `https://osedemander.fr.exemple.com/#s=${id}.${k}`, `https://exemple.com/#s=${id}.${k}`,
    `https://exemple.com/?u=https://osedemander.fr/#s=${id}.${k}`, `http://osedemander.fr/#s=${id}.${k}`, `https://osedemander.fr:8443/#s=${id}.${k}`,
    "https://a:b" + "@" + `osedemander.fr/#s=${id}.${k}`, `https://osedemander.fr/?x=1#s=${id}.${k}`, `https://osedemander.fr/autre/#s=${id}.${k}`,
    `https://www.osedemander.fr/#s=${id}.${k}`, `https://osedemander.fr/#s=${id}`, `https://osedemander.fr/#groupe=${id}`, "https://osedemander.fr/#mes-invitations",
    "https://osedemander.fr/", "javascript:location=\"https://osedemander.fr/#s=" + id + "." + k + "\"", "data:text/html,https://osedemander.fr/#s=" + id + "." + k,
    "Bonjour, ceci n’est pas un lien", "", "https://osedemander.fr/#i=y" + "A".repeat(PSC.lire("MAX_LINK") + 100), null, 42];
  for(const l of refuses) assert.equal(f(l), null, String(l).slice(0, 80));
});
// Image de l'appli reconstituée en pixels : fond blanc, modules foncés du QR code tels que le dessin les peint (logo : non peint)
function pixelsDe(f, q, w, h){
  const px = new Uint8ClampedArray(w * h * 4).fill(255);
  for(const r of f.peint) if(r.c === q.color && r.w === q.module)
    for(let y = Math.round(r.y); y < Math.round(r.y + r.h); y++) for(let x = Math.round(r.x); x < Math.round(r.x + r.w); x++){ const i = (y * w + x) * 4; px[i] = px[i + 1] = px[i + 2] = 0; }
  return px;
}
await test("Décodage : les images de l'appli (story et carré, invitation simple et groupe) se lisent avec jsQR et ouvrent le bon lien", async () => {
  const formats = PAGE.lire("IMG_FORMATS"), filtre = PSC.lire("scanLien");
  for(const fmt of ["story", "carre"]) for(const [lien, groupe] of [["https://osedemander.fr/#s=" + lienAuHasard(22, 41) + "." + lienAuHasard(22, 42), false], ["https://osedemander.fr/#g=" + lienAuHasard(22, 43) + "." + lienAuHasard(22, 44), true]]){
    const f = fauxCanevas(), { qr: q } = await PAGE.lire("drawInviteImage")(fmt, { ...DESSIN, th: "soiree", link: lien, groupe }, f.canvas);
    const { w, h } = formats[fmt], r = jsQRnode(pixelsDe(f, q, w, h), w, h), ou = `${fmt}, ${groupe ? "groupe" : "simple"}`;
    assert.ok(r, `${ou} : QR code lu`);
    assert.equal(r.data, lien, ou);
    assert.equal(filtre(r.data), lien.slice(lien.indexOf("#")), `${ou} : accepté par le scanner`);
  }
});
await test("jsQR : fichier publié tel quel (SHA-256 du README), licence Apache 2.0 jointe, chargé seulement sans BarcodeDetector, aucun appel externe", () => {
  const brut = readFileSync(RACINE + "app/vendor/jsqr.js"), sha = createHash("sha256").update(brut).digest("hex"), readme = readFileSync(RACINE + "README.md", "utf8");
  assert.equal(sha, "bc40c8a15196236b2314db0856f72ca0b49980cd5413b8c852a7349f5fee0859", "fichier modifié");
  assert.ok(readme.includes(sha) && readme.includes("jsQR 1.4.0"));
  assert.ok(readFileSync(RACINE + "app/vendor/jsqr-LICENSE.txt", "utf8").includes("Apache License"));
  const sc = readFileSync(RACINE + "app/scanner.js", "utf8");
  assert.ok(sc.includes(`const JSQR_V = "${sha.slice(0, 10)}"`), "version de chargement = empreinte du fichier");
  assert.ok(sc.indexOf("typeof BarcodeDetector") < sc.indexOf("await scanJsQR()"), "BarcodeDetector d'abord");
  assert.equal((brut.toString().match(/https?:\/\/[^\s'"]+/g) || []).filter(u => !u.includes("wikipedia.org")).length, 0, "aucune adresse dans jsQR");
  assert.ok(!/fetch\(|XMLHttpRequest|https?:\/\//.test(sc.replace(/https:\/\/osedemander\.fr/g, "")), "scanner.js : aucun appel ni adresse externe");
});
await test("Image choisie : 1 200 px puis 2 000 px, orientation EXIF ; caméra : seulement au bouton, 5 à 8 analyses par seconde, pause onglet caché, arrêtée à la sortie ; contenu lu jamais affiché", () => {
  const sc = readFileSync(RACINE + "app/scanner.js", "utf8");
  assert.ok(sc.includes("await lire(img, 1200) || await lire(img, 2000)") && sc.includes('{imageOrientation:"from-image"}'));
  assert.equal((sc.match(/getUserMedia\(/g) || []).length, 1, "un seul appel à la caméra");
  const cam = sc.slice(sc.indexOf("async function scanCamera"), sc.indexOf("function scanBoucle"));
  assert.ok(cam.includes("getUserMedia(") && cam.includes('facingMode:{ideal:"environment"}'), "caméra arrière, seulement dans scanCamera");
  const ecart = +sc.match(/const SCAN_ECART = (\d+)/)[1]; assert.ok(1000 / ecart >= 5 && 1000 / ecart <= 8, `${(1000 / ecart).toFixed(1)} analyses par seconde`);
  assert.ok(sc.includes("if(e.pause || document.hidden){ scanBoucle(); return; }"), "pause onglet caché");
  let arrets = 0; const piste = { stop: () => arrets++ };
  PSC.ecrire("scanEtat", { vue: { remove(){} }, flux: { getTracks: () => [piste, piste] }, minuteur: 0, opener: null, onKey(){}, vignette: "" });
  PSC.lire("scanFin")(false); assert.equal(arrets, 2, "chaque piste arrêtée"); assert.equal(PSC.lire("scanEtat"), null);
  const res = sc.slice(sc.indexOf("function scanResultat"), sc.indexOf("async function scanImage"));
  assert.ok(!/esc\(texte\)|\$\{texte\}|location\.href|window\.open/.test(sc), "jamais le texte lu dans la page");
  assert.ok(res.includes("location.hash=h") && res.includes('scanBulle(scanT("scan.refus")'));
});
await test("Icône : seule (aucun texte visible), « Scanner une invitation », sur l'accueil à côté du son et en haut des Reçues ; boutons ronds de l'en-tête à 44 px", () => {
  const P = chargerPage(), S = P.lire("S");
  S.step = "home"; const h = P.lire("topHTML")(false);
  const b = h.match(/<button type="button" class="snd-inline scan-btn" data-scan aria-label="Scanner une invitation">([\s\S]*?)<\/button>/);
  assert.ok(b, "icône de l'accueil"); assert.equal(b[1].replace(/<[^>]+>/g, "").trim(), "", "aucun texte visible");
  assert.ok(h.indexOf('id="snd"') < h.indexOf("data-scan"), "à côté du son");
  S.step = 2; assert.ok(!P.lire("topHTML")(false).includes("data-scan"), "seulement sur l'accueil");
  assert.ok(P.lire("renderHistory").toString().includes('${scanBtnHTML("scan-discret")}'), "en haut des Reçues");
  assert.ok(!/title=/.test(P.lire("scanBtnHTML")("x")), "pas d'infobulle");
  assert.ok(readFileSync(RACINE + "index.html", "utf8").includes('.snd-inline::after{content:"";position:absolute;inset:-6px -5px}'), "38 + 2 × 3 = 44 px de large, 36 + 2 × 4 = 44 de haut");
  const T = PSC.lire("SCAN_TEXTES");
  assert.equal(T["scan.titre"], "Tu as reçu une invitation ?"); assert.ok(!Object.values(T).some(t => / [?!:;]/.test(t)), "espaces insécables devant ? ! : ;"); assert.equal(T["scan.refus"], "Ce QR code ne vient pas d'Ose Demander");
});
await test("Fichier à part : chargé au toucher, versionné, précaché ; jsQR à la demande (gardé en cache après son premier usage)", () => {
  const f = readFileSync(RACINE + "app/scanner.js", "utf8"), sw = readFileSync(RACINE + "sw.js", "utf8"), html = readFileSync(RACINE + "index.html", "utf8");
  const v = (f.match(/oseLoaded\("scanner", "([0-9a-f]{10})"\)/) || [])[1];
  assert.ok(v && sw.includes(`"./app/scanner.js?v=${v}"`) && html.includes(`scanner:"${v}"`));
  assert.ok(CSP.FICHIERS.some(x => x.chemin === "app/scanner.js"));
  assert.ok(!sw.includes("jsqr.js"), "jsQR n'est pas téléchargé par tout le monde à l'installation");
  assert.ok(gzipSync(f).length < 9000, `${gzipSync(f).length} octets compressés`);
});

/* =========================================================
   60. Après la réponse : accès discret à l'accueil (en haut à gauche, pendant du bouton « Son »)
   ========================================================= */
titre("60. Accès à l'accueil après la réponse");
await test("Lien « Accueil » : après le Oui, le vrai refus, le formulaire de groupe et le rappel d'agenda ; jamais sur la question ni dans l'exemple ; 44 px, libellé accessible", () => {
  const src = n => PAGE.lire(n).toString();
  const lien = src("lienAccueil");
  assert.ok(lien.includes('if(EXAMPLE || REVOIR || document.getElementById("homeLink")) return;'), "pas dans l'exemple ni en revisionnage, jamais en double");
  assert.ok(lien.includes('<a class="home-lien" id="homeLink" href="./" aria-label="${Tx("Aller à l\'accueil")}">${HOME_ICONE}<span>${Tx("Accueil")}</span></a>'));
  assert.equal(PAGE.lire("HOME_ICONE").replace(/<[^>]+>/g, "").trim(), "", "icône sans texte (aria-hidden)");
  assert.ok(PAGE.lire("HOME_ICONE").includes('aria-hidden="true"'));
  const oui = src("sayYes"), refus = src("openRefuse");
  assert.ok(oui.includes("bindAfter(); lienAccueil();") && oui.includes('afterMode="groupe"; lienAccueil(); groupeForm("o")'), "après le Oui (invitation simple et groupe)");
  assert.ok(/lienAccueil\(\);\s*\(\$\("#replyNo"\)\|\|\$\("#undoNo"\)\)\.focus\(\)/.test(refus), "après le vrai refus");
  assert.ok(refus.includes('afterMode="groupe"; lienAccueil(); groupeForm("n")'), "après le vrai refus d'un groupe");
  assert.ok(src("renderReminder").includes("bindAfter(); lienAccueil();"), "carte du rappel d'agenda");
  assert.ok(!src("renderInvite").includes("lienAccueil") && !src("renderEnvelope").includes("lienAccueil"), "jamais sur l'enveloppe ni la question");
  const css = readFileSync(RACINE + "index.html", "utf8");
  assert.ok(css.includes(".home-lien{position:fixed;top:calc(12px + env(safe-area-inset-top,0px));left:12px;"), "en haut à gauche");
  assert.ok(css.includes('.home-lien::after{content:"";position:absolute;inset:-5px -2px}'), "zone touchable de 44 px");
  assert.ok(/\.home-lien\{[^}]*border:2px solid var\(--ink\);background:var\(--surface\);color:var\(--ink\)/.test(css), "même style que « Son » (variables du thème)");
});

/* =========================================================
   61. Mascottes Lilas et Praline : moteur, dessins, familles (app/mascotte*.js)
   ========================================================= */
titre("61. Mascottes");
const MC_SCENES = ["app/mascotte-groupe.js", "app/mascotte-souvenirs.js", "app/mascotte-ecrans.js", "app/mascotte-accueil.js"]; // scènes (groupe, souvenirs, petits écrans, accueil), pas des familles
const MC_FICHIERS = readdirSync(RACINE + "app").filter(f => /^mascotte-[a-z]+[.]js$/.test(f)).sort().map(f => "app/" + f).filter(f => !MC_SCENES.includes(f));
const MASCOTTE = (() => {
  // Le moteur est évalué ici, avec un faux document (aucun navigateur)
  const env = { window: {}, document: { addEventListener(){}, head: { insertAdjacentHTML(){} } }, matchMedia: () => ({ matches: false }), oseLoaded(){} };
  const code = ["app/mascotte.js", ...MC_FICHIERS].map(f => readFileSync(RACINE + f, "utf8")).join("\n;var Mascotte = window.Mascotte;\n");
  new Function("window", "document", "matchMedia", "oseLoaded", code)(env.window, env.document, env.matchMedia, env.oseLoaded);
  return env.window.Mascotte;
})();
await test("Mascottes : chaque chaton a toutes ses pièces nommées, ancrages dans le dessin, expressions et variantes de bouche, aria-hidden", () => {
  for(const qui of ["lilas", "praline"]){
    const svg = MASCOTTE._dessin(qui);
    assert.ok(svg.startsWith(`<svg class="mc-chat mc-${qui}" viewBox="0 0 120 140" aria-hidden="true" focusable="false"`), qui + " : décoratif");
    for(const p of MASCOTTE.pieces) assert.ok(svg.includes(`data-p="${p}"`), `${qui} : pièce ${p}`);
    for(const x of MASCOTTE.expressions) assert.ok(svg.includes(`data-p="yeux" data-a="60 63" data-x="${x}"`), `${qui} : yeux ${x}`);
    for(const x of ["sourire", "ouverte", "boude"]) assert.ok(svg.includes(`data-x="${x}"`), `${qui} : bouche ${x}`);
    for(const [, x, y] of svg.matchAll(/data-a="([\d.]+) ([\d.]+)"/g)) assert.ok(+x >= 0 && +x <= 120 && +y >= 0 && +y <= 140, `${qui} : ancrage ${x} ${y}`);
    assert.ok(!/\sid=/.test(svg), qui + " : aucun identifiant (plusieurs chatons dans une page)");
    assert.ok(!/<text|<title/.test(svg), qui + " : aucun texte");
  }
});
await test("Mascottes : immobiles avec « moins de mouvement » et en animations « Aucune » (fondus seulement), pause hors écran, animations par transform et opacity", () => {
  const src = readFileSync(RACINE + "app/mascotte.js", "utf8");
  assert.ok(src.includes("@media (prefers-reduced-motion:reduce){.mc-objet *,.mc-chat,.mc-chat *{animation:none!important;transition:opacity .25s!important}}"), "chatons et objets des familles");
  assert.ok(src.includes('const fige = info.anim === "0" || reduit();') && src.includes(".mc-fige,.mc-fige *{animation:none!important}"), "objets des familles figés en « Aucune », avec moins de mouvement et à l'état final");
  assert.ok(src.includes(".mc-e-0,.mc-e-0 *{animation:none!important;transition:opacity .25s!important}"));
  assert.ok(src.includes(".mc-pause,.mc-pause *{animation-play-state:paused!important}"));
  assert.ok(src.includes("IntersectionObserver") && src.includes('document.addEventListener("visibilitychange"'), "pause hors écran ou onglet caché");
  assert.ok(/const immobile = \(\) => energie === "0" \|\| reduit\(\);/.test(src) && src.includes("if(immobile() || !DUREES[nom]){ geste = null; fin(); return; }"), "aucun geste en mouvement quand immobile");
  for(const [, corps] of src.matchAll(/@keyframes [\w-]+\{([\s\S]*?)\}\n/g)) assert.ok(!/(?:^|[{;])\s*(?:left|top|width|height|margin)\s*:/.test(corps), "keyframes : transform et opacity seulement");
  assert.ok(src.includes(".mc-chat{display:block;overflow:visible;pointer-events:none;"), "ne capte aucun toucher par défaut (jamais devant un bouton)");
});
await test("Mascottes : fichiers légers, aucune adresse externe, familles Amour et Noël (particules connues du décor animé), atelier jamais publié", () => {
  const poids = f => gzipSync(readFileSync(RACINE + f), { level: 6 }).length;
  assert.ok(poids("app/mascotte.js") < 10000, `mascotte.js : ${poids("app/mascotte.js")} octets compressés`);
  for(const f of MC_FICHIERS) assert.ok(poids(f) < 3000, `${f} : ${poids(f)} octets compressés`);
  for(const f of ["app/mascotte.js", ...MC_FICHIERS]) assert.ok(!/https?:\/\//.test(readFileSync(RACINE + f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "")), f + " : aucune adresse");
  assert.deepEqual(MASCOTTE.familles().sort(), MC_FICHIERS.map(f => f.slice(13, -3)).sort(), "un fichier par famille, au nom de la famille");
  for(const id of MASCOTTE.familles()){ // chaque famille déclare accessoires, particules, attente et Oui
    const f = MASCOTTE._famille(id);
    assert.ok(f.acc && typeof f.acc === "object" && Array.isArray(f.particules) && f.particules.length, id + " : accessoires et particules");
    assert.equal(typeof f.attente, "function", id + " : attente"); assert.equal(typeof f.oui, "function", id + " : Oui");
  }
  const formes = readFileSync(RACINE + "index.html", "utf8");
  for(const id of MASCOTTE.familles()) for(const f of MASCOTTE.particules(id)) assert.ok(formes.includes(`"${f}"`), `${id} : forme ${f} connue du décor animé`);
  assert.ok(/^exclude:\n  - android\n  - atelier$/m.test(lireFichier("_config.yml")), "atelier/ exclu du site");
});

/* =========================================================
   62. Mascottes : champ du lien (mc / K) et case « Afficher les chatons »
   ========================================================= */
titre("62. Mascottes : champ du lien et option");
const MC_BASE = { f: "Alex", t: "Sam", o: "date", th: "date", q: "Ça te dit un rendez-vous ?", n: "fuit", an: "n", c: "any", a: { v: "v", x: "Dîner" }, d: "2027-02-14", h: "20:00" };
await test("Champ mc / K : seule la valeur 1 est acceptée (ancien format : autre valeur ignorée ; format compact : lien refusé), aller-retour exact", async () => {
  assert.equal(L.sanitize({ ...MC_BASE, mc: 1 }).mc, 1);
  for(const v of [0, 2, "1", true, null, [1]]) assert.ok(!("mc" in L.sanitize({ ...MC_BASE, mc: v })), `mc=${JSON.stringify(v)} ignoré`);
  const d = L.sanitize({ ...MC_BASE, mc: 1 }), c = L.packLink(d);
  assert.equal(c.K, 1);
  assert.deepEqual(L.sanitize(L.unpackLink(c)), d);
  assert.ok(!("K" in L.packLink(L.sanitize(MC_BASE))), "sans chatons : rien dans le lien");
  for(const v of [0, 2, "1", true]) assert.throws(() => L.unpackLink({ ...L.packLink(L.sanitize(MC_BASE)), K: v }), undefined, `K=${JSON.stringify(v)} refusé`);
  assert.deepEqual(await L.decodeData(await L.encodeData(d)), d);
  assert.ok(L.LINK_KEYS.includes("K") && FIGE.LINK_KEYS.includes("K"), "clé K figée");
  assert.equal(L.reminderData(d, null).mc, 1, "gardé dans le rappel d'agenda (lots suivants)");
});
await test("Anciens liens sans le champ : aucune mascotte (mcFamille nulle), exactement comme avant", async () => {
  for(const r of REFERENCES.filter(r => !("mc" in r.attendu))){
    const d = await L.decodeData(r.lien);
    assert.ok(!("mc" in d), r.nom);
    assert.equal(L.mcFamille(d), null, r.nom);
  }
  assert.equal(REFERENCES.filter(r => r.attendu.mc === 1).length, 2, "deux références avec chatons (formats y et p)");
});
await test("Familles prêtes : Amour (rendez-vous, Saint-Valentin, anniversaire de mon amour, de couple, week-end en amoureux, dîner) et Noël ; jamais mariage ni les autres occasions", () => {
  for(const [o, f] of Object.entries(L.MC_FAMILLES)){
    assert.ok(L.OCC[o], o + " : occasion connue");
    assert.ok(!L.OCC[o].old || ["annivami", "grands", "sortie"].includes(o), `${o} : occasion masquée non prévue`);
    assert.ok(MC_FICHIERS.includes(`app/mascotte-${f}.js`), `${o} : fichier de la famille ${f}`);
  }
  assert.ok(!("mariage" in L.MC_FAMILLES) && !("pardon" in L.MC_FAMILLES), "mariage et pardon : aucune famille");
  for(const [o, f] of [["date", "amour"], ["valentin", "amour"], ["annivamour", "amour"], ["couple", "amour"], ["weekend", "amour"], ["dinerspecial", "amour"], ["noel", "noel"]]) assert.equal(L.MC_FAMILLES[o], f, o);
  assert.equal(L.mcFamille({ ...MC_BASE, mc: 1 }), "amour");
  assert.equal(L.mcFamille({ ...MC_BASE, o: "noel", mc: 1 }), "noel");
  assert.equal(L.mcFamille(MC_BASE), null, "case décochée : pas de chatons");
  for(const o of ["mariage", "pardon"]) assert.equal(L.mcFamille({ ...MC_BASE, o, mc: 1 }), null, o);
  for(const o of Object.keys(L.OCC).filter(o => !(o in L.MC_FAMILLES))) assert.equal(L.mcFamille({ ...MC_BASE, o, mc: 1 }), null, o + " : pas encore de famille, pas de chatons");
});
await test("Création : case « Afficher les chatons » cochée par défaut, proposée seulement pour une occasion qui a sa famille, écrite dans le lien seulement alors, récapitulatif, duplication", () => {
  const cr = readFileSync(RACINE + "app/creer.js", "utf8").replace(/\r\n/g, "\n");
  assert.ok(cr.includes("intro:false, chatons:true, groupe:false,"), "cochée par défaut");
  assert.ok(cr.includes('${own(MC_FAMILLES, S.occ) ? `<label class="check" style="margin-top:14px"><input type="checkbox" id="mcInv" ${S.chatons?"checked":""}><span>${Tx("Afficher les chatons")}</span></label>` : ""}'), "seulement pour une famille prête, libellé seul");
  assert.ok(cr.includes("<span>${Tx(\"Sons dans l'invitation\")}</span></label>"), "son : libellé seul");
  assert.ok(cr.includes("if(S.chatons && own(MC_FAMILLES, S.occ)) d.mc=1;"), "dans le lien seulement pour une famille prête");
  assert.ok(cr.includes('if($("#mcInv")) S.chatons=$("#mcInv").checked;') && cr.includes('$("#mcInv")?.addEventListener("change"'), "relue, aperçu refait");
  assert.ok(cr.includes('own(MC_FAMILLES, S.occ) ? recapRow(Tx("Chatons"), '), "ligne du récapitulatif");
  assert.ok(cr.includes("snd:d.so!==0, chatons:d.mc===1"), "duplication : réglage repris du lien");
});

/* =========================================================
   63. Mascottes : parcours de la personne invitée (enveloppe, question, Non, Oui, vrai refus), aperçu, chargement
   ========================================================= */
titre("63. Mascottes : parcours de la personne invitée");
await test("Fichiers des mascottes versionnés, chargés à la demande et précachés (sw.js)", () => {
  const sw = lireFichier("sw.js"), html = lireFichier("index.html");
  for(const [nom, chemin] of [["mascotte", "app/mascotte.js"], ["mascotteAmour", "app/mascotte-amour.js"], ["mascotteNoel", "app/mascotte-noel.js"]]){
    const f = CSP.FICHIERS.find(x => x.nom === nom);
    assert.ok(f && f.chemin === chemin, nom + " dans outils/csp.mjs");
    const v = CSP.versionDe(f, lireFichier(chemin));
    assert.ok(sw.includes(`"./${chemin}?v=${v}"`), nom + " précaché à sa version");
    assert.ok(html.includes(`${nom}:"${v}"`), nom + " dans OSE_FILES");
  }
  assert.ok(html.includes('const mcFichier = f => "mascotte" + f[0].toUpperCase() + f.slice(1);'));
});
await test("Vrai refus visible (3 essais ou 10 s) : jamais de bouderie ni de tristesse, Lilas suit seulement des yeux ; sinon Non 1 = regard puis course, 2 = bouderie brève", () => {
  for(let n = 0; n < 8; n++) assert.equal(MASCOTTE.reactionNon(n, true), "suit", `essai ${n}, vrai refus visible`);
  assert.equal(MASCOTTE.reactionNon(1, false), "retient");
  assert.equal(MASCOTTE.reactionNon(2, false), "boude");
  assert.equal(MASCOTTE.reactionNon(2, true), "suit", "vrai refus déjà proposé par le délai de 10 s : pas de bouderie au 2e essai");
  assert.equal(MASCOTTE.reactionNon(3, false), "suit");
  const m = readFileSync(RACINE + "app/mascotte.js", "utf8").replace(/\r\n/g, "\n");
  assert.ok(m.includes('if(refus) calmer(); else { minuteurs.forEach(clearTimeout); minuteurs = []; }'), "vrai refus visible : tout geste en cours s'arrête d'abord");
  assert.ok(m.includes('ensuite(() => l.etat(refus ? "attentif" : "attente"), 1900);'), "puis pose attentive");
  assert.ok(m.includes('else if(ev === "refusLien") calmer();'), "le vrai refus apparaît : tout s'arrête");
  assert.ok(/function calmer\(\)\{\n  minuteurs\.forEach\(clearTimeout\); minuteurs = \[\];[\s\S]*?duo\.forEach\(c => c\.arreter\(\)\);\n  l\.deplacer\(0\)\.etat\("attentif"\); if\(p\) p\.etat\("attente"\);/.test(m), "calmer : gestes arrêtés (plus de tapote), Lilas attentif, Praline neutre");
  assert.ok(m.includes('lilas.etat(refus ? "attentif" : "attente")'), "question réaffichée avec le vrai refus déjà proposé : attentif");
  assert.ok(m.includes('ensuite(() => l.etat("attentif"), 1500);'), "bouderie brève (1,5 s)");
  // Dans la page : le vrai refus est posé AVANT la réaction au Non (au 3e essai, la mascotte voit donc le vrai refus)
  assert.ok(PAGE.lire("bindNo").toString().includes('if(++noTries>=REFUSE_TRIES) showRefuseLink(); mcEv("non", {n:noTries});'));
  assert.ok(PAGE.lire("showRefuseLink").toString().includes('mcEv("refusLien");'));
});
await test("Accroches du parcours : enveloppe, ouverture, question, Oui (groupe : le saut seul), vrai refus ; rien sans chatons demandés, ni dans l'exemple ; jamais attendus", () => {
  const src = n => PAGE.lire(n).toString();
  assert.ok(src("renderEnvelope").includes('mcEv("ouvre");') && src("renderEnvelope").includes('mcEv("enveloppe");'));
  assert.ok(src("renderInvite").includes('mcEv("question");'));
  assert.ok(src("sayYes").includes('yesDone=true;\n  mcEv("oui");\n  if(GRP){'), "Oui, aussi pour un groupe");
  assert.ok(src("openRefuse").includes('mcEv("refus");\n  if(GRP){'), "vrai refus, aussi pour un groupe");
  const init = src("mcInit"), ev = src("mcEv");
  assert.ok(init.includes("MCF = EXAMPLE ? null : mcFamille(D);") && init.includes("if(!MCF) return;\n  need(\"mascotte\")"), "rien n'est chargé sans chatons demandés (anciens liens)");
  assert.ok(ev.startsWith("function mcEv(ev, info={}){\n  if(!MCF) return;"), "aucun effet sans chatons");
  assert.ok(ev.includes("if(window.Mascotte && oseHas(mcFichier(MCF)))"), "jamais attendu : rien tant que le fichier n'est pas arrivé");
  assert.ok(init.includes('mcEv(mcLast[0], {...mcLast[1], rejoue:true})'), "fichier arrivé après l'écran : l'état final est posé");
  assert.ok(!src("renderReminder").includes("mcEv") && !src("renderShared").includes("mcEv") && !src("renderIntro").includes("mcEv"), "rappel, version partagée, introduction : pas dans le lot 1");
  const m = readFileSync(RACINE + "app/mascotte.js", "utf8").replace(/\r\n/g, "\n");
  assert.ok(m.includes("if(info.groupe || !f.oui){ o.saut(); if(!info.groupe) o.calin(); return; } // groupe : le saut seul, puis le formulaire"));
  assert.ok(m.includes('Decor.burst(r.left + r.width / 2, r.top + r.height / 2, 36, true, f && f.particules);'), "particules de la famille");
  assert.ok(lireFichier("index.html").includes("burst(x,y,n,small,formes){") && lireFichier("index.html").includes("kinds=formes||c.burst||[c.shape]"));
});
await test("Placement : une seule zone, aria-hidden, au-dessus du bord du billet ou de l'enveloppe (place réservée, jamais sur l'élément de scène ni un bouton), seule la tête est touchable", () => {
  const m = readFileSync(RACINE + "app/mascotte.js", "utf8").replace(/\r\n/g, "\n");
  assert.ok(m.includes("function poser(parent, cls, qui, info){\n  vider();"), "une seule zone à la fois");
  assert.ok(m.includes('zone.setAttribute("aria-hidden", "true");'));
  assert.ok(m.includes(".mc-zone{position:absolute;display:flex;align-items:flex-end;pointer-events:none;z-index:4}"));
  assert.ok(m.includes(".mc-z-billet{right:14px;bottom:100%;margin-bottom:-6px}") && m.includes(".mc-z-env{right:-5%;bottom:100%;margin-bottom:-7px}"), "au-dessus d'un bord");
  assert.ok(m.includes('.mc-touchable [data-p="tete"]{pointer-events:auto;cursor:pointer}'));
  const html = lireFichier("index.html");
  assert.ok(html.includes(".inv.mc-on .ticket{margin-top:68px}") && PAGE.lire("mcEv").toString().includes('if(ev==="question") $(".inv")?.classList.add("mc-on");'), "place réservée dès l'affichage");
});
await test("Aperçu de la création : chatons sur le billet si la case est cochée et que l'occasion a sa famille", () => {
  const cr = readFileSync(RACINE + "app/creer.js", "utf8").replace(/\r\n/g, "\n");
  assert.ok(cr.includes("  refreshInstall();\n  mcApercu();\n"));
  assert.ok(cr.includes('const f = S.step===4 && S.chatons && own(MC_FAMILLES, S.occ) ? MC_FAMILLES[S.occ] : null;'));
  assert.ok(cr.includes('Mascotte.parcours("apercu", {famille:f, o:S.occ, anim:REDUCED ? "0" : S.anim, conteneur:t});'), "l'occasion est transmise (ex. fête surprise)");
  assert.ok(cr.includes('<div class="pv-stage${S.chatons && own(MC_FAMILLES, S.occ) ? " mc-on" : ""}">') && readFileSync(RACINE + "app/creer.css", "utf8").includes(".pv-stage.mc-on .ticket{margin-top:68px}"), "place réservée dans l'aperçu");
});

/* =========================================================
   64. Mascottes : accueil (Lilas sur le bord du mini-billet, course après le Non, Oui, accessoire de saison)
   ========================================================= */
titre("64. Mascottes : accueil");
await test("Accueil : Lilas sur le bord du mini-billet (place réservée), aria-hidden, court vers le Non sans passer dessous, détruit en quittant l'accueil", () => {
  const cr = readFileSync(RACINE + "app/creer.js", "utf8").replace(/\r\n/g, "\n");
  assert.ok(cr.includes('mcAccueilVider(); if(S.step==="home") mcAccueilPoser();'), "posé sur l'accueil seulement, retiré ailleurs");
  assert.ok(cr.includes('z.className="mc-zone mc-z-billet mc-touchable"; z.setAttribute("aria-hidden","true");'));
  assert.ok(readFileSync(RACINE + "app/creer.css", "utf8").includes(".demo-ticket{margin:56px 0 24px}"), "place réservée au-dessus du billet");
  assert.ok(cr.includes("    mcAccueilNon(no);\n  };"), "la course suit chaque esquive du Non");
  assert.ok(cr.includes("const cible=Math.max(b.left+34, Math.min(b.right-34, r.left+r.width/2));"), "reste sur le bord du billet");
  assert.ok(cr.includes('const mcEnergie = () => REDUCED || S.anim==="0" ? "0" : S.anim;'), "immobile avec « moins de mouvement » ou « Aucune »");
});
await test("Accueil, Oui : Praline se réveille sur le logo, rejoint Lilas, saut de joie, puis la création comme avant ; rien à attendre si immobile", () => {
  const cr = readFileSync(RACINE + "app/creer.js", "utf8").replace(/\r\n/g, "\n"), ma = readFileSync(RACINE + "app/mascotte-accueil.js", "utf8").replace(/\r\n/g, "\n");
  assert.ok(cr.includes('S.tplCat="Amour"; setTimeout(()=>go(1), still() ? 0 : Math.max(450, mcAccueilOui()));'));
  assert.ok(cr.includes('if(!mcAcc || !mcAcc.b || mcEnergie()==="0") return 0;'), "immobile : la création tout de suite");
  assert.ok(cr.includes("MascotteAccueil.rejoindre(mcAcc.b, mcAcc.l, mcAcc.z, mcEnergie(), mcAcc.accs)") && !cr.includes('p.jouer("glisse")'), "plus d'arrivée en glissant");
  assert.ok(ma.includes('b.el.classList.add("mca-reveil")') && ma.includes('ensuite(() => { l.jouer("saut"); p.jouer("saut"); }, T + V);'), "réveil, puis saut de joie à deux");
  assert.ok(ma.includes("const k = energie === \"d\" ? 1.4 : 1, T = Math.round(820 * k), V = Math.round(560 * k);") && ma.includes("duree: T + V + Math.round(900 * k)"), "2,3 s en animations Normales");
});
await test("Accessoire de saison de Lilas calé sur le logo de saison (toutes les périodes sauf Octobre rose), aucun le reste de l'année", () => {
  const cr = readFileSync(RACINE + "app/creer.js", "utf8").replace(/\r\n/g, "\n");
  const m = cr.match(/const MC_SAISON = (\{[^;]*\});/);
  assert.ok(m, "table MC_SAISON");
  const table = Function("return " + m[1])();
  assert.ok(cr.includes("const saisons=logoAt(seasonToday()).filter(id=>own(MC_SAISON, id))"), "mêmes périodes que le logo, toutes celles du jour");
  assert.ok(cr.includes('p=l.el.querySelector(`[data-p="acc-${k}"]`); if(!p.innerHTML) p.innerHTML=Mascotte.accessoire(fam, qui, k);'), "posé dans sa pièce, une seule fois par pièce");
  const tete = Object.values(table).filter(x => x[2] === "tete").length, cou = Object.values(table).filter(x => x[2] === "cou").length;
  assert.ok(table.peres[2] !== table.musique[2], "fête des pères et musique (toujours en même temps) : deux pièces différentes");
  assert.ok(tete && cou);
  const idx = readFileSync(RACINE + "index.html", "utf8").replace(/\r\n/g, "\n");
  const periodes = [...idx.slice(idx.indexOf("const LOGO_PERIODS")).split("};")[0].matchAll(/\n  ([a-z]+): +\{name:/g)].map(x => x[1]);
  assert.ok(periodes.length >= 10, "périodes du logo lues");
  assert.deepEqual(Object.keys(table).sort(), periodes.filter(p => p !== "rose").sort(), "une entrée par période du logo, sauf Octobre rose");
  for(const [p, [fam, qui, k]] of Object.entries(table)){
    assert.ok(["tete", "cou"].includes(k), p + " : pièce");
    assert.ok(MASCOTTE.accessoire(fam, qui, k).includes("<"), `${p} : accessoire ${fam}/${qui}/${k} dessiné`);
  }
  assert.equal(MASCOTTE.accessoire("amour", "lilas", "tete"), "", "aucun accessoire inventé");
  for(const f of ["galette", "famille"]) assert.ok(readFileSync(RACINE + `app/mascotte-${f}.js`, "utf8").includes("acc: {saison: {"), f + " : accessoire « saison » réservé à l'accueil");
});

await test("Partie B, groupe : scène à part (app/mascotte-groupe.js), décorative, chargée seulement pour une invitation avec chatons ; liste et chiffres toujours dessous", () => {
  const sc = readFileSync(RACINE + "app/mascotte-groupe.js", "utf8"), inv = readFileSync(RACINE + "app/groupe-invite.js", "utf8"), orga = readFileSync(RACINE + "app/groupe-orga.js", "utf8");
  assert.ok(gzipSync(sc).length < 5000, `${gzipSync(sc).length} octets compressés`);
  assert.ok(!/https?:\/\//.test(sc.replace(/\/\*[\s\S]*?\*\//g, "")), "aucune adresse");
  assert.ok(CSP.FICHIERS.some(x => x.chemin === "app/mascotte-groupe.js"), "versionné");
  const v = (sc.match(/oseLoaded\("mascotteGroupe", "([0-9a-f]{10})"\)/) || [])[1];
  assert.ok(v && readFileSync(RACINE + "sw.js", "utf8").includes(`"./app/mascotte-groupe.js?v=${v}"`), "précaché");
  assert.ok(inv.includes('const grpIllu = (r, a) => MCF && need("mascotte")'), "formulaire : seulement avec chatons (MCF)");
  assert.ok(orga.includes("const fam=mcFamille(g.inv);") && orga.includes('${fam ? `<div id="orgaIllu" aria-hidden="true"></div>` : ""}'), "tableau : seulement avec chatons, aria-hidden");
  assert.ok(orga.indexOf('id="orgaIllu"') < orga.indexOf('class="grp-compteurs"') && orga.includes('<ul class="grp-liste">'), "chiffres et liste toujours sous l'illustration");
  assert.ok(sc.includes('`<div aria-hidden="true"></div><p class="hint grp-legende"></p>`'), "scène décorative, légende du Non lisible hors de la scène");
  assert.ok(sc.includes('nom.textContent = x.p') && sc.includes("document.createTextNode("), "prénom et mot posés en texte, jamais en HTML");
  const G = (() => { const w = {addEventListener(){}}; new Function("window", "document", "oseLoaded", "Mascotte", sc)(w, { head: { insertAdjacentHTML(){} } }, () => {}, {}); return w.MascotteGroupe; })();
  assert.equal(G.decorDe("voyage", "amis"), "bus"); assert.equal(G.decorDe("soiree", "amis"), "canape"); assert.equal(G.decorDe("monanniv", "anniv"), "gateau");
  assert.equal(G.decorDe("babyshower", "bebe"), "coussins"); assert.equal(G.decorDe("repasfam", "famille"), "table");
});

await test("Partie B, Mes invitations : chatons sur les cartes acceptées d'une invitation avec chatons (champ mc = 1), accessoire le jour J, endormis dans les souvenirs", () => {
  const sc = readFileSync(RACINE + "app/mascotte-souvenirs.js", "utf8"), cr = readFileSync(RACINE + "app/creer.js", "utf8").replace(/\r\n/g, "\n"), idx = readFileSync(RACINE + "index.html", "utf8").replace(/\r\n/g, "\n");
  assert.ok(gzipSync(sc).length < 3000, `${gzipSync(sc).length} octets compressés`);
  assert.ok(!/https?:\/\//.test(sc.replace(/\/\*[\s\S]*?\*\//g, "")), "aucune adresse");
  const v = (sc.match(/oseLoaded\("mascotteSouvenirs", "([0-9a-f]{10})"\)/) || [])[1];
  assert.ok(v && readFileSync(RACINE + "sw.js", "utf8").includes(`"./app/mascotte-souvenirs.js?v=${v}"`) && CSP.FICHIERS.some(x => x.chemin === "app/mascotte-souvenirs.js"), "versionné, précaché");
  assert.ok(cr.includes('"created","mc",') && cr.split('"created","mc",').length === 3, "mc dans les champs des Envoyées et des Reçues");
  assert.ok(cr.includes("(x.mc===undefined || x.mc===1)"), "mc validé : 1 seulement");
  assert.ok(cr.includes("  if(d.mc===1) e.mc=1;\n") && idx.includes("  if(d.mc===1) e.mc=1;\n"), "posé à l'enregistrement (Envoyées, Reçues)");
  assert.ok(cr.includes('`<div class="hist-chatons" aria-hidden="true" data-mc-fam="${mcHistFam(it)}"'), "décoratif, seulement avec une famille");
  assert.ok(cr.includes("${s!==null ? mcHistHTML(it, s) + reboursHTML(it, s) : \"\"}"), "à côté du compte à rebours");
  assert.ok(sc.includes('famille: jour ? fam : ""') && sc.includes('c.etat("attente", {yeux: "fermes"})'), "accessoire le jour J seulement, endormis dans les souvenirs");
  assert.ok(!/["']triste["']|["']boude["']/.test(sc), "jamais tristes ni boudeurs");
});

await test("Partie B, petits écrans : endormis (service ou connexion), course (chargement), boîte vide (historique), loupe (404 sans script)", () => {
  const sc = readFileSync(RACINE + "app/mascotte-ecrans.js", "utf8"), idx = readFileSync(RACINE + "index.html", "utf8").replace(/\r\n/g, "\n");
  const cr = readFileSync(RACINE + "app/creer.js", "utf8"), orga = readFileSync(RACINE + "app/groupe-orga.js", "utf8"), p404 = readFileSync(RACINE + "404.html", "utf8");
  assert.ok(gzipSync(sc).length < 3000, `${gzipSync(sc).length} octets compressés`);
  assert.ok(!/https?:\/\//.test(sc.replace(/\/\*[\s\S]*?\*\//g, "")), "aucune adresse");
  const v = (sc.match(/oseLoaded\("mascotteEcrans", "([0-9a-f]{10})"\)/) || [])[1];
  assert.ok(v && readFileSync(RACINE + "sw.js", "utf8").includes(`"./app/mascotte-ecrans.js?v=${v}"`) && CSP.FICHIERS.some(x => x.chemin === "app/mascotte-ecrans.js"), "versionné, précaché (hors connexion aussi)");
  assert.ok(sc.includes('z.setAttribute("aria-hidden", "true")'), "décoratif");
  assert.ok(idx.includes('const mcMode={reseau:"dort", charge:"dort", supprime:"enveloppe", introuvable:"loupe", expire:"sablier", incomplet:"dechire"}[e];')
    && idx.includes('if(mcMode) mcEcran(".err-ill", mcMode, lv, true);'), "écrans d'erreur : chatons à la place de l'illustration (pas pour « version »)");
  for(const m of ["dort", "enveloppe", "loupe", "sablier", "dechire", "course", "vide"]) assert.ok(sc.includes(`mode === "${m}"`) || m === "vide", "mode " + m);
  assert.ok(!/etat\("triste"|etat\("boude"/.test(sc), "jamais tristes ni boudeurs");
  assert.ok(idx.includes('mcEcran("main.inv .lead", "course");') && orga.includes('mcEcran(".panel .lead", "course");'), "course : ouverture d'un lien court, chargement des réponses");
  assert.ok(cr.includes('if($(".panel .empty")) mcEcran(".panel .empty", "vide");'), "boîte vide : historique vide");
  assert.ok(!/<script/i.test(p404), "404 : aucun script");
  assert.ok(p404.includes('<div class="mc404" aria-hidden="true"><svg class="mc-chat mc-lilas"'), "404 : le vrai dessin de Lilas, décoratif");
  assert.ok(/@media \(prefers-reduced-motion:reduce\)\{\.mc404 \[data-p="tete"\]\{animation:none\}\}/.test(p404), "404 : animation coupée par « moins de mouvement »");
  assert.ok(gzipSync(p404).length < 12000, `404 : ${gzipSync(p404).length} octets compressés`);
});

await test("Lot 2 terminé : chaque occasion a sa famille de chatons, sauf « mariage » et « pardon » (jamais de famille sans décision)", () => {
  const idx = readFileSync(RACINE + "index.html", "utf8"), F = Function("return " + idx.match(/const MC_FAMILLES = (\{[\s\S]*?\});/)[1])();
  assert.deepEqual(Object.keys(L.OCC).filter(o => !F[o]).sort(), ["mariage", "pardon"]);
});

await test("Skill ose-design : section des mascottes (format des pièces, règle du vrai refus, poids, fichiers séparés pour les lots suivants)", () => {
  const sk = readFileSync(RACINE + ".claude/skills/ose-design/SKILL.md", "utf8");
  assert.ok(sk.includes("## 2 duovicies. Mascottes Lilas et Praline"));
  for(const p of MASCOTTE.pieces.filter(p => p !== "regard" && p !== "effets")) assert.ok(sk.includes("`" + p + "`"), `pièce ${p} documentée`);
  assert.ok(sk.includes("jamais de bouderie ni de tristesse") && sk.includes("sous 10 Ko compressés") && sk.includes("fichiers séparés"));
});

titre("65. Création : « Personnaliser davantage » en accordéon");

await test("Une seule section ouverte (name partagé + repli en JS), défilement doux jusqu'au titre à l'ouverture par la personne, instantané avec « moins de mouvement »", () => {
  const cr = readFileSync(RACINE + "app/creer.js", "utf8").replace(/\r\n/g, "\n"), css = readFileSync(RACINE + "app/creer.css", "utf8");
  assert.ok(cr.includes('<details class="sec" name="perso" data-sec="${key}"'), "name commun");
  assert.equal((cr.match(/<details /g) || []).length, 2, "aucune autre section dépliable dans la création");
  assert.ok(cr.includes('$$("details[data-sec]").forEach(o=>{ if(o!==d && o.open) o.open=false; });'), "repli : les autres se ferment");
  assert.ok(cr.includes('S.open=new Set([d.dataset.sec]);') && cr.includes('S.open=new Set([key]);') && !cr.includes("S.open.add("), "une seule section retenue");
  assert.ok(cr.includes('behavior: REDUCED ? "auto" : "smooth"'), "moins de mouvement : instantané");
  assert.ok(cr.includes('if(voulu===d.dataset.sec){ voulu=""; secDefiler(d); }'), "défilement seulement à l'ouverture par la personne (pas au rendu)");
  assert.ok(/\.sec\{[^}]*scroll-margin-top/.test(css), "titre pas collé au bord");
});

titre("66. Bouton retour du téléphone");

await test("Création : une entrée d'historique par écran (accueil, 1, 2, 3, 4), reculer revient sur ces entrées, l'adresse ne change jamais", async () => {
  const P = chargerPage(), H = P.history, S = () => P.lire("S"), go = P.lire("go");
  await P.lire("route")();
  assert.deepEqual(H.state, { ose: 1, ecran: "home", c: 0 }, "premier écran marqué, sans entrée ajoutée");
  assert.equal(H.length, 1);
  go(1); P.lire("applyTemplate")("rdv"); go(2); go(3);
  assert.deepEqual(H.pile.map(e => e.state.ecran), ["home", 1, 2, 3], "une entrée par écran");
  assert.equal(P.location.hash, "", "adresse inchangée");
  go(4); assert.deepEqual(H.state, { ose: 1, ecran: 4, c: 4 });
  go(2); assert.deepEqual(H.deplacements, [-2], "« Modifier » vers l'étape 2 : on revient sur les entrées existantes (pas de nouvelle entrée)");
  assert.equal(S().step, 2);
  // Saut en avant (depuis l'accueil, un modèle de saison ouvre l'étape 2) : les écrans traversés sont ajoutés
  const P2 = chargerPage(); await P2.lire("route")(); P2.lire("applyTemplate")("rdv"); P2.lire("go")(2);
  assert.deepEqual(P2.history.pile.map(e => e.state.ecran), ["home", 1, 2], "retour depuis l'étape 2 = le choix du modèle, puis l'accueil");
  // Page rechargée sur un écran avancé : le formulaire est vide, on repart du premier écran (jamais une étape sans modèle)
  assert.equal(P.lire("navSur")(3), 3);
  const P3 = chargerPage(); assert.equal(P3.lire("navSur")(3), 1);
});

await test("Entrées d'historique sans changer l'adresse (#i= #s= #g= #ga= intacts), panneaux refermés au retour, liens « Retour » qui reviennent en arrière, aucun piège", () => {
  const idx = readFileSync(RACINE + "index.html", "utf8").replace(/\r\n/g, "\n"), cr = readFileSync(RACINE + "app/creer.js", "utf8").replace(/\r\n/g, "\n");
  const pushs = [...(idx + cr).matchAll(/history\.(pushState|replaceState)\(([^;]*)\)/g)].map(m => m[2]);
  for(const p of pushs) assert.ok(/location\.(href|pathname)/.test(p), "chaque entrée garde l'adresse : " + p);
  assert.ok(idx.includes('history.pushState({ose:1, ...etat}, "", location.href)'), "pushState : adresse exacte, fragment compris");
  assert.ok(idx.includes('const PANNEAU="body > .sheet, body > .scan-vue";'), "panneaux : feuilles et vue du scanner");
  assert.ok(idx.includes('document.dispatchEvent(new KeyboardEvent("keydown", {key:"Escape", bubbles:true}));'), "retour = Échap (chaque panneau, scanner compris, sait se fermer et couper la caméra)");
  assert.ok(idx.includes("else if(!ouvert && st && st.panneau) history.back();"), "fermé par son bouton : son entrée est retirée");
  assert.ok(idx.includes('const a=e.target.closest && e.target.closest("a.retour");') && idx.includes("if(a && navEtat()?.retour){ e.preventDefault(); history.back(); }"), "« Retour » de Mes invitations, de l'exemple, du tableau");
  assert.ok(idx.includes("if(location.hash!==NAV.hash) return;"), "changement d'adresse : la route s'en charge");
  assert.ok(cr.includes("if(e.target.open && !(st && st.perso)) navPousser(") && cr.includes("else if(!e.target.open && st && st.perso) history.back();"), "« Personnaliser davantage » : une entrée, refermé au retour");
  // Aucune entrée ajoutée au premier écran : depuis l'accueil, le retour quitte le site
  assert.ok(idx.includes('else if(premier && history.replaceState){ history.replaceState({ose:1, ecran:S.step, c:0}, "", location.href);'), "premier écran : l'entrée est seulement marquée");
  // Scanner et feuilles : bien ajoutés au corps de la page (ce que surveille le retour)
  const sc = readFileSync(RACINE + "app/scanner.js", "utf8");
  assert.ok(sc.includes('d.className="sheet"') && sc.includes('v.className="scan-vue"') && /document\.body\.appendChild\(v\)/.test(sc));
  assert.ok(sc.includes('const onKey=e=>{ if(e.key==="Escape") scanFin(); };'), "vue du scanner : Échap coupe la caméra");
});

titre("67. Partager en story (côté personne invitée)");

// app/story.js chargé hors navigateur : fausse page minimale, couleurs et accents de la vraie page
const STORY = (() => {
  const src = readFileSync(RACINE + "app/story.js", "utf8"), w = {};
  Function("window", "document", "THEMES", "accentVars", "oseLoaded", "DECOR", "Decor", "Tx", src)(w, { head: { insertAdjacentHTML(){} } }, PAGE.lire("THEMES"), PAGE.lire("accentVars"), () => {}, PAGE.lire("DECOR"), PAGE.lire("Decor"), PAGE.lire("Tx"));
  return w.Story;
})();
// Les dessins de l'invitation (app/creer.js), comme dans la page
const KIT = Object.fromEntries(["imageTheme", "svgImage", "sceneImageSVG", "sprinkle", "drawEnvelope", "banner", "handText", "rrect", "paperCard"].map(n => [n, PAGE.lire(n)]));
// Contexte de dessin qui note tout le texte dessiné
const ctxNoteur = () => {
  const textes = [], px = () => +(/(\d+)px/.exec(c.font) || [0, 40])[1];
  const c = new Proxy({ font: "", textes }, { get: (o, k) => k in o ? o[k] : k === "fillText" || k === "strokeText" ? (t => textes.push(String(t)))
    : k === "measureText" ? (t => ({ width: String(t).length * px() * .55 })) : () => {}, set: (o, k, v) => { o[k] = v; return true; } });
  return c;
};
const FAMILLES_STORY = { amour: "On a rendez-vous 💕", noel: "J'y serai ! 🎄", reveillon: "J'y serai ! 🥂", galette: "J'y serai ! 👑", anniv: "J'y serai ! 🎂",
  famille: "J'y serai ! 💐", bebe: "J'y serai ! 🍼", paques: "J'y serai ! 🐣", amis: "J'y serai ! 🎉", musique: "J'y serai ! 🎶", halloween: "J'y serai ! 🎃",
  honneur: "J'ai accepté 🎀", annonce: "J'ai hâte de savoir ✨", surprises: "Surprise acceptée 🤫", neutre: "C'est oui ✨", "": "C'est oui ✨" };

await test("Textes validés selon la famille de l'occasion (jamais « J'ai dit oui »), prénom seulement si la case est cochée, jamais pour Annonce et Surprises", () => {
  const T = (fam, o = {}) => STORY.texte({ fam, prenom: "Alex", groupe: false, ...o }, !!o.p);
  for(const [f, t] of Object.entries(FAMILLES_STORY)) assert.equal(T(f), t, f);
  assert.equal(T("amour", { p: 1 }), "J'ai rendez-vous avec Alex 💕");
  assert.equal(T("noel", { p: 1 }), "J'y serai, Alex ! 🎄");
  assert.equal(T("honneur", { p: 1 }), "J'ai accepté, Alex 🎀");
  assert.equal(T("neutre", { p: 1 }), "J'y serai, Alex ! ✨");
  assert.equal(T("annonce", { p: 1 }), "J'ai hâte de savoir ✨"); assert.equal(T("surprises", { p: 1 }), "Surprise acceptée 🤫");
  assert.ok(!STORY.prenomPossible({ fam: "annonce", prenom: "Alex" }) && !STORY.prenomPossible({ fam: "surprises", prenom: "Alex" }) && STORY.prenomPossible({ fam: "amour", prenom: "Alex" }));
  assert.equal(T("anniv", { groupe: true }), "Je viens ! 🎂"); assert.equal(T("anniv", { groupe: true, p: 1 }), "Je viens chez Alex ! 🎂");
  const src = readFileSync(RACINE + "app/story.js", "utf8");
  assert.ok(!/dit oui/i.test(src), "jamais « J'ai dit oui » (se lit comme une annonce de fiançailles)");
  for(const f of new Set(Object.values(Function("return " + readFileSync(RACINE + "index.html", "utf8").match(/const MC_FAMILLES = (\{[\s\S]*?\});/)[1])())))
    assert.ok(f in FAMILLES_STORY, "famille " + f + " a son texte");
});

await test("L'image ne reçoit et ne dessine aucune donnée de l'invitation : ni lien, ni message, ni date, ni heure, ni lieu, ni groupe ; prénom seulement sur demande", async () => {
  const d = INV({ m: "Message secret de l'Exemple", mh: 1, d: "2027-06-12", h: "19:30", l: { v: "v", x: "Café de l'Exemple" }, mc: 1, c: "sms", ci: "06 00 00 00 01", ac: "ocean" });
  const info = PAGE.lire("storyInfo")(d, { id: "AAAAAAAAAAAAAAAAAAAAAA", key: "BBBBBBBBBBBBBBBBBBBBBB" });
  assert.deepEqual(Object.keys(info).sort(), ["ac", "chats", "em", "fam", "groupe", "occ", "prenom", "th"], "seulement ces champs");
  assert.deepEqual(info, { th: "amour", ac: "ocean", occ: "date", em: "", fam: "amour", chats: true, groupe: true, prenom: "Alex" });
  const interdits = ["Message secret", "2027", "06-12", "12 juin", "19:30", "19 h", "Café de l'Exemple", "06 00", "#i=", "#s=", "#g=", "http", "AAAAAAAA", "BBBBBBBB", "Sam", "rendez-vous avec moi"];
  for(const [avecPrenom, emoji] of [[false, true], [true, true], [false, false]]){
    const c = ctxNoteur(); await STORY.dessiner(c, { ...info, groupe: false }, { avecPrenom, emoji, chats: null }, KIT);
    const tout = c.textes.join(" | ");
    for(const x of interdits) assert.ok(!tout.includes(x), `« ${x} » dessiné : ${tout}`);
    assert.ok(tout.includes("Crée la tienne sur osedemander.fr"), "signature");
    assert.equal(tout.includes("Alex"), avecPrenom, "prénom seulement si la case est cochée");
    if(!emoji) assert.ok(!/\p{Extended_Pictographic}/u.test(tout.replace("💌", "")), "repli : texte sans emoji s'il ne s'affiche pas (le cachet de l'enveloppe mis à part)");
    assert.ok(tout.includes("Invitation acceptée"), "talon du billet");
    assert.ok(!/\b[A-Z]\b(?! )/.test(c.textes.filter(s => s.length === 1).join("")), "jamais d'initiale sur le cachet");
  }
  // Après le Oui d'un groupe : aucune information du groupe ne passe
  const cg = ctxNoteur(); await STORY.dessiner(cg, info, { avecPrenom: false, emoji: true, chats: null }, KIT);
  assert.equal(cg.textes.join(" ").replace(/\u00A0/g, " "), ["💌", "Je viens ! 💕", "Invitation acceptée", "💕", "Crée la tienne sur osedemander.fr"].join(" "), "groupe : cachet, phrase, talon, emoji, signature, rien d'autre");
});

await test("Emoji : repli propre quand la police emoji du système ne l'affiche pas (carré vide ou dessin gris)", () => {
  const fab = rgb => () => ({ getContext: () => ({ fillText(){}, getImageData: () => ({ data: Uint8ClampedArray.from({ length: 48 * 48 * 4 }, (_, i) => i % 4 === 3 ? 255 : rgb[i % 4]) }) }) });
  assert.equal(STORY.emojiVisible(fab([200, 30, 90]), "💕"), true, "emoji en couleur : gardé");
  assert.equal(STORY.emojiVisible(fab([90, 90, 90]), "💕"), false, "dessin gris ou carré : retiré");
  assert.equal(STORY.emojiVisible(() => { throw new Error(); }, "💕"), false);
  assert.equal(STORY.sansEmoji("J'y serai, Alex ! 🎄"), "J'y serai, Alex !");
  assert.equal(STORY.sansEmoji("On a rendez-vous 💕"), "On a rendez-vous");
});

await test("PNG nettoyé : aucun bloc de texte ni de métadonnées (tEXt, iTXt, zTXt, eXIf, tIME…), l'image elle-même intacte", () => {
  const bloc = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(type, 4, "latin1"); Buffer.from(data).copy(b, 8); return b; };
  const ihdr = bloc("IHDR", Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0])), idat = bloc("IDAT", Buffer.from([1, 2, 3])), iend = bloc("IEND", Buffer.alloc(0));
  const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ihdr, bloc("tEXt", Buffer.from("Comment\0Café de l'Exemple")), bloc("iTXt", Buffer.from("XML:com.adobe.xmp\0\0\0\0\0Alex")),
    bloc("zTXt", Buffer.from("Author\0\0x")), bloc("eXIf", Buffer.from("MM\0*Exemple")), bloc("tIME", Buffer.alloc(7)), bloc("pHYs", Buffer.alloc(9)), idat, iend]);
  const out = Buffer.from(STORY.pngPropre(new Uint8Array(png)));
  assert.deepEqual(out, Buffer.concat([png.subarray(0, 8), ihdr, idat, iend]));
  for(const x of ["tEXt", "iTXt", "zTXt", "eXIf", "tIME", "Exemple", "Alex"]) assert.ok(!out.includes(x), x);
  assert.equal(STORY.pngPropre(new Uint8Array([1, 2, 3])), null, "pas un PNG : rien");
  const src = readFileSync(RACINE + "app/story.js", "utf8");
  assert.ok(src.includes('const propre = brut && pngPropre(new Uint8Array(await brut.arrayBuffer()));'), "toujours appliqué avant le partage");
});

await test("Bouton secondaire après le Oui (simple, groupe, rappel) et sur les Reçues acceptées ; partage du fichier, sinon téléchargement ; rien n'est envoyé", () => {
  const src = readFileSync(RACINE + "app/story.js", "utf8"), gi = readFileSync(RACINE + "app/groupe-invite.js", "utf8"), cr = readFileSync(RACINE + "app/creer.js", "utf8");
  assert.ok(gi.includes('${c.r==="o" ? storyBtnHTML() : ""}'), "groupe : seulement après « Je viens »");
  assert.ok(cr.includes('${it.rep==="o" ? storyBtnHTML("recue", "btn sm") : ""}'), "Reçues : acceptées seulement");
  assert.ok(src.includes("navigator.canShare({files: [fichier()]})") && src.includes('download="ose-demander-story.png"'), "partage du fichier ou téléchargement");
  assert.ok(!/fetch\(|XMLHttpRequest|sendBeacon|createShort|encodeData|location\./.test(src), "aucun envoi, aucun lien");
  assert.ok(src.includes('<input type="checkbox" id="storyPrenom">'), "case du prénom décochée par défaut");
  const v = (src.match(/oseLoaded\("story", "([0-9a-f]{10})"\)/) || [])[1];
  assert.ok(v && readFileSync(RACINE + "sw.js", "utf8").includes(`"./app/story.js?v=${v}"`) && CSP.FICHIERS.some(x => x.chemin === "app/story.js"), "versionné, précaché");
  assert.ok(gzipSync(src).length < 6000, `${gzipSync(src).length} octets compressés`);
  assert.ok(gzipSync(gi).length < 5000, `groupe-invite.js : ${gzipSync(gi).length} octets compressés`);
});

await test("Reçues : thème et accent gardés (couleurs de la story), validés ; les anciennes entrées sans eux restent valides", async () => {
  const lien = "http://localhost:8000/#i=" + await L.encodeData(INV());
  const ent = PAGE.lire("recueEntry")(INV({ ac: "ocean" }), lien);
  assert.equal(ent.th, "amour"); assert.equal(ent.ac, "ocean");
  const valid = PAGE.lire("validRecue"), base = { id: "abcdef12", from: "Alex", to: "Sam", occ: "date", when: [["2027-06-12", "19:30"]], link: "http://localhost:8000/#i=abc", created: "2026-11-27T10:00:00.000Z", link: lien };
  assert.ok(valid(base), "ancienne entrée");
  assert.ok(valid({ ...base, th: "amour", ac: "ocean" }));
  assert.ok(!valid({ ...base, th: "inconnu" }) && !valid({ ...base, ac: "#FF0000" }), "valeurs inconnues refusées");
});

titre("68. Mentions légales en sections dépliables");

// Empreinte du texte légal (balises retirées, espaces réduits), hors encadré « L'essentiel », bouton et script.
// À mettre à jour seulement quand un texte légal change volontairement (jamais pour la présentation).
const TEXTE_LEGAL_SHA = "b027b6924a6d0f9cd50859cd7eb5d9efb908ca38f92d97502332f71b5cbc9548"; // 2026-12-03 : image « Vertical », plus de « story » côté expéditeur
const texteLegal = html => html.slice(html.indexOf("<main>"), html.indexOf("</main>")).replace(/\r\n/g, "\n")
  .replace(/<aside class="essentiel"[\s\S]*?<\/aside>/, "").replace(/<p class="ml-outils"[\s\S]*?<\/p>/, "").replace(/<script>[\s\S]*?<\/script>/, "")
  .replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

await test("Aucun texte légal supprimé ni modifié : seulement la présentation (empreinte du texte identique)", () => {
  assert.equal(createHash("sha256").update(texteLegal(lireFichier("mentions-legales.html"))).digest("hex"), TEXTE_LEGAL_SHA);
});

await test("Encadré « L'essentiel » toujours visible ; chaque section dans un <details> ouvert sans JavaScript, plusieurs à la fois ; impression complète", () => {
  const h = lireFichier("mentions-legales.html").replace(/\r\n/g, "\n"), main = h.slice(h.indexOf("<main>"), h.indexOf("</main>"));
  const ess = main.slice(main.indexOf('<aside class="essentiel"'), main.indexOf("</aside>"));
  assert.ok(main.indexOf('<aside class="essentiel"') < main.indexOf("<details"), "en haut, hors des sections");
  for(const x of ["Rien n'est stocké en clair en ligne", "Aucun suivi", "Pas de compte", 'href="/supprimer-mes-donnees/"', "href=\"mailto:"]) assert.ok(ess.includes(x), x);
  assert.equal((ess.match(/<li>/g) || []).length, 5, "5 lignes");
  const h2 = [...main.matchAll(/<h2[^>]*>/g)].length - 1, sec = [...main.matchAll(/<details class="ml-sec" open><summary><h2/g)].length;
  assert.equal(sec, h2, "chaque section (h2) dans un <details>, avec son titre visible");
  assert.equal([...main.matchAll(/<h3/g)].length, [...main.matchAll(/<details class="ml-sub" open><summary><h3/g)].length, "chaque sous-section aussi");
  assert.equal([...main.matchAll(/<details(?![^>]* open)/g)].length, 0, "sans JavaScript : tout est ouvert");
  assert.ok(!/<details[^>]* name=/.test(main), "pas d'accordéon exclusif");
  assert.ok(/<p class="ml-outils" hidden>/.test(main), "bouton caché sans JavaScript");
  assert.ok(h.includes("@media print{.ml-outils{display:none}") && h.includes("details::details-content{content-visibility:visible;display:block}"), "impression : tout s'affiche");
  const js = main.slice(main.indexOf("<script>"));
  assert.ok(js.includes('addEventListener("beforeprint"') && js.includes('addEventListener("afterprint"'), "impression : ouvert le temps d'imprimer");
  assert.ok(js.includes('b.textContent=t?"Tout replier":"Tout afficher"') && js.includes('b.setAttribute("aria-expanded",t)'), "Tout afficher / Tout replier, état annoncé");
  assert.ok(js.includes('for(let e=c;e;e=e.parentElement)if(e.tagName==="DETAILS")e.open=true;c.scrollIntoView()'), "ancre : sa section (et sa section parente) s'ouvre");
  assert.ok(js.includes('addEventListener("hashchange"') && js.includes("a[href^=\"#\"]"), "liens internes aussi");
});

await test("Chaque lien vers une ancre des mentions légales (site, appli, pages fabriquées) mène à un identifiant qui existe", () => {
  const ml = lireFichier("mentions-legales.html"), ids = new Set([...ml.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]));
  const sources = ["index.html", ...readdirSync(RACINE + "app").filter(n => n.endsWith(".js")).map(n => "app/" + n), "outils/pages.mjs", ...Object.keys(FAB)];
  const ancres = new Set();
  for(const s of sources){ const c = FAB[s] ?? lireFichier(s); for(const m of c.matchAll(/mentions-legales\.html#([a-z0-9-]+)/g)) ancres.add(m[1]); }
  assert.ok(ancres.size >= 3, [...ancres].join(", "));
  for(const a of ancres) assert.ok(ids.has(a), `#${a} introuvable dans les mentions légales`);
});

titre("69. Mascottes : Praline endormie sur le logo de l'accueil");
await test("Place réservée contre le « ? » (accueil seulement), hors du lien du logo, sans écart ajouté : logo et boutons ne bougent pas", () => {
  const cr = readFileSync(RACINE + "app/creer.js", "utf8").replace(/\r\n/g, "\n"), css = readFileSync(RACINE + "app/creer.css", "utf8");
  assert.ok(cr.includes('const accueil = !onHistory && S.step==="home";') && cr.includes('<div class="top-logo">${logoHTML(seasonToday(), S.anim!=="0")}<span class="mc-logo" aria-hidden="true"></span></div>'), "sœur du lien, jamais dedans, aria-hidden");
  assert.ok(css.includes(".top-home{column-gap:0}") && css.includes(".mc-logo{position:relative;flex:none;width:28px;"), "28 px pris sur les 30 px libres entre logo et boutons (largeur de la page : 600 px)");
  assert.ok(css.includes(".mc-logo::after{content:\"\";position:absolute;inset:-9px 0 -12px}"), "zone tactile agrandie vers le haut et le bas seulement (ni vers le logo, ni vers les boutons)");
});
await test("Praline endormie : dessin décoratif sans texte ni identifiant, accessoire de saison (le sien, sinon celui de Lilas), immobile si moins de mouvement", () => {
  const env = { window: { Mascotte: MASCOTTE }, document: { head: { insertAdjacentHTML(){} }, createElement(){ return {}; } }, matchMedia: () => ({ matches: false }), oseLoaded(){} };
  new Function("window", "document", "matchMedia", "oseLoaded", "Mascotte", readFileSync(RACINE + "app/mascotte-accueil.js", "utf8"))(env.window, env.document, env.matchMedia, env.oseLoaded, MASCOTTE);
  const MA = env.window.MascotteAccueil, svg = MA._boule([["tete", MASCOTTE.accessoire("noel", "praline", "tete")]]);
  assert.ok(svg.startsWith('<svg class="mca-boule mc-praline" viewBox="0 0 64 46" aria-hidden="true" focusable="false">'));
  assert.ok(!/\sid=|<text|<title/.test(svg), "ni identifiant ni texte");
  assert.ok(svg.includes(MASCOTTE.accessoire("noel", "praline", "tete")), "accessoire posé sur la tête");
  for(const p of ["souffle", "queue", "tete", "dort-g", "oeil-g", "baille"]) assert.ok(svg.includes(`data-b="${p}"`), p);
  const ma = readFileSync(RACINE + "app/mascotte-accueil.js", "utf8"), cr = readFileSync(RACINE + "app/creer.js", "utf8");
  assert.ok(cr.includes('accs.push([k, Mascotte.accessoire(fam, "praline", k) || Mascotte.accessoire(fam, qui, k)])'), "même calendrier que Lilas");
  for(const [p, [fam, qui, k]] of Object.entries(Function("return " + cr.match(/const MC_SAISON = (\{[^;]*\});/)[1])())) assert.ok((MASCOTTE.accessoire(fam, "praline", k) || MASCOTTE.accessoire(fam, qui, k)).includes("<"), p + " : accessoire de Praline");
  assert.ok(ma.includes('vit = energie !== "0" && !reduit();') && ma.includes(".mca-vit [data-b=\"souffle\"]{animation:mca-souffle 4.2s"), "respiration seulement quand ça bouge");
  assert.ok(ma.includes("@media (prefers-reduced-motion:reduce){.mca-boule,.mca-boule *,.mca-bulle{animation:none!important}.mca-bulle{display:none}}"));
  for(const [, corps] of ma.matchAll(/@keyframes [\w-]+\{([\s\S]*?)\}\n/g)) assert.ok(!/(?:^|[{;])\s*(?:left|top|width|height|margin)\s*:/.test(corps), "keyframes : transform et opacity seulement");
  assert.ok(gzipSync(readFileSync(RACINE + "app/mascotte-accueil.js")).length < 5000, "poids dans son propre fichier, pas dans mascotte.js");
});
await test("Coucou de Lilas : une seule fois en arrivant sur l'accueil, bulle « Coucou ! » 2 s, aria-hidden ; jamais immobile ni en boucle", () => {
  const ma = readFileSync(RACINE + "app/mascotte-accueil.js", "utf8"), cr = readFileSync(RACINE + "app/creer.js", "utf8").replace(/\r\n/g, "\n");
  assert.ok(cr.includes("if(mcArrivee){ mcArrivee=false; MascotteAccueil.coucou(l, z, mcEnergie()); }") && cr.includes('mcAccueilVider(); if(S.step==="home") mcAccueilPoser(); else mcArrivee=true;'), "à l'arrivée seulement");
  assert.ok(ma.includes('if(energie === "0" || reduit()) return;'), "ni coucou ni bulle si immobile");
  assert.ok(ma.includes('b.textContent = Tx("Coucou\\u00A0!");') && ma.includes("ensuite(() => b.classList.add(\"mca-fin\"), 2350);"), "texte posé en texte, retiré après 2 s");
  assert.ok(cr.includes('z.className="mc-zone mc-z-billet mc-touchable"; z.setAttribute("aria-hidden","true");'), "bulle dans la zone aria-hidden");
  assert.ok(!/setInterval/.test(ma), "aucune boucle");
});

/* =========================================================
   70. Textes affichés : tous passent par Tx() (traduction, lang/en.json), affichage français inchangé
   ========================================================= */
titre("70. Textes affichés (Tx)");
{
  const { textesEnDur } = await import("./textes.mjs");
  const { relever, empreinte } = await import("./affichage.mjs");
  // Tables de données : textes français de référence, traduits à l'affichage par leur valeur (Tx(o.label))
  const TABLES = ["OCCASIONS", "SEASONS", "LOGO_PERIODS", "THEMES", "ACCENTS", "MSG_SUGG", "NO_MODES", "NO_TONES", "CHANNELS", "STEP_TITLES",
    "LINK_PHRASES", "LINK_INTRO", "REFUSE_CHOICES", "LINK_ERRORS", "TEMPLATES", "HOME_CATS", "OCC_PAGES", "GRP_TEXTES", "ORGA_TEXTES",
    "SCAN_TEXTES", "DEMO_TEXTES", "MCGR_TEXTES", "EMO"];
  // Ce qui ressemble à du texte sans en être (avec la raison)
  const PAS_DU_TEXTE = [
    [/px "|cursive|sans-serif/, "police d'un canevas"],
    [/^`-PT\$\{m\}M`$/, "durée d'une alerte .ics"],
    [/^(Amour|Autre)$/, "identifiant de catégorie (HOME_CATS, MSG_SUGG)"],
    [/^réponse$/, "message d'erreur interne (sw.js)"],
    [/^Témoin$/, "réponse témoin chiffrée, jamais affichée (groupe-commun.js)"],
    [/^(Français|English|Language|Prefer English\?|Switch to English|No thanks)$/, "choix de la langue : chaque langue écrite dans sa langue, proposition toujours en anglais"]
  ];
  const ignorer = t => PAS_DU_TEXTE.some(([re]) => re.test(t));
  const fichiers = ["index.html", "sw.js", ...readdirSync(RACINE + "app").filter(f => f.endsWith(".js")).map(f => "app/" + f)];
  await test("Aucun texte affiché écrit en dur : chacun passe par Tx(), Tl() ou une table de données", () => {
    const restes = [];
    for(const f of fichiers){
      let src = readFileSync(RACINE + f, "utf8").replace(/\r\n/g, "\n");
      if(f.endsWith(".html")) src = src.slice(src.indexOf("<script>") + 8, src.lastIndexOf("</script>"));
      for(const r of textesEnDur(src, { tables: TABLES, ignorer })) restes.push(`${f} (ligne ${r.ligne} du script) [${r.genre}] ${r.texte.slice(0, 90)}`);
    }
    assert.deepEqual(restes, [], "textes à passer par Tx()");
  });
  await test("Le repérage des textes en dur voit bien les textes (et seulement eux)", () => {
    const vus = src => textesEnDur(src).map(r => r.texte);
    assert.deepEqual(vus('toast("Lien copié"); toast(Tx("Lien copié"));'), ["Lien copié"]);
    assert.deepEqual(vus('h=`<p class="hint">Indice : ${esc(x)}</p><b>${Tx("Oui")}</b>`;'), ["Indice : \u0001"]);
    assert.deepEqual(vus('h=`<button aria-label="Fermer le panneau">${Tx("Fermer")}</button>`;'), ["Fermer le panneau"]);
    assert.deepEqual(vus('t=`Notification envoyée à ${who}.`;').length, 1);
    assert.deepEqual(vus('el.className="btn sm primary"; k="ose-recues"; q=document.querySelector(".hist .rep"); r=/a"b/g; s="x";'), []);
  });
  await test("Tx : variables remplacées telles quelles, une seule fois ; même fonction dans index.html et sw.js", () => {
    const Tx = PAGE.lire("Tx");
    assert.equal(Tx("Pour {pour}"), "Pour {pour}");
    assert.equal(Tx("Pour {pour}, de {de}", { pour: "Sam", de: "Alex" }), "Pour Sam, de Alex");
    assert.equal(Tx("{a} et {b}", { a: "{b}", b: "$&" }), "{b} et $&", "pas de seconde substitution, pas de motif spécial");
    assert.equal(Tx("{n} sur {total}", { n: 0, total: 3 }), "0 sur 3");
    assert.equal(Tx("{inconnu}", {}), "{inconnu}");
    const fn = (src, nom) => { const i = src.indexOf(`function ${nom}(`); return src.slice(i, src.indexOf("\n}\n", i) > 0 && nom !== "Tx" ? src.indexOf("\n}\n", i) : src.indexOf("\n", i)).replace(/\s/g, ""); };
    const sw = readFileSync(RACINE + "sw.js", "utf8").replace(/\r\n/g, "\n"), page = readFileSync(RACINE + "index.html", "utf8").replace(/\r\n/g, "\n");
    for(const nom of ["Tx", "langValider"]){ assert.ok(fn(page, nom).length > 40, nom); assert.equal(fn(sw, nom), fn(page, nom), `${nom} : même fonction`); }
  });
  await test("Affichage français identique au relevé de référence (tests/affichage-fr.json : 2 400 écrans et textes)", async () => {
    const ref = JSON.parse(readFileSync(RACINE + "tests/affichage-fr.json", "utf8")), out = await relever();
    const differents = Object.keys(ref).filter(k => k in out && empreinte(out[k]) !== ref[k]);
    const absents = Object.keys(ref).filter(k => !(k in out)), nouveaux = Object.keys(out).filter(k => !(k in ref));
    assert.ok(Object.keys(ref).length > 2000);
    assert.deepEqual(differents, [], "écrans changés (si c'est voulu : node tests/affichage.mjs --ecrire)");
    assert.deepEqual(absents, [], "relevés disparus");
    assert.deepEqual(nouveaux, [], "nouveaux relevés : node tests/affichage.mjs --ecrire");
    assert.ok(!Object.values(out).some(v => v.startsWith("ERREUR")), "aucun écran en erreur");
  });
}

/* =========================================================
   71. Langue : choix (appareil, sélecteur, ?lang=), lang/en.json validé strictement, dates, sw.js
   ========================================================= */
titre("71. Langue (français, anglais)");
{
  const { lire, valeur } = await import("./textes.mjs");
  const EN_JSON = JSON.parse(readFileSync(RACINE + "lang/en.json", "utf8"));
  // Anglais activé pour ces essais (sur le site, ANGLAIS_PRET reste false jusqu'à la fin de l'étape 3)
  const lang = (o = {}) => { const stockage = o.stockage || new Map(); if(!stockage.has("ose-anglais-test")) stockage.set("ose-anglais-test", "1");
    const P = chargerPage({ ...o, stockage }); P.ecrire("SEASON_TODAY", "2026-10-15"); return P; };
  await test("Anglais ouvert à tous (ANGLAIS_PRET) : appareil anglophone en anglais pour une invitation, proposition et sélecteur sur l'accueil, ?lang= retenu", () => {
    const sans = o => { const P = chargerPage(o); P.ecrire("SEASON_TODAY", "2026-10-15"); return P; }; // sans la clé d'essai
    assert.equal(PAGE.lire("ANGLAIS_PRET"), true, "étape 4 publiée");
    assert.equal(sans({ langues: ["en-US"], hash: "#i=" + REFERENCES[0].lien }).lire("LANG"), "en", "invitation : langue de l'appareil");
    assert.equal(sans({ langues: ["en-US"] }).lire("LANG"), "fr", "accueil sans choix : français");
    const st = new Map(); assert.equal(sans({ search: "?lang=en", stockage: st }).lire("LANG"), "en"); assert.equal(st.get("ose-lang"), "en");
    assert.equal(sans({ search: "?lang=fr", stockage: st }).lire("LANG"), "fr"); assert.equal(st.get("ose-lang"), "fr", "choix gardé");
    const P = sans({ langues: ["en-US"], stockage: new Map([["ose-demo-vu", "1"]]) }); P.lire("S").step = "home"; P.lire("renderCreator")();
    const h = P.zones["#app"].innerHTML;
    assert.ok(h.includes("lang-suggest") && h.includes("foot-langue"), "proposition et sélecteur");
  });
  await test("Pages légales en anglais (étape 6) : plus de « (in French) », liens vers /en/legal/ et /en/delete-my-data/ en anglais, adresses françaises inchangées", () => {
    for(const k of ["Mentions légales", "Confidentialité", "Supprimer mes données", "Signaler un abus", "En savoir plus"]) assert.ok(EN_JSON[k] && !/French/.test(EN_JSON[k]), k);
    assert.ok(!Object.values(EN_JSON).some(v => /\(in French\)/.test(v)), "aucun « (in French) »");
    const P2 = chargerPage(); P2.ecrire("EN", P2.lire("langValider")(EN_JSON)); P2.ecrire("LANG", "en");
    const u = P2.lire("urlL");
    assert.equal(u("mentions-legales.html#signaler"), "/en/legal/#signaler"); assert.equal(u("/mentions-legales.html#confidentialite"), "/en/legal/#confidentialite");
    assert.equal(u("/mentions-legales.html"), "/en/legal/"); assert.equal(u("/supprimer-mes-donnees/"), "/en/delete-my-data/");
    assert.equal(PAGE.lire("urlL")("mentions-legales.html#signaler"), "mentions-legales.html#signaler", "français : adresse inchangée");
    const f = P2.lire("footerHTML")({ logo: "" });
    assert.ok(f.includes('<a href="/en/legal/">Legal notice</a>') && f.includes('<a href="/en/legal/#confidentialite">Privacy</a>') && f.includes('<a href="/en/delete-my-data/">Delete my data</a>'), "pied de page anglais");
  });
  await test("Banderole des images : un prénom long rapetisse jusqu'à tenir dans la largeur (un mot trop long ne se coupe pas)", () => {
    let px = 0; const lignes = [];
    const ctx = { set font(f){ px = +f.match(/(\d+)px/)[1]; }, get font(){ return ""; }, measureText: t => ({ width: [...t].length * px * .5 }), fillText: t => lignes.push([t, [...t].length * px * .5]) };
    PAGE.lire("handText")(ctx, "Honored to accept, Maximilien-Alexandre 🎀", 540, 600, 760, 112, "#000", true);
    assert.ok(lignes.length <= 2 && lignes.every(([, w]) => w <= 760), JSON.stringify(lignes));
  });
  // Tous les textes français écrits dans le code (chaînes et gabarits sans variable) : les clés possibles de lang/en.json
  const CONNUS = new Set();
  for(const f of ["index.html", "sw.js", ...readdirSync(RACINE + "app").filter(f => f.endsWith(".js")).map(f => "app/" + f)]){
    let src = readFileSync(RACINE + f, "utf8").replace(/\r\n/g, "\n");
    if(f.endsWith(".html")) src = src.slice(src.indexOf("<script>") + 8, src.lastIndexOf("</script>"));
    const j = []; lire(src, 0, null, j);
    for(const t of j) if(t.k === "s" || !t.exprs.length){ try{ const v = valeur(src.slice(t.a, t.b)); if(typeof v === "string") CONNUS.add(v); }catch(e){} }
  }
  await test("lang/en.json : chaque entrée passe la validation et correspond à un texte français du code (aucune clé orpheline)", () => {
    const m = PAGE.lire("langValider")(EN_JSON), cles = Object.keys(EN_JSON).filter(k => k !== "_v");
    assert.ok(/^[0-9a-f]{10}$/.test(EN_JSON._v), "version posée par outils/csp.mjs");
    assert.deepEqual(cles.filter(k => !m.has(k)), [], "entrées refusées par la validation");
    assert.deepEqual(cles.filter(k => !CONNUS.has(k)), [], "clés sans texte français dans le code");
    console.log(`      (${cles.length} textes anglais)`);
  });
  await test("Validation stricte : chaînes seulement, rien qui devienne du HTML, mêmes variables et mêmes lignes, longueur bornée", () => {
    const V = PAGE.lire("langValider");
    const m = V({ "Pour {pour}": "For {pour}", "Oui": "<b>Yes</b>", "Non": "No &amp;", "De {de}": "From", "A|B": "A", "Court": "x".repeat(60),
      "Nombre": 3, "Vide": " ", "Guillemets": "Say \"yes\"", "Barre": "a\\b", "__proto__": "x" });
    assert.deepEqual([...m.keys()], ["Pour {pour}"]);
    assert.equal(V(null).size, 0); assert.equal(V([["a", "b"]]).size, 0); assert.equal(V("texte").size, 0);
    const Tx = PAGE.lire("Tx"); PAGE.ecrire("EN", m);
    try{ assert.equal(Tx("Pour {pour}", { pour: "Sam" }), "For Sam"); assert.equal(Tx("Oui"), "Oui", "non traduit : le français"); }
    finally{ PAGE.ecrire("EN", null); }
  });
  await test("Langue sans choix : invitation dans la langue de l'appareil, accueil en français avec « Prefer English? » (anglophone seulement)", () => {
    const code = "#i=" + REFERENCES[0].lien;
    assert.equal(lang({ langues: ["en-US", "fr"], hash: code }).lire("LANG"), "en", "invitation, appareil anglophone");
    assert.equal(lang({ langues: ["fr-FR", "en"], hash: code }).lire("LANG"), "fr", "invitation, appareil francophone");
    assert.equal(lang({ langues: ["en-GB"], hash: "#s=" + "A".repeat(22) + "." + "B".repeat(22) }).lire("LANG"), "en", "lien court");
    const A = lang({ langues: ["en-US"], stockage: new Map([["ose-demo-vu", "1"]]) });
    assert.equal(A.lire("LANG"), "fr", "accueil : français");
    const B = lang({ langues: ["en-US"] }); B.lire("S").step = "home";
    assert.ok(!B.lire("homeHTML")().includes("lang-suggest"), "première visite : la fenêtre de bienvenue propose la langue, pas la bannière (jamais les deux)");
    const h = A.lire("homeHTML")();
    assert.ok(h.startsWith('<aside class="lang-suggest" lang="en" aria-label="Language">') && h.includes("Prefer English?") && h.includes('href="/?lang=en"') && h.includes('id="langNon">No thanks'));
    assert.ok(!lang({ langues: ["fr-FR"] }).lire("homeHTML")().includes("lang-suggest"), "appareil francophone : rien");
    assert.ok(!lang({ langues: ["en-US"], stockage: new Map([["ose-lang", "fr"]]) }).lire("homeHTML")().includes("lang-suggest"), "français choisi : rien");
    assert.equal(lang({ langues: ["de-DE", "en"] }).lire("langAppareil")(), "fr", "seule la première langue de l'appareil compte");
  });
  await test("Choix gardé (sélecteur, ?lang=) : prioritaire partout ; ?lang= retiré de l'adresse", () => {
    const st = new Map([["ose-lang", "en"]]);
    assert.equal(lang({ stockage: st }).lire("LANG"), "en", "accueil en anglais si choisi");
    assert.equal(lang({ langues: ["en-US"], stockage: new Map([["ose-lang", "fr"]]), hash: "#i=" + REFERENCES[0].lien }).lire("LANG"), "fr", "le choix l'emporte sur l'appareil");
    const s2 = new Map(), P = lang({ search: "?lang=en", stockage: s2 });
    assert.equal(P.lire("LANG"), "en"); assert.equal(s2.get("ose-lang"), "en");
    assert.equal(lang({ search: "?lang=xx", stockage: new Map() }).lire("LANG"), "fr", "valeur inconnue ignorée");
    assert.ok(PAGE.lire("langDecider").toString().includes('history.replaceState(history.state, "", location.pathname + location.hash)'));
  });
  await test("Fenêtre de bienvenue (appareil anglophone, aucun choix) : « Français / English » en haut ; English retenu et tout réaffiché ; fermée sans choix : la bannière", () => {
    const d = readFileSync(RACINE + "app/demo.js", "utf8");
    assert.ok(d.includes('function demoAccueil(langue=anglaisActif() && !langChoisie() && langAppareil()==="en")'), "seulement sur un appareil anglophone sans choix");
    assert.ok(d.includes('data-lang="${l}" aria-pressed="${LANG===l}">${nom}</button>') && d.includes('[["fr", "Français"], ["en", "English"]]'), "deux boutons, chaque langue dans sa langue");
    assert.ok(d.includes("localStorage.setItem(LANG_KEY, l);") && d.includes("await langCharger(); renderCreator(); }") && d.includes("demoAccueil(true);"), "choix retenu, accueil et fenêtre réaffichés");
    assert.ok(d.includes('h.insertAdjacentHTML("beforebegin", langSuggestHTML())'), "fermée sans choix : la bannière ensuite");
    assert.ok(/\.demo-langue button\{min-height:44px\}/.test(d), "44 px");
  });
  await test("Sélecteur FR / EN dans le pied de page de l'accueil : deux liens sans script, langue active signalée, absent des pages statiques", () => {
    const h = lang({ stockage: new Map([["ose-lang", "en"]]) }).lire("footerHTML")({ logo: "", langues: true });
    assert.ok(h.includes('<nav class="foot-langue" aria-label="Langue">'), "libellé (traduit avec le reste)");
    assert.ok(h.includes('<a href="/?lang=fr" hreflang="fr" lang="fr" aria-label="Français">FR</a>'));
    assert.ok(h.includes('<a href="/?lang=en" hreflang="en" lang="en" aria-label="English" aria-current="true">EN</a>'));
    assert.ok(!PAGE.lire("footerHTML")({ logo: "" }).includes("foot-langue"), "pages statiques : pas encore (étape 5)");
    const css = readFileSync(RACINE + "app/creer.css", "utf8");
    assert.ok(/\.foot-langue a\{[^}]*min-height:44px/.test(css) && /\.lang-non\{[^}]*min-height:44px/.test(css) && /\.lang-suggest \.btn\.sm\{[^}]*min-height:44px/.test(css), "cibles de 44 px");
    assert.ok(!/^\.(site-foot|sf-)[^{]*foot-langue/m.test(css), "règles hors de celles copiées par outils/pages.mjs");
  });
  await test("Anglais chargé : textes traduits, le reste en français ; constantes relues à chaque affichage", () => {
    const P = lang({ stockage: new Map([["ose-lang", "en"]]) });
    P.ecrire("EN", P.lire("langValider")(EN_JSON));
    const h = P.lire("homeHTML")();
    assert.ok(h.includes("Got something to ask?") && h.includes("Do it differently.") && h.includes(">Yes</button>"));
    assert.equal(P.lire("SAFETY")(), "An invitation will never ask you for a password, a code or a payment.");
    assert.equal(typeof P.lire("GROUPE_ERREUR"), "function"); assert.equal(typeof P.lire("IMG_UNAVAILABLE"), "function");
    assert.ok(Object.getOwnPropertyDescriptor(P.lire("IMG_FORMATS").story, "label").get, "libellé relu");
    assert.ok(PAGE.lire("route").toString().includes("await langCharger();"), "traduction attendue avant le premier écran");
    assert.ok(PAGE.lire("route").toString().includes("const l=langDecider(); if(l!==LANG){ LANG=l; EN=null; langPret=null; }"), "langue redécidée à chaque écran (invitation ouverte depuis l'accueil)");
    assert.ok(PAGE.lire("langCharger").toString().includes("setTimeout(r, 3000)"), "3 s au plus, puis le français");
  });
  await test("Dates et heures : français inchangé ; anglais selon la variante de l'appareil (en-US, en-GB)", () => {
    const n = s => s.replace(/[  ]/g, " ");
    assert.equal(PAGE.lire("frDate")("2026-11-14"), "samedi 14 novembre"); assert.equal(PAGE.lire("frTime")("20:00"), "20 h"); assert.equal(PAGE.lire("frTime")("19:30"), "19 h 30");
    const US = lang({ langues: ["en-US"], stockage: new Map([["ose-lang", "en"]]) }), GB = lang({ langues: ["en-GB"], stockage: new Map([["ose-lang", "en"]]) });
    assert.equal(US.lire("frDate")("2026-11-14"), "Saturday, November 14"); assert.equal(n(US.lire("frTime")("20:00")), "8:00 PM");
    assert.equal(GB.lire("frDate")("2026-11-14"), "Saturday 14 November"); assert.equal(GB.lire("frTime")("20:00"), "20:00");
    US.ecrire("EN", US.lire("langValider")(EN_JSON));
    assert.equal(n(US.lire("Tx")("{date} à {heure}", { date: US.lire("frDate")("2026-11-14"), heure: US.lire("frTime")("20:00") })), "Saturday, November 14 at 8:00 PM");
  });
  // Étape 3 : tout est traduit
  const TEXTES_FR = new Map(); // texte français -> origine
  {
    for(const f of ["index.html", "sw.js", ...readdirSync(RACINE + "app").filter(f => f.endsWith(".js")).map(f => "app/" + f)]){
      let src = readFileSync(RACINE + f, "utf8").replace(/\r\n/g, "\n");
      if(f.endsWith(".html")) src = src.slice(src.indexOf("<script>") + 8, src.lastIndexOf("</script>"));
      const j = []; lire(src, 0, null, j);
      for(const t of j){
        if(!/\b(Tx|Tl|TlAcc)\(\s*$/.test(src.slice(Math.max(0, t.a - 8), t.a)) || (t.k === "t" && t.exprs.length)) continue;
        try{ const v = valeur(src.slice(t.a, t.b)); if(v.trim()) TEXTES_FR.set(v, f); }catch(e){}
      }
    }
    const P = chargerPage({ fichiers: ["scenes", "creer", "groupe-commun", "groupe-invite", "groupe-orga"] });
    const champs = (o, chemin, garder) => {
      if(typeof o === "string"){ if(garder(chemin) && /[A-Za-zÀ-ÿ]/.test(o)) TEXTES_FR.set(o, chemin); return; }
      if(Array.isArray(o)) o.forEach(x => champs(x, chemin, garder));
      else if(o && typeof o === "object") for(const [k, v] of Object.entries(o)) champs(v, chemin + "." + k, garder);
    };
    const T = n => P.lire(n);
    champs(T("OCCASIONS"), "OCCASIONS", c => /\.(cat|label|q)$/.test(c));
    champs(T("TEMPLATES"), "TEMPLATES", c => !/\.(id|occ|theme|cat|no|tone|ch|em|ac|an|mode|v|tn|n)$/.test(c));
    champs(T("HOME_CATS"), "HOME_CATS", c => !/\.(theme|id|ico)$/.test(c));
    for(const [n, re] of [["STEP_TITLES", /./], ["NO_MODES", /\.(t|d)$/], ["NO_TONES", /\.(t|lines|beg|giveUp|small|turn)$/], ["CHANNELS", /\.(t|ph)$/], ["REFUSE_CHOICES", /\.label$/],
      ["LINK_PHRASES", /./], ["LINK_INTRO", /./], ["LINK_ERRORS", /\.(t|p)$/], ["THEMES", /\.name$/], ["ACCENTS", /\.name$/], ["SEASONS", /\.ban$/], ["LOGO_PERIODS", /\.name$/], ["MSG_SUGG", /./], ["OCC_PAGES", /\.label$/]])
      champs(T(n), n, c => re.test(c));
    for(const [f, n] of [["app/groupe-invite.js", "GRP_TEXTES"], ["app/groupe-orga.js", "ORGA_TEXTES"], ["app/scanner.js", "SCAN_TEXTES"], ["app/demo.js", "DEMO_TEXTES"], ["app/mascotte-groupe.js", "MCGR_TEXTES"]]){
      const src = readFileSync(RACINE + f, "utf8"), m = src.match(new RegExp(`const ${n} = (\\{[\\s\\S]*?\\n?\\});`));
      champs(Function("return " + m[1])(), n, () => true);
    }
  }
  await test("Traduction complète : chaque texte affiché (Tx, Tl, tables de données) a son anglais dans lang/en.json", () => {
    assert.ok(TEXTES_FR.size > 1000, `${TEXTES_FR.size} textes`);
    const manquent = [...TEXTES_FR].filter(([k]) => !(k in EN_JSON)).map(([k, o]) => `${o} : ${k}`);
    assert.deepEqual(manquent, [], "textes sans anglais");
  });
  await test("Tous les écrans en anglais (2 400 relevés) : aucune erreur, aucun texte passé à Tx() sans anglais", async () => {
    const { relever } = await import("./affichage.mjs");
    const manques = new Set(), out = await relever({ anglais: true, manques });
    assert.deepEqual(Object.entries(out).filter(([, v]) => v.startsWith("ERREUR")).map(([k, v]) => k + " " + v.slice(0, 80)), []);
    assert.deepEqual([...manques], []);
    assert.ok(out["base enveloppe"].includes("Alex sent you an invitation") && out["base question"].includes(">Yes</button>"), "anglais bien affiché");
    assert.ok(out["2026-10-15 accueil"].includes("Got something to ask?") && out["historique envoyées"].includes("Sent"));
  });
  await test("Longueurs anglaises : questions ≤ 80, messages ≤ 300, cartes d'introduction ≤ 50, lignes des enseignes pas plus longues que le français", () => {
    const en = k => EN_JSON[k] ?? k, P = chargerPage({ fichiers: ["scenes", "creer"] });
    for(const v of Object.values(P.lire("LINK_PHRASES"))) assert.ok(en(v).length <= (v.length > 80 ? 300 : 80), `${en(v)} (${en(v).length})`);
    for(const t of P.lire("TEMPLATES")){ assert.ok(en(t.q).length <= 80, t.q); if(t.msg) assert.ok(en(t.msg).length <= 300, t.msg); }
    for(const g of P.lire("OCCASIONS")) for(const o of g.items) assert.ok(en(o.q).length <= 80, o.q);
    for(const c of Object.values(P.lire("LINK_INTRO"))) for(const t of c) assert.ok(en(t).length <= 50, `${en(t)} (${en(t).length})`);
    for(const [k] of TEXTES_FR) if(k.includes("|") || TEXTES_FR.get(k) === "app/scenes.js"){
      const fr = Math.max(...k.split("|").map(l => l.length)), lignes = en(k).split("|");
      assert.ok(lignes.every(l => l.length <= fr + 2), `enseigne « ${en(k)} » (le français va jusqu'à ${fr} caractères)`);
    }
  });
  await test("Création en anglais : une question de modèle part avec son code ; reçue en français, elle s'affiche en français", async () => {
    const P = lang({ stockage: new Map([["ose-lang", "en"]]) }); P.ecrire("EN", P.lire("langValider")(EN_JSON));
    const tpl = P.lire("TEMPLATES").find(t => t.id === "valentin"), q = P.lire("Tx")(tpl.q);
    assert.equal(q, "Will you be my Valentine?");
    const d = P.lire("sanitize")({ f: "Alex", t: "Sam", o: "valentin", th: "valentin", q, n: "fuit", c: "any", d: "2027-02-14", h: "20:00" });
    const lien = await P.lire("encodeData")(d); // créée sur la page en anglais, relue ailleurs
    assert.equal(lien[0], "y", "format compact : la question part avec son code, pas le texte anglais");
    const lu = await L.decodeData(lien);
    assert.equal(lu.q, "Tu passes la Saint-Valentin avec moi ?", "relu en français par un appareil francophone");
    assert.equal(P.lire("phr")(lu.q), "Will you be my Valentine?", "et en anglais par un appareil anglophone");
    assert.equal(P.lire("phr")("Une question libre ?"), "Une question libre ?", "un texte libre n'est jamais traduit");
  });
  await test("Saisons en anglais : galette et fête de la musique masquées à la création ; fête des mères selon la région (en-GB, sinon américaine)", () => {
    const EN = l => lang({ langues: [l], stockage: new Map([["ose-lang", "en"]]) });
    const US = EN("en-US"), GB = EN("en-GB");
    assert.equal(PAGE.lire("seasonOpen")("galette", "2027-01-06"), true, "français : proposée");
    assert.equal(US.lire("seasonOpen")("galette", "2027-01-06"), false); assert.equal(US.lire("seasonOpen")("musique", "2027-06-21"), false);
    const iso = d => d.toISOString().slice(0, 10);
    assert.equal(iso(PAGE.lire("mothersDay")(2027)), "2027-05-30", "France");
    assert.equal(iso(US.lire("mothersDay")(2027)), "2027-05-09", "États-Unis : 2e dimanche de mai");
    assert.equal(iso(GB.lire("mothersDay")(2027)), "2027-03-07", "Royaume-Uni : Mothering Sunday");
    assert.equal(GB.lire("seasonOpen")("meres", "2027-03-01"), true); assert.equal(PAGE.lire("seasonOpen")("meres", "2027-03-01"), false);
  });
  await test("Numéro en anglais : indicatif obligatoire (un 0 du début est refusé, avec l'explication) ; rien ne change en français", () => {
    const essai = (P, chId) => { const S = P.lire("S"); Object.assign(S, { ch: "wa", chId }); return P.lire("CHECKS").reply(); };
    const U = lang({ stockage: new Map([["ose-lang", "en"]]) }); U.ecrire("EN", U.lire("langValider")(EN_JSON));
    assert.equal(essai(U, "07 00 00 00 01")?.m, "Add your country code before your number (e.g. +44 or +1), without the leading 0.");
    assert.equal(essai(U, "+44 7700 900123"), undefined);
    assert.equal(essai(PAGE, "06 00 00 00 01"), undefined, "français : le 0 vaut +33, comme toujours");
    assert.ok(EN_JSON[PAGE.lire("CHANNELS").find(c => c.id === "wa").ph].includes("+44 7700 900123"), "exemple dans le champ");
  });
  await test("sw.js : mêmes Tx et validation que la page ; anglais lu dans son cache (aucune requête) ; heures selon la langue ; IndexedDB « reglages »", () => {
    const sw = readFileSync(RACINE + "sw.js", "utf8"), html = readFileSync(RACINE + "index.html", "utf8");
    assert.ok(/"\.\/lang\/en\.json\?v=[0-9a-f]{10}"/.test(sw), "gardé dès l'installation");
    const lg = sw.slice(sw.indexOf("async function langue"), sw.indexOf("const heureL"));
    assert.ok(!/\bfetch\(/.test(lg) && lg.includes("caches.match("), "lu dans le cache seulement");
    assert.ok(sw.includes('await langue("invite");') && sw.includes('await langue("createur");'));
    assert.ok(sw.includes('mk("reglages", "k")') && html.includes('mk("reglages","k")'));
    const F = Function("self", "caches", "fetch", "indexedDB", sw + "\nreturn { frWhen, hFr, dansFr, regler: (l, m) => { LOC = l; EN = m; }, langValider };")({ addEventListener(){}, registration: {} }, {}, () => {}, {});
    const n = s => s.replace(/[  ]/g, " ");
    assert.equal(F.frWhen(["2026-11-14", "20:05"]), "samedi 14 novembre à 20 h 05"); assert.equal(F.dansFr(125), "2 h 05"); assert.equal(F.dansFr(45), "45 min");
    F.regler("en-US", F.langValider(EN_JSON));
    assert.equal(n(F.frWhen(["2026-11-14", "20:05"])), "Saturday, November 14 at 8:05 PM"); assert.equal(F.dansFr(125), "2 hr 05 min"); assert.equal(F.dansFr(180), "3 hr");
    F.regler("en-GB", F.langValider(EN_JSON)); assert.equal(F.frWhen(["2026-11-14", "20:00"]), "Saturday 14 November at 20:00");
    assert.ok(PAGE.lire("langNoterSw").toString().includes('Notification.permission!=="granted"'), "rangée seulement si les notifications sont autorisées");
  });
}

/* =========================================================
   72. Ce qui sort de l'appareil, en anglais : image QR, story, agenda (.ics), notifications, messages de partage et de réponse
   ========================================================= */
titre("72. En anglais : image QR, story, agenda, notifications, partage");
{
  const EN_JSON = JSON.parse(readFileSync(RACINE + "lang/en.json", "utf8"));
  const anglais = (o = {}) => { const stockage = new Map([["ose-anglais-test", "1"], ["ose-lang", "en"]]);
    const P = chargerPage({ fichiers: ["scenes", "creer", "groupe-commun"], langues: ["en-US"], stockage, ...o }); P.ecrire("SEASON_TODAY", "2026-10-15");
    P.ecrire("EN", P.lire("langValider")(EN_JSON)); return P; };
  const FRANCAIS = /\b(j'ai|pour toi|pour vous|Scanne|Ta surprise|Ouvre|Rendez-vous|Touche|Invitation créée|nouvelle|réponse|J'y serai|On a rendez-vous|Crée la tienne)\b/i;
  await test("Image QR : banderole, talon et pied en anglais (invitation et groupe) ; aucun mot français", async () => {
    const P = anglais(), lien = "https://osedemander.fr/#s=" + lienAuHasard(22, 31) + "." + lienAuHasard(22, 32);
    const f = fauxCanevas(); await P.lire("drawInviteImage")("story", { ...DESSIN, link: lien }, f.canvas);
    const permis = new Set(["🎃", "Scan me", "osedemander.fr", "?"]);
    assert.equal(f.textes.filter(t => !permis.has(t)).join(" "), "Sam, I have a question for you 💌");
    assert.ok(f.textes.includes("Scan me"));
    const g = fauxCanevas(); await P.lire("drawInviteImage")("carre", { ...DESSIN, to: "The crew", link: lien, groupe: true }, g.canvas);
    assert.equal(g.textes.filter(t => !permis.has(t)).join(" ").replace(/ /g, " "), "The crew, I have a question for you all 💌");
    assert.ok(![...f.textes, ...g.textes].some(t => FRANCAIS.test(t)), [...f.textes, ...g.textes].join(" | "));
  });
  await test("Image story : phrases anglaises validées pour chaque famille (jamais « I said yes »), avec ou sans prénom", () => {
    const P = anglais(), src = readFileSync(RACINE + "app/story.js", "utf8"), w = {};
    Function("window", "document", "THEMES", "accentVars", "oseLoaded", "DECOR", "Decor", "Tx", src)(w, { head: { insertAdjacentHTML(){} } }, P.lire("THEMES"), P.lire("accentVars"), () => {}, P.lire("DECOR"), P.lire("Decor"), P.lire("Tx"));
    const T = (fam, o = {}) => w.Story.texte({ fam, prenom: "Alex", groupe: false, ...o }, !!o.p);
    assert.equal(T("amour"), "It's a date 💕"); assert.equal(T("amour", { p: 1 }), "Got a date with Alex 💕");
    assert.equal(T("noel"), "I'll be there! 🎄"); assert.equal(T("noel", { p: 1 }), "I'll be there, Alex! 🎄");
    assert.equal(T("honneur"), "Honored to accept 🎀"); assert.equal(T("annonce", { p: 1 }), "Can't wait to find out ✨", "jamais de prénom pour Annonce");
    assert.equal(T("surprises"), "Surprise accepted 🤫"); assert.equal(T(""), "Count me in ✨");
    assert.equal(T("amis", { groupe: true }), "See you there! 🎉"); assert.equal(T("amis", { groupe: true, p: 1 }), "See you at Alex's! 🎉");
    for(const f of ["amour", "noel", "reveillon", "galette", "anniv", "famille", "bebe", "paques", "amis", "musique", "halloween", "honneur", "annonce", "surprises", ""])
      for(const p of [0, 1]) for(const groupe of [false, true]){ const t = T(f, { p, groupe }); assert.ok(!/said yes/i.test(t) && !FRANCAIS.test(t), t); }
  });
  await test("Agenda (.ics, Google) : titre, description et rappels de révélation en anglais, dates selon l'appareil", () => {
    const P = anglais(), san = P.lire("sanitize"), now = Date.UTC(2026, 9, 20, 8, 30);
    const d = san({ f: "Alex", t: "Sam", o: "date", th: "amour", q: "Ça te dit un rendez-vous avec moi ?", n: "fuit", c: "any",
      a: { v: "r", h: "", at: "2027-11-14T18:00", e: P.lire("scramble")("Cinéma") }, l: { v: "s", h: "Prévois des baskets" }, d: "2027-11-14", h: "20:00" }); // révélation encore à venir
    const evs = P.lire("revealEvents")(d, now, "https://osedemander.fr/#s=x");
    assert.equal(evs[0].title, "Your surprise from Alex is revealed 🔓");
    assert.equal(evs[0].desc, "Open your invitation to find out: https://osedemander.fr/#s=x");
    const ics = P.lire("icsText")(evs, new Date(now));
    assert.ok(ics.includes("SUMMARY:Your surprise from Alex is revealed 🔓") && !FRANCAIS.test(ics), ics);
    P.ecrire("D", d); P.ecrire("chosenSlot", null); P.ecrire("remLink", "https://osedemander.fr/#s=y");
    const ev = P.lire("calEvent")();
    assert.equal(ev.title, "Surprise with Alex", "une activité pas encore révélée reste « Surprise »");
    assert.ok(ev.desc.startsWith("A date. Invitation made with Ose Demander.\n\nYour invitation: "), ev.desc);
  });
  await test("Notifications composées par sw.js en anglais : réponse, groupe, révélation, rappel 3 h avant", () => {
    const sw = readFileSync(RACINE + "sw.js", "utf8"), P = anglais();
    const F = Function("self", "caches", "fetch", "indexedDB", sw + "\nreturn { frWhen, rdvTexte, grpTexte, regler: (l, m) => { LOC = l; EN = m; } };")({ addEventListener(){}, registration: {}, location: new URL("https://osedemander.fr/sw.js") }, {}, () => {}, {});
    F.regler("en-US", P.lire("langValider")(EN_JSON));
    const n = s => s.replace(/[  ]/g, " "), rdv = Date.UTC(2026, 10, 14, 19);
    const r = F.rdvTexte({ titre: "Dinner with Alex", lieu: "Café de l'Exemple", rdv }, rdv - 3 * 3600e3);
    assert.equal(r.title, "⏰ In 3 hr: Dinner with Alex"); assert.ok(/^See you at \d{1,2}:00 [AP]M, Café de l'Exemple\.$/.test(n(r.body)), r.body);
    assert.deepEqual(F.rdvTexte(null), { title: "⏰ Your plans are coming up", body: "Tap to find it in “My invitations”." });
    assert.deepEqual(F.grpTexte({ q: "Coming?", t: "The crew" }, 3), { title: "3 new answers to “Coming?”", body: "For The crew. Tap to see them." });
    for(const k of ["🔓 Ta surprise est prête !", "Touche pour la découvrir.", "{prenom} a répondu oui 🎉", "{prenom} a répondu non", "Rendez-vous {quand}.", "Tu as reçu une réponse à une de tes invitations."])
      assert.ok(EN_JSON[k], k);
    assert.equal(n(P.lire("Tx")("Rendez-vous {quand}.", { quand: F.frWhen(["2026-11-14", "20:00"]) })), "See you Saturday, November 14 at 8:00 PM.");
  });
  await test("Messages de partage et de réponse en anglais (lien, groupe, Oui, refus) ; un texte libre reste tel quel", () => {
    const P = anglais(), S = P.lire("S");
    Object.assign(S, { to: "Sam", groupe: false }); assert.equal(P.lire("shareText")(), "Sam, I have a question for you 💌");
    Object.assign(S, { to: "The crew", groupe: true }); assert.equal(P.lire("shareText")(), "The crew, I have a question for you all 💌");
    const d = P.lire("sanitize")({ f: "Alex", t: "Sam", o: "date", th: "amour", q: "Une question libre ?", n: "fuit", c: "wa", ci: "06 00 00 00 01", d: "2026-11-14", h: "20:00" });
    P.ecrire("D", d); P.ecrire("chosenSlot", null);
    assert.equal(P.lire("replyText")().replace(/[  ]/g, " "), "Yes! ✅ Sam accepts your invitation (a date). See you Saturday, November 14 at 8:00 PM. 💌");
    assert.equal(P.lire("refuseDefault")("non", "Alex", false), "Thanks for the invitation, Alex. My answer is no, but thank you for daring to ask 💛");
    assert.equal(P.lire("phr")(d.q), "Une question libre ?", "texte libre jamais traduit");
  });
}

/* =========================================================
   73. Pages anglaises (/en/) et référencement : hreflang réciproques, plan du site, textes anglais, liens vers l'appli en anglais
   ========================================================= */
titre("73. Pages anglaises et référencement");
{
  const { PAGES_EN, ACCUEIL_EN } = await import(new URL("../outils/pages-data-en.mjs", import.meta.url).href);
  const FAB_EN = fabriquer(), plan = lireFichier("sitemap.xml");
  const pages = [[ACCUEIL_EN, FAB_EN["en/index.html"]], ...PAGES_EN.map(p => [p, FAB_EN[`${p.path}/index.html`]])];
  const alt = (h, l) => (h.match(new RegExp(`<link rel="alternate" hreflang="${l}" href="([^"]+)">`)) || [])[1];
  await test("Chaque page anglaise : lang=\"en\", titre et description uniques et de bonne longueur, canonique, un seul h1, dans le plan du site", () => {
    const vus = new Set();
    for(const [p, h] of pages){
      assert.ok(h, `${p.path} : fabriquée`);
      const titre = h.match(/<title>([^<]+)<\/title>/)[1], desc = h.match(/<meta name="description" content="([^"]+)">/)[1];
      assert.ok(h.startsWith('<!doctype html>\n<html lang="en"'), `${p.path} : langue`);
      assert.ok(titre.length >= 30 && titre.length <= 65, `${p.path} : titre de ${titre.length} caractères`);
      assert.ok(desc.length >= 110 && desc.length <= 170, `${p.path} : description de ${desc.length} caractères`);
      assert.ok(!vus.has(titre) && !vus.has(desc)); vus.add(titre); vus.add(desc);
      assert.ok(h.includes(`<link rel="canonical" href="${SITE_URL}${p.path}/">`) && h.includes('<meta property="og:locale" content="en_US">'));
      assert.equal((h.match(/<h1[ >]/g) || []).length, 1);
      assert.ok(plan.includes(`<loc>${SITE_URL}${p.path}/</loc>`), `${p.path} : plan du site`);
    }
  });
  await test("hreflang réciproques (fr, en, x-default = français) sur chaque paire, dans les pages, l'accueil et le plan du site", () => {
    for(const [p, h] of pages){
      const fr = `${SITE_URL}${p.fr ? p.fr + "/" : ""}`, en = `${SITE_URL}${p.path}/`;
      assert.equal(alt(h, "fr"), fr, p.path); assert.equal(alt(h, "en"), en, p.path); assert.equal(alt(h, "x-default"), fr, p.path);
      const hfr = p.fr ? FAB_EN[`${p.fr}/index.html`] : lireFichier("index.html");
      assert.equal(alt(hfr, "en"), en, `${p.fr || "accueil"} : lien vers l'anglais`); assert.equal(alt(hfr, "fr"), fr); assert.equal(alt(hfr, "x-default"), fr);
      assert.ok(plan.includes(`<xhtml:link rel="alternate" hreflang="en" href="${en}"/>`) && plan.includes(`<xhtml:link rel="alternate" hreflang="fr" href="${fr}"/>`), `${p.path} : plan du site`);
    }
    assert.equal(PAGE.lire("OCC_PAGES").filter(o => PAGES_EN.some(p => p.path === o.en && p.fr === o.path && p.tpl === o.tpl)).length, 6, "OCC_PAGES : chaque page française a son équivalent anglais");
  });
  await test("Textes anglais seulement (aucun accent ni guillemet français visible), liens vers l'appli en anglais, une seule action principale", () => {
    for(const [p, h] of pages){
      const visible = h.replace(/<style>[\s\S]*?<\/style>|<script[\s\S]*?<\/script>|<svg[\s\S]*?<\/svg>/g, "").replace(/<[^>]+>/g, " ");
      assert.ok(!/[àâçéèêëîïôùûœ«»]/i.test(visible), `${p.path} : texte français ? ${(visible.match(/\S*[àâçéèêëîïôùûœ«»]\S*/i) || [])[0]}`);
      assert.deepEqual(principales(h), ["Create my invitation"], p.path);
      const liens = [...h.matchAll(/href="(\/[^"]*)"/g)].map(m => m[1]).filter(u => /#(modele|choisir|exemple|mes-invitations|installer)/.test(u));
      assert.ok(liens.length && liens.every(u => u.startsWith("/?lang=en#")), `${p.path} : ${liens.filter(u => !u.startsWith("/?lang=en#"))}`);
      if(p.tpl) assert.ok(h.includes(`<a class="btn primary" href="/?lang=en#modele=${p.tpl}">Create my invitation</a>`));
      assert.ok(h.includes('<nav class="foot-langue" aria-label="Language">') && h.includes(`href="/${p.fr ? p.fr + "/" : ""}" hreflang="fr"`) && h.includes(`aria-label="English" aria-current="true"`), `${p.path} : sélecteur de langue`);
      assert.ok(h.includes('<a href="/en/legal/">Legal notice</a>') && h.includes('<a href="/en/delete-my-data/">Delete my data</a>'), "pages légales en anglais");
    }
    const fr = FAB_EN["invitation-saint-valentin/index.html"];
    assert.ok(fr.includes('href="/en/valentines-day-invitation/" hreflang="en"') && fr.includes('aria-label="Français" aria-current="true"'), "page française : lien vers la page anglaise");
  });
}

/* =========================================================
   74. Pages légales en anglais (/en/legal/, /en/delete-my-data/) : fidèles à la version française (qui fait foi), icône sur chaque page
   ========================================================= */
titre("74. Pages légales en anglais");
{
  const FR = lireFichier("mentions-legales.html").replace(/\r\n/g, "\n"), EN = lireFichier("en/legal/index.html").replace(/\r\n/g, "\n");
  const FAB6 = fabriquer(), SUPFR = FAB6["supprimer-mes-donnees/index.html"], SUPEN = FAB6["en/delete-my-data/index.html"], plan = lireFichier("sitemap.xml");
  const corps = h => h.slice(h.indexOf("<main"), h.indexOf("</main>"));
  // Squelette : chaque section, sous-section et paragraphe (balises seulement), identifiants compris
  const squelette = h => [...corps(h).replace(/<p class="ml-ref"[\s\S]*?<\/p>|<p class="ref"[\s\S]*?<\/p>/g, "").matchAll(/<(details|h2|h3|p|li|ul|ol|aside|strong)(?=[ >])[^>]*?(?: id="([^"]+)")?[^>]*>/g)].map(m => m[1] + (m[2] ? "#" + m[2] : ""));
  await test("Mentions légales anglaises : même structure que la version française (sections, paragraphes, ancres), mention « la version française fait foi »", () => {
    assert.deepEqual(squelette(EN), squelette(FR));
    const ids = h => [...h.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]).filter(i => !/^sf/.test(i)).sort();
    assert.deepEqual(ids(corps(EN)), ids(corps(FR)), "mêmes ancres (les liens de l'appli gardent leur ancre)");
    assert.ok(EN.startsWith('<!doctype html>\n<html lang="en">') && EN.includes('<p class="ml-ref" lang="en">This English version is a translation provided for convenience. The French version, <a href="/mentions-legales.html" hreflang="fr" lang="fr">Mentions légales</a>, is the legal reference'));
    const texte = corps(EN).replace(/<script[\s\S]*?<\/script>/, "").replace(/<a [^>]*lang="fr"[^>]*>[^<]*<\/a>/g, "").replace(/<[^>]+>/g, " ");
    assert.ok(!/[àâçéèêëîïôùûœ«»]/i.test(texte), `texte français ? ${(texte.match(/\S*[àâçéèêëîïôùûœ«»]\S*/i) || [])[0]}`);
    for(const m of ["contact" + "@osedemander.fr", "AES-GCM", "128-bit", "one year", "seven days", "30 more days", "2 hours", "100 answers", "every 15 minutes", "within 7 days", "RFC 9116", "Apache 2.0", "SIL Open Font License 1.1", "LCEN"]) assert.ok(EN.includes(m), m);
  });
  await test("Mentions légales anglaises : sections dépliables (ouvertes sans JavaScript), boutons « Collapse all / Expand all », script autorisé par son empreinte", () => {
    const main = corps(EN);
    assert.equal([...main.matchAll(/<details(?![^>]* open)/g)].length, 0);
    assert.ok(/<p class="ml-outils" hidden>/.test(main) && main.includes('b.textContent=t?"Collapse all":"Expand all"'));
    const js = main.slice(main.indexOf("<script>")), jsFr = corps(FR).slice(corps(FR).indexOf("<script>"));
    assert.equal(js.replace('"Collapse all":"Expand all"', '"Tout replier":"Tout afficher"'), jsFr, "même script, libellés anglais");
    assert.ok(EN.includes(CSP.balise(CSP.cspMentions(CSP.empreinteMentions(EN)))), "relancer « node outils/csp.mjs »");
    assert.ok(CSP.PAGES_LEGALES.includes("en/legal/index.html"));
    assert.equal(EN, PIED.piedMentions(EN, PIED.UI.en), "pied de page à jour (relancer « node outils/pages.mjs »)");
    assert.ok(EN.includes('<a href="/en/legal/">Legal notice</a>') && EN.includes("Nothing is ever stored online unencrypted."), "pied de page en anglais");
  });
  await test("Supprimer mes données en anglais : même structure que la version française, mention de la version de référence, liens anglais", () => {
    const sq = h => [...corps(h).replace(/<p class="ref"[\s\S]*?<\/p>/, "").matchAll(/<(section|h1|h2|h3|p|li|ul|ol)(?=[ >])[^>]*?(?: id="([^"]+)")?[^>]*>/g)].map(m => m[1] + (m[2] ? "#" + m[2] : ""));
    assert.deepEqual(sq(SUPEN), sq(SUPFR));
    assert.ok(SUPEN.includes('<html lang="en"') && SUPEN.includes('href="/supprimer-mes-donnees/" hreflang="fr" lang="fr">Supprimer mes données</a>, is the reference'));
    assert.ok(SUPEN.includes('href="/en/legal/#confidentialite"') && SUPEN.includes('href="/?lang=en#mes-invitations"') && SUPEN.includes("Open “My invitations”"));
    assert.deepEqual(principales(SUPEN), principales(SUPFR).map(() => "Open “My invitations”"));
    for(const m of ["one year", "7 days", "30 more days", "2 hours", "one month", "GDPR"]) assert.ok(SUPEN.includes(m), m);
  });
  await test("Liens entre langues : hreflang réciproques (x-default = français), sélecteur FR / EN, plan du site", () => {
    const alt = (h, l) => (h.match(new RegExp(`<link rel="alternate" hreflang="${l}" href="([^"]+)">`)) || [])[1];
    for(const [fr, en, hfr, hen] of [["mentions-legales.html", "en/legal/", FR, EN], ["supprimer-mes-donnees/", "en/delete-my-data/", SUPFR, SUPEN]]){
      for(const h of [hfr, hen]){ assert.equal(alt(h, "fr"), SITE_URL + fr); assert.equal(alt(h, "en"), SITE_URL + en); assert.equal(alt(h, "x-default"), SITE_URL + fr); }
      assert.ok(hfr.includes(`<a href="/${en}" hreflang="en" lang="en" aria-label="English">EN</a>`) && hen.includes(`<a href="/${fr}" hreflang="fr" lang="fr" aria-label="Français">FR</a>`), `${fr} : sélecteur`);
      assert.ok(plan.includes(`<loc>${SITE_URL}${en}</loc>`) && plan.includes(`<xhtml:link rel="alternate" hreflang="en" href="${SITE_URL}${en}"/>`), `${en} : plan du site`);
      assert.ok(hen.includes('<link rel="canonical" href="' + SITE_URL + en + '">'));
    }
  });
  await test("Icône d'onglet sur chaque page publiée (plus de /favicon.ico en 404)", () => {
    const pages = ["index.html", "mentions-legales.html", "en/legal/index.html", ...Object.keys(FAB6).filter(f => f.endsWith(".html"))];
    for(const f of pages){ const h = FAB6[f] ?? lireFichier(f); assert.ok(/<link rel="icon"[^>]* href="\/?icons\/favicon-64\.png">/.test(h), f); }
  });
}

/* =========================================================
   75. Appli en anglais : manifeste anglais, fiche Play Store anglaise
   ========================================================= */
titre("75. Manifeste et fiche Play Store en anglais");
{
  const EN_JSON = JSON.parse(readFileSync(RACINE + "lang/en.json", "utf8"));
  await test("Manifeste anglais : même appli (identifiant, adresses, icônes, couleurs), seules la description et la langue changent ; choisi par la page en anglais", () => {
    const fr = JSON.parse(lireFichier("manifest.webmanifest")), en = JSON.parse(lireFichier("manifest-en.webmanifest"));
    assert.equal(en.lang, "en"); assert.equal(fr.lang, "fr");
    assert.deepEqual({ ...en, description: "", lang: "" }, { ...fr, description: "", lang: "" }, "même id, start_url, scope, icônes, couleurs");
    assert.ok(en.description.length <= 132 && !/[àâçéèêîôùû]/.test(en.description) && en.description.includes("nothing is ever stored online unencrypted"));
    const sw = lireFichier("sw.js"); assert.ok(sw.includes('"./manifest.webmanifest",') && sw.includes('"./manifest-en.webmanifest",'), "précachés");
    assert.ok(lireFichier("index.html").includes('m.setAttribute("href", LANG==="en" ? "manifest-en.webmanifest" : "manifest.webmanifest")'), "langAppliquer");
    const FAB7 = fabriquer();
    assert.ok(FAB7["en/index.html"].includes('<link rel="manifest" href="/manifest-en.webmanifest">') && FAB7["invitation-saint-valentin/index.html"].includes('<link rel="manifest" href="/manifest.webmanifest">'));
    assert.equal(TWA.webManifestUrl, SITE_URL + "manifest.webmanifest", "l'appli Android garde le manifeste français (sa fiche a ses propres textes)");
  });
  await test("Fiche Play Store anglaise (android/fiche/play-store-en.md) : longueurs de Google, rien d'inexact, liens anglais", () => {
    const md = lireFichier("android/fiche/play-store-en.md").replace(/\r\n/g, "\n");
    const bloc = n => { const i = md.indexOf(`<!-- ${n} -->\n`), j = md.indexOf(`\n<!-- /${n} -->`); assert.ok(i >= 0 && j > i, n); return md.slice(i + `<!-- ${n} -->\n`.length, j); };
    const nom = bloc("nom"), courte = bloc("courte"), complete = bloc("complete"), nouv = bloc("nouveautes");
    assert.ok(nom.length <= 30 && !/free|\p{Extended_Pictographic}/iu.test(nom), `nom : ${nom.length}`);
    assert.ok(courte.length <= 80, `description courte : ${courte.length}`);
    assert.ok(complete.length <= 4000, `description complète : ${complete.length}`);
    assert.ok(nouv.length <= 500, `nouveautés : ${nouv.length}`);
    for(const x of [courte, complete, nouv]) assert.ok(!/[àâçéèêîôùû«»]/.test(x), "anglais seulement");
    assert.ok(complete.includes("Say no, for real") && EN_JSON["Répondre non, pour de vrai"] === "Say no, for real", "libellé du vrai refus identique à l'appli");
    assert.ok(complete.includes("“My invitations”") && EN_JSON["Mes invitations"] === "My invitations");
    assert.ok(complete.includes("nothing is ever stored online unencrypted") && !/never stores|no server/i.test(complete));
    assert.ok(md.includes("https://osedemander.fr/en/legal/#confidentialite") && md.includes("https://osedemander.fr/en/delete-my-data/"));
    const fr = lireFichier("android/fiche/play-store-fr.md").replace(/\r\n/g, "\n"), i = fr.indexOf("<!-- nom -->\n") + 13, j = fr.indexOf("\n<!-- /nom -->");
    const nomFr = fr.slice(i, j);
    assert.equal(nomFr, "Ose Demander : Invitations", "nom français de la fiche");
    assert.ok(nomFr.length <= 30 && !/gratuit|\p{Extended_Pictographic}/iu.test(nomFr));
  });
}

/* =========================================================
   76. Image avec QR code (expéditeur) : jamais le mot « story » (réservé au partage de la personne invitée)
   ========================================================= */
titre("76. Image QR de l'expéditeur : pas de « story »");
{
  const EN_JSON = JSON.parse(readFileSync(RACINE + "lang/en.json", "utf8"));
  const cr = readFileSync(RACINE + "app/creer.js", "utf8");
  // Textes de l'image QR : formats, phrases « Pour qui est cette image ? », dessin de l'image, panneau « Partager en image »
  const debut = cr.indexOf("const IMG_FORMATS"), fin = cr.indexOf("\n}\n", cr.indexOf("function openImageSheet"));
  const textes = [...cr.slice(debut, fin).matchAll(/Tx\("((?:[^"\\]|\\.)*)"/g)].map(m => m[1]);
  await test("Aucun « story » dans les textes de l'image QR de l'expéditeur, en français et en anglais (format « Vertical » / « Carré »)", () => {
    assert.ok(textes.length >= 10, `${textes.length} textes relevés`);
    for(const t of textes){ assert.ok(!/\bstor(y|ies)\b/i.test(t), `français : ${t}`); assert.ok(!/\bstor(y|ies)\b/i.test(EN_JSON[t] || ""), `anglais : ${EN_JSON[t]}`); }
    assert.deepEqual(PAGE.lire("IMG_FORMATS") && Object.values(PAGE.lire("IMG_FORMATS")).map(f => f.label), ["Vertical", "Carré"]);
    assert.equal(EN_JSON["Vertical"], "Vertical"); assert.equal(EN_JSON["Carré"], "Square");
    assert.equal(EN_JSON["Toute personne qui scanne ce code peut ouvrir l'invitation, avec son lieu et sa date. Envoie l'image seulement aux personnes concernées."],
      "Anyone who scans this code can open the invitation, including its place and date. Only send the image to the people it's meant for.");
    for(const t of textes) if(/Pour qui|scanne|image/.test(t)) assert.ok(EN_JSON[t], `traduction : ${t}`);
  });
  await test("Ailleurs côté expéditeur (mentions légales « Partager en image », fiche Play Store, README) : pas de « story » ; côté invité, « Partager en story » inchangé", () => {
    for(const [f, id] of [["mentions-legales.html", "image"], ["en/legal/index.html", "image"]]){
      const h = lireFichier(f), i = h.indexOf(`id="${id}"`), sec = h.slice(i, h.indexOf("</details>", i));
      assert.ok(i > 0 && !/\bstor(y|ies)\b/i.test(sec), `${f} : section « Partager en image »`);
    }
    for(const f of ["android/fiche/play-store-en.md", "android/README.md", "README.md"]){
      const lignes = lireFichier(f).split("\n").filter(l => /\bstor(y|ies)\b/i.test(l) && /QR|image/i.test(l));
      assert.deepEqual(lignes, [], f);
    }
    assert.equal(EN_JSON["Partager en story"], "Share to your story");
    assert.ok(readFileSync(RACINE + "app/story.js", "utf8").includes('Tx("Partager en story")') && lireFichier("index.html").includes('Tx("Partager en story"'), "invité : inchangé");
  });
}

/* =========================================================
   77. Mes invitations : carte récap, « Revoir l'animation » en lecture seule, pastille « Retour » commune
   ========================================================= */
titre("77. Carte récap, revisionnage et « Retour »");
{
  // Jusqu'à 5 s (la décompression du lien est asynchrone, plus lente quand la machine est chargée)
  const attendre = async (P, f) => { const fin = Date.now() + 5000; while(!f() && Date.now() < fin) await new Promise(r => setTimeout(r, 5)); };
  const app = P => P.zones["#app"].innerHTML;
  const FUTUR = { d: "2027-03-12", h: "20:00", mh: 1 }; // message caché jusqu'au Oui
  // Reçue avec une réponse (Oui ou vrai refus), sur cet appareil
  const recueRepondue = async (rep, extra = {}) => {
    const stockage = new Map(), o = await ouvrirRecue(stockage, { ...FUTUR, ...extra });
    o.P.lire(rep === "o" ? "sayYes" : "openRefuse")();
    return { ...o, stockage, it: recuesDe(stockage)[0] };
  };
  const ouvrirFiche = async (stockage, fiche) => {
    const P = chargerPage({ charge: () => "ok", stockage }); P.location.hash = fiche; P.location.href = LOCAL + "/" + fiche; await P.lire("route")();
    await attendre(P, () => app(P).includes('class="ticket'));
    return P;
  };
  const revoir = async (stockage, code, fiche, gerer = P => P.lire("sayYes")()) => {
    const P = chargerPage({ charge: () => "ok", stockage });
    P.ecrire("revoirDemande", { h: "#i=" + code, r: fiche }); P.location.hash = "#i=" + code; await P.lire("route")();
    return P;
  };

  await test("Où une invitation reçue entre dans l'historique : dès l'ouverture (sans statut), le statut au Oui ou au vrai refus", async () => {
    const stockage = new Map(); await ouvrirRecue(stockage, FUTUR);
    assert.equal(recuesDe(stockage).length, 1); assert.equal(recuesDe(stockage)[0].rep, undefined, "ouverte, pas encore de réponse");
    const cr = PAGE.lire("renderHistory").toString();
    assert.ok(cr.includes(`if(b.dataset.act==="open"){ if(it.rep || it.gr) location.hash="#fiche=r-"+it.id; else location.assign(it.link); }`), "Reçue sans réponse : l'invitation, dans le même onglet ; avec réponse : la carte récap");
    assert.ok(cr.includes(`case "open": location.hash="#fiche=e-"+it.id; break;`), "Envoyée : la carte de suivi");
    assert.ok(!cr.includes("window.open(") && !cr.includes("_blank"), "plus aucun nouvel onglet");
  });

  await test("Carte récap, invitation acceptée : réponse, occasion, question, message caché (après un Oui), date, lieu, compte à rebours, agenda, « Revoir l'animation »", async () => {
    const { stockage, it } = await recueRepondue("o", { l: { v: "v", x: "Le café de l'Exemple" } });
    const P = await ouvrirFiche(stockage, "#fiche=r-" + it.id), h = app(P);
    for(const t of ["Tu as accepté 🎉", "Réponse donnée le", PAGE.lire("OCC").date.label, "Ça te dit un rendez-vous avec moi ?", "Prépare ton plus beau sourire.", "Le café de l&#39;Exemple",
      'class="hist-rebours"', 'data-act="cal"', 'data-recap="revoir"', "Revoir l'animation", '<a class="retour retour-fixe" href="#mes-invitations">'])
      assert.ok(h.includes(t), "carte : " + t);
    assert.ok(!h.includes('data-recap="copy"') && !h.includes("btn primary"), "rien à copier côté invité");
    assert.ok(!h.includes('id="yes"') && !h.includes("env-back"), "ni question à répondre ni enveloppe : pas d'animation");
  });

  await test("Carte récap, invitation refusée : « Tu as refusé », le message caché reste caché, ni compte à rebours ni agenda", async () => {
    const { stockage, it } = await recueRepondue("n");
    const h = app(await ouvrirFiche(stockage, "#fiche=r-" + it.id));
    assert.ok(h.includes("Tu as refusé") && h.includes("Revoir l'animation"));
    assert.ok(!h.includes("Prépare ton plus beau sourire."), "message caché jusqu'au Oui : jamais après un refus");
    assert.ok(!h.includes("hist-rebours") && !h.includes('data-act="cal"'));
  });

  await test("Carte de suivi (expéditeur) : en attente avec « Copier le lien », acceptée, refusée avec la date de la réponse", async () => {
    const P0 = chargerPage(), d = await L.decodeData(await L.encodeData(INV(FUTUR))), lien = LOCAL + "/#i=" + await L.encodeData(INV(FUTUR));
    const e = P0.lire("entryFrom")(d, lien, "2026-11-20T10:00:00.000Z", "abc123");
    const fiche = async entree => app(await ouvrirFiche(new Map([["ose-historique", JSON.stringify([entree])]]), "#fiche=e-abc123"));
    let h = await fiche(e);
    assert.ok(h.includes("En attente de réponse") && h.includes('<button type="button" class="btn primary" data-recap="copy">Copier le lien</button>') && h.includes("Revoir l'animation"));
    assert.ok(h.includes("Prépare ton plus beau sourire."), "l'expéditeur voit son propre message");
    h = await fiche({ ...e, nid: "A".repeat(22), rep: "n", repAt: "2026-11-21T10:00:00.000Z" });
    assert.ok(h.includes("Refusée") && h.includes("Réponse reçue le 21 novembre 2026") && !h.includes('data-recap="copy"'));
    h = await fiche({ ...e, ok: "2026-11-22T10:00:00.000Z", okSlot: 0 });
    assert.ok(h.includes("Acceptée 🎉") && h.includes("Notée comme acceptée le 22 novembre 2026") && h.includes("hist-rebours") && !h.includes('data-recap="copy"'));
    // Entrée inconnue ou groupe : retour à Mes invitations
    assert.ok(PAGE.lire("renderRecap").toString().includes('if(!it || (!rec && it.orga)){ location.replace("#mes-invitations"); return; }'));
  });

  await test("« Revoir l'animation » ne modifie jamais une réponse existante : ni Oui, ni refus, ni « je reviens en arrière », rien n'est envoyé", async () => {
    for(const rep of ["o", "n"]) for(const geste of ["sayYes", "openRefuse", "annuler"]){
      const { stockage, it, code } = await recueRepondue(rep), avant = stockage.get("ose-recues");
      const P = await revoir(stockage, code, "#fiche=r-" + it.id);
      assert.equal(P.lire("REVOIR"), true, "mode revisionnage");
      if(geste === "annuler"){ P.lire("openRefuse")(); P.lire("noteReponse")(""); } else P.lire(geste)();
      assert.equal(stockage.get("ose-recues"), avant, `réponse ${rep}, ${geste} : historique inchangé`);
      assert.equal(P.lire("recueLien"), "", "rien n'est rattaché aux Reçues");
      assert.equal(P.lire("notifBtnHTML")("o"), "", "aucune notification à l'expéditeur");
      assert.ok(!P.lire("sendHTML")().includes('id="reply"'), "aucun bouton d'envoi");
    }
    // Sans demande de revisionnage (ou pour une autre adresse), l'invitation reste normale
    const { stockage, code, it } = await recueRepondue("o");
    const P = chargerPage({ charge: () => "ok", stockage }); P.ecrire("revoirDemande", { h: "#i=autre", r: "#fiche=r-" + it.id });
    P.location.hash = "#i=" + code; await P.lire("route")();
    assert.equal(P.lire("REVOIR"), false);
    const src = n => PAGE.lire(n).toString();
    assert.ok(src("noteRecue").includes("if(EXAMPLE || REVOIR || d.vu || d.rv) return;"), "jamais noté dans les Reçues");
    assert.ok(src("prepReminder").includes("if(!EXAMPLE && !REVOIR){ const sh=await createShort"), "aucun lien court déposé en ligne");
    assert.ok(src("sendReply").includes("if(REVOIR){ toast("), "aucune réponse envoyée");
    assert.ok(src("revealNotifOk").includes("!REVOIR") && src("groupeForm").includes("if(REVOIR){"), "ni notification de révélation, ni formulaire de groupe");
    // Bandeau : « Retour » vers la carte récap ; pas de pastille « Accueil » en plus
    P.ecrire("REVOIR", true); P.ecrire("revoirDemande", { h: "#i=" + code, r: "#fiche=r-abc" });
    const b = P.lire("demoBanner")();
    assert.ok(b.includes('<a class="retour" href="#fiche=r-abc">') && b.includes("Revisionnage : rien n'est envoyé ni enregistré."));
    assert.ok(src("lienAccueil").includes("EXAMPLE || REVOIR ||"));
    // Une adresse de retour étrangère est refusée
    P.ecrire("revoirDemande", { h: "#i=" + code, r: "https://exemple.fr" }); assert.equal(P.lire("revoirLire")(), null);
  });

  await test("Revisionnage d'une invitation de groupe : aucun formulaire, aucun envoi", async () => {
    const P = chargerPage(); P.ecrire("REVOIR", true); P.ecrire("D", INV({}));
    P.zones["#main"].innerHTML = ""; await P.lire("groupeForm")("o");
    const h = P.zones["#main"].innerHTML;
    assert.ok(h.includes("Revisionnage : rien n'est envoyé ni enregistré.") && !h.includes("<form") && !h.includes("<textarea"));
  });

  await test("Pastille « Retour » : un seul composant partout, 44 px, indépendante du thème, contraste ≥ 3:1 sur tous les fonds, variante sombre, focus visible", () => {
    const sources = ["index.html", "app/creer.js", "app/groupe-orga.js", "app/creer.css"].map(f => lireFichier(f)).join("\n");
    for(const ancien of ['class="back"', "back-top", "demo-back", "← Retour"]) assert.ok(!sources.includes(ancien), "ancien « Retour » : " + ancien);
    const cr = lireFichier("app/creer.js"), go = lireFichier("app/groupe-orga.js");
    assert.ok(cr.includes('${topHTML(false, n===1 ? {id:"back"} : "")}') && cr.includes('${topHTML(true, "#")}') && cr.includes('${retour ? retourHTML(typeof retour==="string" ? {href:retour, fixe:false} : {...retour, fixe:false}) : ""}') && cr.includes('retourHTML({href:"#mes-invitations"})'), "étape 1, Mes invitations (dans la ligne des boutons), carte récap");
    assert.ok(go.includes('${topHTML(true, "#mes-invitations")}'), "tableau d'un groupe");
    assert.ok(cr.includes('<button type="button" class="btn" id="back">${Tx("Retour")}</button>'), "étapes 2 à 4 : en bas, fond plein (secondaire)");
    const r = regleCSS(".retour");
    assert.ok(+(r.match(/min-height:(\d+)px/) || [])[1] >= 44, "44 px");
    assert.ok(r.includes("backdrop-filter:blur(8px)") && r.includes("background:rgba(255,255,255,.9)") && r.includes("border:2px solid #1F1546"), "fond blanc 90 %, flou, contour");
    assert.ok(!/var\(--/.test(r), "indépendante du thème");
    assert.ok(/\.retour:focus-visible\{outline:3px solid #1F1546/.test(CSS) && /\.th-sombre \.retour:focus-visible\{outline-color:#F2EEFF\}/.test(CSS), "focus visible (clair et sombre)");
    assert.ok(/\.retour-fixe\{position:fixed;top:calc\(12px \+ env\(safe-area-inset-top,0px\)\);left:12px;/.test(CSS), "fixe en haut à gauche");
    const lum = PAGE.lire("lum"), contraste = PAGE.lire("contrast"), sombres = [];
    for(const t of PAGE.lire("THEMES")){
      const sombre = lum(t.c) < .2; if(sombre) sombres.push(t.id);
      const bord = sombre ? "#F2EEFF" : "#1F1546", fond = sombre ? [28, 24, 56] : [255, 255, 255], encre = sombre ? "#F2EEFF" : "#1F1546";
      for(const f of [t.c, t.s, t.so].filter(Boolean)){
        assert.ok(contraste(bord, f) >= 3, `${t.id} : contour ${contraste(bord, f).toFixed(2)}:1 sur ${f}`);
        // texte sur le fond à 90 % posé sur ce fond
        const c = [1, 3, 5].map((i, k) => Math.round(fond[k] * .9 + parseInt(f.slice(i, i + 2), 16) * .1)), hex = "#" + c.map(v => v.toString(16).padStart(2, "0")).join("");
        assert.ok(contraste(encre, hex) >= 4.5, `${t.id} : texte ${contraste(encre, hex).toFixed(2)}:1`);
      }
    }
    for(const id of ["mystere", "halloween", "reveillon"]) assert.ok(sombres.includes(id), "variante sombre : " + id);
    assert.ok(PAGE.lire("setTheme").toString().includes('root.classList.toggle("th-sombre", lum('), "variante choisie par setTheme");
  });
}

/* =========================================================
   78. Filigranes des cartes (dessins au trait du thème, en image de fond)
   ========================================================= */
titre("78. Filigranes des cartes");
{
  const sc = readFileSync(RACINE + "app/scenes.js", "utf8").replace(/\r\n/g, "\n");
  const bloc = sc.slice(sc.indexOf("const FIL = {"), sc.indexOf("for(const [k, v] of Object.entries(FIL))"));
  const cles = [...bloc.matchAll(/^  ([a-z]+): `/gm)].map(m => m[1]);
  const ix = readFileSync(RACINE + "index.html", "utf8"), cr = readFileSync(RACINE + "app/creer.js", "utf8");
  const FA = Object.fromEntries([...sc.match(/const FIL_A = \{([^}]*)\}/)[1].matchAll(/(\w+):([.\d]+)/g)].map(m => [m[1], +m[2]]));
  const mel = (a, b, t) => "#" + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, "0")).join("");
  await test("Chaque filigrane appartient à un thème, sans couleur écrite (encre et accent du thème seulement)", () => {
    assert.ok(cles.length >= 8, "au moins le premier lot");
    const ids = L.THEMES.map(t => t.id);
    for(const k of cles) assert.ok(ids.includes(k), "thème inconnu : " + k);
    assert.ok(!/#[0-9A-Fa-f]{3,6}\b|fill="|stroke="|style=/.test(bloc.replace(/stroke-dasharray="[^"]*"/g, "")), "aucune couleur ni style dans les dessins");
    assert.deepEqual([...new Set([...bloc.matchAll(/class="([^"]*)"/g)].map(m => m[1]))], ["ft"], "seule classe : la touche de couleur");
  });
  await test("Filigrane : texte lisible par-dessus (texte atténué ≥ 4,5:1 sur le trait et sur la touche de couleur)", () => {
    assert.deepEqual(Object.keys(FA).sort(), [...cles].sort(), "une opacité par filigrane");
    assert.ok(/const FIL_CREATION = \.75;/.test(ix), "création plus pâle");
    for(const k of cles){
      const v = THEME_CSS[k], a = FA[k];
      assert.ok(a >= .12 && a <= .22, `${k} : opacité ${a}`);
      exige(`${k} : texte atténué sur le trait`, v.muted, mel(v.surface, v.ink, a), 4.5);
      exige(`${k} : texte atténué sur la touche`, v.muted, mel(v.surface, v.accent, a * .6), 4.5);
      exige(`${k} : encre sur le trait`, v.ink, mel(v.surface, v.ink, a), 4.5);
    }
  });
  await test("Filigrane : en image de fond (aucun calque), sur le billet et sur la carte des étapes 2 à 4", () => {
    assert.ok(ix.includes('<div class="main" id="main"${filAttr(D.th, "invite")}>'), "billet de la personne invitée");
    assert.ok(cr.includes('<form class="panel" id="form" novalidate${n>1 ? filAttr(S.theme, "creation") : ""}>'), "création, pas à l'étape 1");
    assert.ok(/\.panel\[data-fil\]\[style\],\.main\[data-fil\]\[style\]\{background-image:var\(--fil\)/.test(ix), "image de fond");
    assert.ok(ix.includes('for(const el of document.querySelectorAll("[data-fil]:not([style])"))'), "posé à l'arrivée des scènes");
    const env = ix.match(/\[data-theme="noel"\] \.envelope\{--ink:(#[0-9A-F]{6});--surface:(#[0-9A-F]{6})\}/);
    assert.ok(env && cr.includes(`const NOEL_TRAIT="${env[1]}", NOEL_PAPIER="${env[2]}";`) && cr.includes('if(th==="noel") col={...col, ink:NOEL_TRAIT, surface:NOEL_PAPIER};') && cr.includes('trait:th==="noel" ? NOEL_TRAIT : t.i'), "enveloppe de Noël identique dans la page et dans les images");
    const u = PAGE.lire("filURL");
    assert.equal(typeof u, "function");
  });
}

/* =========================================================
   79. Fond de l'accueil et des écrans de création en Lilas (skill § 7, exception du fond)
   ========================================================= */
titre("79. Fond de l'accueil et des écrans de création en Lilas");
{
  const cr = readFileSync(RACINE + "app/creer.js", "utf8").replace(/\r\n/g, "\n"), css = readFileSync(RACINE + "app/creer.css", "utf8").replace(/\r\n/g, "\n");
  const ix = readFileSync(RACINE + "index.html", "utf8").replace(/\r\n/g, "\n");
  const fondCss = css.split("\n").filter(l => /fd-|fm-|fond-motifs/.test(l) && !l.startsWith("/*")).join("\n");
  const hex6 = c => "#" + c.map(v => Math.round(v).toString(16).padStart(2, "0")).join("");
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const sur = (c, a, fond) => c.map((v, i) => v * a + fond[i] * (1 - a)); // c de transparence a posé sur fond
  await test("Accueil : dégradé et aurore en dégradés radiaux, jamais de filtre de flou ; seul transform est animé, en anim-n et anim-d", () => {
    assert.ok(!/filter|blur/.test(fondCss), "aucun filtre de flou");
    for(const b of ["fd-b1", "fd-b2", "fd-b3"]) assert.ok(new RegExp(`\\.${b}::before\\{[^}]*background:radial-gradient\\(closest-side,rgba`).test(css), `${b} : dégradé radial`);
    assert.ok(/--fd-accueil:linear-gradient\(/.test(css) && /--fd-calme:linear-gradient\(/.test(css), "dégradés lilas -> pêche");
    for(const [, sel] of fondCss.matchAll(/([^{}\n]+)\{[^}]*animation:/g)) assert.ok(/#scene\.anim-(n|d) /.test(sel), `${sel} : animation hors des niveaux`);
    for(const k of ["aurore1", "aurore2", "aurore3"]){
      const kf = ix.match(new RegExp(`@keyframes ${k}\\{to\\{([^}]*)\\}\\}`));
      assert.ok(kf && /^transform:[^;]*$/.test(kf[1]), `${k} : transform seulement`);
    }
    assert.ok(/#scene\.anim-d \.fd-b1\{animation:aurore1 76s/.test(css), "plus lente en Discrètes");
    const media = css.slice(css.indexOf("@media (min-width:760px){"), css.indexOf("\n}", css.indexOf("@media (min-width:760px){")));
    assert.ok(media.includes(".fd-aur i{will-change:transform}") && media.includes("#scene.anim-n .fd-b1{animation:aurore1") && !/will-change/.test(css.replace(media, "")), "téléphone : aurore immobile, sans calques plus grands que l'écran (dérive et calques sur grand écran seulement)");
    assert.ok(cr.includes('addEventListener("resize", ()=>{ if(innerWidth===largeur) return;'), "barre d'adresse du téléphone (hauteur seule) : les autocollants ne sont pas reposés");
    assert.ok(cr.includes('!(feuilles && (getComputedStyle(e).backgroundColor.startsWith("rgb(") || e.matches(".mc-chat,') && cr.includes('if(!feuilles) $$(".demo-ticket")'), "canvas : boutons opaques et chatons cachent déjà les « ? », seuls les textes posés sur le fond sont protégés (espace entre le texte et la carte du chat libre)");
    const Fond = PAGE.lire("Fond"), el = { className: "", innerHTML: "" };
    Fond.scene(el, "home", "0"); assert.equal(el.className, "scene-home fd-home anim-0", "« Aucune » : aurore immobile");
    Fond.scene(el, "calme", "n"); assert.equal(el.className, "fd-calme"); assert.ok(!el.innerHTML.includes("fd-aur"), "écrans de création : dégradé seul, sans aurore");
    assert.ok(CSS.includes("@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}"), "moins de mouvement : fond fixe");
  });
  await test("Lisibilité : encre et texte atténué ≥ 4,5:1 sur le dégradé, au cœur des taches, et dans la lueur de chaque catégorie (deux taches recouvertes)", () => {
    const stops = g => [...css.match(new RegExp(`--${g}:linear-gradient\\(([^)]*)\\)`))[1].matchAll(/#[0-9A-F]{6}/gi)].map(m => rgb(m[0]));
    const acc = stops("fd-accueil"), calme = stops("fd-calme");
    const taches = ["fd-b1", "fd-b2", "fd-b3"].map(b => { const m = css.match(new RegExp(`\\.${b}::before\\{[^}]*rgba\\((\\d+),(\\d+),(\\d+),([.\\d]+)\\)`)); return [[+m[1], +m[2], +m[3]], +m[4]]; });
    // Lueur : 3 taches de la couleur de la catégorie ; deux taches peuvent se recouvrir (pire relevé : 13,5 % pour 9 % par tache ; compté comme 1,6 tache à plein)
    const lueur = +css.match(/#scene\.fd-home\.tinted \.fd-aur i::after\{opacity:([.\d]+)\}/)[1], voile = 1 - Math.pow(1 - lueur, 1.6);
    assert.ok(/#scene\.fd-home\.tinted \.fd-aur i::before\{opacity:0\}/.test(css) && /#scene\.fd-home \.hs-tint\{display:none\}/.test(css), "taches roses effacées, voile uniforme remplacé par la lueur");
    const teintes = [...new Set([...L.THEMES.map(t => t.a), ...[...cr.matchAll(/const TEINTE_(?:SAISON|FAMILLE) = \{([^}]*)\}/g)].flatMap(m => m[1].match(/#[0-9A-F]{6}/gi))])];
    assert.ok(teintes.length > 20 && lueur <= .09, "lueur relevée");
    const { ink, muted } = THEME_CSS.base;
    for(const f of [...acc, ...calme]) { exige("encre sur le dégradé", ink, hex6(f), 4.5); exige("texte atténué sur le dégradé", muted, hex6(f), 4.5); }
    for(const [c, a] of taches) for(const f of acc) exige("texte atténué au cœur d'une tache", muted, hex6(sur(c, a, f)), 4.5);
    for(const f of acc) for(const t of teintes) exige(`texte atténué dans la lueur ${t}`, muted, hex6(sur(rgb(t), voile, f)), 4.5);
  });
  await test("Autocollants : aplats, contour encre et ombre dure ; zones interdites (logo, titres, textes, boutons, billet, cartes, chatons)", () => {
    const mod = cr.slice(cr.indexOf("const Fond = (() => {"), cr.indexOf("})();", cr.indexOf("const Fond = (() => {")));
    assert.ok(mod.length > 2000 && !/blur|filter|Gradient|gradient/.test(mod), "aplats seulement, aucun flou");
    assert.ok(mod.includes('transform="translate(${d} ${d})" fill="${INK}"') && mod.includes('stroke="${INK}" stroke-width="${o}"'), "ombre dure décalée et contour encre");
    for(const z of [".logo", "h1", "p", ".btn", "button", ".ticket", ".home-card", ".panel", ".site-foot", ".mc-chat", ".mc-logo", ".mca-bulle"]) assert.ok(new RegExp(`(CONTENANTS|FEUILLES)="[^"]*${z.replace(".", "\\.")}[,"]`).test(mod), `zone interdite : ${z}`);
    assert.ok(mod.includes("place de Lilas"), "place réservée de Lilas au-dessus du billet");
    assert.ok(mod.includes("if(!libre(b, Z) || !libre(b, pris)) return false;"), "jamais posé sur une zone");
    assert.ok(/#fond-motifs\{position:absolute;[^}]*pointer-events:none/.test(css), "couche dans la page, jamais touchable");
    const S = PAGE.lire("S"); Object.assign(S, { step: "home", theme: "base", anim: "n" }); PAGE.lire("renderCreator")();
    assert.ok(PAGE.zones["#app"].innerHTML.startsWith('<div id="fond-motifs" aria-hidden="true"></div>'), "accueil : couche des autocollants");
    S.step = 1; PAGE.lire("renderCreator")();
    assert.ok(PAGE.zones["#app"].innerHTML.startsWith('<div id="fond-motifs" class="fm-calme" aria-hidden="true"></div>'), "étape 1 : autocollants discrets");
    Object.assign(S, { step: 2, theme: "amour" }); PAGE.lire("renderCreator")();
    assert.ok(!PAGE.zones["#app"].innerHTML.includes("fond-motifs"), "autre thème : la scène du thème, sans autocollants");
  });
  await test("Canvas Decor : les « ? » de l'accueil passent au trait et s'effacent près des zones ; la personne invitée en Lilas ne change pas", () => {
    const D = PAGE.lire("DECOR");
    assert.ok(D.accueil.trait && D.accueil.zones && D.accueil.move === D.base.move && D.accueil.shape === D.base.shape, "mêmes « ? » qui montent, au trait");
    assert.ok(D.accueil.tel === 30 && !D.base.tel && ix.includes("(W<600?cfg().tel||18:26)"), "téléphone : 30 « ? » sur l'accueil et la création (cartes pleine largeur), 18 ailleurs (invitation reçue inchangée)");
    assert.deepEqual(D.base.cols, ["#E83F86", "#1F1546", "#A893EE"], "Lilas de la personne invitée inchangé");
    assert.ok(ix.includes('Decor.set(scene==="home" || scene==="calme" ? "accueil" : id||"base", lv);'), "accueil et écrans en Lilas seulement");
    assert.ok(ix.includes("if(Z.length){ a*=zoneFade(p); if(a<.01) continue; }"), "jamais dessiné sur une zone");
    assert.ok(ix.includes("qSpriteT(teinteQ||col)") && /el\.classList\.remove\("tinted"\);\n  Decor\.teinte\(c\);/.test(ix), "reflet : les « ? » prennent la couleur de la catégorie, puis reprennent les leurs");
    for(const cl of ['class="fm-c" fill="${RABAT}"', 'class="fm-s" fill="none" stroke="${col}"', 'class="fm-c" fill="${BOITE}"']) assert.ok(cr.includes(cl), "autocollants : couleur reprise par le reflet, " + cl);
    assert.ok(/#scene\.tinted ~ #app \.fm-c\{fill:var\(--tint\)\}/.test(css), "reflet sur les autocollants");
    assert.ok(cr.includes("Decor.zones(modeNow ? ()=>zones(true, 4, true) : null);") && cr.includes("if(!feuilles) $$(CONTENANTS).forEach(pose);"), "zones fournies par Fond (coordonnées de la page), retirées ailleurs ; canvas sous la page : seulement ce qui est posé sur le fond (les cartes opaques cachent déjà les « ? »)");
    assert.ok(/#decor\{position:fixed;inset:0;pointer-events:none;z-index:0\}/.test(ix) && ix.includes(".wrap,.inv{position:relative;z-index:1}"), "canvas sous le contenu");
    assert.ok(ix.includes("zx=scrollX; zy=scrollY;") && !ix.includes('addEventListener("scroll",()=>{ zoneSale'), "défilement : zones décalées, jamais relues à chaque image");
    ouvrir(INV({ th: "base" })); PAGE.lire("renderEnvelope")();
    assert.equal(sceneZone.className, "scene-base", "invitation en Lilas : sa scène habituelle");
  });
  await test("Pages statiques : gardent la scène habituelle de l'accueil (règles du fond de l'appli exclues)", () => {
    assert.ok(readFileSync(RACINE + "outils/pages.mjs", "utf8").includes(":hover|\\.fd-/.test(sel(b))"), "règles .fd- exclues");
    for(const f of ["404.html", "invitation-anniversaire/index.html"]) assert.ok(!readFileSync(RACINE + f, "utf8").includes("fd-"), f);
  });
}

/* ---------- Bilan ---------- */
console.log(`\n${ko ? "❌" : "✅"} ${ok} tests réussis, ${ko} en échec (graine ${GRAINE}${ko ? ` — pour rejouer : node tests/run.mjs --graine=${GRAINE}` : ""})`);
if(ko){ console.log(echecs.map(e => "  - " + e).join("\n")); process.exitCode = 1; }
