"""Branche le module sargasses_map.py dans le générateur (opération unique)."""
import io, re

P = r'C:\Users\user\Documents\money\cro-implementation\scripts\generate_design_pages.py'
raw = io.open(P, encoding='utf-8', newline='').read()
crlf = '\r\n' in raw
src = raw.replace('\r\n', '\n')

# 1) Remplacer le bloc de constantes SVG par l'import du module
start = src.index('# ---------- SVG de carte ----------')
end = src.index('# ---------- Textes communs FR / EN ----------')
new_block = '''# ---------- Carte SVG (module dédié) ----------

from sargasses_map import (
    MAPS, RAFTS, MAP_VIEWBOX, MAP_TYPE_OF, TREND_SVG,
    region_key_of, map_svg, map_section, beach_rows, pins_html, counts,
)

'''
src = src[:start] + new_block + src[end:]

# 2) Supprimer le TREND_SVG local (défini dans le module)
m = re.search(r"TREND_SVG = \{\n(?:.*?\n)*?\}\n", src)
assert m, 'TREND_SVG local introuvable'
src = src[:m.start()] + src[m.end():]

# 3) Supprimer les anciennes définitions pin() et map_section()
m = re.search(r"\ndef pin\(region, beach, page_key, site\):.*?\n\ndef map_section\(region, page_key\):.*?\n(?=\n# ={10,}|\ndef )", src, re.S)
assert m, 'pin/map_section introuvables'
src = src[:m.start()] + '\n' + src[m.end():]

# 4) Corriger l'appel (ajout de l'argument t)
assert "parts.append(map_section(region, 'carte'))" in src
src = src.replace("parts.append(map_section(region, 'carte'))",
                  "parts.append(map_section(region, 'carte', t))")

out = src.replace('\n', '\r\n') if crlf else src
io.open(P, 'w', encoding='utf-8', newline='').write(out)
print('OK —', len(src.splitlines()), 'lignes | CRLF:', crlf)
print('def map_section restant :', 'def map_section' in src)
print('appel corrigé :', "map_section(region, 'carte', t)" in src)