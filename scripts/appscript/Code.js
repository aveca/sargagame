/**
 * SARGASSES BACKEND — Google Apps Script
 * Deploy as Web App: Execute as Me, Access Anyone
 *
 * Handles:
 * 1. POST type="email_signup"  → save email to Sheet
 * 2. POST type="feedback"      → save feedback to Sheet
 * 3. POST type="checkout.session.completed" → Stripe webhook → log payment
 * 4. POST type="weekend_email" → dispatch HTML email to all subscribers
 * 5. GET ?action=stats         → return all metrics as JSON
 * 6. GET ?action=emails&island=MQ → return email list for an island
 * 7. POST type="email.*"           → Resend webhook events (opens, clicks, bounces)
 * 8. GET ?action=email_stats       → open/click/bounce rates
 *
 * Google Sheet ID: 1LrpJeILNGIccCVn7AzZrEiLPr8ALTp20F5b1ihHC9FQ
 */

const SHEET_ID = '1LrpJeILNGIccCVn7AzZrEiLPr8ALTp20F5b1ihHC9FQ'

// ── Helpers ──────────────────────────────────────────

function getOrCreateSheet(name, headers) {
  const ss = SpreadsheetApp.openById(SHEET_ID)
  let sheet = ss.getSheetByName(name)
  if (!sheet) {
    sheet = ss.insertSheet(name)
    if (headers) sheet.appendRow(headers)
  }
  return sheet
}

function jsonResponse(data) {
  return ContentService.createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON)
}

// ── POST handler ─────────────────────────────────────

