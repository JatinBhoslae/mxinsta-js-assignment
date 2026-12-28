import { Router } from 'express';
import type Stripe from 'stripe';
import { requireAuth, type AuthedRequest } from '../middleware/auth.js';
import { asyncHandler, ApiError } from '../middleware/error.js';
import { queryOne, withUser } from '../db.js';
import { config } from '../config.js';
import { getIntent, stripeClient, reconcileSession, checkSession } from '../utils/payments.js';

const router = Router();
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

router.post('/topup', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  const stripe = stripeClient();
  if (!process.env.STRIPE_WEBHOOK_SECRET?.startsWith('whsec_')) throw new ApiError(503, 'Stripe webhook secret is missing');
  const amount = Number(req.body?.amount);
  const cents = Math.round(amount * 100);
  if (!Number.isFinite(amount) || amount < 0.5 || amount > 10000 || Math.abs(amount * 100 - cents) > 0.000001) {
    throw new ApiError(400, 'Enter an amount between $0.50 and $10,000 with at most two decimals');
  }
  const uid = req.user!.id;
  const wallet = await withUser(uid, async (db) => {
    const { rows } = await db.query<{ currency: string }>('SELECT currency FROM public.wallets WHERE user_id=$1', [uid]);
    return rows[0];
  });
  if (wallet && wallet.currency.toUpperCase() !== 'USD') throw new ApiError(400, 'This assignment supports USD wallets only');
  const row = await queryOne<{ id: string }>(
    `INSERT INTO public.payment_intents(user_id,provider,amount,currency,status)
     VALUES($1,'stripe',$2,'USD','pending') RETURNING id`, [uid, cents / 100],
  );
  if (!row) throw new Error('Could not create payment intent');
  const id = row.id;
  const app = config.appUrl.replace(/\/$/, '');
  let session: Stripe.Checkout.Session | undefined;
  try {
    session = await stripe.checkout.sessions.create(
      {
        mode: "payment",
        allowed_payment_method_types: ["card"],
        client_reference_id: id,
        metadata: { intent_id: id, user_id: uid },
        payment_intent_data: { metadata: { intent_id: id, user_id: uid } },
        line_items: [
          {
            price_data: {
              currency: "usd",
              unit_amount: cents,
              product_data: { name: "MXInsta wallet top-up" },
            },
            quantity: 1,
          },
        ],
        success_url: `${app}/wallet?payment=success&intent_id=${id}`,
        cancel_url: `${app}/wallet?payment=cancelled&intent_id=${id}`,
      },
      { idempotencyKey: `mxinsta-topup-${id}` },
    );
    if (!session.url) throw new Error('Missing Stripe checkout URL');
    await queryOne('UPDATE public.payment_intents SET provider_charge_id=$2, updated_at=now() WHERE id=$1 RETURNING id', [id, session.id]);
    res.status(201).json({ ok: true, provider: 'stripe', intent: { id, amount: cents / 100, currency: 'USD', status: 'pending', checkout_url: session.url } });
  } catch (error) {
    if (session?.id) { try { await stripe.checkout.sessions.expire(session.id); } catch { /* session never returned to the browser */ } }
    await queryOne("UPDATE public.payment_intents SET status='failed',updated_at=now() WHERE id=$1 AND status='pending' RETURNING id", [id]);
    console.error('[stripe] Checkout creation failed:', error instanceof Error ? error.message : 'Unknown error');
    throw new ApiError(502, 'Could not start Stripe Checkout. Check the server configuration and try again.');
  }
}));

// Return only this user's payment summaries; never expose Stripe client secrets.
router.get('/history', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  const rows = await withUser(req.user!.id, async (db) => {
    const result = await db.query(
      `SELECT id, provider, amount, currency, status, created_at,
              metadata->>'last_failure' AS failure_reason,
              (provider_charge_id IS NOT NULL) AS has_session
       FROM public.payment_intents WHERE user_id=$1 AND provider='stripe'
       ORDER BY created_at DESC LIMIT 50`, [req.user!.id]);
    return result.rows;
  });
  res.setHeader('Cache-Control', 'no-store');
  res.json(rows);
}));

router.get('/status/:id', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  if (!uuid.test(req.params.id)) throw new ApiError(400, 'Invalid payment ID');
  const intent = await getIntent(req.params.id, req.user!.id);
  if (!intent) throw new ApiError(404, 'Payment not found');
  res.setHeader('Cache-Control', 'no-store');
  res.json({ id: intent.id, status: intent.status, amount: Number(intent.amount), currency: intent.currency });
}));

