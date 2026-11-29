# REV-2 / REV-3 — Audits source (mobile UX + CRO)

Date : 2026-11-29 · mission SG-P1-002 · methode : scan regex des fichiers, chaque constat porte son numero de ligne.

Fichiers inventories :
- `src/ArchipelView.jsx` : 103 lignes
- `src/BeachSheet.jsx` : 602 lignes
- `src/PassOffer.jsx` : 187 lignes
- `src/WeekHub.jsx` : 739 lignes
- `src/HomeHeroV2.jsx` : 334 lignes

---

## REV-2 — Mobile UX (`ArchipelView.jsx`, `BeachSheet.jsx`)


### unites viewport (100vh = bug iOS Safari)  (0)

### unites viewport (100vh = bug iOS Safari)  (0)

### paddings safe-area (zone sous le notch)  (0)

### paddings safe-area (zone sous le notch)  (1)
  L492: <div style={{padding:"0 16px calc(20px + env(safe-area-inset-bottom))",borderTop:`2px solid ${COMIC.ink}18`,marginTop:4,position:"relative"}}>

### gestion du scroll tactile  (0)

### gestion du scroll tactile  (1)
  L316: WebkitOverflowScrolling:"touch",animation:"bsUp .42s cubic-bezier(.16,1,.3,1) both",fontFamily:"'Bricolage Grotesque',system-ui,sans-serif"}}>

### cibles tactiles candidates < 44px  (0)

