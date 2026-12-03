/* Ose Demander — création, accueil, « Mes invitations », image à partager (avec son encodeur de QR code).
   Chargé à la demande par index.html (need("creer")) : jamais pour ouvrir une invitation.
   Script classique : ses déclarations rejoignent celles de index.html (mêmes noms globaux, aucun en double, vérifié par le banc).
   La dernière ligne déclare sa version (empreinte du contenu, écrite par node outils/csp.mjs) : index.html la compare à celle attendue. */
/* ---------- QR code (norme ISO/IEC 18004), calculé ici : le lien ne sort jamais de l'appareil ----------
   Mode octets seulement (les liens), niveaux de correction L, M, Q, H, versions 1 à 40, masque choisi par le calcul de pénalité.
   qrEncode(texte, niveau) -> {size, version, mask, dark(x, y)} ; null si le texte est trop long pour ce niveau. */
const QR_ECL = {L:{i:0, bits:1}, M:{i:1, bits:0}, Q:{i:2, bits:3}, H:{i:3, bits:2}};
// Codes correcteurs par bloc et nombre de blocs, par niveau (L, M, Q, H) et par version (index 0 inutilisé)
const QR_ECC = [
  [0,7,10,15,20,26,18,20,24,30,18,20,24,26,30,22,24,28,30,28,28,28,28,30,30,26,28,30,30,30,30,30,30,30,30,30,30,30,30,30,30],
  [0,10,16,26,18,24,16,18,22,22,26,30,22,22,24,24,28,28,26,26,26,26,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28],
  [0,13,22,18,26,18,24,18,22,20,24,28,26,24,20,30,24,28,28,26,30,28,30,30,30,30,28,30,30,30,30,30,30,30,30,30,30,30,30,30,30],
  [0,17,28,22,16,22,28,26,26,24,28,24,28,22,24,24,30,28,28,26,28,30,24,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30]];
const QR_BLOCKS = [
  [0,1,1,1,1,1,2,2,2,2,4,4,4,4,4,6,6,6,6,7,8,8,9,9,10,12,12,12,13,14,15,16,17,18,19,19,20,21,22,24,25],
  [0,1,1,1,2,2,4,4,4,5,5,5,8,9,9,10,10,11,13,14,16,17,17,18,20,21,23,25,26,28,29,31,33,35,37,38,40,43,45,47,49],
  [0,1,1,2,2,4,4,6,6,8,8,8,10,12,16,12,17,16,18,21,20,23,23,25,27,29,34,34,35,38,40,43,45,48,51,53,56,59,62,65,68],
  [0,1,1,2,4,4,4,5,6,8,8,11,11,16,16,18,16,19,21,25,25,25,34,30,32,35,37,40,42,45,48,51,54,57,60,63,66,70,74,77,81]];
const qrRawModules = v => { let r=(16*v+128)*v+64; if(v>=2){ const n=Math.floor(v/7)+2; r-=(25*n-10)*n-55; if(v>=7) r-=36; } return r; };
const qrDataCodewords = (v, e) => Math.floor(qrRawModules(v)/8) - QR_ECC[e][v]*QR_BLOCKS[e][v];
const qrAlign = v => { if(v===1) return []; const n=Math.floor(v/7)+2, size=v*4+17, step=v===32 ? 26 : Math.ceil((v*4+4)/(n*2-2))*2;
  const r=[6]; for(let i=0, p=size-7; i<n-1; i++, p-=step) r.splice(1, 0, p); return r; };
// Corps de Galois GF(256), polynôme 0x11D ; reste de la division par le polynôme générateur de degré n
const QR_EXP=new Uint8Array(512), QR_LOG=new Uint8Array(256);
for(let i=0, x=1; i<255; i++){ QR_EXP[i]=x; QR_LOG[x]=i; x<<=1; if(x&256) x^=0x11D; }
for(let i=255; i<512; i++) QR_EXP[i]=QR_EXP[i-255];
const qrMul = (a, b) => a && b ? QR_EXP[QR_LOG[a]+QR_LOG[b]] : 0;
function qrReedSolomon(data, n){
  let g=[1]; for(let i=0; i<n; i++){ const ng=new Array(g.length+1).fill(0); g.forEach((c,j)=>{ ng[j]^=c; ng[j+1]^=qrMul(c, QR_EXP[i]); }); g=ng; }
  const r=new Array(n).fill(0);
  for(const b of data){ const f=b^r.shift(); r.push(0); for(let j=0; j<n; j++) r[j]^=qrMul(g[j+1], f); }
  return r;
}
const QR_MASKS = [(x,y)=>(x+y)%2===0, (x,y)=>y%2===0, (x,y)=>x%3===0, (x,y)=>(x+y)%3===0, (x,y)=>(Math.floor(x/3)+Math.floor(y/2))%2===0,
  (x,y)=>x*y%2+x*y%3===0, (x,y)=>(x*y%2+x*y%3)%2===0, (x,y)=>((x+y)%2+x*y%3)%2===0];
function qrEncode(text, level="Q", forceMask=-1){
  const bytes=utf8(text), e=QR_ECL[level].i;
  let v=1; for(; v<=40; v++) if(4+(v<10?8:16)+bytes.length*8 <= qrDataCodewords(v, e)*8) break;
  if(v>40) return null;
  // Bits : mode octets (0100), longueur, octets, fin, remplissage
  const cap=qrDataCodewords(v, e)*8, bits=[];
  const put=(val, len)=>{ for(let i=len-1; i>=0; i--) bits.push((val>>>i)&1); };
  put(4, 4); put(bytes.length, v<10 ? 8 : 16); for(const b of bytes) put(b, 8);
  put(0, Math.min(4, cap-bits.length)); while(bits.length%8) bits.push(0);
  for(let pad=0xEC; bits.length<cap; pad^=0xEC^0x11) put(pad, 8);
  const data=[]; for(let i=0; i<bits.length; i+=8) data.push(bits.slice(i, i+8).reduce((a,b)=>a*2+b, 0));
  // Blocs (les derniers ont un octet de données de plus), codes correcteurs, entrelacement
  const nb=QR_BLOCKS[e][v], ne=QR_ECC[e][v], raw=Math.floor(qrRawModules(v)/8), nShort=nb-raw%nb, shortLen=Math.floor(raw/nb)-ne;
  const blocks=[]; for(let i=0, k=0; i<nb; i++){ const len=shortLen+(i<nShort ? 0 : 1); blocks.push(data.slice(k, k+len)); k+=len; }
  const eccs=blocks.map(b=>qrReedSolomon(b, ne)), all=[];
  for(let i=0; i<=shortLen; i++) for(const b of blocks) if(i<b.length) all.push(b[i]);
  for(let i=0; i<ne; i++) for(const c of eccs) all.push(c[i]);
  // Matrice : motifs fixes, puis données en zigzag
  const size=v*4+17, M=[...Array(size)].map(()=>new Array(size).fill(false)), F=[...Array(size)].map(()=>new Array(size).fill(false));
  const set=(x, y, d)=>{ M[y][x]=d; F[y][x]=true; };
  for(let i=0; i<size; i++){ set(6, i, i%2===0); set(i, 6, i%2===0); }
  for(const [cx, cy] of [[3,3],[size-4,3],[3,size-4]]) for(let dy=-4; dy<=4; dy++) for(let dx=-4; dx<=4; dx++){
    const x=cx+dx, y=cy+dy, d=Math.max(Math.abs(dx), Math.abs(dy)); if(x>=0 && x<size && y>=0 && y<size) set(x, y, d!==2 && d!==4); }
  const al=qrAlign(v);
  al.forEach((ay, i)=>al.forEach((ax, j)=>{ if((i===0&&j===0) || (i===0&&j===al.length-1) || (i===al.length-1&&j===0)) return;
    for(let dy=-2; dy<=2; dy++) for(let dx=-2; dx<=2; dx++) set(ax+dx, ay+dy, Math.max(Math.abs(dx), Math.abs(dy))!==1); }));
  const format=mask=>{ const d=QR_ECL[level].bits<<3|mask; let r=d; for(let i=0; i<10; i++) r=(r<<1)^((r>>>9)*0x537); return (d<<10|r)^0x5412; };
  const drawFormat=mask=>{ const b=format(mask), bit=i=>((b>>>i)&1)===1;
    for(let i=0; i<=5; i++) set(8, i, bit(i)); set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
    for(let i=9; i<15; i++) set(14-i, 8, bit(i));
    for(let i=0; i<8; i++) set(size-1-i, 8, bit(i)); for(let i=8; i<15; i++) set(8, size-15+i, bit(i));
    set(8, size-8, true); };
  drawFormat(0);
  if(v>=7){ let r=v; for(let i=0; i<12; i++) r=(r<<1)^((r>>>11)*0x1F25); const b=v<<12|r;
    for(let i=0; i<18; i++){ const d=((b>>>i)&1)===1, a=size-11+i%3, c=Math.floor(i/3); set(a, c, d); set(c, a, d); } }
  let n=0;
  for(let right=size-1; right>=1; right-=2){ if(right===6) right=5;
    for(let vert=0; vert<size; vert++) for(let j=0; j<2; j++){ const x=right-j, up=((right+1)&2)===0, y=up ? size-1-vert : vert;
      if(!F[y][x] && n<all.length*8){ M[y][x]=((all[n>>>3]>>>(7-(n&7)))&1)===1; n++; } } }
  const apply=mask=>{ for(let y=0; y<size; y++) for(let x=0; x<size; x++) if(!F[y][x] && QR_MASKS[mask](x, y)) M[y][x]=!M[y][x]; };
  // Masque : le moins pénalisé (longues lignes, carrés 2 × 2, faux motifs de repérage, déséquilibre clair / foncé)
  const penalty=()=>{ let p=0, dark=0;
    const line=get=>{ let run=1; for(let i=1; i<=size; i++){ if(i<size && get(i)===get(i-1)) run++; else { if(run>=5) p+=run-2; run=1; } }
      for(let i=0; i+7<=size; i++){ const s=[0,1,2,3,4,5,6].map(k=>get(i+k)?1:0).join("");
        if(s==="1011101"){ const l=k=>i-k<0 || !get(i-k), r=k=>i+6+k>=size || !get(i+6+k); if([1,2,3,4].every(l) || [1,2,3,4].every(r)) p+=40; } } };
    for(let y=0; y<size; y++){ line(x=>M[y][x]); line(x=>M[x][y]); }
    for(let y=0; y<size-1; y++) for(let x=0; x<size-1; x++){ const c=M[y][x]; if(c===M[y][x+1] && c===M[y+1][x] && c===M[y+1][x+1]) p+=3; }
    for(const row of M) for(const c of row) if(c) dark++;
    return p+(Math.ceil(Math.abs(dark*20-size*size*10)/(size*size))-1)*10; };
  let best=forceMask;
  if(best<0){ let min=Infinity; for(let m=0; m<8; m++){ apply(m); drawFormat(m); const p=penalty(); if(p<min){ min=p; best=m; } apply(m); } }
  apply(best); drawFormat(best);
  return {size, version:v, mask:best, level, dark:(x, y)=>M[y][x]};
}

/* Modèles prêts à l'emploi : ils pré-remplissent des champs existants, rien de nouveau n'est mis dans le lien */
const TEMPLATES = [
  {id:"rdv", cat:"Amour", label:"Proposer un date", short:"rendez-vous", occ:"date", theme:"date", no:"fuit", em:"💌",
    q:"Ça te dit un rendez-vous avec moi ?", msg:"Prépare ton plus beau sourire, je m'occupe du reste."},
  {id:"valentin", cat:"Amour", label:"Saint-Valentin", short:"Saint-Valentin", occ:"valentin", theme:"valentin", no:"retrecit", tone:"romantique", em:"🌹",
    q:"Tu passes la Saint-Valentin avec moi ?", msg:"Tu n'as rien à prévoir, juste à dire oui."},
  {id:"annivamour", cat:"Amour", label:"L'anniversaire de mon amour", short:"anniversaire de mon amour", occ:"annivamour", theme:"annivamour", no:"retrecit", tone:"romantique", em:"🎂",
    q:"Je peux t'emmener fêter ton anniversaire ?", msg:"Ton jour, rien que pour toi : je m'occupe de tout."},
  {id:"couple", cat:"Amour", label:"Notre anniversaire de couple", short:"couple", occ:"couple", theme:"couple", no:"supplie", tone:"romantique", em:"❤️",
    q:"On fête notre anniversaire ensemble ?", msg:"J'ai envie de passer ce moment avec toi, rien qu'avec toi."},
  {id:"weekend", cat:"Amour", label:"Un week-end en amoureux", short:"week-end en amoureux", occ:"weekend", theme:"weekend", no:"fuit", tone:"romantique", em:"❤️",
    q:"On s'offre un week-end rien qu'à deux ?", msg:"Prépare juste un petit sac, je m'occupe du reste."},
  {id:"dinerspecial", cat:"Amour", label:"Un dîner un peu spécial", short:"dîner un peu spécial", occ:"dinerspecial", theme:"dinerspecial", no:"transforme", tone:"romantique", em:"🌹",
    q:"Tu me laisses t'inviter à dîner ?", msg:"Une jolie table, une belle soirée, et toi en face de moi."},
  {id:"meres", cat:"Famille", label:"Fête des mères", short:"fête des mères", occ:"meres", theme:"meres", no:"transforme", tone:"mignon", em:"🌷",
    q:"Maman, je t'emmène pour la fête des mères ?", msg:"Tu t'occupes toujours de nous, cette fois c'est mon tour."},
  {id:"peres", cat:"Famille", label:"Fête des pères", short:"fête des pères", occ:"peres", theme:"peres", no:"retrecit", tone:"drole", em:"👔",
    q:"Papa, je t'emmène pour la fête des pères ?", msg:"Merci pour tout. Ce moment, c'est pour toi."},
  {id:"annivfam", cat:"Famille", label:"Un anniversaire en famille", short:"anniversaire en famille", occ:"annivfam", theme:"annivfam", no:"supplie", tone:"mignon", em:"🎂",
    q:"Tu viens fêter ton anniversaire avec moi ?", msg:"Toute la famille sera là pour toi."},
  {id:"nouvelle", cat:"Famille", label:"Annoncer une grande nouvelle", short:"grande nouvelle", occ:"nouvelle", theme:"nouvelle", no:"fuit", tone:"theatral", em:"✨",
    q:"J'ai une grande nouvelle à t'annoncer : tu viens ?", msg:"Je préfère te le dire en vrai."},
  {id:"parrain", cat:"Famille", label:"Être parrain ou marraine", short:"parrain ou marraine", occ:"parrain", theme:"parrain", no:"supplie", tone:"mignon", em:"💌",
    q:"Tu veux bien être parrain ou marraine ?", msg:"Je ne vois personne de mieux pour ce rôle."},
  {id:"babyshower", cat:"Famille", label:"Une baby shower", short:"baby shower", occ:"babyshower", theme:"babyshower", no:"fuit", tone:"mignon", em:"🎁",
    q:"Tu viens à la baby shower ?", msg:"On fête l'arrivée du bébé, il ne manque plus que toi."},
  {id:"repasfam", cat:"Famille", label:"Un repas de famille", short:"repas de famille", occ:"repasfam", theme:"repasfam", no:"retrecit", tone:"mignon", em:"❤️",
    q:"Tu viens au repas de famille ?", msg:"Il y aura une place pour toi à table, comme toujours."},
  {id:"monanniv", cat:"Amis", label:"Mon anniversaire", short:"mon anniversaire", occ:"monanniv", theme:"monanniv", no:"fuit", tone:"drole", em:"🎂",
    q:"Tu viens fêter mon anniversaire ?", msg:"Ce ne sera pas pareil sans toi."},
  {id:"temoin", cat:"Amis", label:"Être mon témoin", short:"témoin", occ:"temoin", theme:"temoin", no:"supplie", tone:"theatral", em:"🎉",
    q:"Tu veux être mon témoin ?", msg:"Je ne vois personne d'autre à mes côtés ce jour-là."},
  {id:"evc", cat:"Amis", label:"Un enterrement de vie de célibataire", short:"enterrement de vie de célibataire", occ:"evc", theme:"evc", no:"fuit", tone:"theatral", em:"🎉",
    q:"Tu viens à l'enterrement de vie de célibataire ?", msg:"Une dernière folie avant le grand jour, ne rate pas ça."},
  {id:"cremaillere", cat:"Amis", label:"Une pendaison de crémaillère", short:"crémaillère", occ:"cremaillere", theme:"cremaillere", no:"transforme", tone:"drole", em:"🎁",
    q:"Tu viens pendre la crémaillère chez moi ?", msg:"Nouvelle adresse, même bonne humeur : je t'attends."},
  {id:"soiree", cat:"Amis", label:"Une soirée", short:"soirée", occ:"soiree", theme:"soiree", no:"fuit", tone:"drole", em:"🍕",
    q:"Tu viens à ma soirée ?", msg:"Pas d'excuse cette fois, je t'attends."},
  {id:"voyage", cat:"Amis", label:"Un week-end ou un voyage", short:"week-end ou voyage", occ:"voyage", theme:"voyage", no:"retrecit", tone:"drole", em:"✨",
    q:"On part ensemble ?", msg:"Fais ta valise, l'aventure commence bientôt."},
  {id:"fetesurprise", cat:"Surprise", label:"Une fête surprise", short:"fête surprise", occ:"fetesurprise", theme:"fetesurprise", no:"fuit", em:"🎁",
    q:"Tu viens à la fête surprise ?", msg:"Surtout, pas un mot à la personne fêtée."},
  {id:"mystere", cat:"Surprise", label:"Une journée surprise", short:"journée surprise", occ:"surprise", theme:"journeesurprise", no:"fuit", em:"✨",
    q:"Tu me confies ta journée ?", msg:"Fais-moi confiance, tu vas aimer.",
    plan:{steps:[{h:"10 h",hint:"Prévois des baskets"},{h:"13 h",hint:"Tu vas te régaler"},{h:"17 h",hint:"Garde des forces"}]}},
  // Saisonniers (SEASONS) : proposés seulement pendant leur période, en tête de leur catégorie
  {id:"voyagesurprise", cat:"Surprise", label:"Un voyage surprise", short:"voyage surprise", occ:"voyagesurprise", theme:"voyagesurprise", no:"fuit", em:"💌",
    q:"Tu me suis pour un voyage surprise ?", msg:"Prépare un sac, la destination reste secrète.", plan:{lieuHint:"Prépare ta valise"}},
  {id:"halloween", cat:"Amis", label:"Soirée Halloween", short:"Halloween", occ:"halloween", theme:"halloween", no:"fuit", tone:"theatral", em:"🎃",
    q:"Tu oses venir fêter Halloween avec moi ?", msg:"Viens avec ton meilleur déguisement."},
  {id:"noel", cat:"Famille", label:"Repas de Noël", short:"repas de Noël", occ:"noel", theme:"noel", no:"supplie", tone:"mignon", em:"🎄",
    q:"Tu viens au repas de Noël ?", msg:"La table ne sera pas complète sans toi."},
  {id:"reveillon", cat:"Amis", label:"Réveillon du Nouvel An", short:"réveillon", occ:"reveillon", theme:"reveillon", no:"retrecit", tone:"drole", em:"🥂",
    q:"On passe le réveillon ensemble ?", msg:"On finit l'année ensemble, et on commence la suivante pareil."},
  {id:"galette", cat:"Amis", label:"Galette des rois", short:"galette des rois", occ:"galette", theme:"galette", no:"transforme", tone:"drole", em:"👑",
    q:"On partage la galette ensemble ?", msg:"La fève est peut-être pour toi."},
  {id:"paques", cat:"Famille", label:"Pâques", short:"Pâques", occ:"paques", theme:"paques", no:"fuit", tone:"mignon", em:"🐣",
    q:"Tu viens fêter Pâques avec moi ?", msg:"Il y aura du chocolat, c'est promis."},
  {id:"musique", cat:"Amis", label:"Fête de la musique", short:"fête de la musique", occ:"musique", theme:"musique", no:"fuit", tone:"drole", em:"🎶",
    q:"On sort pour la fête de la musique ?", msg:"Prépare tes oreilles, la soirée va être longue."}
];
const INTROS = Object.fromEntries(Object.entries(INTRO_OCC).map(([o,c])=>[o, LINK_INTRO[c]]));
/* Reflet de la scène de l'accueil au survol du bandeau de saison : une couleur du thème de saison qui ne ressemble à aucune famille
   (l'accent de ces thèmes est trop proche d'Amour, Amis ou Surprise, affichées juste en dessous) ; sinon l'accent du thème */
// Une couleur par saison, distincte des familles ET des autres saisons (banc : écart OKLab ≥ 0,11)
const TEINTE_SAISON = {halloween:"#FF8C2A", noel:"#1E7A46", reveillon:"#E6C200", galette:"#8B5A2B", valentin:"#9E1A3C", paques:"#5FC25A", meres:"#E86FB0", peres:"#26408B", musique:"#14B8C8"};
// Reflet d'une famille quand l'accent de son thème ressemble trop à une autre (Surprise : bleu, le fond de son thème, au lieu du rose proche d'Amour)
const TEINTE_FAMILLE = {Surprise:"#2F7FD8"};
/* ---------- Fond de l'accueil et des écrans de création en Lilas (skill ose-design § 2 bis et § 7, exception du fond) ----------
   #scene : dégradé lilas -> pêche ; accueil : plus une aurore (trois taches en dégradé radial, jamais de filtre de flou) qui dérive
   très lentement (transform seulement, immobile en « Aucune » et avec « moins de mouvement »), et le voile de couleur d'une catégorie
   (tintScene, inchangé ; l'aurore s'atténue alors à 40 % pour garder le texte atténué ≥ 4,5:1).
   #fond-motifs : autocollants immobiles (contour encre, ombre dure), posés dans la page, hors des zones interdites :
   rien derrière le logo, un titre, un texte, un bouton, un billet, une carte ou un chaton (Fond.zones). Le canvas Decor
   (« ? » qui montent et s'écartent du pointeur) reçoit les mêmes zones. */