function doPost(e) {
  try {
    let payload
    try {
      payload = JSON.parse(e.postData.contents)
    } catch {
      // Stripe sends form-encoded sometimes
      payload = JSON.parse(e.parameter.payload || '{}')
    }

    const type = payload.type || ''

    // 0. Transactional send (cold outreach fallback — SMTP cPanel HS).
    //    Auth = Script Property SG_MAIL_KEY (jamais dans git). Quota journalier
    //    via PropertiesService. Audit = email_log sheet. Additif : ne change
    //    aucun action existante.
    if (type === 'send_email') {
      const props = PropertiesService.getScriptProperties()
      const expected = props.getProperty('SG_MAIL_KEY') || ''
      if (!expected || payload.key !== expected) {
        return jsonResponse({ ok: false, error: 'unauthorized' })
      }
      const to = String(payload.to || '').trim()
      const subject = String(payload.subject || '').trim().substring(0, 200)
      const html = String(payload.html || '')
      const from_name = String(payload.from_name || 'Sargasses').substring(0, 60)
      if (!to || to.indexOf('@') < 0 || !subject || !html) {
        return jsonResponse({ ok: false, error: 'missing to/subject/html' })
      }
      // Quota : 80/j (Gmail consumer = 100/j, marge pour les drips existants)
      const today = Utilities.formatDate(new Date(), 'UTC', 'yyyy-MM-dd')
      if (props.getProperty('SG_MAIL_DAY') !== today) {
        props.setProperty('SG_MAIL_DAY', today)
        props.setProperty('SG_MAIL_COUNT', '0')
      }
      const count = parseInt(props.getProperty('SG_MAIL_COUNT') || '0', 10)
      if (count >= 80) {
        return jsonResponse({ ok: false, error: 'daily_quota', count: count })
      }
      try {
        MailApp.sendEmail({
          to: to,
          subject: subject,
          htmlBody: html.substring(0, 200000),
          name: from_name,
          replyTo: 'alerte@sargasses-martinique.com'
        })
        props.setProperty('SG_MAIL_COUNT', String(count + 1))
        try {
          const logSheet = getOrCreateSheet('email_log', ['date', 'island', 'subject', 'sent', 'total_subscribers'])
          logSheet.appendRow([new Date().toISOString(), 'OUTREACH', subject.substring(0, 120), 1, 'apps-script-send'])
        } catch (le) { Logger.log('send_email log err: ' + le) }
        return jsonResponse({ ok: true, action: 'sent', to: to, count: count + 1 })
      } catch (err) {
        return jsonResponse({ ok: false, error: String(err && err.message || err).substring(0, 200) })
      }
    }

    // 0a. Whoami — adresse du compte executant (pour replyTo inbound).
    if (type === 'whoami') {
      const props = PropertiesService.getScriptProperties()
      const expected = props.getProperty('SG_MAIL_KEY') || ''
      if (!expected || payload.key !== expected) {
        return jsonResponse({ ok: false, error: 'unauthorized' })
      }
      return jsonResponse({
        ok: true,
        effective: Session.getEffectiveUser().getEmail() || '',
        active: Session.getActiveUser().getEmail() || ''
      })
    }

    // 0b. Inbox check ( inbound cold replies — read-only metadata, no body ).
    //     Auth = SG_MAIL_KEY. Retourne expediteur/objet/date des derniers
    //     messages INBOX non lus ou recents, pour detecter les reponses B2B.
    if (type === 'check_inbox') {
      const props = PropertiesService.getScriptProperties()
      const expected = props.getProperty('SG_MAIL_KEY') || ''
      if (!expected || payload.key !== expected) {
        return jsonResponse({ ok: false, error: 'unauthorized' })
      }
      try {
        const max = Math.min(parseInt(payload.max || '15', 10) || 15, 30)
        const q = payload.unread_only
          ? 'in:inbox is:unread'
          : 'in:inbox newer_than:3d -from:me'
        const threads = GmailApp.search(q, 0, max)
        const out = threads.map(function (t) {
          const m = t.getMessages()[t.getMessageCount() - 1]
          return {
            id: t.getId(),
            from: m.getFrom().substring(0, 120),
            subject: m.getSubject().substring(0, 150),
            date: m.getDate().toISOString(),
            unread: m.isUnread()
          }
        })
        return jsonResponse({ ok: true, action: 'check_inbox', count: out.length, messages: out })
      } catch (err) {
        return jsonResponse({ ok: false, error: String(err && err.message || err).substring(0, 200) })
      }
    }

    // 1. Email signup
    if (type === 'email_signup' || (!type && payload.email && payload.source)) {
      const sheet = getOrCreateSheet('emails', ['date', 'email', 'island', 'source'])
      // Deduplicate
      const data = sheet.getDataRange().getValues()
      const exists = data.some(row => row[1] === payload.email)
      if (!exists) {
        sheet.appendRow([
          payload.date || new Date().toISOString(),
          payload.email,
          payload.island || 'MQ',
          payload.source || 'app'
        ])
      }
      return jsonResponse({ ok: true, action: 'email_saved' })
    }

    // 2. Feedback
    if (type === 'feedback') {
      const sheet = getOrCreateSheet('feedback', ['date', 'rating', 'text', 'island'])
      sheet.appendRow([
        payload.date || new Date().toISOString(),
        payload.rating || 0,
        (payload.text || '').substring(0, 500),
        payload.island || 'MQ'
      ])
      return jsonResponse({ ok: true, action: 'feedback_saved' })
    }

    // 3. Stripe webhook
    if (type === 'checkout.session.completed') {
      const session = payload.data ? payload.data.object : payload
      const sheet = getOrCreateSheet('payments', ['date', 'session_id', 'email', 'amount', 'currency', 'status', 'island'])
      // Colonne 8 'ref' = client_reference_id ("<region>_<plan>_<source>" posé
      // par stripeUrlWith côté front, forwardé par stripe-webhook.php) —
      // l'attribution paiement par source/plan. Header posé à la volée car la
      // sheet existe déjà avec 7 colonnes.
      if (!sheet.getRange(1, 8).getValue()) sheet.getRange(1, 8).setValue('ref')
      // Deduplicate by session_id
      const data = sheet.getDataRange().getValues()
      const sid = session.id || ''
      const exists = data.some(row => row[1] === sid)
      if (!exists) {
        sheet.appendRow([
          new Date().toISOString(),
          sid,
          session.customer_email || (session.customer_details ? session.customer_details.email : '') || '',
          session.amount_total ? (session.amount_total / 100).toFixed(2) : '4.99',
          session.currency || 'eur',
          session.payment_status || 'paid',
          session.metadata ? session.metadata.island : '',
          session.client_reference_id || ''
        ])
      }
      return jsonResponse({ received: true })
    }

    // 3b. Cycle de vie abonnements (forwardés par stripe-webhook.php, jusqu'ici
    // perdus en unknown_type) : renouvellements = vrai MRR, deleted = churn,
    // failed = dunning. Sans ça, payments (fenêtre 28j) ne voit que les
    // PREMIERS checkouts — 7 abonnés actifs apparaissent comme 0-1 paiement.
    if (type === 'invoice.payment_succeeded' || type === 'customer.subscription.deleted' || type === 'invoice.payment_failed') {
      const obj = payload.data ? payload.data.object : payload
      const sheet = getOrCreateSheet('subscription_events', ['date', 'event_type', 'object_id', 'email', 'customer', 'subscription', 'amount', 'currency', 'island'])
      // Dedup par (type, object_id) — Stripe peut retenter, le PHP dédupe par
      // event.id mais un même invoice peut arriver via deux events distincts.
      const oid = obj.id || ''
      const data = sheet.getDataRange().getValues()
      const exists = data.some(row => row[1] === type && row[2] === oid)
      if (!exists) {
        sheet.appendRow([
          new Date().toISOString(),
          type,
          oid,
          obj.customer_email || '',
          obj.customer || '',
          obj.subscription || '',
          typeof obj.amount === 'number' ? (obj.amount / 100).toFixed(2) : '',
          obj.currency || '',
          obj.metadata ? (obj.metadata.island || '') : ''
        ])
      }
      return jsonResponse({ received: true, logged: type })
    }

    // 4. Weekend email dispatch
    if (type === 'weekend_email') {
      const island = payload.island || 'MQ'
      const subject = payload.subject || 'Bulletin weekend sargasses'
      const html = payload.html || ''

      if (!html) return jsonResponse({ error: 'no html' })

      // Server-side deduplication: refuse if already dispatched today for this island.
      // Prevents duplicate sends if the GH Actions step fires multiple times
      // (e.g. workflow_dispatch bypass, retry-on-failure storm).
      const logSheetCheck = getOrCreateSheet('email_log', ['date', 'island', 'subject', 'sent', 'total_subscribers'])
      const logData = logSheetCheck.getDataRange().getValues()
      const todayStr = new Date().toISOString().split('T')[0]
      for (let i = 1; i < logData.length; i++) {
        const logDate = (logData[i][0] || '').toString().split('T')[0]
        const logIsland = (logData[i][1] || '').toString().toUpperCase()
        if (logDate === todayStr && logIsland === island.toUpperCase()) {
          Logger.log('weekend_email refused: already dispatched today for ' + island)
          return jsonResponse({ ok: false, skipped: true, reason: 'already_dispatched_today', island: island })
        }
      }

      // Get subscriber emails for this island
      const sheet = getOrCreateSheet('emails', ['date', 'email', 'island', 'source'])
      const data = sheet.getDataRange().getValues()
      const headers = data[0]
      const unsubCol = headers.indexOf('unsubscribed')
      let sent = 0
      for (let i = 1; i < data.length; i++) {
        const email = data[i][1]
        const sub_island = (data[i][2] || 'MQ').toUpperCase()
        if (!email || !email.includes('@')) continue
        if (sub_island !== island.toUpperCase() && sub_island !== 'ALL') continue
        // Skip unsubscribed
        if (unsubCol >= 0 && (data[i][unsubCol] || '').toString().toLowerCase() === 'yes') continue
        try {
          // Replace {{EMAIL}} placeholder with actual subscriber email
          const personalHtml = html.replace(/\{\{EMAIL\}\}/g, encodeURIComponent(email))
          MailApp.sendEmail({
            to: email,
            subject: subject,
            htmlBody: personalHtml,
            name: 'Sargasses ' + (island === 'GP' ? 'Guadeloupe' : 'Martinique'),
            replyTo: 'alerte@sargasses-martinique.com'
          })
          sent++
        } catch (err) {
          // Log failed sends but continue
          Logger.log('Failed to send to ' + email + ': ' + err.message)
        }
      }

      // Log dispatch
      const logSheet = getOrCreateSheet('email_log', ['date', 'island', 'subject', 'sent', 'total_subscribers'])
      logSheet.appendRow([new Date().toISOString(), island, subject, sent, data.length - 1])

      return jsonResponse({ ok: true, sent: sent, island: island })
    }

    // 5. Beach report (user sargassum level report)
    if (type === 'beach_report') {
      const sheet = getOrCreateSheet('beach_reports', ['date', 'beach_id', 'beach_name', 'island', 'level'])
      sheet.appendRow([
        payload.date || new Date().toISOString(),
        payload.beach_id || '',
        payload.beach_name || '',
        (payload.island || 'MQ').toUpperCase(),
        payload.level || 'clean'
      ])
      return jsonResponse({ ok: true, action: 'beach_report_saved' })
    }

    // 6z. Welcome email after successful trial signup — fallback path
    // Client fires this from StripeInlineCheckout.handleSubmit as a safety net
    // when PHP/Resend path silently fails (e.g. missing resend_key in stripe-config.php)
    if (type === 'send_welcome_email') {
      var wEmail = (payload.email || '').trim()
      if (!wEmail || wEmail.indexOf('@') < 0) return jsonResponse({ error: 'invalid email' })
      var wLang = (payload.lang || 'fr').toLowerCase()
      var wIsland = (payload.island || 'MQ').toUpperCase()
      var wPlan = payload.plan || 'monthly'
      var wTrialEnd = parseInt(payload.trial_end || 0, 10)
      var wDomain = (wIsland === 'GP') ? 'sargasses-guadeloupe.com' : 'sargasses-martinique.com'
      var wIslandName = (wIsland === 'GP') ? 'Guadeloupe' : 'Martinique'
      var wDateEnd = wTrialEnd
        ? Utilities.formatDate(new Date(wTrialEnd * 1000), 'Europe/Paris', 'dd/MM/yyyy')
        : ''
      // Server-side dedup: skip if welcome email already sent for this email in last 24h
      var trSheet = getOrCreateSheet('email_tracking', [
        'date', 'resend_id', 'to', 'subject', 'email_type', 'island',
        'status', 'plan', 'source', 'ab_tests'
      ])
      var trData = trSheet.getDataRange().getValues()
      var now = Date.now()
      if (!payload.force) {
        for (var wi = 1; wi < trData.length; wi++) {
          if (trData[wi][2] === wEmail && trData[wi][4] === 'welcome') {
            var sent = new Date(trData[wi][0]).getTime()
            if (now - sent < 24 * 3600 * 1000) {
              return jsonResponse({ ok: true, skipped: true, reason: 'already_sent_24h' })
            }
          }
        }
      }
      // Build email
      var wSubject, wTitle, wSubtitle, wFeat1, wFeat2, wFeat3, wCta, wTrialNote, wManage
      if (wLang === 'en') {
        wSubject = "You're in — your 7-day forecast is live"
        wTitle = "You're in!"
        wSubtitle = "Your 7-day forecast is now active."
        wFeat1 = "7-day forecast for all beaches"
        wFeat2 = "Push alerts when conditions change"
        wFeat3 = "Zero ads, clean experience"
        wCta = "Open the map"
        wTrialNote = wDateEnd ? "Your pass is active until " + wDateEnd + ". One-time payment, no subscription." : "Your pass is active. One-time payment, no subscription."
        wManage = "View my access"
      } else {
        wSubject = "C'est parti — tes prévisions 7 jours sont actives"
        wTitle = "C'est parti !"
        wSubtitle = "Tes prévisions 7 jours sont actives."
        wFeat1 = "Prévisions 7 jours pour toutes les plages"
        wFeat2 = "Alertes push quand les conditions changent"
        wFeat3 = "Zéro pub, expérience propre"
        wCta = "Voir la carte"
        wTrialNote = wDateEnd ? "Ton pass est actif jusqu'au " + wDateEnd + ". Paiement unique, sans abonnement." : "Ton pass est actif. Paiement unique, sans abonnement."
        wManage = "Voir mon accès"
      }
      var wMapUrl = 'https://' + wDomain + '/?premium_email=' + encodeURIComponent(wEmail)
      var wManageUrl = 'https://' + wDomain + '/?manage=1&email=' + encodeURIComponent(wEmail)
      var wHtml = '' +
        '<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>' +
        '<body style="margin:0;padding:0;background:#f4f4f4;font-family:Helvetica,Arial,sans-serif;">' +
        '<table width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f4;padding:24px 0;"><tr><td align="center">' +
        '<table width="480" cellpadding="0" cellspacing="0" style="max-width:480px;width:100%;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,.08);">' +
        '<tr><td style="background:#0D1E1C;padding:40px 32px 32px;text-align:center;">' +
        '<div style="display:inline-block;background:rgba(232,168,0,.15);color:#E8A800;font-size:11px;font-weight:700;letter-spacing:1.5px;padding:6px 16px;border-radius:20px;text-transform:uppercase;margin-bottom:16px;">PREMIUM</div>' +
        '<h1 style="color:#fff;font-size:26px;margin:12px 0 8px;font-weight:800;">' + wTitle + '</h1>' +
        '<p style="color:rgba(255,255,255,.7);font-size:15px;margin:0;">' + wSubtitle + '</p></td></tr>' +
        '<tr><td style="background:#fff;padding:32px;">' +
        '<table width="100%" cellpadding="0" cellspacing="0">' +
        '<tr><td style="padding:10px 0;font-size:15px;color:#1a1a1a;"><span style="color:#009E8E;font-weight:700;margin-right:8px;">&#10003;</span> ' + wFeat1 + '</td></tr>' +
        '<tr><td style="padding:10px 0;font-size:15px;color:#1a1a1a;"><span style="color:#009E8E;font-weight:700;margin-right:8px;">&#10003;</span> ' + wFeat2 + '</td></tr>' +
        '<tr><td style="padding:10px 0;font-size:15px;color:#1a1a1a;"><span style="color:#009E8E;font-weight:700;margin-right:8px;">&#10003;</span> ' + wFeat3 + '</td></tr>' +
        '</table>' +
        '<table width="100%" cellpadding="0" cellspacing="0" style="margin:24px 0 16px;"><tr><td align="center">' +
        '<a href="' + wMapUrl + '" style="display:inline-block;background:linear-gradient(135deg,#E8A800,#F0C040);color:#1a1a1a;font-size:16px;font-weight:700;padding:16px 40px;border-radius:14px;text-decoration:none;">' + wCta + '</a>' +
        '</td></tr></table>' +
        '<p style="color:#888;font-size:12px;text-align:center;margin:16px 0 0;line-height:1.5;">' + wTrialNote + '</p>' +
        '</td></tr>' +
        '<tr><td style="background:#f9f9f9;padding:20px 32px;text-align:center;border-top:1px solid #eee;">' +
        '<a href="' + wManageUrl + '" style="color:#888;font-size:12px;text-decoration:underline;">' + wManage + '</a>' +
        '<p style="color:#bbb;font-size:11px;margin:8px 0 0;">Sargasses ' + wIslandName + ' · ' + wDomain + '</p>' +
        '</td></tr>' +
        '</table></td></tr></table></body></html>'
      try {
        MailApp.sendEmail({
          to: wEmail,
          subject: wSubject,
          htmlBody: wHtml,
          name: 'Sargasses ' + wIslandName,
          replyTo: 'alerte@sargasses-martinique.com'
        })
        trSheet.appendRow([
          new Date().toISOString(), '', wEmail, wSubject.substring(0, 200),
          'welcome', wIsland, 'sent', wPlan, payload.source || '', ''
        ])
        return jsonResponse({ ok: true, action: 'welcome_sent', to: wEmail })
      } catch (err) {
        return jsonResponse({ error: 'send_failed: ' + err.message })
      }
    }

    // 6. Email tracking (Resend delivery + opens + clicks)
    if (type === 'email_tracking') {
      const sheet = getOrCreateSheet('email_tracking', [
        'date', 'resend_id', 'to', 'subject', 'email_type', 'island',
        'status', 'plan', 'source', 'ab_tests'
      ])
      sheet.appendRow([
        payload.date || new Date().toISOString(),
        payload.resend_id || '',
        payload.to || '',
        (payload.subject || '').substring(0, 200),
        payload.email_type || 'unknown',   // welcome, post_checkout, weekend
        (payload.island || 'MQ').toUpperCase(),
        payload.status || 'sent',
        payload.plan || '',                 // monthly, annual
        payload.source || '',               // forecast, nav, best_beach...
        payload.ab_tests || ''              // JSON string of active tests
      ])
      return jsonResponse({ ok: true, action: 'email_tracked' })
    }

    // 6b. Analytics events fallback (when GA4 returns 503)
    if (type === 'analytics_event') {
      var aSheet = getOrCreateSheet('analytics_events', [
        'date', 'event_name', 'island', 'ab_lock1', 'ab_modal1', 'ab_onb1', 'ab_free1', 'ab_vp1', 'ab_price1', 'raw_params'
      ])
      var p = payload.p || {}
      aSheet.appendRow([
        new Date(payload.t || Date.now()).toISOString(),
        payload.e || '',
        payload.island || 'MQ',
        p.ab_lock1 != null ? p.ab_lock1 : '',
        p.ab_modal1 != null ? p.ab_modal1 : '',
        p.ab_onb1 != null ? p.ab_onb1 : '',
        p.ab_free1 != null ? p.ab_free1 : '',
        p.ab_vp1 != null ? p.ab_vp1 : '',
        p.ab_price1 != null ? p.ab_price1 : '',
        JSON.stringify(p).substring(0, 500)
      ])
      return jsonResponse({ ok: true, action: 'analytics_event_saved' })
    }

    // 7. Resend webhook events (email.delivered, email.opened, email.clicked, email.bounced, etc.)
    if (type && type.startsWith('email.')) {
      var eventData = payload.data || {}
      var sheet = getOrCreateSheet('email_events', [
        'date', 'event_type', 'resend_id', 'to', 'subject', 'from'
      ])
      sheet.appendRow([
        payload.created_at || new Date().toISOString(),
        type,
        eventData.email_id || '',
        Array.isArray(eventData.to) ? eventData.to[0] : (eventData.to || ''),
        eventData.subject || '',
        eventData.from || ''
      ])
      return jsonResponse({ ok: true, action: 'event_logged', type: type })
    }

    // 8. Weekly digest (legacy)
    if (payload.email === 'WEEKLY_DIGEST') {
      const sheet = getOrCreateSheet('digest_log', ['date', 'island', 'digest'])
      sheet.appendRow([new Date().toISOString(), payload.island || 'MQ', payload.digest || ''])
      return jsonResponse({ ok: true })
    }

    return jsonResponse({ ok: true, action: 'unknown_type' })

  } catch (err) {
    return jsonResponse({ error: err.message })
  }
}

