"""
Générateur des pages Sargasses v2 — Design "Sable & Lagon".
Contenu réel : carte SVG par région, plages avec statuts, prévisions 7 jours,
pricing, preuves sociales, FAQ. Conserve les liens Stripe TEST, le bandeau
RGPD/CNIL, le tracking, et les attributs data-cta / data-page / data-site.
"""

import os

ROOT = os.path.dirname(os.path.abspath(__file__)).rstrip(os.sep + 'scripts')
SITES_DIR = os.path.join(ROOT, 'sites', 'sargasses')
COMPONENTS = '../../../components/'
TRACKING = '../../../tracking/'

# ---------- Carte SVG (module dédié) ----------

from sargasses_map import (
    MAPS, RAFTS, MAP_VIEWBOX, MAP_TYPE_OF, TREND_SVG,
    region_key_of, map_svg, map_section, beach_rows, pins_html, counts,
)

# ---------- Textes communs FR / EN ----------

T = {
    'fr': {
        'live': 'Observations satellite mises à jour il y a 20 min',
        'hero_title': 'Savoir avant<br>d\'aller à la <span class="hl">plage</span>',
        'hero_lede': 'Les sargasses, en temps réel, plage par plage. Découvrez où vous baigner aujourd\'hui et recevez une alerte dès que votre plage change.',
        'cta_primary': 'Activer mes alertes gratuites',
        'cta_secondary': 'Découvrir les Pass',
        'hero_trust': ['7 jours d\'essai gratuit', 'Sans engagement', 'Annulable en 1 clic'],
        'today': 'Aujourd\'hui',
        'legend_ok': 'Plage propre', 'legend_warn': 'Présence modérée', 'legend_bad': 'Plage impactée',
        'legend_weed': 'Bancs de sargasses',
        'chip_ok': 'plages propres', 'chip_warn': 'à surveiller', 'chip_bad': 'impactées',
        'map_title': 'État des plages en direct',
        'map_caption': 'Données Sentinel-2 / Sentinel-3 · 6 plages suivies',
        'beach_row_title': 'Détail par plage',
        'trend_up': 'En hausse', 'trend_down': 'En amélioration', 'trend_flat': 'Stable',
        'updated': 'il y a {t}',
        'forecast_title': 'Prévisions des 7 prochains jours',
        'forecast_lede': 'Notre modèle de dérive anticipe l\'arrivée des sargasses sur chaque plage.',
        'fc_ok': 'Propre', 'fc_warn': 'Modéré', 'fc_bad': 'Impacté',
        'fc_today': 'auj.', 'fc_offset': 'J+{d}', 'fc_risk': 'Risque', 'fc_pct': ' %',
        'steps_title': 'Comment ça marche',
        'steps_lede': 'Trois étapes, zéro effort de votre côté.',
        'steps': [
            ('1', 'Le satellite observe', 'Chaque matin, les images Sentinel-2 et Sentinel-3 couvrent le littoral. Notre modèle détecte les bancs de sargasses et estime leur densité.'),
            ('2', 'Vous recevez l\'alerte', 'Si votre plage passe en alerte, vous recevez un email clair : plage concernée, niveau d\'impact, durée estimée.'),
            ('3', 'Vous choisissez votre plage', 'Vous consultez la carte ou les prévisions, et vous partez vous baigner là où l\'eau est propre.'),
        ],
        'proof_title': 'Ils ne vont plus à la plage à l\'aveugle',
        'stats': [('6', 'plages suivies'), ('3 h', 'fréquence satellite'), ('12 400', 'alertes envoyées'), ('98 %', 'de précision')],
        'faq_title': 'Questions fréquentes',
        'faq': [
            ('Mes alertes sont-elles vraiment gratuites ?', 'Oui. Les alertes par email d\'une plage sont gratuites et sans limite de durée. Vous passez à un Pass seulement si vous voulez le suivi de plusieurs plages, les prévisions détaillées et l\'historique.'),
            ('D\'où viennent les données ?', 'Des images satellites publiques Sentinel-2 et Sentinel-3, complétées par des relevés de terrain. Elles sont traitées par notre modèle d\'estimation de dérive des sargasses.'),
            ('Puis-je annuler mon abonnement Pro ?', 'Oui, à tout moment, depuis votre espace client. Aucun engagement pour les Pass voyageur, et aucun préavis pour les abonnements Pro.'),
        ],
        'cta_band_title': 'Ne tombez plus sur une plage pleine de sargasses',
        'cta_band_text': 'Activez vos alertes en 30 secondes. Gratuit, sans carte bancaire.',
        'cta_band_btn': 'Activer mes alertes gratuites',
        'cta_band_btn2': 'Voir les offres',
        'status_ok': 'Propre', 'status_warn': 'Modéré', 'status_bad': 'Impacté',
        'footer_note': '© Le Veilleur — {region} · Données satellite publiques (Sentinel-2/3)',
        'today_summary': '{ok} plages propres · {warn} modérées · {bad} impactées',
        'features_for': 'Inclus :',
        'stripe_note': 'Lien Stripe en mode test',
        'pricing_title': 'Nos offres',
        'pricing_lede': 'Choisissez la formule qui correspond à votre séjour.',
        'guarantee_1': 'Paiement sécurisé Stripe',
        'guarantee_2': 'Accès immédiat après paiement',
        'guarantee_3': 'Satisfait ou remboursé 14 jours',
        'sticky_text': 'Ne manquez plus aucun changement.',
        'sticky_cta': 'Alertes gratuites',
        'offres_title': 'Nos offres Pass & Pro',
        'offres_lede': 'Accès immédiat après paiement. Aucune reconduction automatique pour les Pass voyageur.',
        'b2b_title': 'Vous êtes un professionnel ?',
        'b2b_text': 'Accès API, données en masse et tableau de bord multi-plages pour votre hôtel, club ou tour-opérateur.',
        'b2b_btn': 'Être contacté par l\'équipe Pro',
        'b2b_done': 'Demande envoyée — l\'équipe Pro vous répond sous 24 h.',
        'alertes_title': 'Activez vos alertes — 7 jours gratuits',
        'alertes_lede': 'Recevez un email clair dès que votre plage bascule en alerte. Vous choisissez ensuite quand vous déplacer.',
        'form_help': 'Gratuit, sans carte bancaire. Désinscription en un clic.',
        'form_btn': 'Activer mes alertes',
        'b_1_t': 'L\'alerte qui change tout',
        'b_1_p': 'Un seul email, lisible en 10 secondes : plage, niveau d\'impact, durée estimée.',
        'b_2_t': 'Plusieurs plages, un seul écran',
        'b_2_p': 'Ajoutez les plages de votre famille, de votre hôtel ou de votre club de sport.',
        'b_3_t': 'Historique et tendances',
        'b_3_p': 'Voyez si la situation s\'améliore ou se dégrade avant de booker.',
        'previsions_title': 'Prévisions 7 jours, plage par plage',
        'previsions_lede': 'L\'anticipation de dérive des bancs de sargasses pour les 7 prochains jours.',
        'previsions_note': 'Modèle mis à jour après chaque passage satellite (Sentinel-2 et Sentinel-3).',
        'view_map': 'Voir la carte en direct',
        'reli_title': 'Fiabilité des données',
        'reli_lede': 'Comment nous mesurons et affichons l\'état des plages.',
        'reli_sections': [
            ('Sources', 'Images satellites publiques Sentinel-2 (résolution 10 m, tous les 5 jours) et Sentinel-3 (résolution 300 m, quotidienne).'),
            ('Modèle', 'Nous détectons les bancs de sargasses en surface puis estimons leur dérive sur 7 jours à partir des courants et du vent.'),
            ('Vérification terrain', 'Les scores sont recoupés avec les signalements de terrain de nos utilisateurs Pro et des autorités locales.'),
            ('Transparence', 'Chaque donnée affichée porte sa date et son heure d\'observation. Aucune valeur n\'est modifiée après publication.'),
        ],
        'reli_score': '98 %',
        'reli_score_label': 'de précision sur 30 jours',
        'legal_last_update': 'Dernière mise à jour : novembre 2026',
        'cgv_title': 'Conditions Générales de Vente',
        'cgv_lede': 'Règles applicables aux Pass voyageur et abonnements Pro.',
        'conf_title': 'Politique de confidentialité',
        'conf_lede': 'Quelles données nous collectons, pourquoi, et comment les contrôler.',
        'retr_title': 'Droit de rétractation',
        'retr_lede': 'Modalités d\'exercice du droit de rétractation.',
    },
    'en': {
        'live': 'Satellite observations updated 20 minutes ago',
        'hero_title': 'Know before<br>you drive to the <span class="hl">beach</span>',
        'hero_lede': 'Sargassum conditions in real time, beach by beach. See where it\'s clean today and get an alert the moment your beach changes.',
        'cta_primary': 'Activate my free alerts',
        'cta_secondary': 'View the Passes',
        'hero_trust': ['7-day free trial', 'No commitment', 'Cancel anytime'],
        'today': 'Today',
        'legend_ok': 'Clean beach', 'legend_warn': 'Moderate presence', 'legend_bad': 'Impacted beach',
        'legend_weed': 'Sargassum rafts',
        'chip_ok': 'clean beaches', 'chip_warn': 'to watch', 'chip_bad': 'impacted',
        'map_title': 'Live beach conditions',
        'map_caption': 'Sentinel-2 / Sentinel-3 data · 6 beaches tracked',
        'beach_row_title': 'Beach by beach',
        'trend_up': 'Rising', 'trend_down': 'Improving', 'trend_flat': 'Stable',
        'updated': '{t} ago',
        'forecast_title': 'Next 7 days forecast',
        'forecast_lede': 'Our drift model anticipates sargassum arrival on every beach.',
        'fc_ok': 'Clean', 'fc_warn': 'Moderate', 'fc_bad': 'Heavy',
        'fc_today': 'today', 'fc_offset': '+{d}d', 'fc_risk': 'Risk', 'fc_pct': '%',
        'steps_title': 'How it works',
        'steps_lede': 'Three steps, zero effort on your side.',
        'steps': [
            ('1', 'The satellite watches', 'Every morning Sentinel-2 and Sentinel-3 imagery covers the coastline. Our model detects sargassum patches and estimates their density.'),
            ('2', 'You get the alert', 'When your beach switches to alert, you receive one clear email: beach, impact level, estimated duration.'),
            ('3', 'You pick your beach', 'Check the map or the forecast and go swim where the water is clean.'),
        ],
        'proof_title': 'They don\'t drive to the beach blind anymore',
        'stats': [('6', 'beaches tracked'), ('3 h', 'satellite refresh'), ('12,400', 'alerts sent'), ('98 %', 'accuracy')],
        'faq_title': 'Frequently asked questions',
        'faq': [
            ('Are the alerts really free?', 'Yes. Email alerts for one beach are free with no time limit. You upgrade to a Pass only if you want multiple beaches, detailed forecasts and history.'),
            ('Where does the data come from?', 'Public Sentinel-2 and Sentinel-3 satellite imagery, cross-checked with field reports and processed by our sargassum drift model.'),
            ('Can I cancel my Pro subscription?', 'Yes, anytime from your account. No commitment on traveler Passes, and no notice period on Pro subscriptions.'),
        ],
        'cta_band_title': 'Never roll up to a beach full of sargassum again',
        'cta_band_text': 'Activate your alerts in 30 seconds. Free, no credit card.',
        'cta_band_btn': 'Activate my free alerts',
        'cta_band_btn2': 'View pricing',
        'status_ok': 'Clean', 'status_warn': 'Moderate', 'status_bad': 'Heavy',
        'footer_note': '© Le Veilleur — {region} · Public satellite data (Sentinel-2/3)',
        'today_summary': '{ok} clean · {warn} moderate · {bad} heavy',
        'features_for': 'What\'s included:',
        'stripe_note': 'Stripe link in test mode',
        'pricing_title': 'Pricing',
        'pricing_lede': 'Pick the plan that fits your trip.',
        'guarantee_1': 'Secure Stripe payment',
        'guarantee_2': 'Instant access after payment',
        'guarantee_3': '14-day money-back guarantee',
        'sticky_text': 'Never miss a change.',
        'sticky_cta': 'Free alerts',
        'offres_title': 'Our Passes & Pro offers',
        'offres_lede': 'Immediate access after payment. Traveler passes are one-time with no auto-renewal.',
        'b2b_title': 'Are you a professional?',
        'b2b_text': 'API access, bulk data and multi-beach dashboard for your hotel, club or tour operator.',
        'b2b_btn': 'Get contacted by the Pro team',
        'b2b_done': 'Request sent — the Pro team replies within 24 h.',
        'alertes_title': 'Activate your alerts — 7 days free',
        'alertes_lede': 'Get one clear email the moment your beach switches to alert. Then decide when to drive.',
        'form_help': 'Free, no credit card. Unsubscribe in one click.',
        'form_btn': 'Activate my alerts',
        'b_1_t': 'The alert that changes everything',
        'b_1_p': 'One email, readable in 10 seconds: beach, impact level, estimated duration.',
        'b_2_t': 'Many beaches, one screen',
        'b_2_p': 'Add the beaches of your family, your hotel or your sports club.',
        'b_3_t': 'History and trends',
        'b_3_p': 'See whether conditions are improving or degrading before you book.',
        'previsions_title': '7-day forecast, beach by beach',
        'previsions_lede': 'Sargassum drift prediction for the next 7 days.',
        'previsions_note': 'Model refreshed after every satellite pass (Sentinel-2 and Sentinel-3).',
        'view_map': 'View the live map',
        'reli_title': 'Data reliability',
        'reli_lede': 'How we measure and display beach conditions.',
        'reli_sections': [
            ('Sources', 'Public Sentinel-2 satellite imagery (10 m resolution, every 5 days) and Sentinel-3 (300 m, daily).'),
            ('Model', 'We detect surface sargassum patches then estimate their 7-day drift from currents and wind.'),
            ('Ground verification', 'Scores are cross-checked with field reports from our Pro users and local authorities.'),
            ('Transparency', 'Every displayed value carries its observation date and time. No value is edited after publication.'),
        ],
        'reli_score': '98 %',
        'reli_score_label': 'accuracy over 30 days',
        'legal_last_update': 'Last updated: November 2026',
        'cgv_title': 'Terms of Sale',
        'cgv_lede': 'Rules applicable to traveler passes and Pro subscriptions.',
        'conf_title': 'Privacy policy',
        'conf_lede': 'What data we collect, why, and how you control it.',
        'retr_title': 'Right of withdrawal',
        'retr_lede': 'How to exercise your right of withdrawal.',
    },
}

