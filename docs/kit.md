# Developer kit release

The default build publishes only the sample. Keep the full archive outside this public repository. Set variables in Vercel for the intended environment only. Local builds read exported shell variables. Do not prefix delivery secrets with PUBLIC_.

1. In Stripe test mode make one $29 USD one-time Payment Link. Use fixed quantity one, inclusive pricing if applicable, no adjustable amount, discounts, currency conversion or extras. Collect email. Set the completion message to check email for a seven-day link. Copy its plink_ ID to KIT_PAYMENT_LINK_ID.
2. Set KIT_ORIGIN to the canonical HTTPS origin without a trailing slash. Register its /api/kit as a Stripe webhook for checkout.session.completed and checkout.session.async_payment_succeeded. Set STRIPE_WEBHOOK_SECRET to that endpoint's signing secret. Use a different endpoint and secret for each environment.
3. Set KIT_FROM to a monitored verified Resend sender and RESEND_API_KEY to a send-only key. Generate KIT_SIGNING_KEY with openssl rand -hex 32. Set KIT_ZIP_BASE64 to the one-line base64 of the tested ZIP. Keep this small enough for the deployment environment variable budget. Keep the signing key stable for outstanding links.
4. Optional GA4 purchase measurement uses GA_API_SECRET for the PUBLIC_GA_ID stream. The checkout link passes a pseudonymous GA client ID to Stripe when available. Disclose that flow and verify consent settings before enabling. No email goes to GA. Blocked analytics or direct links can leave purchases unattributed. Reconcile sales in Stripe.
5. Set KIT_PAYMENT_URL last and rebuild. Test an actual sandbox checkout, check the email, unzip, run the suite, test a modified token and inspect GA DebugView or Realtime. Confirm the correct product and amount. Repeat setup with live credentials only after verification. Unset KIT_PAYMENT_URL and redeploy to hide the button, and deactivate the Stripe link to stop sales.

The signed URL is a bearer link. Buyers keep the downloaded copy. Reissue expired links manually after verifying the order. Resend deduplicates identical requests by Checkout Session for 24 hours. Later retries may send a duplicate. Watch Stripe failures and Resend bounces. Analytics errors never block delivery.

## Checks

Use Node 22.23.4+ and npm ci. Run node --test tests/kit.node.js, npm run build, then npm test after npx playwright install chromium. The checked-in visual baselines are macOS only. Set PW_CHANNEL=chrome to use installed Chrome. To test checkout locally, export dummy settings as in the CI workflow and run the funnel spec against that build.
