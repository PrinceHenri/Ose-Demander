/* Relevé de l'affichage : le HTML et les textes produits par les écrans et les fonctions qui écrivent des textes
   (accueil, création avec chaque modèle, invitations de référence, refus, après le Oui, rappel, erreurs, historique,
   agenda, story, notifications de sw.js). Horloge et hasard figés : deux relevés du même code sont identiques.
   Sert à vérifier qu'un changement de structure (extraction des textes) ne change rien à l'affichage français :
     node tests/affichage.mjs --ecrire   (empreintes de référence, tests/affichage-fr.json)
   puis le banc compare (section « Textes »). */
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { chargerPage } from "./page.mjs";
import { REFERENCES } from "./references.mjs";

const RACINE = fileURLToPath(new URL("..", import.meta.url));
const MAINTENANT = Date.UTC(2026, 9, 20, 8, 30); // 20 octobre 2026

/* Horloge et hasard figés pendant le relevé */
function figer(){
  const VraieDate = globalThis.Date, vraiHasard = Math.random;
  let graine = 1;
  class DateFigee extends VraieDate {
    constructor(...a){ if(a.length) super(...a); else super(MAINTENANT); }
    static now(){ return MAINTENANT; }
  }
  globalThis.Date = DateFigee;
  Math.random = () => { graine = (graine * 16807) % 2147483647; return (graine - 1) / 2147483646; };
  return { reprendre(){ globalThis.Date = VraieDate; Math.random = vraiHasard; }, remettre(){ graine = 1; } };
}

/* anglais : les mêmes écrans en anglais (choix « en », lang/en.json chargé) ; manques reçoit chaque texte français passé à Tx()
   sans traduction anglaise */