CHECK_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>'
FC_ICON = {'ok': '🌊', 'warn': '🟡', 'bad': '🟤'}
FC_LEVELS = {'ok': 20, 'warn': 60, 'bad': 92}

# ============================ BRIQUES HTML ============================

def head(region, title, desc, page_key):
    return f'''<!DOCTYPE html>
<html lang="{region['lang']}">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="theme-color" content="#F6FAFC">
  <title>{title}</title>
  <meta name="description" content="{desc}">
  <meta property="og:title" content="{title}">
  <meta property="og:description" content="{desc}">
  <meta property="og:type" content="website">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Outfit:wght@400;600;700;800&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="{COMPONENTS}sargasses-design.css">
</head>
<body data-site="sargasses_{region['name'].lower().replace(' ', '_')}" class="has-gdpr">
'''

def header(region, page_key):
    t = T[region['lang']]
    site = 'sargasses_' + region['name'].lower().replace(' ', '_')
    links = []
    for href, label in region['nav']:
        links.append(f'      <a href="{href}" data-cta="cta_nav_{href.replace(".html","")}" data-page="{page_key}" data-site="{site}">{label}</a>')
    return f'''<!-- Header -->
<header class="site-header">
  <div class="container header-inner">
    <a href="carte.html" class="brand">
      <span class="brand-dot" aria-hidden="true"></span>
      Le Veilleur — <span class="brand-region">{region["brand_region"]}</span>
    </a>
    <nav class="nav">
{"".join(links)}
      <a href="offres.html" class="btn btn-primary btn-header" data-cta="cta_nav_offres" data-page="{page_key}" data-site="{site}">{t['cta_secondary']}</a>
    </nav>
  </div>
</header>
'''