// Return from Checkout is NOT proof of payment. The server retrieves the session
// from Stripe and runs the same verified, locked reconciliation as the webhook.
router.post('/confirm/:id', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  if (!uuid.test(req.params.id)) throw new ApiError(400, 'Invalid payment ID');
  const intent = await getIntent(req.params.id, req.user!.id);
  if (!intent || !intent.provider_charge_id) throw new ApiError(404, 'Payment not found');
  const session = await stripeClient().checkout.sessions.retrieve(intent.provider_charge_id);
  checkSession(intent, session);
  res.json(await reconcileSession(session));
}));

router.post('/cancel/:id', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  if (!uuid.test(req.params.id)) throw new ApiError(400, 'Invalid payment ID');
  const intent = await getIntent(req.params.id, req.user!.id);
  if (!intent || !intent.provider_charge_id) throw new ApiError(404, 'Payment not found');
  const stripe = stripeClient();
  let session = await stripe.checkout.sessions.retrieve(intent.provider_charge_id);
  checkSession(intent, session);
  if (session.status === 'open' && session.payment_status !== 'paid') {
    try { session = await stripe.checkout.sessions.expire(session.id); }
    catch (error) {
      // A concurrent payment or expiry may have closed the session. Recheck
      // Stripe before deciding whether cancellation actually succeeded.
      session = await stripe.checkout.sessions.retrieve(session.id);
      if (session.status === 'open') {
        console.error('[stripe] Could not expire session:', error instanceof Error ? error.message : 'Unknown error');
        throw new ApiError(502, 'Stripe could not cancel this checkout. Please retry cancellation.');
      }
    }
  }
  const result = await reconcileSession(session);
  if (!result) throw new ApiError(404, 'Payment not found');
  res.json(result);
}));

router.post('/webhook', asyncHandler(async (req, res) => {
  const stripe = stripeClient();
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  const signature = req.headers['stripe-signature'];
  const raw = (req as typeof req & { rawBody?: Buffer }).rawBody;
  if (!secret || typeof signature !== 'string' || !raw) throw new ApiError(400, 'Missing Stripe signature or raw body');
  let event: Stripe.Event;
  try { event = stripe.webhooks.constructEvent(raw, signature, secret); }
  catch { throw new ApiError(400, 'Invalid Stripe webhook signature'); }
  if (event.livemode) throw new ApiError(400, 'Live events are not accepted');
  const accepted = ['checkout.session.completed', 'checkout.session.async_payment_succeeded', 'checkout.session.async_payment_failed', 'checkout.session.expired'];
  if (accepted.includes(event.type)) {
    const snapshot = event.data.object as Stripe.Checkout.Session;
    // Ignore other applications' Checkout events on the shared test account.
    const id = snapshot.metadata?.intent_id;
    if (!id || !uuid.test(id)) return res.json({ ok: true });
    const intent = await getIntent(id);
    if (!intent) return res.json({ ok: true });
    if (!intent.provider_charge_id || intent.provider_charge_id !== snapshot.id) {
      throw new ApiError(409, 'Stripe session has not been linked to this payment');
    }
    // The CLI may deliver old API-version snapshots. Retrieve the current
    // session using the same SDK/API version used to create it.
    const session = await stripe.checkout.sessions.retrieve(snapshot.id);
    const result = await reconcileSession(session, event.id, event.type === 'checkout.session.async_payment_failed');
    return res.json({ ok: true, result });
  }
  // A card decline is retryable inside Checkout. Record it without terminating
  // the session or adding money; a later successful attempt may still complete.
  if (event.type === 'payment_intent.payment_failed') {
    const payment = event.data.object as Stripe.PaymentIntent;
    const id = payment.metadata?.intent_id;
    if (id && uuid.test(id)) {
      await queryOne(`UPDATE public.payment_intents SET metadata=metadata || jsonb_build_object('last_failure', $2::text),updated_at=now()
        WHERE id=$1 AND provider='stripe' AND user_id::text=$3 AND status='pending' RETURNING id`,
        [id, payment.last_payment_error?.code ?? 'payment_failed', payment.metadata?.user_id ?? '']);
    }
  }
  res.json({ ok: true });
}));

export default router;