const Fond = (() => {
  const INK="#1F1546", ROSE="#FFB8CE", RABAT="#FFC6D8", JAUNE="#F2C14E", MENTHE="#5CCBA8", BOITE="#E6DDFF", JOUE="#F07AA2";
  const CONTENANTS=".ticket,.panel,.home-card,.season,.site-foot,.lang-suggest,.sheet-card,.orga-box,.home-actions";
  const FEUILLES=".logo,.top-actions>*,.retour,h1,h2,h3,p,label,legend,.btn,button,a,input,select,textarea,.mc-chat,.mc-logo,[class*='mc-zone'],[class*='mc-duo'],.mca-bulle";
  /* Zones interdites : contenants opaques entiers, puis chaque texte ou commande hors d'un contenant ; marge de m px.
     doc = coordonnées de la page. feuilles = sans les contenants : pour le canvas Decor, dessiné SOUS la page, que les cartes
     opaques cachent déjà (sinon, sur téléphone, cartes pleine largeur, il ne restait que 0 à 8 % de l'écran aux « ? ») */
  function zones(doc, m=12, feuilles=false){
    const sx=doc ? scrollX : 0, sy=doc ? scrollY : 0, out=[];
    const pose=e=>{ const r=e.getBoundingClientRect(); if(r.width>2 && r.height>2) out.push([r.left+sx-m, r.top+sy-m, r.right+sx+m, r.bottom+sy+m]); };
    if(!feuilles) $$(CONTENANTS).forEach(pose);
    if(!feuilles) $$(".demo-ticket").forEach(e=>{ const r=e.getBoundingClientRect(); out.push([r.left+sx-m, r.top+sy-80, r.right+sx+m, r.top+sy]); }); // place de Lilas, perché sur le billet
    // canvas (feuilles) : un bouton à fond opaque ou un chaton cache déjà les « ? » qui passent dessous ; seuls les textes posés sur le fond
    // comptent (l'espace entre le texte et la carte du chat reste libre pour eux)
    $$(FEUILLES).forEach(e=>{ if(!e.closest(CONTENANTS) && !e.closest("#fond-motifs") && !(feuilles && (getComputedStyle(e).backgroundColor.startsWith("rgb(") || e.matches(".mc-chat,[class*='mc-zone'],[class*='mc-duo']")))) pose(e); });
    return out;
  }
  const libre=(b, Z)=>!Z.some(z=>b[0]<z[2] && b[2]>z[0] && b[1]<z[3] && b[3]>z[1]);

  /* Autocollants : forme dans une boîte de 100, contour encre de 2 px et ombre dure de 3 px quelle que soit la taille */
  function sticker(s, corps, extra=""){
    const k=s/116, o=(2/k).toFixed(1), d=(3/k).toFixed(1);
    return `<svg width="${s}" height="${s}" viewBox="-8 -8 116 116" overflow="visible">${corps(o, d)}${extra}</svg>`;
  }
  const visage=y=>`<circle cx="40" cy="${y}" r="3.6" fill="${INK}"/><circle cx="60" cy="${y}" r="3.6" fill="${INK}"/><ellipse cx="31" cy="${y+7}" rx="5" ry="3" fill="${JOUE}" opacity=".7"/><ellipse cx="69" cy="${y+7}" rx="5" ry="3" fill="${JOUE}" opacity=".7"/><path d="M45 ${y+5}q5 5 10 0" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`;
  // fm-c / fm-s : couleur reprise par le reflet d'une catégorie (app/creer.css) ; le blanc du papier ne change pas
  const plein=(dd, fill)=>(o, d)=>`<path d="${dd}" transform="translate(${d} ${d})" fill="${INK}" stroke="${INK}" stroke-width="${o}" stroke-linejoin="round"/><path d="${dd}"${fill==="#fff" ? "" : ` class="fm-c"`} fill="${fill}" stroke="${INK}" stroke-width="${o}" stroke-linejoin="round"/>`;
  const COEUR="M50 88C22 68 8 52 8 35 8 21 18 12 30 12c9 0 16 5 20 13 4-8 11-13 20-13 12 0 22 9 22 23 0 17-14 33-42 53z";
  const ENV="M12 24h76a6 6 0 0 1 6 6v44a6 6 0 0 1-6 6H12a6 6 0 0 1-6-6V30a6 6 0 0 1 6-6z";
  const coeur=s=>sticker(s, plein(COEUR, ROSE), s>=40 ? visage(44) : "");
  const enveloppe=s=>sticker(s, (o, d)=>plein(ENV, "#fff")(o, d) + `<path d="M8 27L50 56L92 27z" class="fm-c" fill="${RABAT}" stroke="${INK}" stroke-width="${o}" stroke-linejoin="round"/>`, s>=44 ? visage(66) : "");
  const question=(s, col)=>sticker(s, (o, d)=>{ const q="M32 34a18 18 0 1 1 26 16c-6 3-8 7-8 13", w=14, wo=(w+2*o).toFixed(1);
    return `<g transform="translate(${d} ${d})"><path d="${q}" fill="none" stroke="${INK}" stroke-width="${wo}" stroke-linecap="round" stroke-linejoin="round"/><circle cx="50" cy="83" r="${(7+ +o).toFixed(1)}" fill="${INK}"/></g>
      <path d="${q}" fill="none" stroke="${INK}" stroke-width="${wo}" stroke-linecap="round" stroke-linejoin="round"/><circle cx="50" cy="83" r="${(7+ +o).toFixed(1)}" fill="${INK}"/>
      <path d="${q}" class="fm-s" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/><circle cx="50" cy="83" r="7" class="fm-c" fill="${col}"/>`; });
  /* Les deux enveloppes qui s'envolent avec leur traînée en pointillés, et la boîte aux lettres (dessins immobiles de l'ancienne scène) */
  const envol=sens=>({w:150, h:176, svg:`<svg width="150" height="176" overflow="visible"><path class="fm-dash" d="${sens>0 ? "M58 52c34 26 26 84 72 112" : "M92 52c-34 26-26 84-72 112"}"/><g transform="translate(${sens>0 ? 0 : 82} 0) rotate(${sens>0 ? -14 : 12})">${enveloppe(64)}</g></svg>`});
  const boite={w:150, h:226, svg:`<svg width="150" height="226" viewBox="-60 -222 150 226" overflow="visible">
      <path class="fm-dash" d="M24-112c-6-20-20-34-34-44"/>
      <g transform="translate(3 3)" fill="${INK}" stroke="${INK}" stroke-width="2" stroke-linejoin="round"><rect x="28" y="-78" width="12" height="78"/><path d="M0-78v-32a34 26 0 0 1 68 0v32z"/><path d="M70-128h22v14H70z"/></g>
      <g stroke="${INK}" stroke-width="2" stroke-linejoin="round"><rect x="28" y="-78" width="12" height="78" fill="#fff"/><path d="M0-78v-32a34 26 0 0 1 68 0v32z" class="fm-c" fill="${BOITE}"/>
      <path d="M16-100h30M70-88v-40" fill="none" stroke-linecap="round"/><path d="M70-128h22v14H70z" class="fm-c" fill="${JAUNE}"/></g>
      <g transform="translate(-58 -218) rotate(-18)">${enveloppe(50)}</g></svg>`};

  function graine(n){ return ()=>(n=(n*16807)%2147483647)/2147483647; }
  /* Pose : chaque élément au point libre le plus proche de sa place voulue, puis des petits autocollants au hasard (graine fixe :
     la même page donne toujours le même fond, rien ne saute quand l'écran se refait) */
  function poser(mode){
    const couche=$("#fond-motifs"); if(!couche) return;
    couche.style.height="0px";
    const W=document.documentElement.clientWidth, H=Math.max(document.documentElement.scrollHeight, innerHeight), V=innerHeight;
    const calme=mode==="calme", large=W>=760, Z=zones(true), pris=[], out=[];
    const place=(it, x, y)=>{ const b=[x, y, x+it.w, y+it.h]; if(!libre(b, Z) || !libre(b, pris)) return false;
      pris.push([x-26, y-26, x+it.w+26, y+it.h+26]); out.push(`<div class="fm" style="left:${Math.round(x)}px;top:${Math.round(y)}px">${it.svg}</div>`); return true; };
    const versPlace=(it, px, py, rayon=320)=>{
      for(let r=0; r<=rayon; r+=16) for(let a=0; a<(r ? 16 : 1); a++){
        const x=px+r*Math.cos(a*Math.PI/8), y=py+r*Math.sin(a*Math.PI/8);
        if(x>=-it.w/2 && x<=W-it.w/2 && y>=0 && y<=H-it.h && place(it, x, y)) return true;
      }
      return false;
    };
    if(!calme && large){
      versPlace(envol(1), W*.05, V*.3); versPlace(envol(-1), W*.84-150, V*.24); versPlace(boite, W*.8, V-240);
    }
    const n=calme ? (large ? 6 : 3) : (large ? 12 : 6), rnd=graine(calme ? 11 : 7);
    const formes=[s=>coeur(s), s=>question(s, JAUNE), s=>enveloppe(s), s=>question(s, MENTHE), s=>coeur(s)];
    for(let i=0, essais=0; i<n && essais<500; essais++){
      const s=Math.round((calme ? 24 : 26) + rnd()*(large ? 26 : 12)), it={w:s, h:s, svg:formes[i%formes.length](s)};
      const bord=calme || !large, gauche=rnd()<.5;
      const x=bord ? (gauche ? -s*.45 + rnd()*W*.08 : W - s*.55 - rnd()*W*.08) : rnd()*(W-s*.5) - s*.25, y=rnd()*(H-s);
      if(place(it, x, y)) i++;
    }
    couche.innerHTML=out.join("");
    couche.style.height=H+"px";
  }
  let modeNow=null, obs=null, raf=0;
  const plus_tard=()=>{ if(raf) return; raf=requestAnimationFrame(()=>{ raf=0; if(modeNow) poser(modeNow); }); };
  // Téléphone : la barre d'adresse qui apparaît ou se cache au défilement change seulement la hauteur ; rien à reposer
  let largeur=innerWidth;
  addEventListener("resize", ()=>{ if(innerWidth===largeur) return; largeur=innerWidth; plus_tard(); }, {passive:true});
  return {
    zones,
    scene(el, mode, lv){
      el.className = mode==="home" ? `scene-home fd-home anim-${lv}` : "fd-calme";
      el.innerHTML = `<div class="fd-grad"></div>` + (mode==="home" ? `<div class="fd-aur"><i class="fd-b1"></i><i class="fd-b2"></i><i class="fd-b3"></i></div><svg class="fd-voile" width="100%" height="100%" focusable="false"><rect class="hs-tint" width="100%" height="100%"/></svg>` : "");
    },
    // La couche, dans le gabarit de l'écran (vide : remplie par motifs)
    couche:mode=>mode==="home" || mode==="calme" ? `<div id="fond-motifs"${mode==="calme" ? ` class="fm-calme"` : ""} aria-hidden="true"></div>` : "",
    // Après chaque affichage de l'accueil ou d'une étape en Lilas : les autocollants, et les zones du canvas
    motifs(mode){
      obs?.disconnect(); obs=null; modeNow=mode==="home" || mode==="calme" ? mode : null;
      Decor.zones(modeNow ? ()=>zones(true, 4, true) : null);
      if(!modeNow || typeof ResizeObserver==="undefined") return;
      poser(modeNow);
      obs=new ResizeObserver(plus_tard); $$(".wrap, .site-foot").forEach(e=>obs.observe(e));
      document.fonts?.ready.then(plus_tard);
    }
  };
})();
const HOME_CATS = [
  {cat:"Amour", theme:"date", ico:"❤️"},
  {cat:"Famille", theme:"annivfam", ico:"🌷"},
  {cat:"Amis", theme:"monanniv", ico:"🎉"},
  {cat:"Surprise", theme:"fetesurprise", ico:"✨"}
];
/* Modèles proposés ce jour-là dans une catégorie : saisonniers ouverts d'abord (jour J le plus proche), puis permanents.
   keep : modèle déjà choisi, gardé même si sa saison vient de se terminer pendant la création. */
function catTemplates(cat, keep=""){
  const today=seasonToday(), day=t=>seasonAt(t.occ, today)?.day;
  const list=TEMPLATES.filter(t=>t.cat===cat && (seasonOpen(t.occ, today) || t.id===keep));
  const rank=t=>TEMPLATES.indexOf(t);
  return [...list.filter(day).sort((a,b)=>seasonOrder(day(a), day(b), today) || rank(a)-rank(b)), ...list.filter(t=>!day(t))];
}
/* Ordre des saisons ouvertes (modèles et bandeau) : jour J à venir le plus proche d'abord, puis les jours J passés,
   du plus récent au plus ancien. 0 si même jour J : l'appelant départage par l'ordre de la liste des modèles. */
const seasonOrder = (a, b, today) => a===b ? 0 : (a>=today) !== (b>=today) ? (a>=today ? -1 : 1) : a>=today ? (a<b ? -1 : 1) : (a>b ? -1 : 1);
/* Description d'une carte de l'accueil : les trois premiers modèles proposés (jamais un modèle hors saison) */
function catDesc(cat){
  const d=catTemplates(cat).slice(0,3).map(t=>Tx(t.short)).join(", ");
  return d.charAt(0).toUpperCase()+d.slice(1);
}

const S = {
  step:"home", tplCat:"Amour", tpl:"", preset:{},
  from:"", to:"", occ:"", occFree:"", theme:"base", themeManual:false, anim:"n",
  mode:"one",
  act:{v:"v", x:"", h:"", at:""}, lieu:{v:"v", x:"", h:"", at:""}, details:"",
  steps:[{h:"", a:"", l:"", v:"v", hint:"", at:""}],
  end:"", bring:"", meet:"",
  date:"", time:"", choose:false, slots:[{d:"",t:""},{d:"",t:""}],
  q:"", qEdited:false, msg:"", hidden:false,
  no:"fuit", tone:"taquin", ch:"any", chId:"", link:"",
  ac:"", em:"", sg:"", snd:true, intro:false, chatons:true, groupe:false, orgaLink:"",
  moreOpen:false, open:new Set(), err:"", errSec:""
};

/* Pages d'occasion (référencement) : adresse, nom affiché, modèle ouvert par « Créer mon invitation » (/#modele=…) */
const OCC_PAGES = [
  // en : la page anglaise équivalente (outils/pages-data-en.mjs)
  {path:"invitation-repas-de-noel", label:"Repas de Noël", tpl:"noel", en:"en/christmas-dinner-invitation"},
  {path:"invitation-reveillon-nouvel-an", label:"Réveillon du Nouvel An", tpl:"reveillon", en:"en/new-years-eve-invitation"},
  {path:"invitation-saint-valentin", label:"Saint-Valentin", tpl:"valentin", en:"en/valentines-day-invitation"},
  {path:"demande-temoin-mariage", label:"Demande de témoin", tpl:"temoin", en:"en/wedding-party-proposal"},
  {path:"demande-parrain-marraine", label:"Parrain ou marraine", tpl:"parrain", en:"en/godparent-proposal"},
  {path:"invitation-anniversaire", label:"Anniversaire", tpl:"monanniv", en:"en/birthday-invitation"}
];
/* ---------- Pied de page : accueil, et pages statiques (outils/pages.mjs le reprend tel quel) ----------
   Bandeau sombre à l'encre Lilas sur toutes les pages, quel que soit le thème (exception assumée, comme le logo de saison) :
   textes clairs (≥ 4,5:1, vérifié par le banc), titres de colonnes à l'accent du thème rendu lisible sur ce fond (acc).
   logo : celui de l'accueil (de saison) ou le logo habituel ; installer : lien « Installer l'appli » (masqué dans l'appli installée). */
const FOOT_BG = "#1F1546";
/* Sélecteur de langue (accueil de l'appli) : deux liens, sans script, ?lang= retenu au chargement ; chaque langue écrite dans sa langue */
const LANG_NOMS = [["fr", "FR", "Français"], ["en", "EN", "English"]];
// liens : adresse de chaque langue (pages statiques : la page équivalente) ; sinon l'accueil avec ?lang=
const langSelHTML = (liens={}) => `<nav class="foot-langue" aria-label="${Tx("Langue")}">${LANG_NOMS.map(([l, c, nom])=>`<a href="${liens[l] ?? `/?lang=${l}`}" hreflang="${l}" lang="${l}" aria-label="${nom}"${LANG===l ? ' aria-current="true"' : ""}>${c}</a>`).join("")}</nav>`;
/* app : adresse de l'appli pour ses liens (pages anglaises : « /?lang=en ») ; langues : sélecteur FR / EN (true, ou les adresses de chaque langue) */
function footerHTML({logo, acc="", installer=true, langues=false, app="/"}={}){
  const lien=(href, txt)=>`<li><a href="${href}">${txt}</a></li>`;
  return `<footer class="site-foot"${acc ? ` style="--f-acc:${acc}"` : ""}>
  <div class="sf-in">
    <div class="sf-brand">${logo}<p>${Tx("Des invitations animées à envoyer par message. Gratuit, sans compte, sans pub.")}</p></div>
    <nav class="sf-col" aria-labelledby="sfSite"><h2 id="sfSite">Ose Demander</h2><ul>${lien(app+"#choisir",Tx("Créer une invitation"))}${lien(app+"#exemple",Tx("Voir un exemple"))}${lien(app+"#mes-invitations",Tx("Mes invitations"))}${installer ? lien(app+"#installer",Tx("Installer l'appli")) : ""}</ul></nav>
    <nav class="sf-col" aria-labelledby="sfIdees"><h2 id="sfIdees">${Tx("Idées")}</h2><ul>${OCC_PAGES.map(p=>lien(`/${LANG==="en" ? p.en : p.path}/`, esc(Tx(p.label)))).join("")}</ul></nav>
    <nav class="sf-col" aria-labelledby="sfInfos"><h2 id="sfInfos">${Tx("Informations")}</h2><ul>${lien(urlL("/mentions-legales.html"),Tx("Mentions légales"))}${lien(urlL("/mentions-legales.html#confidentialite"),Tx("Confidentialité"))}${lien(urlL("/supprimer-mes-donnees/"),Tx("Supprimer mes données"))}<li><a href="mailto:contact@osedemander.fr">${Tx("Contact")}<span class="sf-mail">contact@osedemander.fr</span></a></li></ul></nav>
  </div>
  ${langues ? `<div class="sf-bas foot-bas-l"><p>${Tx("© 2026 Ose Demander — Rien n'est stocké en clair en ligne.")}</p>${langSelHTML(langues===true ? {} : langues)}</div>`
    : `<p class="sf-bas">${Tx("© 2026 Ose Demander — Rien n'est stocké en clair en ligne.")}</p>`}
</footer>`;
}
function applyTemplate(id){
  const t=TEMPLATES.find(x=>x.id===id);
  const p=(t&&t.plan)||{}, pr=S.preset||{};
  if(t) Object.assign(S,{tpl:t.id, occ:t.occ, occFree:"", theme:t.theme, q:Tx(t.q), qEdited:true, msg:t.msg ? Tx(t.msg) : t.msg, no:t.no, tone:t.tone||"taquin", em:t.em});
  else Object.assign(S,{tpl:"zero", occ:"juste", occFree:"", theme:"base", q:Tx(OCC.juste.q), qEdited:false, msg:"", no:"fuit", tone:"taquin", em:""});
  Object.assign(S,{themeManual:false, hidden:false, ac:"", intro:!!t}); // introduction : activée avec un modèle, pas en partant de zéro
  // On défait ce que le modèle précédent avait préréglé, si la personne n'y a pas touché
  if(pr.prog && !p.steps) S.mode="one";
  if(pr.act && !p.act && S.act.x===pr.act) S.act={v:"v",x:"",h:"",at:""};
  if(pr.lieu && !p.lieuHint && S.lieu.v==="s") S.lieu={v:"v",x:"",h:"",at:""};
  if(p.steps){ S.mode="prog"; S.steps=p.steps.map(st=>({h:Tx(st.h), a:"", l:"", v:"s", hint:st.hint ? Tx(st.hint) : st.hint, at:""})); }
  if(p.act && !S.act.x) S.act={v:"v",x:p.act,h:"",at:""};
  if(p.lieuHint && !S.lieu.x) S.lieu={v:"s",x:"",h:Tx(p.lieuHint),at:""};
  S.preset={prog:!!p.steps, act:p.act||"", lieu:!!p.lieuHint};
}

const SITE_TITLE = document.title;
/* Scanner une invitation (app/scanner.js) : une icône seule (coins de visée), libellé pour les lecteurs d'écran */
const SCAN_ICONE = `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 9V6.5A2.5 2.5 0 0 1 6.5 4H9M15 4h2.5A2.5 2.5 0 0 1 20 6.5V9M20 15v2.5a2.5 2.5 0 0 1-2.5 2.5H15M9 20H6.5A2.5 2.5 0 0 1 4 17.5V15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><rect x="9" y="9" width="6" height="6" rx="1.6" fill="currentColor"/></svg>`;
const scanBtnHTML = cls => `<button type="button" class="${cls}" data-scan aria-label="${Tx("Scanner une invitation")}">${SCAN_ICONE}</button>`;
if(typeof document!=="undefined" && document.addEventListener) document.addEventListener("click", e=>{
  const b=e.target && e.target.closest && e.target.closest("[data-scan]"); if(!b) return;
  need("scanner").then(()=>ouvrirScanner(b), ()=>toast(Tx("Le lecteur n'a pas pu se charger. Vérifie ta connexion, puis réessaie.")));
});
function topHTML(onHistory, retour=""){ // retour : adresse (Mes invitations, tableau d'un groupe) ou {id} (étape 1) de la pastille « Retour », dans la ligne des boutons
  const n = onHistory ? 0 : loadHistory().length + loadRecues().length;
  const accueil = !onHistory && S.step==="home"; // Praline endormie contre le « ? » (place réservée, décorative)
  return `<header class="top${accueil ? " top-home" : ""}">
      ${accueil ? `<div class="top-logo">${logoHTML(seasonToday(), S.anim!=="0")}<span class="mc-logo" aria-hidden="true"></span></div>` : logoHTML(seasonToday(), S.anim!=="0")}
      <div class="top-actions">
        ${retour ? retourHTML(typeof retour==="string" ? {href:retour, fixe:false} : {...retour, fixe:false}) : ""}<button type="button" class="snd-inline" id="snd" aria-pressed="${Sound.on}" aria-label="${Sound.on?Tx("Couper le son"):Tx("Activer le son")}">${Sound.on?"🔊":"🔇"}</button>
        ${!onHistory && S.step==="home" ? scanBtnHTML("snd-inline scan-btn") : ""}
        ${onHistory ? "" : `<a class="hist-btn" href="#mes-invitations">${Tx("Mes invitations")}<span class="badge ${n?"":"hidden"}" id="histBadge">${n}</span></a>`}
        <span id="installSlot"><small>${Tx("Gratuit, sans compte")}</small></span>
      </div>
    </header>`;
}

