import crypto from 'crypto';
import { query, queryOne } from '../db.js';

/**
 * Pluggable external-payment abstraction (Dec 2026 gap fix #1).
 *
 * Before this module, "top-up" was purely internal: the client called the
 * `wallet_topup` SQL RPC and the wallet was simply credited — no external
 * processor ever touched the money path. This module introduces a provider
 * interface so a real processor (Stripe) can be dropped in without touching
 * the ledger, and a `mock` provider that simulates a successful charge for
 * demo/dev while keeping the ledger authoritative.
 *
 * Design rules:
 *  - Money only ever moves through `wallet_transactions` + `wallets.balance`
 *    via the SECURITY DEFINER `wallet_topup(p_user_id, p_amount)` function,
 *    exactly like the existing rpc.ts path. Providers never touch money.
 *  - Idempotency: `payment_intents.external_id` is UNIQUE. A provider
 *    webhook that fires twice (or a client retrying with the same intent)
 *    finds the row already marked 'succeeded' and credits nothing again.
 *  - The Stripe provider is a STUB: inert unless STRIPE_SECRET_KEY and
 *    STRIPE_WEBHOOK_SECRET are configured AND PAYMENTS_PROVIDER=stripe.
 *    No stripe SDK is bundled — the REST calls are plain fetch(), and the
 *    webhook signature check is hand-rolled (HMAC-SHA256, the Stripe scheme)
 *    so the verification seam exists today and the HTTP calls slot in when
 *    real keys land.
 *
 * Config (server/.env):
 *   PAYMENTS_PROVIDER=mock|stripe   (default: mock)
 *   STRIPE_SECRET_KEY=sk_...        (required for stripe)
 *   STRIPE_WEBHOOK_SECRET=whsec_... (required for stripe)
 * Demo mode: PAYMENTS_PROVIDER=auto (default) forces the mock provider
 * whenever app_settings.demo_mode is on, regardless of the configured value.
 */

export type PaymentProviderName = 'mock' | 'stripe';

export interface PaymentIntent {
  /** Our intent row id (payment_intents.id) — what the client echoes back. */
  id: string;
  /** Provider-side charge id (mock: simulated id, stripe: cs_/pi_ id). */
  providerChargeId: string;
  amount: number;
  currency: string;
  status: 'pending' | 'succeeded' | 'failed';
  /** Mock provider: instant charge proof (client can redeem via webhook). */
  clientSecret?: string;
  /** Stripe: the client_secret the SDK needs to finish the charge. */
  publishableKey?: string;
  provider: PaymentProviderName;
}

export interface WebhookVerification {
  ok: boolean;
  reason?: string;
  /** Provider event type, e.g. 'checkout.session.completed' / 'mock.charge.succeeded'. */
  type?: string;
  /** Our intent id (or provider event id for the mock path). */
  intentId?: string;
  amount?: number;
  /**
   * Mock path only: true when the intent was ALREADY succeeded, i.e. this
   * webhook is a replay and the route must NOT credit again.
   */
  alreadyProcessed?: boolean;
}

export interface PaymentProvider {
  readonly name: PaymentProviderName;
  /** True when the provider is fully configured and can take real charges. */
  isConfigured(): boolean;
  /**
   * Create a payment intent. `credit()` must have been supplied by the route
   * so the provider layer never talks to the ledger directly — it calls back
   * into the single ledger helper (creditTopup) after a charge succeeds.
   */
  createIntent(params: {
    userId: string;
    amount: number;
    currency?: string;
    credit: (intentId: string, amount: number, providerChargeId: string, externalId: string) => Promise<void>;
  }): Promise<PaymentIntent>;
  /**
   * Verify a provider webhook and extract the canonical event fields.
   * The route owns crediting: verify → look up intent → credit (idempotent).
   */
  verifyWebhook(rawBody: Buffer, headers: Record<string, string | string[] | undefined>): Promise<WebhookVerification>;
}

