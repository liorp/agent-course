import assert from 'node:assert/strict';
import test from 'node:test';
import Stripe from 'stripe';
import { GET, POST } from '../api/kit.js';

test('only a signed paid kit order delivers the ZIP and tracks a purchase', async t => {
  Object.assign(process.env, {
    KIT_PAYMENT_LINK_ID: 'plink_test', STRIPE_WEBHOOK_SECRET: 'whsec_test',
    KIT_SIGNING_KEY: 'a'.repeat(32), KIT_ZIP_BASE64: 'UEsDBA==',
    KIT_ORIGIN: 'https://example.com', GA_API_SECRET: 'test',
    KIT_FROM: 'kit@example.com', RESEND_API_KEY: 'test',
  });
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push({ url, headers: options.headers, body: JSON.parse(options.body) });
    return new Response();
  });
  const created = Math.floor(Date.now()/1000);
  const send = (overrides = {}, secret = 'whsec_test', type = 'checkout.session.completed') => {
    const order = { id: 'cs_test', customer_details: { email: 'buyer@example.com' },
      payment_link: 'plink_test', mode: 'payment', payment_status: 'paid',
      currency: 'usd', amount_total: 2900, client_reference_id: '123_456', ...overrides };
    const payload = JSON.stringify({ type, created, data: { object: order } });
    const signature = Stripe.webhooks.generateTestHeaderString({ payload, secret });
    return POST(new Request('https://example.com/api/kit', {
      method: 'POST', headers: { 'stripe-signature': signature }, body: payload,
    }));
  };
  assert.equal((await send({}, 'invalid')).status, 400);
  assert.equal((await send({ payment_status: 'unpaid' })).status, 204);
  assert.equal((await send({ payment_link: 'other' })).status, 204);
  assert.equal((await send({ amount_total: 1 })).status, 500);
  assert.equal(calls.length, 0);
  assert.equal((await send()).status, 204);
  assert.equal((await send()).status, 204);
  assert.deepEqual(calls[0], calls[2]);
  assert.equal(calls[0].headers['Idempotency-Key'], 'kit-cs_test');
  assert.deepEqual(calls[0].body.to, ['buyer@example.com']);
  assert.equal(calls[1].body.events[0].params.transaction_id, 'cs_test');
  assert.equal(calls[1].body.client_id, '123.456');
  assert.ok(!JSON.stringify(calls[1]).includes('buyer'));
  const url = calls[0].body.text.split('\n').at(-1);
  assert.equal(Buffer.from(await GET(new Request(url)).arrayBuffer()).toString('base64'), 'UEsDBA==');
  assert.equal(GET(new Request(url + '0')).status, 403);
  assert.equal((await send({ client_reference_id: null }, 'whsec_test', 'checkout.session.async_payment_succeeded')).status, 204);
  assert.equal(calls.length, 5);
  globalThis.fetch.mock.mockImplementation(async () => new Response(null, { status: 503 }));
  assert.equal((await send()).status, 502);
  t.mock.method(Date, 'now', () => (created + 7 * 86400) * 1000);
  assert.equal(GET(new Request(url)).status, 403);
});
