/* Rappel rituel du matin — .ics quotidien gratuit (rétention, 2026-12-21).
   Aucun compte, aucune permission push, aucun envoi : l'utilisateur ajoute
   lui-même un événement récurrent 7 h à son calendrier. HONNÊTETÉ DATÉE :
   l'événement ne contient AUCUN verdict ni score (ils périmeraient dans le
   calendrier) — seulement l'invitation à consulter le verdict daté du jour,
   suspendu si la donnée satellite est en retard. */
const STR = {
  fr: { summary: b => "Verdict sargasses du matin — " + b,
        desc: u => "Consulte le verdict daté du jour avant de partir : " + u + " — si la donnée satellite est en retard, les verdicts sont suspendus et datés, jamais présentés comme actuels." },
  en: { summary: b => "Morning sargassum verdict — " + b,
        desc: u => "Check today's dated verdict before you head out: " + u + " — if satellite data is delayed, verdicts are suspended and dated, never shown as current." },
  es: { summary: b => "Veredicto de sargazo de la mañana — " + b,
        desc: u => "Consulta el veredicto fechado de hoy antes de salir: " + u + " — si el dato satelital se retrasa, los veredictos se suspenden y se fechan, nunca se muestran como actuales." },
};
function esc(s) { return String(s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n"); }
function pad(n) { return String(n).padStart(2, "0"); }
/* Demain 7 h locale (heure flottante : le calendrier de l'utilisateur tranche
   le fuseau, donc le rituel reste à 7 h chez lui, même en voyage). */
export function nextMorning7(now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 7, 0, 0);
  return d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + "T070000";
}
export function briefReminderIcs({ beach, lang = "fr", origin, now = new Date() } = {}) {
  const L = STR[lang] || STR.fr;
  const name = (beach && String(beach).trim()) || (lang === "en" ? "your beach" : lang === "es" ? "tu playa" : "ta plage");
  const base = (origin && /^https?:\/\/[^/]+$/.test(origin)) ? origin : "https://sargasses-martinique.com";
  const url = base + "/?brief=1&utm_source=calendar&utm_medium=reminder&utm_campaign=brief_morning_ritual";
  const uid = "brief-ritual-" + name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + "@sargasses";
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Sargasses//BriefMatin//FR", "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    "UID:" + uid,
    "DTSTAMP:" + now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, ""),
    "DTSTART:" + nextMorning7(now),
    "DURATION:PT10M",
    "RRULE:FREQ=DAILY",
    "SUMMARY:" + esc(L.summary(name)),
    "DESCRIPTION:" + esc(L.desc(url)),
    "URL:" + url,
    "BEGIN:VALARM", "ACTION:DISPLAY", "TRIGGER:-PT0M", "DESCRIPTION:" + esc(L.summary(name)), "END:VALARM",
    "END:VEVENT", "END:VCALENDAR",
  ];
  return lines.join("\r\n") + "\r\n";
}
