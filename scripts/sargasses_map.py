"""
Module carte des pages Sargasses (v3).

Rôle : produire une carte SVG vectorielle, stylisée, crédible et lisible,
pour chaque région, avec :
  - un tracé de côte lisible (terre + anneau de sable + liseré de ressac),
  - des bancs de sargasses dessinés dans l'eau,
  - une graticule, une rose des vents, une échelle,
  - des repères de villes (lisibilité géographique),
  - un repère (pin) par plage, positionné sur la côte.

CONTRAT DE STYLE (classes CSS, définies dans components/sargasses-design.css) :
  .map-panel            conteneur de la carte (fond eau)
  .map-svg              l'élément <svg>
  .map-graticule        lignes de la graticule (méridiens / parallèles)
  .map-surf             liseré de ressac (stroke large, opacité faible)
  .map-coast            terre : fill url(#mapLand-<clé>) + stroke sable
  .map-shore            segments de côte mis en avant
  .map-islet            îlots au large
  .map-weed .ellipse    radeaux de sargasses (remplissage brun, opacité < 1)
  .map-water-label      nom de la mer (petit, espacé, majuscules)
  .map-place-label      nom de ville sur la carte
  .map-compass          rose des vents
  .map-scale            barre d'échelle
  .map-pin              groupe <g> cliquable, data-beach="<nom plage>"
  .map-pin .halo        halo au survol / état actif
  .map-pin .pin-body    pastille de statut
  .map-legend           légende (propre / modéré / impacté / bancs)
  .map-caption          source des données

Règles absolues :
  - Garder l'attribut data-beach sur chaque .map-pin (synchronisé avec la
    liste des plages par le JS).
  - Garder la classe .reveal sur les blocs animés.
  - Ne rien changer aux prix, liens Stripe, ni au texte des plages.
"""

# ---------- Tracés de côte ----------

# Chaque entrée : (repères de villes, tracé Terre, eau à gauche/droite/haut/bas)

MAP_ISLAND = {
    'land': "M150,30 C182,44 190,74 180,104 C196,116 200,140 184,152 "
            "C184,170 176,180 168,168 C162,188 158,206 156,228 C152,254 138,278 120,290 "
            "C96,304 62,300 50,278 C40,258 48,238 56,220 C62,202 50,182 44,158 "
            "C36,130 44,100 60,78 C76,56 100,34 124,28 C132,26 142,26 150,30 Z",
    'shore': [("M176,100 C192,112 198,136 182,150"), ("M124,30 C100,40 74,60 58,84")],
    'islets': [],
    'water': [("Mer des Cara\u00ebbes", 14, 190, -90), ("Oc\u00e9an Atlantique", 218, 200, 90)],
    'places': [("Fort-de-France", 92, 172, 'end'), ("La Trinit\u00e9", 158, 44, 'start')],
}

MAP_BUTTERFLY = {
    'land': "M104,48 C122,42 132,60 126,80 C122,102 116,126 106,144 C96,162 78,168 66,156 "
            "C54,144 50,120 52,98 C54,74 78,54 104,48 Z "
            "M140,40 C170,30 200,42 202,68 C204,94 192,120 172,130 C154,138 134,130 128,110 "
            "C122,94 128,52 140,40 Z "
            "M118,76 L136,76 L136,98 L118,98 Z",
    'shore': [("M204,60 C210,80 202,104 186,118"), ("M96,44 C118,36 132,50 138,66"),
              ("M70,90 C58,104 58,126 66,144")],
    'islets': [],
    'water': [("Mer des Cara\u00efbes", 16, 112, -90), ("Oc\u00e9an Atlantique", 240, 118, 90)],
    'places': [("Pointe-\u00e0-Pitre", 132, 92, 'start'), ("Basse-Terre", 74, 132, 'end')],
}

MAP_COAST = {
    'land': "M0,118 C60,96 120,104 180,96 C240,88 280,96 320,88 L320,210 L0,210 Z",
    'shore': [("M0,118 C60,96 120,104 180,96 C240,88 280,96 320,88")],
    'islets': [(196, 58, 15, 6)],
    'water': [("Atlantic Ocean", 112, 44, 0)],
    'places': [("B\u00e1varo", 100, 134, 'start')],
}

