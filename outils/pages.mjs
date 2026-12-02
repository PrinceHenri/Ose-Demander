/* Fabrique les pages d'occasion (référencement), la page 404 et sitemap.xml, à partir de outils/pages-data.mjs
   et du vrai code de index.html (couleurs des thèmes, scènes illustrées, modèles) : une seule source, pages fidèles au site.
   Pages statiques : tout le texte est lisible sans JavaScript ; aucun appel extérieur ; CSS limité à ce qui sert.
   Usage : node outils/pages.mjs              écrit les fichiers
           node outils/pages.mjs --verifier   n'écrit rien, liste les fichiers qui ne sont pas à jour (utilisé par le banc) */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chargerPage } from "../tests/page.mjs";
import { PAGES, FAQ_COMMUNE, MISE_A_JOUR } from "./pages-data.mjs";
import { PAGES_EN, ACCUEIL_EN, FAQ_COMMUNE_EN, MISE_A_JOUR_EN } from "./pages-data-en.mjs";
import { CSP_STATIQUE, balise } from "./csp.mjs";

const RACINE = fileURLToPath(new URL("..", import.meta.url)), SITE = "https://osedemander.fr/";
const P = chargerPage();
const esc = P.lire("esc"), SCENES = P.lire("SCENES"), TEMPLATES = P.lire("TEMPLATES"), THEMES = P.lire("THEMES"), OCC = P.lire("OCC"), HOME_SCENE = P.lire("HOME_SCENE");
const footerHTML = P.lire("footerHTML"), readable = P.lire("readable"), FOOT_BG = P.lire("FOOT_BG");
/* Pages anglaises : la même page chargée en anglais (lang/en.json), scènes redessinées avec leurs textes anglais */
const EN_JSON = JSON.parse(readFileSync(RACINE + "lang/en.json", "utf8"));
const PE = chargerPage();
PE.ecrire("EN", PE.lire("langValider")(EN_JSON)); PE.ecrire("LANG", "en");
PE.lire(readFileSync(RACINE + "app/scenes.js", "utf8"));
const SCENES_EN = PE.lire("SCENES"), footerEN = PE.lire("footerHTML");
const en = s => EN_JSON[s] ?? s;
// Texte visible en anglais : échappé seulement (pas de typographie française)
const te = s => esc(s);
/* Textes de la mise en page, par langue */
export const UI = {
  fr: { lang: "fr", skip: "Aller au contenu", cta: "Créer mon invitation", exemple: "Exemple d'invitation", comment: "Comment ça marche", faq: "Questions fréquentes",
    de: "De", pour: "Pour", oui: "Oui", non: "Non", app: "/", accueil: SITE, ou: "ou", t: s => t(s), trad: s => s, locale: "fr_FR", scenes: SCENES },
  en: { lang: "en", skip: "Skip to content", cta: "Create my invitation", exemple: "Sample invitation", comment: "How it works", faq: "Frequently asked questions",
    de: "From", pour: "To", oui: "Yes", non: "No", app: "/?lang=en", accueil: SITE + "en/", ou: "or", t: te, trad: en, locale: "en_US", scenes: SCENES_EN }
};
/* Pages légales : la version française fait foi ; mêmes ancres dans les deux langues */
export const LEGAL = [["mentions-legales.html", "en/legal/"], ["supprimer-mes-donnees/", "en/delete-my-data/"]].map(([fr, en]) => [SITE + fr, SITE + en]);
// Page équivalente dans l'autre langue (liens hreflang et sélecteur du pied de page) : [adresse fr, adresse en]
const paire = p => p.fr !== undefined ? [`${SITE}${p.fr ? p.fr + "/" : ""}`, `${SITE}${p.path}/`] : (q => q ? [`${SITE}${p.path}/`, `${SITE}${q.path}/`] : null)(PAGES_EN.find(x => x.fr === p.path));
/* Texte visible : échappé, puis typographie française (espaces insécables devant ? ! : ; et dans les guillemets),
   mots composés jamais coupés en fin de ligne */
const INSECABLES = ["Saint-Valentin", "Nouvel An", "jour J"];
// Espace insécable plutôt qu'un <span> quand c'est possible : dans un lien en flex, l'espace avant le <span> disparaissait (« duNouvel An »)
const t = s => INSECABLES.reduce((x, m) => x.split(esc(m)).join(m.includes(" ") ? esc(m).replace(/ /g, "&nbsp;") : `<span class="nw">${esc(m)}</span>`),
  esc(s).replace(/ ([?!:;»])/g, "&nbsp;$1").replace(/« /g, "«&nbsp;"));
// Styles de la page et de la création (le pied de page est dans app/creer.css)
const html = readFileSync(RACINE + "index.html", "utf8").replace(/\r\n/g, "\n"), CSS = html.slice(html.indexOf("<style>") + 7, html.indexOf("</style>")) + "\n" + readFileSync(RACINE + "app/creer.css", "utf8").replace(/\r\n/g, "\n");

