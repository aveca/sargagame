# -*- coding: utf-8 -*-
"""
audit_commercial.py -- Audit commercial exhaustif (LECTURE SEULE) des 40 pages
Sargasses (5 regions x 8 pages) du package CRO.

Ne modifie AUCUN fichier. Il verifie, par page :

  1. Liens Stripe      : tout href vers buy.stripe.com commence par
                         https://buy.stripe.com/TEST_ (jamais de lien live).
  2. Prix affiches     : la liste exacte des montants affiches par region
                         (regex sur les montants affiches) vs reference attendue.
  3. Attributs CTA     : au moins un data-cta, data-page, data-site presents,
                         et coherence data-page / data-site sur tous les elements
                         qui portent un data-cta.
  4. Bandeau RGPD      : mention "cookies" + boutons Accepter/Refuser presents,
                         et places AVANT </body>.
  5. Ordre des scripts : consent(consent-manager.js) charge AVANT events.js,
                         et jamais l'inverse.
  6. Encodage          : decodage UTF-8 strict + absence de mojibake
                         ('a-circumflex + euro', etc.).
  7. Liens internes    : chaque href="*.html" relatif resout vers un fichier
                         existant.
  8. Liens externes    : aucun lien http:// (non https) vers un domaine autre
                         que buy.stripe.com et les polices Google.

Usage :
    python -X utf8 scripts/audit_commercial.py
    python -X utf8 scripts/audit_commercial.py --quiet

Code retour : 0 si tout est conforme, 1 si au moins un probleme est detecte.
"""

import argparse
import os
import re
import sys
import unicodedata
from html.parser import HTMLParser

# --------------------------------------------------------------------------
# Chemins
# --------------------------------------------------------------------------
SCRIPTS_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(SCRIPTS_DIR)                       # cro-implementation/
SITES_DIR = os.path.join(ROOT, 'sites', 'sargasses')
PAYMENTS_JSON = os.path.join(ROOT, 'payments', 'stripe-links.json')

# Surchargeable en ligne de commande (utile pour les tests de non-regression
# sur une copie temporaire : le depot source n'est jamais modifie).
ARGUMENTS_EXTRA = None

# --------------------------------------------------------------------------
# References commerciales (contrat absolu)
# --------------------------------------------------------------------------
PAGES_ATTENDUES = [
    'carte', 'offres', 'alertes', 'previsions',
    'fiabilite', 'cgv', 'confidentialite', 'retractation',
]

# Prix affiches attendus, par (region, page).
# Format d'affichage : jeton complet du montant tel qu'il apparait dans le HTML.
# Reference commerciale : (devise, montant) par (region, page).
# Martinique / Guadeloupe : pass 7j 7,99 EUR | pass 30j 14,99 EUR |
#                           pass saison 24,99 EUR | Pro 79 EUR/mois | 690 EUR/an
# Punta Cana / Cancun / Miami : pass 30d 16.99 USD | Pro 89 USD/mois
PRIX_ATTENDUS = {
    'martinique': {
        'offres': [('EUR', '7,99'), ('EUR', '14,99'), ('EUR', '24,99'),
                   ('EUR', '79'), ('EUR', '690')],
        'carte': [('EUR', '7,99'), ('EUR', '14,99')],
    },
    'guadeloupe': {
        'offres': [('EUR', '7,99'), ('EUR', '14,99'), ('EUR', '24,99'),
                   ('EUR', '79'), ('EUR', '690')],
        'carte': [('EUR', '7,99'), ('EUR', '14,99')],
    },
    'puntacana': {
        'offres': [('USD', '16.99'), ('USD', '89')],
        'carte': [('USD', '16.99'), ('USD', '89')],
    },
    'cancun': {
        'offres': [('USD', '16.99'), ('USD', '89')],
        'carte': [('USD', '16.99'), ('USD', '89')],
    },
    'miami': {
        'offres': [('USD', '16.99'), ('USD', '89')],
        'carte': [('USD', '16.99'), ('USD', '89')],
    },
}
# Toute autre page n'affiche aucun prix.
PRIX_ATTENDUS_AUTRES_PAGES = []

