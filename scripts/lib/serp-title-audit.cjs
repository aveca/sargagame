/**
 * serp-title-audit.cjs — audit des <title> d'un dossier HTML generee.
 *
 * POURQUOI (mesure 2026-12-16) : apres bornage du generateur regional, le
 * build MQ/Gardait encore 93 pages > 65 ch (max 111). Un audit outille permet
 * de mesurer avant/apres et de garder la regression visible, sans dependre
 * d'un navigateur ni d'un serveur.
 *
 * Contrat :
 *   - parcourt recursivement les .html d'un dossier ;
 *   - ignore les pages noindex (pas une surface SERP) ;
 *   - decode les entites avant de mesurer (Google mesure le texte rendu) ;
 *   - retourne [{file, title, length}] trie du plus long au plus court.
 */
'use strict'
const fs = require('node:fs')
const path = require('node:path')

const DEFAULT_MAX = 65

function walkHtml (dir, acc = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name)
    if (e.isDirectory()) walkHtml(full, acc)
    else if (e.name.endsWith('.html')) acc.push(full)
  }
  return acc
}

function decodeTitleEntities (s) {
  return String(s ?? '')
    .replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&#0*39;/g, "'").replace(/&amp;/g, '&')
}

function titleOf (html) {
  const m = html.match(/<title>([\s\S]*?)<\/title>/)
  return m ? decodeTitleEntities(m[1]).replace(/\s+/g, ' ').trim() : null
}

function isNoindex (html) {
  const m = html.match(/<meta\s+name="robots"\s+content="([^"]*)"/i)
  return /noindex/i.test((m && m[1]) || '')
}

function auditSerpTitles (dir, { max = DEFAULT_MAX } = {}) {
  const out = []
  for (const file of walkHtml(dir)) {
    const html = fs.readFileSync(file, 'utf8')
    if (isNoindex(html)) continue
    const title = titleOf(html)
    if (!title) continue
    if (title.length > max) out.push({ file, title, length: title.length })
  }
  return out.sort((a, b) => b.length - a.length)
}

module.exports = { DEFAULT_MAX, auditSerpTitles, decodeTitleEntities, titleOf, isNoindex }