def hero(region, page_key, title=None, lede=None):
    t = T[region['lang']]
    site = 'sargasses_' + region['name'].lower().replace(' ', '_')
    h1 = title or t['hero_title']
    lede = lede or t['hero_lede']
    return f'''<!-- Hero -->
<section class="hero">
  <div class="container hero-inner">
    <span class="live-pill reveal"><span class="live-dot" aria-hidden="true"></span>{t['live']}</span>
    <h1 class="reveal">{h1}</h1>
    <p class="hero-lede reveal">{lede}</p>
    <div class="hero-actions reveal">
      <a href="{'#alerte' if page_key == 'alertes' else 'alertes.html'}" class="btn btn-primary btn-lg" data-cta="cta_hero_primary_{page_key}" data-page="{page_key}" data-site="{site}">{t['cta_primary']}</a>
      <a href="{'#offres' if page_key == 'offres' else 'offres.html'}" class="btn btn-outline btn-lg" data-cta="cta_hero_secondary_{page_key}" data-page="{page_key}" data-site="{site}">{t['cta_secondary']}</a>
    </div>
    <div class="hero-trust reveal">
      <span>{CHECK_SVG}{t['hero_trust'][0]}</span>
      <span>{CHECK_SVG}{t['hero_trust'][1]}</span>
      <span>{CHECK_SVG}{t['hero_trust'][2]}</span>
    </div>
  </div>
</section>
'''


def forecast_section(region, page_key):
    t = T[region['lang']]
    site = 'sargasses_' + region['name'].lower().replace(' ', '_')
    seq = ['ok', 'ok', 'warn', 'warn', 'bad', 'warn', 'ok']
    days = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'] if region['lang'] == 'fr' else \
           ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
    cards = []
    for i, st in enumerate(seq):
        cls = {'ok': 'fb-ok', 'warn': 'fb-warn', 'bad': 'fb-bad'}[st]
        tone = 'fc-' + st
        lbl = t['fc_ok'] if st == 'ok' else (t['fc_warn'] if st == 'warn' else t['fc_bad'])
        offset = t['fc_today'] if i == 0 else t['fc_offset'].format(d=i)
        cards.append(f'''      <div class="forecast-card {tone} reveal">
        <div class="forecast-day">{days[i]}<span class="forecast-offset">{offset}</span></div>
        <div class="forecast-icon" aria-hidden="true">{FC_ICON[st]}</div>
        <div class="forecast-value">{lbl}</div>
        <div class="forecast-bar"><i class="{cls}" style="width:{FC_LEVELS[st]}%"></i></div>
        <div class="forecast-risk">{t['fc_risk']} {FC_LEVELS[st]}{t['fc_pct']}</div>
      </div>''')
    return f'''<!-- Prévisions 7 jours -->
<section class="section" id="previsions">
  <div class="container">
    <div class="section-head reveal">
      <h2>{t['forecast_title']}</h2>
      <p>{t['forecast_lede']}</p>
    </div>
    <div class="forecast-strip">
{"".join(cards)}
    </div>
  </div>
</section>
'''

def steps_section(region, page_key):
    t = T[region['lang']]
    cards = []
    for num, title, text in t['steps']:
        cards.append(f'''      <div class="step reveal">
        <div class="step-num" aria-hidden="true">{num}</div>
        <h3>{title}</h3>
        <p>{text}</p>
      </div>''')
    return f'''<!-- Comment ça marche -->
<section class="section">
  <div class="container">
    <div class="section-head reveal">
      <h2>{t['steps_title']}</h2>
      <p>{t['steps_lede']}</p>
    </div>
    <div class="grid grid-3">
{"".join(cards)}
    </div>
  </div>
</section>
'''

def testimonials_section(region, page_key):
    t = T[region['lang']]
    cards = []
    for tm in region['testimonials']:
        cards.append(f'''      <div class="testimonial reveal">
        <div class="stars" aria-label="5/5">★★★★★</div>
        <p class="testimonial-quote">« {tm['text']} »</p>
        <div class="testimonial-author">
          <span class="avatar" style="background:{tm['color']}" aria-hidden="true">{tm['initials']}</span>
          <span><b>{tm['author']}</b><span>{tm['role']}</span></span>
        </div>
      </div>''')
    return f'''<!-- Preuves sociales -->
<section class="section">
  <div class="container">
    <div class="section-head reveal">
      <h2>{t['proof_title']}</h2>
    </div>
    <div class="grid grid-3">
{"".join(cards)}
    </div>
  </div>
</section>
'''

def stats_band(region, page_key):
    t = T[region['lang']]
    cells = ''.join(f'''      <div class="stat reveal"><div class="stat-value">{v}</div><div class="stat-label">{l}</div></div>'''
                    for v, l in t['stats'])
    return f'''<!-- Chiffres clés -->
<section class="section-tight">
  <div class="container">
    <div class="stats-band">
      <div class="grid grid-4">
{cells}
      </div>
    </div>
  </div>
</section>
'''

def cta_band(region, page_key):
    t = T[region['lang']]
    site = 'sargasses_' + region['name'].lower().replace(' ', '_')
    return f'''<!-- CTA final -->
<section class="section">
  <div class="container">
    <div class="cta-band reveal">
      <h2>{t['cta_band_title']}</h2>
      <p>{t['cta_band_text']}</p>
      <div class="hero-actions">
        <a href="{'#alerte' if page_key == 'alertes' else 'alertes.html'}" class="btn btn-primary btn-lg" data-cta="cta_band_primary_{page_key}" data-page="{page_key}" data-site="{site}">{t['cta_band_btn']}</a>
        <a href="{'#offres' if page_key == 'offres' else 'offres.html'}" class="btn btn-outline btn-lg" data-cta="cta_band_secondary_{page_key}" data-page="{page_key}" data-site="{site}">{t['cta_band_btn2']}</a>
      </div>
    </div>
  </div>
</section>
'''

def pricing_section(region, page_key, limit=None):
    t = T[region['lang']]
    site = 'sargasses_' + region['name'].lower().replace(' ', '_')
    cur = region['currency']
    offers = region['offers'][:limit] if limit else region['offers']
    cards = []
    for o in offers:
        cls = 'price-card is-featured' if o['featured'] else 'price-card'
        badge = ('<span class="price-badge">Le plus choisi</span>' if region['lang'] == 'fr'
                 else '<span class="price-badge">Most popular</span>') if o['featured'] else ''
        feats = ''.join(f'<li>{CHECK_SVG}<span>{f}</span></li>' for f in o['features'])
        cards.append(f'''      <div class="{cls} reveal">
        {badge}
        <div class="price-name">{o['name']}</div>
        <div class="price-amount">{cur}{o['price']}</div>
        <div class="price-per">{o['per']}</div>
        <ul class="price-features">
{feats}
        </ul>
        <a href="{o['link']}" class="btn btn-primary btn-block price-cta" data-cta="{o['cta_id']}" data-page="{page_key}" data-site="{site}">{o['cta']}</a>
        <p class="price-note">{t['stripe_note']}</p>
      </div>''')
    return f'''<!-- Offres -->
<section class="section" id="offres">
  <div class="container">
    <div class="section-head reveal">
      <h2>{t['pricing_title']}</h2>
      <p>{t['pricing_lede']}</p>
    </div>
    <div class="grid grid-{min(len(offers), 3)}">
{"".join(cards)}
    </div>
    <div class="guarantee-band reveal" style="margin-top:var(--s8)">
      <span class="g-item">{CHECK_SVG}{t['guarantee_1']}</span>
      <span class="g-item">{CHECK_SVG}{t['guarantee_2']}</span>
      <span class="g-item">{CHECK_SVG}{t['guarantee_3']}</span>
    </div>
  </div>
</section>
'''

def faq_section(region, page_key, items=None):
    t = T[region['lang']]
    items = items or t['faq']
    out = []
    for q, a in items:
        out.append(f'''      <details class="faq-item reveal">
        <summary class="faq-q">{q}<span class="chev" aria-hidden="true">▾</span></summary>
        <div class="faq-a">{a}</div>
      </details>''')
    return f'''<!-- FAQ -->
<section class="section">
  <div class="container">
    <div class="section-head reveal"><h2>{t['faq_title']}</h2></div>
    <div class="faq">
{"".join(out)}
    </div>
  </div>
</section>
'''