# Montant affiche : devise AVANT ou APRES le nombre (separateur , ou .)
RE_MONTANT = re.compile(
    r'[$]\s?\d[\d.,]*'
    r'|[\u20ac]\s?\d[\d.,]*'
    r'|\d[\d.,]*\s?[$]'
    r'|\d[\d.,]*\s?[\u20ac]')
# Montant dans un element de prix
RE_PRICE_AMOUNT = re.compile(r'class="price-amount"[^>]*>(.*?)<', re.S)


def canoniser_montant(texte):
    """'€7,99' / '7,99 €' / '$16.99' -> ('EUR', '7,99') / ('USD', '16.99')."""
    t = (texte or '').strip().replace('\u00a0', ' ')
    t = re.sub(r'<[^>]*>', '', t).strip()
    m = re.match(r'^([$\u20ac])\s*([\d.,]+)$', t)
    if m:
        return ('EUR' if m.group(1) == '\u20ac' else 'USD', m.group(2))
    m = re.match(r'^([\d.,]+)\s*([$\u20ac])$', t)
    if m:
        return ('EUR' if m.group(2) == '\u20ac' else 'USD', m.group(1))
    return (None, t)

# Domaines externes autorises en http:// (aucun en pratique) et en https
DOMAINES_POLICES = ('fonts.googleapis.com', 'fonts.gstatic.com')
DOMAINE_STRIPE = 'buy.stripe.com'

# Sequences de mojibake (UTF-8 mal decode / latin-1)
SEQUENCES_MOJIBAKE = [
    '\u00e2\u0082\u00ac',      # 'â‚¬'  (euro mal encode)
    '\u00c3\u00a9',            # 'Ã©'
    '\u00c3\u00a8',            # 'Ã¨'
    '\u00c3\u00a0',            # 'Ã '
    '\u00c3\u00aa',            # 'Ãª'
    '\u00c3\u00ae',            # 'Ã®'
    '\u00c3\u00b4',            # 'Ã´'
    '\u00c3\u00bb',            # 'Ã»'
    '\u00c3\u00a7',            # 'Ã§'
    '\u00c2\u20ac',            # 'Â€'
    '\u00c2\u00a0',            # nbsp mal encode
    '\u00c2',                  # 'Â' isole
    '\u00e2\u20ac\u2019',  # 'â€™'
    '\u00e2\u20ac\u201c',  # 'â€œ'
    '\u00f0\u009f',            # emoji mal encode
]

# --------------------------------------------------------------------------
# Parsing HTML
# --------------------------------------------------------------------------
VOID_TAGS = {'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
             'link', 'meta', 'param', 'source', 'track', 'wbr'}


