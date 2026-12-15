#!/usr/bin/env node
'use strict'

/**
 * oi-theme-engine.test.cjs — verrou du moteur de thème Ocean Intelligence.
 *
 * Décision produit : SOMBRE par défaut (identité principale), CLAIR sur
 * demande explicite, « auto » suit prefers-color-scheme. Le CSS ne consomme
 * que `data-oi-theme="light"` ; la préférence est persistée (`oi-theme`).
 * Environnement DOM factice : aucune dépendance navigateur.
 */

const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

const THEME_URL = pathToFileURL(path.join(__dirname, '..', '..', 'src', 'design-system', 'theme.js')).href

function fakeStorage(init = {}) {
  const data = { ...init }
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v) },
  }
}
function fakeRoot() {
  const attrs = new Map()
  return {
    attrs,
    setAttribute(k, v) { attrs.set(k, String(v)) },
    removeAttribute(k) { attrs.delete(k) },
    getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null },
  }
}
function fakeWin(prefersLight = false) {
  const listeners = []
  const mql = {
    matches: prefersLight,
    addEventListener(type, fn) { if (type === 'change') listeners.push(fn) },
    removeEventListener(type, fn) { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1) },
  }
  return {
    win: { matchMedia: () => mql, localStorage: undefined },
    mql,
    setLight(v) { mql.matches = v; listeners.slice().forEach((fn) => fn()) },
    listeners,
  }
}
function fakeButton() {
  const attrs = new Map()
  const handlers = {}
  return {
    attrs,
    setAttribute(k, v) { attrs.set(k, String(v)) },
    getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null },
    addEventListener(type, fn) { (handlers[type] = handlers[type] || []).push(fn) },
    removeEventListener(type, fn) { const a = handlers[type] || []; const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1) },
    click() { (handlers.click || []).slice().forEach((fn) => fn()) },
  }
}