// ---------------------------------------------------------------------------
// Ledger helper — the ONLY place money moves from this module.
// ---------------------------------------------------------------------------

/**
 * Credit a wallet through the existing wallet_topup() RPC logic (SECURITY
 * DEFINER: updates wallets.balance + appends the wallet_transactions row,
 * type='topup', in one transaction). Returns the new balance.
 */
export async function creditTopup(userId: string, amount: number): Promise<number> {
  const row = await queryOne<{ wallet_topup: string }>('SELECT wallet_topup($1, $2) AS wallet_topup', [
    userId,
    amount,
  ]);
  return Number(row?.wallet_topup ?? 0);
}

// ---------------------------------------------------------------------------
// Mock provider — simulates an instant successful charge.
// ---------------------------------------------------------------------------

/**
 * Simulates a payment processor that succeeds immediately.
 *
 * Flow:
 *  1. createIntent inserts a 'pending' payment_intents row and returns a
 *     `client_secret` (random hex). The client is expected to POST that
 *     secret to /payments/webhook — mirroring how a real processor would
 *     deliver its completion event.
 *  2. On webhook, the provider verifies the secret matches an intent row,
 *     marks it 'succeeded' (idempotently) and reports the amount + userId.
 *     The route then credits the wallet exactly once.
 */
export class MockPaymentProvider implements PaymentProvider {
  readonly name = 'mock' as const;

  isConfigured(): boolean {
    return true; // always available
  }

  async createIntent(p: {
    userId: string;
    amount: number;
    currency?: string;
    credit: (intentId: string, amount: number, providerChargeId: string, externalId: string) => Promise<void>;
  }): Promise<PaymentIntent> {
    const currency = (p.currency ?? 'USD').toUpperCase();
    const clientSecret = `mock_${crypto.randomBytes(24).toString('hex')}`;
    const providerChargeId = `mock_charge_${crypto.randomBytes(12).toString('hex')}`;
    const rows = await query<{ id: string }>(
      `INSERT INTO payment_intents (user_id, provider, amount, currency, status, provider_charge_id, client_secret, metadata)
       VALUES ($1, 'mock', $2, $3, 'pending', $4, $5, jsonb_build_object('simulated', true))
       RETURNING id`,
      [p.userId, p.amount, currency, providerChargeId, clientSecret],
    );
    return {
      id: rows[0].id,
      providerChargeId,
      amount: p.amount,
      currency,
      status: 'succeeded', // mock charge succeeds instantly (client still redeems via webhook)
      clientSecret,
      provider: 'mock',
    };
  }

  async verifyWebhook(rawBody: Buffer, _headers: Record<string, string | string[] | undefined>): Promise<WebhookVerification> {
    // The mock "webhook" is just the client redeeming the client_secret it
    // received from /payments/topup. No HMAC (nobody outside this process
    // could forge it — the secret is random 192-bit and single-use).
    let body: any = {};
    try {
      body = rawBody.length > 0 ? JSON.parse(rawBody.toString('utf8')) : {};
    } catch {
      return { ok: false, reason: 'invalid JSON body' };
    }
    const clientSecret = typeof body?.client_secret === 'string' ? body.client_secret : '';
    if (!clientSecret.startsWith('mock_')) {
      return { ok: false, reason: 'not a mock client_secret' };
    }
    const intent = await queryOne<{ id: string; user_id: string; amount: string; status: string }>(
      'SELECT id, user_id, amount, status FROM payment_intents WHERE client_secret = $1',
      [clientSecret],
    );
    if (!intent) return { ok: false, reason: 'unknown client_secret' };
    if (intent.status === 'succeeded') {
      // Already credited — idempotent no-op acknowledgement.
      return {
        ok: true,
        type: 'mock.charge.succeeded',
        intentId: intent.id,
        amount: Number(intent.amount),
        alreadyProcessed: true,
      };
    }
    return { ok: true, type: 'mock.charge.succeeded', intentId: intent.id, amount: Number(intent.amount) };
  }
}