// ── GET handler ──────────────────────────────────────

function doGet(e) {
  const action = e.parameter.action || ''

  // Stats endpoint — returns all key metrics
  if (action === 'stats') {
    try {
      const ss = SpreadsheetApp.openById(SHEET_ID)

      // Payments
      let payments = 0, revenue = 0
      const paySheet = ss.getSheetByName('payments')
      if (paySheet) {
        const pData = paySheet.getDataRange().getValues()
        payments = Math.max(0, pData.length - 1)
        for (let i = 1; i < pData.length; i++) {
          revenue += parseFloat(pData[i][3]) || 0
        }
      }

      // Emails
      let emails = 0
      const emailSheet = ss.getSheetByName('emails')
      if (emailSheet) {
        emails = Math.max(0, emailSheet.getDataRange().getValues().length - 1)
      }

      // Feedback
      let feedbacks = 0, avgRating = 0
      const fbSheet = ss.getSheetByName('feedback')
      if (fbSheet) {
        const fbData = fbSheet.getDataRange().getValues()
        feedbacks = Math.max(0, fbData.length - 1)
        if (feedbacks > 0) {
          let sum = 0
          for (let i = 1; i < fbData.length; i++) sum += (parseInt(fbData[i][1]) || 0)
          avgRating = Math.round(sum / feedbacks * 10) / 10
        }
      }

      // Email dispatches
      let lastDispatch = null, totalSent = 0
      const logSheet = ss.getSheetByName('email_log')
      if (logSheet) {
        const logData = logSheet.getDataRange().getValues()
        if (logData.length > 1) {
          lastDispatch = logData[logData.length - 1][0]
          for (let i = 1; i < logData.length; i++) totalSent += (parseInt(logData[i][3]) || 0)
        }
      }

      return jsonResponse({
        payments: payments,
        revenue: Math.round(revenue * 100) / 100,
        emails: emails,
        feedbacks: feedbacks,
        avgRating: avgRating,
        emailsSent: totalSent,
        lastDispatch: lastDispatch,
        date: new Date().toISOString()
      })
    } catch (err) {
      return jsonResponse({ error: err.message })
    }
  }

  // Email list for a specific island
  if (action === 'emails') {
    const island = (e.parameter.island || 'MQ').toUpperCase()
    try {
      const sheet = getOrCreateSheet('emails', ['date', 'email', 'island', 'source'])
      const data = sheet.getDataRange().getValues()
      const emails = []
      for (let i = 1; i < data.length; i++) {
        if ((data[i][2] || 'MQ').toUpperCase() === island) {
          emails.push(data[i][1])
        }
      }
      return jsonResponse({ island: island, count: emails.length })
    } catch (err) {
      return jsonResponse({ error: err.message })
    }
  }

  // Feedback list
  if (action === 'feedback') {
    try {
      const sheet = getOrCreateSheet('feedback', ['date', 'rating', 'text', 'island'])
      const data = sheet.getDataRange().getValues()
      const items = []
      for (let i = 1; i < data.length; i++) {
        items.push({ date: data[i][0], rating: data[i][1], text: data[i][2], island: data[i][3] })
      }
      return jsonResponse({ count: items.length, items: items.slice(-20) })
    } catch (err) {
      return jsonResponse({ error: err.message })
    }
  }

  // Beach reports — ALL reports, weighted by age (0.95^days_old)
  if (action === 'beach_reports') {
    try {
      const sheet = getOrCreateSheet('beach_reports', ['date', 'beach_id', 'beach_name', 'island', 'level'])
      const data = sheet.getDataRange().getValues()
      const now = Date.now()
      const cutoff24h = new Date(now - 24 * 3600000).toISOString()
      const cutoff48h = new Date(now - 48 * 3600000).toISOString()
      const DAY_MS = 86400000
      const agg = {}
      for (let i = 1; i < data.length; i++) {
        const date = data[i][0] || ''
        if (!date) continue
        const bid = data[i][1]
        const level = data[i][4] || 'clean'
        if (!bid) continue
        const daysOld = Math.max(0, (now - new Date(date).getTime()) / DAY_MS)
        const weight = Math.pow(0.95, daysOld) // recent=1.0, 7d=0.70, 14d=0.49, 30d=0.21
        if (!agg[bid]) agg[bid] = {
          clean: 0, moderate: 0, avoid: 0, total: 0, rawTotal: 0, latest: date,
          recent24h: { clean: 0, moderate: 0, avoid: 0 },
          prev24_48h: { clean: 0, moderate: 0, avoid: 0 }
        }
        agg[bid][level] = Math.round(((agg[bid][level] || 0) + weight) * 100) / 100
        agg[bid].total = Math.round(((agg[bid].total || 0) + weight) * 100) / 100
        agg[bid].rawTotal = (agg[bid].rawTotal || 0) + 1
        if (date > agg[bid].latest) agg[bid].latest = date
        if (date >= cutoff24h) agg[bid].recent24h[level] = (agg[bid].recent24h[level] || 0) + 1
        else if (date >= cutoff48h) agg[bid].prev24_48h[level] = (agg[bid].prev24_48h[level] || 0) + 1
      }
      // Compute trend per beach (based on raw 24h vs 24-48h counts)
      for (const bid in agg) {
        const r = agg[bid].recent24h, p = agg[bid].prev24_48h
        const rBad = (r.moderate || 0) + (r.avoid || 0), rTotal = (r.clean || 0) + rBad
        const pBad = (p.moderate || 0) + (p.avoid || 0), pTotal = (p.clean || 0) + pBad
        if (rTotal === 0 && pTotal === 0) agg[bid].trend = 'stable'
        else if (pTotal === 0) agg[bid].trend = rBad > 0 ? 'worsening' : 'stable'
        else if (rTotal === 0) agg[bid].trend = 'improving'
        else {
          const rRatio = rBad / rTotal, pRatio = pBad / pTotal
          agg[bid].trend = rRatio > pRatio + 0.15 ? 'worsening' : rRatio < pRatio - 0.15 ? 'improving' : 'stable'
        }
      }
      return jsonResponse({ reports: agg })
    } catch (err) {
      return jsonResponse({ error: err.message })
    }
  }

  // Email stats — open/click/bounce rates from email_events
  if (action === 'email_stats') {
    try {
      var ss = SpreadsheetApp.openById(SHEET_ID)
      // All counts come from email_events (Resend webhooks) for consistency
      var counts = { sent: 0, delivered: 0, opened: 0, clicked: 0, bounced: 0, complained: 0 }
      var bouncedEmails = []

      var evSheet = ss.getSheetByName('email_events')
      if (evSheet) {
        var evData = evSheet.getDataRange().getValues()
        for (var i = 1; i < evData.length; i++) {
          var evType = (evData[i][1] || '').replace('email.', '')
          if (counts.hasOwnProperty(evType)) counts[evType]++
          if (evType === 'bounced' && evData[i][3]) bouncedEmails.push(evData[i][3])
        }
      }

      // sent = email_tracking rows (each row = 1 Resend send, consistent with delivered events)
      var trSheet = ss.getSheetByName('email_tracking')
      if (trSheet) {
        var trData = trSheet.getDataRange().getValues()
        counts.sent = Math.max(0, trData.length - 1)
      }

      // Use sent from email_events if email_tracking is lower (catches unsynchronized tracking)
      if (counts.delivered > counts.sent) counts.sent = counts.delivered

      // Deduplicate bounced emails list
      var uniqueBounced = bouncedEmails.filter(function(v, i, a) { return a.indexOf(v) === i })

      return jsonResponse({
        counts: counts,
        rates: {
          delivery: counts.sent > 0 ? Math.round(counts.delivered / counts.sent * 100) : 0,
          open: counts.delivered > 0 ? Math.round(counts.opened / counts.delivered * 100) : 0,
          click: counts.opened > 0 ? Math.round(counts.clicked / counts.opened * 100) : 0,
          bounce: counts.sent > 0 ? Math.round(counts.bounced / counts.sent * 100) : 0
        },
        bounced_emails: uniqueBounced,
        date: new Date().toISOString()
      })
    } catch (err) {
      return jsonResponse({ error: err.message })
    }
  }

  // Conversion funnel — reads analytics_events (last 28 days)
  if (action === 'funnel') {
    try {
      var ss = SpreadsheetApp.openById(SHEET_ID)
      var funnel = {
        session_start: 0, forecast_lock_click: 0,
        premium_modal_open: 0, premium_modal_cta: 0,
        pass_cta: 0,   // pass-only (2026-06-25) : le VRAI CTA du storefront (sg_pass_cta). premium_modal_cta = ancien abo, masqué depuis le flip → ne plus piloter dessus.
        sample_start: 0, email_submit: 0,
        checkout_redirect: 0,
        // P0.7 (2026-10-22) : checkout 100% on-site → le VRAI début de paiement est
        // sg_checkout_started (tous providers). checkout_redirect ne couvre que PayPal.
        checkout_started: 0,
        conversion: 0, checkout_error: 0
      }

      var cutoff = new Date(Date.now() - 28 * 24 * 60 * 60 * 1000).toISOString()

      var aSheet = ss.getSheetByName('analytics_events')
      if (aSheet) {
        var aData = aSheet.getDataRange().getValues()
        var abCounts = {}
        var abCols = ['lock1', 'modal1', 'onb1', 'free1', 'vp1', 'price1']
        // Breakdown du goulot modal→CTA (fuite #1, 2% blended). source + variante
        // A/B vivent déjà dans raw_params (col 9) sur modal_open ET modal_cta — on
        // les segmente ici (zéro changement client). Désambigue intent (forecast_lock)
        // vs ouverture passive (nav/deeplink) et rend lisibles les A/B modal.
        var modalBySource = {}   // src -> {open, cta}
        var modalByVariant = {}  // testId -> value -> {open, cta}
        var MODAL_AB_TESTS = ['pw_calm', 'pw_proof', 'pw_prelude', 'pw_hero', 'pw_pass_cta', 'pw_cta_order']

        for (var i = 1; i < aData.length; i++) {
          var tsCell = aData[i][0]
          var tsIso = tsCell instanceof Date ? tsCell.toISOString() : String(tsCell || '')
          if (tsIso < cutoff) continue
          var evt = (aData[i][1] || '').replace('sg_', '')
          if (funnel.hasOwnProperty(evt)) funnel[evt]++

          // Segmentation modal_open / modal_cta par source et par variante A/B.
          var isMOpen = evt === 'premium_modal_open'
          // pass-only : le CTA réel est sg_pass_cta (storefront), plus premium_modal_cta
          // (ancien abo, masqué). On compte les deux pour que le taux modal→CTA reflète
          // le design ACTUEL (sinon il mesure une surface morte → 3,5% trompeur).
          var isMCta = evt === 'premium_modal_cta' || evt === 'pass_cta'
          if (isMOpen || isMCta) {
            var mrp = null
            try { var mraw = aData[i][9]; mrp = mraw ? (typeof mraw === 'string' ? JSON.parse(mraw) : mraw) : null } catch (e) { mrp = null }
            var mSrc = (mrp && mrp.source) ? String(mrp.source) : 'unknown'
            if (!modalBySource[mSrc]) modalBySource[mSrc] = { open: 0, cta: 0 }
            modalBySource[mSrc][isMOpen ? 'open' : 'cta']++
            if (mrp) {
              for (var mt = 0; mt < MODAL_AB_TESTS.length; mt++) {
                var tid = MODAL_AB_TESTS[mt]
                var vv = mrp['ab_' + tid]
                if (vv != null && vv !== '') {
                  if (!modalByVariant[tid]) modalByVariant[tid] = {}
                  var vkey = String(vv)
                  if (!modalByVariant[tid][vkey]) modalByVariant[tid][vkey] = { open: 0, cta: 0 }
                  modalByVariant[tid][vkey][isMOpen ? 'open' : 'cta']++
                }
              }
            }
          }

          // Aggregate A/B variant counts (cols 3-8: ab_lock1..ab_price1)
          for (var j = 0; j < abCols.length; j++) {
            var v = aData[i][3 + j]
            if (v !== '' && v != null) {
              var key = abCols[j] + ':' + v
              abCounts[key] = (abCounts[key] || 0) + 1
            }
          }
          // Parse raw_params (col 9) for newer A/B tests not in dedicated columns
          var rawParams = aData[i][9]
          if (rawParams) {
            try {
              var rp = typeof rawParams === 'string' ? JSON.parse(rawParams) : rawParams
              var rpKeys = Object.keys(rp)
              for (var ri = 0; ri < rpKeys.length; ri++) {
                if (rpKeys[ri].indexOf('ab_') === 0) {
                  var testId = rpKeys[ri].replace('ab_', '')
                  if (abCols.indexOf(testId) === -1 && rp[rpKeys[ri]] != null) {
                    var rpKey = testId + ':' + rp[rpKeys[ri]]
                    abCounts[rpKey] = (abCounts[rpKey] || 0) + 1
                  }
                }
              }
            } catch (rpErr) {}
          }
        }
        funnel.total_events = aData.length - 1
        funnel.ab_variants = abCounts

        // Taux modal→CTA par source (1 décimale) — trié décroissant par opens.
        var msKeys = Object.keys(modalBySource).sort(function (a, b) { return modalBySource[b].open - modalBySource[a].open })
        var bySrcOut = {}
        for (var s2 = 0; s2 < msKeys.length; s2++) {
          var sk = msKeys[s2], so = modalBySource[sk].open
          bySrcOut[sk] = { open: so, cta: modalBySource[sk].cta, rate: so > 0 ? Math.round(modalBySource[sk].cta / so * 1000) / 10 : 0 }
        }
        funnel.modal_by_source = bySrcOut

        // Taux modal→CTA par variante A/B (1 décimale) — lit enfin les tests modal.
        var mvOut = {}
        var mvKeys = Object.keys(modalByVariant)
        for (var t2 = 0; t2 < mvKeys.length; t2++) {
          var tk = mvKeys[t2]; mvOut[tk] = {}
          var vKeys = Object.keys(modalByVariant[tk])
          for (var v2 = 0; v2 < vKeys.length; v2++) {
            var vk = vKeys[v2], vo = modalByVariant[tk][vk].open
            mvOut[tk][vk] = { open: vo, cta: modalByVariant[tk][vk].cta, rate: vo > 0 ? Math.round(modalByVariant[tk][vk].cta / vo * 1000) / 10 : 0 }
          }
        }
        funnel.modal_by_variant = mvOut
      }

      // payments_real: Stripe webhook truth (sg_conversion client event misses
      // 100% of real conversions because Payment Link opens in _blank tab —
      // user never returns to original tab to fire track()). 28-day window.
      var paySheet = ss.getSheetByName('payments')
      if (paySheet) {
        var pData = paySheet.getDataRange().getValues()
        var paymentsReal = 0, revenueReal = 0
        for (var k = 1; k < pData.length; k++) {
          var pDate = pData[k][0]
          var iso = pDate instanceof Date ? pDate.toISOString() : String(pDate || '')
          if (iso < cutoff) continue
          paymentsReal++
          revenueReal += parseFloat(pData[k][3]) || 0
        }
        funnel.payments_real = paymentsReal
        funnel.revenue_real = Math.round(revenueReal * 100) / 100
      }

      funnel.rates = {
        session_to_lock: funnel.session_start > 0 ? Math.round(funnel.forecast_lock_click / funnel.session_start * 1000) / 10 : 0,
        lock_to_modal: funnel.forecast_lock_click > 0 ? Math.round(funnel.premium_modal_open / funnel.forecast_lock_click * 100) : 0,
        modal_to_cta: funnel.premium_modal_open > 0 ? Math.round(funnel.premium_modal_cta / funnel.premium_modal_open * 100) : 0,
        modal_to_sample: funnel.premium_modal_open > 0 ? Math.round(funnel.sample_start / funnel.premium_modal_open * 100) : 0,
        modal_to_any_action: funnel.premium_modal_open > 0 ? Math.round((funnel.premium_modal_cta + funnel.sample_start) / funnel.premium_modal_open * 100) : 0,
        cta_to_redirect: funnel.premium_modal_cta > 0 ? Math.round(funnel.checkout_redirect / funnel.premium_modal_cta * 100) : 0,
        redirect_to_payment: funnel.checkout_redirect > 0 ? Math.round((funnel.payments_real || 0) / funnel.checkout_redirect * 100) : 0,
        // P0.7 : taux CTA -> début de paiement réel (on-site, tous providers)
        cta_to_checkout: funnel.premium_modal_cta > 0 ? Math.round(funnel.checkout_started / funnel.premium_modal_cta * 100) : 0
      }

      return jsonResponse(funnel)
    } catch (err) {
      return jsonResponse({ error: err.message })
    }
  }

  // Referral funnel — la boucle parrainage est live côté app (share avec ?ref=CODE →
  // landing du filleul → conversion). Ces 3 signaux vivent dans analytics_events mais
  // n'étaient comptés NULLE PART. Ici on les agrège pour décider des récompenses
  // (founder-only Mollie) et repérer les meilleurs parrains.
  //   share   = sg_share avec has_referral (un premium a partagé son lien parrain) ;
  //   landing = sg_referral_landing (un filleul est arrivé via ?ref=CODE) ;
  //   convert = sg_referral_convert (ce filleul a payé). landing/convert portent
  //   ref_code (= code du PARRAIN) → on groupe par code. Fenêtre 90j par défaut (?days=).
  if (action === 'referral') {
    try {
      var rDays = Math.min(365, Math.max(1, parseInt(e.parameter.days, 10) || 90))
      var rCut = new Date(Date.now() - rDays * 24 * 60 * 60 * 1000).toISOString()
      var rss = SpreadsheetApp.openById(SHEET_ID)
      var rSheet = rss.getSheetByName('analytics_events')
      var rep = { window_days: rDays, shares: 0, landings: 0, converts: 0, by_code: {}, top: [], rates: {} }
      if (rSheet) {
        var rData = rSheet.getDataRange().getValues()
        for (var ri = 1; ri < rData.length; ri++) {
          var rTs = rData[ri][0]
          var rIso = rTs instanceof Date ? rTs.toISOString() : String(rTs || '')
          if (rIso < rCut) continue
          var rEvt = (rData[ri][1] || '').replace('sg_', '')
          var rp = null
          try { var rraw = rData[ri][9]; rp = rraw ? (typeof rraw === 'string' ? JSON.parse(rraw) : rraw) : null } catch (e2) { rp = null }
          if (rEvt === 'share') {
            if (rp && (rp.has_referral === true || rp.has_referral === 1 || rp.has_referral === '1' || rp.has_referral === 'true')) rep.shares++
            continue
          }
          if (rEvt !== 'referral_landing' && rEvt !== 'referral_convert') continue
          var rCode = (rp && rp.ref_code) ? String(rp.ref_code) : '(unknown)'
          if (!rep.by_code[rCode]) rep.by_code[rCode] = { landings: 0, converts: 0 }
          if (rEvt === 'referral_landing') { rep.landings++; rep.by_code[rCode].landings++ }
          else { rep.converts++; rep.by_code[rCode].converts++ }
        }
        var rCodes = Object.keys(rep.by_code)
        rCodes.sort(function (a, b) {
          var dd = rep.by_code[b].converts - rep.by_code[a].converts
          return dd !== 0 ? dd : rep.by_code[b].landings - rep.by_code[a].landings
        })
        for (var ci = 0; ci < Math.min(20, rCodes.length); ci++) {
          rep.top.push({ code: rCodes[ci], landings: rep.by_code[rCodes[ci]].landings, converts: rep.by_code[rCodes[ci]].converts })
        }
      }
      rep.rates = {
        share_to_landing: rep.shares > 0 ? Math.round(rep.landings / rep.shares * 1000) / 10 : 0,
        landing_to_convert: rep.landings > 0 ? Math.round(rep.converts / rep.landings * 1000) / 10 : 0
      }
      return jsonResponse(rep)
    } catch (err) {
      return jsonResponse({ error: err.message })
    }
  }

  // Send feedback request to premium clients
  if (action === 'feedback_request') {
    try {
      return jsonResponse(sendFeedbackRequest())
    } catch (err) {
      return jsonResponse({ error: err.message })
    }
  }

  // Drip check — send scheduled nurture emails
  if (action === 'drip_check') {
    try {
      return jsonResponse(runDripEmails())
    } catch (err) {
      return jsonResponse({ error: err.message })
    }
  }

  // Bounce cleanup — remove known bounced emails
  if (action === 'clean_bounces') {
    try {
      return jsonResponse(cleanBouncedEmails())
    } catch (err) {
      return jsonResponse({ error: err.message })
    }
  }

  // Unsubscribe — mark email as unsubscribed in Sheet
  if (action === 'unsubscribe') {
    try {
      var email = (e.parameter.email || '').trim().toLowerCase()
      if (!email) return htmlResponse('Adresse email manquante.')
      // Sanitize email for safe HTML output
      var safeEmail = email.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

      var ss = SpreadsheetApp.openById(SHEET_ID)
      var sheet = ss.getSheetByName('emails')
      if (!sheet) return htmlResponse('Erreur interne.')

      var data = sheet.getDataRange().getValues()
      var headers = data[0]
      var emailCol = headers.indexOf('email')
      var unsubCol = headers.indexOf('unsubscribed')

      // Add unsubscribed column if missing
      if (unsubCol === -1) {
        unsubCol = headers.length
        sheet.getRange(1, unsubCol + 1).setValue('unsubscribed')
      }

      var found = false
      for (var i = 1; i < data.length; i++) {
        if ((data[i][emailCol] || '').toString().trim().toLowerCase() === email) {
          sheet.getRange(i + 1, unsubCol + 1).setValue('yes')
          found = true
        }
      }

      var island = e.parameter.island || ''
      var name = island === 'GP' ? 'Guadeloupe' : 'Martinique'
      if (found) {
        return htmlResponse('<h2 style="color:#16A34A">Desabonnement confirme</h2><p>Tu ne recevras plus d\'emails de Sargasses ' + name + '.</p><p>Tu peux toujours consulter la carte sur <a href="https://sargasses-' + name.toLowerCase() + '.com">sargasses-' + name.toLowerCase() + '.com</a></p>')
      } else {
        return htmlResponse('<h2>Adresse non trouvee</h2><p>' + safeEmail + ' n\'est pas dans notre liste.</p>')
      }
    } catch (err) {
      return htmlResponse('Erreur: ' + err.message)
    }
  }

  return jsonResponse({ error: 'unknown action. Use ?action=stats|emails|feedback|beach_reports|email_stats|funnel|referral|drip_check|clean_bounces|unsubscribe' })
}