# Miami : île-barrière (Miami Beach / Sunny Isles) séparée du continent
# par la baie (Biscayne Bay), avec passes (inlets) ouvertes sur l'océan.
MAP_BARRIER = {
    'land': "M0,90 C34,78 72,82 102,72 C114,80 118,96 110,106 C78,114 40,108 0,112 Z "
            "M150,64 C182,54 214,58 244,50 C256,58 260,76 252,86 C220,94 186,88 154,92 "
            "C148,84 146,72 150,64 Z "
            "M276,54 C296,46 312,50 320,44 L320,74 C312,84 296,80 280,72 C274,66 272,60 276,54 Z "
            "M0,150 C60,142 120,150 180,138 C240,128 282,140 320,130 L320,210 L0,210 Z",
    'shore': [("M0,90 C34,78 72,82 102,72"), ("M110,106 C78,114 40,108 0,112"),
              ("M150,64 C182,54 214,58 244,50"), ("M252,86 C220,94 186,88 154,92"),
              ("M276,54 C296,46 312,50 320,44"),
              ("M0,150 C60,142 120,150 180,138 C240,128 282,140 320,130")],
    'islets': [(60, 122, 15, 4)],
    'water': [("Atlantic Ocean", 96, 26, 0), ("Biscayne Bay", 110, 132, 0)],
    'places': [("Miami Beach", 24, 106, 'start'), ("Downtown Miami", 24, 176, 'start')],
}

MAP_COAST_NARROW = {
    'land': "M0,104 C70,72 150,120 220,88 C280,62 330,92 360,70 L360,150 "
            "C320,168 260,140 210,160 C150,182 80,140 0,162 Z",
    'shore': [("M0,104 C70,72 150,120 220,88 C280,62 330,92 360,70")],
    'islets': [(150, 40, 17, 5), (252, 36, 10, 4)],
    'water': [("Caribbean Sea", 150, 26, 0)],
    'places': [("Zona Hotelera", 96, 138, 'start')],
}

MAPS = {
    'island': MAP_ISLAND,
    'butterfly': MAP_BUTTERFLY,
    'coast': MAP_COAST,
    'barrier': MAP_BARRIER,
    'coast-narrow': MAP_COAST_NARROW,
}

# Bancs de sargasses : (x, y, envergure) dans le repère du viewBox
RAFTS = {
    'martinique': [(206, 132, 34), (222, 176, 42), (210, 232, 30), (232, 118, 24)],
    'guadeloupe': [(216, 92, 34), (232, 126, 42), (224, 156, 28)],
    'puntacana': [(78, 152, 30), (140, 162, 38), (212, 146, 32), (272, 140, 24)],
    'cancun': [(150, 138, 30), (216, 132, 34), (286, 120, 26)],
    'miami': [(48, 44, 26), (112, 36, 30), (176, 40, 24), (240, 32, 26)],
}

MAP_VIEWBOX = {
    'martinique': (0, 0, 260, 330),
    'guadeloupe': (0, 12, 250, 170),
    'puntacana': (0, 0, 320, 210),
    'cancun': (0, 0, 360, 150),
    'miami': (0, 0, 320, 210),
}

MAP_TYPE_OF = {
    'martinique': 'island', 'guadeloupe': 'butterfly', 'puntacana': 'coast',
    'cancun': 'coast-narrow', 'miami': 'barrier',
}

# Positions des ornements (rose des vents, échelle)
COMPASS_AT = {
    'martinique': (224, 46), 'guadeloupe': (216, 40), 'puntacana': (284, 44),
    'cancun': (326, 46), 'miami': (292, 24),
}
SCALE_AT = {
    'martinique': (34, 306), 'guadeloupe': (26, 154), 'puntacana': (26, 190),
    'cancun': (26, 132), 'miami': (26, 190),
}

# ---------- Petits graphiques ----------

TREND_SVG = {
    'up': '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" '
          'stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
          '<path d="M7 17 17 7M9 7h8v8"/></svg>',
    'down': '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" '
            'stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
            '<path d="M7 7l10 10M15 17h8V9"/></svg>',
    'flat': '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" '
            'stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14"/></svg>',
}

STATUS_COLOR = {'ok': 'var(--ok)', 'warn': 'var(--warn)', 'bad': 'var(--bad)'}
STATUS_BADGE = {'ok': 'badge-ok', 'warn': 'badge-warn', 'bad': 'badge-bad'}
STATUS_WEED = {'ok': 0.35, 'warn': 0.6, 'bad': 0.85}


