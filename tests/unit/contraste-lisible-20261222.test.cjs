// Contraste texte/fond (retour fondateur 2026-12-22 : « la couleur de typo
// doit être lisible sur le fond »). Ratios WCAG recalculés ici, pas copiés.
const fs = require('fs'); const path = require('path');
const root = path.join(__dirname, '..', '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
function lum(hex) {
  const h = hex.replace('#', '');
  const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(parseInt(h.slice(0, 2), 16)) + 0.7152 * f(parseInt(h.slice(2, 4), 16)) + 0.0722 * f(parseInt(h.slice(4, 6), 16));
}
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
let fail = 0;
const check = (label, fg, bg, need = 4.5) => {
  const r = ratio(fg, bg);
  if (r < need) { console.error(`FAIL ${label}: ${fg} sur ${bg} = ${r.toFixed(2)} < ${need}`); fail++; }
  else console.log(`ok ${label}: ${r.toFixed(2)}:1`);
};
// Statuts en texte sur fond clair (variantes .text de verdictMeta/ST)
check('statut propre texte/blanc', '#0E7A3D', '#FFFFFF');
check('statut modéré texte/blanc', '#8A5A00', '#FFFFFF');
check('statut éviter texte/blanc', '#B42318', '#FFFFFF');
check('or texte/blanc (label verrouillé)', '#8A6508', '#FFFFFF');
// Texte encre sur fonds statut/or/action (pastilles, CTA)
for (const bg of ['#22C55E', '#B87A00', '#E8522A', '#FFC72C', '#35D6C2']) check(`encre sur ${bg}`, '#0D0D0D', bg);
// Légende carte : blanc sur pastille sombre opaque
check('légende carte blanc/sombre', '#FFFFFF', '#06131B');
// Skip-link + bouton primary (thème clair)
check('skip blanc/action clair', '#FFFFFF', '#0B4A66');
check('primary encre/action sombre', '#031C1A', '#35D6C2');
// Compteur plages propres daté
check('compteur propre/pâle', '#0E5C2E', '#EAFAF1');
// Sources : les correctifs restent en place
const ds = read('src/design-system/ocean-intelligence.css');
if (!ds.includes('.oi a.oi-skip { color: var(--oi-on-action); }')) { console.error('FAIL garde skip-link absente'); fail++; }
if (!ds.includes('.oi a.oi-btn--primary')) { console.error('FAIL garde bouton primary absente'); fail++; }
const wm = read('src/WorldMapView.jsx');
if (!wm.includes('background:"rgba(6,19,27,.88)"')) { console.error('FAIL pastille légende absente'); fail++; }
const prod = read('src/Sargasses_PROD.jsx');
if (!prod.includes('text:"#0E7A3D"') || !prod.includes('color:vm.text||vm.color')) { console.error('FAIL variantes texte statut absentes'); fail++; }
const bs = read('src/BeachSheet.jsx');
if (bs.includes('status==="avoid"?"#fff"') || bs.includes('status==="avoid"?"rgba(255,255,255')) { console.error('FAIL blanc sur rouge éviter réintroduit'); fail++; }
if (fail) { console.error(`${fail} échec(s) contraste`); process.exit(1); }
console.log('contraste-lisible OK');