;(async () => {
  const t = await import(THEME_URL)

  // 1. Normalisation : tout inconnu retombe sur le sombre (défaut produit).
  assert.equal(t.normalizeTheme('light'), 'light')
  assert.equal(t.normalizeTheme('auto'), 'auto')
  assert.equal(t.normalizeTheme('dark'), 'dark')
  assert.equal(t.normalizeTheme('sepia'), 'dark')
  assert.equal(t.normalizeTheme(undefined), 'dark')
  console.log('OK 1/8 normalisation des préférences')

  // 2. Résolution : un choix explicite gagne toujours sur l'OS.
  assert.equal(t.resolveTheme('dark', true), 'dark', 'sombre explicite gagne sur OS clair')
  assert.equal(t.resolveTheme('light', false), 'light', 'clair explicite gagne sur OS sombre')
  assert.equal(t.resolveTheme('auto', true), 'light')
  assert.equal(t.resolveTheme('auto', false), 'dark')

  // 3. Défaut = sombre, même si l'OS préfère le clair (pas de bascule implicite).
  {
    const root = fakeRoot()
    const storage = fakeStorage()
    const media = fakeWin(true)
    const state = t.applyTheme(undefined, { root, storage, win: media.win })
    assert.deepEqual(state, { pref: 'dark', resolved: 'dark' })
    assert.equal(root.getAttribute('data-oi-theme'), null, 'aucun attribut pour le thème par défaut')
    assert.equal(storage.data['oi-theme'], 'dark')
  }

  // 4. Clair explicite → attribut + persistance ; retour sombre → attribut retiré.
  {
    const root = fakeRoot()
    const storage = fakeStorage()
    const media = fakeWin(false)
    t.applyTheme('light', { root, storage, win: media.win })
    assert.equal(root.getAttribute('data-oi-theme'), 'light')
    assert.equal(root.getAttribute('data-oi-theme-pref'), 'light')
    assert.equal(storage.data['oi-theme'], 'light')
    t.applyTheme('dark', { root, storage, win: media.win })
    assert.equal(root.getAttribute('data-oi-theme'), null)
    assert.equal(storage.data['oi-theme'], 'dark')
  }
  console.log('OK 2-4/8 sombre par défaut, clair sur demande, persistance')

  // 5. Auto suit le média.
  {
    const root = fakeRoot()
    const storage = fakeStorage()
    const media = fakeWin(true)
    const state = t.applyTheme('auto', { root, storage, win: media.win })
    assert.deepEqual(state, { pref: 'auto', resolved: 'light' })
    assert.equal(root.getAttribute('data-oi-theme'), 'light')
    assert.equal(storage.data['oi-theme'], 'auto')
  }

  // 6. getTheme lit l'état sans effet de bord.
  {
    const storage = fakeStorage({ 'oi-theme': 'light' })
    const media = fakeWin(false)
    assert.deepEqual(t.getTheme({ storage, win: media.win }), { pref: 'light', resolved: 'light' })
    assert.equal(storage.data['oi-theme'], 'light')
  }

  // 7. Bascule : clair ↔ sombre, choix explicite persisté.
  {
    const root = fakeRoot()
    const storage = fakeStorage()
    const media = fakeWin(true)
    assert.deepEqual(t.toggleTheme({ root, storage, win: media.win }), { pref: 'light', resolved: 'light' })
    assert.deepEqual(t.toggleTheme({ root, storage, win: media.win }), { pref: 'dark', resolved: 'dark' })
  }
  console.log('OK 5-7/8 auto via média, lecture sans effet de bord, bascule')

  // 8. initTheme : réagit au changement d'OS en mode auto, et seulement en auto.
  {
    const root = fakeRoot()
    const storage = fakeStorage({ 'oi-theme': 'auto' })
    const media = fakeWin(false)
    const state = t.initTheme({ root, storage, win: media.win })
    assert.equal(state.pref, 'auto')
    assert.equal(root.getAttribute('data-oi-theme'), null)
    media.setLight(true)
    assert.equal(root.getAttribute('data-oi-theme'), 'light', 'mode auto : suit le changement OS')
    assert.equal(storage.data['oi-theme'], 'auto', 'le mode auto reste persisté')
    state.stop()
    media.setLight(false)
    assert.equal(root.getAttribute('data-oi-theme'), 'light', 'stop() retire l\'écoute du média')

    const root2 = fakeRoot()
    const media2 = fakeWin(false)
    t.initTheme({ root: root2, storage: fakeStorage({ 'oi-theme': 'light' }), win: media2.win })
    assert.equal(media2.listeners.length, 0, 'aucune écoute média hors mode auto')
  }

  // 9. Bascule accessible : aria-pressed + libellé stable + data-oi-resolved.
  {
    const root = fakeRoot()
    const storage = fakeStorage()
    const media = fakeWin(false)
    const button = fakeButton()
    const ctl = t.bindThemeToggle(button, { root, storage, win: media.win })
    assert.equal(button.getAttribute('aria-pressed'), 'false')
    assert.equal(button.getAttribute('aria-label'), 'Thème clair')
    assert.equal(button.getAttribute('data-oi-resolved'), 'dark')
    button.click()
    assert.equal(button.getAttribute('aria-pressed'), 'true')
    assert.equal(button.getAttribute('data-oi-resolved'), 'light')
    assert.equal(root.getAttribute('data-oi-theme'), 'light')
    button.click()
    assert.equal(button.getAttribute('aria-pressed'), 'false')
    ctl.destroy()
    button.click()
    assert.equal(button.getAttribute('aria-pressed'), 'false', 'destroy() débranche le clic')
  }

  // 10. Stockage cassé : jamais d'exception, sombre par défaut.
  {
    const storage = { getItem() { throw new Error('privé') }, setItem() { throw new Error('privé') } }
    assert.equal(t.readTheme(storage), 'dark')
    const root = fakeRoot()
    assert.deepEqual(t.applyTheme('light', { root, storage, win: fakeWin().win }), { pref: 'light', resolved: 'light' })
  }
  console.log('OK 8-10/8 média auto, bascule accessible, stockage fail-safe')

  console.log('OK — moteur de thème Ocean Intelligence (10 groupes d\'assertions)')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