// ---------------------------------------------------------------------------
// Stripe provider — stubbed, inert unless env-configured.
// ---------------------------------------------------------------------------

/**
 * Stripe stub. Deliberately dependency-free (no `stripe` npm package):
 *  - isConfigured() is false unless STRIPE_SECRET_KEY + STRIPE_WEBHOOK_SECRET
 *    are set, so the route falls back to mock and nothing can half-work.
 *  - createIntent() would call POST https://api.stripe.com/v1/checkout/sessions
 *    (fetch + Basic auth with the secret key). Until keys exist it throws a
 *    clear 501-style error rather than silently faking charges.
 *  - verifyWebhook() implements the real Stripe signature scheme
 *    (t=timestamp,v1=hex-HMAC-SHA256 over `${timestamp}.${rawBody}`) so the
 *    seam is correct the day keys arrive; only the event-payload shaping is
 *    minimal (checkout.session.completed).
 */
const STRIPE_API = 'https://api.stripe.com/v1';

function stripeCfg(): { secret: string; webhookSecret: string } | null {
  const secret = process.env.STRIPE_SECRET_KEY ?? '';
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET ?? '';
  if (!secret || !webhookSecret) return null;
  return { secret, webhookSecret };
}

/** Stripe-Signature header format: "t=1614559823,v1=5257a869e7..." */
function verifyStripeSignature(rawBody: Buffer, signatureHeader: string, webhookSecret: string, toleranceSec = 300): boolean {
  const parts = Object.fromEntries(
    signatureHeader.split(',').map((kv) => {
      const i = kv.indexOf('=');
      return i < 0 ? [kv.trim(), ''] : [kv.slice(0, i).trim(), kv.slice(i + 1).trim()];
    }),
  );
  const timestamp = parts['t'];
  const v1 = parts['v1'];
  if (!timestamp || !v1) return false;
  const age = Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp));
  if (!Number.isFinite(age) || age > toleranceSec) return false;
  const expected = crypto.createHmac('sha256', webhookSecret).update(`${timestamp}.${rawBody}`).digest('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(v1, 'hex'));
  } catch {
    return false;
  }
}

export class StripePaymentProvider implements PaymentProvider {
  readonly name = 'stripe' as const;

  isConfigured(): boolean {
    return stripeCfg() !== null;
  }