# ---------- Utilitaires ----------

def region_key_of(region):
    """Clé stable de la région ('martinique', 'puntacana', 'cancun', ...)."""
    import unicodedata
    name = unicodedata.normalize('NFKD', region['name'])
    name = ''.join(c for c in name if not unicodedata.combining(c))
    return name.lower().replace(' ', '').replace('-', '').replace('_', '')


def _graticule(w, h, step=40):
    out = []
    x = step
    while x < w:
        out.append(f'<line class="map-graticule" x1="{x}" y1="0" x2="{x}" y2="{h}"/>')
        x += step
    y = step
    while y < h:
        out.append(f'<line class="map-graticule" x1="0" y1="{y}" x2="{w}" y2="{y}"/>')
        y += step
    return "\n".join("  " + l for l in out)


def _compass(key):
    x, y = COMPASS_AT[key]
    return (f'  <g class="map-compass" transform="translate({x},{y})" aria-hidden="true">\n'
            f'    <circle class="map-compass-ring" r="17"/>\n'
            f'    <path class="map-compass-needle" d="M0,-13 L4.5,5 L0,1.5 L-4.5,5 Z"/>\n'
            f'    <text class="map-compass-n" y="-21">N</text>\n'
            f'  </g>')


def _scale(key):
    x, y = SCALE_AT[key]
    w = 60  # 20 km \u00e9chelle
    return (f'  <g class="map-scale" transform="translate({x},{y})" aria-hidden="true">\n'
            f'    <line x1="0" y1="0" x2="{w}" y2="0"/>\n'
            f'    <line x1="0" y1="-4" x2="0" y2="4"/>\n'
            f'    <line x1="{w}" y1="-4" x2="{w}" y2="4"/>\n'
            f'    <text x="{w // 2}" y="-8">20 km</text>\n'
            f'  </g>')


def _water_labels(shape):
    out = []
    for label, x, y, rot in shape['water']:
        tr = f' transform="rotate({rot} {x} {y})"' if rot else ''
        out.append(f'  <text class="map-water-label" x="{x}" y="{y}"{tr}>{label}</text>')
    return "\n".join(out)


def _place_labels(shape):
    out = []
    for label, x, y, anchor in shape['places']:
        out.append(f'  <text class="map-place-label" x="{x}" y="{y}" '
                   f'text-anchor="{anchor}">{label}</text>')
    return "\n".join(out)


def _islets(shape, key):
    out = []
    for x, y, rx, ry in shape['islets']:
        out.append(f'  <ellipse class="map-islet" fill="url(#mapLand-{key})" cx="{x}" cy="{y}" rx="{rx}" ry="{ry}"/>')
    return "\n".join(out)


def _shore(shape):
    return "\n".join(f'  <path class="map-shore" d="{d}"/>' for d in shape['shore'])


def _weeds(key):
    """Bancs de sargasses, en opacit\u00e9 variable selon la pression r\u00e9gionale."""
    out = []
    for i, (x, y, span) in enumerate(RAFTS.get(key, [])):
        rot = -14 + ((i * 11) % 30) if i else -8
        out.append(
            f'  <g class="map-weed" transform="translate({x},{y}) rotate({rot})" aria-hidden="true">'
            f'<ellipse rx="{span}" ry="{span * 0.2}"/>'
            f'<ellipse rx="{span * 0.68}" ry="{span * 0.15}" cx="{span * 0.36}" cy="-{span * 0.09}"/>'
            f'<ellipse rx="{span * 0.5}" ry="{span * 0.11}" cx="-{span * 0.44}" cy="{span * 0.1}"/>'
            f'<ellipse rx="{span * 0.22}" ry="{span * 0.07}" cx="{span * 0.78}" cy="{span * 0.05}"/>'
            f'</g>'
        )
    return "\n".join(out)