function htmlResponse(body) {
  var html = '<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">'
    + '<style>body{font-family:-apple-system,sans-serif;max-width:480px;margin:40px auto;padding:20px;text-align:center;color:#333}</style>'
    + '</head><body>' + body + '</body></html>'
  return HtmlService.createHtmlOutput(html)
}

// ── Drip email sequences ────────────────────────────

var DRIP_SEQUENCES = [
  {
    day: 3, id: 'drip_j3',
    subject: function(clean) { return clean + ' plages propres cette semaine' },
    html: function(island, clean) {
      var name = island === 'GP' ? 'Guadeloupe' : 'Martinique'
      return '<!DOCTYPE html><html><head><meta charset="utf-8"></head><body><div style="font-family:system-ui,sans-serif;max-width:480px;margin:0 auto;padding:24px">'
        + '<h1 style="color:#E8A800;font-size:22px;margin:0 0 16px">' + clean + ' plages propres en ' + name + '</h1>'
        + '<p style="color:#333;font-size:15px;line-height:1.6">Bonne nouvelle ! Cette semaine, <strong>' + clean + ' plages</strong> sont propres en ' + name + '.</p>'
        + '<p style="color:#333;font-size:15px;line-height:1.6">La carte est mise &agrave; jour chaque jour gr&acirc;ce aux donn&eacute;es satellite Copernicus.</p>'
        + '<a href="https://sargasses-' + name.toLowerCase() + '.com/?utm_source=email&utm_medium=drip&utm_campaign=j3" style="display:inline-block;background:#E8A800;color:#000;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:700;margin:16px 0">Voir la carte →</a>'
        + '<p style="color:#999;font-size:12px;margin-top:32px">Sargasses ' + name + ' · Donn&eacute;es satellite en temps r&eacute;el</p>'
        + '</div>'
    }
  },
  {
    day: 7, id: 'drip_j7',
    subject: function() { return 'Sache samedi d&egrave;s lundi ☀️' },
    html: function(island) {
      var name = island === 'GP' ? 'Guadeloupe' : 'Martinique'
      return '<!DOCTYPE html><html><head><meta charset="utf-8"></head><body><div style="font-family:system-ui,sans-serif;max-width:480px;margin:0 auto;padding:24px">'
        + '<h1 style="color:#E8A800;font-size:22px;margin:0 0 16px">Planifie ton weekend sans surprise</h1>'
        + '<p style="color:#333;font-size:15px;line-height:1.6">Tu utilises la carte depuis une semaine — super ! Mais savais-tu que les sargasses changent en quelques jours ?</p>'
        + '<p style="color:#333;font-size:15px;line-height:1.6">Avec les <strong>pr&eacute;visions 7 jours</strong>, tu sais d&egrave;s lundi quelle plage sera propre samedi. Plus de mauvaise surprise en arrivant.</p>'
        + '<a href="https://sargasses-' + name.toLowerCase() + '.com/?paywall=1&utm_source=email&utm_medium=drip&utm_campaign=j7" style="display:inline-block;background:#E8A800;color:#000;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:700;margin:16px 0">Activer mon Pass →</a>'
        + '<p style="color:#666;font-size:13px">Paiement unique, sans abonnement - d&egrave;s 7,99 €.</p>'
        + '<p style="color:#999;font-size:12px;margin-top:32px">Sargasses ' + name + ' · Donn&eacute;es satellite en temps r&eacute;el</p>'
        + '</div>'
    }
  },
  {
    day: 14, id: 'drip_j14',
    subject: function() { return 'Ton weekend sans surprise 🏖️' },
    html: function(island) {
      var name = island === 'GP' ? 'Guadeloupe' : 'Martinique'
      return '<!DOCTYPE html><html><head><meta charset="utf-8"></head><body><div style="font-family:system-ui,sans-serif;max-width:480px;margin:0 auto;padding:24px">'
        + '<h1 style="color:#E8A800;font-size:22px;margin:0 0 16px">135 plages. Laquelle samedi ?</h1>'
        + '<p style="color:#333;font-size:15px;line-height:1.6">Depuis 2 semaines tu as acc&egrave;s &agrave; la carte. Nos utilisateurs Premium vont plus loin :</p>'
        + '<ul style="color:#333;font-size:15px;line-height:1.8;padding-left:20px">'
        + '<li><strong>Pr&eacute;visions 7 jours</strong> — sache samedi d&egrave;s lundi</li>'
        + '<li><strong>Alertes plage</strong> — ta plage pr&eacute;f&eacute;r&eacute;e change ? On te pr&eacute;vient</li>'
        + '<li><strong>Donn&eacute;es vent + courants</strong> — comprends pourquoi</li>'
        + '</ul>'
        + '<p style="color:#333;font-size:15px;line-height:1.6"><em>« J\'ai &eacute;vit&eacute; 3 weekends pourris gr&acirc;ce aux pr&eacute;visions »</em> — un utilisateur ' + name + '</p>'
        + '<a href="https://sargasses-' + name.toLowerCase() + '.com/?paywall=1&utm_source=email&utm_medium=drip&utm_campaign=j14" style="display:inline-block;background:#E8A800;color:#000;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:700;margin:16px 0">Activer mon Pass →</a>'
        + '<p style="color:#666;font-size:13px">Paiement unique, sans abonnement - d&egrave;s 7,99 €.</p>'
        + '<p style="color:#999;font-size:12px;margin-top:32px">Sargasses ' + name + ' · Donn&eacute;es satellite en temps r&eacute;el</p>'
        + '</div>'
    }
  }
]

