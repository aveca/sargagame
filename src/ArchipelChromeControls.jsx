/**
 * ArchipelChromeControls — contrôles migrés du Header dans la chrome du mode
 * CONTRÔLE (ArchipelView interne, racine fixed z1006 opaque qui enterre le
 * rail z700 — même cause racine que H6/monde, mesurée en prod 2026-12-07).
 * Chunk LAZY (importé via lazyWithRetry dans Sargasses_PROD) : monté
 * uniquement en mode contrôle ⇒ zéro octet sur le chemin critique monde
 * (budget gzip eager — le preload first-paint ne vise que WorldMapView).
 * Rollback : ?mapchrome=0 côté parent (props non transmises → rien monté).
 * Styles : classes .sg-arch-* d'app-runtime.css (verre sombre, triple-classe
 * forcée contre le skin .theme-comic button{...!important}).
 */
function _t(lang, fr, en, es) { return lang === "es" ? es : lang === "en" ? en : fr }

export default function ArchipelChromeControls({ lang, island, track, showIsland, showCluster, showTheme, showLang, onIslandChange, onLangToggle, langNext, theme, onThemeToggle, isPremium, onAccess, onEnableNotif, alertsOn }) {
  const bellOn = alertsOn != null ? !!alertsOn : (typeof Notification !== "undefined" && Notification.permission === "granted")
  return (<>
    {showIsland && (
      <div role="group" className="sg-arch-seg" aria-label={_t(lang, "Région", "Region", "Región")} onPointerDown={e => e.stopPropagation()}>
        {["mq", "gp"].map(id => (
          <button key={id} type="button" className="sg-arch-seg-btn" aria-pressed={island === id}
            onClick={e => { e.stopPropagation(); try { track && track("sg_island_switch", { to: id }) } catch (_) {}; onIslandChange(id) }}>{id === "mq" ? "MQ" : "GP"}</button>
        ))}
      </div>
    )}
    {showCluster && (
      <div className="sg-arch-cluster" onPointerDown={e => e.stopPropagation()}>
        {onEnableNotif && (
          <button type="button" className="sg-arch-btn" onClick={e => { e.stopPropagation(); onEnableNotif() }}
            aria-label={bellOn ? _t(lang, "Désactiver les alertes", "Turn off alerts", "Desactivar alertas") : _t(lang, "Activer les alertes", "Turn on alerts", "Activar alertas")}>
            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M6 9.5a6 6 0 0 1 12 0c0 4.4 1.8 5.5 1.8 5.5H4.2S6 13.9 6 9.5z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" fill={bellOn ? "currentColor" : "none"} />
              <path d="M10 19a2 2 0 0 0 4 0" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              {!bellOn && <path d="M4 4L20 20" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />}
            </svg>
          </button>
        )}
        {onAccess && (
          <button type="button" className="sg-arch-btn" onClick={e => { e.stopPropagation(); onAccess() }}
            aria-label={isPremium ? _t(lang, "Mon compte — gérer ou résilier l'abonnement", "My account — manage or cancel subscription", "Mi cuenta — gestionar o cancelar suscripción") : _t(lang, "Mon accès", "My access", "Mi acceso")}
            style={{ position: "relative" }}>
            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <circle cx="12" cy="8" r="3.4" stroke="currentColor" strokeWidth="2" />
              <path d="M5.5 19.5a6.5 6.5 0 0 1 13 0" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
            {isPremium && <span aria-hidden="true" style={{ position: "absolute", top: -4, right: -4, width: 13, height: 13, borderRadius: "50%", background: "#FFC72C", border: "2px solid #04090B" }} />}
          </button>
        )}
        {showTheme && (
          <button type="button" className="sg-arch-btn sg-arch-theme" onClick={e => { e.stopPropagation(); onThemeToggle() }}
            aria-label={theme === "dark" ? "Light mode" : "Dark mode"}>
            {theme === "dark"
              ? (<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4 7 7 0 1 0 20 14.5z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>)
              : (<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="4.2" stroke="currentColor" strokeWidth="2" /><g stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.7 1.7M16.7 16.7l1.7 1.7M18.4 5.6l-1.7 1.7M7.3 16.7l-1.7 1.7" /></g></svg>)}
          </button>
        )}
        {showLang && (
          <button type="button" className="sg-arch-btn sg-arch-lang" onClick={e => { e.stopPropagation(); onLangToggle() }}
            aria-label={langNext === "en" ? "Switch to English" : langNext === "es" ? "Cambiar a español" : "Passer en français"}>{String(langNext).toUpperCase()}</button>
        )}
      </div>
    )}
  </>)
}