def pins_html(region):
    """Rep\u00e8res (pins) de statut, un par plage."""
    out = []
    for beach in region['beaches']:
        color = STATUS_COLOR[beach['status']]
        out.append(
            f'  <g class="map-pin" data-beach="{beach["name"]}" role="button" tabindex="0" '
            f'aria-label="{beach["name"]}">\n'
            f'    <circle class="halo" cx="{beach["x"]}" cy="{beach["y"]}" r="14" fill="{color}"/>\n'
            f'    <circle class="pin-body" cx="{beach["x"]}" cy="{beach["y"]}" r="7" fill="{color}"/>\n'
            f'  </g>'
        )
    return "\n".join(out)


# ---------- Construction ----------

def map_svg(region, t):
    """Le <svg> complet de la carte."""
    key = region_key_of(region)
    shape = MAPS[MAP_TYPE_OF[key]]
    x, y, w, h = MAP_VIEWBOX[key]
    return f'''<svg class="map-svg" viewBox="{x} {y} {w} {h}" role="img"
     aria-label="{t['map_title']} — {region['name']}">
  <defs>
    <linearGradient id="mapLand-{key}" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#E9F5EE"/><stop offset="1" stop-color="#CBE8DA"/>
    </linearGradient>
  </defs>
  <g class="map-graticule-group" aria-hidden="true">
{_graticule(w, h)}
  </g>
{_water_labels(shape)}
  <path class="map-surf" d="{shape['land']}"/>
  <path class="map-coast" fill="url(#mapLand-{key})" d="{shape['land']}"/>
{_shore(shape)}
{_islets(shape, key)}
{_weeds(key)}
{_place_labels(shape)}
{_compass(key)}
{_scale(key)}
{pins_html(region)}
</svg>'''


def counts(region):
    ok = sum(1 for b in region['beaches'] if b['status'] == 'ok')
    warn = sum(1 for b in region['beaches'] if b['status'] == 'warn')
    bad = sum(1 for b in region['beaches'] if b['status'] == 'bad')
    return ok, warn, bad


def beach_rows(region, t):
    """La liste d\u00e9taill\u00e9e des plages, synchronis\u00e9e avec les pins."""
    rows = []
    for b in region['beaches']:
        badge = STATUS_BADGE[b['status']]
        label = (t['status_ok'] if b['status'] == 'ok'
                 else t['status_warn'] if b['status'] == 'warn' else t['status_bad'])
        rows.append(f'''      <div class="beach-row reveal" data-beach="{b['name']}">
        <div>
          <div class="beach-name">{b['name']}</div>
          <div class="beach-spot">{b['spot']}</div>
        </div>
        <span class="badge {badge} beach-status">{label}</span>
        <div class="beach-meta">
          <span class="trend {b['trend']}">{TREND_SVG[b['trend']]}{t['trend_' + b['trend']]}</span>
          <span>{t['updated'].format(t=b['updated'])}</span>
        </div>
      </div>''')
    return "\n".join(rows) + "\n"


def map_section(region, page_key, t):
    """Section compl\u00e8te : carte \u00e0 gauche, liste des plages \u00e0 droite."""
    ok, warn, bad = counts(region)
    return f'''<!-- \u00c9tat des plages en direct -->
<section class="section section-tight" id="plages">
  <div class="container">
    <div class="status-band reveal">
      <span class="status-chip"><strong>{t['today']} — {region['name']}</strong></span>
      <span class="status-chip"><i class="chip-dot ok" aria-hidden="true"></i>{ok} {t['chip_ok']}</span>
      <span class="status-chip"><i class="chip-dot warn" aria-hidden="true"></i>{warn} {t['chip_warn']}</span>
      <span class="status-chip"><i class="chip-dot bad" aria-hidden="true"></i>{bad} {t['chip_bad']}</span>
    </div>

    <div class="map-grid" style="margin-top:var(--s10)">
      <div class="map-panel reveal">
{map_svg(region, t)}
        <div class="map-legend">
          <span><i class="l-ok"></i>{t['legend_ok']}</span>
          <span><i class="l-warn"></i>{t['legend_warn']}</span>
          <span><i class="l-bad"></i>{t['legend_bad']}</span>
          <span><i class="l-weed"></i>{t['legend_weed']}</span>
        </div>
        <p class="map-caption">{t['map_caption']}</p>
      </div>

      <div>
        <h2 style="font-size:var(--t-xl); margin-bottom:var(--s5)">{t['beach_row_title']}</h2>
        <div class="beach-list">
{beach_rows(region, t)}
        </div>
      </div>
    </div>
  </div>
</section>
'''