function runDripEmails() {
  var ss = SpreadsheetApp.openById(SHEET_ID)
  var emailSheet = ss.getSheetByName('emails')
  if (!emailSheet) return { sent: 0, error: 'no emails sheet' }

  var data = emailSheet.getDataRange().getValues()
  var now = new Date()
  var sent = 0, skipped = 0, errors = []

  // Get already-sent drip log
  var dripSheet = getOrCreateSheet('drip_log', ['date', 'email', 'drip_id', 'island', 'status'])
  var dripData = dripSheet.getDataRange().getValues()
  var sentMap = {}
  for (var d = 1; d < dripData.length; d++) {
    sentMap[dripData[d][1] + ':' + dripData[d][2]] = true
  }

  // Count clean beaches (rough estimate from beach data)
  var cleanCount = 40 // default, will be overridden if data available

  for (var i = 1; i < data.length; i++) {
    var signupDate = new Date(data[i][0])
    var email = data[i][1]
    var island = (data[i][2] || 'MQ').toUpperCase()

    if (!email || !email.includes('@')) continue
    var daysSinceSignup = Math.floor((now - signupDate) / (1000 * 60 * 60 * 24))

    for (var s = 0; s < DRIP_SEQUENCES.length; s++) {
      var seq = DRIP_SEQUENCES[s]
      if (daysSinceSignup < seq.day) continue
      // Only send within a 2-day window (don't spam if we missed the exact day)
      if (daysSinceSignup > seq.day + 2) continue

      var key = email + ':' + seq.id
      if (sentMap[key]) { skipped++; continue }

      try {
        var subject = typeof seq.subject === 'function' ? seq.subject(cleanCount) : seq.subject
        var html = seq.html(island, cleanCount)
        var senderName = 'Sargasses ' + (island === 'GP' ? 'Guadeloupe' : 'Martinique')

        MailApp.sendEmail({
          to: email,
          subject: subject,
          htmlBody: html,
          name: senderName,
          replyTo: 'alerte@sargasses-martinique.com'
        })

        dripSheet.appendRow([now.toISOString(), email, seq.id, island, 'sent'])
        sentMap[key] = true
        sent++
      } catch (err) {
        dripSheet.appendRow([now.toISOString(), email, seq.id, island, 'error: ' + err.message])
        errors.push(email + ': ' + err.message)
      }
    }
  }

  return { sent: sent, skipped: skipped, errors: errors, date: now.toISOString() }
}