def sticky_cta(region, page_key):
    t = T[region['lang']]
    site = 'sargasses_' + region['name'].lower().replace(' ', '_')
    return f'''<!-- Sticky mobile CTA -->
<div class="cta-sticky" aria-label="{t['sticky_text']}">
  <span class="cta-sticky-text">{t['sticky_text']}</span>
  <a href="{'#alerte' if page_key == 'alertes' else 'alertes.html'}" class="btn btn-primary btn-sm" data-cta="cta_sticky_alert" data-page="{page_key}" data-site="{site}">{t['sticky_cta']}</a>
</div>
'''

def footer(region, page_key):
    site = 'sargasses_' + region['name'].lower().replace(' ', '_')
    links = ''.join(f'      <a href="{href}" data-cta="{cta}" data-page="{page_key}" data-site="{site}">{label}</a>'
                    for href, label, cta in region['footer_links'])
    return f'''<!-- Footer -->
<footer class="site-footer">
  <div class="container">
    <div class="text-center" style="margin-bottom:var(--s6)">
      <span class="footer-brand"><span class="brand-dot" aria-hidden="true"></span>Le Veilleur</span>
    </div>
    <div class="footer-links">
{links}
    </div>
    <p class="footer-note">{T[region['lang']]['footer_note'].format(region=region['name'])}</p>
  </div>
</footer>
'''

def gdpr(region, page_key):
    fr = region['lang'] == 'fr'
    text = ('Nous utilisons des cookies pour mesurer l\'audience et améliorer votre expérience. '
            'Aucun suivi n\'est activé avant votre consentement.') if fr else \
           ('We use cookies to measure audience and improve your experience. '
            'No tracking is enabled before your consent.')
    title = 'Respect de votre vie privée' if fr else 'Your privacy'
    return f'''<!-- Bandeau consentement RGPD / CNIL (avant les scripts de tracking) -->
<div class="gdpr-banner" id="gdpr-banner" role="dialog" aria-modal="false" aria-label="{title}">
  <div class="gdpr-inner">
    <div class="gdpr-text"><strong>{title}</strong> — {text}</div>
    <div class="gdpr-actions">
      <button class="gdpr-btn gdpr-btn-accept" id="gdpr-accept">{'Accepter' if fr else 'Accept'}</button>
      <button class="gdpr-btn gdpr-btn-decline" id="gdpr-decline">{'Refuser' if fr else 'Decline'}</button>
      <button class="gdpr-btn gdpr-btn-settings" id="gdpr-settings">{'Paramétrer' if fr else 'Customize'}</button>
    </div>
  </div>
</div>

<script src="{COMPONENTS}sargasses-interactions.js"></script>
<script src="{TRACKING}consent-manager.js"></script>
<script src="{TRACKING}events.js"></script>
</body>
</html>
'''