function renderCreator(){
  // Accueil et choix du modèle : toujours le thème de base (un modèle choisi puis quitté par « Retour » n'y laisse pas ses couleurs)
  const neutre = S.step==="home" || S.step===1;
  // Accueil : dégradé, aurore et autocollants ; écran en Lilas : fond calme (dégradé, autocollants sur les bords) ;
  // autre thème : la scène du thème, entière sur l'aperçu, atténuée sur la saisie
  const fond = S.step==="home" ? "home" : neutre || S.theme==="base" ? "calme" : S.step===4 ? true : "dim";
  setTheme(neutre ? "base" : S.theme, S.anim, neutre ? "" : S.ac, fond);
  document.title = SITE_TITLE;
  const n=S.step;
  $("#app").innerHTML = `${Fond.couche(fond)}
  <div class="wrap">
    ${topHTML(false, n===1 ? {id:"back"} : "")}
    ${n==="home" ? homeHTML() : `
    <form class="panel" id="form" novalidate${n>1 ? filAttr(S.theme, "creation") : ""}>
      <div class="progress" aria-hidden="true">${STEP_TITLES.map((_,i)=>`<i class="${i<n?"on":""}"></i>`).join("")}</div>
      <p class="stepnum">${Tx("Étape {n} sur {total} · {titre}", {n, total:STEP_TITLES.length, titre:Tx(STEP_TITLES[n-1])})}</p>
      ${screenHTML()}
      <p class="error ${S.err && !S.errSec ? "" : "hidden"}" id="err" role="alert">${esc(S.errSec ? "" : S.err)}</p>
      ${n===1 ? "" : `<div class="nav">
        <button type="button" class="btn" id="back">${Tx("Retour")}</button>
        ${n===2||n===3 ? `<button type="submit" class="btn primary">${n===3 ? Tx("Voir l'aperçu") : Tx("Continuer")}</button>` : ""}
      </div>`}
    </form>`}
    ${n==="home" ? "" : `<p class="foot">${Tx("Rien n'est stocké en clair en ligne : l'invitation tient dans son lien, chiffrée si le lien est court.")} <a href="${urlL("mentions-legales.html#confidentialite")}">${Tx("Confidentialité")}</a><br><a href="mentions-legales.html">${Tx("Mentions légales")}</a></p>`}
  </div>
  ${n==="home" ? footerHTML({logo:logoHTML(seasonToday(), false), installer:!isStandalone(), langues:anglaisActif()}) : ""}`;
  S.err=""; S.errSec="";
  Fond.motifs(fond);
  bindCreator();
  bindSound(true);
  refreshInstall();
  mcApercu();
  mcAccueilVider(); if(S.step==="home") mcAccueilPoser(); else mcArrivee=true;
}
/* Accueil : Lilas assis sur le bord du mini-billet (décoratif, aria-hidden), il court vers le Non quand on l'essaie.
   Accessoire calé sur le logo de saison (MC_SAISON : période du logo -> [famille, chaton qui le porte dans sa famille, pièce] ;
   « saison » = accessoire réservé à l'accueil ; périodes qui se chevauchent, comme fête des pères et musique : un accessoire par pièce),
   aucun le reste de l'année ni pendant Octobre rose. Praline dort contre le « ? » du logo, avec le même accessoire de saison
   (app/mascotte-accueil.js) ; Lilas fait coucou une fois en arrivant sur l'accueil. Au Oui : Praline se réveille, rejoint Lilas,
   saut de joie, puis la création comme avant. Le duo séparé (logo + carte) compte pour une seule scène. */
const MC_SAISON = {halloween:["halloween", "lilas", "cou"], noel:["noel", "lilas", "tete"], reveillon:["reveillon", "lilas", "tete"], galette:["galette", "saison", "tete"],
  valentin:["amour", "praline", "tete"], paques:["paques", "lilas", "tete"], meres:["famille", "saison", "tete"], peres:["famille", "saison", "cou"], musique:["musique", "lilas", "tete"]};
let mcAcc=null, mcArrivee=true;
const mcEnergie = () => REDUCED || S.anim==="0" ? "0" : S.anim;
function mcAccueilVider(){ if(window.MascotteAccueil) MascotteAccueil.arreter(); if(mcAcc){ mcAcc.chats.forEach(c=>c.detruire()); if(mcAcc.b) mcAcc.b.detruire(); mcAcc.z.remove(); clearTimeout(mcAcc.t); mcAcc=null; } }
function mcAccueilPoser(){
  const saisons=logoAt(seasonToday()).filter(id=>own(MC_SAISON, id)), fams=[...new Set(saisons.map(id=>MC_SAISON[id][0]))];
  need("mascotte").then(()=>Promise.all([...fams.map(f=>need(mcFichier(f))), need("mascotteAccueil")])).then(()=>{
    const t=$(".demo-ticket"); if(!t || mcAcc || S.step!=="home") return;
    const z=document.createElement("div"); z.className="mc-zone mc-z-billet mc-touchable"; z.setAttribute("aria-hidden","true");
    const l=Mascotte.chat("lilas", {energie:mcEnergie()});
    saisons.forEach(id=>{ const [fam, qui, k]=MC_SAISON[id], p=l.el.querySelector(`[data-p="acc-${k}"]`); if(!p.innerHTML) p.innerHTML=Mascotte.accessoire(fam, qui, k); }); // périodes qui se chevauchent : une pièce chacune
    const accs=[]; saisons.forEach(id=>{ const [fam, qui, k]=MC_SAISON[id]; if(!accs.some(a=>a[0]===k)) accs.push([k, Mascotte.accessoire(fam, "praline", k) || Mascotte.accessoire(fam, qui, k)]); }); // Praline : le sien, sinon celui de Lilas
    z.appendChild(l.el); t.appendChild(z);
    z.addEventListener("click", e=>{ const c=mcAcc && mcAcc.chats.find(x=>x.el.contains(e.target)); if(c) c.toucher(); });
    const place=$(".mc-logo"), b=place && MascotteAccueil.praline(place, mcEnergie(), accs);
    if(place) place.addEventListener("click", ()=>{ if(mcAcc && mcAcc.b) mcAcc.b.toucher(); });
    mcAcc={z, l, b, accs, chats:[l], t:0};
    if(mcArrivee){ mcArrivee=false; MascotteAccueil.coucou(l, z, mcEnergie()); } // une seule fois en arrivant, jamais en boucle
  }).catch(()=>{});
}
/* Il court le long du bord, vers le Non (jamais dessous : il reste au-dessus du bord du billet) */
function mcAccueilNon(no){
  if(!mcAcc) return;
  const {l, z}=mcAcc, b=z.parentElement.getBoundingClientRect(), m=l.el.getBoundingClientRect(), r=no.getBoundingClientRect();
  const cible=Math.max(b.left+34, Math.min(b.right-34, r.left+r.width/2));
  const dx=Math.round(cible-(m.left+m.width/2)) + (+getComputedStyle(l.el).getPropertyValue("--mc-dx") || 0);
  clearTimeout(mcAcc.t);
  l.etat("attentif").courir(true).deplacer(dx);
  mcAcc.t=setTimeout(()=>{ if(!mcAcc) return; l.courir(false).etat("regarde").regard(0, 3); }, 560);
}
/* Au Oui : Praline se réveille sur le logo (bâillement, étirement), saute rejoindre Lilas sur le billet, saut de joie à deux ;
   renvoie la durée à attendre (0 si immobile ou absent) */
function mcAccueilOui(){
  if(!mcAcc || !mcAcc.b || mcEnergie()==="0") return 0;
  clearTimeout(mcAcc.t); MascotteAccueil.arreter(); mcAcc.z.querySelectorAll(".mca-bulle").forEach(x=>x.remove());
  const {p, duree}=MascotteAccueil.rejoindre(mcAcc.b, mcAcc.l, mcAcc.z, mcEnergie(), mcAcc.accs);
  mcAcc.chats.push(p);
  return duree;
}
/* Aperçu (étape 4) : les chatons sur le billet, si la case est cochée et que l'occasion a sa famille */
function mcApercu(){
  const f = S.step===4 && S.chatons && own(MC_FAMILLES, S.occ) ? MC_FAMILLES[S.occ] : null;
  if(!f){ if(window.Mascotte) Mascotte.parcours("quitter"); return; }
  need("mascotte").then(()=>need(mcFichier(f))).then(()=>{
    const t=$(".pv-stage .ticket");
    if(t && S.step===4) Mascotte.parcours("apercu", {famille:f, o:S.occ, anim:REDUCED ? "0" : S.anim, conteneur:t});
  }).catch(()=>{});
}

/* ---------- Accueil ---------- */
/* Appareil anglophone, sans choix de langue : une proposition discrète en haut de l'accueil, en anglais (« No thanks » garde le français) */
function langSuggestHTML(){
  if(!anglaisActif() || LANG!=="fr" || langChoisie() || langAppareil()!=="en") return "";
  if(demoAVoir() || document.getElementById("demoAccueil")?.isConnected===true) return ""; // la fenêtre de bienvenue propose déjà la langue : jamais les deux
  return `<aside class="lang-suggest" lang="en" aria-label="Language">
      <p>Prefer English?</p>
      <span class="lang-actions"><a class="btn sm" href="/?lang=en" hreflang="en">Switch to English</a>
      <button type="button" class="lang-non" id="langNon">No thanks</button></span>
    </aside>`;
}
document.addEventListener("click", e=>{
  const b=e.target.closest && e.target.closest("#langNon"); if(!b) return;
  try{ localStorage.setItem(LANG_KEY, "fr"); }catch(err){}
  b.closest(".lang-suggest")?.remove(); $(".hero h1")?.focus({preventScroll:true});
});
function homeHTML(){
  return `${langSuggestHTML()}<section class="hero">
      <h1 tabindex="-1"><span>${Tx("Tu as quelque chose à demander ?")}</span><span>${Tx("Fais-le autrement.")}</span></h1>
      <p>${Tx("Une invitation animée à envoyer par message. On te répond en un clic, et le Non résiste… un peu.")}</p>
    </section>
    <div class="ticket demo-ticket" role="group" aria-label="${Tx("Essaie : un exemple d'invitation")}">
      <div class="stub"><div>${Tx("De")}<b>${Tx("toi")}</b></div><div style="text-align:right">${Tx("Pour")}<b>${Tx("qui tu veux")}</b></div></div>
      <div class="perf" aria-hidden="true"></div>
      <div class="main demo-main">
        <p class="question">${Tx("Tu viens ?")}</p>
        <div class="answer demo-answer" id="demoAnswer">
          <button type="button" class="yes" id="demoYes" aria-label="${Tx("Oui : créer mon invitation")}">${Tx("Oui")}</button>
          <button type="button" class="no" id="demoNo">${Tx("Non")}</button>
        </div>
        <p class="tease" id="demoTease" aria-live="polite">${Tx("Essaie de dire non… puis dis oui pour créer la tienne.")}</p>
      </div>
    </div>
    ${seasonBannerHTML()}
    <div class="home-cards" id="choisir">${HOME_CATS.map(c=>`<button type="button" class="home-card" data-home="${c.cat}">${sceneMini(c.theme)}
      <span class="hc-txt"><b><span class="ico" aria-hidden="true">${c.ico}</span>${Tx(c.cat)}</b><span>${esc(catDesc(c.cat))}</span></span></button>`).join("")}</div>
    <div class="home-actions">
      <a class="btn" href="#exemple">${Tx("Voir un exemple")}</a>
      <button type="button" class="linkbtn" id="fromScratch">${Tx("Partir de zéro →")}</button>
    </div>`;
}

/* Bandeau de saison : l'occasion ouverte dont le jour J à venir est le plus proche (sinon la dernière passée),
   seulement si son modèle existe. Bouton secondaire : le Oui du mini-billet reste la seule action principale. */
function seasonPick(){
  const today=seasonToday(), open=TEMPLATES.map(t=>({t, w:seasonAt(t.occ, today)})).filter(x=>x.w);
  return open.sort((a,b)=>seasonOrder(a.w.day, b.w.day, today) || TEMPLATES.indexOf(a.t)-TEMPLATES.indexOf(b.t))[0] || null;
}
function seasonBannerHTML(){
  const p=seasonPick(); if(!p) return "";
  const s=SEASONS[p.t.occ], today=seasonToday(), i = today<p.w.day ? 0 : today===p.w.day ? 1 : 2;
  return `<section class="season" aria-labelledby="seasonT">${sceneMini(p.t.theme)}
      <div class="season-body"><p class="season-t" id="seasonT">${esc(Tx(s.ban[i]))} <span aria-hidden="true">${s.em}</span></p>
      <button type="button" class="btn" data-season="${p.t.id}" aria-label="${Tx("Créer mon invitation : {modele}", {modele:esc(Tx(p.t.label))})}">${Tx("Créer mon invitation")}</button></div>
    </section>`;
}

/* ---------- Les 4 écrans ---------- */
function screenHTML(){
  switch(S.step){
  case 1: {
    const cats=HOME_CATS.map(c=>c.cat); // une catégorie toujours ouverte (Amour par défaut) ; « Partir de zéro » dans chacune
    if(!cats.includes(S.tplCat)) S.tplCat="Amour";
    const list=catTemplates(S.tplCat, S.tpl);
    return `
    <h2 tabindex="-1">${Tx("Choisis un modèle")}</h2>
    <p class="lead">${Tx("Il règle l'occasion, les couleurs, la question et le message. Tu pourras tout changer.")}</p>
    <div class="chips" role="group" aria-label="${Tx("Catégorie")}" style="margin-bottom:16px">${cats.map(c=>`<button type="button" class="chip" data-cat="${c}" aria-pressed="${S.tplCat===c}">${Tx(c)}</button>`).join("")}</div>
    <div class="tpls">${list.map(t=>`<button type="button" class="tpl" data-tpl="${t.id}" aria-pressed="${S.tpl===t.id}">${sceneMini(t.theme)}
        <span class="tpl-row"><span class="ico" aria-hidden="true">${t.em}</span>
        <span>${SEASONS[t.occ] ? `<span class="tpl-tag">${Tx("De saison")}</span>` : ""}<b>${esc(Tx(t.label))}</b><span class="tq">${Tx("« {texte} »", {texte:esc(Tx(t.q))})}</span><small>${esc(themeName(t.theme))} · ${esc(noLabel(t.no))}</small></span></span></button>`).join("")}
      <button type="button" class="tpl" data-tpl="zero" aria-pressed="${S.tpl==="zero"}">${sceneMini("base")}
        <span class="tpl-row"><span class="ico" aria-hidden="true">✏️</span>
        <span><b>${Tx("Partir de zéro")}</b><small>${Tx("Tu choisis tout toi-même")}</small></span></span></button>
    </div>`;
  }
  case 2: return `
    <h2 tabindex="-1">${Tx("Qui invite qui ?")}</h2>
    <div class="seg" role="group" aria-label="${Tx("Pour combien de personnes ?")}">
      <button type="button" data-groupe="0" aria-pressed="${!S.groupe}">${Tx("Une personne")}</button>
      <button type="button" data-groupe="1" aria-pressed="${S.groupe}">${Tx("Plusieurs personnes")}</button>
    </div>
    <p class="lead">${S.groupe ? Tx("Un seul lien pour tout le groupe : chaque personne répondra avec son prénom.") : Tx("Un prénom ou un surnom, celui que vous utilisez entre vous.")}</p>
    <div class="row2">
      ${S.groupe
        ? `<label class="field"><span>${Tx("Pour qui ?")}</span><input class="input" id="to" maxlength="30" placeholder="${Tx("Ex. La bande")}" value="${esc(S.to)}" autocomplete="off"></label>`
        : `<label class="field"><span>${Tx("Son prénom")}</span><input class="input" id="to" maxlength="30" placeholder="${Tx("Ex. Loulou")}" value="${esc(S.to)}" autocomplete="off"></label>`}
      <label class="field"><span>${Tx("Ton prénom")}</span><input class="input" id="from" maxlength="30" placeholder="${Tx("Ex. Keke")}" value="${esc(S.from)}" autocomplete="off"></label>
    </div>`;
  case 3: return `
    <h2 tabindex="-1">${Tx("Quand et où ?")}</h2>
    <p class="lead">${S.mode==="prog" ? Tx("Le jour et l'heure de début.") : Tx("Le jour, l'heure et ce qui est prévu.")}</p>
    ${whenHTML()}
    ${S.mode==="prog"
      ? advNote(S.steps.length>1 ? Tx("Un programme en {n} étapes est prévu.", {n:S.steps.length}) : Tx("Un programme en {n} étape est prévu.", {n:S.steps.length}), "plan")
      : visBlock("act",Tx("Ce qui est prévu"),Tx("Ex. Dîner au restaurant, cinéma…"),S.act,false) + visBlock("lieu",Tx("Le lieu"),Tx("Ex. Le Petit Bistrot, 12 rue de Charonne, Paris"),S.lieu,false)}
    <p class="hint">${Tx("Programme en étapes, révélation programmée ou détails : dans « Personnaliser davantage », à l'étape suivante.")}</p>`;
  case 4: return `
    <h2 tabindex="-1">${Tx("Voilà ce que {pour} va recevoir", {pour:esc(S.to)})}</h2>
    <p class="lead">${Tx("Vérifie, teste, puis crée ton lien.")}</p>
    ${previewHTML()}
    <ul class="recap edit">
      ${recapRow(Tx("De / pour"), `${esc(S.from)} → ${esc(S.to)}`, 'data-edit="2"')}
      ${recapRow(Tx("Quand"), whenRecap(), 'data-edit="3"')}
      ${S.mode==="one"
        ? recapRow(Tx("Prévu"), itemRecap(S.act), S.act.v==="r" ? 'data-goto="plan"' : 'data-edit="3"')
          + recapRow(Tx("Lieu"), S.lieu.v==="v"&&!S.lieu.x ? `<em>${Tx("Non précisé")}</em>` : itemRecap(S.lieu), S.lieu.v==="r" ? 'data-goto="plan"' : 'data-edit="3"')
        : recapRow(Tx("Programme"), recapPlan(), 'data-goto="plan"')}
      ${recapRow(Tx("Occasion"), esc(occLabel()), 'data-goto="occ"')}
      ${recapRow(Tx("Question"), esc(S.q), 'data-goto="words"')}
      ${recapRow(Tx("Message"), S.msg ? esc(S.msg)+(S.hidden?` <em>${Tx("(caché jusqu'au Oui)")}</em>`:"") : `<em>${Tx("Aucun")}</em>`, 'data-goto="words"')}
      ${INTRO_OCC[S.occ] ? recapRow(Tx("Introduction"), introCode() ? introRecap(introCode()) : `<em>${Tx("Aucune")}</em>`, 'data-goto="words"') : ""}
      ${recapRow(Tx("Style"), styleRecap(), 'data-goto="style"')}
      ${own(MC_FAMILLES, S.occ) ? recapRow(Tx("Chatons"), S.chatons ? Tx("Lilas et Praline accompagnent l'invitation") : `<em>${Tx("Sans chatons")}</em>`, 'data-goto="style"') : ""}
      ${recapRow(Tx("Le Non"), Tx("{mode} · ton {ton}", {mode:esc(Tx(NO_MODES.find(m=>m.id===S.no).t)), ton:esc(noTone(S.tone).t.toLowerCase())}), 'data-goto="no"')}
      ${S.groupe ? recapRow(Tx("Réponses"), Tx("Chaque personne répond depuis le lien"), 'data-edit="2"')
        : recapRow(Tx("Réponse via"), esc(CHANNELS.find(c=>c.id===S.ch).t)+(S.chId?" ("+esc(S.chId)+")":""), 'data-goto="reply"')
}
    </ul>
    <details class="more" id="more" ${S.moreOpen?"open":""}>
      <summary>${Tx("Personnaliser davantage")}</summary>
      ${section("occ","L'occasion",secOcc())}
      ${section("words",Tx("Les mots"),secWords())}
      ${section("style",Tx("Le style"),secStyle())}
      ${section("plan",Tx("Le programme"),secPlan())}
      ${section("no",Tx("Le Non"),secNo())}
      ${section("reply",Tx("La réponse"),secReply())}
    </details>
    ${notifHTML()}
    <div class="btns" style="margin-top:18px">
      <button type="button" class="btn" id="preview">${Tx("Tester l'invitation")}</button>
      <button type="button" class="btn primary ${S.link?"hidden":""}" id="make">${Tx("Créer mon lien")}</button>
    </div>
    ${readyHTML()}`;
  }
}
/* Notifications de réponse : case décochée par défaut (une demande d'autorisation non sollicitée est souvent refusée,
   et un refus bloque le site durablement), mais déjà cochée si l'autorisation a été accordée auparavant */
function notifHTML(){
  const st=notifSupport();
  if(S.groupe){
    if(S.notif===undefined) S.notif = st==="ok" && Notification.permission==="granted";
    const note = st==="ios" ? Tx("Sur iPhone, ajoute d'abord Ose Demander à ton écran d'accueil (bouton Partager, puis « Sur l'écran d'accueil »), puis crée ton invitation depuis l'appli.")
      : st==="refuse" ? Tx("Les notifications sont bloquées pour ce site. Autorise-les dans les réglages de ton navigateur pour utiliser cette option.")
      : st==="non" || st==="integre" ? Tx("Ce navigateur ne permet pas les notifications : ouvre « Mes invitations » pour voir les réponses.")
      : Tx("Au plus une notification toutes les 15 minutes, avec le nombre de nouvelles réponses. La question reste sur cet appareil.");
    return `<div class="notif-opt ${S.link?"hidden":""}">
      <label class="check"><input type="checkbox" id="notifMe" ${st==="ok"&&S.notif?"checked":""} ${st==="ok"?"":"disabled"}><span>${Tx("🔔 Me prévenir des nouvelles réponses")}</span></label>
      <p class="hint" id="notifNote">${note}</p>
    </div>`;
  }
  if(S.notif===undefined) S.notif = st==="ok" && Notification.permission==="granted";
  const to=esc(S.to||Tx("la personne invitée"));
  const note = st==="ios" ? Tx("Sur iPhone, ajoute d'abord Ose Demander à ton écran d'accueil (bouton Partager, puis « Sur l'écran d'accueil »), puis crée ton invitation depuis l'appli.")
    : st==="refuse" ? Tx("Les notifications sont bloquées pour ce site. Autorise-les dans les réglages de ton navigateur pour utiliser cette option.")
    : st==="non" ? Tx("Ce navigateur ne permet pas les notifications : la réponse t'arrivera par message, comme d'habitude.")
    : Notification.permission==="granted" ? Tx("Une seule notification, si {pour} choisit de te prévenir : sa réponse et le créneau, rien d'autre.", {pour:to})
    : Tx("Ton navigateur te demandera l'autorisation. Une seule notification, si {pour} choisit de te prévenir : sa réponse et le créneau, rien d'autre.", {pour:to});
  return `<div class="notif-opt ${S.link?"hidden":""}">
      <label class="check"><input type="checkbox" id="notifMe" ${st==="ok"&&S.notif?"checked":""} ${st==="ok"?"":"disabled"}><span>${Tx("🔔 Me prévenir dès que {pour} répond", {pour:to})}</span></label>
      <p class="hint" id="notifNote">${note}</p>
    </div>`;
}
const whenList = () => S.choose ? S.slots.filter(s=>s.d&&s.t).map(s=>[s.d,s.t]) : [[S.date,S.time]];
/* Invitation de groupe : le lien invités (à partager) et, à part, le lien organisateur (à garder pour soi) */
function readyGroupeHTML(share){
  return `<div id="result" class="ready ${S.link?"":"hidden"}">
      <h3 class="ready-title" tabindex="-1">${Tx("Ton lien est prêt 💌")}</h3>
      <p class="ready-lead">${share ? Tx("Partage-le dans ton groupe : chaque personne pourra répondre, avec le message «&nbsp;{message}&nbsp;».", {message:esc(shareText())}) : Tx("Partage-le dans ton groupe : chaque personne pourra répondre.")}</p>
      <div class="ready-btns">
        ${share ? `<button type="button" class="btn primary" id="share">${Tx("Partager le lien")}</button>
        <button type="button" class="btn" id="copy">${Tx("Copier le lien")}</button>`
        : `<button type="button" class="btn primary" id="copy">${Tx("Copier le lien")}</button>`}
        <button type="button" class="btn" id="imgOpen">${Tx("Partager en image")}</button>
      </div>
      <div class="linkbox one" id="linkbox">${esc(S.link)}</div>
      <button type="button" class="linkbtn" id="showLink" aria-expanded="false" aria-controls="linkbox">${Tx("Afficher le lien en entier")}</button>
      <p class="hint" id="shortNote"></p>
      <p class="hint" id="notifDone"></p>
      <div class="orga-box">
        <h4>${Tx("Ton lien organisateur")}</h4>
        <p class="orga-warn">${Tx("🔑 Garde ce lien pour toi : il permet de lire les réponses.")}</p>
        <div class="ready-btns">
          <button type="button" class="btn" id="orgaCopy">${Tx("Copier mon lien organisateur")}</button>
          ${share ? `<button type="button" class="btn" id="orgaShare">${Tx("M'envoyer ce lien")}</button>` : ""}
        </div>
        <p class="hint">${Tx("Il est aussi gardé dans « Mes invitations », sur cet appareil. Avec lui, tu retrouves les réponses sur un autre appareil.")}</p>
      </div>
      <p class="hint" id="savedNote"></p>
      <p class="hint">${Tx("Toute personne qui a le lien du groupe peut lire l'invitation et y répondre.")}</p>
    </div>`;
}
/* Le lien est prêt : une seule action principale (Partager si le téléphone le permet, sinon Copier),
   le message qui part avec le lien, et l'adresse repliée sur une ligne (elle est longue et intimidante) */
const shareText = () => S.groupe ? Tx("{pour}, j'ai une question pour vous 💌", {pour:S.to}) : Tx("{pour}, j'ai une question pour toi 💌", {pour:S.to});
function readyHTML(){
  const share=!!navigator.share;
  if(S.groupe) return readyGroupeHTML(share);
  return `<div id="result" class="ready ${S.link?"":"hidden"}">
      <h3 class="ready-title" tabindex="-1">${Tx("Ton lien est prêt 💌")}</h3>
      <p class="ready-lead">${share
        ? Tx("Envoie-le à {pour} : il partira avec le message « {message} ».", {pour:esc(S.to), message:esc(shareText())})
        : Tx("Copie-le, puis colle-le dans ta conversation avec {pour}.", {pour:esc(S.to)})}</p>
      <div class="ready-btns">
        ${share ? `<button type="button" class="btn primary" id="share">${Tx("Partager le lien")}</button>
        <button type="button" class="btn" id="copy">${Tx("Copier le lien")}</button>`
        : `<button type="button" class="btn primary" id="copy">${Tx("Copier le lien")}</button>`}
        <button type="button" class="btn" id="imgOpen">${Tx("Partager en image")}</button>
      </div>
      <div class="linkbox one" id="linkbox">${esc(S.link)}</div>
      <button type="button" class="linkbtn" id="showLink" aria-expanded="false" aria-controls="linkbox">${Tx("Afficher le lien en entier")}</button>
      <p class="hint" id="shortNote"></p>
      <p class="hint" id="notifDone"></p>
      <p class="hint" id="savedNote"></p>
      <p class="hint">${Tx("Toute personne qui a ce lien peut lire l'invitation : ne le partage qu'avec la bonne personne.")}</p>
    </div>`;
}
const themeName = id => Tx((THEMES.find(t=>t.id===id)||THEMES[0]).name);
const noLabel = id => Tx("le Non {mode}", {mode:Tx(NO_MODES.find(m=>m.id===id).t).replace(/^(Il|It) /,"")});
function advNote(text, sec){ return `<div class="adv"><span>${esc(text)}</span><button type="button" class="linkbtn" data-goto="${sec}">${Tx("Modifier")}</button></div>`; }
function recapRow(label, value, attr){
  return `<li><div><b>${label}</b><span>${value}</span></div><button type="button" class="linkbtn" ${attr} aria-label="${Tx("Modifier : {quoi}", {quoi:label})}">${Tx("Modifier")}</button></li>`;
}
function section(key, title, body){
  return `<details class="sec" name="perso" data-sec="${key}" ${S.open.has(key)?"open":""}><summary>${title}</summary>
    <div class="sec-body">${S.errSec===key ? `<p class="error" role="alert">${esc(S.err)}</p>` : ""}${body}</div></details>`;
}

/* ---------- Aperçu (statique, mis à jour pendant la saisie) ---------- */
function previewHTML(){
  const occ=occLabel(), initial=(S.from||"?").trim().charAt(0).toUpperCase();
  return `<div class="preview" aria-label="${Tx("Aperçu de l'invitation")}">
    <p class="pv-env">${sealHTML(S.occ, S.em, initial)}${Tx("Sur l'enveloppe")}</p>
    <div class="pv-stage${S.chatons && own(MC_FAMILLES, S.occ) ? " mc-on" : ""}">${sceneWallCopy(S.theme)}${sceneSignHTML(S.theme, REDUCED ? "0" : S.anim)}
    <div class="ticket">
      <div class="stub"><div>${Tx("De")}<b>${esc(S.from)}</b></div><div style="text-align:right">${Tx("Pour")}<b>${esc(S.to)}</b></div></div>
      <div class="perf" aria-hidden="true"></div>
      <div class="main">
        ${occ?`<p class="occ">${esc(occ)}</p>`:""}
        <p class="question" id="pvQ">${esc(S.q)}</p>
        <p class="handnote" id="pvMsg" ${S.msg&&!S.hidden?"":"hidden"}>${esc(S.msg)}</p>
        <p class="hint" id="pvHidden" ${S.msg&&S.hidden?"":"hidden"}>${Tx("🔒 Message caché jusqu'au Oui")}</p>
        <div class="answer" aria-hidden="true"><span class="yes">${Tx("Oui")}</span><span class="no">${Tx("Non")}</span></div>
        <p class="sign" id="pvSign" ${S.sg?"":"hidden"}>${esc(S.sg)}</p>
      </div>
    </div>
    </div>
  </div>`;
}
function whenRecap(){
  return S.choose ? S.slots.filter(s=>s.d&&s.t).map(s=>esc(Tx("{date} à {heure}", {date:frDate(s.d), heure:frTime(s.t)}))).join("<br>")+`<br><em>${Tx("Au choix")}</em>`
    : esc(Tx("{date} à {heure}", {date:frDate(S.date), heure:frTime(S.time)}));
}
function styleRecap(){
  const a=ACCENTS.find(x=>x.id===S.ac);
  return [themeName(S.theme), a ? Tx("accent {nom}", {nom:Tx(a.name)}) : "", Tx("enveloppe {cachet}", {cachet:S.em||Tx("avec l'initiale")}),
    S.sg ? Tx("signé « {signature} »", {signature:S.sg}) : "", {n:"",d:Tx("animations discrètes"),"0":Tx("sans animation")}[S.anim], S.snd ? "" : Tx("sans son")].filter(Boolean).map(esc).join(" · ");
}

/* ---------- Sections de « Personnaliser davantage » ---------- */
function dateTimeHTML(){
  return `<label class="field"><span>${Tx("Date")}</span><input class="input" type="date" id="date" min="${todayISO()}" value="${esc(S.date)}"></label>
    <div class="field"><span>${Tx("Heure")}</span>
      <div class="chips">${HOURS.map(h=>`<button type="button" class="chip" data-hour="${h}" aria-pressed="${S.time===h}">${frTime(h)}</button>`).join("")}</div>
    </div>
    <label class="field"><span>${Tx("Ou une heure précise")}</span><input class="input" type="time" id="time" value="${esc(S.time)}" style="max-width:180px"></label>`;
}
/* Écran « Quand et où » : une date et une heure, ou 2 à 3 créneaux au choix */
function whenHTML(){
  if(S.groupe) S.choose=false; // invitation de groupe : un seul créneau
  return `${S.groupe ? "" : `<label class="check"><input type="checkbox" id="choose" ${S.choose?"checked":""}><span>${Tx("Lui laisser choisir parmi plusieurs créneaux")}</span></label>`}
    ${!S.choose ? dateTimeHTML() : `
      <p class="hint" style="margin:0 0 12px">${Tx("Propose 2 ou 3 créneaux : le choix se fera après le Oui.")}</p>
      ${S.slots.map((sl,i)=>`<div class="slot-box" data-slot="${i}">
        <header>${Tx("Créneau {n}", {n:i+1})}${i>=2 ? `<button type="button" class="linkbtn" data-delslot="${i}">${Tx("Retirer")}</button>` : ""}</header>
        <div class="row2">
          <label class="field"><span>${Tx("Date")}</span><input class="input" type="date" data-sl="d" min="${todayISO()}" value="${esc(sl.d)}"></label>
          <label class="field"><span>${Tx("Heure")}</span><input class="input" type="time" data-sl="t" value="${esc(sl.t)}"></label>
        </div>
      </div>`).join("")}
      ${S.slots.length<3 ? `<button type="button" class="btn" id="addSlot" style="width:100%;margin-bottom:16px">${Tx("Ajouter un 3ᵉ créneau")}</button>` : ""}`}`;
}
function visBlock(key, label, ph, it, reveal=true){
  if(!reveal && it.v==="r")
    return advNote(Tx("{quoi} : révélé le {quand}.", {quoi:label, quand:(it.at||"").replace("T"," "+Tx("à")+" ")}), "plan");
  return `<div class="vis-box" data-vis="${key}">
    <div class="field"><span>${label}</span>
      <div class="seg" role="group" aria-label="${Tx("Visibilité : {quoi}", {quoi:label})}">
        <button type="button" data-v="v" aria-pressed="${it.v==="v"}">${Tx("Visible")}</button>
        <button type="button" data-v="s" aria-pressed="${it.v==="s"}">${Tx("Surprise")}</button>
        ${reveal ? `<button type="button" data-v="r" aria-pressed="${it.v==="r"}">${Tx("Révélé plus tard")}</button>` : ""}
      </div>
      <p class="vis-note">${it.v==="v" ? Tx("Affiché dès le Oui.") : it.v==="s" ? Tx("Jamais affiché ni inclus dans le lien. Tu peux donner un indice.") : Tx("Caché, puis révélé automatiquement à l'heure que tu choisis.")}</p>
      ${it.v==="r" ? `<p class="vis-note">${Tx("Le contenu est dans le lien, caché pour qu'on ne le voie pas par accident. Pour un secret absolu, choisis « Surprise » : rien n'est alors dans le lien.")}</p>` : ""}
    </div>
    ${it.v!=="s" ? `<label class="field"><span class="sr">${label}</span><input class="input" data-k="x" maxlength="120" placeholder="${ph}" value="${esc(it.x)}"></label>` : ""}
    ${it.v!=="v" ? `<label class="field"><span>${Tx("Indice")} <em>${Tx("(facultatif)")}</em></span><input class="input" data-k="h" maxlength="100" placeholder="${Tx("Ex. Prévois des baskets")}" value="${esc(it.h)}"></label>` : ""}
    ${it.v==="r" ? `<label class="field"><span>${Tx("Révéler le")}</span><input class="input" type="datetime-local" data-k="at" value="${esc(it.at)}"></label>` : ""}
  </div>`;
}
function secPlan(){
  return `<div class="seg" role="group" aria-label="${Tx("Type de plan")}">
      <button type="button" data-mode="one" aria-pressed="${S.mode==="one"}">${Tx("Une activité")}</button>
      <button type="button" data-mode="prog" aria-pressed="${S.mode==="prog"}">${Tx("Un programme (plusieurs étapes)")}</button>
    </div>
    ${S.mode==="one" ? `
      ${visBlock("act",Tx("Ce qui est prévu"),Tx("Ex. Escape game, dîner, cinéma…"),S.act)}
      ${visBlock("lieu",Tx("Le lieu"),Tx("Ex. Le Petit Bistrot, 12 rue de Charonne, Paris"),S.lieu)}
      <label class="field"><span>${Tx("Détails")} <em>${Tx("(facultatif)")}</em></span><textarea class="input" id="details" maxlength="200" placeholder="${Tx("Ex. Tenue chic, je réserve la table")}">${esc(S.details)}</textarea></label>
    ` : `
      ${S.steps.map((st,i)=>`
      <div class="prog-step" data-step="${i}">
        <header>${Tx("Étape {n}", {n:i+1})}${S.steps.length>1?`<button type="button" class="linkbtn" data-del="${i}">${Tx("Retirer")}</button>`:""}</header>
        <div class="row2">
          <label class="field"><span>${Tx("Vers quelle heure")}</span><input class="input" data-s="h" maxlength="20" placeholder="${Tx("Ex. 11 h, midi")}" value="${esc(st.h)}"></label>
          <div class="field"><span>${Tx("Visibilité")}</span>
            <div class="seg" role="group" aria-label="${Tx("Visibilité de l'étape {n}", {n:i+1})}">
              <button type="button" data-sv="v" aria-pressed="${st.v==="v"}">${Tx("Visible")}</button>
              <button type="button" data-sv="s" aria-pressed="${st.v==="s"}">${Tx("Surprise")}</button>
              <button type="button" data-sv="r" aria-pressed="${st.v==="r"}">${Tx("Plus tard")}</button>
            </div></div>
        </div>
        ${st.v!=="s" ? `<label class="field"><span>${Tx("Activité")}</span><input class="input" data-s="a" maxlength="80" placeholder="${Tx("Ex. Brunch")}" value="${esc(st.a)}"></label>
        <label class="field"><span>${Tx("Lieu")} <em>${Tx("(facultatif)")}</em></span><input class="input" data-s="l" maxlength="120" placeholder="${Tx("Ex. Café Oberkampf, Paris")}" value="${esc(st.l)}"></label>` : ""}
        ${st.v!=="v" ? `<label class="field"><span>${Tx("Indice")} <em>${Tx("(facultatif)")}</em></span><input class="input" data-s="hint" maxlength="100" placeholder="${Tx("Ex. Prépare ton cerveau")}" value="${esc(st.hint)}"></label>` : ""}
        ${st.v==="r" ? `<label class="field"><span>${Tx("Révéler le")}</span><input class="input" type="datetime-local" data-s="at" value="${esc(st.at)}"></label>
        <p class="vis-note">${Tx("Le contenu est dans le lien, caché pour qu'on ne le voie pas par accident. Pour un secret absolu, choisis « Surprise » : rien n'est alors dans le lien.")}</p>` : ""}
      </div>`).join("")}
      ${S.steps.length<6 ? `<button type="button" class="btn" id="addStep" style="width:100%;margin-bottom:18px">${Tx("Ajouter une étape")}</button>` : `<p class="hint">${Tx("6 étapes maximum, pour que le lien reste partageable.")}</p>`}
      <p class="group-title">${Tx("Infos pour la journée")} <em style="font-weight:400;color:var(--muted)">${Tx("(facultatif)")}</em></p>
      <div class="row2">
        <label class="field"><span>${Tx("Fin vers")}</span><input class="input" type="time" id="end" value="${esc(S.end)}"></label>
        <label class="field"><span>${Tx("Point de départ")}</span><input class="input" id="meet" maxlength="100" placeholder="${Tx("Ex. Je passe te chercher")}" value="${esc(S.meet)}"></label>
      </div>
      <label class="field"><span>${Tx("À prévoir")}</span><input class="input" id="bring" maxlength="100" placeholder="${Tx("Ex. Tenue confortable, maillot de bain")}" value="${esc(S.bring)}"></label>
    `}`;
}
function secOcc(){
  return `${OCCASIONS.map(g=>`<p class="group-title">${Tx(g.cat)}</p><div class="chips">${g.items.filter(o=>!o.hide && ((!o.old && seasonOpen(o.id))||S.occ===o.id)).map(o=>`<button type="button" class="chip" data-occ="${o.id}" aria-pressed="${S.occ===o.id}">${Tx(o.label)}</button>`).join("")}</div>`).join("")}
    ${S.occ==="libre" ? `<label class="field" style="margin-top:14px"><span>${Tx("Laquelle ?")}</span><input class="input" id="occFree" maxlength="40" placeholder="${Tx("Ex. Ma pendaison de crémaillère")}" value="${esc(S.occFree)}"></label>` : ""}`;
}
function secWords(){
  const o=OCC[S.occ]; const cat=o?o.cat:"Autre";
  if(!S.qEdited) S.q = o ? Tx(o.q) : Tx("Tu dis oui ?");
  return `<label class="field"><span>${Tx("La question")}</span><input class="input" id="q" maxlength="80" value="${esc(S.q)}"></label>
    <label class="field"><span>${Tx("Ton message")} <em>${Tx("(facultatif)")}</em></span><textarea class="input" id="msg" maxlength="300" placeholder="${Tx("Écris un petit mot…")}">${esc(S.msg)}</textarea><div class="counter" id="cnt">${S.msg.length} / 300</div></label>
    <p class="group-title">${Tx("Besoin d'inspiration ?")}</p>
    <div class="chips" style="margin-bottom:16px">${MSG_SUGG[cat].map((m,i)=>`<button type="button" class="chip" data-sugg="${i}">${esc(Tx(m))}</button>`).join("")}</div>
    <label class="check"><input type="checkbox" id="hidden" ${S.hidden?"checked":""}><span>${Tx("Garder le message caché jusqu'au Oui")}</span></label>
    ${INTRO_OCC[S.occ] ? `<p class="group-title">${Tx("Introduction")}</p>
    <label class="check"><input type="checkbox" id="intro" ${S.intro?"checked":""}><span>${Tx("Montrer deux cartes avant la question")}</span></label>
    <p class="hint">${Tx("{cartes}. Elles peuvent toujours être passées.", {cartes:introRecap(INTRO_OCC[S.occ])})}</p>` : ""}`;
}
/* Introduction choisie : le code de l'occasion si elle est activée, sinon 0 (directement la question) */
const introCode = () => (S.intro && INTRO_OCC[S.occ]) || 0;
const introRecap = c => LINK_INTRO[c].map(t=>Tx("« {texte} »", {texte:esc(Tx(t).replace("{pour}", S.to||"…"))})).join(Tx(" puis "));
function secStyle(){
  const th=THEMES.find(t=>t.id===S.theme)||THEMES[0], initial=(S.from||"?").trim().charAt(0).toUpperCase();
  return `<p class="group-title">${Tx("Thème")}</p>
    <div class="swatches">${THEMES.filter(t=>!t.season||seasonOpen(t.season)||S.theme===t.id).map(t=>`<button type="button" class="swatch" data-th="${t.id}" aria-pressed="${S.theme===t.id}" title="${Tx(t.name)}" aria-label="${Tx("Thème {nom}", {nom:Tx(t.name)})}" style="background:linear-gradient(135deg,${t.c} 55%,${t.a} 55%)"></button>`).join("")}</div>
    <p class="group-title">${Tx("Couleur d'accent")}</p>
    <div class="swatches">
      <button type="button" class="swatch acc" data-ac="" aria-pressed="${!S.ac}" title="${Tx("Celle du thème")}" aria-label="${Tx("Couleur du thème")}" style="background:${th.a}"></button>
      ${ACCENTS.map(a=>{ const ok=accentOk(S.theme,a.id);
        return `<button type="button" class="swatch acc" data-ac="${a.id}" aria-pressed="${S.ac===a.id}" title="${ok ? Tx(a.name) : Tx("{nom} : peu lisible avec ce thème", {nom:Tx(a.name)})}" aria-label="${Tx("Accent {nom}", {nom:Tx(a.name)})}" style="background:${a.c}" ${ok?"":"disabled"}></button>`; }).join("")}
    </div>
    <p class="hint">${Tx("Les couleurs grisées seraient peu lisibles avec ce thème.")}</p>
    <p class="group-title">${Tx("Sur l'enveloppe")}</p>
    <div class="chips">
      <button type="button" class="chip" data-em="" aria-pressed="${!S.em}">${Tx("L'initiale ({lettre})", {lettre:esc(initial)})}</button>
      ${EMOJIS.filter(e=>emojiOpen(e)||S.em===e).map(e=>`<button type="button" class="chip emo" data-em="${e}" aria-pressed="${S.em===e}" aria-label="${Tx("Emoji {emoji}", {emoji:e})}">${e}</button>`).join("")}
    </div>
    <label class="field" style="margin-top:16px"><span>${Tx("Signature manuscrite")} <em>${Tx("(facultatif)")}</em></span><input class="input" id="sg" maxlength="30" placeholder="${Tx("Ex. Ton Keke")}" value="${esc(S.sg)}"></label>
    <p class="group-title">${Tx("Animations")}</p>
    <div class="seg" role="group" aria-label="${Tx("Animations")}">
      <button type="button" data-anim="n" aria-pressed="${S.anim==="n"}">${Tx("Normales")}</button>
      <button type="button" data-anim="d" aria-pressed="${S.anim==="d"}">${Tx("Discrètes")}</button>
      <button type="button" data-anim="0" aria-pressed="${S.anim==="0"}">${Tx("Aucune")}</button>
    </div>
    <p class="hint">${Tx("Le décor bouge en fond, et explose au moment du Oui. Choisis « Aucune » pour une invitation sobre.")}</p>
    <label class="check" style="margin-top:14px"><input type="checkbox" id="sndInv" ${S.snd?"checked":""}><span>${Tx("Sons dans l'invitation")}</span></label>
    ${own(MC_FAMILLES, S.occ) ? `<label class="check" style="margin-top:14px"><input type="checkbox" id="mcInv" ${S.chatons?"checked":""}><span>${Tx("Afficher les chatons")}</span></label>` : ""}`;
}
function secNo(){
  const t=noTone(S.tone);
  const ex = S.no==="supplie" ? t.beg.slice(0,3) : S.no==="transforme" ? [t.turn] : S.no==="retrecit" ? [t.lines[0], t.small] : t.lines.slice(0,3);
  return `<div class="cards">${NO_MODES.map(m=>`<button type="button" class="optcard" data-no="${m.id}" aria-pressed="${S.no===m.id}"><b>${Tx(m.t)}</b><span>${Tx(m.d)}</span></button>`).join("")}</div>
    <p class="group-title">${Tx("Le ton des messages")}</p>
    <div class="chips" role="group" aria-label="${Tx("Ton des messages")}">${NO_TONES.map(x=>`<button type="button" class="chip" data-tone="${x.id}" aria-pressed="${S.tone===x.id}">${Tx(x.t)}</button>`).join("")}</div>
    <p class="hint">${Tx("Par exemple : {exemples}", {exemples:ex.map(e=>Tx("« {texte} »", {texte:esc(e)})).join(" · ")})}</p>
    <p class="hint">${Tx("Quel que soit le mode, un lien discret permet toujours de répondre non pour de vrai.")}</p>`;
}
function secReply(){
  if(S.groupe) return `<p class="hint">${Tx("Chaque personne répond depuis le lien, avec son prénom. Les réponses ne se lisent qu'avec ton lien organisateur.")}</p>`;
  const ch=CHANNELS.find(c=>c.id===S.ch), tel=S.ch==="wa"||S.ch==="sms";
  return `<div class="field"><span>${Tx("Comment veux-tu recevoir la réponse ?")}</span>
      <div class="chips">${CHANNELS.map(c=>`<button type="button" class="chip" data-ch="${c.id}" aria-pressed="${S.ch===c.id}">${Tx(c.t)}</button>`).join("")}</div>
      <p class="hint">${S.ch==="any" ? Tx("L'appli sera choisie au moment de répondre.") : tel ? Tx("Le message s'ouvrira déjà écrit, il n'y aura plus qu'à l'envoyer.") : Tx("Cette appli ne permet pas de pré-écrire le message : la réponse sera copiée, il suffira de la coller.")}</p>
    </div>
    ${ch.need ? `<label class="field"><span>${tel?Tx("Ton numéro"):Tx("Ton nom d'utilisateur")}</span><input class="input" id="chId" maxlength="40" placeholder="${Tx(ch.ph)}" value="${esc(S.chId)}" ${tel?'inputmode="tel"':''}></label>
    <p class="hint">${Tx("Il sera inclus dans le lien, visible seulement par les personnes qui l'ont.")}</p>` : ""}`;
}
function occLabel(){ if(S.occ==="libre") return S.occFree || Tx("Autre"); return Tx(OCC[S.occ]?.label || ""); }
function itemRecap(it){ return it.v==="s" ? (it.h ? Tx("Surprise (indice : {indice})", {indice:esc(it.h)}) : Tx("Surprise")) : it.v==="r" ? `${esc(it.x)} <em>${Tx("(révélé le {quand})", {quand:esc(it.at.replace("T"," "+Tx("à")+" "))})}</em>` : esc(it.x); }
function recapPlan(){
  return S.steps.map(st=>`${esc(st.h||"?")} : ${st.v==="s"?Tx("Surprise"):esc(st.a)}${st.v==="r"?` <em>${Tx("(révélé plus tard)")}</em>`:""}`).join("<br>");
}

/* ---------- Lecture et vérification ---------- */
/* Lit tous les champs présents à l'écran (quel que soit l'écran) */
function readAll(){
  const v=id=>{ const e=$("#"+id); return e ? e.value.trim() : undefined; };
  if($("#to")){ S.to=v("to"); S.from=v("from"); }
  if($("#occFree")) S.occFree=v("occFree");
  ["act","lieu"].forEach(k=>{ const box=$(`[data-vis="${k}"]`); if(box) $$("[data-k]",box).forEach(inp=>S[k][inp.dataset.k]=inp.value.trim()); });
  if($("#details")) S.details=v("details");
  $$(".prog-step").forEach(box=>{ const st=S.steps[+box.dataset.step]; $$("[data-s]",box).forEach(inp=>st[inp.dataset.s]=inp.value.trim()); });
  if($("#end")){ S.end=v("end"); S.meet=v("meet"); S.bring=v("bring"); }
  if($("#date")){ S.date=v("date"); const t=v("time"); if(t) S.time=t; }
  $$("[data-slot]").forEach(r=>{ const sl=S.slots[+r.dataset.slot]; $$("[data-sl]",r).forEach(i=>sl[i.dataset.sl]=i.value); });
  if($("#q")){ const q=v("q"); if(q!==S.q){ S.q=q; S.qEdited=true; } }
  if($("#msg")) S.msg=$("#msg").value.trim();
  if($("#hidden")) S.hidden=$("#hidden").checked;
  if($("#mcInv")) S.chatons=$("#mcInv").checked;
  if($("#chId")) S.chId=v("chId");
  if($("#sg")) S.sg=v("sg");
  if($("#sndInv")) S.snd=$("#sndInv").checked;
  if($("#intro")) S.intro=$("#intro").checked;
}
/* Chaque vérification indique où corriger : un écran (nombre) ou une section de « Personnaliser davantage » */
const CHECKS = {
  who(){ if(!S.to||!S.from) return {m:Tx("Indique vos deux prénoms (ou surnoms)."), go:2}; },
  occ(){ if(!S.occ) return {m:Tx("Choisis une occasion."), go:"occ"}; },
  when(){
    const go=3;
    if(!S.choose){ if(!S.date) return {m:Tx("Choisis une date."),go}; if(S.date<todayISO()) return {m:Tx("Cette date est déjà passée."),go}; if(!S.time) return {m:Tx("Choisis une heure."),go}; }
    else {
      const half=S.slots.findIndex(s=>!!s.d!==!!s.t);
      if(half>=0) return {m:half>=2 ? Tx("Le créneau {n} est incomplet : indique la date et l'heure, ou retire-le.", {n:half+1}) : Tx("Le créneau {n} est incomplet : indique la date et l'heure.", {n:half+1}),go};
      const ok=S.slots.filter(s=>s.d&&s.t);
      if(ok.length<2) return {m:Tx("Propose au moins deux créneaux complets (date et heure)."),go};
      if(ok.some(s=>s.d<todayISO())) return {m:Tx("Un des créneaux est déjà passé."),go};
      if(new Set(ok.map(s=>s.d+" "+s.t)).size<ok.length) return {m:Tx("Deux créneaux sont identiques."),go};
    }
  },
  plan(){
    const now=new Date(), futureOk=at=>at && new Date(at)>now;
    if(S.mode==="one"){
      if(S.act.v!=="s" && !S.act.x) return {m:Tx("Décris ce qui est prévu, ou choisis « Surprise »."), go:S.act.v==="r"?"plan":3};
      for(const [k,m] of [["act",[Tx("Indique ce qui est prévu à révéler."), Tx("Choisis une date de révélation à venir pour ce qui est prévu.")]],
        ["lieu",[Tx("Indique le lieu à révéler."), Tx("Choisis une date de révélation à venir pour le lieu.")]]]){ const it=S[k];
        if(it.v==="r" && !it.x) return {m:m[0], go:"plan"};
        if(it.v==="r" && !futureOk(it.at)) return {m:m[1], go:"plan"}; }
    } else {
      for(const [i,st] of S.steps.entries()){
        if(st.v!=="s" && !st.a) return {m:Tx("Indique l'activité de l'étape {n}, ou choisis « Surprise ».", {n:i+1}), go:"plan"};
        if(st.v==="r" && !futureOk(st.at)) return {m:Tx("Choisis une date de révélation à venir pour l'étape {n}.", {n:i+1}), go:"plan"};
      }
    }
  },
  words(){ if(!S.q) return {m:Tx("Écris la question à poser."), go:"words"}; },
  reply(){ if(CHANNELS.find(c=>c.id===S.ch).need && !S.chId) return {m:Tx("Indique où recevoir la réponse."), go:"reply"};
    // En anglais, le numéro porte son indicatif (en français, un 0 du début vaut +33, comme toujours)
    if(LANG==="en" && (S.ch==="wa" || S.ch==="sms") && /^0/.test(S.chId.replace(/[^\d+]/g,""))) return {m:Tx("Ajoute l'indicatif du pays devant ton numéro (par exemple +44 ou +1), sans le 0 du début."), go:"reply"}; }
};
function checkScreen(n){
  const keys = n===2 ? ["who"] : n===3 ? ["when","plan"] : ["who","occ","when","plan","words","reply"];
  for(const k of keys){ const e=CHECKS[k](); if(e) return e; }
  return null;
}
function showErr(e){
  if(e.go===S.step){ const el=$("#err"); el.textContent=e.m; el.classList.remove("hidden"); el.scrollIntoView({block:"center"}); return; }
  S.err=e.m;
  if(typeof e.go==="number") go(e.go);
  else { S.errSec=e.go; openSection(e.go); }
}
function go(step, depuisHistorique){ if(!depuisHistorique) navAller(step); S.step=step; S.link=""; renderCreator(); window.scrollTo({top:0}); focusScreen(step==="home" ? ".hero h1" : ".panel h2"); Sound.step(); }
/* Historique de la création (voir NAV dans index.html) : une entrée par écran, dans l'ordre accueil, 1, 2, 3, 4.
   Avancer ajoute les écrans traversés ; reculer (bouton « Retour », « Modifier ») revient sur les entrées déjà là,
   pour que le retour du téléphone mène toujours à l'écran d'avant, exactement comme le bouton « Retour ». */
const RANG_ECRAN = s => s==="home" ? 0 : +s;
const navSur = e => RANG_ECRAN(e)>=2 && !S.tpl ? 1 : e; // formulaire vide (page rechargée) : le choix du modèle
function navAller(step){
  const st=navEtat(), cur = st && st.ecran!==undefined && st.ecran!=="lien" ? st.ecran : S.step, c = st && st.c || 0;
  const d=RANG_ECRAN(step)-RANG_ECRAN(cur);
  if(d>0){ for(let r=RANG_ECRAN(cur)+1, k=c+1; r<=RANG_ECRAN(step); r++, k++) navPousser({ecran:r, c:k}); return; }
  const pas=-d + (st && st.perso ? 1 : 0);
  if(d<0 && -d<=c && history.go) history.go(-pas); // les entrées existent : on y revient (l'écran est déjà affiché)
  else if(d<0 || (st && st.perso)) history.replaceState && history.replaceState({ose:1, ecran:step, c:Math.max(0, c+d)}, "", location.href);
}
/* Retour du téléphone dans la création : l'écran de l'entrée, ou « Personnaliser davantage » refermé */
function navEcran(st){
  if(location.hash || typeof S==="undefined") return;
  const e = navSur(st && st.ecran!==undefined && st.ecran!=="lien" ? st.ecran : "home"), more=!!(st && st.perso);
  if(e===S.step){ const m=$("#more"); if(m && m.open!==more){ S.moreOpen=more; m.open=more; } return; }
  S.moreOpen=more; go(e, true);
}
function openSection(key){
  S.step=4; S.moreOpen=true; S.open=new Set([key]); renderCreator();
  secDefiler($(`details[data-sec="${key}"]`));
}

/* « Personnaliser davantage » en accordéon : une seule section ouverte (name="perso" ; repli pour les navigateurs qui
   ignorent name : les autres sont refermées ici). Ouverte par la personne : défilement doux jusqu'à son titre. */
const secDefiler = d => d && requestAnimationFrame(()=>d.scrollIntoView({block:"start", behavior: REDUCED ? "auto" : "smooth"}));
function bindAccordeon(){
  let voulu="";
  $$("details[data-sec]").forEach(d=>{
    d.querySelector("summary").addEventListener("click",()=>{ voulu=d.dataset.sec; });
    d.addEventListener("toggle",()=>{
      if(!d.open){ S.open.delete(d.dataset.sec); return; }
      S.open=new Set([d.dataset.sec]);
      $$("details[data-sec]").forEach(o=>{ if(o!==d && o.open) o.open=false; });
      if(voulu===d.dataset.sec){ voulu=""; secDefiler(d); }
    });
  });
}
/* Accueil : le mini-billet vivant. Le Non s'esquive dans le billet (ton taquin), le Oui lance la création.
   Animations coupées (réglage ou « moins de mouvement ») : le Non ne bouge pas, seule la phrase change. */
function bindDemoTicket(){
  const yes=$("#demoYes"), no=$("#demoNo"), box=$("#demoAnswer"), tease=$("#demoTease");
  if(!yes) return;
  const still=()=>REDUCED || S.anim==="0", lines=noTone("taquin").lines;
  let n=0, last=0;
  const dodge=e=>{
    if(e) e.preventDefault();
    const now=Date.now(); if(now-last<250) return; last=now; // un seul effet par geste
    tease.textContent=lines[Math.min(n++,lines.length-1)]; Sound.no();
    if(still()) return;
    let r=no.getBoundingClientRect();
    if(!no.classList.contains("dodge")){ const b0=box.getBoundingClientRect(); no.style.left=(r.left-b0.left)+"px"; no.style.top=(r.top-b0.top)+"px"; no.classList.add("dodge"); box.classList.add("dodging"); no.offsetHeight; }
    // Mesures après la mise en place (la zone a pu grandir et le Oui se déplacer)
    const b=box.getBoundingClientRect(), y=yes.getBoundingClientRect(); r=no.getBoundingClientRect();
    const G=20, yl=y.left-b.left, yt=y.top-b.top, cl=r.left-b.left, ct=r.top-b.top, W=Math.max(0,b.width-r.width), H=Math.max(0,b.height-r.height);
    const libre=(x,t)=>x+r.width<=yl-G || x>=yl+y.width+G || t+r.height<=yt-G || t>=yt+y.height+G; // jamais à moins de 20 px du Oui
    let x, t, tries=0;
    do{ x=Math.random()*W; t=Math.random()*H; tries++; } while(tries<60 && (!libre(x,t) || Math.hypot(x-cl,t-ct)<60));
    if(!libre(x,t)){ // repli : le coin libre le plus éloigné de la place actuelle
      const coins=[[0,H],[W,H],[0,0],[W,0]].filter(([a,c])=>libre(a,c)).sort((p,q)=>Math.hypot(q[0]-cl,q[1]-ct)-Math.hypot(p[0]-cl,p[1]-ct));
      if(coins.length) [x,t]=coins[0]; else { x=cl; t=ct; }
    }
    no.style.left=x+"px"; no.style.top=t+"px";
    mcAccueilNon(no);
  };
  no.addEventListener("pointerenter",e=>{ if(e.pointerType==="mouse") dodge(); });
  no.addEventListener("touchstart",dodge,{passive:false});
  no.addEventListener("click",dodge);
  yes.addEventListener("click",()=>{
    const r=yes.getBoundingClientRect(); Decor.burst(r.left+r.width/2, r.top+r.height/2, 60, true); Sound.yes();
    S.tplCat="Amour"; setTimeout(()=>go(1), still() ? 0 : Math.max(450, mcAccueilOui())); // chatons : réveil de Praline, saut de joie, rien de plus
  });
}
function bindCreator(){
  // Toute modification relit les champs, puis réaffiche (le lien déjà créé n'est plus à jour)
  const on=(sel, fn)=>$$(sel).forEach(b=>b.addEventListener("click",()=>{ const k=focusKey(b); readAll(); fn(b); S.link=""; renderCreator(); refocus(k, ".panel h2"); Sound.tick(); }));
  const fixAccent=()=>{ if(S.ac && !accentOk(S.theme,S.ac)) S.ac=""; };

  // Accueil et modèles
  // La scène prend la couleur d'une carte de l'accueil (catégorie ou bandeau de saison) : le temps du survol ou du focus, ou un instant au toucher
  const teinte=(zone, th, cible=zone)=>{
    zone.addEventListener("pointerenter",e=>{ if(e.pointerType==="mouse") tintScene(th); });
    zone.addEventListener("pointerleave",e=>{ if(e.pointerType==="mouse") tintScene(null); });
    cible.addEventListener("focus",()=>tintScene(th));
    cible.addEventListener("blur",()=>tintScene(null));
    zone.addEventListener("touchstart",()=>{ tintScene(th); tintTimer=setTimeout(()=>tintScene(null),900); },{passive:true});
  };
  $$("[data-home]").forEach(b=>{
    b.addEventListener("click",()=>{ S.tplCat=b.dataset.home; go(1); });
    const c=HOME_CATS.find(c=>c.cat===b.dataset.home); teinte(b, TEINTE_FAMILLE[c.cat] || c.theme);
  });
  $$(".season [data-season]").forEach(b=>{ const t=TEMPLATES.find(x=>x.id===b.dataset.season); if(t) teinte(b.closest(".season"), TEINTE_SAISON[t.theme] || t.theme, b); });
  $("#fromScratch")?.addEventListener("click",()=>{ applyTemplate("zero"); S.tplCat="Amour"; go(2); });
  bindDemoTicket();
  on("[data-cat]", b=>{ S.tplCat=b.dataset.cat; });
  $$("[data-tpl]").forEach(b=>b.addEventListener("click",()=>{ applyTemplate(b.dataset.tpl); go(2); }));
  $$("[data-season]").forEach(b=>b.addEventListener("click",()=>{ const t=TEMPLATES.find(x=>x.id===b.dataset.season); S.tplCat=t.cat; applyTemplate(t.id); go(2); }));

  const f=$("#form"); if(!f) return;
  f.addEventListener("submit",e=>{
    e.preventDefault(); readAll();
    const err=checkScreen(S.step); if(err){ showErr(err); return; }
    go(S.step+1);
  });
  f.addEventListener("input",()=>{ if(S.link){ S.link=""; $("#result")?.classList.add("hidden"); $("#make")?.classList.remove("hidden"); $(".notif-opt")?.classList.remove("hidden"); } });
  $("#back")?.addEventListener("click",()=>{ readAll(); go(S.step===1 ? "home" : S.step-1); });
  $$("[data-edit]").forEach(b=>b.addEventListener("click",()=>{ readAll(); go(+b.dataset.edit); }));
  $$("[data-goto]").forEach(b=>b.addEventListener("click",()=>{ readAll(); openSection(b.dataset.goto); }));
  $("#more")?.addEventListener("toggle",e=>{ S.moreOpen=e.target.open; const st=navEtat();
    if(e.target.open && !(st && st.perso)) navPousser({...(st||{ecran:S.step, c:0}), perso:1}); // une entrée : le retour le referme
    else if(!e.target.open && st && st.perso) history.back(); });
  bindAccordeon();

  // Occasion et style
  on("[data-occ]", b=>{ S.occ=b.dataset.occ; if(!S.themeManual){ S.theme=OCC[S.occ].createTheme||OCC[S.occ].theme; fixAccent(); } if(!S.qEdited) S.q=Tx(OCC[S.occ].q); });
  on("[data-th]", b=>{ S.theme=b.dataset.th; S.themeManual=true; fixAccent(); });
  on("[data-ac]", b=>{ S.ac=b.dataset.ac; });
  on("[data-em]", b=>{ S.em=b.dataset.em; });
  on("[data-anim]", b=>{ S.anim=b.dataset.anim; });
  // Programme
  on("[data-mode]", b=>{ S.mode=b.dataset.mode; });
  $$("[data-vis]").forEach(box=>on(`[data-vis="${box.dataset.vis}"] [data-v]`, b=>{ S[box.dataset.vis].v=b.dataset.v; }));
  $$(".prog-step").forEach(box=>on(`.prog-step[data-step="${box.dataset.step}"] [data-sv]`, b=>{ S.steps[+box.dataset.step].v=b.dataset.sv; }));
  on("[data-del]", b=>{ S.steps.splice(+b.dataset.del,1); });
  on("#addStep", ()=>{ S.steps.push({h:"",a:"",l:"",v:"v",hint:"",at:""}); });
  // Quand
  $("#choose")?.addEventListener("change",e=>{ readAll(); S.choose=e.target.checked; S.link=""; renderCreator(); refocus("#choose"); Sound.tick(); });
  $("#sndInv")?.addEventListener("change",()=>{ readAll(); S.link=""; renderCreator(); refocus("#sndInv"); Sound.tick(); });
  $("#mcInv")?.addEventListener("change",()=>{ readAll(); S.link=""; renderCreator(); refocus("#mcInv"); Sound.tick(); });
  $("#intro")?.addEventListener("change",()=>{ readAll(); S.link=""; renderCreator(); refocus("#intro"); Sound.tick(); });
  on("[data-hour]", b=>{ S.time=b.dataset.hour; });
  on("#addSlot", ()=>{ if(S.slots.length<3) S.slots.push({d:"",t:""}); });
  on("[data-delslot]", b=>{ S.slots.splice(+b.dataset.delslot,1); });
  // Le Non, la réponse
  on("[data-no]", b=>{ S.no=b.dataset.no; });
  on("[data-tone]", b=>{ S.tone=b.dataset.tone; });
  on("[data-ch]", b=>{ if(S.ch!==b.dataset.ch) S.chId=""; S.ch=b.dataset.ch; });
  on("[data-groupe]", b=>{ S.groupe = b.dataset.groupe==="1"; });

  // Aperçu en direct pendant la saisie
  const pv=(id,txt,show)=>{ const el=$("#"+id); if(el){ el.textContent=txt; el.hidden=!show; } };
  const msgPv=()=>{ const m=$("#msg").value.trim(), h=$("#hidden").checked; $("#cnt").textContent=`${$("#msg").value.length} / 300`; pv("pvMsg",m,m&&!h); pv("pvHidden",Tx("🔒 Message caché jusqu'au Oui"),m&&h); };
  $("#q")?.addEventListener("input",e=>pv("pvQ",e.target.value,true));
  $("#msg")?.addEventListener("input",msgPv);
  $("#hidden")?.addEventListener("change",msgPv);
  $("#sg")?.addEventListener("input",e=>pv("pvSign",e.target.value.trim(),!!e.target.value.trim()));
  $$("[data-sugg]").forEach(b=>b.addEventListener("click",()=>{ $("#msg").value=b.textContent; msgPv(); }));

  // Tester, créer, partager
  const ready=()=>{ readAll(); const err=checkScreen(4); if(err){ showErr(err); return false; } return true; };
  // Safari bloque une fenêtre ouverte après une attente (compression du lien) : l'onglet est ouvert tout de suite, pendant le toucher,
  // puis reçoit le lien. S'il a quand même été bloqué, un message l'explique (rien n'est perdu de la création en cours).
  $("#preview")?.addEventListener("click",async()=>{
    if(!ready()) return;
    const w=window.open("","_blank");
    try{
      const url=await buildLink();
      noteTestee(url);
      if(w){ try{ w.opener=null; }catch(e){} w.location.href=url; }
      else toast(Tx("Ton navigateur a bloqué le nouvel onglet : autorise-le, ou crée ton lien et ouvre-le"));
    }catch(e){ if(w) w.close(); }
  });
  $("#notifMe")?.addEventListener("change",e=>{ S.notif=e.target.checked; });
  $("#make")?.addEventListener("click",async()=>{
    if(!ready()) return;
    if(S.groupe) return makeGroupe(); // (sans attente avant la demande d'autorisation des notifications : Safari)
    // Notification : l'autorisation est demandée ICI, pendant le toucher (Safari l'exige), et seulement si la case est cochée
    const wantNotif = S.notif && notifSupport()==="ok";
    const perm = !wantNotif ? null : Notification.permission==="granted" ? Promise.resolve("granted")
      : (()=>{ try{ return Promise.resolve(Notification.requestPermission()).catch(()=>"denied"); }catch(e){ return Promise.resolve("denied"); } })();
    $$(".sec-body .error").forEach(el=>el.remove()); // erreurs corrigées
    const mk=$("#make"); mk.disabled=true; mk.textContent=Tx("Création du lien…");
    const granted = perm ? (await perm)==="granted" : false;
    const notif = granted ? await subscribeNotif(notifExpire(whenList()), {to:S.to, when:whenList()}) : null;
    const long=await buildLink(notif?.nz), sh=await createShort(linkData(long), location.origin+location.pathname); // lien court chiffré, sinon le long
    mk.disabled=false; mk.textContent=Tx("Créer mon lien");
    S.link = sh ? sh.link : long; S.longLink = long; S.imgLinks = {}; S.nz = notif?.nz || ""; // liens de l'image : préparés à l'ouverture de « Partager en image »
    $("#linkbox").textContent=S.link; $("#result").classList.remove("hidden"); Sound.done();
    $("#shortNote").textContent = sh ? Tx("Lien court : l'invitation est chiffrée, gardée un an en ligne sans pouvoir y être lue, puis effacée.")
      : SHORT_ORIGIN ? Tx("Le service des liens courts n'a pas répondu : voici le lien complet. Il n'expire pas, et rien n'est envoyé en ligne.")
      : Tx("Le lien complet n'expire pas, et rien n'est envoyé en ligne.");
    $("#make").classList.add("hidden"); // le lien affiché est à jour : une seule action principale, Partager ou Copier
    $(".notif-opt")?.classList.add("hidden");
    $("#notifDone").textContent = !wantNotif ? ""
      : notif ? Tx("🔔 Notification activée : tu la recevras sur cet appareil si {pour} choisit de te prévenir.", {pour:S.to})
      : !granted ? Tx("Notifications non autorisées : la réponse t'arrivera par message, comme d'habitude.")
      : Tx("La notification n'a pas pu être activée : la réponse t'arrivera par message, comme d'habitude.");
    focusScreen(".ready-title");
    if(S.link.length>1800) toast(Tx("Le lien est long : raccourcis le message si l'appli le coupe."));
    // Historique : uniquement ici, côté créateur (jamais côté destinataire)
    const saved=await addToHistory(long, sh, notif);
    $("#savedNote").textContent = saved ? Tx("Ajoutée à « Mes invitations ». Ton historique reste uniquement sur cet appareil.") : "";
    const n=loadHistory().length, badge=$("#histBadge");
    if(badge){ badge.textContent=n; badge.classList.toggle("hidden",!n); }
    $("#result").scrollIntoView({block:"nearest"});
  });
  $("#copy")?.addEventListener("click",async()=>{ toast(await copyText(S.link)?Tx("Lien copié"):Tx("Copie impossible, sélectionne le lien à la main")); });
  $("#orgaCopy")?.addEventListener("click",async()=>{ toast(await copyText(S.orgaLink)?Tx("Lien organisateur copié : garde-le pour toi"):Tx("Copie impossible")); });
  $("#orgaShare")?.addEventListener("click",()=>navigator.share({title:"Ose Demander", text:Tx("Mon lien organisateur pour « {groupe} » (à garder pour moi, il permet de lire les réponses)", {groupe:S.to}), url:S.orgaLink}).catch(()=>{}));
  $("#imgOpen")?.addEventListener("click", e=>openImageSheet(e.currentTarget, S.groupe ? grpImageDeS() : null));
  $("#share")?.addEventListener("click",()=>navigator.share({title:"Ose Demander",text:shareText(),url:S.link}).catch(()=>{}));
  $("#showLink")?.addEventListener("click",e=>{
    const open=$("#linkbox").classList.toggle("one")===false;
    e.currentTarget.setAttribute("aria-expanded",open); e.currentTarget.textContent = open ? Tx("Replier le lien") : Tx("Afficher le lien en entier");
  });
}

/* Invitation de groupe : paire de clés, invitation chiffrée déposée (avec la clé publique), puis les deux liens.
   Sans le service, pas de lien complet de repli : une invitation de groupe ne fonctionne qu'avec lui. */
async function makeGroupe(){
  // Notifications : l'autorisation est demandée ICI, pendant le toucher, avant toute attente (Safari l'exige)
  const wantNotif = S.notif && notifSupport()==="ok";
  const perm = !wantNotif ? null : Notification.permission==="granted" ? Promise.resolve("granted")
    : (()=>{ try{ return Promise.resolve(Notification.requestPermission()).catch(()=>"denied"); }catch(e){ return Promise.resolve("denied"); } })();
  $$(".sec-body .error").forEach(el=>el.remove());
  const mk=$("#make"); mk.disabled=true; mk.textContent=Tx("Création du lien…");
  let r={etat:"reseau"}, d=null, notif="";
  try{
    await need("groupeCommun");
    const cles=await grpCles(), long=await buildLink("", cles.gp);
    d=await decodeData(linkData(long));
    r=await grpCreer(linkData(long), cles.d, grpExpire(whenList()), location.origin+location.pathname);
    if(r.etat==="ok" && perm) notif = (await perm)==="granted" ? await grpNotifActiver(r.id, cles.d, {q:d.q, t:d.t}) : "refuse";
  }catch(e){}
  mk.disabled=false; mk.textContent=Tx("Créer mon lien");
  if(r.etat!=="ok"){ const el=$("#err"); el.textContent=GROUPE_ERREUR(); el.classList.remove("hidden"); el.scrollIntoView({block:"center"}); return; }
  $("#err")?.classList.add("hidden");
  S.link=r.invite; S.orgaLink=r.orga;
  $("#linkbox").textContent=S.link; $("#result").classList.remove("hidden"); Sound.done();
  $("#shortNote").textContent=Tx("Invitation chiffrée, gardée en ligne sans pouvoir y être lue jusqu'au {date}, puis effacée.", {date:frDate(new Date(grpExpire(whenList())).toISOString().slice(0,10))});
  $("#make").classList.add("hidden");
  $(".notif-opt")?.classList.add("hidden");
  $("#notifDone").textContent = !wantNotif ? ""
    : notif==="ok" ? Tx("🔔 Notifications activées : tu en recevras sur cet appareil quand des réponses arrivent.")
    : notif==="refuse" ? Tx("Notifications non autorisées : ouvre « Mes invitations » pour voir les réponses.")
    : Tx("Les notifications n'ont pas pu être activées. Tu pourras réessayer depuis le tableau des réponses.");
  focusScreen(".ready-title");
  const saved=addGroupeToHistory(d, r.invite, r.orga);
  $("#savedNote").textContent = saved ? Tx("Ajoutée à « Mes invitations ». Ton historique reste uniquement sur cet appareil.") : "";
  const n=loadHistory().length, badge=$("#histBadge");
  if(badge){ badge.textContent=n; badge.classList.toggle("hidden",!n); }
  $("#result").scrollIntoView({block:"nearest"});
}
const GROUPE_ERREUR = () => Tx("Le service des invitations de groupe ne répond pas. Réessaie dans un instant.");

/* ---------- Partager en image : QR code et enveloppe de l'occasion, dessinés ici (rien n'est envoyé pour fabriquer l'image) ----------
   L'image ne contient que le prénom de la personne invitée, les couleurs du thème, l'enveloppe de l'occasion, le cachet et le lien.
   Jamais la question, le message, le lieu, la date, les surprises, ni le numéro ou le nom d'utilisateur de qui a créé l'invitation. */
const IMG_FORMATS = {story:{w:1080, h:1920, get label(){ return Tx("Vertical"); }}, carre:{w:1080, h:1080, get label(){ return Tx("Carré"); }}};
const IMG_UNAVAILABLE = () => Tx("L'image n'est pas disponible pour le moment. Réessaie dans quelques minutes.");
/* Version de l'invitation pour l'image quand on retire ses coordonnées : sans canal ni identifiant (réponse par le partage du téléphone) */
/* Image « Pour un groupe » : sans coordonnées ni notification de réponse (le QR code peut circuler) ;
   la réponse se fait alors par le partage du téléphone */
function imageData(d){ const x={...d, c:"any"}; delete x.ci; delete x.nz; return sanitize(JSON.parse(JSON.stringify(x))); }
/* Lien que porte l'image : « Pour {prénom} uniquement » (strip=false) = le lien de l'invitation, comme le lien direct ;
   « Pour un groupe » (strip=true) = un lien court séparé, sans coordonnées ni notification
   (ou le même lien s'il n'y a rien à retirer) ; null si trop long */
async function imageLink(strip){
  const key = strip ? "strip" : "main", long = S.longLink || (S.link.includes("#i=") ? S.link : "");
  S.imgLinks ||= {};
  if(S.imgLinks[key]) return S.imgLinks[key];
  // L'image porte toujours un lien court (code peu dense, avec le logo au centre) : si le service des liens courts ne répond pas,
  // pas d'image pour l'instant (« Réessaie dans quelques minutes »), jamais de code géant au lien complet
  let link = S.link, d0 = null; if(long){ try{ d0 = await decodeData(linkData(long)); }catch(e){} }
  const base = location.origin+location.pathname, separe = strip && (!d0 || d0.ci || d0.nz); // lien séparé seulement s'il y a quelque chose à retirer
  if(separe || !link.includes("#s=")){
    if(!d0) return null;
    const sh = await createShort(separe ? await encodeData(imageData(d0)) : linkData(long), base);
    if(!sh) return null; // rien n'est gardé : un nouvel essai refera la demande
    link = sh.link; noteImageLink(sh); // gardé dans « Mes invitations », pour pouvoir le supprimer en ligne
  }
  return S.imgLinks[key] = link;
}
function noteImageLink(sh){
  const list=loadHistory(), it=list.find(x=>x.link===S.link);
  if(it){ it.img=sh.link; it.imgJeton=sh.jeton; storeHistory(list); }
}
/* Couleurs du thème (et de l'accent choisi) pour le dessin ; le QR code est toujours foncé sur blanc */
/* Noël (thème sombre) : contours et ombres des dessins en vert très foncé (pas de double contour crème), comme [data-theme="noel"] .envelope dans index.html */
const NOEL_TRAIT="#0B2A1D", NOEL_PAPIER="#FFF4E6";
function imageColors(th, ac){
  const t=THEMES.find(x=>x.id===th)||THEMES[0], v=ac ? accentVars(th, ac) : null, a=v ? v.accent : t.a;
  return {bg:t.c, surface:t.s||"#FFFFFF", ink:t.i, accent:a, seal:readable(a, [t.i], 3), mark:envMark(a), hi:envHi(a), qr:contrast(t.i, "#FFFFFF")>=7 ? t.i : "#1F1546", trait:th==="noel" ? NOEL_TRAIT : t.i};
}
/* L'enveloppe de l'invitation (mêmes formes que renderEnvelope, décor de l'occasion ou motifs du thème compris), en SVG autonome aux couleurs résolues */
function envelopeSVG(col, occ, shape, th){
  // Noël (thème sombre) : enveloppe cernée de vert très foncé, lettre crème, comme [data-theme="noel"] .envelope dans index.html
  if(th==="noel") col={...col, ink:NOEL_TRAIT, surface:NOEL_PAPIER};
  const deco=envDecoOcc(occ, th);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-6 -6 320 222" width="640" height="444">
    <style>.o{stroke:${col.ink};stroke-width:2;stroke-linejoin:round;stroke-linecap:round}.ed-ink{fill:none;stroke:${col.ink};stroke-linecap:round}
    .ed-web{fill:none;stroke:#FFF;stroke-opacity:.85;stroke-width:1.6;stroke-linejoin:round}.ed-staff{fill:none;stroke:${col.ink};stroke-width:1.3;opacity:.45}
    .em-o{stroke:${col.ink};stroke-width:2;stroke-linejoin:round;stroke-linecap:round}.em-s{fill:${col.surface}}.em-b{fill:${col.bg}}.em-h{fill:${col.hi}}.em-m{fill:${col.mark}}
    .em-l,.em-k,.em-ks,.em-kb,.em-kh{fill:none;stroke-linecap:round;stroke-linejoin:round}.em-l{stroke:${col.mark};stroke-width:2.6}.em-l2{stroke-width:1.3;opacity:.55}
    .em-k{stroke:${col.ink};stroke-width:8}.em-ks{stroke:${col.surface};stroke-width:4.4}.em-kb{stroke:${col.bg};stroke-width:4.4}.em-kh{stroke:${col.hi};stroke-width:4.4}.em-dot{stroke-width:3;stroke-dasharray:.1 7}</style>
    <rect x="8" y="8" width="300" height="200" rx="12" fill="${col.ink}"/>
    <rect x="0" y="0" width="300" height="200" rx="12" fill="${col.accent}" stroke="${col.ink}" stroke-width="2.5"/>
    <path d="M2 2 L150 118 L298 2 L298 188 Q298 198 288 198 L12 198 Q2 198 2 188 Z" fill="${col.accent}"/>
    <path d="M2 2 L150 118 L298 2 L298 188 Q298 198 288 198 L12 198 Q2 198 2 188 Z" fill="rgba(0,0,0,.08)" stroke="${col.ink}" stroke-width="2.5" stroke-linejoin="round"/>
    <path d="M4 196 L122 96 M296 196 L178 96" stroke="${col.ink}" stroke-width="1.5" opacity=".3"/>
    ${envMotifHTML("body", th, deco, "0")}
    <path d="M2 2 L298 2 L150 114 Z" fill="${col.accent}" stroke="${col.ink}" stroke-width="2.5" stroke-linejoin="round"/>
    <path d="M2 2 L298 2 L150 114 Z" fill="rgba(255,255,255,.14)"/>
    ${envMotifHTML("flap", th, deco, "0")}
    ${shape ? `<svg x="124" y="84" width="52" height="52" viewBox="0 0 56 56" overflow="visible">${SEAL_SHAPES[shape]}</svg>`
      : `<circle cx="150" cy="110" r="22" fill="${col.ink}" stroke="${col.surface}" stroke-width="3"/>`}
    ${ENV_DECO[deco] ? ENV_DECO[deco].svg() : ""}
  </svg>`;
}
const svgImage = svg => new Promise((ok, ko)=>{ const i=new Image(); i.onload=()=>ok(i); i.onerror=ko; i.src="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(svg); });
/* Coupe le texte en lignes équilibrées (comme text-wrap:balance) : sur deux lignes, la coupure qui rend la plus longue la plus courte */
function wrapText(ctx, text, max){
  const words=text.split(" "), wd=t=>ctx.measureText(t).width;
  if(wd(text)<=max) return [text];
  let best=null;
  for(let i=1; i<words.length; i++){ const a=words.slice(0,i).join(" "), b=words.slice(i).join(" "), m=Math.max(wd(a), wd(b));
    if(m<=max && (!best || m<best.m)) best={m, lines:[a, b]}; }
  if(best) return best.lines;
  const lines=[]; let line="";
  for(const w of words){ const t=line ? line+" "+w : w; if(wd(t)>max && line){ lines.push(line); line=w; } else line=t; }
  if(line) lines.push(line); return lines;
}
/* ---------- Dessin de l'image : un faire-part ----------
   Fond : la scène du thème (SCENES, couleurs résolues) et des décors du thème (formes du décor animé), jamais sur le texte ni sur le QR code.
   Le QR code reste droit, foncé sur blanc (≥ 7:1), avec sa marge blanche de 4 modules ; rien ne le recouvre sauf le petit logo central,
   posé seulement sur un lien court (niveau Q : 25 % de modules récupérables ; version 6, sans motif d'alignement au centre ;
   le logo n'en cache qu'environ 5 %). Lien complet (code dense) : niveau M, sans logo.
   Mise en scène (choisie le 2026-10-23) : la fête (scène en plein cadre, décors du thème, enveloppe penchée, texte manuscrit sur une
   banderole) et le billet du site (talon « Scanne-moi », perforation à encoches) qui porte le QR code, une carte à l'accent penchée derrière. */
/* Couleurs résolues du thème (et de l'accent choisi) pour le dessin */
function imageTheme(th, ac){
  const c=imageColors(th, ac), t=THEMES.find(x=>x.id===th)||THEMES[0], v=ac ? accentVars(th, ac) : null;
  const r={...c, soft:t.so||c.surface, line:c.bg, btn:v ? v.btn : c.accent, btnInk:v ? v.ink : "#FFFFFF"};
  try{ // valeurs exactes du thème, lues dans la feuille de style (navigateur)
    const el=document.createElement("div"); el.dataset.theme=th; el.style.display="none"; document.body.appendChild(el);
    const cs=getComputedStyle(el), g=n=>cs.getPropertyValue(n).trim();
    if(g("--line")) Object.assign(r, {soft:g("--soft")||r.soft, line:g("--line"), btn:v ? v.btn : g("--accent-btn")||r.btn, btnInk:v ? v.ink : g("--accent-ink")||r.btnInk});
    el.remove();
  }catch(e){}
  return r;
}
/* Le décor de fond de la scène, en SVG autonome aux couleurs résolues (dessiné à l'échelle 2, comme sur un téléphone) */
function sceneImageSVG(th, w, h, col){
  const sc=SCENES[th]||SCENES.base, css=`.sc-bg{fill:${col.bg}}.sc-a{fill:${col.soft}}.sc-b{fill:${col.surface}}.sc-out{stroke:${col.line};stroke-width:1.5;stroke-linejoin:round}
.sc-line{fill:none;stroke:${col.line};stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round}.sc-wire{fill:none;stroke:${col.line};stroke-width:3;stroke-linecap:round}
.sc-mount{fill:${col.line};stroke:${col.bg};stroke-width:2}.sc-speck-l{fill:${col.ink};opacity:.06}.sc-speck-d{fill:${col.bg};opacity:.5}.sc-dash{stroke-dasharray:5 7}
.sc-neon text{font-family:sans-serif;font-weight:700}.sc-halo text{fill:none;stroke:${col.accent};stroke-width:9;opacity:.2}.sc-tube text{fill:${col.accent}}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w/2} ${h/2}"><style>${css}</style>${sc.wall}</svg>`;
}
/* Décors du thème semés sur le fond, hors des zones protégées (texte, QR code, cartes) */
function sprinkle(x, th, w, h, avoid, n, seed, big=1){
  const cfg=DECOR[th]||DECOR.base, kinds=[...new Set([...(Array.isArray(cfg.shape)?cfg.shape:[cfg.shape]), ...(cfg.burst||[])])], rnd=imgRand(seed);
  let posed=0;
  for(let essai=0; essai<n*25 && posed<n; essai++){
    const px=rnd()*w, py=rnd()*h, sz=(16+rnd()*22)*big, m=sz*1.6;
    if(avoid.some(([ax,ay,aw,ah])=>px>ax-m && px<ax+aw+m && py>ay-m && py<ay+ah+m)) continue;
    const kind=kinds[Math.floor(rnd()*kinds.length)], cols=(cfg.kcols&&cfg.kcols[kind])||cfg.cols;
    x.save(); x.translate(px, py); x.rotate(rnd()*6.28); x.globalAlpha=.55+rnd()*.4;
    try{ Decor.paint(x, kind, sz, cols[Math.floor(rnd()*cols.length)]); }catch(e){}
    x.restore(); posed++;
  }
}
/* Rectangle arrondi (tracé) */
function rrect(x, X, Y, W, H, r){ x.beginPath(); x.moveTo(X+r, Y); x.arcTo(X+W, Y, X+W, Y+H, r); x.arcTo(X+W, Y+H, X, Y+H, r); x.arcTo(X, Y+H, X, Y, r); x.arcTo(X, Y, X+W, Y, r); x.closePath(); }
/* Carte en papier : ombre décalée à l'encre, fond, contour (la signature du site) */
function paperCard(x, X, Y, W, H, r, col, fill=col.surface, sh=16){
  x.fillStyle=col.trait||col.ink; rrect(x, X+sh, Y+sh, W, H, r); x.fill();
  x.fillStyle=fill; rrect(x, X, Y, W, H, r); x.fill();
  x.lineWidth=6; x.strokeStyle=col.trait||col.ink; rrect(x, X+3, Y+3, W-6, H-6, r-3); x.stroke();
}
/* Le QR code : carte blanche (marge de 4 modules), modules foncés, petit logo central si le niveau le permet ; renvoie sa place */
function drawQR(x, q, X, Y, side, col, logo){
  x.fillStyle="#FFFFFF"; rrect(x, X, Y, side, side, Math.round(side*.06)); x.fill();
  const m=Math.floor(side/(q.size+8)), qs=m*q.size, qx=Math.round(X+(side-qs)/2), qy=Math.round(Y+(side-qs)/2);
  const L = logo ? (Math.round(q.size*.21)|1) : 0, l0=(q.size-L)/2, inLogo=(a,b)=>L && a>=l0 && a<l0+L && b>=l0 && b<l0+L;
  x.fillStyle=col.qr;
  for(let yy=0; yy<q.size; yy++) for(let xx=0; xx<q.size; xx++) if(q.dark(xx, yy) && !inLogo(xx, yy)) x.fillRect(qx+xx*m, qy+yy*m, m, m);
  if(L){ // logo : pastille à l'accent cernée de blanc, « ? » blanc
    const lx=qx+l0*m, ly=qy+l0*m, ls=L*m, p=m*.9;
    x.fillStyle=col.btn; rrect(x, lx+p, ly+p, ls-2*p, ls-2*p, (ls-2*p)*.28); x.fill();
    x.fillStyle=col.btnInk; x.font=`800 ${Math.round(ls*.62)}px "Bricolage Grotesque", "Segoe UI", system-ui, sans-serif`; x.textAlign="center"; x.textBaseline="middle";
    x.fillText("?", lx+ls/2, ly+ls/2+ls*.03);
  }
  return {x:qx, y:qy, module:m, size:q.size, color:col.qr, logo:L ? {from:l0, size:L} : null};
}
/* L'enveloppe de l'occasion et son cachet (emoji, initiale, ou 💌 pour les occasions Surprise) */
async function drawEnvelope(x, o, col, X, Y, W, rot=0){
  const shape=(ENV_DECO[o.occ]||{}).seal, H=W*222/320, k=W/320;
  x.save(); x.translate(X+W/2, Y+H/2); x.rotate(rot);
  try{ x.drawImage(await svgImage(envelopeSVG(col, o.occ, shape, o.th)), -W/2, -H/2, W, H); }catch(e){}
  const seal = ENV_NEUTRAL.includes(o.occ) ? "💌" : o.em || o.initial;
  x.fillStyle = shape==="pumpkin" ? "#3B1F0A" : shape==="heart" ? "#FFFFFF" : shape==="gold" ? "#4A2C10" : col.seal;
  x.font=`800 ${Math.round((o.em || seal==="💌" ? 25 : 21)*k*1.15)}px "Bricolage Grotesque", "Segoe UI", system-ui, sans-serif`; x.textAlign="center"; x.textBaseline="middle";
  x.fillText(seal, (156-160)*k, (116-111)*k + (shape==="pumpkin" ? 6*k : shape==="heart" ? -3*k : 0));
  x.restore();
  return H;
}
/* Texte manuscrit (Caveat) sur une ou deux lignes équilibrées ; renvoie la hauteur */
function handText(x, txt, cx, y, maxW, px, color, centre=false, maxL=2){ // centre : y est le milieu du bloc, sinon la première ligne
  x.fillStyle=color; x.textAlign="center"; x.textBaseline="middle";
  let lines; // prénom long : le texte rapetisse jusqu'à tenir sur maxL lignes, chacune dans la largeur (un mot trop long ne se coupe pas)
  for(;;){ x.font=`700 ${px}px "Caveat", "Comic Sans MS", cursive`; lines=wrapText(x, txt, maxW);
    if((lines.length<=maxL && lines.every(l=>x.measureText(l).width<=maxW)) || px<=36) break; px=Math.round(px*.9); }
  const lh=px*1.02, y0=centre ? y-(lines.length-1)*lh/2 : y;
  lines.forEach((l, i)=>x.fillText(l, cx, y0+i*lh)); return lines.length*lh;
}
/* Banderole à l'accent, bouts découpés, ombre décalée à l'encre */
function banner(x, bx, by, bw, bh, col){
  const cut=bh*.35, path=(dx, dy)=>{ x.beginPath(); x.moveTo(bx+dx, by+dy); x.lineTo(bx+bw+dx, by+dy); x.lineTo(bx+bw-cut+dx, by+bh/2+dy); x.lineTo(bx+bw+dx, by+bh+dy);
    x.lineTo(bx+dx, by+bh+dy); x.lineTo(bx+cut+dx, by+bh/2+dy); x.closePath(); };
  x.fillStyle=col.trait||col.ink; path(12, 12); x.fill(); x.fillStyle=col.btn; path(0, 0); x.fill(); x.lineWidth=6; x.strokeStyle=col.trait||col.ink; x.stroke();
  return cut;
}
/* Le billet : carte en papier, talon (« Scanne-moi », manuscrit), perforation en pointillés et deux encoches */
function ticket(x, X, Y, W, H, stub, col){
  x.save(); x.translate(X+W/2, Y+H/2); x.rotate(.05); x.fillStyle=col.accent; rrect(x, -W/2-18, -H/2-14, W+36, H+28, 40); x.fill(); x.restore(); // carte penchée derrière
  paperCard(x, X, Y, W, H, 40, col);
  const py=Y+stub;
  x.fillStyle=col.ink; x.font=`700 ${Math.round(stub*.52)}px "Caveat", "Comic Sans MS", cursive`; x.textAlign="center"; x.textBaseline="middle"; x.fillText(Tx("Scanne-moi"), X+W/2, Y+stub/2+4);
  x.strokeStyle=col.line; x.lineWidth=6; x.setLineDash([18, 16]); x.beginPath(); x.moveTo(X+56, py); x.lineTo(X+W-56, py); x.stroke(); x.setLineDash([]);
  for(const ex of [X, X+W]){ // encoches (couleur du fond, cernées d'encre côté billet)
    x.fillStyle=col.bg; x.beginPath(); x.arc(ex, py, 30, 0, 6.29); x.fill();
    x.strokeStyle=col.trait||col.ink; x.lineWidth=6; x.beginPath(); x.arc(ex, py, 30, ex===X ? -1.57 : 1.57, ex===X ? 1.57 : 4.71); x.stroke();
  }
  return py;
}
async function drawInviteImage(fmt, o, canvas=document.createElement("canvas")){
  const {w, h}=IMG_FORMATS[fmt], story=fmt==="story", col=imageTheme(o.th, o.ac);
  canvas.width=w; canvas.height=h;
  const x=canvas.getContext("2d"), font=(weight, px)=>`${weight} ${px}px "Bricolage Grotesque", "Segoe UI", system-ui, sans-serif`;
  try{ await Promise.all([font(800, 64), font(600, 34), `700 90px "Caveat"`].map(f=>document.fonts.load(f))); }catch(e){}
  if(String(o.link).includes("#ga=")) throw new Error("lien organisateur"); // jamais dans une image (il permet de lire les réponses)
  const court=/#[sg]=/.test(o.link), q=qrEncode(o.link, court ? "Q" : "M"), dense=q.size>61, logo=court && !dense;
  const texte=o.groupe ? Tx("{pour}, j'ai une question pour vous\u00A0💌", {pour:o.to}) : Tx("{pour}, j'ai une question pour toi\u00A0💌", {pour:o.to}), seed=[...o.to].reduce((a, c)=>a*31+c.charCodeAt(0), 7);
  // Disposition. Code dense (lien complet, en repli seulement) : enveloppe et banderole plus petites, code plus grand
  const L = story
    ? (dense ? {env:300, envX:w/2-150, envY:40, ban:[60, 270, w-120, 190], tk:[70, 540, w-140, 1330], stub:150, qr:900}
             : {env:460, envX:w/2-230, envY:70, ban:[60, 470, w-120, 240], tk:[120, 820, w-240, 1000], stub:190, qr:600})
    : (dense ? {env:0, ban:[40, 24, w-80, 120], tk:[150, 180, w-300, 880], stub:110, qr:740}
             : {env:300, envX:50, envY:330, ban:[40, 40, w-80, 170], tk:[430, 260, w-470, 790], stub:130, qr:470});
  // Fond : couleur et scène du thème, puis les décors (hors des zones de lecture)
  x.fillStyle=col.bg; x.fillRect(0, 0, w, h);
  try{ x.drawImage(await svgImage(sceneImageSVG(o.th, w, h, col)), 0, 0, w, h); }catch(e){}
  const [tx, ty, tw, th]=L.tk, [bx, by, bw, bh]=L.ban;
  sprinkle(x, o.th, w, h, [[tx-30, ty-30, tw+60, th+60], [bx, by, bw, bh], ...(L.env ? [[L.envX, L.envY, L.env, L.env*.72]] : [])], story ? (dense ? 24 : 54) : (dense ? 14 : 30), seed, 1.2);
  if(L.env) await drawEnvelope(x, o, col, L.envX, L.envY, L.env, -.07);
  const cut=banner(x, bx, by, bw, bh, col);
  handText(x, texte, w/2, by+bh/2, bw-2*cut-40, story ? (dense ? 84 : 104) : (dense ? 54 : 62), col.btnInk, true);
  // Le billet et le QR code (droit, centré dans la partie principale)
  const py=ticket(x, tx, ty, tw, th, L.stub, col), mainH=ty+th-py;
  const qx=tx+tw/2-L.qr/2, qy=py+(mainH-L.qr)/2-(story && !dense ? 28 : 0);
  const info=drawQR(x, q, qx, qy, L.qr, col, logo);
  if(story && !dense){ x.fillStyle=col.ink; x.globalAlpha=.75; x.font=font(600, 34); x.textAlign="center"; x.textBaseline="middle"; x.fillText("osedemander.fr", tx+tw/2, qy+L.qr+48); x.globalAlpha=1; }
  return {canvas, qr:info};
}
/* Panneau « Partager en image » : aperçu, format, « Pour qui est cette image ? » (groupe par défaut), partager ou enregistrer.
   La question n'apparaît que si l'invitation contient des coordonnées ou une notification de réponse (sinon les deux choix sont identiques).
   Safari : le fichier est préparé AVANT le toucher, navigator.share est appelé sans aucune attente. */
function imageWhoNote(group, hasId, hasNz){
  const to=esc(S.to);
  if(group) return hasId && hasNz ? Tx("L'image ouvre une version sans tes coordonnées ni la notification de réponse : elle peut circuler sans risque. La réponse se fera par le partage du téléphone.")
    : hasId ? Tx("L'image ouvre une version sans ton numéro ni ton nom d'utilisateur : elle peut circuler sans risque. La réponse se fera par le partage du téléphone.")
    : Tx("L'image ouvre une version sans la notification de réponse : elle peut circuler sans risque. La réponse se fera par le partage du téléphone.");
  return hasId && hasNz ? Tx("L'image ouvre l'invitation comme le lien direct, avec tes coordonnées et la notification de réponse. Envoie-la seulement à {pour}.", {pour:to})
    : hasId ? Tx("L'image ouvre l'invitation comme le lien direct, avec tes coordonnées. Envoie-la seulement à {pour}.", {pour:to})
    : hasNz ? Tx("L'image ouvre l'invitation comme le lien direct, avec la notification de réponse. Envoie-la seulement à {pour}.", {pour:to})
    : Tx("L'image ouvre l'invitation comme le lien direct. Envoie-la seulement à {pour}.", {pour:to});
}
/* Invitation de groupe : l'image porte UNIQUEMENT le lien invités (#g=), jamais le lien organisateur (#ga=) */
function grpImageLien(link){ return typeof link==="string" && !link.includes("#ga=") && GRP_LINK.test(hashOf(link)) ? link : null; }
// Ce que le dessin reçoit pour un groupe, relu depuis l'invitation chiffrée (Envoyées) : prénoms, thème, occasion, lien invités
async function grpImageCtx(it){
  const g=GRP_LINK.exec(hashOf(it.link)); if(!g) return null;
  const d=await decodeData(await readShort(g[1], g[2]));
  return {link:it.link, to:d.t, th:d.th, ac:d.ac||"", occ:d.o, em:d.em||"", from:d.f};
}
const grpImageDeS = () => ({link:S.link, to:S.to, th:S.theme, ac:S.ac, occ:S.occ, em:S.em, from:S.from});
/* grp : contexte d'une invitation de groupe ({link, to, th, ac, occ, em, from}), sinon l'invitation en cours de création (S) */
function openImageSheet(opener, grp=null){
  const hasId=!grp && !!S.chId, hasNz=!grp && !!S.nz, ask=hasId||hasNz, st={fmt:"story", strip:true, file:null, url:"", job:0};
  const d=document.createElement("div"); d.className="sheet img-sheet"; d.setAttribute("role","dialog"); d.setAttribute("aria-modal","true"); d.setAttribute("aria-labelledby","imgTitle");
  d.innerHTML=`<div class="sheet-card">
    <h3 id="imgTitle" tabindex="-1">${Tx("Partager en image")}</h3>
    <div class="seg" role="group" aria-label="${Tx("Format de l'image")}">${Object.entries(IMG_FORMATS).map(([k,f])=>`<button type="button" data-fmt="${k}" aria-pressed="${k===st.fmt}">${f.label}</button>`).join("")}</div>
    ${ask ? `<p class="img-q" id="imgWhoLbl">${Tx("Pour qui est cette image ?")}</p>
    <div class="seg img-who" role="group" aria-labelledby="imgWhoLbl">
      <button type="button" data-who="groupe" aria-pressed="true">${Tx("Pour un groupe")}</button>
      <button type="button" data-who="perso" aria-pressed="false">${Tx("Pour {pour} uniquement", {pour:esc(S.to)})}</button>
    </div>
    <p class="hint" id="imgWhoNote" aria-live="polite">${imageWhoNote(true, hasId, hasNz)}</p>` : ""}
    <div class="img-prev" id="imgPrevBox"><p class="img-wait" role="status">${Tx("Préparation de l'image…")}</p></div>
    <p class="hint">${grp ? Tx("Toute personne qui scanne ce code peut ouvrir l'invitation et y répondre. Le lien organisateur n'est jamais dans l'image. Envoie l'image seulement aux personnes concernées.")
      : Tx("Toute personne qui scanne ce code peut ouvrir l'invitation, avec son lieu et sa date. Envoie l'image seulement aux personnes concernées.")}</p>
    <div class="btns img-btns" id="imgBtns" hidden>
      <button type="button" class="btn primary" id="imgSend">${Tx("Partager l'image")}</button>
      <a class="btn" id="imgSave" href="#" download="invitation-ose-demander.png">${Tx("Enregistrer l'image")}</a>
    </div>
    <button type="button" class="linkbtn img-close" id="imgClose">${Tx("Fermer")}</button>
  </div>`;
  const onKey=e=>{ if(e.key==="Escape") close(); };
  const close=()=>{ d.remove(); document.removeEventListener("keydown", onKey); if(st.url) URL.revokeObjectURL(st.url); try{ opener?.focus(); }catch(e){} };
  const box=$("#imgPrevBox", d), btns=$("#imgBtns", d), send=$("#imgSend", d), save=$("#imgSave", d);
  const prepare=async()=>{
    const job=++st.job; btns.hidden=true; box.innerHTML=`<p class="img-wait" role="status">${Tx("Préparation de l'image…")}</p>`;
    let link=null; try{ link = grp ? grpImageLien(grp.link) : await imageLink(st.strip); }catch(e){}
    if(job!==st.job) return;
    if(!link){ box.innerHTML=`<p class="img-wait" role="status">${IMG_UNAVAILABLE()}</p>`; return; }
    const {canvas}=await drawInviteImage(st.fmt, grp ? {to:grp.to, th:grp.th, ac:grp.ac, occ:grp.occ, em:grp.em, initial:(grp.from||"?").trim().charAt(0).toUpperCase(), link, groupe:true}
      : {to:S.to, th:S.theme, ac:S.ac, occ:S.occ, em:S.em, initial:(S.from||"?").trim().charAt(0).toUpperCase(), link});
    const blob=await new Promise(r=>canvas.toBlob(r, "image/png"));
    if(job!==st.job || !blob) return;
    if(st.url) URL.revokeObjectURL(st.url);
    st.url=URL.createObjectURL(blob);
    st.file=new File([blob], `invitation-ose-demander-${st.fmt}.png`, {type:"image/png"});
    box.innerHTML=`<img src="${st.url}" alt="${grp ? Tx("Image à partager : « {pour}, j'ai une question pour vous », avec un QR code qui ouvre l'invitation", {pour:esc(grp.to)}) : Tx("Image à partager : « {pour}, j'ai une question pour toi », avec un QR code qui ouvre l'invitation", {pour:esc(S.to)})}">`;
    save.href=st.url; save.download=st.file.name;
    const canShare=!!(navigator.canShare && navigator.canShare({files:[st.file]}));
    send.hidden=!canShare; save.classList.toggle("primary", !canShare); // une seule action principale
    btns.hidden=false;
  };
  d.addEventListener("click", e=>{
    if(e.target===d) return close();
    const f=e.target.closest("[data-fmt]");
    if(f){ st.fmt=f.dataset.fmt; $$("[data-fmt]", d).forEach(b=>b.setAttribute("aria-pressed", b===f)); prepare(); }
    const who=e.target.closest("[data-who]");
    if(who && (who.dataset.who==="groupe")!==st.strip){
      st.strip=who.dataset.who==="groupe";
      $$("[data-who]", d).forEach(b=>b.setAttribute("aria-pressed", b===who));
      $("#imgWhoNote", d).innerHTML=imageWhoNote(st.strip, hasId, hasNz);
      prepare();
    }
  });
  send.addEventListener("click", ()=>{ if(st.file) navigator.share({files:[st.file], title:"Ose Demander", text: grp ? Tx("{pour}, j'ai une question pour vous 💌", {pour:grp.to}) : shareText()}).catch(()=>{}); });
  $("#imgClose", d).addEventListener("click", close);
  document.addEventListener("keydown", onKey);
  document.body.appendChild(d); focusScreen("#imgTitle");
  prepare();
}

function packItem(it){
  if(it.v==="s") return {v:"s", h:it.h||undefined};
  if(it.v==="r") return {v:"r", h:it.h||undefined, at:it.at, e:scramble(it.x)};
  return it.x ? {v:"v", x:it.x} : undefined;
}
async function buildLink(nz, gp){
  const d={ f:S.from, t:S.to, o:S.occ, th:S.theme, q:S.q, n:S.no, c:gp ? "any" : S.ch };
  if(gp){ d.gp=gp; nz=""; } // groupe : chacun répond depuis le lien, ni canal ni notification individuelle
  if(S.occ==="libre") d.of=S.occFree;
  if(S.tone!=="taquin") d.tn=S.tone;
  if(S.chId && !gp) d.ci=S.chId;
  if(S.anim!=="n") d.an=S.anim;
  if(S.ac) d.ac=S.ac; if(S.em) d.em=S.em; if(S.sg) d.sg=S.sg;
  if(!S.snd) d.so=0;
  if(S.chatons && own(MC_FAMILLES, S.occ)) d.mc=1; // chatons : seulement pour une occasion qui a sa famille
  if(nz) d.nz=nz; // notification de réponse (voir subscribeNotif)
  if(S.msg){ d.m=S.msg; if(S.hidden) d.mh=1; }
  if(S.mode==="one"){
    d.a=packItem(S.act); const l=packItem(S.lieu); if(l) d.l=l; if(S.details) d.dt=S.details;
  } else {
    d.p=S.steps.map(st=>{
      if(st.v==="s") return {h:st.h, v:"s", i:st.hint||undefined};
      if(st.v==="r") return {h:st.h, v:"r", i:st.hint||undefined, at:st.at, e:scramble(JSON.stringify({a:st.a,l:st.l}))};
      return {h:st.h, v:"v", a:st.a, l:st.l||undefined};
    });
    if(S.end) d.en=S.end; if(S.meet) d.me=S.meet; if(S.bring) d.br=S.bring;
  }
  if(S.choose) d.sl=S.slots.filter(s=>s.d&&s.t).map(s=>[s.d,s.t]);
  else { d.d=S.date; d.h=S.time; }
  const ix=introCode(); if(ix) d.ix=ix;
  const base=location.origin+location.pathname; // sans « ?… » (ex. traceurs ajoutés par les réseaux sociaux)
  return base+"#i="+await encodeData(d);
}

/* =========================================================
   MES INVITATIONS — historique stocké uniquement sur cet appareil
   (localStorage). Jamais envoyé nulle part, jamais lu côté destinataire.
   ========================================================= */
const HIST_KEY="ose-historique", HIST_MAX=200, SITE_HOST="osedemander.fr";
const HIST_FIELDS=["id","from","to","occ","occFree","when","link","created","mc","long","jeton","gone","img","imgJeton","nid","njeton","rep","repAt","repSlot","ok","okSlot","orga","grs"];
// grs : résumé des réponses d'un groupe, gardé à chaque lecture du tableau de bord ({o, p, n, pers} : des nombres, jamais de prénom)
// Invitation de groupe : link = lien invités (#g=ID.CLÉ), orga = lien organisateur (#ga=ID.CLÉ.D, la clé privée : lit les réponses)
const GRP_LINK=/^#g=([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{22})$/, GRP_ORGA_LINK=/^#ga=([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43})$/;
const hashOf = link => { try{ return new URL(link).hash; }catch(e){ return ""; } };
// ok, okSlot : acceptation notée à la main (« Marquer comme acceptée »), quand aucune notification n'est arrivée
// Notification : nid = identifiant (dans le lien), njeton = pour y renoncer ; rep = "o" ou "n", repAt = date de réception, repSlot = créneau choisi
// Lien court : link = #s=…, long = le lien complet (#i=…, l'historique fonctionne même sans le service), jeton = pour supprimer le lien en ligne
const invLink = it => it.long || it.link;
const newId=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
const byNewest=(a,b)=>Date.parse(b.created)-Date.parse(a.created);
const linkData=link=>link.slice(link.indexOf("#i=")+3);
const shortId=link=>(String(link).match(/#s=([A-Za-z0-9_-]{22})\./)||[])[1]||"";

/* Seuls les liens d'invitation d'Ose Demander sont acceptés */
/* Lien organisateur d'une invitation de groupe : même adresse que le site, #ga=ID.CLÉ.D */
function isOrgaLink(link){
  if(typeof link!=="string" || link.length>200) return false;
  let u; try{ u=new URL(link); }catch(e){ return false; }
  const prod = u.protocol==="https:" && u.hostname===SITE_HOST && !u.port, dev = location.hostname==="localhost" && u.origin===location.origin;
  return (prod||dev) && u.href===link && !u.username && !u.password && !u.search && (u.pathname==="/" || u.pathname==="/index.html") && GRP_ORGA_LINK.test(u.hash);
}
function isOwnLink(link){
  if(typeof link!=="string" || link.length>MAX_LINK+60) return false;
  let u; try{ u=new URL(link); }catch(e){ return false; }
  const prod = u.protocol==="https:" && u.hostname===SITE_HOST && !u.port;
  const dev = location.hostname==="localhost" && u.origin===location.origin; // test en local uniquement
  return (prod||dev) && u.href===link && !u.username && !u.password && !u.search
    && (u.pathname==="/" || u.pathname==="/index.html") && (/^#i=[zpyx][A-Za-z0-9_-]+$/.test(u.hash) || SHORT_HASH.test(u.hash) || GRP_LINK.test(u.hash));
}
/* Champs communs à une invitation envoyée ou reçue : identifiant, prénoms, occasion, dates, date d'ajout, lien d'Ose Demander */
function validCommun(x){
  const txt=(v,max)=>typeof v==="string" && v.trim()!=="" && v.length<=max;
  const isDate=v=>typeof v==="string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
  const isTime=v=>typeof v==="string" && /^\d{2}:\d{2}$/.test(v);
  return typeof x.id==="string" && /^[a-z0-9]{6,24}$/.test(x.id) && (x.mc===undefined || x.mc===1) // mc : invitation avec chatons
    && txt(x.from,30) && txt(x.to,30)
    && typeof x.occ==="string" && Object.keys(OCC).includes(x.occ)
    && (x.occFree===undefined || (typeof x.occFree==="string" && x.occFree.length<=40))
    && Array.isArray(x.when) && x.when.length>=1 && x.when.length<=3
    && x.when.every(w=>Array.isArray(w) && w.length===2 && isDate(w[0]) && isTime(w[1]))
    && typeof x.created==="string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/.test(x.created) && !isNaN(Date.parse(x.created))
    && isOwnLink(x.link);
}
/* Validation stricte d'une entrée : champs connus seulement, bons types, bonnes longueurs */
function validEntry(x){
  if(!x || typeof x!=="object" || Array.isArray(x)) return false;
  if(Object.keys(x).some(k=>!HIST_FIELDS.includes(k))) return false;
  if(!validCommun(x)) return false;
  // Invitation de groupe : le lien invités et le lien organisateur du même groupe, rien d'autre (ni lien long, ni notification, ni « acceptée »)
  const g=GRP_LINK.exec(hashOf(x.link));
  if(g || x.orga!==undefined){
    const o=isOrgaLink(x.orga) ? GRP_ORGA_LINK.exec(hashOf(x.orga)) : null;
    const n=v=>Number.isInteger(v) && v>=0 && v<=600, grs=x.grs;
    const okGrs = grs===undefined || (grs && typeof grs==="object" && !Array.isArray(grs) && Object.keys(grs).sort().join()==="n,o,p,pers"
      && n(grs.o) && n(grs.p) && n(grs.n) && n(grs.pers) && grs.o+grs.p+grs.n<=100);
    return !!g && !!o && okGrs && o[1]===g[1] && o[2]===g[2] && new URL(x.orga).origin===new URL(x.link).origin
      && ["long","jeton","gone","img","imgJeton","nid","njeton","rep","repAt","repSlot","ok","okSlot"].every(k=>x[k]===undefined);
  }
  // Acceptation notée à la main : une date, et le créneau s'il y en a plusieurs
  if(x.ok===undefined ? x.okSlot!==undefined : !(typeof x.ok==="string" && x.ok.length<=30 && !isNaN(Date.parse(x.ok))
    && (x.okSlot===undefined || (Number.isInteger(x.okSlot) && x.okSlot>=0 && x.okSlot<x.when.length)))) return false;
  return true // puis les champs propres aux Envoyées : lien court et son lien complet, image, notification
    && (shortId(x.link)
      ? isOwnLink(x.long) && x.long.includes("#i=") && (x.jeton===undefined || (typeof x.jeton==="string" && /^[A-Za-z0-9_-]{43}$/.test(x.jeton))) && (x.gone===undefined || x.gone===true)
      : x.long===undefined && x.jeton===undefined && x.gone===undefined)
    // Lien de l'image (sans coordonnées) : un lien court, avec son jeton de suppression
    && (x.img===undefined ? x.imgJeton===undefined : !!shortId(x.img) && isOwnLink(x.img) && typeof x.imgJeton==="string" && /^[A-Za-z0-9_-]{43}$/.test(x.imgJeton))
    // Notification de réponse
    && (x.nid===undefined ? x.njeton===undefined && x.rep===undefined : typeof x.nid==="string" && /^[A-Za-z0-9_-]{22}$/.test(x.nid))
    && (x.njeton===undefined || (typeof x.njeton==="string" && /^[A-Za-z0-9_-]{43}$/.test(x.njeton)))
    && (x.rep===undefined ? x.repAt===undefined && x.repSlot===undefined
      : (x.rep==="o" || x.rep==="n") && typeof x.repAt==="string" && !isNaN(Date.parse(x.repAt)) && x.repAt.length<=30
        && (x.repSlot===undefined || (Number.isInteger(x.repSlot) && x.repSlot>=0 && x.repSlot<x.when.length)));
}
/* Onglet Reçues (clé RECUES_KEY, écrite à l'ouverture d'une invitation par noteRecue, dans index.html).
   Mêmes exigences que les Envoyées : champs connus seulement, bons types, liens d'Ose Demander ; un lien court garde son lien complet. */
// Un lien court reçu est gardé seul, jamais recopié en lien complet : s'il expire ou est supprimé en ligne,
// l'invitation ne s'ouvre plus, ici non plus (ce que la personne qui l'a créée attend)
// rep : "o" (Acceptée, au Oui) ou "n" (Refusée, au vrai refus), repAt : date ; repSlot : créneau choisi ;
// ag : titre et lieu tels qu'affichés à la personne invitée, heure de fin (pour l'agenda, sans rouvrir le lien)
const RECUE_FIELDS=["id","from","to","occ","occFree","when","link","created","mc","rep","repAt","repSlot","ag","gr","th","ac"];
// th, ac : thème et couleur d'accent de l'invitation (couleurs de « Partager en story »), absents des anciennes entrées
// gr : réponse envoyée à une invitation de groupe (« o », « p » ou « n ») ; Oui = Acceptée, Non = Refusée, Peut-être = « Peut-être »
function validRecue(x){
  if(!x || typeof x!=="object" || Array.isArray(x) || Object.keys(x).some(k=>!RECUE_FIELDS.includes(k)) || !validCommun(x)) return false;
  if((x.th!==undefined && !THEMES.some(t=>t.id===x.th)) || (x.ac!==undefined && !ACCENTS.some(a=>a.id===x.ac))) return false;
  if(x.gr!==undefined && (!GRP_LINK.test(hashOf(x.link)) || !["o","p","n"].includes(x.gr) || (x.gr==="p" ? x.rep!==undefined : x.rep!==x.gr))) return false;
  if(x.rep===undefined) return x.repAt===undefined && x.repSlot===undefined && x.ag===undefined;
  const ag=x.ag, okAg = ag && typeof ag==="object" && !Array.isArray(ag) && Object.keys(ag).every(k=>["t","l","e"].includes(k))
    && typeof ag.t==="string" && ag.t.trim()!=="" && ag.t.length<=140 && typeof ag.l==="string" && ag.l.length<=160
    && typeof ag.e==="string" && (ag.e==="" || /^\d{2}:\d{2}$/.test(ag.e));
  return (x.rep==="o" || x.rep==="n") && typeof x.repAt==="string" && x.repAt.length<=30 && !isNaN(Date.parse(x.repAt))
    && (x.rep==="o" ? okAg && (x.repSlot===undefined || (Number.isInteger(x.repSlot) && x.repSlot>=0 && x.repSlot<x.when.length))
      : x.repSlot===undefined && ag===undefined);
}
const loadRecuesBrutes = () => lireListe(RECUES_KEY).filter(validRecue);
// Une invitation présente dans les Envoyées de cet appareil n'est jamais affichée en Reçues
function loadRecues(){
  const env=loadHistory();
  return loadRecuesBrutes().filter(x=>!recueIgnoree(x.link, x.link, env, [])).sort(byNewest);
}
function storeRecues(list){
  try{
    if(list.length) localStorage.setItem(RECUES_KEY, JSON.stringify(list.slice(0,RECUES_MAX)));
    else localStorage.removeItem(RECUES_KEY);
    return true;
  }catch(e){ return false; }
}
function noteTestee(long){
  try{
    const now=Date.now(), l=lireListe(TESTEES_KEY).filter(t=>typeof t.l==="string" && Number.isFinite(t.t) && now-t.t<TESTEE_DUREE && t.l!==long);
    l.unshift({l:long, t:now});
    localStorage.setItem(TESTEES_KEY, JSON.stringify(l.slice(0,20)));
  }catch(e){}
}
/* L'entrée est toujours reconstruite à partir du lien décodé et validé : ce qui est affiché correspond au lien */
function entryFrom(d, link, created=new Date().toISOString(), id=newId(), extra={}){
  const e={id, from:d.f, to:d.t, occ:d.o, when: d.sl ? d.sl.map(s=>[s[0],s[1]]) : [[d.d,d.h]], link, created};
  if(d.o==="libre" && d.of) e.occFree=d.of;
  if(d.mc===1) e.mc=1;
  if(shortId(link)){ e.long=extra.long; if(extra.jeton) e.jeton=extra.jeton; if(extra.gone) e.gone=true; }
  if(extra.img && extra.imgJeton){ e.img=extra.img; e.imgJeton=extra.imgJeton; }
  if(d.nz){ // l'identifiant vient du lien : le statut ne peut concerner que cette invitation
    e.nid=d.nz.slice(0,22);
    if(extra.njeton) e.njeton=extra.njeton;
    if(extra.rep){ e.rep=extra.rep; e.repAt=extra.repAt; if(extra.repSlot!==undefined) e.repSlot=extra.repSlot; }
  }
  if(extra.ok){ e.ok=extra.ok; if(extra.okSlot!==undefined) e.okSlot=extra.okSlot; }
  return e;
}
function loadHistory(){
  try{ const a=JSON.parse(localStorage.getItem(HIST_KEY)||"[]"); return Array.isArray(a) ? a.filter(validEntry).sort(byNewest) : []; }
  catch(e){ return []; }
}
function storeHistory(list){
  try{
    if(list.length) localStorage.setItem(HIST_KEY, JSON.stringify(list.slice(0,HIST_MAX)));
    else localStorage.removeItem(HIST_KEY);
    return true;
  }catch(e){ return false; }
}
/* Réponses reçues par notification (enregistrées par sw.js dans IndexedDB) : ajoutées à l'historique. true si quelque chose a changé */
async function syncReplies(){
  if(typeof indexedDB==="undefined") return false;
  let reps; try{ reps=await notifStore("reponses","readonly",st=>st.getAll()); }catch(e){ return false; }
  if(!Array.isArray(reps) || !reps.length) return false;
  let changed=false;
  const list=loadHistory().map(it=>{
    const r=it.nid && reps.find(x=>x && x.nid===it.nid);
    if(!r || it.rep) return it;
    const e={...it, rep:r.r==="o" ? "o" : "n", repAt:String(r.at||new Date().toISOString()).slice(0,30)};
    if(e.rep==="o" && Number.isInteger(r.s) && r.s>=0 && r.s<it.when.length) e.repSlot=r.s;
    if(!validEntry(e)) return it;
    changed=true; return e;
  });
  if(changed) storeHistory(list);
  return changed;
}
function histReply(it){
  if(it.rep){
    const w = it.rep==="o" && it.when.length>1 && it.repSlot!==undefined ? it.when[it.repSlot] : null;
    return `<p class="rep rep-${it.rep}">${Tx("Répondu : {reponse}", {reponse:it.rep==="o" ? Tx("Oui 🎉") : Tx("Non")})}${w ? ", "+Tx("{date} à {heure}", {date:esc(frDate(w[0])), heure:esc(frTime(w[1]))}) : ""}</p>`;
  }
  return it.nid ? `<p class="meta">${Tx("🔔 Notification activée sur cet appareil")}</p>` : "";
}
/* Demande au navigateur de ne pas effacer l'historique automatiquement */
function askPersist(){
  try{ navigator.storage?.persisted?.().then(p=>{ if(!p) return navigator.storage.persist(); }).catch(()=>{}); }catch(e){}
}
/* Invitation de groupe : l'entrée est bâtie à partir de l'invitation décodée et validée, avec ses deux liens */
function addGroupeToHistory(d, invite, orga){
  try{
    const e=entryFrom(d, invite); e.orga=orga;
    if(!validEntry(e)) return false;
    const list=loadHistory().filter(x=>x.link!==invite);
    list.unshift(e);
    if(!storeHistory(list)) return false;
    askPersist();
    return true;
  }catch(e){ return false; }
}
async function addToHistory(link, sh=null, notif=null){
  try{
    const e=entryFrom(await decodeData(linkData(link)), sh ? sh.link : link, undefined, undefined, {...(sh ? {long:link, jeton:sh.jeton} : {}), ...(notif ? {njeton:notif.jeton} : {})});
    link=e.link;
    if(!validEntry(e)) return false;
    const list=loadHistory().filter(x=>x.link!==link);
    list.unshift(e);
    if(!storeHistory(list)) return false;
    const long=invLink(e), recues=loadRecuesBrutes(), meme=x=>x.link===e.link || x.link===long;
    if(recues.some(meme)) storeRecues(recues.filter(x=>!meme(x)));
    askPersist();
    return true;
  }catch(e){ return false; }
}

function histOcc(it){ return it.occ==="libre" ? (it.occFree||Tx("Autre chose")) : Tx(OCC[it.occ].label); }
function histWhen(it){
  if(it.when.length===1) return Tx("{date} à {heure}", {date:frDate(it.when[0][0]), heure:frTime(it.when[0][1])});
  const short=iso=>{ const [y,m,d]=iso.split("-").map(Number); return new Date(y,m-1,d).toLocaleDateString(langLocale(),{weekday:"short",day:"numeric",month:"short"}); };
  return Tx("Au choix : {creneaux}", {creneaux:it.when.map(w=>`${short(w[0])} ${frTime(w[1])}`).join(", ")});
}
/* « Mes invitations » : deux onglets, Envoyées (créées sur cet appareil) et Reçues (ouvertes depuis leur lien).
   Onglet par défaut : Envoyées, sauf s'il est vide et qu'il y a des Reçues. Flèches gauche et droite : changer d'onglet. */
let histTab="";
/* Rendez-vous d'une invitation de l'historique. Acceptée : Oui reçu par notification ou noté à la main (Envoyées),
   Oui de la personne invitée sur cet appareil (Reçues). rdvSlot : le créneau du rendez-vous, ou null (pas acceptée,
   ou créneau pas encore connu parmi plusieurs). */
const rdvAccepte = (it, recue) => recue ? it.rep==="o" : it.rep==="o" || !!it.ok;
function rdvSlot(it, recue){
  if(!rdvAccepte(it, recue)) return null;
  const s = recue || it.rep==="o" ? it.repSlot : it.okSlot;
  return s!==undefined ? s : it.when.length===1 ? 0 : null;
}
// Heure insécable : « 12 h 30 » ne se coupe jamais en fin de ligne
// Rendez-vous passé (le lendemain du jour J) : plus d'agenda à proposer, il reste en souvenir
const rdvPasse = (it, s) => rebours(it.when[s][0], it.when[s][1]).etat==="passe";
const rdvQuand = (it, s) => Tx("{date} à {heure}", {date:frDate(it.when[s][0]), heure:frTime(it.when[s][1]).replace(/ /g, " ")});
function statutRecue(it){
  if(it.gr==="p") return `<p class="rep rep-n">${Tx("Peut-être")}</p>`;
  if(it.rep==="n") return `<p class="rep rep-n">${Tx("Refusée")}</p>`;
  if(it.rep!=="o") return "";
  const s=rdvSlot(it, true);
  return `<p class="rep rep-o">${Tx("Acceptée 🎉, {quand}", {quand:esc(s===null ? Tx("créneau à choisir dans l'invitation") : rdvQuand(it, s))})}</p>`;
}
/* Compte à rebours d'un rendez-vous accepté, en heure locale, calculé sur l'appareil.
   Avant le jour J : jours, heures, minutes, secondes. Le jour J : « C'est aujourd'hui ! » et le temps jusqu'à l'heure du
   rendez-vous, puis « C'est l'heure ! » jusqu'à minuit. Le lendemain : « Passé » (souvenir). Sans heure : « C'est aujourd'hui ! » toute la journée. */
function rebours(day, time, now=new Date()){
  const [Y,M,D]=day.split("-").map(Number), jour=new Date(Y,M-1,D), lendemain=new Date(Y,M-1,D+1);
  if(now>=lendemain) return {etat:"passe"};
  if(!time) return now>=jour ? {etat:"jour"} : {etat:"avant", ...decompte(jour-now)};
  const [h,m]=time.split(":").map(Number), debut=new Date(Y,M-1,D,h,m);
  if(now>=debut) return {etat:"heure"};
  return {etat: now>=jour ? "jour" : "avant", ...decompte(debut-now)};
}
function decompte(ms){ const t=Math.ceil(ms/1000); return {j:Math.floor(t/86400), h:Math.floor(t%86400/3600), m:Math.floor(t%3600/60), s:t%60}; }
const deux = n => String(n).padStart(2,"0");
// Chiffres qui défilent (cachés aux lecteurs d'écran) ; un texte équivalent pour eux, à la minute près
function reboursChiffres(r){
  const u=(n,l)=>`<span class="rb-u"><b>${deux(n)}</b> ${l}</span>`;
  return (r.j ? `<span class="rb-u"><b>${r.j}</b> ${Tx("j")}</span>` : "") + u(r.h,Tx("h")) + u(r.m,Tx("min")) + u(r.s,Tx("s"));
}
function reboursParle(r){
  if(!r.j && !r.h && !r.m) return Tx("Dans moins d'une minute");
  const p=[];
  if(r.j) p.push(r.j>1 ? Tx("{n} jours", {n:r.j}) : Tx("{n} jour", {n:r.j}));
  if(r.h) p.push(r.h>1 ? Tx("{n} heures", {n:r.h}) : Tx("{n} heure", {n:r.h}));
  if(r.m || !p.length) p.push(r.m>1 ? Tx("{n} minutes", {n:r.m}) : Tx("{n} minute", {n:r.m}));
  return Tx("Dans {duree}", {duree:p.length>1 ? Tx("{liste} et {dernier}", {liste:p.slice(0,-1).join(", "), dernier:p.at(-1)}) : p[0]});
}
/* Chatons d'une carte acceptée (invitation avec chatons) : attente, accessoire de la famille le jour J, endormis dans les
   souvenirs (app/mascotte-souvenirs.js, peint après l'affichage par mcHistPeindre ; décoratif, aria-hidden) */
const mcHistFam = it => it.mc===1 ? mcFamille({mc:1, o:it.occ}) : null;
const mcHistHTML = (it, s) => mcHistFam(it) ? `<div class="hist-chatons" aria-hidden="true" data-mc-fam="${mcHistFam(it)}" data-mc-etat="${rebours(it.when[s][0], it.when[s][1]).etat}"></div>` : "";
function mcHistPeindre(){
  const fams=[...new Set($$(".hist-chatons[data-mc-fam]").map(z=>z.dataset.mcFam))]; if(!fams.length) return;
  need("mascotte").then(()=>Promise.all([...fams.map(f=>need(mcFichier(f))), need("mascotteSouvenirs")]))
    .then(()=>{ if(location.hash==="#mes-invitations") MascotteSouvenirs.peindre(REDUCED_ANIM ? "0" : "d"); }).catch(()=>{});
}
function reboursHTML(it, s, now=new Date()){
  const [day,time]=it.when[s], r=rebours(day, time, now);
  const corps = r.etat==="passe" ? `<p class="rb-titre rb-passe">${Tx("Passé")}</p><p class="rb-sous">${Tx("Souvenir du {date}", {date:esc(frDate(day))})}</p>`
    : r.etat==="heure" ? `<p class="rb-titre">${Tx("C'est l'heure !")}</p>`
    : `<p class="rb-titre">${r.etat==="jour" ? Tx("C'est aujourd'hui !") : Tx("Dans")}</p>${r.h===undefined ? "" : `<p class="rb-chiffres" aria-hidden="true">${reboursChiffres(r)}</p><p class="sr rb-sr">${reboursParle(r)}</p>`}`;
  return `<div class="hist-rebours" data-rdv="${esc(day)}T${esc(time||"")}" data-etat="${r.etat}">${corps}</div>`;
}
/* Un seul minuteur pour la page, une fois par seconde : seules les cartes visibles sont mises à jour, rien quand l'onglet
   est caché ; il s'arrête tout seul quand on quitte « Mes invitations ». Un changement d'étape (jour J, l'heure, passé) refait la carte. */
let reboursTimer=0, reboursVus=null;
function startRebours(){
  clearInterval(reboursTimer); reboursVus?.disconnect(); reboursVus=null;
  const visibles=new Set();
  const suivre=c=>{ if(reboursVus) reboursVus.observe(c); else visibles.add(c); };
  if(typeof IntersectionObserver!=="undefined")
    reboursVus=new IntersectionObserver(es=>es.forEach(e=>{ if(e.isIntersecting) visibles.add(e.target); else visibles.delete(e.target); }));
  $$(".hist-rebours").forEach(suivre);
  if(!visibles.size && !reboursVus) return;
  reboursTimer=setInterval(()=>{
    if(location.hash!=="#mes-invitations" && !RECAP_HASH.test(location.hash)){ clearInterval(reboursTimer); reboursVus?.disconnect(); return; }
    if(document.hidden) return;
    const now=new Date();
    for(const c of [...visibles]){
      if(!c.isConnected){ visibles.delete(c); continue; }
      const [day,time]=c.dataset.rdv.split("T"), r=rebours(day, time, now);
      if(r.etat!==c.dataset.etat){
        const box=document.createElement("div"); box.innerHTML=reboursHTML({when:[[day,time]]}, 0, now);
        const n=box.firstElementChild; c.replaceWith(n); visibles.delete(c); reboursVus?.unobserve(c); suivre(n); continue;
      }
      const ch=$(".rb-chiffres",c); if(ch) ch.innerHTML=reboursChiffres(r);
      const sr=$(".rb-sr",c); if(sr){ const t=reboursParle(r); if(sr.textContent!==t) sr.textContent=t; }
    }
  },1000);
}
// « Ajouter à mon agenda » : fichier .ics (alerte 3 h avant) ; sur Android, Google Agenda en plus (sans l'alerte, qu'un lien ne peut pas fixer)
const agendaBtns = () => `<button type="button" class="btn sm" data-act="cal">${Tx("Ajouter à mon agenda")}</button>${isAndroid() ? `<button type="button" class="linkbtn" data-act="gcal">${Tx("Google Agenda")}</button>` : ""}`;
function histCardEnv(it){
  if(it.orga) return histCardGroupe(it);
  const s=rdvSlot(it, false);
  return `
        <li data-id="${esc(it.id)}">
          <p class="who">${Tx("Pour {pour}", {pour:esc(it.to)})}</p>
          ${histReply(it)}
          ${!it.rep && it.ok ? `<p class="rep rep-o">${s===null ? Tx("Acceptée 🎉") : Tx("Acceptée 🎉, {quand}", {quand:esc(rdvQuand(it, s))})}</p>` : ""}
          ${s!==null ? mcHistHTML(it, s) + reboursHTML(it, s) : ""}
          ${s!==null ? `<div data-rdv3-slot="e:${esc(it.id)}">${rdv3HTML("e:"+it.id)}</div>` : ""}
          <p class="meta">${Tx("De {de} · {occasion}", {de:esc(it.from), occasion:esc(histOcc(it))})}</p>
          <p class="meta">${esc(histWhen(it))}</p>
          <p class="meta">${Tx("Créée le {date}", {date:esc(new Date(it.created).toLocaleDateString(langLocale(),{day:"numeric",month:"long",year:"numeric"}))})}</p>
          ${it.long ? `<p class="meta">${it.gone ? Tx("Lien court supprimé en ligne : le lien complet reste dans ton historique") : Tx("Lien court, chiffré")}</p>` : ""}
          <div class="acts">
            <button type="button" class="btn sm primary" data-act="copy">${Tx("Copier le lien")}</button>
            <button type="button" class="btn sm" data-act="open">${Tx("Ouvrir")}</button>
            <button type="button" class="btn sm" data-act="dup">${Tx("Dupliquer")}</button>
            <button type="button" class="btn sm ghost" data-act="del">${Tx("Retirer de l'historique")}</button>
            ${it.jeton && !it.gone ? `<button type="button" class="btn sm danger" data-act="unpub">${Tx("Supprimer le lien en ligne")}</button>` : ""}
          </div>
          ${s!==null || !it.rep ? `<div class="acts">
            ${s!==null && !rdvPasse(it, s) ? agendaBtns() : ""}
            ${!it.rep && !it.ok ? `<button type="button" class="btn sm" data-act="ok">${Tx("Marquer comme acceptée")}</button>` : ""}
            ${!it.rep && it.ok ? `<button type="button" class="linkbtn" data-act="unok">${Tx("Annuler « acceptée »")}</button>` : ""}
          </div>` : ""}
        </li>`;
}
/* Invitation de groupe : pastille « Groupe » ; les réponses se lisent avec le lien organisateur (tableau de bord) */
// « 8 oui, 3 peut-être, 2 non » (le dernier relevé du tableau de bord)
const grsTexte = g => Tx("{o} oui, {p} peut-être, {n} non", {o:g.o, p:g.p, n:g.n});
function histCardGroupe(it){
  return `
        <li data-id="${esc(it.id)}">
          <p class="who">${Tx("Pour {pour}", {pour:esc(it.to)})} <span class="tag-groupe">${Tx("Groupe")}</span></p>
          ${it.grs ? `<p class="rep">${grsTexte(it.grs)}</p>` : ""}
          <p class="meta">${Tx("De {de} · {occasion}", {de:esc(it.from), occasion:esc(histOcc(it))})}</p>
          <p class="meta">${esc(histWhen(it))}</p>
          <p class="meta">${Tx("Créée le {date}", {date:esc(new Date(it.created).toLocaleDateString(langLocale(),{day:"numeric",month:"long",year:"numeric"}))})}</p>
          <div class="acts">
            <button type="button" class="btn sm primary" data-act="voir">${Tx("Voir les réponses")}</button>
            <button type="button" class="btn sm" data-act="copy">${Tx("Copier le lien")}</button>
            <button type="button" class="btn sm" data-act="qr">${Tx("QR code du lien invités")}</button>
            <button type="button" class="btn sm" data-act="orga">${Tx("Copier le lien organisateur")}</button>
            <button type="button" class="btn sm ghost" data-act="del">${Tx("Retirer de l'historique")}</button>
          </div>
        </li>`;
}
// Réponse à un groupe envoyée depuis cet appareil (son identifiant et son jeton sont gardés : app/groupe-invite.js, GRP_REP_KEY)
function aReponduGroupe(link){
  const g=GRP_LINK.exec(hashOf(link)); if(!g) return "";
  try{ const x=JSON.parse(localStorage.getItem("ose-groupe-rep")||"{}"); return x && typeof x==="object" && x[g[1]] ? g[1] : ""; }catch(e){ return ""; }
}
/* « Partager en story » depuis une Reçue acceptée : mêmes données que juste après le Oui (storyInfo, index.html) */
function storyInfoRecue(b){
  const id=b.closest("li[data-id]")?.dataset.id, it=loadRecues().find(x=>x.id===id); if(!it || it.rep!=="o") return null;
  return storyInfo({th:it.th||OCC[it.occ]?.theme, ac:it.ac, o:it.occ, mc:it.mc, f:it.from}, !!it.gr);
}
function histCardRecue(it){
  return `
        <li data-id="${esc(it.id)}">
          <p class="who">${Tx("De {de}", {de:esc(it.from)})}</p>
          ${statutRecue(it)}
          ${rdvSlot(it, true)!==null ? mcHistHTML(it, rdvSlot(it, true)) + reboursHTML(it, rdvSlot(it, true)) + `<div data-rdv3-slot="r:${esc(it.id)}">${rdv3HTML("r:"+it.id)}</div>` : ""}
          <p class="meta">${Tx("Pour {pour}", {pour:esc(it.to)})}</p>
          <p class="meta">${esc(histOcc(it))}</p>
          <p class="meta">${esc(histWhen(it))}</p>
          <p class="meta">${Tx("Ouverte le {date}", {date:esc(new Date(it.created).toLocaleDateString(langLocale(),{day:"numeric",month:"long",year:"numeric"}))})}</p>
          <div class="acts">
            <button type="button" class="btn sm primary" data-act="open">${Tx("Ouvrir")}</button>
            ${rdvSlot(it, true)!==null && !rdvPasse(it, rdvSlot(it, true)) ? agendaBtns() : ""}
            ${it.rep==="o" ? storyBtnHTML("recue", "btn sm") : ""}
            ${aReponduGroupe(it.link) ? `<button type="button" class="btn sm" data-act="retirer">${Tx("Supprimer ma réponse")}</button>` : ""}
            <button type="button" class="btn sm ghost" data-act="del">${Tx("Retirer de l'historique")}</button>
          </div>
        </li>`;
}
/* « Me rappeler 3 h avant » sur les cartes acceptées : état lu sur l'appareil, puis la case de chaque carte est refaite seule */
function rdv3Carte(cle){
  const z=document.querySelector(`[data-rdv3-slot="${cle}"]`); if(!z) return;
  const f=document.activeElement && document.activeElement.dataset && document.activeElement.dataset.rdv3===cle;
  z.innerHTML=rdv3HTML(cle); if(f) z.querySelector("[data-rdv3]")?.focus();
}
async function syncRdv3Hist(list, recues){
  for(const it of list){
    const s=rdvSlot(it, recues); if(s===null) continue;
    const cle=(recues ? "r:" : "e:")+it.id;
    await syncRdv3(cle, rdvMs(it.when[s][0], it.when[s][1]));
    if(location.hash!=="#mes-invitations") return;
    rdv3Carte(cle);
  }
}
/* « Supprimer ma réponse » depuis les Reçues : confirmation, suppression en ligne avec le jeton gardé ici, puis la carte perd son statut */
async function retirerRecue(it){
  const gid=aReponduGroupe(it.link); if(!gid) return;
  if(!await confirmSheet(Tx("Supprimer ta réponse ?"), Tx("Ta réponse sera effacée en ligne : {de} ne la verra plus. Tu pourras en envoyer une nouvelle depuis le lien tant que les réponses sont ouvertes.", {de:it.from}), Tx("Supprimer ma réponse"))) return;
  try{ await Promise.all([need("groupeCommun"), need("groupeInvite")]); }catch(e){ toast(Tx("La suppression n'a pas abouti. Vérifie ta connexion, puis réessaie.")); return; }
  const mien=grpMesReponses()[gid], r = mien ? await grpRetirer(gid, mien.rid, mien.jeton) : "introuvable";
  if(!["ok","introuvable","supprime","expire"].includes(r)){ toast(Tx("La suppression n'a pas abouti. Vérifie ta connexion, puis réessaie.")); return; }
  grpGarder(gid, null);
  cancelRdv3("r:"+it.id); delete rdv3St["r:"+it.id];
  storeRecues(loadRecuesBrutes().map(x=>{ if(x.id!==it.id) return x; const { rep, repAt, repSlot, ag, gr, ...reste }=x; return reste; }));
  renderHistory(); toast(Tx("Ta réponse a été supprimée."));
}
/* Plusieurs invitations : une à la fois, en glissant de gauche à droite (défilement natif du navigateur, cartes calées),
   la suivante dépasse un peu ; « Précédente » / « Suivante » (44 px) et « 2 sur 7 » dessous, pour le clavier et les
   lecteurs d'écran. La position est gardée par onglet quand l'écran est refait (après « Marquer comme acceptée »…). */
const histPos={envoyees:0, recues:0};
function histListeHTML(list, recues){
  const cartes=list.map(recues ? histCardRecue : histCardEnv);
  if(list.length<2) return `<ul class="hist" id="histList">${cartes.join("")}</ul>`;
  const n=list.length, nom = recues ? Tx("Invitations reçues") : Tx("Invitations envoyées");
  return `<ul class="hist hist-defile" id="histList" aria-roledescription="${Tx("carrousel")}" aria-label="${nom}">${
      cartes.map((c,i)=>c.replace("<li ", `<li aria-roledescription="${Tx("diapositive")}" aria-label="${Tx("{n} sur {total}", {n:i+1, total:n})}" `)).join("")}</ul>
    <div class="defile-nav">
      <button type="button" class="btn sm" id="defPrec">${Tx("Précédente")}</button>
      <span class="defile-pos" id="defPos" aria-live="polite">${Tx("{n} sur {total}", {n:1, total:n})}</span>
      <button type="button" class="btn sm" id="defSuiv">${Tx("Suivante")}</button>
    </div>`;
}
function bindDefile(recues){
  const ul=$("#histList.hist-defile"); if(!ul || !ul.children || !ul.children.length) return;
  const cartes=[...ul.children], tab = recues ? "recues" : "envoyees", n=cartes.length;
  const lisse = REDUCED_ANIM ? "auto" : "smooth";
  // Carte affichée : celle dont le bord gauche est le plus près du bord gauche de la liste
  const actuelle = () => { let best=0, d=Infinity; cartes.forEach((c,i)=>{ const x=Math.abs(c.offsetLeft-ul.offsetLeft-ul.scrollLeft); if(x<d){ d=x; best=i; } }); return best; };
  const maj = i => { histPos[tab]=i; $("#defPos").textContent=Tx("{n} sur {total}", {n:i+1, total:n}); $("#defPrec").disabled = i===0; $("#defSuiv").disabled = i===n-1; };
  const aller = (i, comment=lisse) => { i=Math.max(0, Math.min(n-1, i)); ul.scrollTo({left: cartes[i].offsetLeft-ul.offsetLeft, behavior: comment}); maj(i); };
  let attente=0;
  ul.addEventListener("scroll", ()=>{ cancelAnimationFrame(attente); attente=requestAnimationFrame(()=>maj(actuelle())); }, {passive:true});
  $("#defPrec").addEventListener("click", ()=>aller(actuelle()-1));
  $("#defSuiv").addEventListener("click", ()=>aller(actuelle()+1));
  ul.addEventListener("keydown", e=>{
    if(e.target.closest("input,textarea") || (e.key!=="ArrowLeft" && e.key!=="ArrowRight")) return;
    e.preventDefault(); aller(actuelle() + (e.key==="ArrowRight" ? 1 : -1));
  });
  aller(Math.min(histPos[tab], n-1), "auto"); // retour à la carte où l'on était
}
function renderHistory(){
  setTheme("base","n");
  document.title = Tx("Mes invitations — Ose Demander");
  const env=loadHistory(), rec=loadRecues();
  if(!histTab) histTab = !env.length && rec.length ? "recues" : "envoyees";
  const recues = histTab==="recues", list = recues ? rec : env;
  const tab=(id, label, n)=>`<button type="button" role="tab" id="tab-${id}" data-tab="${id}" aria-controls="histPanel" aria-selected="${histTab===id}" tabindex="${histTab===id?0:-1}">${label}<span class="tab-n">${n}</span></button>`;
  $("#app").innerHTML = `
  <div class="wrap">
    ${topHTML(true, "#")}
    <section class="panel">
      <h2 tabindex="-1">${Tx("Mes invitations")}</h2>
      <p class="lead">${Tx("Ton historique reste uniquement sur cet appareil.")}</p>
      ${isStandalone() ? "" : `<p class="tip">${Tx("💡 Installe l'appli pour mieux conserver ton historique.")}</p>`}
      <div class="seg hist-tabs" role="tablist" aria-label="${Tx("Mes invitations")}">${tab("envoyees",Tx("Envoyées"),env.length)}${tab("recues",Tx("Reçues"),rec.length)}</div>
      <div id="histPanel" role="tabpanel" aria-labelledby="tab-${histTab}">
      ${recues ? `<div class="hist-scan"><p class="hint">${Tx("Les invitations que tu ouvres sont gardées ici, sur cet appareil seulement. Personne n'en est averti.")}</p>${scanBtnHTML("scan-discret")}</div>` : ""}
      ${list.length ? histListeHTML(list, recues)
        : recues ? `<p class="empty">${Tx("Aucune invitation reçue pour l'instant.")}<br>${Tx("Quand tu ouvres une invitation, elle s'ajoute ici.")}</p>`
        : `<p class="empty">${Tx("Aucune invitation pour l'instant.")}<br>${Tx("Quand tu cliques sur « Créer mon lien », elle s'ajoute ici.")}</p>`}
      </div>
      <div class="hist-tools">
        ${env.length || rec.length ? `<button type="button" class="btn sm" id="histExport">${Tx("Exporter mon historique")}</button>` : ""}
        <button type="button" class="btn sm" id="histImport">${Tx("Importer un historique")}</button>
        ${list.length ? `<button type="button" class="btn sm danger" id="histClear">${Tx("Tout effacer")}</button>` : ""}
      </div>
      <input type="file" id="histFile" accept=".json,application/json" class="hidden">
      <p class="hint">${Tx("L'export crée un fichier .json à garder pour toi : il contient tes liens, donc tes invitations envoyées et reçues, et de quoi supprimer tes liens courts. Pratique pour changer de téléphone ou passer du navigateur à l'appli.")}</p>
    </section>
    <p class="foot">${Tx("Rien n'est envoyé en ligne : l'historique est enregistré dans ce navigateur.")}<br><a href="${urlL("mentions-legales.html#historique")}">${Tx("En savoir plus")}</a><br><a href="#exemple">${Tx("Revoir l'exemple")}</a></p>
  </div>`;
  refreshInstall();
  bindSound(true);
  syncReplies().then(ch=>{ if(ch && location.hash==="#mes-invitations") renderHistory(); });
  startRebours();
  mcHistPeindre();
  if($(".panel .empty")) mcEcran(".panel .empty", "vide");
  bindDefile(recues);
  syncRdv3Hist(list, recues);

  const tabs=$$(".hist-tabs [role=tab]");
  const choisir=id=>{ if(id===histTab) return; histTab=id; renderHistory(); $(`#tab-${id}`)?.focus(); };
  tabs.forEach((b,i)=>{
    b.addEventListener("click",()=>choisir(b.dataset.tab));
    b.addEventListener("keydown",e=>{
      if(e.key!=="ArrowRight" && e.key!=="ArrowLeft") return;
      e.preventDefault(); choisir(tabs[(i+(e.key==="ArrowRight"?1:tabs.length-1))%tabs.length].dataset.tab);
    });
  });
  // « Me rappeler 3 h avant » : le texte de la notification (titre, lieu) est lu au moment de cocher et reste sur l'appareil
  $("#histList")?.addEventListener("change", e=>{
    const c=e.target.closest("[data-rdv3]"); if(!c) return;
    const cle=c.dataset.rdv3, id=cle.slice(2), rec=cle[0]==="r", it=(rec ? loadRecuesBrutes() : loadHistory()).find(x=>x.id===id);
    const s = it ? rdvSlot(it, rec) : null; if(s===null){ renderHistory(); return; }
    const texte=async()=>{ const ev = rec ? eventRecue(it) : await eventEnvoyee(it); return {titre:ev.title, lieu:ev.loc}; };
    setRdv3(cle, c.checked, rdvMs(it.when[s][0], it.when[s][1]), texte, ()=>rdv3Carte(cle));
  });
  $("#histList")?.addEventListener("click", async e=>{
    const b=e.target.closest("[data-act]"); if(!b) return;
    const id=b.closest("[data-id]").dataset.id;
    if(recues){
      const it=loadRecuesBrutes().find(x=>x.id===id);
      if(!it){ renderHistory(); return; }
      if(b.dataset.act==="open"){ if(it.rep || it.gr) location.hash="#fiche=r-"+it.id; else location.assign(it.link); } // répondue : la carte récap ; sinon l'invitation
      if(b.dataset.act==="cal" || b.dataset.act==="gcal") agendaHist(eventRecue(it), b.dataset.act);
      if(b.dataset.act==="retirer") retirerRecue(it);
      if(b.dataset.act==="del"){
        cancelRdv3("r:"+id);
        if(storeRecues(loadRecuesBrutes().filter(x=>x.id!==id))){ renderHistory(); toast(Tx("Invitation retirée de l'historique")); }
        else toast(Tx("Impossible de modifier l'historique sur cet appareil"));
      }
      return;
    }
    const it=loadHistory().find(x=>x.id===id);
    if(!it){ renderHistory(); return; }
    switch(b.dataset.act){
      case "orga": toast(await copyText(it.orga) ? Tx("Lien organisateur copié : garde-le pour toi") : Tx("Copie impossible")); break;
      case "voir": location.hash="#groupe="+GRP_LINK.exec(hashOf(it.link))[1]; break;
      case "qr": { let ctx=null; try{ ctx=await grpImageCtx(it); }catch(err){} if(ctx) openImageSheet(b, ctx); else toast(IMG_UNAVAILABLE()); break; }
      case "copy": { const l=it.gone ? it.long : it.link; toast(await copyText(l) ? (it.gone ? Tx("Lien complet copié (le lien court a été supprimé)") : Tx("Lien copié")) : Tx("Copie impossible")); break; }
      case "open": location.hash="#fiche=e-"+it.id; break; // carte de suivi
      case "dup": duplicateInvitation(it); break;
      case "cal": case "gcal": try{ agendaHist(await eventEnvoyee(it), b.dataset.act); }catch(err){ toast(Tx("Impossible de relire ce lien")); } break;
      case "ok": {
        // Plusieurs créneaux : on demande lequel
        let slot=0;
        if(it.when.length>1){ slot=await choixSheet(Tx("Quel créneau ?"), Tx("Choisis le créneau accepté par {pour}.", {pour:it.to}), it.when.map((_,i)=>rdvQuand(it, i))); if(slot===null) return; }
        if(storeHistory(loadHistory().map(x=>x.id===id ? { ...x, ok:new Date().toISOString(), okSlot:slot } : x))){ renderHistory(); toast(Tx("Invitation marquée comme acceptée")); }
        else toast(Tx("Impossible de modifier l'historique sur cet appareil"));
        break;
      }
      case "unok":
        cancelRdv3("e:"+id); delete rdv3St["e:"+id];
        if(storeHistory(loadHistory().map(x=>{ if(x.id!==id) return x; const { ok, okSlot, ...reste }=x; return reste; }))){ renderHistory(); toast(Tx("Ce n'est plus marqué comme acceptée")); }
        else toast(Tx("Impossible de modifier l'historique sur cet appareil"));
        break;
      case "unpub": unpublishShort(it); break;
      case "del":
        if(it.nid && it.njeton && !it.rep) cancelNotif(it.nid, it.njeton); // plus de statut à afficher : plus de notification
        cancelRdv3("e:"+id);
        if(storeHistory(loadHistory().filter(x=>x.id!==id))){ renderHistory(); toast(Tx("Invitation retirée de l'historique")); }
        else toast(Tx("Impossible de modifier l'historique sur cet appareil"));
        break;
    }
  });
  $("#histExport")?.addEventListener("click", exportHistory);
  $("#histImport").addEventListener("click", ()=>$("#histFile").click());
  $("#histFile").addEventListener("change", e=>{ importHistory(e.target.files[0]); e.target.value=""; });
  $("#histClear")?.addEventListener("click", async()=>{
    const n=list.length;
    const ok=await confirmSheet(Tx("Tout effacer ?"),
      recues ? (n>1 ? Tx("Les {n} invitations reçues de cet appareil seront retirées de l'historique. Les liens continueront de fonctionner. Exporte ton historique avant si tu veux le garder.", {n}) : Tx("L'invitation reçue de cet appareil sera retirée de l'historique. Les liens continueront de fonctionner. Exporte ton historique avant si tu veux le garder."))
        : (n>1 ? Tx("Les {n} invitations envoyées de cet appareil seront retirées de l'historique. Les liens continueront de fonctionner. Exporte ton historique avant si tu veux le garder.", {n}) : Tx("L'invitation envoyée de cet appareil sera retirée de l'historique. Les liens continueront de fonctionner. Exporte ton historique avant si tu veux le garder.")),
      Tx("Tout effacer"));
    if(!ok) return;
    for(const it of list) cancelRdv3((recues ? "r:" : "e:")+it.id);
    if(recues){
      if(storeRecues([])){ renderHistory(); toast(Tx("Invitations reçues effacées")); }
      else toast(Tx("Impossible d'effacer l'historique sur cet appareil"));
      return;
    }
    for(const it of loadHistory()) if(it.nid && it.njeton && !it.rep) cancelNotif(it.nid, it.njeton);
    if(storeHistory([])){ renderHistory(); toast(Tx("Invitations envoyées effacées")); }
    else toast(Tx("Impossible d'effacer l'historique sur cet appareil"));
  });
}
/* « Supprimer le lien en ligne » : le contenu chiffré est effacé chez le service des liens courts, avec le jeton gardé ici.
   Le lien court affichera « Cette invitation a été supprimée » ; l'invitation reste dans l'historique avec son lien complet. */
async function unpublishShort(it){
  const ok=await confirmSheet(Tx("Supprimer le lien en ligne ?"),
    it.img ? Tx("Le lien court envoyé à {pour} ne s'ouvrira plus : il affichera « Cette invitation a été supprimée », tout comme le QR code de l'image. Le contenu chiffré est effacé tout de suite. L'invitation reste dans ton historique, avec son lien complet.", {pour:it.to})
      : Tx("Le lien court envoyé à {pour} ne s'ouvrira plus : il affichera « Cette invitation a été supprimée ». Le contenu chiffré est effacé tout de suite. L'invitation reste dans ton historique, avec son lien complet.", {pour:it.to}),
    Tx("Supprimer le lien"));
  if(!ok) return;
  const r=await deleteShort(shortId(it.link), it.jeton);
  if(it.img && it.imgJeton) await deleteShort(shortId(it.img), it.imgJeton); // le lien de l'image aussi
  if(r==="ok" || r==="deja" || r==="introuvable"){
    storeHistory(loadHistory().map(x=>x.id===it.id ? {...x, gone:true} : x));
    renderHistory(); toast(r==="ok" ? Tx("Lien en ligne supprimé") : Tx("Ce lien n'est déjà plus en ligne"));
  }
  else toast(r==="jeton" ? Tx("Suppression refusée : ce lien n'a pas été créé sur cet appareil") : Tx("Le service des liens courts ne répond pas : réessaie plus tard"));
}
function confirmSheet(title, text, okLabel){
  return new Promise(resolve=>{
    const d=document.createElement("div"); d.className="sheet"; d.setAttribute("role","dialog"); d.setAttribute("aria-modal","true"); d.setAttribute("aria-label",title);
    d.innerHTML=`<div class="sheet-card"><h3>${esc(title)}</h3><p>${esc(text)}</p>
      <div class="btns"><button type="button" class="btn" data-r="0">${Tx("Annuler")}</button><button type="button" class="btn primary" data-r="1">${esc(okLabel)}</button></div></div>`;
    const onKey=e=>{ if(e.key==="Escape") close(false); };
    const close=v=>{ d.remove(); document.removeEventListener("keydown",onKey); resolve(v); };
    d.addEventListener("click",e=>{ if(e.target===d) return close(false); const b=e.target.closest("[data-r]"); if(b) close(b.dataset.r==="1"); });
    document.addEventListener("keydown",onKey);
    document.body.appendChild(d); $("[data-r='0']",d).focus();
  });
}
/* Dupliquer : on relit le lien pour pré-remplir tout le formulaire */
async function duplicateInvitation(it){
  let d; try{ d=await decodeData(linkData(invLink(it))); }catch(e){ toast(Tx("Impossible de relire ce lien")); return; }
  const blank={v:"v",x:"",h:"",at:""};
  const unpack=x=>{
    if(!x) return {...blank};
    if(x.v==="v") return {...blank, x:x.x};
    if(x.v==="r"){ let val=""; try{ val=unscramble(x.e).slice(0,120); }catch(e){} return {v:"r",x:val,h:x.h||"",at:x.at}; }
    return {v:"s",x:"",h:x.h||"",at:""};
  };
  const o=OCC[d.o];
  Object.assign(S,{
    step:4, tpl:"", preset:{}, moreOpen:false, open:new Set(), err:"", errSec:"", // ouvre directement l'aperçu
    from:d.f, to:d.t, occ:d.o, occFree:d.of||"", theme:d.th, themeManual:!o||d.th!==o.theme, anim:d.an||"n",
    mode:d.p?"prog":"one", act:unpack(d.a), lieu:unpack(d.l), details:d.dt||"",
    steps:d.p ? d.p.map(st=>{
      if(st.v==="v") return {h:st.h, a:st.a, l:st.l||"", v:"v", hint:"", at:""};
      if(st.v==="r"){ let x={}; try{ const p=JSON.parse(unscramble(st.e)); if(p && typeof p==="object") x=p; }catch(e){}
        return {h:st.h, a:String(x.a||"").slice(0,80), l:String(x.l||"").slice(0,120), v:"r", hint:st.i||"", at:st.at}; }
      return {h:st.h, a:"", l:"", v:"s", hint:st.i||"", at:""};
    }) : [{h:"",a:"",l:"",v:"v",hint:"",at:""}],
    end:d.en||"", meet:d.me||"", bring:d.br||"",
    choose:!!d.sl, date:d.sl?"":d.d, time:d.sl?"":d.h,
    slots:d.sl ? d.sl.map(s=>({d:s[0],t:s[1]})) : [{d:"",t:""},{d:"",t:""}],
    q:d.q, qEdited:!o||d.q!==o.q, msg:d.m||"", hidden:!!d.mh,
    no:d.n, tone:d.tn||"taquin", ch:d.c, chId:d.ci||"", link:"",
    ac:d.ac||"", em:d.em||"", sg:d.sg||"", snd:d.so!==0, chatons:d.mc===1
  });
  location.hash=""; // retour au formulaire (voir route)
  window.scrollTo({top:0});
  toast(Tx("Invitation dupliquée : modifie ce que tu veux"));
}
/* Agenda d'une invitation envoyée : ce que la personne qui l'a créée a écrit (les « Révélé plus tard » déchiffrés ;
   une « Surprise » n'est jamais dans le lien, elle reste « Surprise »). */
async function eventEnvoyee(it){
  const d=await decodeData(linkData(invLink(it))), s=rdvSlot(it, false);
  const vrai=x=>{ if(!x) return ""; if(x.v==="v") return x.x; if(x.v==="r"){ try{ return unscramble(x.e).slice(0,120); }catch(e){} } return ""; };
  const title=Tx("{activite} avec {de}", {activite:d.p ? Tx("Journée") : (vrai(d.a) || Tx("Surprise")), de:d.t});
  return rdvEvent(it.when[s][0], it.when[s][1], d.en, title, d.p ? (d.me||"") : vrai(d.l), Tx("{occasion}. Invitation créée avec Ose Demander.", {occasion:histOcc(it)})+"\n\n"+Tx("Ton invitation : {lien}", {lien:invLink(it)}), invLink(it));
}
// Agenda d'une invitation reçue : ce que la personne invitée a vu au moment du Oui (ag), sans rouvrir le lien
function eventRecue(it){
  const s=rdvSlot(it, true);
  return rdvEvent(it.when[s][0], it.when[s][1], it.ag.e, it.ag.t, it.ag.l, Tx("{occasion}. Invitation reçue avec Ose Demander.", {occasion:histOcc(it)})+"\n\n"+Tx("Ton invitation : {lien}", {lien:it.link}), it.link);
}
/* ---------- Carte récap (« Ouvrir » dans Mes invitations) ----------
   Reçue avec une réponse (Oui, non, peut-être) ou Envoyée : une carte aux couleurs de l'invitation, sans rejouer l'animation.
   Reçue sans réponse : « Ouvrir » rejoue l'invitation (dans le même onglet), la personne ne l'a pas terminée.
   La question, le message et les détails viennent du lien relu ici (lien complet : sur l'appareil ; lien court : relu en ligne,
   comme à l'ouverture) ; hors connexion ou lien expiré, la carte montre ce que l'historique garde. Les surprises restent cachées,
   le message caché jusqu'au Oui ne se montre qu'après un Oui. « Revoir l'animation » : revisionnage en lecture seule (REVOIR). */
let recapJob=0;
async function recapLire(link){
  const h=hashOf(link), mi=h.match(/^#i=(.+)$/), ms=h.match(GRP_HASH) || h.match(SHORT_HASH);
  const code = mi ? mi[1] : ms ? await readShort(ms[1], ms[2]) : "";
  if(!code) return null;
  const d=await decodeData(code); // sanitize, comme à l'ouverture
  if(d.gp && !GRP_HASH.test(h)) delete d.gp;
  return d;
}
const recapDate = iso => new Date(iso).toLocaleDateString(langLocale(), {day:"numeric", month:"long", year:"numeric"});
// [état, titre, sous-titre] ; état : o (oui), n (non), p (peut-être), a (en attente)
function recapStatut(it, rec){
  if(rec){
    const r=it.gr || it.rep, quand=it.repAt ? Tx("Réponse donnée le {date}", {date:esc(recapDate(it.repAt))}) : "";
    return r==="o" ? ["o", Tx("Tu as accepté 🎉"), quand] : r==="p" ? ["p", Tx("Tu as répondu peut-être"), quand] : ["n", Tx("Tu as refusé"), quand];
  }
  if(it.rep) return [it.rep, it.rep==="o" ? Tx("Acceptée 🎉") : Tx("Refusée"), Tx("Réponse reçue le {date}", {date:esc(recapDate(it.repAt))})];
  if(it.ok) return ["o", Tx("Acceptée 🎉"), Tx("Notée comme acceptée le {date}", {date:esc(recapDate(it.ok))})];
  return ["a", Tx("En attente de réponse"), it.nid ? Tx("🔔 Notification activée sur cet appareil") : ""];
}
function recapDetails(it, rec, d){
  const s=rdvSlot(it, rec);
  let h=`<div class="d-row"><small>${Tx("Quand")}</small><strong>${esc(s!==null ? rdvQuand(it, s) : histWhen(it))}</strong>${d && !d.sl && d.en ? `<small>${Tx("Jusque vers {heure}", {heure:esc(frTime(d.en))})}</small>` : ""}</div>`;
  if(!d) return h + (it.ag && it.ag.l ? `<div class="d-row"><small>${Tx("Où")}</small><strong>${esc(it.ag.l)}</strong></div>` : "");
  if(d.p){
    if(d.me) h+=`<div class="d-row"><small>${Tx("Point de départ")}</small><strong>${esc(d.me)}</strong></div>`;
    if(d.br) h+=`<div class="d-row"><small>${Tx("À prévoir")}</small><strong>${esc(d.br)}</strong></div>`;
    return h + `<div class="d-row"><small>${Tx("Le programme")}</small><ol class="timeline">${d.p.map(stepHTML).join("")}</ol></div>`;
  }
  h+=rowHTML("a"); if(d.l) h+=rowHTML("l");
  if(d.dt) h+=`<div class="d-row"><small>${Tx("Détails")}</small><strong>${esc(d.dt)}</strong></div>`;
  return h;
}
async function renderRecap(kind, id){
  const rec=kind==="r", it=(rec ? loadRecuesBrutes() : loadHistory()).find(x=>x.id===id), h=location.hash, job=++recapJob;
  if(!it || (!rec && it.orga)){ location.replace("#mes-invitations"); return; }
  if(rec && !it.rep && !it.gr){ location.replace(it.link); return; } // pas encore de réponse : l'invitation elle-même
  GRP=null; yesDone=false; refused=false; clearInterval(countTimer); clearTimeout(revStart); revQueue=[];
  document.title=SITE_TITLE;
  setTheme(it.th || OCC[it.occ]?.theme || "base", "n", it.ac || "", true);
  $("#app").innerHTML=`${retourHTML({href:"#mes-invitations"})}<main class="inv recap-carte"><p class="lead" role="status" style="text-align:center">${Tx("Ouverture de l'invitation…")}</p></main>`;
  let d=null; try{ d=await recapLire(rec ? it.link : invLink(it)); }catch(e){}
  if(job!==recapJob || location.hash!==h) return; // autre écran entre-temps
  D=d;
  if(d){ setTheme(d.th || "base", invAnim(), d.ac, true); revShown=new Set(revealPlan(d, Date.now(), "0").shown); }
  const [etat, titre, sous]=recapStatut(it, rec), r=rec ? (it.gr || it.rep) : "", s=rdvSlot(it, rec);
  const enAttente = !rec && etat==="a", msg = d && d.m && (!d.mh || !rec || r==="o");
  $("#app").innerHTML=`${retourHTML({href:"#mes-invitations"})}
  <main class="inv recap-carte">
    ${d ? sceneSignHTML() : ""}
    <div class="ticket pop-in">
      <div class="stub"><div>${Tx("De")}<b>${esc(it.from)}</b></div><div style="text-align:right">${Tx("Pour")}<b>${esc(it.to)}</b></div></div>
      <div class="perf" aria-hidden="true"></div>
      <div class="main">
        <p class="occ">${esc(d ? invOccLabel() || histOcc(it) : histOcc(it))}</p>
        <h1 class="question recap-titre${etat==="o" ? " recap-o" : ""}" tabindex="-1">${titre}</h1>
        ${sous ? `<p class="recap-sous">${sous}</p>` : ""}
        ${d ? `<p class="shared-q">${Tx("«&nbsp;{texte}&nbsp;»", {texte:esc(phr(d.q))})}</p>` : ""}
        ${msg ? `<p class="handnote">${esc(phr(d.m))}</p>` : ""}
        ${d ? signHTML() : ""}
        <div class="details">${recapDetails(it, rec, d)}</div>
        ${s!==null ? reboursHTML(it, s) + (rdvPasse(it, s) ? "" : `<div class="recap-acts">${agendaBtns()}</div>`) : ""}
        ${d ? "" : `<p class="cal-note">${Tx("Le détail de l'invitation n'a pas pu être relu (connexion ou lien expiré) : voici ce que ton historique garde.")}</p>`}
        <div class="after-actions">
          ${enAttente ? `<button type="button" class="btn primary" data-recap="copy">${Tx("Copier le lien")}</button>` : ""}
          <button type="button" class="linkbtn recap-revoir" data-recap="revoir">${Tx("Revoir l'animation")}</button>
        </div>
      </div>
    </div>
  </main>`;
  $(".recap-carte").addEventListener("click", async e=>{
    const b=e.target.closest("[data-recap],[data-act]"); if(!b) return;
    const q=b.dataset.recap || b.dataset.act;
    if(q==="copy"){ const l=it.gone ? it.long : it.link; toast(await copyText(l) ? (it.gone ? Tx("Lien complet copié (le lien court a été supprimé)") : Tx("Lien copié")) : Tx("Copie impossible")); }
    if(q==="revoir"){ // même lien, rejoué en lecture seule : la demande est gardée pour cet onglet (index.html, revoirLire)
      const lien = rec ? it.link : invLink(it);
      revoirDemande={h:hashOf(lien), r:h}; try{ sessionStorage.setItem(REVOIR_KEY, JSON.stringify(revoirDemande)); }catch(err){}
      location.assign(lien);
    }
    if(q==="cal" || q==="gcal") try{ agendaHist(rec ? eventRecue(it) : await eventEnvoyee(it), q); }catch(err){ toast(Tx("Impossible de relire ce lien")); }
  });
  startRebours();
  focusScreen(".recap-carte .question");
}
function agendaHist(ev, quoi){
  if(quoi==="gcal"){ window.open(googleCalUrl(ev),"_blank","noopener"); return; }
  saveFile("rendez-vous.ics", icsText([ev]), "text/calendar");
  toast(Tx("Fichier d'agenda téléchargé : ouvre-le pour ajouter le rendez-vous"));
}
/* Fenêtre de choix (un bouton par option) : renvoie l'indice choisi, ou null (Annuler, Échap, toucher le fond) */
function choixSheet(title, text, options){
  return new Promise(resolve=>{
    const d=document.createElement("div"); d.className="sheet"; d.setAttribute("role","dialog"); d.setAttribute("aria-modal","true"); d.setAttribute("aria-label",title);
    d.innerHTML=`<div class="sheet-card"><h3>${esc(title)}</h3><p>${esc(text)}</p>
      <div class="choix-creneau">${options.map((o,i)=>`<button type="button" class="btn" data-i="${i}">${esc(o)}</button>`).join("")}</div>
      <div class="btns"><button type="button" class="btn ghost" data-i="-1">${Tx("Annuler")}</button></div></div>`;
    const onKey=e=>{ if(e.key==="Escape") close(-1); };
    const close=i=>{ d.remove(); document.removeEventListener("keydown",onKey); resolve(i<0 ? null : i); };
    d.addEventListener("click",e=>{ if(e.target===d) return close(-1); const b=e.target.closest("[data-i]"); if(b) close(+b.dataset.i); });
    document.addEventListener("keydown",onKey);
    document.body.appendChild(d); $("[data-i='0']",d).focus();
  });
}
function exportHistory(){
  const items=loadHistory(), recues=loadRecues();
  if(!items.length && !recues.length){ toast(Tx("Ton historique est vide")); return; }
  const json=JSON.stringify({app:"ose-demander", version:2, exported:new Date().toISOString(), items, recues}, null, 2);
  saveFile(`ose-demander-historique-${todayISO()}.json`, json, "application/json");
  toast(Tx("Historique exporté"));
}
async function importHistory(file){
  if(!file) return;
  const bad=Tx("Ce fichier n'est pas un historique Ose Demander");
  if(file.size>2e6){ toast(bad); return; }
  let data; try{ data=JSON.parse(await file.text()); }catch(e){ toast(bad); return; }
  // Version 1 : Envoyées seulement ; version 2 : Envoyées (items) et Reçues (recues)
  const okTop = data && typeof data==="object" && !Array.isArray(data)
    && Object.keys(data).every(k=>["app","version","exported","items","recues"].includes(k))
    && data.app==="ose-demander" && (data.version===1 || data.version===2)
    && (data.exported===undefined || (typeof data.exported==="string" && data.exported.length<=40))
    && Array.isArray(data.items) && data.items.length<=1000
    && (data.recues===undefined ? true : data.version===2 && Array.isArray(data.recues) && data.recues.length<=1000);
  if(!okTop){ toast(bad); return; }
  const list=loadHistory(), links=new Set(list.map(x=>x.link)), ids=new Set(list.map(x=>x.id));
  let added=0, skipped=0;
  for(const x of data.items){
    if(!validEntry(x)){ skipped++; continue; }
    if(links.has(x.link)) continue; // déjà dans l'historique
    if(x.orga){ const e={...x, id: ids.has(x.id) ? newId() : x.id}; list.push(e); links.add(e.link); ids.add(e.id); added++; continue; } // groupe : validée telle quelle
    let d; try{ d=await decodeData(linkData(invLink(x))); }catch(e){ skipped++; continue; }
    const e=entryFrom(d, x.link, x.created, ids.has(x.id) ? newId() : x.id, x);
    if(!validEntry(e)){ skipped++; continue; }
    list.push(e); links.add(e.link); ids.add(e.id); added++;
  }
  list.sort(byNewest);
  if(added && !storeHistory(list)){ toast(Tx("Impossible d'enregistrer l'historique sur cet appareil")); return; }
  // Reçues : reconstruites à partir de leur lien complet, jamais une invitation déjà rangée dans les Envoyées
  const recues=loadRecuesBrutes(), rLinks=new Set(recues.map(x=>x.link)), rIds=new Set(recues.map(x=>x.id));
  let addedR=0;
  for(const x of data.recues||[]){
    if(!validRecue(x)){ skipped++; continue; }
    if(rLinks.has(x.link) || recueIgnoree(x.link, x.link, list, [])) continue;
    let e={ ...x, id: rIds.has(x.id) ? newId() : x.id };
    if(!shortId(x.link) && !GRP_LINK.test(hashOf(x.link))){ // lien court ou de groupe : gardé tel quel
      let d; try{ d=await decodeData(linkData(x.link)); }catch(err){ skipped++; continue; }
      e={ ...recueEntry(d, x.link, x.created, e.id), ...Object.fromEntries(["rep","repAt","repSlot","ag"].filter(k=>x[k]!==undefined).map(k=>[k, x[k]])) };
    }
    if(!validRecue(e)){ skipped++; continue; }
    recues.push(e); rLinks.add(e.link); rIds.add(e.id); addedR++;
  }
  if(addedR && !storeRecues(recues.sort(byNewest))){ toast(Tx("Impossible d'enregistrer l'historique sur cet appareil")); return; }
  added += addedR;
  if(added) askPersist();
  renderHistory();
  let msg = added>1 ? Tx("{n} invitations importées", {n:added}) : added ? Tx("{n} invitation importée", {n:added}) : Tx("Aucune nouvelle invitation à importer");
  if(skipped) msg += " · " + (skipped>1 ? Tx("{n} ignorées (invalides)", {n:skipped}) : Tx("{n} ignorée (invalide)", {n:skipped}));
  if(list.length>HIST_MAX) msg += " · " + Tx("seules les {n} plus récentes sont gardées", {n:HIST_MAX});
  toast(msg);
}

oseLoaded("creer", "10e633f008");
