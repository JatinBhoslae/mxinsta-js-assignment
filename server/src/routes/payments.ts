import { Router } from 'express';
import { requireAuth, type AuthedRequest } from '../middleware/auth.js';
import { asyncHandler, ApiError } from '../middleware/error.js';
import { queryOne } from '../db.js';
import {
  resolvePaymentProvider,
  creditTopup,
  configuredProviderName,
  type PaymentIntent,
} from '../utils/payments.js';

/**
 * External payments router (Dec 2026 gap fix #1).
 *
 *  POST /payments/topup    — authenticated. Creates a payment intent with the
 *                            active provider (mock or stripe) and returns it.
 *  POST /payments/webhook  — provider-facing. Verifies the webhook payload
 *                            and credits the wallet EXACTLY ONCE per intent.
 *
 * Ledger consistency: every credit goes through creditTopup() → the
 * existing wallet_topup() SECURITY DEFINER function, which updates
 * wallets.balance and appends the wallet_transactions row (type='topup')
 * in one transaction — identical to the legacy /rpc/wallet_topup path.
 *
 * Idempotency: the webhook handler checks payment_intents.status BEFORE
 * crediting and flips it to 'succeeded' in the same UPDATE ... WHERE
 * status <> 'succeeded' guard, so replays are no-ops.
 *
 * Demo mode: resolvePaymentProvider() forces the mock provider whenever
 * app_settings.demo_mode is on, regardless of PAYMENTS_PROVIDER.
 */

const router = Router();

/** Amount bounds — mirror the wallet_topup() SQL CHECK (0 < amount <= 10000). */
const MIN_TOPUP = 0.01;
const MAX_TOPUP = 10000;

function parseAmount(raw: unknown): number {
  const amount = Number(raw);
  if (!Number.isFinite(amount)) throw new ApiError(400, 'amount must be a number');
  if (amount < MIN_TOPUP || amount > MAX_TOPUP) {
    throw new ApiError(400, `amount must be between ${MIN_TOPUP} and ${MAX_TOPUP}`);
  }
  // Round to cents — the ledger column is NUMERIC and Stripe wants integer cents.
  return Math.round(amount * 100) / 100;
}

// ---------------------------------------------------------------------------
// POST /payments/topup
// ---------------------------------------------------------------------------
router.post(
  '/topup',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const amount = parseAmount(req.body?.amount);
    const { provider, demoMode } = await resolvePaymentProvider();

    const intent = await provider.createIntent({
      userId: req.user!.id,
      amount,
      currency: typeof req.body?.currency === 'string' ? req.body.currency : 'USD',
      // The provider never touches the ledger itself; the route owns the
      // single credit path (used by the stripe webhook flow).
      credit: async (intentId, creditedAmount, _providerChargeId, _externalId) => {
        await creditTopup(req.user!.id, creditedAmount);
        await queryOne(
          `UPDATE payment_intents SET status = 'succeeded', updated_at = now() WHERE id = $1`,
          [intentId],
        );
      },
    });

    res.status(201).json({
      ok: true,
      provider: provider.name,
      configured_provider: configuredProviderName(),
      demo_mode: demoMode,
      intent: {
        id: intent.id,
        amount: intent.amount,
        currency: intent.currency,
        status: intent.status,
        provider_charge_id: intent.providerChargeId,
        // Mock only: the client redeems this at /payments/webhook to credit.
        client_secret: intent.clientSecret ?? null,
      },
    });
  }),
);

// ---------------------------------------------------------------------------
// POST /payments/webhook
// ---------------------------------------------------------------------------
router.post(
  '/webhook',
  asyncHandler(async (req: AuthedRequest, res) => {
    const { provider } = await resolvePaymentProvider();
    // Raw bytes for HMAC verification (express.json may have parsed the body
    // already; utils/payments.ts re-reads req.body's raw form when present).
    const rawBody: Buffer = (req as any).rawBody ?? Buffer.from(JSON.stringify(req.body ?? {}));
    const verification = await provider.verifyWebhook(rawBody, req.headers as any);

    if (!verification.ok) {
      throw new ApiError(400, verification.reason ?? 'webhook verification failed');
    }
    if (!verification.intentId) {
      // Verified but nothing to credit (e.g. a non-checkout stripe event).
      res.json({ ok: true, credited: false, type: verification.type ?? null });
      return;
    }

    const intent = await queryOne<{ id: string; user_id: string; amount: string; status: string }>(
      'SELECT id, user_id, amount, status FROM payment_intents WHERE id = $1',
      [verification.intentId],
    );
    if (!intent) throw new ApiError(404, 'unknown intent');

    if (intent.status === 'succeeded' || verification.alreadyProcessed) {
      // Replay / duplicate delivery — acknowledge without crediting again.
      res.json({ ok: true, credited: false, already_processed: true, intent_id: intent.id });
      return;
    }
    if (intent.status !== 'pending') {
      throw new ApiError(409, `intent is ${intent.status}, cannot credit`);
    }

    // Credit exactly once: the guarded UPDATE claims the intent BEFORE the
    // ledger write, so two concurrent deliveries can never double-credit.
    const claimed = await queryOne<{ id: string }>(
      `UPDATE payment_intents SET status = 'succeeded', updated_at = now()
        WHERE id = $1 AND status = 'pending'
        RETURNING id`,
      [intent.id],
    );
    if (!claimed) {
      res.json({ ok: true, credited: false, already_processed: true, intent_id: intent.id });
      return;
    }

    const amount = Number(intent.amount);
    const balance = await creditTopup(intent.user_id, amount);
    res.json({ ok: true, credited: true, intent_id: intent.id, amount, balance });
  }),
);

/** Exported for index.ts mounting type-safety checks. */
export type { PaymentIntent };
export default router;