// ── Feedback request to premium clients ─────────────

function sendFeedbackRequest() {
  var ss = SpreadsheetApp.openById(SHEET_ID)
  var paySheet = ss.getSheetByName('payments')
  if (!paySheet) return { sent: 0, error: 'no payments sheet' }

  var feedbackSheet = getOrCreateSheet('feedback_requests', ['date', 'email', 'status'])
  var alreadySent = {}
  var frData = feedbackSheet.getDataRange().getValues()
  for (var i = 1; i < frData.length; i++) {
    alreadySent[frData[i][1]] = true
  }

  var pData = paySheet.getDataRange().getValues()
  var sent = 0
  for (var i = 1; i < pData.length; i++) {
    var email = pData[i][2]
    if (!email || !email.includes('@') || alreadySent[email]) continue

    try {
      MailApp.sendEmail({
        to: email,
        subject: 'Merci pour ton abonnement Premium ! Une question rapide',
        htmlBody: '<!DOCTYPE html><html><head><meta charset="utf-8"></head><body><div style="font-family:system-ui,sans-serif;max-width:480px;margin:0 auto;padding:24px">'
          + '<h1 style="color:#E8A800;font-size:20px;margin:0 0 16px">Merci pour ta confiance !</h1>'
          + '<p style="color:#333;font-size:15px;line-height:1.6">Tu fais partie des premiers abonn&eacute;s Premium de Sargasses. &Ccedil;a repr&eacute;sente beaucoup pour nous.</p>'
          + '<p style="color:#333;font-size:15px;line-height:1.6"><strong>Une seule question :</strong> qu\'est-ce qui t\'a convaincu de t\'abonner ? (en une phrase, c\'est parfait)</p>'
          + '<p style="color:#333;font-size:15px;line-height:1.6">R&eacute;ponds simplement &agrave; cet email — ta r&eacute;ponse nous aide &agrave; am&eacute;liorer le service pour tout le monde.</p>'
          + '<p style="color:#333;font-size:15px;line-height:1.6">Merci 🤙</p>'
          + '<p style="color:#999;font-size:12px;margin-top:32px">L\'&eacute;quipe Sargasses</p>'
          + '</div>',
        name: 'Sargasses',
        replyTo: 'alerte@sargasses-martinique.com'
      })
      feedbackSheet.appendRow([new Date().toISOString(), email, 'sent'])
      alreadySent[email] = true
      sent++
    } catch (err) {
      feedbackSheet.appendRow([new Date().toISOString(), email, 'error: ' + err.message])
    }
  }
  return { sent: sent, total_clients: pData.length - 1, date: new Date().toISOString() }
}