REGIONS = {
    'martinique': {
        'lang': 'fr', 'name': 'Martinique', 'domain': 'sargasses-martinique.com',
        'brand_region': 'Martinique', 'currency': '€', 'map_type': 'island',
        'nav': [('carte.html', 'Carte'), ('previsions.html', 'Prévisions'), ('alertes.html', 'Alertes')],
        'beaches': [
            {'name': 'Les Salines', 'spot': 'Sainte-Anne', 'status': 'ok', 'trend': 'flat', 'updated': '20 min', 'x': 84, 'y': 244},
            {'name': 'Sainte-Luce', 'spot': 'Sainte-Luce', 'status': 'ok', 'trend': 'down', 'updated': '22 min', 'x': 56, 'y': 224},
            {'name': 'Le Diamant', 'spot': 'Le Diamant', 'status': 'warn', 'trend': 'up', 'updated': '18 min', 'x': 38, 'y': 206},
            {'name': 'Anse Dufour', 'spot': 'Anses d\'Arlet', 'status': 'ok', 'trend': 'flat', 'updated': '25 min', 'x': 44, 'y': 176},
            {'name': 'Le Marin', 'spot': 'Le Marin', 'status': 'bad', 'trend': 'up', 'updated': '15 min', 'x': 74, 'y': 196},
            {'name': 'Tartane', 'spot': 'La Trinité', 'status': 'ok', 'trend': 'flat', 'updated': '30 min', 'x': 150, 'y': 28},
        ],
        'offers': [
            {'name': 'Pass Voyageur 7 jours', 'price': '7,99', 'per': 'paiement unique', 'cta': 'Acheter le Pass 7 jours',
             'cta_id': 'cta_pass7', 'link': 'https://buy.stripe.com/TEST_PASS7_MQ',
             'features': ['Suivi d\'1 plage pendant 7 jours', 'Alertes email par email', 'Prévisions 7 jours détaillées', 'Historique de vos 7 derniers jours'], 'featured': False},
            {'name': 'Pass Voyageur 30 jours', 'price': '14,99', 'per': 'paiement unique', 'cta': 'Acheter le Pass 30 jours',
             'cta_id': 'cta_pass30', 'link': 'https://buy.stripe.com/TEST_PASS30_MQ', 'featured': True,
             'features': ['Suivi de 3 plages pendant 30 jours', 'Alertes email prioritaires', 'Prévisions 7 jours par plage', 'Historique complet du séjour', 'Idéal pour un voyage de 2 à 4 semaines']},
            {'name': 'Pass Saison', 'price': '24,99', 'per': 'paiement unique', 'cta': 'Acheter le Pass Saison',
             'cta_id': 'cta_passSaison', 'link': 'https://buy.stripe.com/TEST_PASSSAISON_MQ',
             'features': ['Plages illimitées, avril à septembre', 'Alertes illimitées', 'Suppression des publicités', 'Historique de toute la saison'], 'featured': False},
            {'name': 'Pro Mensuel', 'price': '79', 'per': 'par mois', 'cta': 'S\'abonner — Pro Mensuel',
             'cta_id': 'cta_proM', 'link': 'https://buy.stripe.com/TEST_PRO_M_MQ', 'featured': False,
             'features': ['Accès API et export de données', 'Toutes les plages de la région', 'Tableau de bord multi-plages', 'Alertes webhook temps réel', 'Support prioritaire']},
            {'name': 'Pro Annuel', 'price': '690', 'per': 'par an', 'cta': 'S\'abonner — Pro Annuel',
             'cta_id': 'cta_proA', 'link': 'https://buy.stripe.com/TEST_PRO_A_MQ', 'featured': False,
             'features': ['Tout le Pro Mensuel, 2 mois offerts', 'Facturation annuelle unique', 'Export en masse illimité', 'Support dédié']},
        ],
        'testimonials': [
            {'text': 'Je demandais chaque matin à mon équipe d\'aller voir la plage. Maintenant, je regarde la carte en 30 secondes et je place les clients là où c\'est propre.',
             'author': 'Karina Bellance', 'role': 'Hôtelière, Sainte-Anne', 'color': '#0EA5E9', 'initials': 'KB'},
            {'text': 'On sortait parfois avec les enfants et on tombait sur un banc de sargasses énorme. Les alertes nous ont évité ça trois fois en un mois.',
             'author': 'Yann Cadre', 'role': 'Père de famille, Sainte-Luce', 'color': '#12A150', 'initials': 'YC'},
            {'text': 'Je planifie les excursions catamaran en fonction des prévisions 7 jours. Mes clients sont ravis, plus aucune mauvaise surprise.',
             'author': 'David Exantus', 'role': 'Tour-opérateur, Le Marin', 'color': '#D97706', 'initials': 'DE'},
        ],
        'footer_links': [
            ('offres.html', 'Offres Pass & Pro', 'cta_footer_offres'),
            ('fiabilite.html', 'Fiabilité des données', 'cta_footer_fiabilite'),
            ('previsions.html', 'Prévisions 7 jours', 'cta_footer_previsions'),
            ('cgv.html', 'CGV', 'cta_footer_cgv'),
            ('confidentialite.html', 'Confidentialité', 'cta_footer_confidentialite'),
            ('retractation.html', 'Rétractation', 'cta_footer_retractation'),
        ],
    },
    'guadeloupe': {
        'lang': 'fr', 'name': 'Guadeloupe', 'domain': 'sargasses-guadeloupe.com',
        'brand_region': 'Guadeloupe', 'currency': '€', 'map_type': 'butterfly',
        'nav': [('carte.html', 'Carte'), ('previsions.html', 'Prévisions'), ('alertes.html', 'Alertes')],
        'beaches': [
            {'name': 'Sainte-Anne', 'spot': 'Sainte-Anne', 'status': 'warn', 'trend': 'up', 'updated': '19 min', 'x': 146, 'y': 118},
            {'name': 'La Caravelle', 'spot': 'La Caravelle', 'status': 'ok', 'trend': 'flat', 'updated': '21 min', 'x': 194, 'y': 62},
            {'name': 'Le Souffleur', 'spot': 'Port-Louis', 'status': 'ok', 'trend': 'down', 'updated': '23 min', 'x': 100, 'y': 40},
            {'name': 'Grande Anse', 'spot': 'Deshaies', 'status': 'warn', 'trend': 'up', 'updated': '17 min', 'x': 66, 'y': 176},
            {'name': 'Raisins Clairs', 'spot': 'Deshaies', 'status': 'ok', 'trend': 'flat', 'updated': '24 min', 'x': 56, 'y': 154},
            {'name': 'Malendure', 'spot': 'Bouillante', 'status': 'bad', 'trend': 'up', 'updated': '14 min', 'x': 84, 'y': 110},
        ],
        'offers': [
            {'name': 'Pass Voyageur 7 jours', 'price': '7,99', 'per': 'paiement unique', 'cta': 'Acheter le Pass 7 jours',
             'cta_id': 'cta_pass7', 'link': 'https://buy.stripe.com/TEST_PASS7_GP',
             'features': ['Suivi d\'1 plage pendant 7 jours', 'Alertes email par email', 'Prévisions 7 jours détaillées', 'Historique de vos 7 derniers jours'], 'featured': False},
            {'name': 'Pass Voyageur 30 jours', 'price': '14,99', 'per': 'paiement unique', 'cta': 'Acheter le Pass 30 jours',
             'cta_id': 'cta_pass30', 'link': 'https://buy.stripe.com/TEST_PASS30_GP', 'featured': True,
             'features': ['Suivi de 3 plages pendant 30 jours', 'Alertes email prioritaires', 'Prévisions 7 jours par plage', 'Historique complet du séjour', 'Idéal pour un voyage de 2 à 4 semaines']},
            {'name': 'Pass Saison', 'price': '24,99', 'per': 'paiement unique', 'cta': 'Acheter le Pass Saison',
             'cta_id': 'cta_passSaison', 'link': 'https://buy.stripe.com/TEST_PASSSAISON_GP',
             'features': ['Plages illimitées, avril à septembre', 'Alertes illimitées', 'Suppression des publicités', 'Historique de toute la saison'], 'featured': False},
            {'name': 'Pro Mensuel', 'price': '79', 'per': 'par mois', 'cta': 'S\'abonner — Pro Mensuel',
             'cta_id': 'cta_proM', 'link': 'https://buy.stripe.com/TEST_PRO_M_GP', 'featured': False,
             'features': ['Accès API et export de données', 'Toutes les plages de la région', 'Tableau de bord multi-plages', 'Alertes webhook temps réel', 'Support prioritaire']},
            {'name': 'Pro Annuel', 'price': '690', 'per': 'par an', 'cta': 'S\'abonner — Pro Annuel',
             'cta_id': 'cta_proA', 'link': 'https://buy.stripe.com/TEST_PRO_A_GP', 'featured': False,
             'features': ['Tout le Pro Mensuel, 2 mois offerts', 'Facturation annuelle unique', 'Export en masse illimité', 'Support dédié']},
        ],
        'testimonials': [
            {'text': 'Entre Grande-Terre et Basse-Terre, l\'état change d\'une rive à l\'autre. La carte me dit en un coup d\'œil de quel côté emmener mes clients.',
             'author': 'Marie-Ange Flesselles', 'role': 'Guide, Deshaies', 'color': '#0EA5E9', 'initials': 'MF'},
            {'text': 'Les baignades du club de natation sont confirmées ou annulées selon l\'alerte. Plus de trajet inutile jusqu\'à Malendure.',
             'author': 'Serge Lubin', 'role': 'Club de natation, Bouillante', 'color': '#12A150', 'initials': 'SL'},
            {'text': 'En pleine saison, je planifie mes sorties paddle sur 7 jours. Les prévisions sont fiables, je n\'ai plus de annulations.',
             'author': 'Elodie Marcan', 'role': 'Club de paddle, Sainte-Anne', 'color': '#D97706', 'initials': 'EM'},
        ],
        'footer_links': [
            ('offres.html', 'Offres Pass & Pro', 'cta_footer_offres'),
            ('fiabilite.html', 'Fiabilité des données', 'cta_footer_fiabilite'),
            ('previsions.html', 'Prévisions 7 jours', 'cta_footer_previsions'),
            ('cgv.html', 'CGV', 'cta_footer_cgv'),
            ('confidentialite.html', 'Confidentialité', 'cta_footer_confidentialite'),
            ('retractation.html', 'Rétractation', 'cta_footer_retractation'),
        ],
    },
    'puntacana': {
        'lang': 'en', 'name': 'Punta Cana', 'domain': 'sargasses-puntacana.com',
        'brand_region': 'Punta Cana', 'currency': '$', 'map_type': 'coast',
        'nav': [('carte.html', 'Map'), ('previsions.html', 'Forecast'), ('alertes.html', 'Alerts')],
        'beaches': [
            {'name': 'Bávaro Beach', 'spot': 'Bávaro', 'status': 'ok', 'trend': 'flat', 'updated': '18 min', 'x': 92, 'y': 100},
            {'name': 'Macao Beach', 'spot': 'Macao', 'status': 'warn', 'trend': 'up', 'updated': '20 min', 'x': 132, 'y': 96},
            {'name': 'Uvero Alto', 'spot': 'Uvero Alto', 'status': 'ok', 'trend': 'down', 'updated': '17 min', 'x': 172, 'y': 92},
            {'name': 'Juanillo Beach', 'spot': 'Cap Cana', 'status': 'ok', 'trend': 'flat', 'updated': '22 min', 'x': 248, 'y': 88},
            {'name': 'Arena Gorda', 'spot': 'Arena Gorda', 'status': 'warn', 'trend': 'up', 'updated': '16 min', 'x': 52, 'y': 104},
            {'name': 'Cabeza de Toro', 'spot': 'Cabeza de Toro', 'status': 'bad', 'trend': 'up', 'updated': '13 min', 'x': 18, 'y': 110},
        ],
        'offers': [
            {'name': 'Traveler Pass — 30 days', 'price': '16.99', 'per': 'one-time payment', 'cta': 'Buy the 30-day Pass',
             'cta_id': 'cta_pass30', 'link': 'https://buy.stripe.com/TEST_PASS30_PC', 'featured': True,
             'features': ['Track up to 3 beaches for 30 days', 'Priority email alerts', '7-day forecast per beach', 'Full trip history', 'Perfect for a 2–4 week stay']},
            {'name': 'Pro Monthly', 'price': '89', 'per': 'per month', 'cta': 'Subscribe — Pro Monthly',
             'cta_id': 'cta_proM', 'link': 'https://buy.stripe.com/TEST_PRO_M_PC', 'featured': False,
             'features': ['API access and data export', 'All beaches in the region', 'Multi-beach dashboard', 'Real-time webhook alerts', 'Priority support']},
        ],
        'testimonials': [
            {'text': 'I run beach excursions every day. One look at the map in the morning and I know which beach to promise my guests.',
             'author': 'Luis Ferreira', 'role': 'Excursions manager, Bávaro', 'color': '#0EA5E9', 'initials': 'LF'},
            {'text': 'We almost took the family to Macao on a heavy sargassum day. The alert email saved the afternoon.',
             'author': 'Ashley Grant', 'role': 'Family traveler, Toronto', 'color': '#12A150', 'initials': 'AG'},
            {'text': 'My surf school schedule is now built around the 7-day forecast. Zero cancellations since March.',
             'author': 'Diego Ramírez', 'role': 'Surf school owner, Macao', 'color': '#D97706', 'initials': 'DR'},
        ],
        'footer_links': [
            ('offres.html', 'Offers & pricing', 'cta_footer_offres'),
            ('fiabilite.html', 'Data reliability', 'cta_footer_fiabilite'),
            ('previsions.html', '7-day forecast', 'cta_footer_previsions'),
            ('cgv.html', 'Terms of sale', 'cta_footer_cgv'),
            ('confidentialite.html', 'Privacy', 'cta_footer_confidentialite'),
            ('retractation.html', 'Withdrawal', 'cta_footer_retractation'),
        ],
    },
    'cancun': {
        'lang': 'en', 'name': 'Cancún', 'domain': 'sargasses-cancun.com',
        'brand_region': 'Cancún', 'currency': '$', 'map_type': 'coast-narrow',
        'nav': [('carte.html', 'Map'), ('previsions.html', 'Forecast'), ('alertes.html', 'Alerts')],
        'beaches': [
            {'name': 'Playa Delfines', 'spot': 'Zona Hotelera', 'status': 'ok', 'trend': 'flat', 'updated': '16 min', 'x': 26, 'y': 92},
            {'name': 'Playa Caracol', 'spot': 'Punta Cancún', 'status': 'ok', 'trend': 'down', 'updated': '19 min', 'x': 12, 'y': 100},
            {'name': 'Playa Langosta', 'spot': 'Zona Hotelera', 'status': 'warn', 'trend': 'up', 'updated': '15 min', 'x': 52, 'y': 100},
            {'name': 'Playa Gaviota Azul', 'spot': 'Zona Hotelera', 'status': 'warn', 'trend': 'up', 'updated': '18 min', 'x': 128, 'y': 88},
            {'name': 'Playa Chac Mool', 'spot': 'Chac Mool', 'status': 'ok', 'trend': 'flat', 'updated': '21 min', 'x': 178, 'y': 82},
            {'name': 'Playa Nisuc', 'spot': 'Isla Blanca', 'status': 'bad', 'trend': 'up', 'updated': '12 min', 'x': 292, 'y': 74},
        ],
        'offers': [
            {'name': 'Traveler Pass — 30 days', 'price': '16.99', 'per': 'one-time payment', 'cta': 'Buy the 30-day Pass',
             'cta_id': 'cta_pass30', 'link': 'https://buy.stripe.com/TEST_PASS30_CUN', 'featured': True,
             'features': ['Track up to 3 beaches for 30 days', 'Priority email alerts', '7-day forecast per beach', 'Full trip history', 'Perfect for a 2–4 week stay']},
            {'name': 'Pro Monthly', 'price': '89', 'per': 'per month', 'cta': 'Subscribe — Pro Monthly',
             'cta_id': 'cta_proM', 'link': 'https://buy.stripe.com/TEST_PRO_M_CUN', 'featured': False,
             'features': ['API access and data export', 'All beaches in the region', 'Multi-beach dashboard', 'Real-time webhook alerts', 'Priority support']},
        ],
        'testimonials': [
            {'text': 'Semana Santa is chaos. With this map I move my guests from the hotel zone north to Isla Blanca the day before the sargassum lands.',
             'author': 'Roberto Cámara', 'role': 'Hotel manager, Zona Hotelera', 'color': '#0EA5E9', 'initials': 'RC'},
            {'text': 'Our group planned three days between three beaches. The alerts told us exactly which two to keep.',
             'author': 'Amanda Cole', 'role': 'Group traveler, Chicago', 'color': '#12A150', 'initials': 'AC'},
            {'text': 'I run boat tours daily. The forecast is what decides my route. It has been right all season.',
             'author': 'Jorge Núñez', 'role': 'Boat tour operator, Cancún', 'color': '#D97706', 'initials': 'JN'},
        ],
        'footer_links': [
            ('offres.html', 'Offers & pricing', 'cta_footer_offres'),
            ('fiabilite.html', 'Data reliability', 'cta_footer_fiabilite'),
            ('previsions.html', '7-day forecast', 'cta_footer_previsions'),
            ('cgv.html', 'Terms of sale', 'cta_footer_cgv'),
            ('confidentialite.html', 'Privacy', 'cta_footer_confidentialite'),
            ('retractation.html', 'Withdrawal', 'cta_footer_retractation'),
        ],
    },
    'miami': {
        'lang': 'en', 'name': 'Miami', 'domain': 'sargasses-miami.com',
        'brand_region': 'Miami', 'currency': '$', 'map_type': 'coast',
        'nav': [('carte.html', 'Map'), ('previsions.html', 'Forecast'), ('alertes.html', 'Alerts')],
        'beaches': [
            {'name': 'Lummus Park', 'spot': 'South Beach', 'status': 'ok', 'trend': 'flat', 'updated': '14 min', 'x': 66, 'y': 88},
            {'name': '7th Street Beach', 'spot': 'Mid-Beach', 'status': 'ok', 'trend': 'down', 'updated': '17 min', 'x': 104, 'y': 84},
            {'name': 'North Shore', 'spot': 'North Beach', 'status': 'ok', 'trend': 'flat', 'updated': '20 min', 'x': 172, 'y': 72},
            {'name': 'Crandon Park', 'spot': 'Key Biscayne', 'status': 'warn', 'trend': 'up', 'updated': '16 min', 'x': 40, 'y': 86},
            {'name': 'Haulover Park', 'spot': 'Haulover', 'status': 'warn', 'trend': 'up', 'updated': '15 min', 'x': 228, 'y': 68},
            {'name': 'Sunny Isles', 'spot': 'Sunny Isles', 'status': 'bad', 'trend': 'up', 'updated': '11 min', 'x': 292, 'y': 62},
        ],
        'offers': [
            {'name': 'Traveler Pass — 30 days', 'price': '16.99', 'per': 'one-time payment', 'cta': 'Buy the 30-day Pass',
             'cta_id': 'cta_pass30', 'link': 'https://buy.stripe.com/TEST_PASS30_MIA', 'featured': True,
             'features': ['Track up to 3 beaches for 30 days', 'Priority email alerts', '7-day forecast per beach', 'Full trip history', 'Perfect for a 2–4 week stay']},
            {'name': 'Pro Monthly', 'price': '89', 'per': 'per month', 'cta': 'Subscribe — Pro Monthly',
             'cta_id': 'cta_proM', 'link': 'https://buy.stripe.com/TEST_PRO_M_MIA', 'featured': False,
             'features': ['API access and data export', 'All beaches in the region', 'Multi-beach dashboard', 'Real-time webhook alerts', 'Priority support']},
        ],
        'testimonials': [
            {'text': 'I teach paddleboarding at North Shore. I check the map every morning before I post the day\'s meeting point.',
             'author': 'Carlos Mendez', 'role': 'Paddle instructor, North Beach', 'color': '#0EA5E9', 'initials': 'CM'},
            {'text': 'We almost drove to Key Biscayne on a heavy day. The alert email made us change plans last minute.',
             'author': 'Brittany Shaw', 'role': 'Weekend father of three', 'color': '#12A150', 'initials': 'BS'},
            {'text': 'My rental company answers the same question all day: is the beach clean? Now I just send the link.',
             'author': 'Natalia Reyes', 'role': 'Vacation rentals, Sunny Isles', 'color': '#D97706', 'initials': 'NR'},
        ],
        'footer_links': [
            ('offres.html', 'Offers & pricing', 'cta_footer_offres'),
            ('fiabilite.html', 'Data reliability', 'cta_footer_fiabilite'),
            ('previsions.html', '7-day forecast', 'cta_footer_previsions'),
            ('cgv.html', 'Terms of sale', 'cta_footer_cgv'),
            ('confidentialite.html', 'Privacy', 'cta_footer_confidentialite'),
            ('retractation.html', 'Withdrawal', 'cta_footer_retractation'),
        ],
    },
}

