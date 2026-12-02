/* Textes affichés : repérage des textes français écrits en dur dans le code (hors de Tx("…") et des tables de données).
   Sert au banc (section « Textes ») : tout texte affiché passe par Tx(), pour pouvoir être traduit (lang/en.json).
   Lecteur volontairement simple : chaînes '…' "…", gabarits `…${…}…`, commentaires, expressions régulières. */

/* ---------- Lecteur du code ---------- */
const MOTS_AVANT_REGEX = new Set(["return", "typeof", "case", "in", "of", "new", "delete", "void", "throw", "else", "do", "yield", "await", "instanceof"]);
const OUVRE = { "(": ")", "[": "]", "{": "}" };

/* Lit le code de src à partir de i ; s'arrête sur le fermant `fin` au niveau 0 (renvoie son indice) ou à la fin.
   Remplit jetons : {k:"s", a, b, q} (chaîne, a..b guillemets compris) et {k:"t", a, b, parts:[[a,b]], exprs:[[a,b]]}. */
export function lire(src, i = 0, fin = null, jetons = []){
  const n = src.length, pile = [];
  let prec = null; // dernier élément significatif : "v" (valeur), "p" (ponctuation), ou un mot-clé
  while(i < n){
    const c = src[i];
    if(c === " " || c === "\t" || c === "\n" || c === "\r"){ i++; continue; }
    if(c === "/" && src[i + 1] === "/"){ while(i < n && src[i] !== "\n") i++; continue; }
    if(c === "/" && src[i + 1] === "*"){ const e = src.indexOf("*/", i + 2); i = e < 0 ? n : e + 2; continue; }
    if(c === "'" || c === '"'){
      let j = i + 1;
      while(j < n && src[j] !== c){ if(src[j] === "\\") j++; else if(src[j] === "\n") break; j++; }
      jetons.push({ k: "s", a: i, b: j + 1, q: c }); i = j + 1; prec = "v"; continue;
    }
    if(c === "`"){
      const t = { k: "t", a: i, b: 0, parts: [], exprs: [] }; jetons.push(t);
      let j = i + 1, debut = j;
      while(j < n && src[j] !== "`"){
        if(src[j] === "\\"){ j += 2; continue; }
        if(src[j] === "$" && src[j + 1] === "{"){
          t.parts.push([debut, j]);
          const e = lire(src, j + 2, "}", jetons);
          t.exprs.push([j + 2, e]); j = e + 1; debut = j; continue;
        }
        j++;
      }
      t.parts.push([debut, j]); t.b = j + 1; i = j + 1; prec = "v"; continue;
    }
    if(c === "/"){
      if(prec === null || prec === "p" || MOTS_AVANT_REGEX.has(prec)){
        let j = i + 1, classe = false;
        while(j < n){
          const d = src[j];
          if(d === "\\"){ j += 2; continue; }
          if(d === "[") classe = true; else if(d === "]") classe = false;
          else if(d === "/" && !classe) break;
          else if(d === "\n") break;
          j++;
        }
        j++; while(j < n && /[a-z]/i.test(src[j])) j++;
        i = j; prec = "v"; continue;
      }
      i++; prec = "p"; continue;
    }
    if(/[A-Za-z0-9_$]/.test(c)){
      let j = i; while(j < n && /[A-Za-z0-9_$.]/.test(src[j])) j++;
      const mot = src.slice(i, j); i = j; prec = MOTS_AVANT_REGEX.has(mot) ? mot : "v"; continue;
    }
    if(OUVRE[c]){ pile.push(OUVRE[c]); i++; prec = "p"; continue; }
    if(c === ")" || c === "]" || c === "}"){
      if(!pile.length && c === fin) return i;
      pile.pop(); i++; prec = c === "}" ? "p" : "v"; continue;
    }
    i++; prec = "p";
  }
  return i;
}

/* Valeur d'une chaîne ou d'un gabarit sans expression */
export const valeur = raw => Function(`"use strict";return ${raw}`)();