// ── Bounce cleanup ──────────────────────────────────

function cleanBouncedEmails() {
  var ss = SpreadsheetApp.openById(SHEET_ID)
  var emailSheet = ss.getSheetByName('emails')
  if (!emailSheet) return { removed: 0, error: 'no emails sheet' }

  // Known bounces (RGPD : hashes SHA-256 tronqués 128 bits — même normalisation
  // trim+lowercase que scripts/automation/lib/email-hash.cjs. Jamais d'email en
  // clair dans ce fichier : il est versionné dans un repo public.)
  var bouncedSet = {}
  var knownBouncedHashes = [
    '3f22dc88a9e9ef4414cfea7861679149',
    'dfa7d2ff2124511a5b8363c2ea2809cc',
    'a9bdfca326f8ec46cf546d060c288c7f',
    '74a11ccafa01f9c99e5e02a6036ad325',
    '6035b428c8ff3e48e16c99e93960f420',
    'd971f3fdbd135ef4df1d7e90fd58602c'
  ]
  for (var b = 0; b < knownBouncedHashes.length; b++) bouncedSet[knownBouncedHashes[b]] = true

  // Also check email_events for bounced
  var evSheet = ss.getSheetByName('email_events')
  if (evSheet) {
    var evData = evSheet.getDataRange().getValues()
    for (var e = 1; e < evData.length; e++) {
      if ((evData[e][1] || '').indexOf('bounced') >= 0 && evData[e][3]) {
        bouncedSet[emailHash_(evData[e][3])] = true
      }
    }
  }

  // Remove bounced from emails sheet (iterate backwards)
  var data = emailSheet.getDataRange().getValues()
  var removed = 0
  for (var i = data.length - 1; i >= 1; i--) {
    var email = (data[i][1] || '').toString().toLowerCase()
    if (email && bouncedSet[emailHash_(email)]) {
      emailSheet.deleteRow(i + 1) // +1 because rows are 1-indexed
      removed++
    }
  }

  return { removed: removed, bounced_total: Object.keys(bouncedSet).length, date: new Date().toISOString() }
}

// RGPD : hash SHA-256 tronqué 128 bits d'un email (trim+lowercase), aligné sur
// scripts/automation/lib/email-hash.cjs pour que les sets soient comparables.
function emailHash_(email) {
  var bytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    String(email).trim().toLowerCase(),
    Utilities.Charset.UTF_8
  )
  var hex = ''
  for (var i = 0; i < bytes.length; i++) {
    var v = (bytes[i] + 256) % 256
    hex += (v < 16 ? '0' : '') + v.toString(16)
  }
  return hex.slice(0, 32)
}