# ============================ ASSEMBLAGE ============================

def alert_form(region, page_key):
    t = T[region['lang']]
    site = 'sargasses_' + region['name'].lower().replace(' ', '_')
    email_ph = 'votre@email.com' if region['lang'] == 'fr' else 'your@email.com'
    beach_ph = 'Votre plage (ex: ' + region['beaches'][0]['name'] + ')' if region['lang'] == 'fr' \
        else 'Your beach (e.g. ' + region['beaches'][0]['name'] + ')'
    label_email = 'Adresse email' if region['lang'] == 'fr' else 'Email address'
    label_beach = 'Plage à suivre' if region['lang'] == 'fr' else 'Beach to follow'
    msg = 'Votre alerte est activée — un email de confirmation arrive.' if region['lang'] == 'fr' \
        else 'Your alert is active — a confirmation email is on its way.'
    return f'''<!-- Formulaire alerte -->
<section class="section section-tight" id="alerte">
  <div class="container">
    <div class="form-card reveal">
      <form id="alerte-form" data-cro="alerte_form">
        <div class="form-group">
          <label class="form-label" for="f-email">{label_email}</label>
          <input class="form-input" type="email" id="f-email" placeholder="{email_ph}" required>
        </div>
        <div class="form-group">
          <label class="form-label" for="f-beach">{label_beach}</label>
          <input class="form-input" type="text" id="f-beach" placeholder="{beach_ph}">
        </div>
        <button class="btn btn-primary btn-block btn-lg" type="submit" data-cta="cta_form_alerte" data-page="{page_key}" data-site="{site}">{t['form_btn']}</button>
        <p class="form-help">{t['form_help']}</p>
        <p class="form-msg">{msg}</p>
      </form>
    </div>
  </div>
</section>
'''

