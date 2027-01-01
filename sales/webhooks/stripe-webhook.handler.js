// stripe-webhook.handler.js — Structure du webhook Stripe (clés via env uniquement)
// Aucun secret en dur. À activer après validation humaine + ajout des secrets
// wrangler secret put STRIPE_WEBHOOK_SECRET STRIPE_SECRET_KEY

export async function handleStripeWebhook(request, env) {
  const signature = request.headers.get('stripe-signature');
  const secret = env.STRIPE_WEBHOOK_SECRET;
  if (!signature || !secret) {
    return new Response(JSON.stringify({ error: 'webhook_not_configured' }), { status: 503 });
  }
  // 1. Vérifier la signature Stripe (construct event)
  // 2. Suivre le type d'événement (checkout.session.completed, invoice.paid, etc.)
  // 3. Écrire le payment_grant dans Supabase (env.SUPABASE_SERVICE_KEY)
  // 4. Déclencher l'email de confirmation (RESEND_API_KEY ou autre provider)
  // 5. Retourner 200 à Stripe

  return new Response(JSON.stringify({ ok: true }), { headers: { 'Content-Type': 'application/json' } });
}