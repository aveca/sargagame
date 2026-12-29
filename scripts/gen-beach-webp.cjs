#!/usr/bin/env node
/**
 * gen-beach-webp.cjs — génère les variantes WebP des photos plages (srcset 480/800/1280).
 *
 * POURQUOI : les 457 photos de public/beaches/ sont des JPG déjà optimisés
 * (mozjpeg q78, max 1280 px). Le WebP divise encore le poids par ~2 à qualité
 * égale → LCP mobile amélioré sur les fiches plages, le hero et les cartes.
 *
 * Les .webp sont des ARTEFACTS DE BUILD (gitignorés), jamais committés :
 * ils sont régénérés à chaque `npm run build` (ajouté au script build) et
 * déployés par FTP avec le reste de public/. Si sharp est absent ou qu'une
 * conversion échoue, échec doux : le site sert le JPG via l'`` de repli
 * du <picture>.
 *
 * Tailles : 480 (mobile 390 px), 800 (tablette / desktop cadre), 1280 (source max).
 * Qualité : 82 (bon compromis poids/netteté pour des photos de plage).
 * withoutEnlargement : on n'agrandit jamais une image source plus petite que la cible.
 *
 * Usage : node scripts/gen-beach-webp.cjs [--dry]
 */

const fs = require('fs')
const path = require('path')
const sharp = require('sharp')

const ROOT = path.resolve(__dirname, '..')
const DIR = path.join(ROOT, 'public', 'beaches')
const MAP = JSON.parse(fs.readFileSync(path.join(ROOT, 'public', 'data', 'beaches-images.json'), 'utf8'))
const WIDTHS = [480, 800, 1280]
const QUALITY = 82
const DRY = process.argv.includes('--dry')

let sharpMod
try { sharpMod = require('sharp') } catch (_) {
  console.warn('[gen-beach-webp] sharp absent, WebP non générés, JPG servis tels quels')
  process.exit(0)
}

function webpName(filename, w) {
  const base = filename.replace(/\.jpe?g$/i, '')
  return base + '-' + w + 'w.webp'
}

async function main() {
  const files = fs.readdirSync(DIR).filter(f => /\.jpe?g$/i.test(f))
  let generated = 0, skipped = 0, before = 0, after = 0, errors = 0
  const map = typeof MAP === 'object' && !Array.isArray(MAP) ? MAP : {}

  for (const f of files) {
    const srcPath = path.join(DIR, f)
    const orig = fs.statSync(srcPath).size
    before += orig
    let anyGenerated = false
    for (const w of WIDTHS) {
      const dstName = webpName(f, w)
      const dstPath = path.join(DIR, dstName)
      // Idempotent : regénérer à chaque build (les sources sont figées).
      try {
        const buf = await sharpMod(srcPath)
          .resize({ width: w, height: Math.round(w * 4 / 3), fit: 'inside', withoutEnlargement: true })
          .webp({ quality: QUALITY, effort: 4 })
          .toBuffer()
        if (!DRY) fs.writeFileSync(dstPath, buf)
        after += buf.length
        generated++
        anyGenerated = true
      } catch (e) {
        errors++
        console.warn('  ⚠ skip webp', f, w, 'w', e.message)
      }
    }
    if (!anyGenerated) skipped++
  }

  const pct = generated ? (100 * (1 - after / (before * WIDTHS.length))).toFixed(1) : '0.0'
  const totalWebP = generated
  const estSaved = generated ? (before * WIDTHS.length - after) : 0
  console.log(`${DRY ? '[DRY] ' : ''}${files.length} images sources → ${totalWebP} WebP générés (${WIDTHS.join('/')} px), ${skipped} sans génération, ${errors} erreurs`)
  console.log(`  sources : ${(before / 1e6).toFixed(1)} Mo | webp (${WIDTHS.length} variants chacun) : ${(after / 1e6).toFixed(1)} Mo | gain estimé vs JPG×${WIDTHS.length} : −${pct} %`)
  if (!DRY && generated > 0) {
    console.log('  → Ajoutez `public/beaches/*.webp` à .gitignore (artefacts de build, jamais committés)')
  }
}
main()