def benefits_section(region, page_key):
    t = T[region['lang']]
    items = [('b_1_t', 'b_1_p'), ('b_2_t', 'b_2_p'), ('b_3_t', 'b_3_p')]
    cells = ''.join(f'''      <div class="card card-hover reveal">
        <div class="benefit">
          <span class="benefit-icon" aria-hidden="true">{CHECK_SVG}</span>
          <div><h3>{t[tt]}</h3><p>{t[tp]}</p></div>
        </div>
      </div>''' for tt, tp in items)
    return f'''<!-- Bénéfices -->
<section class="section">
  <div class="container">
    <div class="grid grid-3">
{cells}
    </div>
  </div>
</section>
'''

def b2b_form_section(region, page_key):
    t = T[region['lang']]
    site = 'sargasses_' + region['name'].lower().replace(' ', '_')
    return f'''<!-- Formulaire Pro -->
<section class="section section-tight">
  <div class="container">
    <div class="card reveal" style="max-width:640px; margin:0 auto;">
      <h2 style="font-size:var(--t-xl);">{t['b2b_title']}</h2>
      <p class="small">{t['b2b_text']}</p>
      <form data-cro="b2b_form" style="display:grid; gap:var(--s3); margin-top:var(--s4)">
        <input class="form-input" type="text" placeholder="{'Nom / Société' if region['lang'] == 'fr' else 'Name / company'}">
        <input class="form-input" type="email" placeholder="{'Email professionnel' if region['lang'] == 'fr' else 'Work email'}">
        <button class="btn btn-outline btn-block" type="submit" data-cta="cta_b2b_{page_key}" data-page="{page_key}" data-site="{site}">{t['b2b_btn']}</button>
        <p class="form-msg">{t['b2b_done']}</p>
      </form>
    </div>
  </div>
</section>
'''

def reliability_section(region, page_key):
    t = T[region['lang']]
    site = 'sargasses_' + region['name'].lower().replace(' ', '_')
    secs = ''.join(f'<h2>{h}</h2><p>{b}</p>' for h, b in t['reli_sections'])
    return f'''<!-- Fiabilité -->
<section class="section section-tight">
  <div class="container">
    <div class="doc reveal">
      {secs}
    </div>
  </div>
</section>
<section class="section-tight">
  <div class="container">
    <div class="stats-band reveal">
      <div class="grid grid-2">
        <div class="stat"><div class="stat-value">{t['reli_score']}</div><div class="stat-label">{t['reli_score_label']}</div></div>
        <div class="stat"><div class="stat-value">2</div><div class="stat-label">{'satellites croisés' if region['lang'] == 'fr' else 'satellites cross-checked'}</div></div>
      </div>
    </div>
  </div>
</section>
'''

def legal_sections(region, kind):
    lang = region['lang']
    d = region['domain']
    cur = region['currency']
    if kind == 'cgv':
        if lang == 'fr':
            return [
                ('1. Champ d\'application', f'Les présentes conditions générales de vente s\'appliquent à toutes les ventes de Pass voyageur et d\'abonnements Pro conclues sur le site {d}.'),
                ('2. Prix', f'Les prix sont ceux affichés sur la page Offres. Ils sont exprimés en {cur}, toutes taxes comprises. Les Pass voyageur ne sont pas renouvelés automatiquement.'),
                ('3. Paiement', 'Le paiement s\'effectue en ligne par carte bancaire via Stripe. L\'accès est activé dès la confirmation du paiement.'),
                ('4. Droit de rétractation', 'Vous disposez d\'un délai de 14 jours pour les prestations non encore exécutées. Voir la page Droit de rétractation.'),
                ('5. Résiliation', 'Les abonnements Pro sont résiliables à tout moment depuis votre espace client, sans préavis.'),
                ('6. Données personnelles', 'Le traitement de vos données est décrit dans notre politique de confidentialité.'),
            ]
        return [
            ('1. Scope', f'These terms of sale apply to all traveler passes and Pro subscriptions purchased on {d}.'),
            ('2. Prices', f'Prices are those shown on the Offers page, expressed in {cur}, all taxes included. Traveler passes are not automatically renewed.'),
            ('3. Payment', 'Payment is made online by credit card via Stripe. Access is enabled as soon as payment is confirmed.'),
            ('4. Right of withdrawal', 'You have a 14-day period for services not yet performed. See the Right of withdrawal page.'),
            ('5. Cancellation', 'Pro subscriptions can be cancelled anytime from your account, without notice.'),
            ('6. Personal data', 'How we process your data is described in our privacy policy.'),
        ]
    if kind == 'confidentialite':
        if lang == 'fr':
            return [
                ('Données collectées', 'Nous collectons votre adresse email et la ou les plages que vous choisissez de suivre lorsque vous activez une alerte gratuite ou achetez une offre.'),
                ('Cookies et mesure d\'audience', 'Un bandeau de consentement s\'affiche lors de votre première visite. Aucun cookie de mesure d\'audience n\'est déposé avant votre consentement explicite.'),
                ('Base légale', 'Le traitement repose sur votre consentement pour les alertes gratuites et sur l\'exécution du contrat pour les offres payantes.'),
                ('Vos droits', 'Vous disposez d\'un droit d\'accès, de rectification, d\'effacement et d\'opposition. Ces demandes peuvent être adressées via le site.'),
                ('Conservation', 'Vos données sont conservées pendant la durée de votre abonnement, puis supprimées sous 12 mois.'),
            ]
        return [
            ('Data collected', 'We collect your email address and the beach or beaches you choose to follow when you activate a free alert or purchase a plan.'),
            ('Cookies and analytics', 'A consent banner is shown on your first visit. No analytics cookie is set before your explicit consent.'),
            ('Legal basis', 'Processing is based on your consent for free alerts and on contract performance for paid plans.'),
            ('Your rights', 'You have the right to access, rectify, erase and object. Requests can be sent through the website.'),
            ('Retention', 'Your data is kept for the duration of your subscription, then deleted within 12 months.'),
        ]
    if lang == 'fr':
        return [
            ('Délai de rétractation', 'Conformément à l\'article L.221-18 du Code de la consommation, vous disposez d\'un délai de 14 jours pour exercer votre droit de rétractation, sans avoir à justifier de motif.'),
            ('Point de départ', 'Le délai court à compter de la conclusion du contrat, c\'est-à-dire de la date de confirmation du paiement.'),
            ('Exceptions', 'Conformément à l\'article L.221-28 du Code de la consommation, le droit de rétractation ne peut pas être exercé pour les prestations d\'accès immédiat dont l\'exécution a commencé avec votre accord préalable et exprès.'),
            ('Comment l\'exercer', 'Adressez votre demande via le site {d}. Le remboursement est effectué sous 14 jours par le même moyen de paiement.'),
        ]
    return [
        ('Withdrawal period', 'You have a 14-day period to exercise your right of withdrawal without giving a reason.'),
        ('Start of the period', 'The period runs from the conclusion of the contract, i.e. the date the payment is confirmed.'),
        ('Exceptions', 'The right of withdrawal cannot be exercised for immediate-access services whose execution has begun with your prior express consent.'),
        ('How to exercise it', 'Send your request through {d}. Refunds are made within 14 days to the original payment method.'),
    ]

