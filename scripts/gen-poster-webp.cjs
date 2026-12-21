#!/usr/bin/env node
// AHA-PERF cycle 2 (2026-12-20) : génère les posters hero WebP au build
// depuis les JPG sources (62→21 Ko paysage, 100→41 Ko portrait, sharp q72).
// Les .webp sont des artefacts de build (gitignorés), jamais committés :
// push-files est UTF-8 et le JPG reste le repli universel servi par
// <picture> dans MapIntroVideo. Échec doux : si sharp est absent ou une
// conversion échoue, on log et on continue — le site sert le JPG.
const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..')
const PAIRS = [
  ['public/videos/veilleur-map-poster.jpg', 'public/videos/veilleur-map-poster.webp'],
  ['public/videos/veilleur-map-poster-v.jpg', 'public/videos/veilleur-map-poster-v.webp'],
]

;(async () => {
  let sharp
  try { sharp = require('sharp') } catch (_) {
    console.warn('[gen-poster-webp] sharp absent, posters JPG servis tels quels')
    return
  }
  for (const [src, dst] of PAIRS) {
    const srcPath = path.join(ROOT, src)
    const dstPath = path.join(ROOT, dst)
    try {
      if (!fs.existsSync(srcPath)) { console.warn(`[gen-poster-webp] source absente: ${src}`); continue }
      if (fs.existsSync(dstPath) && fs.statSync(dstPath).mtimeMs >= fs.statSync(srcPath).mtimeMs) continue
      const info = await sharp(srcPath).webp({ quality: 72 }).toFile(dstPath)
      console.log(`[gen-poster-webp] ${dst} ${Math.round(info.size / 1024)} Ko`)
    } catch (e) {
      console.warn(`[gen-poster-webp] échec ${dst}: ${e.message} (repli JPG)`)
    }
  }
})()
