import { createHmac, timingSafeEqual } from 'node:crypto';
import Stripe from 'stripe';

const env = process.env;
const signature = expires => createHmac('sha256', env.KIT_SIGNING_KEY).update(String(expires)).digest('hex');

export function GET(request) {
  const params = new URL(request.url).searchParams;
  const expires = Number(params.get('expires'));
  const token = params.get('token') || '';
  if (!env.KIT_SIGNING_KEY || !env.KIT_ZIP_BASE64 || !Number.isSafeInteger(expires)
    || expires <= Date.now() || !/^[a-f0-9]{64}$/.test(token)
    || !timingSafeEqual(Buffer.from(token), Buffer.from(signature(expires)))) {
    return new Response('Invalid or expired download', { status: 403 });
  }
  return new Response(Buffer.from(env.KIT_ZIP_BASE64, 'base64'), { headers: {
    'Content-Type': 'application/zip',
    'Content-Disposition': 'attachment; filename="review-kit.zip"',
    'Cache-Control': 'private, no-store',
    'Referrer-Policy': 'no-referrer',
  } });
}

export async function POST(request) {
  if (!env.STRIPE_WEBHOOK_SECRET || !env.KIT_PAYMENT_LINK_ID) return new Response(null, { status: 503 });
  let event;
  try {
    event = Stripe.webhooks.constructEvent(await request.text(), request.headers.get('stripe-signature'), env.STRIPE_WEBHOOK_SECRET);
  } catch {
    return new Response(null, { status: 400 });
  }
  const order = event.data.object;
  const ok = new Response(null, { status: 204 });
  if (!['checkout.session.completed', 'checkout.session.async_payment_succeeded'].includes(event.type)
    || order.payment_link !== env.KIT_PAYMENT_LINK_ID || order.mode !== 'payment'
    || order.payment_status !== 'paid') return ok;

  const email = order.customer_details?.email;
  if (!email || order.amount_total !== 2900 || order.currency !== 'usd'
    || !env.KIT_ZIP_BASE64?.startsWith('UEsDB') || !env.KIT_SIGNING_KEY || !env.KIT_ORIGIN) {
    return new Response('Check paid order and delivery configuration', { status: 500 });
  }
  // Use a stable expiry so retries send the same payload to Resend.
  const expires = (event.created + 7 * 86400) * 1000;
  if (expires <= Date.now()) return new Response('Reissue manually', { status: 409 });
  const url = `${env.KIT_ORIGIN}/api/kit?expires=${expires}&token=${signature(expires)}`;
  const sent = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json',
      'Idempotency-Key': 'kit-' + order.id },
    body: JSON.stringify({ from: env.KIT_FROM, to: [email], subject: 'Your code review developer kit',
      text: 'Download your kit within seven days and keep the ZIP. Start with README.md. Reply for help.\n\n' + url }),
    signal: AbortSignal.timeout(6000),
  });
  if (!sent.ok) return new Response('Delivery failed', { status: 502 });

  const client = order.client_reference_id;
  if (env.GA_API_SECRET && /^\d+_\d+$/.test(client)) {
    const query = new URLSearchParams({ measurement_id: env.PUBLIC_GA_ID || 'G-3BWQKR3GM4', api_secret: env.GA_API_SECRET });
    const purchase = { transaction_id: order.id, currency: 'USD', value: 29,
      items: [{ item_id: 'review-kit', item_name: 'Code review developer kit', price: 29, quantity: 1 }] };
    try {
      const result = await fetch('https://www.google-analytics.com/mp/collect?' + query, {
        method: 'POST', signal: AbortSignal.timeout(2000),
        body: JSON.stringify({ client_id: client.replace('_', '.'), events: [{ name: 'purchase', params: purchase }] }),
      });
      if (!result.ok) console.warn('Purchase tracking failed');
    } catch {
      console.warn('Purchase tracking unavailable');
    }
  }
  return ok;
}
