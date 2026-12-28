import Stripe from 'stripe';
import { queryOne, withUser } from '../db.js';
import { ApiError } from '../middleware/error.js';

export type PaymentIntent = {
  id: string; user_id: string; amount: string; currency: string;
  status: 'pending' | 'succeeded' | 'failed' | 'cancelled';
  provider: string; provider_charge_id: string | null;
};

export function stripeClient() {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  // Assignment is test-only. Never accept live money accidentally.
  if (process.env.PAYMENTS_PROVIDER !== 'stripe' || !key?.startsWith('sk_test_')) {
    throw new ApiError(503, 'Stripe test mode is not configured');
  }
  return new Stripe(key, { maxNetworkRetries: 2 });
}

export async function getIntent(id: string, userId?: string) {
  return queryOne<PaymentIntent>(
    `SELECT id, user_id, amount, currency, status, provider, provider_charge_id
       FROM public.payment_intents WHERE id = $1 AND provider = 'stripe'${userId ? ' AND user_id = $2' : ''}`,
    userId ? [id, userId] : [id],
  );
}

/** Validate Stripe's signed or server-retrieved session against our immutable intent. */
export function checkSession(intent: PaymentIntent, session: Stripe.Checkout.Session) {
  if (session.livemode || session.mode !== 'payment' || intent.provider !== 'stripe' ||
      intent.provider_charge_id !== session.id || session.metadata?.intent_id !== intent.id ||
      session.metadata?.user_id !== intent.user_id || session.client_reference_id !== intent.id) {
    throw new ApiError(400, 'Stripe session does not match the stored payment');
  }
  // Unpaid/expired sessions need identity verification, not a paid-amount check.
  // For fulfillment, the current Stripe API reports the original integration
  // currency and total; localized presentment is separate.
  if (session.payment_status === 'paid' && (
      session.currency?.toUpperCase() !== intent.currency.toUpperCase() ||
      session.amount_total !== Math.round(Number(intent.amount) * 100))) {
    throw new ApiError(400, 'Paid Stripe amount or currency does not match the stored payment');
  }
}

/** Lock the intent, validate, update the existing ledger and mark success atomically. */
export async function reconcileSession(session: Stripe.Checkout.Session, eventId?: string, failed = false) {
  const id = session.metadata?.intent_id;
  if (!id || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null;
  const initial = await getIntent(id);
  if (!initial) return null;
  return withUser(initial.user_id, async (db) => {
    const { rows: [intent] } = await db.query<PaymentIntent>(
      'SELECT * FROM public.payment_intents WHERE id = $1 FOR UPDATE', [id],
    );
    if (!intent) return null;
    checkSession(intent, session);
    if (intent.status === 'succeeded') return { id, status: 'succeeded', credited: false };
    // Success is authoritative only when Stripe says that the payment is paid.
    if (session.payment_status === 'paid') {
      await db.query('SELECT public.ensure_wallet($1)', [intent.user_id]);
      const result = await db.query(
        `UPDATE public.wallets SET balance = balance + $2, updated_at = now()
         WHERE user_id = $1 AND upper(currency) = $3 RETURNING balance`,
        [intent.user_id, intent.amount, intent.currency.toUpperCase()],
      );
      if (result.rowCount !== 1) throw new Error('Wallet currency mismatch or wallet missing');
      await db.query(
        `INSERT INTO public.wallet_transactions(user_id, amount, type, ref_type, ref_id, metadata)
         VALUES($1, $2, 'topup', 'payment_intent', $3, jsonb_build_object('provider','stripe','session_id',$4::text))`,
        [intent.user_id, intent.amount, id, session.id],
      );
      await db.query(
        `UPDATE public.payment_intents SET status='succeeded', external_id=COALESCE($2,external_id), updated_at=now() WHERE id=$1`,
        [id, eventId ?? null],
      );
      return { id, status: 'succeeded', credited: true };
    }
    const status = failed ? 'failed' : session.status === 'expired' ? 'cancelled' : intent.status;
    if (status !== intent.status) {
      await db.query('UPDATE public.payment_intents SET status=$2, updated_at=now() WHERE id=$1', [id, status]);
    }
    return { id, status, credited: false };
  });
}