/* ---------- Ce qui ressemble à un texte français affiché ---------- */
const MOTS = new Set("le la les de des du un une ton ta tes tu te toi et à au aux pour sur avec est pas en ne que qui ce cet cette il on mon ma mes son sa ses ou par plus rien dans si oui non je me sans vos votre nous vous".split(" "));
const ACCENTS = /[àâäéèêëîïôöùûüçœÀÂÉÈÊÎÔÙÛÇŒ«»’…]/;
export function estTexte(s){
  s = s.replace(/&nbsp;|&#160;/g, " ").replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
  if(s.length < 2 || !/[A-Za-zÀ-ÿ]{2}/.test(s)) return false;
  if(/^(https?:|data:|mailto:|\/|\.\/|#|[.#[][a-z]|@)/.test(s)) return false;
  if(/[{};]/.test(s) && /[a-z-]+\s*:\s*[^ ]/.test(s) && !/[?!.…]$/.test(s)) return false; // CSS
  if(/^[MmLlCcQqZzHhVvAaSsTt0-9 .,\-]+$/.test(s)) return false; // tracés SVG
  if(/\d+px "/.test(s)) return false; // polices du canevas
  if(/^[a-z][A-Za-z0-9]*$/.test(s) && !ACCENTS.test(s)) return false; // identifiant
  if(/^[a-z0-9\-_ :.]+$/.test(s) && !s.split(" ").some(w => MOTS.has(w))) return false; // classes, clés
  if(/^[A-Z0-9_\-]+$/.test(s)) return false;
  if(/^(Ose Demander|Bricolage Grotesque|Caveat|Escape|Enter|Tab|GET|POST|PUT|DELETE|Content-Type|WhatsApp|SMS|Snapchat|Instagram|Messenger|Facebook|TikTok|Google Agenda)$/.test(s)) return false;
  if(ACCENTS.test(s)) return true;
  if(/^[A-ZÀ-Ý][a-zà-ÿ]+-[a-zà-ÿ]+[ !?.…]*$/.test(s)) return true; // mot composé : « Scanne-moi »
  const mots = s.toLowerCase().split(/[^a-zà-ÿ]+/).filter(Boolean);
  if(/ /.test(s) && mots.some(w => MOTS.has(w) || /^(l|d|j|m|n|s|t|qu)$/.test(w))) return true;
  if(/ /.test(s) && /^[A-ZÀ-Ý][a-zà-ÿ']+ [a-zà-ÿ' ]+[.!?…]?$/.test(s)) return true;
  // Phrase : commence par une majuscule, au moins deux mots, aucun caractère de code
  if(/^[A-ZÀ-Ý][a-zà-ÿ'’]* /.test(s) && (s.match(/[A-Za-zÀ-ÿ]{2,}/g) || []).length >= 2 && !/[=<>{}$_\\\/;|#@]/.test(s)) return true;
  if(/^[A-ZÀ-Ý][a-zà-ÿ]+( [a-zà-ÿ]+)*[ .!?…]*$/.test(s)) return true;
  if(/[?!.]$/.test(s) && / /.test(s)) return true;
  return false;
}

/* ---------- Plages à ignorer : tables de données (textes français de référence, traduits par leur valeur) ---------- */
export function plagesTables(src, noms){
  const plages = [];
  for(const nom of noms){
    const re = new RegExp(`(?:const|let|var)\\s+${nom.replace(/\$/g, "\\$")}\\s*=\\s*`, "g");
    let m;
    while((m = re.exec(src))){
      let i = m.index + m[0].length;
      while(/\s/.test(src[i])) i++;
      const o = src[i];
      if(!OUVRE[o]) continue;
      const e = lire(src, i + 1, OUVRE[o]);
      plages.push([m.index, e + 1, nom]);
    }
  }
  return plages;
}

/* ---------- Morceaux de texte d'un gabarit (hors balises), et attributs lisibles ---------- */
const ATTRS = /\b(aria-label|title|placeholder|alt|aria-roledescription|aria-valuetext)="([^"]*)"/g;
const CODE = /[=<>{}$_\\\/;|#@`]/;
/* Texte d'une balise ou d'un attribut lisible : au moins un mot, rien qui ressemble à du code (la marque exceptée) */
const texteHTML = net => net.trim() !== "Ose Demander" && (estTexte(net) || (/[A-Za-zÀ-ÿ]{2,}/.test(net) && !CODE.test(net)));
/* Renvoie [{a, b, texte, partiel}] : positions dans src. partiel = le morceau touche une expression ${…} */
export function morceauxGabarit(src, t){
  // Texte du gabarit avec chaque expression remplacée par \u0001, et correspondance vers src
  let plat = "", pos = [];
  t.parts.forEach(([a, b], i) => {
    for(let k = a; k < b; k++){ plat += src[k]; pos.push(k); }
    if(i < t.exprs.length){ plat += "\u0001"; pos.push(-1); }
  });
  const res = [];
  const posA = k => { while(k > 0 && pos[k] < 0) k--; return Math.max(0, pos[k]); };
  if(!/<[a-zA-Z\/!]/.test(plat)) return null; // pas de HTML : le gabarit entier est un texte
  let i = 0, debut = 0, dansBalise = false, ignore = false;
  const fermeTexte = j => {
    if(dansBalise || ignore || j <= debut) return;
    const morceau = plat.slice(debut, j);
    const net = morceau.replace(/\u0001/g, " ").replace(/\s+/g, " ");
    if(!texteHTML(net)) return;
    const g = morceau.length - morceau.trimStart().length, d = morceau.length - morceau.trimEnd().length;
    const a = debut + g, b = j - d;
    res.push({ a: posA(a), b: posA(b - 1) + 1, texte: plat.slice(a, b), partiel: plat.slice(a, b).includes("\u0001") });
  };
  while(i < plat.length){
    const c = plat[i];
    if(!dansBalise && c === "<" && /[a-zA-Z\/!]/.test(plat[i + 1] || "")){
      fermeTexte(i);
      if(plat.startsWith("<!--", i)){ const e = plat.indexOf("-->", i); i = e < 0 ? plat.length : e + 3; debut = i; continue; }
      const nomBalise = (plat.slice(i + 1).match(/^\/?([a-zA-Z]+)/) || [])[1]?.toLowerCase();
      if(nomBalise === "style" || nomBalise === "script") ignore = plat[i + 1] !== "/";
      dansBalise = true; debut = i; i++; continue;
    }
    if(dansBalise && c === ">"){
      const balise = plat.slice(debut, i);
      let m; ATTRS.lastIndex = 0;
      while((m = ATTRS.exec(balise))){
        const v = m[2], a = debut + m.index + m[0].indexOf('"') + 1;
        const net = v.replace(/\u0001/g, " ").replace(/\s+/g, " ");
        if(v && texteHTML(net)) res.push({ a: posA(a), b: posA(a + v.length - 1) + 1, texte: v, partiel: v.includes("\u0001"), attr: true });
      }
      dansBalise = false; i++; debut = i; continue;
    }
    if(dansBalise && (c === '"' || c === "'")){ const e = plat.indexOf(c, i + 1); i = e < 0 ? plat.length : e + 1; continue; }
    i++;
  }
  fermeTexte(plat.length);
  return res;
}

/* Le jeton (ou le morceau) est-il déjà l'argument de Tx( … ) ? */
export const dansTx = (src, a) => /\b(Tx|Tl|TlAcc)\(\s*$/.test(src.slice(Math.max(0, a - 8), a));
const dansPlage = (plages, a) => plages.some(([x, y]) => a >= x && a < y);

/* Textes en dur d'un code : [{ligne, texte, genre}] */
export function textesEnDur(src, { tables = [], ignorer = () => false } = {}){
  const jetons = []; lire(src, 0, null, jetons);
  const plages = plagesTables(src, tables);
  const ligne = a => src.slice(0, a).split("\n").length;
  const res = [];
  for(const j of jetons){
    if(dansPlage(plages, j.a) || dansTx(src, j.a)) continue;
    if(j.k === "s" || (j.k === "t" && !j.exprs.length && !/<[a-zA-Z\/!]/.test(src.slice(j.a, j.b)))){
      let v; try{ v = valeur(src.slice(j.a, j.b)); }catch(e){ continue; }
      if(/<[a-zA-Z\/!]/.test(v)){
        // chaîne qui contient du HTML : ses morceaux de texte
        const t = { parts: [[j.a + 1, j.b - 1]], exprs: [] };
        for(const m of morceauxGabarit(src, t) || []) if(!ignorer(m.texte)) res.push({ ligne: ligne(m.a), texte: m.texte, genre: "html" });
        continue;
      }
      if(estTexte(v) && !ignorer(v)) res.push({ ligne: ligne(j.a), texte: v, genre: j.k === "s" ? "chaîne" : "gabarit" });
      continue;
    }
    if(j.k === "t"){
      const m = morceauxGabarit(src, j);
      if(m === null){
        // gabarit sans HTML, avec expressions : une phrase à variables
        const net = j.parts.map(([a, b]) => src.slice(a, b)).join(" ");
        // (une liaison seule entre deux variables compte aussi : « ${date} à ${heure} »)
        if((estTexte(net) || (/(^|\s)(à|et|ou|de|du|des|avec|pour|sur|puis|chez)(\s|$)/.test(net) && !/[{};<>=]/.test(net))) && !ignorer(src.slice(j.a, j.b))) res.push({ ligne: ligne(j.a), texte: src.slice(j.a, j.b), genre: "phrase" });
        continue;
      }
      for(const x of m) if(!dansTx(src, x.a - 2) && !ignorer(x.texte)) res.push({ ligne: ligne(x.a), texte: x.texte, genre: x.partiel ? "partiel" : x.attr ? "attribut" : "html" });
    }
  }
  return res;
}