class AuditParser(HTMLParser):
    """Collecte les informations necessaires a l'audit + numero de ligne."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.ligne_starttag = 1
        # href / src
        self.hrefs = []            # (ligne, valeur, tag)
        self.srcs = []             # (ligne, valeur)
        # balises data-*
        self.elements_data_cta = []   # dict {ligne, cta, page, site, tag}
        self.body_data_site = None
        self.body_ligne = None
        # bandeau RGPD
        self.gdpr_banner = False
        self.gdpr_banner_ligne = None
        self.texte_boutons = set()
        self.gdpr_mentions = []
        # scripts tracking
        self.scripts = []          # (ligne, src)
        # balises non fermees / fermees en trop
        self.stack = []
        self.erreurs_html = []

    # -- utilitaires ------------------------------------------------------
    def handle_starttag(self, tag, attrs):
        self.ligne_starttag = self.getpos()[0]
        d = dict(attrs)
        if tag not in VOID_TAGS:
            self.stack.append(tag)

        if tag == 'body':
            self.body_data_site = d.get('data-site')
            self.body_ligne = self.ligne_starttag

        if 'data-cta' in d:
            self.elements_data_cta.append({
                'ligne': self.ligne_starttag,
                'cta': d.get('data-cta'),
                'page': d.get('data-page'),
                'site': d.get('data-site'),
                'tag': tag,
            })

        if tag == 'a':
            href = d.get('href', '')
            self.hrefs.append((self.ligne_starttag, href, 'a'))
        if tag in ('link', 'script', 'img', 'form', 'iframe'):
            src = d.get('src') or d.get('href') or ''
            if src:
                self.srcs.append((self.ligne_starttag, src))

        if tag == 'div' and 'gdpr-banner' in (d.get('class') or ''):
            self.gdpr_banner = True
            if self.gdpr_banner_ligne is None:
                self.gdpr_banner_ligne = self.ligne_starttag

        if tag == 'script':
            self.scripts.append((self.ligne_starttag, d.get('src', '')))

        if tag == 'button':
            pass

    def handle_endtag(self, tag):
        if tag in VOID_TAGS:
            return
        if self.stack and self.stack[-1] == tag:
            self.stack.pop()
        else:
            self.erreurs_html.append(
                'Ligne %d : balise </%s> sans ouverture correspondante'
                % (self.getpos()[0], tag))

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        self.handle_endtag(tag)

    def handle_data(self, data):
        txt = data.strip()
        if not txt:
            return
        low = txt.lower()
        # mentions du bandeau
        if 'cookie' in low or 'consentement' in low or 'vie priv' in low:
            self.gdpr_mentions.append(txt)
        if txt in ('Accepter', 'Refuser', 'Tout accepter', 'Tout refuser',
                   'Accept', 'Decline', 'Reject'):
            self.texte_boutons.add(txt)

    def handle_comment(self, data):
        low = data.lower()
        if 'rgpd' in low or 'gdpr' in low or 'consentement' in low:
            self.gdpr_mentions.append('<!-- ' + data.strip() + ' -->')


# --------------------------------------------------------------------------
# Fonctions utilitaires
# --------------------------------------------------------------------------
def normaliser_slug(texte):
    """'sargasses_cancun' / 'sargasses_cancun' -> 'sargassescancun' (ascii)."""
    nfkd = unicodedata.normalize('NFKD', texte)
    ascii_only = ''.join(c for c in nfkd if not unicodedata.combining(c))
    return re.sub(r'[^a-z0-9]', '', ascii_only.lower())


def charger_reference_payments():
    """Retourne {slug_site: {slug_produit: url}} depuis stripe-links.json."""
    import json
    if not os.path.exists(PAYMENTS_JSON):
        return {}
    with open(PAYMENTS_JSON, 'r', encoding='utf-8') as f:
        data = json.load(f)
    out = {}
    for site, produits in data.items():
        if site == 'comment' or not isinstance(produits, dict):
            continue
        out[normaliser_slug(site)] = {
            normaliser_slug(k): (v or {}).get('stripe_link', '')
            for k, v in produits.items()
        }
    return out


def fichiers_pages():
    """Les 40 fichiers HTML, tries par (region, page)."""
    base = ARGUMENTS_EXTRA or SITES_DIR
    if not os.path.isdir(base):
        return []
    out = []
    for region in sorted(os.listdir(base)):
        rep = os.path.join(base, region)
        if not os.path.isdir(rep):
            continue
        for f in sorted(os.listdir(rep)):
            if f.endswith('.html'):
                out.append((region, f[:-5], os.path.join(rep, f)))
    return out


def est_externe_autorise(url):
    """Domaine externe autorise : Stripe et polices Google."""
    m = re.match(r'^https?://([^/:]+)', url)
    if not m:
        return True  # schéma inconnu : vérifié ailleurs
    host = m.group(1).lower()
    return host == DOMAINE_STRIPE or host in DOMAINES_POLICES


# --------------------------------------------------------------------------
# Audit d'une page
# --------------------------------------------------------------------------
def _chemin_lisible(path):
    """Chemin relatif au depot si possible, sinon chemin absolu."""
    try:
        rel = os.path.relpath(path, ROOT)
    except ValueError:
        return path.replace(os.sep, '/')
    if rel.startswith('..'):
        return path.replace(os.sep, '/')
    return rel.replace(os.sep, '/')


def auditer_page(path, region, page, ref_payments, base_dir=None):
    """Retourne (problemes, infos, parser). Probleme = dict {code, ligne, msg}."""
    problemes = []
    infos = {}

    # --- lecture + encodage ---------------------------------------------
    try:
        raw = open(path, 'rb').read()
    except OSError as e:
        return ([{'code': 'ENCODAGE', 'ligne': 0,
                  'msg': 'Fichier illisible : %s' % e}], {}, None)

    try:
        contenu = raw.decode('utf-8')
    except UnicodeDecodeError as e:
        return ([{'code': 'ENCODAGE', 'ligne': 0,
                  'msg': 'Decodage UTF-8 impossible : %s' % e}], {}, None)

    lignes = contenu.splitlines()

    # 6. mojibake
    for seq in SEQUENCES_MOJIBAKE:
        idx = contenu.find(seq)
        while idx != -1:
            ligne = contenu.count('\n', 0, idx) + 1
            extrait = contenu[idx:idx + 12].replace('\n', ' ')
            problemes.append({
                'code': 'ENCODAGE', 'ligne': ligne,
                'msg': "Mojibake detecte (sequence %r) : ...%s..."
                       % (seq, extrait)})
            idx = contenu.find(seq, idx + 1)

    # meta charset
    if not re.search(r'<meta[^>]+charset', contenu, re.I):
        problemes.append({'code': 'ENCODAGE', 'ligne': 0,
                          'msg': 'Aucune balise <meta charset> declaree'})

    # --- parsing ---------------------------------------------------------
    p = AuditParser()
    p.feed(contenu)
    p.close()
    infos['parse'] = p

    for err in p.erreurs_html:
        problemes.append({'code': 'HTML', 'ligne': 0, 'msg': err})
    if p.stack:
        problemes.append({'code': 'HTML', 'ligne': 0,
                          'msg': 'Balises non fermees : %s' % p.stack})

    # 1. liens Stripe
    stripe_links = []
    for ligne, href, tag in p.hrefs:
        if DOMAINE_STRIPE in href:
            stripe_links.append((ligne, href))
            if not href.startswith('https://buy.stripe.com/TEST_'):
                problemes.append({
                    'code': 'STRIPE', 'ligne': ligne,
                    'msg': 'Lien Stripe non-TEST : %s' % href})
    # toute mention buy.stripe.com ailleurs dans la page
    for i, line in enumerate(lignes, 1):
        for m in re.findall(r'buy\.stripe\.com/([A-Za-z0-9_\-]+)', line):
            if not m.startswith('TEST_'):
                problemes.append({
                    'code': 'STRIPE', 'ligne': i,
                    'msg': 'Lien Stripe hors mode TEST : buy.stripe.com/%s' % m})
    infos['stripe'] = stripe_links

    # coherence avec payments/stripe-links.json
    site_slug = normaliser_slug(p.body_data_site or '')
    ref_site = ref_payments.get(site_slug)
    if ref_site:
        urls_reference = set(v for v in ref_site.values() if v)
        for ligne, href in stripe_links:
            if href not in urls_reference:
                problemes.append({
                    'code': 'STRIPE', 'ligne': ligne,
                    'msg': 'Lien Stripe absent de payments/stripe-links.json : %s'
                           % href})
        for prod, url in sorted(ref_site.items()):
            if url and url not in [h for _, h in stripe_links]:
                if page == 'offres':
                    problemes.append({
                        'code': 'STRIPE', 'ligne': 0,
                        'msg': 'Produit reference non affiche sur la page : '
                               '%s (%s)' % (prod, url)})
        infos['ref_site'] = site_slug

    # 2. prix affiches (format canonique : devise + montant)
    affiches = []   # (ligne, devise, montant)
    for i, line in enumerate(lignes, 1):
        if 'price-amount' in line:
            m = RE_PRICE_AMOUNT.search(line)
            if not m:
                problemes.append({
                    'code': 'PRIX', 'ligne': i,
                    'msg': 'Bloc price-amount sans montant lisible'})
                continue
            devise, montant = canoniser_montant(m.group(1))
            affiches.append((i, devise, montant))
    # autres montants affiches hors bloc price-amount
    autres = []
    for i, line in enumerate(lignes, 1):
        if 'price-amount' in line:
            continue
        for m in RE_MONTANT.findall(line):
            devise, montant = canoniser_montant(m)
            if devise:
                autres.append((i, devise, montant))

    attendus = PRIX_ATTENDUS.get(region, {}).get(page, [])
    set_attendus = set(attendus)
    set_affiches = set((d, v) for _, d, v in affiches)

    for i, devise, montant in affiches:
        if (devise, montant) not in set_attendus:
            problemes.append({
                'code': 'PRIX', 'ligne': i,
                'msg': 'Montant non conforme a la reference (%s) : %s %s'
                       % (region, montant, devise or '?')})
    for devise, montant in attendus:
        if (devise, montant) not in set_affiches:
            problemes.append({
                'code': 'PRIX', 'ligne': (affiches[0][0] if affiches else 0),
                'msg': 'Prix attendu absent de la page : %s %s'
                       % (montant, devise)})
    for i, devise, montant in autres:
        problemes.append({
            'code': 'PRIX', 'ligne': i,
            'msg': 'Montant affiche hors bloc de prix : %s %s'
                   % (montant, devise)})
    infos['prix'] = sorted('%s%s' % (d, v) for d, v in set_affiches)

    # 3. attributs data-cta / data-page / data-site
    if not p.elements_data_cta:
        problemes.append({'code': 'CTA', 'ligne': 0,
                          'msg': "Aucun attribut data-cta sur la page"})
    for el in p.elements_data_cta:
        manquants = [n for n, v in (('data-page', el['page']),
                                    ('data-site', el['site'])) if not v]
        if manquants:
            problemes.append({
                'code': 'CTA', 'ligne': el['ligne'],
                'msg': '%s incomplet sur <%s> (%s) : %s manquant(s)'
                       % (el['cta'], el['tag'], el['cta'],
                          ', '.join(manquants))})
        else:
            if el['page'] != page:
                problemes.append({
                    'code': 'CTA', 'ligne': el['ligne'],
                    'msg': 'data-page="%s" inattendu (attendu "%s") pour %s'
                           % (el['page'], page, el['cta'])})
            # comparaison normalisee : 'sargasses_puntacana' ~ 'puntacana'
            if normaliser_slug(el['site'] or '') != normaliser_slug(
                    'sargasses_' + region):
                problemes.append({
                    'code': 'CTA', 'ligne': el['ligne'],
                    'msg': 'data-site="%s" inattendu pour la region %s (%s)'
                           % (el['site'], region, el['cta'])})
    if not p.body_data_site:
        problemes.append({'code': 'CTA', 'ligne': 0,
                          'msg': 'Attribut data-site manquant sur <body>'})
    infos['nb_cta'] = len(p.elements_data_cta)

    # 4. bandeau RGPD : present, mention cookies, boutons Accepter/Refuser,
    #    et place AVANT </body>
    if not p.gdpr_banner:
        problemes.append({'code': 'RGPD', 'ligne': 0,
                          'msg': 'Bandeau RGPD absent (div.gdpr-banner)'})
    else:
        # extrait du bandeau : du debut du bloc jusqu'au prochain <script
        # ou a </body>
        m_debut = re.search(r'<div[^>]*gdpr-banner[^>]*>', contenu, re.I)
        fin = len(contenu)
        if m_debut:
            for marqueur in (r'<script', r'</body>'):
                mm = re.search(marqueur, contenu[m_debut.start():], re.I)
                if mm:
                    fin = min(fin, m_debut.start() + mm.start())
        bloc = contenu[m_debut.start():fin] if m_debut else ''
        bloc_txt = re.sub(r'<[^>]*>', ' ', bloc).lower()

        if 'cookie' not in bloc_txt and 'consentement' not in bloc_txt:
            problemes.append({
                'code': 'RGPD', 'ligne': p.gdpr_banner_ligne,
                'msg': 'Bandeau RGPD sans mention cookies/consentement'})
        if not re.search(r'>\s*(accepter|tout accepter|accept)\s*<', bloc, re.I):
            problemes.append({
                'code': 'RGPD', 'ligne': p.gdpr_banner_ligne,
                'msg': 'Bandeau RGPD sans bouton "Accepter"'})
        if not re.search(r'>\s*(refuser|tout refuser|decline|reject)\s*<',
                         bloc, re.I):
            problemes.append({
                'code': 'RGPD', 'ligne': p.gdpr_banner_ligne,
                'msg': 'Bandeau RGPD sans bouton "Refuser"'})
        # position : le bandeau doit preceder </body>
        pos_body_fin = contenu.lower().rfind('</body>')
        if pos_body_fin != -1 and m_debut and m_debut.start() > pos_body_fin:
            problemes.append({
                'code': 'RGPD', 'ligne': p.gdpr_banner_ligne,
                'msg': 'Bandeau RGPD place apres </body>'})

    # 5. ordre consent.js puis events.js
    consent_idx = None
    events_idx = None
    consent_ligne = None
    events_ligne = None
    for idx, (ligne, src) in enumerate(p.scripts):
        if 'consent' in (src or '').lower() and (src or '').endswith('.js'):
            if consent_idx is None:
                consent_idx = idx
                consent_ligne = ligne
        if re.search(r'events\.js$', src or ''):
            if events_idx is None:
                events_idx = idx
                events_ligne = ligne
    if consent_idx is None:
        problemes.append({'code': 'TRACKING', 'ligne': 0,
                          'msg': 'Script de consentement (consent*.js) absent'})
    if events_idx is None:
        problemes.append({'code': 'TRACKING', 'ligne': 0,
                          'msg': 'Script events.js absent'})
    if consent_idx is not None and events_idx is not None:
        if consent_idx > events_idx:
            problemes.append({
                'code': 'TRACKING', 'ligne': events_ligne,
                'msg': 'events.js (ligne %d) charge AVANT le script de '
                       'consentement (ligne %d)' % (events_ligne, consent_ligne)})
    # events.js doit venir apres </body> ... en pratique apres le bandeau
    infos['consent_avant_events'] = (
        consent_idx is not None and events_idx is not None
        and consent_idx < events_idx)

    # 7. liens internes relatifs (resolus depuis le repertoire de la page)
    dossier = os.path.dirname(path)
    for ligne, href, tag in p.hrefs:
        if not href or href.startswith(('#', 'mailto:', 'tel:', 'javascript:')):
            continue
        if re.match(r'^[a-zA-Z][a-zA-Z0-9+.\-]*:', href):
            continue  # absolu (http/https/data...) : traite plus bas
        cible = os.path.normpath(os.path.join(dossier, href))
        if not os.path.exists(cible):
            problemes.append({
                'code': 'LIEN', 'ligne': ligne,
                'msg': 'Lien interne casse : %s -> %s' % (href, cible)})
    # src locaux (css/js) doivent aussi exister (relatifs a la racine du site)
    for ligne, src in p.srcs:
        if not src:
            continue
        if re.match(r'^[a-zA-Z][a-zA-Z0-9+.\-]*://', src):
            continue
        if re.match(r'^[a-zA-Z][a-zA-Z0-9+.\-]*:', src):
            continue
        if src.lstrip('./').startswith('../../'):
            # ressource commune au package : resoudre depuis ROOT
            cible = os.path.normpath(os.path.join(ROOT, src.lstrip('./')))
        else:
            cible = os.path.normpath(os.path.join(dossier, src))
        if not os.path.exists(cible):
            problemes.append({
                'code': 'LIEN', 'ligne': ligne,
                'msg': 'Ressource locale introuvable : %s' % src})

    # 8. liens http:// non https vers domaine externe
    for ligne, href, tag in p.hrefs:
        if href.startswith('http://') and not est_externe_autorise(href):
            problemes.append({
                'code': 'HTTP', 'ligne': ligne,
                'msg': 'Lien externe en http:// (non https) : %s' % href})
    for ligne, src in p.srcs:
        if src.startswith('http://') and not est_externe_autorise(src):
            problemes.append({
                'code': 'HTTP', 'ligne': ligne,
                'msg': 'Ressource externe en http:// (non https) : %s' % src})
    # URL en http:// mentionnee ailleurs dans la page
    for i, line in enumerate(lignes, 1):
        for m in re.findall(r'http://[^\s"\'<>)]+', line):
            if not est_externe_autorise(m):
                problemes.append({
                    'code': 'HTTP', 'ligne': i,
                    'msg': 'URL http:// externe non autorisee : %s' % m})

    # coherence page / fichier
    if page not in PAGES_ATTENDUES:
        problemes.append({'code': 'STRUCTURE', 'ligne': 0,
                          'msg': 'Page hors perimetre des 8 pages attendues'})

    return problemes, infos, p


# --------------------------------------------------------------------------
# Rendu
# --------------------------------------------------------------------------
CODES_LIBELLES = {
    'STRIPE': 'Liens Stripe (mode TEST obligatoire)',
    'PRIX': 'Prix affiches vs reference commerciale',
    'CTA': 'Attributs data-cta / data-page / data-site',
    'RGPD': 'Bandeau RGPD avant </body>',
    'TRACKING': 'Ordre consent.js puis events.js',
    'ENCODAGE': 'Encodage UTF-8 / mojibake',
    'LIEN': 'Liens internes relatifs valides',
    'HTTP': 'Liens http:// externes',
    'HTML': 'Structure HTML',
    'STRUCTURE': 'Perimetre des pages',
}


def main():
    ap = argparse.ArgumentParser(
        description='Audit commercial des 40 pages Sargasses (lecture seule).')
    ap.add_argument('--quiet', action='store_true',
                    help='Affiche uniquement le resume par page et le global.')
    ap.add_argument('--sites', default=None,
                    help='Repertoire de sites alternatif (tests uniquement, '
                         'le depot source nest jamais modifie).')
    args = ap.parse_args()

    global ARGUMENTS_EXTRA
    if args.sites:
        ARGUMENTS_EXTRA = os.path.abspath(args.sites)

    print('=' * 78)
    print('AUDIT COMMERCIAL - PACKAGE CRO SARGASSES (lecture seule)')
    print('=' * 78)
    print('Racine   : %s' % ROOT)
    print('Perimetre: %s' % (ARGUMENTS_EXTRA or SITES_DIR))
    print('')

    ref_payments = charger_reference_payments()
    if ref_payments:
        print('Reference paiements : payments/stripe-links.json '
              '(%d sites)' % len(ref_payments))
    else:
        print('Reference paiements : INTROUVABLE '
              '(verification des liens Stripe degradee)')
    print('')

    pages = fichiers_pages()
    if len(pages) != 40:
        print('ATTENTION : %d pages trouvees (40 attendues).' % len(pages))
        print('')

    total_problemes = 0
    par_region = {}
    par_code = {}
    pages_ok = 0

    for region, page, path in pages:
        problemes, infos, parser = auditer_page(
            path, region, page, ref_payments)
        rel = _chemin_lisible(path)

        bloc = par_region.setdefault(region, {})
        bloc[page] = {'problemes': problemes, 'infos': infos, 'fichier': rel}

        if problemes:
            print('[ISSUES] %-52s %d probleme(s)' % (rel, len(problemes)))
            for pr in problemes:
                loc = 'ligne %d' % pr['ligne'] if pr['ligne'] else 'page'
                print('         ! [%s] %s : %s'
                      % (loc, pr['code'], pr['msg']))
        else:
            pages_ok += 1
            if not args.quiet:
                nb_cta = infos.get('nb_cta', 0)
                prix = ', '.join(infos.get('prix', [])) or 'aucun prix affiche'
                stripe = len(infos.get('stripe', []))
                print('[OK]     %-52s %d CTA | %d lien(s) Stripe | %s'
                      % (rel, nb_cta, stripe, prix))

        for pr in problemes:
            par_code[pr['code']] = par_code.get(pr['code'], 0) + 1
        total_problemes += len(problemes)

    # ---- tableau recapitulatif par region ------------------------------
    print('')
    print('=' * 78)
    print('RECAPITULATIF PAR REGION (8 pages chacune)')
    print('=' * 78)
    for region in sorted(par_region):
        pages_r = par_region[region]
        manquantes = [p for p in PAGES_ATTENDUES if p not in pages_r]
        supp = [p for p in pages_r if p not in PAGES_ATTENDUES]
        n_pb = sum(len(v['problemes']) for v in pages_r.values())
        prix_region = set()
        for v in pages_r.values():
            prix_region |= set(v['infos'].get('prix', []))
        print('- %s : %d page(s) | %d probleme(s) | prix affiches : %s'
              % (region, len(pages_r), n_pb,
                 ', '.join(sorted(prix_region)) or 'aucun'))
        if manquantes:
            print('    ! pages manquantes : %s' % ', '.join(manquantes))
        if supp:
            print('    ! pages hors perimetre : %s' % ', '.join(supp))
        for page in PAGES_ATTENDUES:
            if page in pages_r:
                v = pages_r[page]
                st = 'OK' if not v['problemes'] else '%d pb' % len(v['problemes'])
                print('      %-15s %s' % (page, st))

    # ---- recapitulatif par type de controle ----------------------------
    print('')
    print('=' * 78)
    print('RECAPITULATIF PAR CONTROLE')
    print('=' * 78)
    for code in sorted(CODES_LIBELLES):
        n = par_code.get(code, 0)
        print('%-52s %3d probleme(s) %s'
              % (CODES_LIBELLES[code], n, 'OK' if n == 0 else '<-- A VERIFIER'))

    # ---- verdict -------------------------------------------------------
    print('')
    print('=' * 78)
    print('BILAN : %d page(s) auditee(s) | %d conforme(s) | %d avec probleme(s)'
          % (len(pages), pages_ok, len(pages) - pages_ok))
    print('=' * 78)

    if total_problemes == 0:
        print('')
        print('Toutes les contraintes commerciales sont respectees :')
        print('  - liens Stripe 100% https://buy.stripe.com/TEST_')
        print('  - prix conformes a la reference par region')
        print('  - data-cta / data-page / data-site presents et coherents')
        print('  - bandeau RGPD avant </body> avec Accepter/Refuser')
        print('  - consent.js charge avant events.js')
        print('  - encodage UTF-8 sans mojibake')
        print('  - liens internes relatifs tous resolubles')
        print('  - aucun lien http:// externe')
        print('')
        print('NOTE GLOBALE : PRET A TRANSMETTRE')
        return 0

    print('')
    print('Problemes a corriger par fichier :')
    for region in sorted(par_region):
        for page in PAGES_ATTENDUES:
            v = par_region[region].get(page)
            if v and v['problemes']:
                codes = sorted(set(p['code'] for p in v['problemes']))
                print('  - %s (%s)' % (v['fichier'], ', '.join(codes)))
    print('')
    print('NOTE GLOBALE : A CORRIGER : %d probleme(s) sur %d page(s)'
          % (total_problemes, len(pages) - pages_ok))
    return 1


if __name__ == '__main__':
    sys.exit(main())