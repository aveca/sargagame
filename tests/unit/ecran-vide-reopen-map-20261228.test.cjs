const assert=require('node:assert');const fs=require('node:fs');const path=require('node:path');
const app=fs.readFileSync(path.join(__dirname,'../../src/Sargasses_PROD.jsx'),'utf8');
// Capture GP 2026-12-28: fermer fiche/comic retombait sur fond beige vide
// (onMapBeach ferme la carte, auto-open one-shot). Fermeture = réouverture carte.
assert.ok(app.includes('if(view==="map")setShowArchipel(true)'),'closeSheet doit rouvrir la carte');
assert.ok(/sg_comic_detail_close/.test(app)&&app.includes('setComicBeach(null);if(view==="map")setShowArchipel(true)'),'comic onClose doit rouvrir la carte');
console.log('ecran-vide-reopen-map OK');