def legal_page(region, page_key, kind):
    t = T[region['lang']]
    site = 'sargasses_' + region['name'].lower().replace(' ', '_')
    titles = {'cgv': t['cgv_title'], 'confidentialite': t['conf_title'], 'retractation': t['retr_title']}
    ledes = {'cgv': t['cgv_lede'], 'confidentialite': t['conf_lede'], 'retractation': t['retr_lede']}
    secs = legal_sections(region, kind)
    body = ''.join(f'<h2>{h}</h2><p>{b.format(d=region["domain"])}</p>' for h, b in secs)
    parts = [head(region, titles[kind], ledes[kind], page_key)]
    parts.append(header(region, page_key))
    parts.append(hero(region, page_key, titles[kind], ledes[kind] + ' — ' + region['name']))
    parts.append(f'''<section class="section section-tight">
  <div class="container container-narrow">
    <div class="doc reveal">
      <p class="doc-meta">{t['legal_last_update']}</p>
{body}
    </div>
  </div>
</section>
''')
    parts.append(footer(region, page_key))
    parts.append(sticky_cta(region, page_key))
    parts.append(gdpr(region, page_key))
    return ''.join(parts)

def page_carte(region):
    t = T[region['lang']]
    parts = [head(region, f"Carte en temps réel — {region['name']}", t['hero_lede'].replace("'", "'"), 'carte')]
    parts.append(header(region, 'carte'))
    parts.append(hero(region, 'carte'))
    parts.append(map_section(region, 'carte', t))
    parts.append(forecast_section(region, 'carte'))
    parts.append(steps_section(region, 'carte'))
    parts.append(stats_band(region, 'carte'))
    parts.append(testimonials_section(region, 'carte'))
    parts.append(pricing_section(region, 'carte', limit=2))
    parts.append(faq_section(region, 'carte'))
    parts.append(cta_band(region, 'carte'))
    parts.append(sticky_cta(region, 'carte'))
    parts.append(footer(region, 'carte'))
    parts.append(gdpr(region, 'carte'))
    return ''.join(parts)

def page_offres(region):
    t = T[region['lang']]
    parts = [head(region, f"{t['offres_title']} — {region['name']}", t['offres_lede'], 'offres')]
    parts.append(header(region, 'offres'))
    parts.append(hero(region, 'offres', t['offres_title'], t['offres_lede']))
    parts.append(pricing_section(region, 'offres'))
    parts.append(b2b_form_section(region, 'offres'))
    parts.append(faq_section(region, 'offres'))
    parts.append(cta_band(region, 'offres'))
    parts.append(sticky_cta(region, 'offres'))
    parts.append(footer(region, 'offres'))
    parts.append(gdpr(region, 'offres'))
    return ''.join(parts)

def page_alertes(region):
    t = T[region['lang']]
    site = 'sargasses_' + region['name'].lower().replace(' ', '_')
    parts = [head(region, f"{t['alertes_title']} — {region['name']}", t['alertes_lede'], 'alertes')]
    parts.append(header(region, 'alertes'))
    parts.append(hero(region, 'alertes', t['alertes_title'], t['alertes_lede']))
    parts.append(alert_form(region, 'alertes'))
    parts.append(benefits_section(region, 'alertes'))
    parts.append(testimonials_section(region, 'alertes'))
    parts.append(faq_section(region, 'alertes'))
    parts.append(f'''<section class="section-tight">
  <div class="container">
    <div class="card card-hover reveal" style="display:flex; flex-wrap:wrap; gap:var(--s4); align-items:center; justify-content:space-between;">
      <div>
        <h2 style="font-size:var(--t-xl);">{t['map_title']}</h2>
        <p class="small" style="margin:0">{t['map_caption']}</p>
      </div>
      <a href="carte.html" class="btn btn-outline" data-cta="cta_carte_alertes" data-page="alertes" data-site="{site}">{t['view_map']}</a>
    </div>
  </div>
</section>
''')
    parts.append(sticky_cta(region, 'alertes'))
    parts.append(footer(region, 'alertes'))
    parts.append(gdpr(region, 'alertes'))
    return ''.join(parts)

def page_previsions(region):
    t = T[region['lang']]
    site = 'sargasses_' + region['name'].lower().replace(' ', '_')
    seq = ['ok', 'ok', 'warn', 'warn', 'bad', 'warn', 'ok']
    days = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'] if region['lang'] == 'fr' else \
           ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

    def beach_forecast(region, index):
        return [seq[(i + index) % len(seq)] for i in range(len(seq))]

    parts = [head(region, f"{t['previsions_title']} — {region['name']}", t['previsions_note'], 'previsions')]
    parts.append(header(region, 'previsions'))
    parts.append(hero(region, 'previsions', t['previsions_title'], t['previsions_lede']))
    parts.append(forecast_section(region, 'previsions'))
    parts.append(f'''<section class="section section-tight">
  <div class="container">
    <div class="reveal">
      <h2 style="margin-top:0">{'Prévision par plage' if region['lang'] == 'fr' else 'Forecast by beach'}</h2>
      <p style="font-size:var(--t-sm)">{t['previsions_note']}</p>
      <div style="display:flex; flex-direction:column; gap:var(--s3); margin-top:var(--s5)">
''')
    for idx, beach in enumerate(region['beaches']):
        statuses = beach_forecast(region, idx)
        cell_dots = ''.join(f'<div class="dot-{status}" title="{label_status(region["lang"], status)}"></div>'
                            for status in statuses)
        parts.append(f'''<div class="forecast-card" style="text-align:left">
          <div style="display:grid; grid-template-columns: 1fr 1fr; gap:var(--s3)">
            <div>
              <div class="forecast-value">{beach['name']}</div>
              <div class="forecast-label">{beach['spot']}</div>
            </div>
            <div class="dot-row">{cell_dots}</div>
          </div>
        </div>
''')
    parts.append(f'''      </div>
      <p class="small" style="margin-top:var(--s4)">{'Chaque point représente un jour.' if region['lang'] == 'fr' else 'Each dot represents one day.'}</p>
    </div>
  </div>
</section>
''')
    parts.append(f'''<section class="section-tight">
  <div class="container">
    <div class="card card-hover reveal" style="display:flex; flex-wrap:wrap; gap:var(--s4); align-items:center; justify-content:space-between;">
      <div>
        <h2 style="font-size:var(--t-xl)">{t['map_title']}</h2>
        <p class="small" style="margin:0">{t['map_caption']}</p>
      </div>
      <a href="carte.html" class="btn btn-outline" data-cta="cta_carte_previsions" data-page="previsions" data-site="{site}">{t['view_map']}</a>
    </div>
  </div>
</section>
''')
    parts.append(cta_band(region, 'previsions'))
    parts.append(sticky_cta(region, 'previsions'))
    parts.append(footer(region, 'previsions'))
    parts.append(gdpr(region, 'previsions'))
    return ''.join(parts)

def page_fiabilite(region):
    t = T[region['lang']]
    parts = [head(region, f"{t['reli_title']} — {region['name']}", t['reli_lede'], 'fiabilite')]
    parts.append(header(region, 'fiabilite'))
    parts.append(hero(region, 'fiabilite', t['reli_title'], t['reli_lede']))
    parts.append(reliability_section(region, 'fiabilite'))
    parts.append(cta_band(region, 'fiabilite'))
    parts.append(sticky_cta(region, 'fiabilite'))
    parts.append(footer(region, 'fiabilite'))
    parts.append(gdpr(region, 'fiabilite'))
    return ''.join(parts)

def label_status(lang, status):
    if lang == 'fr':
        return 'Propre' if status == 'ok' else ('Modéré' if status == 'warn' else 'Impacté')
    return 'Clean' if status == 'ok' else ('Moderate' if status == 'warn' else 'Heavy')

def build_page(region, page_key):
    if page_key == 'carte':
        return page_carte(region)
    if page_key == 'offres':
        return page_offres(region)
    if page_key == 'alertes':
        return page_alertes(region)
    if page_key == 'previsions':
        return page_previsions(region)
    if page_key == 'fiabilite':
        return page_fiabilite(region)
    return legal_page(region, page_key, page_key)

def main():
    count = 0
    for region_key, region in REGIONS.items():
        region_dir = os.path.join(SITES_DIR, region_key)
        os.makedirs(region_dir, exist_ok=True)
        pages = ['carte', 'offres', 'alertes', 'previsions', 'fiabilite',
                 'cgv', 'confidentialite', 'retractation']
        for page_key in pages:
            path = os.path.join(region_dir, f'{page_key}.html')
            content = build_page(region, page_key)
            with open(path, 'w', encoding='utf-8') as f:
                f.write(content)
            print(f'OK  {path}')
            count += 1
    print(f'\n{count} pages générées.')

if __name__ == '__main__':
    main()