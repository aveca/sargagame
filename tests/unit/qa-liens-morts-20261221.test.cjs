#!/usr/bin/env node
'use strict'
// Garde QA liens morts 2026-12-21 (crawl 2 283 URL internes, 7 domaines).
// Défauts prouvés en prod et corrigés ici :
//  1. Fiches MQ/GP : « plages à proximité » même commune sans filtre île
//     (Sainte-Anne existe sur les 2 îles) → liens relatifs 404 cross-île
//     (MQ→/plages/plage-bois-jolan/, GP→8 fiches MQ).
//  2. VideoObject/<video> émis sur la foi du manifest alors que les mp4 ne
//     sont pas déployés (manifest live ids=[]) → 80 URLs /videos/hero/*.mp4 404.
//  3. <img> fiche vers un fichier photo absent du repo (Plage_d'Anse_à_la_Gourde).
//  4. Pages /pro/* USD : lien accueil /en/ (Miami/Punta Cana) ou /es/
//     (Cancún/Tulum) purgé du déploiement → 404.
//  5. Lien externe Santé publique France déplacé (chaîne 301→http→301).
const fs = require('fs')
const path = require('path')
const ROOT = path.resolve(__dirname, '..', '..')
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf-8')
let failures = 0
const check = (ok, label) => { if (ok) console.log('  OK ' + label); else { failures++; console.error('  X ' + label) } }

const vite = read('vite.config.js')
check(vite.includes('o.island === b.island && o.commune === b.commune'), 'sameCommune filtré par île')
check(!vite.includes('beaches.filter(o => o.commune === b.commune'), 'plus de sameCommune sans île')
check(vite.includes("existsSync(resolve(__dirname, 'public/videos/hero', `${id}.mp4`))"), 'heroClip vite exige le mp4 sur disque')
check(vite.includes("existsSync(resolve(__dirname, 'public/beaches', _beachImages[b.id]))"), 'beachImgTag exige la photo sur disque')
check(!vite.includes('santepubliquefrance.fr/regions/antilles'), 'ancien URL Santé publique France retiré')
check(vite.includes('santepubliquefrance.fr/regions-et-territoires/antilles'), 'nouveau URL Santé publique France')

const region = read('scripts/lib/region-seo-pages.cjs')
check(region.includes("fs.existsSync(path.resolve(ROOT, 'public/videos/hero', `${id}.mp4`))"), 'heroClip région exige le mp4 sur disque')
check(region.includes('const photoOf ='), 'photoOf (existence fichier) défini')
check(!region.includes('photos[b.id] ?'), 'plus d\'émission photo sans existence')

const ftp = read('scripts/prepare-ftp.cjs')
check(ftp.includes('const deadHome = `href="/${primary}/"`'), 'prepare-ftp repointe l\'accueil langue primaire /pro/*')
const idxPatch = ftp.indexOf('const deadHome')
const idxLocalize = ftp.indexOf('localizeProHome(out, region, root)')
check(idxLocalize > 0 && idxPatch > idxLocalize, 'patch /pro/* après localizeProHome (pas écrasé)')

if (failures) { console.error(`\n${failures} échec(s)`); process.exit(1) }
console.log('\nqa-liens-morts-20261221 : tout vert')