### cibles tactiles candidates < 44px  (2)
  L323: style={{position:"absolute",top:14,right:14,width:34,height:34,borderRadius:"50%",border:`2.5px solid ${COMIC.ink}`,background:"#fff",boxShadow:`2px 2px 0 
  L543: <div style={{height:34,borderRadius:7,border:`2.5px solid ${COMIC.ink}`,background:comicStatusColor(d.status),animation:"bsPop .5s cubic-bezier(.16,1,.3,1)

### texte < 16px (zoom iOS auto)  (0)

### texte < 16px (zoom iOS auto)  (3)
  L374: {!hasTrustedObservation&&<div data-testid="stale-observation-notice" role="status" style={{margin:"0 0 18px",padding:"13px 15px",border:"2px solid #1b2522"
  L430: <button onClick={onCTA} className="bs-gobtn" style={{display:"inline-flex",alignItems:"center",justifyContent:"center",gap:8,padding:"12px 24px",width:"aut
  L515: <div style={{fontFamily:"'JetBrains Mono',ui-monospace,monospace",fontWeight:700,fontSize:38,lineHeight:.85,letterSpacing:"-1px",fontVariantNumeric:"tabula

### RESIDU VIOLET (interdit)  (0)

### RESIDU VIOLET (interdit)  (0)


---

## REV-3 — CRO (`PassOffer.jsx`, `WeekHub.jsx`)


### ouverture hors site (perte de contexte)  (1)
  L148: <a href={lang === "en" ? "/reliability/" : lang === "es" ? "/fiabilidad/" : "/fiabilite/"} target="_blank" rel="noopener"

### ouverture hors site (perte de contexte)  (0)

### declencheurs achat (logique INTACTE, lecture seule)  (6)
  L55: localStorage.setItem('sg_checkout_started_at', Date.now())
  L79: <button onClick={buy} className="sg-passcard-hero" style={{
  L160: <span>Mollie</span><span aria-hidden="true">·</span>
  L170: {_t(lang, "Mollie · Sans engagement · 2 clics", "Mollie · No commitment · 2 clicks", "Mollie · Sin compromiso · 2 clics")}
  L172: <button onClick={buy} style={{ flex: "0 0 auto", padding: "9px 18px", borderRadius: 12, border: "none", background: "linear-gradient(135deg,#FFE47A,#FFC72C
  L176: <span>🔒 Mollie</span><span aria-hidden="true">·</span>

### declencheurs achat (logique INTACTE, lecture seule)  (10)
  L391: onClick={(e)=>{ if(e.target===e.currentTarget){ onClose && onClose() } }}>
  L439: <button ref={closeRef} className="wk-close" onClick={()=>onClose&&onClose()} aria-label={_t(lang,"Fermer","Close","Cerrar")}
  L447: <button className="wk-card" onClick={()=>hero.safe&&pickBeach(hero.safe)} disabled={!hero.safe}
  L488: <button key={b.id} className="wk-item" onClick={()=>!activeIsHorizon&&pickBeach(b)} disabled={activeIsHorizon}
  L516: <button key={w.d} className="wk-chip" onClick={()=>setActiveDay(w.d)} aria-pressed={activeDay===w.d}
  L535: <button className="wk-gold" onClick={()=>seeOnMap(activeDay)} style={{flexShrink:0, font:"800 10.5px/1 'Bricolage Grotesque',system-ui,sans-serif", color:I
  L556: <button className="wk-planb" onClick={()=>pickBeach(alt.beach)} style={{marginTop:7, display:"flex", alignItems:"center", gap:6, textAlign:"left", width:"1
  L582: <button className="wk-card" onClick={goPremium}
  L638: <button key={m.idx} type="button" className="wk-chip wk-mois" aria-pressed={m.chosen} onClick={()=>pickMonth(m.idx)}
  L694: <button type="button" className="wk-link" onClick={()=>setShowExactDate(true)}

### attributs accessibles  (6)
  L122: <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
  L160: <span>Mollie</span><span aria-hidden="true">·</span>
  L161: <span>{_t(lang, "Pas d'abonnement", "No subscription", "Sin suscripción")}</span><span aria-hidden="true">·</span>
  L162: <span>{copy.days}</span><span aria-hidden="true">·</span>
  L176: <span>🔒 Mollie</span><span aria-hidden="true">·</span>
  L177: <span>💳 {_t(lang,"Sans carte","No card","Sin tarjeta")}</span><span aria-hidden="true">·</span>

### attributs accessibles  (16)
  L12: // Lazy → hors budget eager. a11y plancher : role=dialog, Échap, focus piégé+restauré,
  L37: <svg viewBox="0 0 56 40" aria-hidden="true" style={{display:"block",width:"100%",height:"auto"}}>
  L79: <svg width={size} height={size} viewBox="0 0 120 120" aria-hidden="true" style={{flexShrink:0}}>
  L114: <span aria-hidden="true" style={{width:5,height:5,borderRadius:"50%",boxSizing:"border-box",
  L389: <div role="dialog" aria-modal="true" className="sg-onink-scope" data-sg-live="1" aria-label={_t(lang,"Hub prévision de ta semaine","Your week forecast hub"
  L423: [data-wkhub] .wk-mois.wk-mois[aria-pressed="true"]{border:2.5px solid #0d0b14!important;box-shadow:0 0 0 2px #FFC72C!important}
  L439: <button ref={closeRef} className="wk-close" onClick={()=>onClose&&onClose()} aria-label={_t(lang,"Fermer","Close","Cerrar")}
  L497: {!activeIsHorizon && <span aria-hidden="true" style={{font:"800 14px/1 'Bricolage Grotesque',system-ui,sans-serif", color:INK}}>›</span>}
  L511: <div style={card} role="group" aria-label={_t(lang,"Choisir le jour","Choose the day","Elegir el día")}>
  L516: <button key={w.d} className="wk-chip" onClick={()=>setActiveDay(w.d)} aria-pressed={activeDay===w.d}
  L517: aria-label={`${ti(lang,DAY_LBL[w.d])} · ${w.known?w.clean+" "+_t(lang,"propres","clean","limpias"):_t(lang,"inconnu","unknown","desconocido")} · ${w.tier==
  L526: <span aria-hidden="true" style={{width:5, height:5, borderRadius:"50%", boxSizing:"border-box",
  L559: <span aria-hidden="true" style={{fontSize:13}}>→</span>
  L633: <div role="group" aria-label={_t(lang,"Choisir ton mois de voyage","Choose your travel month","Elegir tu mes de viaje")}
  L638: <button key={m.idx} type="button" className="wk-chip wk-mois" aria-pressed={m.chosen} onClick={()=>pickMonth(m.idx)}
  L639: aria-label={`${monthName(m.idx,lang)} · ${_t(lang,phLbl[0],phLbl[1],phLbl[2])}`}

### RESIDU VIOLET (interdit)  (0)

### RESIDU VIOLET (interdit)  (0)

### prix affiches (coherence pricing.js)  (2)
  L4: import{PASS_DAYS,formatCents,passBaseCents,passEffectiveCents,passCopy,resolvePass}from"./lib/pricing.js"
  L10: // Prix : source unique src/lib/pricing.js (miroir du serveur).

### prix affiches (coherence pricing.js)  (0)


---

## REV-1 — Design system (`HomeHeroV2.jsx`)


### RESIDU VIOLET (interdit)  (0)

### gris slate NEUTRES (autorises, non un defaut)  (0)

### or = accent premium uniquement  (5)
  L11: *   papier #FDFCF7, encre #0D0D0D, teal #1EC8B0, or #FFC72C RÉSERVÉ à l'accent
  L67: .hh-root .hh-go.gbtn{width:100%!important;max-width:360px!important;margin:0 auto!important;padding:15px 22px!important;font-family:Anton,"Bricolage Grotes
  L182: satellite: `<path d="M9 9h6v6H9z"/><path d="M7.4 9.6 5 7.2M16.6 14.4l2.4 2.4"/><rect x="1.8" y="2.4" width="5" height="3.4" rx=".8" transform="rotate(45 4.
  L183: cal7: `<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 9.6h17M8 3.2v3.4M16 3.2v3.4"/><path d="M10.6 7h7.8l-5.4 10" stroke="#FFC72C"/>`
  L184: bell: `<path d="M6 16.4v-4.9a6 6 0 0 1 12 0v4.9l1.6 2.2H4.4z"/><path d="M10 21a2.2 2.2 0 0 0 4 0" stroke="#FFC72C"/>`,

### statuts trio sacres  (3)
  L12: *   premium (le CTA). Statuts trio exclusifs : PROPRE #22C55E · MODÉRÉ #B87A00 ·
  L13: *   À ÉVITER #E8522A — jamais d'or sur un statut. Anton pour les titres (≤4 mots,
  L38: const STATUS = { clean: "#22C55E", moderate: "#B87A00", avoid: "#E8522A" }

### CTA teal / satellite-or / encre  (2)
  L11: *   papier #FDFCF7, encre #0D0D0D, teal #1EC8B0, or #FFC72C RÉSERVÉ à l'accent
  L35: const INK = "#0D0D0D"

### polices declarees  (12)
  L53: .hh-root{position:relative;z-index:1425;box-sizing:border-box;width:100%;min-height:100svh;max-height:100svh;overflow-y:auto;overscroll-behavior:contain;ba
  L58: .hh-brand{font-family:Anton,sans-serif;font-weight:400;font-size:19px;line-height:1;letter-spacing:.02em;text-transform:uppercase;color:${INK}}
  L61: .hh-stamp{font-family:Anton,sans-serif;font-size:9.5px;letter-spacing:.14em;text-transform:uppercase;color:${PAPER};background:${INK};padding:5px 9px;borde
  L64: .hh-title{font-family:Anton,sans-serif;font-weight:400;text-transform:uppercase;margin:0 0 10px}
  L67: .hh-root .hh-go.gbtn{width:100%!important;max-width:360px!important;margin:0 auto!important;padding:15px 22px!important;font-family:Anton,"Bricolage Grotes
  L70: .hh-ghost{display:block;width:100%;max-width:360px;margin:0 auto;background:${PAPER};color:${INK};border:2.5px solid ${INK};border-radius:12px;padding:12px
  L78: .hh-chip-k{font-family:Anton,sans-serif;font-size:12px;font-weight:400;letter-spacing:.05em;text-transform:uppercase;color:${INK};margin-bottom:2px}
  L83: .hh-card-t{font-family:Anton,sans-serif;font-size:12.5px;font-weight:400;letter-spacing:.03em;text-transform:uppercase;color:${INK};margin-bottom:2px}
  L85: .hh-prices{font-family:"JetBrains Mono",ui-monospace,monospace;font-size:11px;letter-spacing:.01em;text-align:center;color:rgba(13,13,13,.62);margin:0 0 14
  L102: .hh-root h1.hh-title{font-family:Anton,sans-serif!important;letter-spacing:.01em!important;text-shadow:none!important}
  L103: .hh-root .hh-close{font-family:inherit!important;border:2.5px solid ${INK}!important;border-radius:10px!important;box-shadow:3px 3px 0 ${INK}!important;col
  L104: .hh-root .hh-ghost{font-family:inherit!important;border:2.5px solid ${INK}!important;border-radius:12px!important;box-shadow:3px 3px 0 ${INK}!important;col

### emoji OS INTERDITS (pictos SVG maison obligatoires)  (2)
  L16: *   golden-hour. Zéro emoji OS (pictos SVG), zéro image/vidéo IA, zéro donnée
  L180: /* Pictos SVG maison : mono-trait, contour encre 2,5 px. Jamais d'emoji OS. */