/* Découpe le CSS en blocs de premier niveau (règles, @media, @keyframes, @font-face) */
function blocs(css){
  const out = []; let depth = 0, start = 0;
  css = css.replace(/\/\*[\s\S]*?\*\//g, "");
  for(let i = 0; i < css.length; i++){
    if(css[i] === "{") depth++;
    else if(css[i] === "}" && --depth === 0){ const t = css.slice(start, i + 1).trim(); if(t) out.push(t); start = i + 1; }
  }
  return out;
}
const B = blocs(CSS), sel = b => b.slice(0, b.indexOf("{")).trim();
/* CSS d'une page : polices, couleurs (base + thème), scène (fond et élément vedette, animations utilisées), mise en page */
function cssPage(theme){
  const polices = B.filter(b => sel(b) === "@font-face").map(b => b.replace(/url\("fonts\//g, 'url("/fonts/'));
  const couleurs = B.filter(b => sel(b) === ":root,[data-theme]" || sel(b) === `[data-theme="${theme}"]`);
  const scene = B.filter(b => !b.startsWith("@") && /#scene|\.scene-sign|\.sg-|\.sc-|\.hs-/.test(sel(b)) && !/\.mini|\.pv-|\.thumb|\.dim|\.tinted|scene-home \.sc|:hover|\.fd-/.test(sel(b))); // .fd- : fond de l'appli (app/creer.css), pas des pages statiques
  const pied = cssPied();
  const utilisees = new Set(scene.flatMap(b => [...b.matchAll(/animation:([a-z0-9-]+)/g)].map(m => m[1])));
  const images = B.filter(b => b.startsWith("@keyframes") && utilisees.has(b.match(/@keyframes\s+([a-z0-9-]+)/)[1]));
  const mise = `*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--ink);font-family:var(--display);font-size:17px;line-height:1.55}
a{color:var(--accent-text);text-underline-offset:3px}
:focus-visible{outline:3px solid var(--accent-text);outline-offset:2px}
.skip{position:absolute;left:-999px;top:8px;z-index:5;background:var(--surface);color:var(--ink);padding:10px 14px;border:2px solid var(--ink);border-radius:12px}
.skip:focus{left:8px}
#scene{position:fixed;inset:0;z-index:0;pointer-events:none;overflow:hidden;background:var(--bg)}
#scene svg{display:block}
.wrap{position:relative;z-index:1;max-width:680px;margin:0 auto;padding:14px 16px 40px}
.top{padding:6px 0 12px}
.logo{font-weight:800;font-size:22px;letter-spacing:-.02em;text-decoration:none;color:var(--ink)}
.logo .q{display:inline-block;color:var(--accent);font-size:28px;transform:rotate(12deg)}
.panel{background:var(--surface);border:2px solid var(--ink);border-radius:22px;box-shadow:8px 8px 0 var(--ink);padding:24px 20px;margin:0 0 24px}
.hero{text-align:center}
.scene-sign{display:flex;justify-content:center;margin:0 auto 12px;pointer-events:none}
.scene-sign svg{width:min(300px,76vw);height:auto;overflow:visible}
h1{font-size:clamp(30px,7.6vw,44px);line-height:1.08;letter-spacing:-.03em;font-weight:800;font-variation-settings:"opsz" 96;margin:0 0 12px;text-wrap:balance}
h2{font-size:22px;line-height:1.2;letter-spacing:-.015em;margin:0 0 12px}
p{margin:0 0 14px}
.lead{max-width:56ch;margin:0 auto 20px}
.cta{display:flex;flex-wrap:wrap;gap:10px;justify-content:center;margin:0}
.btn{display:inline-flex;align-items:center;justify-content:center;min-height:50px;padding:12px 22px;border:2px solid var(--ink);border-radius:14px;background:var(--surface);color:var(--ink);font-weight:700;font-size:17px;text-decoration:none;box-shadow:3px 3px 0 var(--ink);transition:transform .1s,box-shadow .1s}
.btn:active{transform:translate(2px,2px);box-shadow:1px 1px 0 var(--ink)}
.btn.primary{background:var(--accent-btn);color:var(--accent-ink)}
.alt{margin:14px 0 0;font-size:15px;color:var(--muted)}
.alt a{display:inline-flex;align-items:center;min-height:44px;padding:0 4px}
.list{margin:0;padding-left:22px}
.list li{margin:0 0 10px}
.example{margin:0 0 28px;text-align:center}
.example h2{display:inline-block;background:var(--surface);border:2px solid var(--ink);border-radius:999px;padding:4px 16px;font-size:17px;margin:0 0 14px}
.ticket{max-width:420px;margin:0 auto 14px;background:var(--surface);border:2px solid var(--ink);border-radius:22px;box-shadow:8px 8px 0 var(--ink);text-align:center}
.stub{display:flex;justify-content:space-between;padding:14px 20px 10px;font-size:14px;color:var(--muted);text-align:left}
.stub div+div{text-align:right}
.stub b{display:block;color:var(--ink);font-size:17px}
.perf{border-top:2px dashed var(--line);margin:0 14px}
.tmain{padding:20px 20px 24px}
.occ{margin:0 0 6px;color:var(--muted);font-size:14px}
.question{font-size:28px;line-height:1.12;font-weight:800;letter-spacing:-.025em;margin:0 0 10px;text-wrap:balance}
.handnote{font-family:var(--hand);font-size:25px;line-height:1.2;margin:0 0 16px}
.answer{display:flex;gap:12px;justify-content:center}
.answer span{min-width:96px;padding:10px 18px;border:2px solid var(--ink);border-radius:16px;font-weight:800;background:var(--surface)}
.answer .yes{background:var(--accent-btn);color:var(--accent-ink);box-shadow:4px 4px 0 var(--ink)}
.note{display:inline-block;background:var(--surface);border-radius:10px;padding:4px 10px;color:var(--muted);font-size:15px;margin:0}
.steps{margin:0;padding-left:24px}
.steps li{margin:0 0 10px}
details{border-top:2px dashed var(--line)}
details:last-of-type{border-bottom:2px dashed var(--line)}
summary{cursor:pointer;font-weight:700;min-height:48px;display:flex;align-items:center;padding:8px 0}
details p{margin:0 0 14px}
.nw{white-space:nowrap}
h2,.handnote,.question,.lead{text-wrap:balance}
@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}`;
  return [...polices, ...couleurs, ...scene, ...images, mise, ...pied].join("\n");
}
/* CSS du pied de page, repris tel quel du site (règles .site-foot / .sf-, et leurs @media) */
const cssPied = () => B.filter(b => /^\.site-foot|^\.sf-|^\.foot-/.test(sel(b)) || (b.startsWith("@media") && b.includes(".sf-")));
/* Pied de page des pages statiques : logo habituel (sans script, pas de décor de saison figé), titres à l'accent du thème lisible sur le fond sombre */
const piedDePage = (theme, L = UI.fr, liens = null) => {
  const t = THEMES.find(x => x.id === theme) || THEMES[0], f = L.lang === "en" ? footerEN : footerHTML;
  return f({ logo: `<a class="logo" href="${L.lang === "en" ? "/en/" : "/"}">Ose Demander<span class="q" aria-hidden="true">?</span></a>`, acc: readable(t.a, [FOOT_BG], 4.5),
    app: L.app, langues: liens ? { fr: liens[0].replace(SITE, "/"), en: liens[1].replace(SITE, "/") } : false });
};

const tete = ({ titre, description, canonique, theme, robots, jsonld, css = "", L = UI.fr, liens = null }) => {
  const t = THEMES.find(x => x.id === theme) || THEMES[0];
  return `<!doctype html>
<html lang="${L.lang}" data-theme="${theme === "base" ? "" : theme}">
<head>
<meta charset="utf-8">
${balise(CSP_STATIQUE)}
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="light dark">
<title>${esc(titre)}</title>
<meta name="description" content="${esc(description)}">
${robots ? `<meta name="robots" content="${robots}">\n` : ""}${canonique ? `<link rel="canonical" href="${canonique}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Ose Demander">
<meta property="og:locale" content="${L.locale}">
${liens ? `<link rel="alternate" hreflang="fr" href="${liens[0]}">
<link rel="alternate" hreflang="en" href="${liens[1]}">
<link rel="alternate" hreflang="x-default" href="${liens[0]}">` : ""}
<meta property="og:url" content="${canonique}">
<meta property="og:title" content="${esc(titre)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:image" content="${SITE}og-image.png">
<meta name="twitter:card" content="summary_large_image">
` : ""}<meta name="theme-color" content="${t.c}">
<link rel="icon" type="image/png" sizes="64x64" href="/icons/favicon-64.png">
<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">
<link rel="manifest" href="/${L.lang === "en" ? "manifest-en" : "manifest"}.webmanifest">
<meta name="referrer" content="no-referrer">
<link rel="preload" href="/fonts/bricolage-grotesque.woff2" as="font" type="font/woff2" crossorigin>
${jsonld ? `<script type="application/ld+json">${JSON.stringify(jsonld)}</script>\n` : ""}<style>
${cssPage(theme)}${css ? "\n" + css : ""}
</style>
</head>`;
};

/* Une page d'occasion, en français (PAGES) ou en anglais (PAGES_EN) : même mise en page, textes de la langue */
function pageOccasion(p, L = UI.fr){
  const tpl = TEMPLATES.find(t => t.id === p.tpl), theme = tpl.theme, url = `${SITE}${p.path}/`, T = L.t;
  const faq = [...p.faq, ...(L.lang === "en" ? FAQ_COMMUNE_EN : FAQ_COMMUNE)], liens = paire(p);
  const jsonld = { "@context": "https://schema.org", "@graph": [
    { "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "Ose Demander", item: L.accueil }, { "@type": "ListItem", position: 2, name: p.label, item: url }] },
    { "@type": "FAQPage", mainEntity: faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) }
  ] };
  const lien = `${L.app}#modele=${p.tpl}`;
  return `${tete({ titre: p.title, description: p.description, canonique: url, theme, jsonld, L, liens })}
<body>
<a class="skip" href="#contenu">${L.skip}</a>
<div id="scene" aria-hidden="true">${L.scenes[theme].wall}</div>
<div class="wrap">
<header class="top"><a class="logo" href="${L.lang === "en" ? "/en/" : "/"}">Ose Demander<span class="q" aria-hidden="true">?</span></a></header>
<main id="contenu">
<section class="panel hero">
<div class="scene-sign anim-n" aria-hidden="true">${L.scenes[theme].sign}</div>
<h1>${T(p.h1)}</h1>
<p class="lead">${T(p.lead)}</p>
<p class="cta"><a class="btn primary" href="${lien}">${L.cta}</a></p>
${(p.autresModeles || []).length ? `<p class="alt">${T(p.autresIntro)} ${p.autresModeles.map(([id, txt]) => `<a href="${L.app}#modele=${id}">${T(txt)}</a>`).join(` ${L.ou} `)}</p>` : ""}
</section>
<section class="panel"><h2>${T(p.ideesTitre)}</h2>
<ul class="list">${p.idees.map(i => `<li>${T(i)}</li>`).join("")}</ul></section>
${exempleHTML(tpl, p.exemple, L)}
<section class="panel"><h2>${L.comment}</h2>
<ol class="steps">${p.etapes.map(e => `<li>${T(e)}</li>`).join("")}</ol></section>
<section class="panel"><h2>${L.faq}</h2>
${faq.map(([q, a]) => `<details><summary>${T(q)}</summary><p>${T(a)}</p></details>`).join("\n")}</section>
<section class="panel hero"><h2>${T(p.fin)}</h2><p class="cta"><a class="btn" href="${lien}">${L.cta}</a></p></section>
</main>
</div>
${piedDePage(theme, L, liens)}
</body>
</html>
`;
}
/* Exemple d'invitation (billet) : la question et le message du modèle, dans la langue de la page */
const exempleHTML = (tpl, ex, L) => `<section class="example" aria-labelledby="exemple"><h2 id="exemple">${L.exemple}</h2>
<div class="ticket"><div class="stub"><div>${L.de}<b>${esc(ex.de)}</b></div><div>${L.pour}<b>${esc(ex.pour)}</b></div></div><div class="perf" aria-hidden="true"></div>
<div class="tmain"><p class="occ">${L.t(L.trad(OCC[tpl.occ].label))}</p><p class="question">${L.t(L.trad(tpl.q))}</p>${tpl.msg ? `<p class="handnote">${L.t(L.trad(tpl.msg))}</p>` : ""}
<div class="answer" aria-hidden="true"><span class="yes">${L.oui}</span><span class="no">${L.non}</span></div></div></div>
<p class="note">${L.t(ex.note)}</p></section>`;

/* Accueil anglais (/en/) : ce qu'est Ose Demander, les idées (pages anglaises), un exemple, les étapes, les questions */
function pageAccueilEn(){
  const p = ACCUEIL_EN, L = UI.en, T = L.t, url = `${SITE}en/`, liens = paire(p), faq = [...p.faq, ...FAQ_COMMUNE_EN];
  const jsonld = { "@context": "https://schema.org", "@graph": [
    { "@type": "WebApplication", name: "Ose Demander", url, inLanguage: "en", description: p.description, applicationCategory: "LifestyleApplication",
      operatingSystem: "Any (web browser)", isAccessibleForFree: true, offers: { "@type": "Offer", price: "0", priceCurrency: "USD" } },
    { "@type": "FAQPage", mainEntity: faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) }
  ] };
  const exemple = TEMPLATES.find(t => t.id === "rdv");
  return `${tete({ titre: p.title, description: p.description, canonique: url, theme: "base", jsonld, L, liens })}
<body>
<a class="skip" href="#contenu">${L.skip}</a>
<div id="scene" class="scene-home" aria-hidden="true">${HOME_SCENE}</div>
<div class="wrap">
<header class="top"><a class="logo" href="/en/">Ose Demander<span class="q" aria-hidden="true">?</span></a></header>
<main id="contenu">
<section class="panel hero">
<div class="scene-sign anim-n" aria-hidden="true">${SCENES_EN.base.sign}</div>
<h1>${T(p.h1)}</h1>
<p class="lead">${T(p.lead)}</p>
<p class="cta"><a class="btn primary" href="${L.app}#choisir">${L.cta}</a><a class="btn" href="${L.app}#exemple">${T(en("Voir un exemple"))}</a></p>
</section>
<section class="panel"><h2>${T(p.ideesTitre)}</h2>
<ul class="list">${PAGES_EN.map(q => `<li><a href="/${q.path}/">${T(q.label)}</a></li>`).join("")}</ul></section>
${exempleHTML(exemple, { de: "Alex", pour: "Sam", note: "You can change every word: keep the example or write your own." }, L)}
<section class="panel"><h2>${L.comment}</h2>
<ol class="steps">${p.etapes.map(e => `<li>${T(e)}</li>`).join("")}</ol></section>
<section class="panel"><h2>${T(p.pourquoiTitre)}</h2>
<ul class="list">${p.pourquoi.map(i => `<li>${T(i)}</li>`).join("")}</ul></section>
<section class="panel"><h2>${L.faq}</h2>
${faq.map(([q, a]) => `<details><summary>${T(q)}</summary><p>${T(a)}</p></details>`).join("\n")}</section>
<section class="panel hero"><h2>${T(p.fin)}</h2><p class="cta"><a class="btn" href="${L.app}#choisir">${L.cta}</a></p></section>
</main>
</div>
${piedDePage("base", L, liens)}
</body>
</html>
`;
}

/* Lilas à la loupe, pour la page introuvable : le vrai dessin du chaton (app/mascotte.js, évalué ici sans navigateur) et ses
   styles, en SVG intégré ; aucun script (CSP des pages statiques). Animation en CSS seul, coupée par « moins de mouvement ». */
function chaton404(){
  const src = readFileSync(RACINE + "app/mascotte.js", "utf8"), w = {};
  let css = "";
  const doc = { addEventListener(){}, head: { insertAdjacentHTML: (p, s) => { css += s; } }, createElement: () => { throw new Error("styles seulement"); } };
  new Function("window", "document", "matchMedia", "oseLoaded", src)(w, doc, () => ({ matches: false }), () => {});
  try{ w.Mascotte.chat("lilas"); }catch(e){} // pose les styles du moteur, puis s'arrête (pas de document ici)
  css = css.replace(/^<style[^>]*>/, "").replace(/<\/style>$/, "");
  // La loupe est posée au premier plan (acc-tete, dessiné en dernier) : le manche part de la patte levée, la lentille devant un œil
  const E = "#1F1546", loupe = `<path d="M83 114L87 82" style="stroke:${E};stroke-width:5;stroke-linecap:round"/><path d="M83 114L87 82" style="stroke:#C98F4E;stroke-width:2.6;stroke-linecap:round"/>`
    + `<circle cx="88" cy="70" r="11.5" style="fill:#DDF3FF;fill-opacity:.55;stroke:${E};stroke-width:3"/><path d="M81 66q2-5 7-6" style="fill:none;stroke:#fff;stroke-width:2;stroke-linecap:round"/>`;
  const svg = w.Mascotte._dessin("lilas").replace(/ data-a="([\d.]+) ([\d.]+)"/g, ' data-a="$1 $2" style="transform-origin:$1px $2px"')
    .replace('<g data-p="acc-tete" data-a="60 24" style="transform-origin:60px 24px"></g>', `<g data-p="acc-tete" data-a="60 24" style="transform-origin:60px 24px">${loupe}</g>`);
  if(!svg.includes(loupe)) throw new Error("404 : pièce acc-tete introuvable dans le dessin de Lilas");
  return { svg, css: css + `
.mc404{display:flex;justify-content:center;margin:0 0 4px}.mc404 .mc-chat{width:92px;height:107px}
.mc404 [data-p="patte-av-d"]{transform:rotate(-95deg)}.mc404 [data-p="tete"]{animation:mc404 1.8s ease-in-out 8 alternate}@keyframes mc404{to{transform:rotate(3deg)}}
@media (prefers-reduced-motion:reduce){.mc404 [data-p="tete"]{animation:none}}` };
}
function page404(){
  const c = chaton404();
  return `${tete({ titre: "Cette page n'existe pas | Ose Demander", description: "Cette adresse ne mène à aucune page d'Ose Demander.", theme: "base", robots: "noindex", css: c.css })}
<body>
<a class="skip" href="#contenu">Aller au contenu</a>
<div id="scene" class="scene-home" aria-hidden="true">${HOME_SCENE}</div>
<div class="wrap">
<header class="top"><a class="logo" href="/">Ose Demander<span class="q" aria-hidden="true">?</span></a></header>
<main id="contenu">
<section class="panel hero">
<div class="mc404" aria-hidden="true">${c.svg}</div>
<h1>Cette page n'existe pas</h1>
<p class="lead">${t("L'adresse est peut-être incomplète ou mal copiée. Si tu as reçu une invitation, demande à la personne qui te l'a envoyée de te renvoyer le lien en entier.")}</p>
<p class="cta"><a class="btn primary" href="/">Créer ma propre invitation</a></p>
</section>
</main>
</div>
${piedDePage("base")}
</body>
</html>
`;
}

/* Page « Supprimer mes données » (lien demandé par la Play Console) : ce que chacun peut supprimer soi-même,
   la demande par e-mail, et ce qui est supprimé ou conservé, avec les durées. Doit rester fidèle aux mentions légales. */
export const SUPPRESSION = { path: "supprimer-mes-donnees", maj: "2026-10-22",
  title: "Supprimer mes données | Ose Demander",
  description: "Comment supprimer tes données d'Ose Demander, sur l'appli Android comme sur le site : liens courts, notifications de réponse, historique, ou demande par e-mail." };
function pageSuppression(){
  const p = SUPPRESSION, url = `${SITE}${p.path}/`;
  const jsonld = { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
    { "@type": "ListItem", position: 1, name: "Ose Demander", item: SITE }, { "@type": "ListItem", position: 2, name: "Supprimer mes données", item: url }] };
  const mail = "mailto:contact@osedemander.fr?subject=" + encodeURIComponent("Suppression de mes données");
  return `${tete({ titre: p.title, description: p.description, canonique: url, theme: "base", jsonld, css: CSS_SUPPRESSION, liens: LEGAL[1] })}
<body>
<a class="skip" href="#contenu">Aller au contenu</a>
<div id="scene" class="scene-home" aria-hidden="true">${HOME_SCENE}</div>
<div class="wrap">
<header class="top"><a class="logo" href="/">Ose Demander<span class="q" aria-hidden="true">?</span></a></header>
<main id="contenu">
<section class="panel hero">
<h1>Supprimer mes données</h1>
<p class="lead">${t("Cette page concerne l'appli « Ose Demander », sur Google Play, et le site osedemander.fr. Il n'y a pas de compte : presque tout se supprime toi-même, en quelques gestes. Tu peux aussi le demander par e-mail.")}</p>
<p class="cta"><a class="btn primary" href="/#mes-invitations">Ouvrir « Mes invitations »</a></p>
</section>
<section class="panel" aria-labelledby="toi-meme"><h2 id="toi-meme">Supprimer toi-même</h2>
<h3>Un lien court</h3>
<ol class="steps">
<li>${t("Ouvre l'appli ou le site, puis « Mes invitations ».")}</li>
<li>${t("Sous l'invitation, touche « Supprimer le lien en ligne », puis confirme.")}</li>
<li>${t("Le contenu chiffré est effacé tout de suite : le lien affiche désormais « Cette invitation a été supprimée ». Le lien de l'image, s'il existe, est supprimé en même temps.")}</li>
</ol>
<p>${t("Ce bouton ne fonctionne que sur l'appareil qui a créé l'invitation : c'est lui qui garde le jeton de suppression. Sinon, demande la suppression par e-mail.")}</p>
<h3>Un abonnement aux notifications de réponse</h3>
<p>${t("Il est effacé automatiquement dès que la notification est partie. Pour l'effacer avant, retire l'invitation de « Mes invitations » (bouton « Retirer de l'historique ») : l'abonnement est effacé en même temps. Tu peux aussi retirer l'autorisation des notifications dans les réglages de ton téléphone ou de ton navigateur.")}</p>
<h3>Une notification de révélation</h3>
<p>${t("Si tu as coché « Me prévenir quand la surprise se révèle » : elle est effacée automatiquement dès qu'elle est partie. Pour l'annuler avant, rouvre l'invitation et décoche la case. Le lien de l'invitation, rangé sur ton appareil pour la rouvrir, s'efface avec les données de l'appli ou du site.")}</p>
<h3>Une invitation de groupe</h3>
<p>${t("Si tu l'as créée : dans « Mes invitations », touche « Voir les réponses », puis « Supprimer l'invitation ». L'invitation et toutes ses réponses sont effacées en ligne tout de suite. Le même tableau permet aussi de supprimer une seule réponse.")}</p>
<p>${t("Si tu y as répondu : sur l'appareil qui a envoyé ta réponse, touche « Supprimer ma réponse », dans l'invitation ou dans « Mes invitations », onglet Reçues. Elle est effacée en ligne tout de suite, même si les réponses sont closes. Depuis un autre appareil, seule la personne qui organise peut la supprimer. Sinon, elle est effacée automatiquement trois mois après l'événement, un an au plus après la création de l'invitation.")}</p>
<h3>Un rappel 3 h avant</h3>
<p>${t("Si tu as coché « Me rappeler 3 h avant » : il est supprimé dès qu'il est parti, ou 2 h après l'heure prévue s'il n'a pas pu partir. Pour l'annuler avant, décoche la case dans « Mes invitations » ou retire l'invitation de l'historique. Le titre, l'heure et le lieu, rangés sur ton appareil pour composer la notification, s'effacent avec les données de l'appli ou du site.")}</p>
<h3>L'historique « Mes invitations »</h3>
<p>${t("Il reste uniquement sur ton appareil : Ose Demander n'en a aucune copie. Pour l'effacer :")}</p>
<ul class="list">
<li>${t("dans « Mes invitations », « Retirer de l'historique » pour une invitation, ou « Tout effacer » ;")}</li>
<li>${t("ou en effaçant les données de l'appli (Paramètres d'Android, Applications, Ose Demander, Stockage, « Effacer les données ») ou celles du site osedemander.fr dans les réglages de ton navigateur.")}</li>
</ul>
</section>
<section class="panel" aria-labelledby="mail"><h2 id="mail">Demander la suppression par e-mail</h2>
<p>${t("Écris à")} <a href="${mail}">contact@osedemander.fr</a> ${t("en indiquant :")}</p>
<ul class="list">
<li>${t("le lien de l'invitation concernée, tel que tu l'as envoyé, ou celui de l'image ;")}</li>
<li>${t("ce que tu veux supprimer : le lien court, l'abonnement aux notifications, ou les deux. Une notification de révélation ou un rappel 3 h avant, eux, s'annulent depuis ton appareil : rien ne permet de les retrouver sans lui.")}</li>
</ul>
<p>${t("Sans le lien, impossible de retrouver une invitation : rien n'est rattaché à un nom, à une adresse e-mail ou à un appareil. Tu reçois une réponse dans un délai d'un mois au plus, comme le prévoit le RGPD.")}</p>
<p class="cta"><a class="btn" href="${mail}">Écrire à contact@osedemander.fr</a></p>
</section>
<section class="panel" aria-labelledby="duree"><h2 id="duree">Ce qui est supprimé, ce qui est conservé</h2>
<ul class="list">
<li>${t("Lien court : le contenu chiffré est effacé tout de suite à ta demande, sinon automatiquement un an au plus après la création du lien. L'identifiant du lien, sans aucun contenu, est gardé un an de plus, seulement pour afficher « Cette invitation a expiré » ou « a été supprimée ».")}</li>
<li>${t("Abonnement aux notifications : effacé dès l'envoi de la notification, sinon automatiquement 7 jours après le dernier créneau proposé, et au plus tard un an après la création. Son identifiant, sans l'abonnement, est gardé 30 jours de plus.")}</li>
<li>${t("Réponse envoyée en notification : jamais conservée. Elle est chiffrée de bout en bout et seulement transmise.")}</li>
<li>${t("Notification de révélation : le service ne reçoit que l'abonnement, l'heure et un identifiant tiré au hasard, jamais le lien ni la surprise. Effacée dès l'envoi, sinon 7 jours après l'heure prévue au plus tard ; son identifiant, sans l'abonnement, est gardé 30 jours de plus.")}</li>
<li>${t("Invitation de groupe : l'invitation et les réponses sont chiffrées, illisibles pour le service. Effacées tout de suite à la demande de la personne qui organise (une réponse seule : aussi à la demande de la personne qui l'a envoyée), sinon trois mois après l'événement (six mois sans date), un an au plus après la création ; l'identifiant, sans aucun contenu, est gardé 30 jours de plus.")}</li>
<li>${t("Rappel 3 h avant : le service ne reçoit que l'abonnement, l'heure d'envoi et un identifiant tiré au hasard, jamais le titre, le lieu ni les prénoms. Supprimé dès l'envoi, sinon 2 h après l'heure prévue au plus tard, sans rien garder.")}</li>
<li>${t("Journaux : aucun. L'adresse IP sert seulement, sur le moment, à limiter le nombre de demandes ; elle n'est jamais enregistrée.")}</li>
<li>${t("Lien complet, le lien long utilisé quand le service des liens courts ne répond pas : toute l'invitation est dans le lien, rien n'est conservé en ligne. Pour la faire disparaître, supprime les messages qui le contiennent.")}</li>
<li>${t("Google Play peut traiter des données liées au téléchargement de l'appli, selon sa propre politique de confidentialité.")}</li>
</ul>
<p>${t("Le détail est dans les")} <a href="/mentions-legales.html#confidentialite">${t("mentions légales, section « Confidentialité »")}</a>.</p>
</section>
</main>
</div>
${piedDePage("base", UI.fr, LEGAL[1])}
</body>
</html>
`;
}

const CSS_SUPPRESSION = "h3{font-size:18px;line-height:1.25;margin:20px 0 8px}\nh2+h3{margin-top:4px}\n.ref{font-size:15px;color:var(--muted);margin:14px 0 0}";
/* « Delete my data » : traduction de la page de suppression, à garder fidèle à la version française (qui fait foi) */
export const SUPPRESSION_EN = { path: "en/delete-my-data", maj: "2026-12-03",
  title: "Delete my data | Ose Demander",
  description: "How to delete your Ose Demander data, in the Android app and on the website: short links, answer notifications, history, or a request by email." };
function pageSuppressionEn(){
  const p = SUPPRESSION_EN, url = `${SITE}${p.path}/`, T = te;
  const jsonld = { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
    { "@type": "ListItem", position: 1, name: "Ose Demander", item: SITE + "en/" }, { "@type": "ListItem", position: 2, name: "Delete my data", item: url }] };
  const mail = "mailto:contact@osedemander.fr?subject=" + encodeURIComponent("Delete my data");
  return `${tete({ titre: p.title, description: p.description, canonique: url, theme: "base", jsonld, css: CSS_SUPPRESSION, L: UI.en, liens: LEGAL[1] })}
<body>
<a class="skip" href="#contenu">Skip to content</a>
<div id="scene" class="scene-home" aria-hidden="true">${HOME_SCENE}</div>
<div class="wrap">
<header class="top"><a class="logo" href="/en/">Ose Demander<span class="q" aria-hidden="true">?</span></a></header>
<main id="contenu">
<section class="panel hero">
<h1>Delete my data</h1>
<p class="lead">${T("This page covers the “Ose Demander” app on Google Play and the osedemander.fr website. There is no account: almost everything can be deleted by you, in a few taps. You can also ask by email.")}</p>
<p class="cta"><a class="btn primary" href="/?lang=en#mes-invitations">Open “My invitations”</a></p>
<p class="ref">This English version is a translation provided for convenience. The French version, <a href="/supprimer-mes-donnees/" hreflang="fr" lang="fr">Supprimer mes données</a>, is the reference: if the two differ, the French version prevails.</p>
</section>
<section class="panel" aria-labelledby="toi-meme"><h2 id="toi-meme">Delete it yourself</h2>
<h3>A short link</h3>
<ol class="steps">
<li>${T("Open the app or the website, then “My invitations”.")}</li>
<li>${T("Under the invitation, tap “Delete the online link”, then confirm.")}</li>
<li>${T("The encrypted content is erased right away: the link now shows “This invitation has been deleted”. The image link, if there is one, is deleted at the same time.")}</li>
</ol>
<p>${T("This button only works on the device that created the invitation: it keeps the deletion token. Otherwise, ask for deletion by email.")}</p>
<h3>An answer notification subscription</h3>
<p>${T("It is erased automatically as soon as the notification has been sent. To erase it sooner, remove the invitation from “My invitations” (the “Remove from history” button): the subscription is erased at the same time. You can also turn off notifications in your phone or browser settings.")}</p>
<h3>A reveal notification</h3>
<p>${T("If you checked “Let me know when the surprise is revealed”: it is erased automatically as soon as it has been sent. To cancel it sooner, reopen the invitation and uncheck the box. The invitation link, kept on your device to reopen it, is erased with the app's or the site's data.")}</p>
<h3>A group invitation</h3>
<p>${T("If you created it: in “My invitations”, tap “See the answers”, then “Delete the invitation”. The invitation and all its answers are erased online right away. The same dashboard also lets you delete a single answer.")}</p>
<p>${T("If you answered it: on the device that sent your answer, tap “Delete my answer”, in the invitation or in “My invitations”, Received tab. It is erased online right away, even if answers are closed. From another device, only the organizer can delete it. Otherwise, it is erased automatically three months after the event, at most one year after the invitation was created.")}</p>
<h3>A reminder 3 hours before</h3>
<p>${T("If you checked “Remind me 3 hours before”: it is deleted as soon as it has been sent, or 2 hours after the planned time if it could not be sent. To cancel it sooner, uncheck the box in “My invitations” or remove the invitation from the history. The title, time and place, kept on your device to write the notification, are erased with the app's or the site's data.")}</p>
<h3>The “My invitations” history</h3>
<p>${T("It stays only on your device: Ose Demander has no copy of it. To erase it:")}</p>
<ul class="list">
<li>${T("in “My invitations”, “Remove from history” for one invitation, or “Clear all”;")}</li>
<li>${T("or by clearing the app's data (Android Settings, Apps, Ose Demander, Storage, “Clear data”) or the osedemander.fr site data in your browser settings.")}</li>
</ul>
</section>
<section class="panel" aria-labelledby="mail"><h2 id="mail">Ask for deletion by email</h2>
<p>${T("Write to")} <a href="${mail}">contact@osedemander.fr</a> ${T("and include:")}</p>
<ul class="list">
<li>${T("the link of the invitation concerned, as you sent it, or the image link;")}</li>
<li>${T("what you want deleted: the short link, the notification subscription, or both. A reveal notification or a reminder 3 hours before can only be canceled from your device: nothing allows them to be found without it.")}</li>
</ul>
<p>${T("Without the link, an invitation cannot be found: nothing is tied to a name, an email address or a device. You will get an answer within one month at most, as required by the GDPR.")}</p>
<p class="cta"><a class="btn" href="${mail}">Write to contact@osedemander.fr</a></p>
</section>
<section class="panel" aria-labelledby="duree"><h2 id="duree">What is deleted, what is kept</h2>
<ul class="list">
<li>${T("Short link: the encrypted content is erased right away when you ask, otherwise automatically at most one year after the link was created. The link's identifier, with no content at all, is kept one more year, only to show “This invitation has expired” or “has been deleted”.")}</li>
<li>${T("Notification subscription: erased as soon as the notification is sent, otherwise automatically 7 days after the last suggested time slot, and at the latest one year after creation. Its identifier, without the subscription, is kept 30 more days.")}</li>
<li>${T("Answer sent as a notification: never kept. It is end-to-end encrypted and only passed along.")}</li>
<li>${T("Reveal notification: the service only receives the subscription, the time and a randomly drawn identifier, never the link or the surprise. Erased as soon as it is sent, otherwise at the latest 7 days after the planned time; its identifier, without the subscription, is kept 30 more days.")}</li>
<li>${T("Group invitation: the invitation and the answers are encrypted, unreadable to the service. Erased right away when the organizer asks (a single answer: also when the person who sent it asks), otherwise three months after the event (six months without a date), at most one year after creation; the identifier, with no content at all, is kept 30 more days.")}</li>
<li>${T("Reminder 3 hours before: the service only receives the subscription, the sending time and a randomly drawn identifier, never the title, the place or the names. Deleted as soon as it is sent, otherwise at the latest 2 hours after the planned time, with nothing kept.")}</li>
<li>${T("Logs: none. The IP address is only used, in the moment, to limit the number of requests; it is never recorded.")}</li>
<li>${T("Full link, the long link used when the short link service does not respond: the whole invitation is in the link, nothing is kept online. To make it disappear, delete the messages that contain it.")}</li>
<li>${T("Google Play may process data related to downloading the app, under its own privacy policy.")}</li>
</ul>
<p>${T("The details are in the")} <a href="/en/legal/#confidentialite">${T("legal notice, “Privacy” section")}</a>.</p>
</section>
</main>
</div>
${piedDePage("base", UI.en, LEGAL[1])}
</body>
</html>
`;
}

function plan(){
  const adresses = [[SITE, MISE_A_JOUR], ...PAGES.map(p => [`${SITE}${p.path}/`, MISE_A_JOUR]), [`${SITE}mentions-legales.html`, MISE_A_JOUR], [`${SITE}${SUPPRESSION.path}/`, SUPPRESSION.maj],
    [`${SITE}en/`, MISE_A_JOUR_EN], ...PAGES_EN.map(p => [`${SITE}${p.path}/`, MISE_A_JOUR_EN]), [LEGAL[0][1], MISE_A_JOUR_EN], [LEGAL[1][1], SUPPRESSION_EN.maj]];
  // Paires français / anglais : chaque adresse annonce les deux langues (et le français par défaut)
  const paires = [paire(ACCUEIL_EN), ...PAGES_EN.map(paire), ...LEGAL];
  const alt = a => { const q = paires.find(x => x.includes(a)); return q ? `\n    <xhtml:link rel="alternate" hreflang="fr" href="${q[0]}"/>\n    <xhtml:link rel="alternate" hreflang="en" href="${q[1]}"/>\n    <xhtml:link rel="alternate" hreflang="x-default" href="${q[0]}"/>\n  ` : ""; };
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${adresses.map(([a, d]) => `  <url><loc>${a}</loc><lastmod>${d}</lastmod>${alt(a)}</url>`).join("\n")}
</urlset>
`;
}

const DEBUT_PIED = "<!-- Pied de page : fabriqué par outils/pages.mjs, ne pas modifier ici -->", FIN_PIED = "<!-- /Pied de page -->";
export function piedMentions(html, L = UI.fr){
  const polices = B.filter(b => sel(b) === "@font-face").map(b => b.replace(/url\("fonts\//g, 'url("/fonts/'));
  const bloc = `${DEBUT_PIED}\n<style>\n${[...polices, ...cssPied()].join("\n")}\n</style>\n${piedDePage("base", L, LEGAL[0])}\n${FIN_PIED}`;
  const i = html.indexOf(DEBUT_PIED), j = html.indexOf(FIN_PIED);
  if(i >= 0 && j > i) return html.slice(0, i) + bloc + html.slice(j + FIN_PIED.length);
  return html.replace("</main>\n", "</main>\n" + bloc + "\n");
}
export function fichiers(){
  const f = { "404.html": page404(), "sitemap.xml": plan() };
  for(const p of PAGES) f[`${p.path}/index.html`] = pageOccasion(p);
  f["en/index.html"] = pageAccueilEn();
  for(const p of PAGES_EN) f[`${p.path}/index.html`] = pageOccasion(p, UI.en);
  f[`${SUPPRESSION.path}/index.html`] = pageSuppression();
  f[`${SUPPRESSION_EN.path}/index.html`] = pageSuppressionEn();
  return f;
}

if(process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]){
  const f = fichiers(), verifier = process.argv.includes("--verifier"), ecarts = [];
  const ml = readFileSync(RACINE + "mentions-legales.html", "utf8").replace(/\r\n/g, "\n");
  f["mentions-legales.html"] = piedMentions(ml);
  const mle = readFileSync(RACINE + "en/legal/index.html", "utf8").replace(/\r\n/g, "\n");
  f["en/legal/index.html"] = piedMentions(mle, UI.en);
  for(const [nom, contenu] of Object.entries(f)){
    const chemin = RACINE + nom, actuel = existsSync(chemin) ? readFileSync(chemin, "utf8").replace(/\r\n/g, "\n") : null;
    if(actuel === contenu) continue;
    ecarts.push(nom);
    if(!verifier){ mkdirSync(chemin.slice(0, chemin.lastIndexOf("/")), { recursive: true }); writeFileSync(chemin, contenu); }
  }
  console.log(verifier ? (ecarts.length ? "Pas à jour : " + ecarts.join(", ") : "Pages à jour") : (ecarts.length ? "Écrits : " + ecarts.join(", ") : "Rien à écrire"));
  if(verifier && ecarts.length) process.exitCode = 1;
}