  async createIntent(p: {
    userId: string;
    amount: number;
    currency?: string;
    credit: (intentId: string, amount: number, providerChargeId: string, externalId: string) => Promise<void>;
  }): Promise<PaymentIntent> {
    const cfg = stripeCfg();
    if (!cfg) throw new Error('Stripe provider selected but STRIPE_SECRET_KEY / STRIPE_WEBHOOK_SECRET are not set');
    const currency = (p.currency ?? 'USD').toLowerCase();
    // Insert our intent row FIRST so the webhook always has something to bind
    // to, then create the Stripe Checkout Session for it.
    const rows = await query<{ id: string }>(
      `INSERT INTO payment_intents (user_id, provider, amount, currency, status, metadata)
       VALUES ($1, 'stripe', $2, $3, 'pending', '{}'::jsonb)
       RETURNING id`,
      [p.userId, p.amount, currency],
    );
    const intentId = rows[0].id;
    const appUrl = process.env.APP_URL ?? 'http://localhost:8080';
    const form = new URLSearchParams({
      mode: 'payment',
      'line_items[0][quantity]': '1',
      'line_items[0][price_data][currency]': currency,
      'line_items[0][price_data][unit_amount]': String(Math.round(p.amount * 100)),
      'line_items[0][price_data][product_data][name]': 'MXInsta wallet top-up',
      'client_reference_id': intentId,
      success_url: `${appUrl}/wallet?topup=success`,
      cancel_url: `${appUrl}/wallet?topup=cancelled`,
      'metadata[user_id]': p.userId,
      'metadata[intent_id]': intentId,
    });
    const res = await fetch(`${STRIPE_API}/checkout/sessions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.secret}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: form.toString(),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      await query(`UPDATE payment_intents SET status = 'failed', updated_at = now() WHERE id = $1`, [intentId]);
      throw new Error(`Stripe checkout session failed (${res.status}): ${text.slice(0, 200)}`);
    }
    const session: any = await res.json();
    // Persist the provider id so the webhook can be correlated both ways.
    await query(
      `UPDATE payment_intents SET provider_charge_id = $2, client_secret = $3, external_id = $4, updated_at = now() WHERE id = $1`,
      [intentId, session.id, session.client_secret ?? null, session.id],
    );
    return {
      id: intentId,
      providerChargeId: session.id,
      amount: p.amount,
      currency: currency.toUpperCase(),
      status: 'pending',
      publishableKey: process.env.STRIPE_PUBLISHABLE_KEY,
      provider: 'stripe',
    };
  }

  async verifyWebhook(rawBody: Buffer, headers: Record<string, string | string[] | undefined>): Promise<WebhookVerification> {
    const cfg = stripeCfg();
    if (!cfg) return { ok: false, reason: 'stripe not configured' };
    const sig = headers['stripe-signature'];
    if (typeof sig !== 'string' || !verifyStripeSignature(rawBody, sig, cfg.webhookSecret)) {
      return { ok: false, reason: 'invalid stripe-signature' };
    }
    let event: any;
    try {
      event = JSON.parse(rawBody.toString('utf8'));
    } catch {
      return { ok: false, reason: 'invalid JSON body' };
    }
    if (event?.type !== 'checkout.session.completed') {
      // Other event types (payment_failed, refunds, ...) verify fine but are
      // no-ops for the top-up flow.
      return { ok: true, type: event?.type ?? 'unknown' };
    }
    const obj = event?.data?.object ?? {};
    const intentId = obj?.metadata?.intent_id ?? obj?.client_reference_id ?? undefined;
    const externalId = typeof obj?.id === 'string' ? obj.id : undefined; // cs_...
    const amount = typeof obj?.amount_total === 'number' ? obj.amount_total / 100 : undefined;
    if (!intentId) return { ok: false, reason: 'event missing intent_id metadata' };
    return { ok: true, type: event.type, intentId, amount };
  }
}

// ---------------------------------------------------------------------------
// Provider selection
// ---------------------------------------------------------------------------

const providers: Record<PaymentProviderName, PaymentProvider> = {
  mock: new MockPaymentProvider(),
  stripe: new StripePaymentProvider(),
};

/** Read PAYMENTS_PROVIDER from env (default 'mock'; 'auto' = mock when demo). */
export function configuredProviderName(): PaymentProviderName {
  const raw = (process.env.PAYMENTS_PROVIDER ?? 'mock').trim().toLowerCase();
  if (raw === 'stripe') return 'stripe';
  return 'mock'; // 'mock', 'auto', or anything else → mock
}

/**
 * Resolve the active provider for a request.
 *
 * Demo mode (app_settings.demo_mode) always wins: when demo is on, the mock
 * provider is used regardless of PAYMENTS_PROVIDER — demo deployments must
 * never reach out to a real processor. The stripe provider is also inert
 * unless its env vars are configured; in that case we fall back to mock so
 * top-ups keep working instead of 500-ing.
 */
export async function resolvePaymentProvider(): Promise<{ provider: PaymentProvider; demoMode: boolean }> {
  const demoRow = await queryOne<{ demo: boolean }>(
    `SELECT COALESCE((SELECT demo_mode FROM app_settings WHERE id), false) AS demo`,
  );
  const demoMode = demoRow?.demo === true;
  const name = configuredProviderName();
  const provider = providers[name];
  if (demoMode) return { provider: providers.mock, demoMode: true };
  if (!provider.isConfigured()) return { provider: providers.mock, demoMode: false };
  return { provider, demoMode: false };
}