// mollie-webhook.handler.js — Structure du webhook Mollie (clés via env uniquement)
// Le worker sg-payments/index.js gère déjà les webhooks Mollie en production.
// Ce fichier documente l'intégration pour les nouveaux flux de vente.

export async function handleMollieWebhook(request, env) {
  const signature = request.headers.get('X-Mollie-Signature');
  const secret = env.MOLLIE_WEBHOOK_SECRET;
  if (!signature || !secret) {
    return new Response(JSON.stringify({ error: 'webhook_not_configured' }), { status: 503 });
  }
  // 1. Vérifier HMAC SHA-256 de la signature Mollie
  // 2. Récupérer le payment via API Mollie (env.MOLLIE_API_KEY)
  // 3. Écrire le payment_grant dans Supabase
  // 4. Déclencher l'email de confirmation
  // 5. Retourner 200 à Mollie

  return new Response(JSON.stringify({ ok: true }), { headers: { 'Content-Type': 'application/json' } });
}