export async function relever({ anglais = false, manques = new Set() } = {}){
  const horloge = figer(), out = {};
  const noter = async (nom, f) => {
    horloge.remettre();
    try{ const v = await f(); out[nom] = typeof v === "string" ? v : JSON.stringify(v); }
    catch(e){ out[nom] = "ERREUR " + String(e?.message || e).slice(0, 200); }
  };
  try{
    const FICH = ["scenes", "creer", "groupe-commun", "groupe-invite", "groupe-orga"];
    const EN_JSON = anglais ? JSON.parse(readFileSync(RACINE + "lang/en.json", "utf8")) : null;
    let trad = null;
    const page = (o = {}) => {
      const stockage = o.stockage || new Map();
      if(anglais){ stockage.set("ose-anglais-test", "1"); stockage.set("ose-lang", "en"); }
      const P = chargerPage({ fichiers: FICH, ...o, stockage }); P.ecrire("SEASON_TODAY", "2026-10-15");
      if(anglais){
        if(!trad){ const m = P.lire("langValider")(EN_JSON); trad = { get: k => { const t = m.get(k); if(t === undefined && k) manques.add(k); return t; } }; }
        P.ecrire("EN", trad);
      }
      return P;
    };
    const P = page(), Ps = page({ share: true }), Pi = page({ ios: true });
    const app = X => X.zones["#app"].innerHTML, main = X => X.zones["#main"].innerHTML;
    const san = P.lire("sanitize");

    /* ---------- Invitations : chaque lien de référence, et quelques variantes ---------- */
    const invs = REFERENCES.map((r, i) => [`ref${i}`, r.attendu]);
    const INV = x => san({ f: "Alex", t: "Sam", o: "date", th: "amour", q: "Ça te dit un rendez-vous avec moi ?", n: "fuit",
      c: "wa", ci: "06 00 00 00 01", m: "Prépare ton plus beau sourire.", a: { v: "v", x: "Dîner" }, d: "2026-11-14", h: "20:00", ...x });
    invs.push(["base", INV({})], ["creneaux", INV({ d: undefined, h: undefined, sl: [["2026-11-14", "20:00"], ["2026-11-21", "19:30"]] })],
      ["any", INV({ c: "any", ci: undefined })], ["sms", INV({ c: "sms" })], ["snap", INV({ c: "snap", ci: "exemple" })],
      ["surprise", INV({ a: { v: "s", x: "", h: "Prévois des baskets" }, l: { v: "s", x: "" } })],
      ["revele", INV({ a: { v: "r", x: "Cinéma", at: "2026-11-14T18:00" }, l: { v: "r", x: "Place de l'Exemple", at: "2026-11-14T19:00" } })],
      ["groupe", INV({ gp: undefined, c: "any", ci: undefined, t: "La bande" })], ["chatons", INV({ mc: 1 })], ["sansAnim", INV({ an: "0" })]);
    for(const tn of ["drole", "mignon", "theatral", "romantique"]) invs.push([`ton-${tn}`, INV({ tn })]);
    for(const n of ["retrecit", "supplie", "transforme"]) invs.push([`non-${n}`, INV({ n })]);
    for(const [nom, d0] of invs){
      for(const [X, x] of [[P, ""], [Ps, "+partage"], [Pi, "+ios"]]){
        if(x && !nom.startsWith("ref1") && nom !== "base" && nom !== "creneaux") continue;
        const k = nom + x;
        const ouvrir = (slot = null, mode = "yes") => {
          X.ecrire("D", d0); X.ecrire("chosenSlot", slot); X.ecrire("afterMode", mode);
          X.ecrire("remState", "ok"); X.ecrire("remLink", "http://localhost:8000/#i=yExemple");
          X.ecrire("yesDone", false); X.ecrire("refused", false);
          X.lire("initReveals")();
        };
        await noter(`${k} enveloppe`, () => { ouvrir(); X.lire("renderEnvelope")(); return app(X) + X.lire("document").title; });
        if(d0.ix) await noter(`${k} intro`, () => { X.lire("renderIntro")(); return app(X); });
        await noter(`${k} question`, () => { ouvrir(); X.lire("renderInvite")(); return app(X); });
        await noter(`${k} vrai refus`, () => { X.lire("openRefuse")(); return main(X); });
        for(const why of ["non", "date", "libre"]) for(const multi of [false, true])
          await noter(`${k} refus ${why} ${multi}`, () => X.lire("refuseDefault")(why, d0.f, multi));
        await noter(`${k} oui`, () => { ouvrir(); X.lire("renderInvite")(); X.lire("sayYes")(); return main(X) + app(X); });
        await noter(`${k} après le Oui`, () => { ouvrir(); return X.lire("afterHTML")("C'est un oui !", ""); });
        await noter(`${k} après le Oui, créneau`, () => { ouvrir(0); return X.lire("afterHTML")("C'est un oui !", "") + X.lire("replyText")(); });
        await noter(`${k} réponse`, () => { ouvrir(0); return X.lire("replyText")() + "|" + X.lire("replyLabel")() + "|" + X.lire("whenText")(); });
        await noter(`${k} détails`, () => { ouvrir(0); return X.lire("detailsHTML")() + X.lire("actionsHTML")() + X.lire("calButtonsHTML")() + X.lire("revealButtonsHTML")(); });
        await noter(`${k} agenda`, () => { ouvrir(0); const ev = X.lire("calEvent")(); return JSON.stringify(ev) + X.lire("googleCalUrl")(ev); });
        await noter(`${k} révélations`, () => { ouvrir(0); const evs = X.lire("revealEvents")(d0, MAINTENANT, "http://localhost:8000/#i=yExemple"); return JSON.stringify(evs) + X.lire("icsText")(evs, new Date(MAINTENANT)); });
        await noter(`${k} notifications`, () => { ouvrir(0); return ["y", "n"].map(kind => X.lire("notifBtnHTML")(kind)).join("|") + X.lire("revealNotifHTML")(); });
        await noter(`${k} rappel`, () => { X.ecrire("D", X.lire("reminderData")(d0, 0)); X.ecrire("afterMode", "reminder"); X.lire("initReveals")(); X.lire("renderReminder")(); return app(X); });
        await noter(`${k} partagée`, () => { X.ecrire("D", X.lire("shareData")(d0, 0)); X.lire("initReveals")(); X.lire("renderShared")(); return app(X); });
        await noter(`${k} groupe`, () => { ouvrir(); X.lire("groupeForm")("o"); return main(X); });
        await noter(`${k} reçue`, () => JSON.stringify(X.lire("recueEntry")(d0, "http://localhost:8000/#i=yExemple", "2026-10-20T08:30:00.000Z", "id1")));
      }
    }
    for(const lv of ["n", "0"]) for(const k of ["supprime", "expire", "introuvable", "incomplet", "reseau", "charge", "version"])
      await noter(`erreur ${k} ${lv}`, () => { P.lire("renderLinkError")(k, lv); return app(P) + P.lire("document").title; });
    // Scène de chaque thème (décor de fond et élément vedette, avec ses textes), et celle de l'accueil
    for(const t of P.lire("THEMES")) await noter(`scène ${t.id}`, () => { const s = P.lire("SCENES")[t.id]; return s ? s.wall + s.sign : "aucune"; });
    await noter("scène accueil", () => P.lire("HOME_SCENE"));
    await noter("exemple", () => JSON.stringify(P.lire("demoData")()));
    await noter("son", () => P.lire("soundBtn")());
    await noter("accueil lien", () => P.lire("lienAccueil")?.() ?? "");
    await noter("rdv3", () => ["r:1", "e:2"].map(c => P.lire("rdv3HTML")(c)).join("|"));

    /* ---------- Création ---------- */
    for(const jour of ["2026-10-15", "2026-12-10", "2027-01-10", "2027-02-05", "2027-04-01", "2027-05-25", "2027-06-18"]){
      for(const [X, x] of [[P, ""], [Ps, "+partage"]]){
        X.ecrire("SEASON_TODAY", jour);
        const S = X.lire("S");
        await noter(`${jour}${x} accueil`, () => { S.step = "home"; X.lire("renderCreator")(); return app(X) + X.lire("homeHTML")(); });
        if(x) continue;
        await noter(`${jour} bandeau`, () => X.lire("seasonBannerHTML")());
      }
    }
    P.ecrire("SEASON_TODAY", "2026-10-15"); Ps.ecrire("SEASON_TODAY", "2026-10-15");
    const S = P.lire("S"), Sp = Ps.lire("S");
    const tpls = P.lire("TEMPLATES").map(t => t.id);
    const base = structuredClone(S);
    for(const id of ["", ...tpls]){
      for(const groupe of id === "date" || id === "monanniv" ? [false, true] : [false]){
        for(const [X, SS, x] of [[P, S, ""], [Ps, Sp, "+partage"]]){
          if(x && id !== "date") continue;
          Object.keys(SS).forEach(k => delete SS[k]); Object.assign(SS, structuredClone(base));
          if(id) await noter(`modèle ${id} ${groupe}${x} appliquer`, () => { X.lire("applyTemplate")(id); return ""; });
          SS.from = "Alex"; SS.to = groupe ? "La bande" : "Sam"; if(groupe) SS.groupe = true;
          for(const n of [1, 2, 3, 4]) await noter(`modèle ${id} ${groupe}${x} étape ${n}`, () => { SS.step = n; SS.link = ""; X.lire("renderCreator")(); return app(X); });
          await noter(`modèle ${id} ${groupe}${x} lien prêt`, () => { SS.step = 4; SS.link = "http://localhost:8000/#i=y" + "A".repeat(400); X.lire("renderCreator")(); return app(X); });
          await noter(`modèle ${id} ${groupe}${x} récapitulatif`, () => X.lire("previewHTML")() + X.lire("whenRecap")() + X.lire("styleRecap")() + X.lire("occLabel")());
          for(const n of [1, 2, 3, 4]) await noter(`modèle ${id} ${groupe}${x} contrôle ${n}`, () => { SS.step = n; return JSON.stringify(X.lire("checkScreen")(n)); });
        }
      }
    }
    // Création : champs vides, date passée, créneaux, programme
    Object.keys(S).forEach(k => delete S[k]); Object.assign(S, structuredClone(base));
    for(const n of [1, 2, 3, 4]) await noter(`vide contrôle ${n}`, () => JSON.stringify(P.lire("checkScreen")(n)));
    await noter("image : pour qui", () => [false, true].flatMap(g => [false, true].flatMap(i => [false, true].map(z => P.lire("imageWhoNote")(g, i, z)))).join("|"));
    await noter("pied de page", () => P.lire("footerHTML")({}) + P.lire("footerHTML")({ installer: false }));
    await noter("notif création", () => P.lire("notifHTML")());

    /* ---------- Mes invitations ---------- */
    const lien = c => "http://localhost:8000/#i=" + c;
    const entrees = [], recues = [];
    let i = 0;
    for(const r of REFERENCES.slice(0, 12)){
      const d = await P.lire("decodeData")(r.lien);
      const e = P.lire("entryFrom")(d, lien(r.lien), "2026-10-01T10:00:00.000Z", "entree" + i);
      if(i % 3 === 1) Object.assign(e, { ok: "2026-10-03T10:00:00.000Z", okSlot: 0 });
      entrees.push(e);
      i++;
    }
    for(const r of REFERENCES.slice(12, 24)){
      const d = await P.lire("decodeData")(r.lien);
      const q = P.lire("recueEntry")(d, lien(r.lien), "2026-10-02T10:00:00.000Z", "recue0" + i);
      if(i % 3 === 0) Object.assign(q, { rep: "o", repAt: "2026-10-03T10:00:00.000Z", repSlot: 0, ag: { t: "Dîner", l: "Place de l'Exemple", e: "" } });
      if(i % 3 === 1) Object.assign(q, { rep: "n", repAt: "2026-10-03T10:00:00.000Z" });
      recues.push(q); i++;
    }
    for(const [nom, env, rec, tab] of [["vide", [], [], "envoyees"], ["envoyées", entrees, recues, "envoyees"], ["reçues", entrees, recues, "recues"], ["une", entrees.slice(0, 1), [], "envoyees"]]){
      const X = page({ stockage: new Map([["ose-historique", JSON.stringify(env)], ["ose-recues", JSON.stringify(rec)]]) });
      X.ecrire("histTab", tab);
      await noter(`historique ${nom}`, () => { X.lire("renderHistory")(); return app(X) + X.lire("document").title; });
    }

    /* ---------- Story (app/story.js) et notifications (sw.js) ---------- */
    const story = readFileSync(RACINE + "app/story.js", "utf8");
    const TxPage = (() => { try{ return P.lire("Tx"); }catch(e){ return s => s; } })();
    const texteStory = Function("Tx", story.slice(story.indexOf("const EMO"), story.indexOf("const PICTO")) + "\nreturn texte;")(TxPage);
    for(const fam of ["amour", "noel", "reveillon", "galette", "anniv", "famille", "bebe", "paques", "amis", "musique", "halloween", "honneur", "annonce", "surprises", "", "neutre"])
      for(const groupe of [false, true]) for(const p of [false, true])
        await noter(`story ${fam} ${groupe} ${p}`, () => texteStory({ fam, groupe, prenom: "Alex" }, p));
    // sw.js entier, avec un faux « self » (ses écouteurs ne sont jamais appelés ici)
    const sw = readFileSync(RACINE + "sw.js", "utf8");
    const fns = Function("self", "caches", "fetch", "indexedDB", sw + "\nreturn { frWhen, rdvTexte, grpTexte, hFr, dansFr, regler: (l, m) => { LOC = l; EN = m; } };")({ addEventListener(){}, registration: {}, location: new URL("https://osedemander.fr/sw.js") }, {}, () => {}, {});
    if(anglais) fns.regler("en-US", trad);
    await noter("sw date", () => [["2026-11-14", "20:00"], ["2026-11-14", "20:30"], ["2026-12-01", "09:05"]].map(fns.frWhen).join("|"));
    for(const x of [null, {}, { titre: "Dîner", rdv: MAINTENANT + 3 * 36e5, lieu: "Place de l'Exemple" }, { titre: "Dîner", rdv: MAINTENANT + 2 * 6e4 }, { titre: "Fête", rdv: MAINTENANT + 50 * 6e4, lieu: "" }])
      await noter(`sw rdv ${JSON.stringify(x)}`, () => fns.rdvTexte(x, MAINTENANT));
    for(const [x, n] of [[{ q: "Tu viens ?" }, 1], [{ q: "Tu viens ?" }, 3], [{}, 1], [{}, 2], [null, 1]])
      await noter(`sw groupe ${JSON.stringify(x)} ${n}`, () => fns.grpTexte(x, n));
  } finally { horloge.reprendre(); }
  return out;
}

export const empreinte = s => createHash("sha256").update(s).digest("base64").slice(0, 16);

if(process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]){
  const out = await relever();
  const fichier = process.argv.find(a => a.startsWith("--sortie="))?.slice(9);
  if(fichier) writeFileSync(fichier, JSON.stringify(out, null, 1));
  if(process.argv.includes("--ecrire")){
    const e = Object.fromEntries(Object.entries(out).map(([k, v]) => [k, empreinte(v)]));
    writeFileSync(RACINE + "tests/affichage-fr.json", JSON.stringify(e, null, 0).replace(/","/g, '",\n"'));
  }
  const erreurs = Object.entries(out).filter(([, v]) => v.startsWith("ERREUR"));
  console.log(`${Object.keys(out).length} relevés, ${erreurs.length} en erreur`);
  for(const [k, v] of erreurs.slice(0, 40)) console.log(" ", k, v.slice(0, 120));
}
