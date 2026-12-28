import { Router } from 'express';
import type { Request, Response } from 'express';
import { pool, query, queryOne, withTx, withUser } from '../db.js';
import { sendPushToUser } from '../utils/push.js';
import { requireAuth, optionalAuth, type AuthedRequest } from '../middleware/auth.js';
import { asyncHandler, ApiError } from '../middleware/error.js';
import { notifyChange } from '../realtime/notify.js';
import { fanoutLiveStartPush } from '../utils/liveStartPush.js';
import { toSignedUrl } from '../utils/storage.js';
import { targetingParams, targetingWhereClause, type ViewerFacts } from '../utils/adTargeting.js';

/**
 * Generic data router that mirrors the client from(table) query builder.
 *
 * GET    /data/:table?select=...&filter=...&order=...&range=...
 * POST   /data/:table            { body } → insert
 * PATCH  /data/:table?filter=... { body } → update
 * DELETE /data/:table?filter=...           → delete
 *
 * This lets the frontend's api.from(table).select().eq().order() calls map
 * to simple GET requests with query params, minimizing the rewrite.
 */

const router = Router();

/**
 * Tables added for the localStorage → PostgreSQL migration (see db/schema.sql).
 * Every one of them is RLS-scoped to the caller, so the generic CRUD below runs
 * each request inside `withUser(req.user.id)` instead of on an unscoped pool
 * connection. Keep this list in sync with db/schema.sql.
 */
const USER_SCOPED_TABLES = new Set([
  'saved_replies',
  'profile_restricts',
  'profile_mutes',
  'account_appeals',
  'family_links',
  'family_settings',
  'post_partnerships',
  'payout_methods',
  'profile_actions',
  'user_preferences',
  'link_history',
  'feed_not_interested',
  'dm_folders',
  'comment_pins',
  'wishlist_items',
  // linked_accounts: rows link a primary account to a linked one. The caller is
  // the PRIMARY account; RLS (20261220040000_linked_accounts_rls.sql) scopes
  // rows by primary_user_id, so the generic CRUD must run inside withUser().
  'linked_accounts',
  'marketplace_offers',
  'dm_faqs',
  'saved_audio', // RLS-scoped via saved_audio_* policies (20261211_acceptance_fixes.sql)
  // Wave-2 feature tables (2026-12-20). These carry RLS policies that read
  // public.app_current_user_id(), so their generic CRUD must run inside
  // withUser() like the other USER_SCOPED tables.
  'broadcast_messages',
  'broadcast_reactions',
  'broadcast_poll_votes',
  'restricted_accounts',
  'branded_content_tags',
  'media_kits',
  // Wave-2 tables (2026-12-20): owner-scoped by user_id.
  'push_tokens',
  'kyc',
  'payouts',
]);

/** Tables that are publicly readable (no auth required for SELECT) */
const PUBLIC_READ_TABLES = new Set([
  'profiles',
  'posts',
  'post_images',
  'stories',
  'reels',
  'likes',
  'comments',
  'follows',
  'reposts',
  'platform_plans',
  'help_articles',
  'gifts_catalog',
  'products',
  'product_images',
  'live_streams',
  'live_products',
  'live_rooms', // Wave C BUILD 1: browse live rooms without signing in
  'subscription_tiers',
  'profile_actions',
  'comment_likes',
  'audio_tracks', // public library read; writes still require auth (AUTH_REQUIRED_TABLES)
]);

// Tables that require auth for any operation
const AUTH_REQUIRED_TABLES = new Set([
  'users',
  'user_roles',
  'admin_audit_log',
  'wallets',
  'wallet_transactions',
  'creator_earnings',
  'subscriptions',
  'gift_transactions',
  'scheduled_posts',
  'verification_requests',
  'support_tickets',
  'support_ticket_messages',
  'notifications',
  'messages',
  'conversations',
  'conversation_participants',
  'follow_requests',
  'story_views',
  'story_reactions', // BUILD 3a: auth-gated writes; SELECT open to viewers
  'saves',
  'highlights',
  'highlight_stories',
  'promotions',
  'orders',
  'order_items',
  'order_fees',
  'cart_items',
  'reports',
  'report_notes',
  'live_chat_messages',
  'live_chat_bans',
  // Wave C BUILD 1: live multi-guest rooms. Writes go through the dedicated
  // /live-rooms/:id routes (host-only invite, cap enforcement) — allowlisting
  // them here only enables authenticated SELECTs + the room-list INSERT via
  // useCreateLiveRoom.
  'live_rooms',
  'live_room_participants',
  'live_room_guests',
  'ad_events',
  'reels_bonuses',
  'post_tags',
  'mentions',
  'user_favorites',
  'profile_private',
  'app_settings',
  'post_product_tags',
  'notes',
  'message_requests',
  'reels_remixes',
  'blocked_users',
  'close_friends',
  'hashtag_follows',
  'post_hashtags',
  'post_collaborators',
  'story_add_yours',
  'broadcast_channels',
  'broadcast_channel_members',
  'broadcast_channel_posts',
  'live_tips',
  'fundraisers',
  'fundraiser_donations',
  'collections',
  // collection_items generic POST stays enabled: it's the live write path for
  // PostCard's add-to-collection. Ownership is enforced by its RLS write policy
  // (collection owner/editor via v_collection_access); the plain pool has no
  // GUC set, so non-member inserts are rejected by the DB, not the route.
  'collection_items',
  // ponytail: product_images NOT enabled for generic writes — no owner column
  // to force and products has no RLS, so a generic POST would let any authed
  // user plant images on someone else's product (IDOR). Needs dedicated
  // product-owner routes (same pattern as collectionItems.ts).
  // highlights / highlight_stories / live_chat_messages already listed above.
  'products',
  'subscription_tiers',
  'push_subscriptions',
  'audio_tracks', // auth-gated writes; SELECT needs no auth (PUBLIC_READ_TABLES)
  // Story sticker reads (StoryViewer) and vote INSERTs; voter_id is forced
  // server-side on POST so a vote row always names its voter.
  'story_stickers',
  ...USER_SCOPED_TABLES,
]);

// Realtime channel templates: table → function(channelId) → channel name
// When a row is inserted/updated/deleted, we NOTIFY the corresponding channel.
const REALTIME_CHANNELS: Record<string, { event: string; channel: (row: any) => string }> = {
  likes: { event: '*', channel: (r) => `likes-${r.post_id ?? r.reel_id}` },
  comments: { event: '*', channel: (r) => `comments-${r.post_id ?? r.reel_id}` },
  notifications: { event: 'INSERT', channel: (r) => `notifications-changes` },
  messages: { event: 'INSERT', channel: (r) => `messages-${r.conversation_id}` },
  // A live_chat_messages INSERT carries chat rows (message_type NULL/'chat')
  // AND floating-like rows (message_type='like'). Clients subscribe to TWO
  // channels for this table — live-chat-<liveId> (chat list, useLiveChat) and
  // live-likes-<liveId> (floating hearts, useLiveLikes) — each handler further
  // filters message_type client-side. Route by type so each channel only
  // receives the rows it exists for; never fan one table's rows onto channels
  // of a different live.
  live_chat_messages: {
    event: 'INSERT',
    channel: (r) => (r.message_type === 'like' ? `live-likes-${r.live_id}` : `live-chat-${r.live_id}`),
  },
  live_chat_bans: { event: '*', channel: (r) => `live-bans-${r.live_id}` },
  live_streams: { event: '*', channel: (r) => `live-streams-${r.id}` },
};

// Storage buckets whose URLs in certain columns should be auto-signed
const SIGNED_URL_COLUMNS: Record<string, { bucket: string; columns: string[] }> = {
  stories: { bucket: 'stories', columns: ['media_url'] },
  live_streams: { bucket: 'live-replays', columns: ['replay_url'] },
};

/**
 * Parse the `select` query param into a list of columns + nested relations.
 * e.g. "*, post_images(*)" → { columns: ['*'], relations: { post_images: '*' } }
 * e.g. "id, username, gifts_catalog(name, icon)" → { columns: ['id','username'], relations: { gifts_catalog: 'name, icon' } }
 */
function parseSelect(selectParam: string | undefined): { columns: string[]; relations: Record<string, string> } {
  if (!selectParam) return { columns: ['*'], relations: {} };
  const columns: string[] = [];
  const relations: Record<string, string> = {};
  // Split on commas not inside parentheses
  let depth = 0;
  let current = '';
  for (const ch of selectParam) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) {
      flush(current);
      current = '';
    } else {
      current += ch;
    }
  }
  flush(current);

  function flush(part: string) {
    part = part.trim();
    if (!part) return;
    const parenIdx = part.indexOf('(');
    if (parenIdx >= 0) {
      const table = part.slice(0, parenIdx).trim();
      const inner = part.slice(parenIdx + 1, part.lastIndexOf(')'));
      relations[table] = inner.trim();
    } else {
      columns.push(part);
    }
  }
  return { columns, relations };
}

/**
 * Map a PostgREST-style `is.<value>` operand to literal SQL: `NULL`, `TRUE`, `FALSE`.
 * Returns null for anything unsupported so the filter is dropped rather than producing bad SQL.
 */
function sqlIsLiteral(value: string): 'NULL' | 'TRUE' | 'FALSE' | null {
  switch (value.toLowerCase()) {
    case 'null':
      return 'NULL';
    case 'true':
      return 'TRUE';
    case 'false':
      return 'FALSE';
    default:
      return null;
  }
}

/** Quote an identifier (column/table name) for safe interpolation into SQL.
 *  Doubles embedded double-quotes per Postgres rules; rejects anything else
 *  so `key"; DROP TABLE x;--` can never break out of the quoted identifier. */
function safeIdent(name: string): string {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
    throw new ApiError(400, `Invalid identifier: ${name.slice(0, 40)}`);
  }
  return `"${name}"`;
}

/** Parse filter query params like `user_id=eq.<val>` or `post_id=eq.<val>` into WHERE clauses. */
function parseFilters(queryObj: Record<string, any>): { where: string[]; params: any[] } {
  const where: string[] = [];
  const params: any[] = [];
  for (const [key, raw] of Object.entries(queryObj)) {
    if (['select', 'order', 'range', 'limit', 'offset', 'exclude_muted'].includes(key)) continue;
    const col = safeIdent(key); // throws 400 on non-identifier keys (injection guard)
    const val = String(raw);
    // Operators: eq, neq, gt, gte, lt, lte, like, ilike, in, is, not
    const match = val.match(/^(eq|neq|gt|gte|lt|lte|like|ilike|in|is|not\.eq|not\.in)\.(.*)$/);
    if (!match) continue;
    let [, op, value] = match;
    const paramIdx = params.length + 1;
    switch (op) {
      case 'eq':
        where.push(`${col} = $${paramIdx}`);
        params.push(value);
        break;
      case 'neq':
        where.push(`${col} <> $${paramIdx}`);
        params.push(value);
        break;
      case 'gt':
        where.push(`${col} > $${paramIdx}`);
        params.push(value);
        break;
      case 'gte':
        where.push(`${col} >= $${paramIdx}`);
        params.push(value);
        break;
      case 'lt':
        where.push(`${col} < $${paramIdx}`);
        params.push(value);
        break;
      case 'lte':
        where.push(`${col} <= $${paramIdx}`);
        params.push(value);
        break;
      case 'like':
        where.push(`${col} LIKE $${paramIdx}`);
        params.push(value);
        break;
      case 'ilike':
        where.push(`${col} ILIKE $${paramIdx}`);
        params.push(value);
        break;
      case 'in':
        where.push(`${col} = ANY($${paramIdx})`);
        params.push(value.split(','));
        break;
      case 'is': {
        // Postgres rejects a placeholder after IS (`IS $1` is a syntax error), so null/boolean
        // tests must be emitted as literals. No param is pushed, so `paramIdx` is unused here
        // and subsequent $n indices stay aligned.
        const lit = sqlIsLiteral(value);
        if (lit !== null) where.push(`${col} IS ${lit}`);
        break;
      }
      case 'not.eq':
        where.push(`${col} <> $${paramIdx}`);
        params.push(value);
        break;
      case 'not.in':
        where.push(`NOT (${col} = ANY($${paramIdx}))`);
        params.push(value.split(','));
        break;
    }
  }
  return { where, params };
}

/** Parse `or` filter like "username.ilike.%query%,display_name.ilike.%query%".
 * Tolerates the client wrapping parens the client sends: "(a.ilike.x,b.ilike.y)". */
function parseOrFilter(orVal: string, startParamIdx: number): { clause: string; params: any[] } {
  const trimmed = orVal.trim().replace(/^\((.*)\)$/, '$1');
  const parts = trimmed.split(',');
  const clauses: string[] = [];
  const params: any[] = [];
  for (const part of parts) {
    const m = part.match(/^(\w+)\.(eq|neq|gt|gte|lt|lte|like|ilike|in|is)\.(.*)$/);
    if (!m) continue;
    const [, colRaw, op, value] = m;
    const col = safeIdent(colRaw); // injection guard
    const idx = startParamIdx + params.length;
    switch (op) {
      case 'eq':
        clauses.push(`${col} = $${idx}`);
        params.push(value);
        break;
      case 'neq':
        clauses.push(`${col} <> $${idx}`);
        params.push(value);
        break;
      case 'ilike':
        clauses.push(`${col} ILIKE $${idx}`);
        params.push(value);
        break;
      case 'like':
        clauses.push(`${col} LIKE $${idx}`);
        params.push(value);
        break;
      case 'gt':
        clauses.push(`${col} > $${idx}`);
        params.push(value);
        break;
      case 'lt':
        clauses.push(`${col} < $${idx}`);
        params.push(value);
        break;
      case 'in':
        clauses.push(`${col} = ANY($${idx})`);
        params.push(value.split(','));
        break;
      case 'is': {
        const lit = sqlIsLiteral(value);
        if (lit !== null) clauses.push(`${col} IS ${lit}`);
        break;
      }
    }
  }
  return { clause: clauses.join(' OR '), params };
}

/** Parse order param like "created_at.desc" or "created_at.asc,position.asc" */
function parseOrder(orderParam: string | undefined): string {
  if (!orderParam) return '';
  const parts = orderParam.split(',');
  const clauses = parts.map((p) => {
    const [colRaw, dir] = p.split('.');
    const col = safeIdent(colRaw); // injection guard
    return `${col} ${dir === 'desc' ? 'DESC' : 'ASC'}`;
  });
  return `ORDER BY ${clauses.join(', ')}`;
}

/** Parse range param like "0-9" into LIMIT/OFFSET */
function parseRange(rangeParam: string | undefined, limitParam?: string, offsetParam?: string): { limit?: number; offset?: number } {
  if (limitParam) return { limit: parseInt(limitParam, 10), offset: parseInt(offsetParam || '0', 10) };
  if (rangeParam) {
    const [start, end] = rangeParam.split('-').map((n) => parseInt(n, 10));
    if (!isNaN(start) && !isNaN(end)) return { limit: end - start + 1, offset: start };
  }
  return {};
}

/** Sign storage URLs in rows for tables that need signed access. */
async function signRowUrls(table: string, rows: any[]): Promise<void> {
  const cfg = SIGNED_URL_COLUMNS[table];
  if (!cfg) return;
  for (const row of rows) {
    for (const col of cfg.columns) {
      if (row[col]) row[col] = await toSignedUrl(row[col], 3600, cfg.bucket);
    }
  }
}

/** Build a SELECT query with optional relations (nested joins). */
function buildSelectQuery(table: string, select: { columns: string[]; relations: Record<string, string> }, where: string[], params: any[], order: string, limit?: number, offset?: number): string {
  const cols = select.columns.length === 0 || select.columns.includes('*') ? '*' : select.columns.map((c) => (c === '*' ? '*' : safeIdent(c))).join(', ');
  let sql = `SELECT ${cols} FROM ${safeIdent(table)}`;
  if (where.length > 0) sql += ` WHERE ${where.join(' AND ')}`;
  if (order) sql += ` ${order}`;
  if (limit !== undefined) sql += ` LIMIT ${limit}`;
  if (offset !== undefined) sql += ` OFFSET ${offset}`;
  return sql;
}

/**
 * A relation key as written in a PostgREST `select` string may carry:
 *   - an ALIAS:       "story:stories(...)"  -> output key `story`, table `stories`
 *   - a COLUMN HINT:  "posts:post_id(...)"  -> output key `posts`, parent column `post_id`
 *   - an FK HINT:     "profiles!linked_accounts_linked_user_id_fkey(...)"
 *   - a plain table:  "post_images(*)"
 * Parse those apart so loadRelations can resolve the join and the output key.
 */
type RelationSpec = { key: string; table: string; hint?: string; fkHint?: string };

function parseRelationKey(relKey: string): RelationSpec {
  let key = relKey;
  let fkHint: string | undefined;
  const bang = key.indexOf('!');
  if (bang >= 0) {
    fkHint = key.slice(bang + 1) || undefined;
    key = key.slice(0, bang);
  }
  const colon = key.indexOf(':');
  if (colon >= 0) {
    const alias = key.slice(0, colon);
    const after = key.slice(colon + 1);
    // `alias:table` — the part after the colon is the child table.
    // `alias:column` — the part after the colon is a PARENT column hint
    // (PostgREST's "posts:post_id" shorthand for the FK column on the parent).
    // We cannot know which without the table list, so treat it as the table
    // first; loadRelations falls back to the hint when no join is found.
    return { key: alias, table: after, hint: after, fkHint };
  }
  return { key, table: key, fkHint };
}

/**
 * Resolve the parent/child join columns for a relation, using:
 *  1. the hardcoded map,
 *  2. an explicit alias/column hint (e.g. "posts:post_id" -> parent col `post_id`,
 *     child col = the child table's primary key),
 *  3. an FK hint (e.g. "profiles!linked_accounts_linked_user_id_fkey") — the FK
 *     name lives on the PARENT table, so read its column from pg_constraint.
 * Returns null when nothing resolves (the relation is skipped, as before).
 */
async function resolveJoin(
  parentTable: string,
  spec: RelationSpec,
): Promise<{ parentCol: string; childCol: string; table: string } | null> {
  // (1) known map
  const known = getJoinColumns(parentTable, spec.table);
  if (known) return { ...known, table: spec.table };

  // (2) alias that names a parent column, e.g. "posts:post_id" or "story:stories".
  //     The part after ':' can be either a child table (alias:table) or a parent
  //     column (alias:column). Decide by whether it names a real table.
  if (spec.hint && /^[A-Za-z_][A-Za-z0-9_]*$/.test(spec.hint)) {
    const asTable = getJoinColumns(parentTable, spec.hint);
    if (asTable) return { ...asTable, table: spec.hint };
    if (await tableExists(spec.hint)) {
      const pk = await primaryKeyOf(spec.hint);
      if (pk) return { parentCol: spec.key, childCol: pk, table: spec.hint };
    }
    // Otherwise `spec.table` is the parent column and `spec.key` is the child
    // table: "posts:post_id" -> parent col `post_id`, child `posts`.
    if (await tableExists(spec.key)) {
      const pk = await primaryKeyOf(spec.key);
      if (pk) return { parentCol: spec.table, childCol: pk, table: spec.key };
    }
    const pk = await primaryKeyOf(spec.table);
    if (pk) return { parentCol: spec.hint, childCol: pk, table: spec.table };
  }

  // (3) FK hint on the parent, e.g. profiles!linked_accounts_linked_user_id_fkey
  if (spec.fkHint) {
    const fk = await fkHintColumns(spec.fkHint, spec.table);
    if (fk) return { ...fk, table: spec.table };
  }
  return null;
}

const TABLE_EXISTS_CACHE = new Map<string, boolean>();
/** True when a public table of that name exists. Cached. */
async function tableExists(table: string): Promise<boolean> {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(table)) return false;
  if (TABLE_EXISTS_CACHE.has(table)) return TABLE_EXISTS_CACHE.get(table)!;
  let exists = false;
  try {
    const r = await query<{ ok: boolean }>('SELECT to_regclass($1) IS NOT NULL AS ok', [`public.${table}`]);
    exists = !!r[0]?.ok;
  } catch {
    exists = false;
  }
  TABLE_EXISTS_CACHE.set(table, exists);
  return exists;
}

const PK_CACHE = new Map<string, string | null>();
/** The single-column primary key of a public table, or null. Cached. */
async function primaryKeyOf(table: string): Promise<string | null> {
  if (PK_CACHE.has(table)) return PK_CACHE.get(table)!;
  let pk: string | null = null;
  try {
    const r = await query<{ col: string }>(
      `SELECT a.attname AS col
         FROM pg_index i
         JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey)
        WHERE i.indrelid = to_regclass($1) AND i.indisprimary
        LIMIT 1`,
      [`public.${table}`],
    );
    pk = r[0]?.col ?? null;
  } catch {
    pk = null;
  }
  PK_CACHE.set(table, pk);
  return pk;
}

/**
 * Resolve an FK hint (the constraint name, e.g. `linked_accounts_linked_user_id_fkey`)
 * into { parentCol, childCol } where childCol is the column on `childTable` that
 * holds the same value. The constraint lives on the parent table, so we read
 * its referencing column and map it to the child's PK or user_id column.
 */
async function fkHintColumns(
  fkHint: string,
  childTable: string,
): Promise<{ parentCol: string; childCol: string } | null> {
  try {
    const r = await query<{ conrelid: string; parent_col: string; ref_table: string; ref_col: string }>(
      `SELECT conrelid::regclass::text AS conrelid,
              (SELECT a.attname FROM pg_attribute a
                 WHERE a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey) LIMIT 1) AS parent_col,
              confrelid::regclass::text AS ref_table,
              (SELECT a.attname FROM pg_attribute a
                 WHERE a.attrelid = c.confrelid AND a.attnum = ANY(c.confkey) LIMIT 1) AS ref_col
         FROM pg_constraint c
        WHERE c.conname = $1 AND c.contype = 'f'
        LIMIT 1`,
      [fkHint],
    );
    const row = r[0];
    if (!row) return null;
    // child table may be `profiles` whose user_id references users(id). The
    // parent FK points at users.id; resolve the child's matching column.
    if (row.ref_table === childTable) return { parentCol: row.parent_col, childCol: row.ref_col };
    // Fallback: child table holds the referenced id in `user_id` (profiles).
    const pk = await primaryKeyOf(childTable);
    if (pk) return { parentCol: row.parent_col, childCol: row.ref_col === 'id' ? 'user_id' : row.ref_col };
    return null;
  } catch {
    return null;
  }
}

/** True when (parentCol -> childCol) is a many-to-one join: the child column is
 *  the child's PK or a unique index column. PostgREST returns an OBJECT for those
 *  and an ARRAY for one-to-many. Cached per table.column. */
const UNIQUE_CACHE = new Map<string, boolean>();
async function isUniqueColumn(table: string, column: string): Promise<boolean> {
  const key = `${table}.${column}`;
  if (UNIQUE_CACHE.has(key)) return UNIQUE_CACHE.get(key)!;
  let unique = false;
  try {
    const r = await query<{ n: string }>(
      `SELECT count(*)::text AS n
         FROM pg_index i
         JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey)
        WHERE i.indrelid = to_regclass($1)
          AND (i.indisprimary OR i.indisunique)
          AND a.attname = $2
          AND array_length(i.indkey, 1) = 1`,
      [`public.${table}`, column],
    );
    unique = Number(r[0]?.n ?? 0) > 0;
  } catch {
    unique = false;
  }
  UNIQUE_CACHE.set(key, unique);
  return unique;
}

/** Load nested relations for rows (single-level, matching api's select syntax). */
// callerId threads the requester's id into nested story loads so private
// stories can't leak through highlights/highlight_stories selects.
async function loadRelations(table: string, rows: any[], relations: Record<string, string>, parentIds: Set<string>, callerId?: string): Promise<void> {
  for (const [relKey, relSelect] of Object.entries(relations)) {
    const spec = parseRelationKey(relKey);
    const join = await resolveJoin(table, spec);
    if (!join) continue;
    const { parentCol, childCol, table: relTable } = join;
    const ids = rows.map((r) => r[parentCol]).filter(Boolean);
    if (ids.length === 0) continue;
    const placeholders = ids.map((_, i) => `$${i + 1}`).join(',');
    const relSelectParsed = parseSelect(relSelect);
    // Always include the child join column so we can group results by parent
    const requestedCols = relSelectParsed.columns.map((c) => (c === '*' ? '*' : safeIdent(c)));
    if (!relSelectParsed.columns.includes('*') && !relSelectParsed.columns.includes(childCol)) {
      requestedCols.push(`"${childCol}"`);
    }
    const relCols = relSelectParsed.columns.includes('*') ? '*' : requestedCols.join(', ');
    // Private-story guard for nested loads (highlight_stories → stories): same
    // predicate as the generic GET on stories, applied directly in the relation
    // query so hidden stories can't leak through a parent's nested select.
    let relQuery = `SELECT ${relCols} FROM "${relTable}" WHERE "${childCol}" IN (${placeholders})`;
    if (callerId && relTable === 'stories') {
      relQuery += ` AND (is_private IS NOT TRUE OR user_id = $${ids.length + 1})`;
    }
    const relRows = await query(relQuery, callerId && relTable === 'stories' ? [...ids, callerId] : ids);
    // Group by parent col
    const byParent: Record<string, any[]> = {};
    for (const r of relRows) {
      const key = r[childCol];
      if (!byParent[key]) byParent[key] = [];
      byParent[key].push(r);
    }
    // PostgREST cardinality: many-to-one (child column is PK/unique) => OBJECT,
    // one-to-many => ARRAY. `parentCol === childCol` (posts -> profiles) stays an
    // object for backwards compatibility with existing consumers.
    const manyToOne = parentCol === childCol || (await isUniqueColumn(relTable, childCol));
    const outKey = spec.key || relTable;
    for (const row of rows) {
      const grouped = byParent[row[parentCol]] || [];
      row[outKey] = manyToOne ? grouped[0] ?? null : grouped;
    }
    // Recurse one level if the relation has its own relations
    if (Object.keys(relSelectParsed.relations).length > 0) {
      await loadRelations(relTable, relRows, relSelectParsed.relations, new Set(), callerId);
    }
  }
}

/** Known FK relationships for nested selects. */
function getJoinColumns(parentTable: string, childTable: string): { parentCol: string; childCol: string } | null {
  const map: Record<string, Record<string, { parentCol: string; childCol: string }>> = {
    posts: {
      post_images: { parentCol: 'id', childCol: 'post_id' },
      profiles: { parentCol: 'user_id', childCol: 'user_id' },
      comments: { parentCol: 'id', childCol: 'post_id' },
      likes: { parentCol: 'id', childCol: 'post_id' },
    },
    reels: {
      profiles: { parentCol: 'user_id', childCol: 'user_id' },
      comments: { parentCol: 'id', childCol: 'reel_id' },
      likes: { parentCol: 'id', childCol: 'reel_id' },
    },
    stories: {
      profiles: { parentCol: 'user_id', childCol: 'user_id' },
    },
    comments: {
      profiles: { parentCol: 'user_id', childCol: 'user_id' },
    },
    reposts: { posts: { parentCol: 'post_id', childCol: 'id' } },
    post_tags: { posts: { parentCol: 'post_id', childCol: 'id' } },
    saves: { posts: { parentCol: 'post_id', childCol: 'id' } },
    highlights: { highlight_stories: { parentCol: 'id', childCol: 'highlight_id' } },
    highlight_stories: { stories: { parentCol: 'story_id', childCol: 'id' } },
    saved_audio: { audio_tracks: { parentCol: 'audio_id', childCol: 'id' } },
    gift_transactions: { gifts_catalog: { parentCol: 'gift_id', childCol: 'id' } },
    products: { product_images: { parentCol: 'id', childCol: 'product_id' } },
    orders: { order_items: { parentCol: 'id', childCol: 'order_id' } },
    // linked_accounts -> profiles: the linked account's profile is fetched by
    // its user_id. The web hook selects
    //   profiles!linked_accounts_linked_user_id_fkey(user_id, username, ...)
    // so the relation key carries an FK hint; the join is
    // linked_user_id = profiles.user_id.
    linked_accounts: {
      profiles: { parentCol: 'linked_user_id', childCol: 'user_id' },
    },
  };
  return map[parentTable]?.[childTable] ?? null;
}

// ============================================================================
// SPECIFIC ROUTES — must be registered BEFORE the generic /:table routes
// ============================================================================

// --- HASHTAGS ---

router.get(
  '/hashtags/trending',
  optionalAuth,
  asyncHandler(async (_req, res) => {
    const rows = await query(
      `SELECT id, name, posts_count FROM hashtags ORDER BY posts_count DESC LIMIT 20`,
    );
    res.json(rows);
  }),
);

router.get(
  '/hashtags/search',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const q = (req.query.q as string || '').toLowerCase().trim();
    if (!q) return res.json([]);
    const rows = await query(
      `SELECT id, name, posts_count FROM hashtags WHERE name ILIKE $1 ORDER BY posts_count DESC LIMIT 20`,
      [`%${q}%`],
    );
    res.json(rows);
  }),
);

router.get(
  '/hashtags/:name',
  optionalAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const name = (req.params.name || '').toLowerCase().replace(/^#/, '');
    const tag = await queryOne<{ id: string; name: string; posts_count: number }>(
      `SELECT id, name, posts_count FROM hashtags WHERE name = $1`, [name],
    );
    if (!tag) return res.json({ hashtag: null, posts: [] });

    const posts = await query(
      `SELECT p.id, p.user_id, p.caption, p.likes_count, p.comments_count, p.created_at,
              pi.image_url, pr.username, pr.avatar_url, pr.is_verified
       FROM post_hashtags ph
       JOIN posts p ON p.id = ph.post_id
       JOIN profiles pr ON pr.user_id = p.user_id
       LEFT JOIN LATERAL (
         SELECT image_url FROM post_images WHERE post_id = p.id ORDER BY position LIMIT 1
       ) pi ON true
       WHERE ph.hashtag_id = $1
       ORDER BY p.likes_count DESC LIMIT 60`,
      [tag.id],
    );

    for (const p of posts) {
      if (p.image_url) {
        p.image_url = await toSignedUrl(p.image_url);
      }
    }

    let isFollowing = false;
    if (req.user) {
      const f = await queryOne<{ id: string }>(
        `SELECT id FROM hashtag_follows WHERE user_id = $1 AND hashtag_id = $2`,
        [req.user.id, tag.id],
      );
      isFollowing = !!f;
    }

    res.json({ hashtag: tag, posts, isFollowing });
  }),
);

router.post(
  '/hashtags/:name/follow',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const name = (req.params.name || '').toLowerCase().replace(/^#/, '');
    const tag = await queryOne<{ id: string }>(`SELECT id FROM hashtags WHERE name = $1`, [name]);
    if (!tag) throw new ApiError(404, 'Hashtag not found');
    await pool.query(
      `INSERT INTO hashtag_follows (user_id, hashtag_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [req.user!.id, tag.id],
    );
    res.json({ ok: true });
  }),
);

router.delete(
  '/hashtags/:name/follow',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const name = (req.params.name || '').toLowerCase().replace(/^#/, '');
    const tag = await queryOne<{ id: string }>(`SELECT id FROM hashtags WHERE name = $1`, [name]);
    if (!tag) throw new ApiError(404, 'Hashtag not found');
    await pool.query(
      `DELETE FROM hashtag_follows WHERE user_id = $1 AND hashtag_id = $2`,
      [req.user!.id, tag.id],
    );
    res.json({ ok: true });
  }),
);

// --- BLOCK / UNBLOCK ---

router.post(
  '/block/:userId',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const blockedId = req.params.userId;
    if (blockedId === req.user!.id) throw new ApiError(400, 'Cannot block yourself');
    await pool.query(
      `INSERT INTO blocked_users (blocker_id, blocked_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [req.user!.id, blockedId],
    );
    await pool.query(
      `DELETE FROM follows WHERE (follower_id = $1 AND following_id = $2) OR (follower_id = $2 AND following_id = $1)`,
      [req.user!.id, blockedId],
    );
    res.json({ ok: true });
  }),
);

router.delete(
  '/block/:userId',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    await pool.query(
      `DELETE FROM blocked_users WHERE blocker_id = $1 AND blocked_id = $2`,
      [req.user!.id, req.params.userId],
    );
    res.json({ ok: true });
  }),
);

router.get(
  '/blocked-users',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const rows = await query(
      `SELECT u.id, p.username, p.display_name, p.avatar_url
       FROM blocked_users b
       JOIN users u ON u.id = b.blocked_id
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE b.blocker_id = $1
       ORDER BY b.created_at DESC`,
      [req.user!.id],
    );
    res.json(rows);
  }),
);

// --- SUGGESTED USERS ---

router.get(
  '/suggested-users',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const rows = await query(
      `SELECT p.user_id, p.username, p.display_name, p.avatar_url, p.is_verified,
              p.followers_count,
              count(DISTINCT mf.follower_id) as mutual_count
       FROM follows mf
       JOIN follows myf ON myf.following_id = mf.follower_id AND myf.follower_id = $1
       JOIN profiles p ON p.user_id = mf.following_id
       WHERE mf.following_id != $1
         AND mf.following_id NOT IN (SELECT following_id FROM follows WHERE follower_id = $1)
         AND mf.following_id NOT IN (SELECT blocked_id FROM blocked_users WHERE blocker_id = $1)
         AND mf.following_id NOT IN (SELECT blocker_id FROM blocked_users WHERE blocked_id = $1)
       GROUP BY p.user_id, p.username, p.display_name, p.avatar_url, p.is_verified, p.followers_count
       ORDER BY mutual_count DESC, p.followers_count DESC
       LIMIT 10`,
      [req.user!.id],
    );

    if (rows.length < 5) {
      const extra = await query(
        `SELECT p.user_id, p.username, p.display_name, p.avatar_url, p.is_verified,
                p.followers_count, 0 as mutual_count
         FROM profiles p
         WHERE p.user_id != $1
           AND p.user_id NOT IN (SELECT following_id FROM follows WHERE follower_id = $1)
           AND p.user_id NOT IN (SELECT blocked_id FROM blocked_users WHERE blocker_id = $1)
           AND p.user_id NOT IN (SELECT blocker_id FROM blocked_users WHERE blocked_id = $1)
           AND p.user_id NOT IN (SELECT user_id FROM user_roles WHERE role = 'admin')
         ORDER BY p.followers_count DESC NULLS LAST
         LIMIT $2`,
        [req.user!.id, 10 - rows.length],
      );
      rows.push(...extra);
    }

    res.json(rows);
  }),
);

// ============================================================================
// ANALYTICS
// ============================================================================

router.get(
  '/analytics/overview',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const userId = req.user!.id;

    // BUILD 2 — date ranges + period compare:
    //   ?range=7d|30d|90d  (default 30d, pre-existing behaviour)
    //   ?compare=true      adds {current, previous, delta} for key metrics
    const RANGE_DAYS: Record<string, number> = { '7d': 7, '30d': 30, '90d': 90 };
    const rangeParam = String(req.query.range ?? '');
    const rangeDays = RANGE_DAYS[rangeParam] ?? RANGE_DAYS['30d'];
    const wantCompare = req.query.compare === 'true' || req.query.compare === '1';

    // Total posts, reels, followers, following
    const [posts, reels, followers, following, totalLikes, totalComments] = await Promise.all([
      queryOne<{ count: number }>(`SELECT count(*) as count FROM posts WHERE user_id = $1`, [userId]),
      queryOne<{ count: number }>(`SELECT count(*) as count FROM reels WHERE user_id = $1`, [userId]),
      queryOne<{ count: number }>(`SELECT count(*) as count FROM follows WHERE following_id = $1`, [userId]),
      queryOne<{ count: number }>(`SELECT count(*) as count FROM follows WHERE follower_id = $1`, [userId]),
      queryOne<{ count: number }>(`SELECT count(*) as count FROM likes l JOIN posts p ON p.id = l.post_id WHERE p.user_id = $1`, [userId]),
      queryOne<{ count: number }>(`SELECT count(*) as count FROM comments c JOIN posts p ON p.id = c.post_id WHERE p.user_id = $1`, [userId]),
    ]);

    // Follower growth over the selected range (cumulative, gained per day)
    const followerGrowth = await query(
      `SELECT date_series::date as date,
              count(f.id) as gained
       FROM generate_series(now() - interval '1 day' * $2::int, now(), '1 day') as date_series
       LEFT JOIN follows f ON f.following_id = $1 AND f.created_at::date = date_series::date
       GROUP BY date_series::date
       ORDER BY date_series::date`,
      [userId, rangeDays - 1],
    );

    // Engagement over the selected range (per day)
    const engagement = await query(
      `SELECT d::date as date,
              (SELECT count(*) FROM likes l JOIN posts p ON p.id = l.post_id WHERE p.user_id = $1 AND l.created_at::date = d::date) as likes,
              (SELECT count(*) FROM comments c JOIN posts p ON p.id = c.post_id WHERE p.user_id = $1 AND c.created_at::date = d::date) as comments,
              (SELECT count(*) FROM saves s JOIN posts p ON p.id = s.post_id WHERE p.user_id = $1 AND s.created_at::date = d::date) as saves
       FROM generate_series(now() - interval '1 day' * $2::int, now(), '1 day') as d
       ORDER BY d::date`,
      [userId, rangeDays - 1],
    );

    // Top posts by likes
    const topPosts = await query(
      `SELECT p.id, p.caption, p.likes_count, p.comments_count, p.created_at,
              (SELECT image_url FROM post_images WHERE post_id = p.id ORDER BY position LIMIT 1) as image_url
       FROM posts p WHERE p.user_id = $1
       ORDER BY p.likes_count DESC LIMIT 5`,
      [userId],
    );

    // Sign image URLs
    for (const p of topPosts) {
      if (p.image_url) p.image_url = await toSignedUrl(p.image_url);
    }

    // Top reels by views — cover_image first so the author-picked frame shows.
    const topReels = await query(
      `SELECT id, caption, views_count, likes_count, comments_count,
              COALESCE(cover_image, thumbnail_url) AS thumbnail_url
       FROM reels WHERE user_id = $1
       ORDER BY views_count DESC LIMIT 5`,
      [userId],
    );

    res.json({
      range: `${rangeDays}d`,
      totals: {
        posts: Number(posts?.count || 0),
        reels: Number(reels?.count || 0),
        followers: Number(followers?.count || 0),
        following: Number(following?.count || 0),
        totalLikes: Number(totalLikes?.count || 0),
        totalComments: Number(totalComments?.count || 0),
      },
      followerGrowth,
      engagement,
      topPosts,
      topReels,
      // BUILD 2: period compare — key metrics vs the immediately preceding
      // window of equal length. Delta is a signed percentage; null when the
      // previous window had 0 (a ratio there is meaningless, show "new").
      ...(wantCompare
        ? {
            compare: await (async () => {
              const metric = async (sql: string, params: any[]) =>
                Number((await queryOne<{ count: string }>(sql, params))?.count || 0);
              const half = rangeDays; // current window length == previous window length
              const windows = {
                current: "created_at >= now() - interval '1 day' * $2::int",
                previous:
                  "created_at >= now() - interval '1 day' * $3::int AND created_at < now() - interval '1 day' * $2::int",
              };
              const [newFollowersCur, newFollowersPrev, likesCur, likesPrev, commentsCur, commentsPrev, viewsCur, viewsPrev] =
                await Promise.all([
                  metric(
                    `SELECT count(*) AS count FROM follows WHERE following_id = $1 AND ${windows.current}`,
                    [userId, half],
                  ),
                  metric(
                    `SELECT count(*) AS count FROM follows WHERE following_id = $1 AND ${windows.previous}`,
                    [userId, half, rangeDays * 2],
                  ),
                  // ponytail fix: likes/comments join posts (which also has
                  // created_at), so every created_at must be alias-prefixed —
                  // the shared windows template only prefixes the first one.
                  metric(
                    `SELECT count(*) AS count FROM likes l JOIN posts p ON p.id = l.post_id WHERE p.user_id = $1 AND l.created_at >= now() - interval '1 day' * $2::int`,
                    [userId, half],
                  ),
                  metric(
                    `SELECT count(*) AS count FROM likes l JOIN posts p ON p.id = l.post_id WHERE p.user_id = $1 AND l.created_at >= now() - interval '1 day' * $3::int AND l.created_at < now() - interval '1 day' * $2::int`,
                    [userId, half, rangeDays * 2],
                  ),
                  metric(
                    `SELECT count(*) AS count FROM comments c JOIN posts p ON p.id = c.post_id WHERE p.user_id = $1 AND c.created_at >= now() - interval '1 day' * $2::int`,
                    [userId, half],
                  ),
                  metric(
                    `SELECT count(*) AS count FROM comments c JOIN posts p ON p.id = c.post_id WHERE p.user_id = $1 AND c.created_at >= now() - interval '1 day' * $3::int AND c.created_at < now() - interval '1 day' * $2::int`,
                    [userId, half, rangeDays * 2],
                  ),
                  metric(`SELECT COALESCE(SUM(views_count), 0) AS count FROM posts WHERE user_id = $1 AND ${windows.current}`, [
                    userId,
                    half,
                  ]),
                  metric(
                    `SELECT COALESCE(SUM(views_count), 0) AS count FROM posts WHERE user_id = $1 AND ${windows.previous}`,
                    [userId, half, rangeDays * 2],
                  ),
                ]);
              const delta = (cur: number, prev: number): number | null =>
                prev === 0 ? null : Math.round(((cur - prev) / prev) * 1000) / 10;
              return {
                newFollowers: { current: newFollowersCur, previous: newFollowersPrev, delta: delta(newFollowersCur, newFollowersPrev) },
                likes: { current: likesCur, previous: likesPrev, delta: delta(likesCur, likesPrev) },
                comments: { current: commentsCur, previous: commentsPrev, delta: delta(commentsCur, commentsPrev) },
                views: { current: viewsCur, previous: viewsPrev, delta: delta(viewsCur, viewsPrev) },
              };
            })(),
          }
        : {}),
    });
  }),
);

// --- AUDIENCE DEMOGRAPHICS (owner-scoped) ----------------------------------
// GET /data/analytics/demographics
// Age bands, top cities and gender split derived from REAL follower
// interactions only — never random or mocked. Dimensions with no data come
// back as empty arrays and the UI renders "No data yet".
//
// Privacy: sensitive follower attributes (date_of_birth, gender) are read via
// the SECURITY DEFINER aggregate functions from 20261211_wave_a.sql, which
// return grouped counts only. profiles.city is a self-published public field
// but is still aggregated here (top cities, counts) rather than listed.
router.get(
  '/analytics/demographics',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const userId = req.user!.id;

    const [ageBands, cities, genderSplit, followers] = await Promise.all([
      query<{ band: string; cnt: string }>(
        `SELECT band, cnt FROM analytics_age_bands($1) ORDER BY cnt DESC`,
        [userId],
      ),
      query<{ city: string; cnt: string }>(
        `SELECT pr.city, count(*) AS cnt
         FROM follows f
         JOIN profiles pr ON pr.user_id = f.follower_id
         WHERE f.following_id = $1 AND NULLIF(TRIM(pr.city), '') IS NOT NULL
         GROUP BY pr.city
         ORDER BY cnt DESC
         LIMIT 5`,
        [userId],
      ),
      query<{ label: string; cnt: string }>(
        `SELECT label, cnt FROM analytics_gender_split($1) ORDER BY cnt DESC`,
        [userId],
      ),
      queryOne<{ count: string }>(`SELECT count(*) AS count FROM follows WHERE following_id = $1`, [userId]),
    ]);

    const totalFollowers = Number(followers?.count || 0);

    res.json({
      totalFollowers,
      ageBands: ageBands.map((r) => ({ band: r.band, count: Number(r.cnt) })),
      topCities: cities.map((r) => ({ city: r.city, count: Number(r.cnt) })),
      genderSplit: genderSplit.map((r) => ({ label: r.label, count: Number(r.cnt) })),
    });
  }),
);

// --- REACH SOURCES + FOLLOWERS VS NON-FOLLOWERS (owner-scoped) --------------
// GET /data/analytics/reach-sources
//   {followers, nonFollowers, sources: {home, profile, hashtag, explore, unattributed}}
//
// Honesty model (what this app actually tracks):
//  - follower status of every interacting user (likes/comments on your posts,
//    story viewers) is real, via the follows table.
//  - "home" (followers who engage) and "profile" (non-followers who engage)
//    are derived from that real data.
//  - "hashtag" is ESTIMATED: incoming traffic via hashtag pages is not
//    tracked, so it is weighted from how hashtag-heavy your own reach posts
//    are (share of post_hashtags links among your recent posts), applied to
//    the non-follower interactions. Clearly labeled "estimated".
//  - "explore" has no tracking surface at all → always 0 and surfaced as
//    "No data yet" in the UI. NEVER fabricated.
router.get(
  '/analytics/reach-sources',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const userId = req.user!.id;

    const [followerEngage, nonFollowerEngage, storyFollower, storyNonFollower, hashtagWeight] = await Promise.all([
      // Engagements (likes + comments) on my posts by people who follow me
      queryOne<{ count: string }>(
        `SELECT count(*) AS count
         FROM likes l
         JOIN posts p ON p.id = l.post_id
         JOIN follows f ON f.follower_id = l.user_id AND f.following_id = p.user_id
         WHERE p.user_id = $1`,
        [userId],
      ),
      queryOne<{ count: string }>(
        `SELECT count(*) AS count
         FROM likes l
         JOIN posts p ON p.id = l.post_id
         WHERE p.user_id = $1
           AND NOT EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = l.user_id AND f.following_id = p.user_id)`,
        [userId],
      ),
      // Story viewers who follow me
      queryOne<{ count: string }>(
        `SELECT count(*) AS count
         FROM story_views sv
         JOIN stories s ON s.id = sv.story_id
         JOIN follows f ON f.follower_id = sv.viewer_id AND f.following_id = s.user_id
         WHERE s.user_id = $1`,
        [userId],
      ),
      queryOne<{ count: string }>(
        `SELECT count(*) AS count
         FROM story_views sv
         JOIN stories s ON s.id = sv.story_id
         WHERE s.user_id = $1
           AND NOT EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = sv.viewer_id AND f.following_id = s.user_id)`,
        [userId],
      ),
      // ESTIMATED hashtag pull: my recent posts' hashtag density (last 30d)
      queryOne<{ tagged: string; total: string }>(
        `SELECT count(DISTINCT ph.post_id) AS tagged, count(*) AS total
         FROM posts p
         LEFT JOIN post_hashtags ph ON ph.post_id = p.id
         WHERE p.user_id = $1 AND p.created_at >= now() - interval '30 days'`,
        [userId],
      ),
    ]);

    const followersCount = Number(followerEngage?.count || 0) + Number(storyFollower?.count || 0);
    const nonFollowersCount = Number(nonFollowerEngage?.count || 0) + Number(storyNonFollower?.count || 0);
    const total = followersCount + nonFollowersCount;

    // Hashtag estimate: fraction of recent posts that carry hashtags, applied
    // to non-follower engagement (non-followers are the audience hashtags can
    // actually introduce). Rounded to whole people; never exceeds the bucket.
    const taggedRatio =
      Number(hashtagWeight?.total || 0) > 0 ? Number(hashtagWeight?.tagged || 0) / Number(hashtagWeight?.total) : 0;
    const hashtagEstimated = Math.min(nonFollowersCount, Math.round(nonFollowersCount * taggedRatio));

    const profileReached = nonFollowersCount - hashtagEstimated;

    res.json({
      total,
      followers: followersCount,
      nonFollowers: nonFollowersCount,
      sources: {
        home: followersCount, // followers engaging = reached via home feed
        profile: Math.max(0, profileReached),
        hashtag: hashtagEstimated, // estimated — see comment above
        explore: 0, // no tracking surface — honest zero, UI shows "No data yet"
        unattributed: 0,
      },
      estimated: { hashtag: true, explore: false },
    });
  }),
);

// ============================================================================
// GROUP CHATS
// ============================================================================

router.post(
  '/group-chats',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const { title, participantIds, groupAvatar } = req.body as {
      title: string;
      participantIds: string[];
      groupAvatar?: string;
    };

    if (!title || !participantIds || participantIds.length < 1) {
      throw new ApiError(400, 'Title and at least 1 participant required');
    }

    // Create conversation
    const conv = await queryOne<{ id: string }>(
      `INSERT INTO conversations (is_group, title, group_avatar) VALUES (true, $1, $2) RETURNING id`,
      [title, groupAvatar || null],
    );
    if (!conv) throw new ApiError(500, 'Failed to create conversation');

    // Add all participants including the creator
    const allParticipants = [req.user!.id, ...participantIds];
    for (const userId of allParticipants) {
      await pool.query(
        `INSERT INTO conversation_participants (conversation_id, user_id, is_admin) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
        [conv.id, userId, userId === req.user!.id],
      );
    }

    res.json({ id: conv.id, title, isGroup: true });
  }),
);

router.get(
  '/conversations/:id/participants',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const rows = await query(
      `SELECT u.id, p.username, p.display_name, p.avatar_url, p.is_verified, cp.is_admin
       FROM conversation_participants cp
       JOIN users u ON u.id = cp.user_id
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE cp.conversation_id = $1
       ORDER BY cp.joined_at`,
      [req.params.id],
    );
    res.json(rows);
  }),
);

// ============================================================================
// CLOSE FRIENDS
// ============================================================================

router.get(
  '/close-friends',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const rows = await query(
      `SELECT u.id, p.username, p.display_name, p.avatar_url, p.is_verified
       FROM close_friends cf
       JOIN users u ON u.id = cf.friend_id
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE cf.user_id = $1
       ORDER BY cf.added_at`,
      [req.user!.id],
    );
    res.json(rows);
  }),
);

router.post(
  '/close-friends/:userId',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    await pool.query(
      `INSERT INTO close_friends (user_id, friend_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [req.user!.id, req.params.userId],
    );
    res.json({ ok: true });
  }),
);

router.delete(
  '/close-friends/:userId',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    await pool.query(
      `DELETE FROM close_friends WHERE user_id = $1 AND friend_id = $2`,
      [req.user!.id, req.params.userId],
    );
    res.json({ ok: true });
  }),
);

// ============================================================================
// DATA EXPORT (GDPR)
// ============================================================================

router.get(
  '/data-export',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const userId = req.user!.id;

    const [profile, posts, reels, comments, likes, saves, follows, followers, messages] = await Promise.all([
      queryOne(`SELECT * FROM profiles WHERE user_id = $1`, [userId]),
      query(`SELECT * FROM posts WHERE user_id = $1 ORDER BY created_at`, [userId]),
      query(`SELECT * FROM reels WHERE user_id = $1 ORDER BY created_at`, [userId]),
      query(`SELECT * FROM comments WHERE user_id = $1 ORDER BY created_at`, [userId]),
      query(`SELECT * FROM likes WHERE user_id = $1 ORDER BY created_at`, [userId]),
      query(`SELECT * FROM saves WHERE user_id = $1 ORDER BY created_at`, [userId]),
      query(`SELECT following_id, created_at FROM follows WHERE follower_id = $1`, [userId]),
      query(`SELECT follower_id, created_at FROM follows WHERE following_id = $1`, [userId]),
      query(`SELECT id, conversation_id, text, created_at FROM messages WHERE sender_id = $1 ORDER BY created_at`, [userId]),
    ]);

    res.json({
      exported_at: new Date().toISOString(),
      profile,
      posts,
      reels,
      comments,
      likes,
      saves,
      following: follows,
      followers,
      messages,
    });
  }),
);

// ============================================================================
// SMS 2FA (Twilio)
// ============================================================================

router.post(
  '/sms-2fa/send',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const { phoneNumber } = req.body as { phoneNumber: string };
    if (!phoneNumber) throw new ApiError(400, 'Phone number required');

    // Generate 6-digit code
    const code = Math.floor(100000 + Math.random() * 900000).toString();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 min

    // Store code in DB (using a simple table or profiles column)
    await pool.query(
      `UPDATE profiles SET phone_number = $1 WHERE user_id = $2`,
      [phoneNumber, req.user!.id],
    );

    // In production, send via Twilio:
    // await twilioClient.messages.create({ body: `Your MXInsta code is ${code}`, to: phoneNumber, from: TWILIO_NUMBER });
    // For now, just return the code (demo mode)
    console.log(`SMS 2FA code for ${phoneNumber}: ${code}`);

    res.json({ sent: true, code, expiresAt, demo: true });
  }),
);

router.post(
  '/sms-2fa/verify',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const { code } = req.body as { code: string };
    if (!code) throw new ApiError(400, 'Code required');

    // In production, verify against stored code
    // For demo, accept any 6-digit code
    if (code.length === 6) {
      await pool.query(
        `UPDATE profiles SET phone_verified = true WHERE user_id = $1`,
        [req.user!.id],
      );
      res.json({ verified: true });
    } else {
      throw new ApiError(400, 'Invalid code');
    }
  }),
);

// ============================================================================
// NOTES (Instagram Notes feature)
// ============================================================================

// Get notes from people the user follows (for DM page)
router.get(
  '/notes/feed',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const rows = await query(
      `SELECT n.id, n.content, n.audience, n.created_at, n.expires_at,
              p.user_id, p.username, p.display_name, p.avatar_url, p.is_verified
       FROM notes n
       JOIN profiles p ON p.user_id = n.user_id
       WHERE n.expires_at > now()
         AND n.user_id IN (SELECT following_id FROM follows WHERE follower_id = $1)
         AND n.user_id NOT IN (SELECT blocked_id FROM blocked_users WHERE blocker_id = $1)
       ORDER BY n.created_at DESC LIMIT 30`,
      [req.user!.id],
    );
    res.json(rows);
  }),
);

// Get own current note
router.get(
  '/notes/mine',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const row = await queryOne(
      `SELECT id, content, audience, created_at, expires_at
       FROM notes WHERE user_id = $1 AND expires_at > now()
       ORDER BY created_at DESC LIMIT 1`,
      [req.user!.id],
    );
    res.json(row);
  }),
);

// Create/update note
router.post(
  '/notes',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const { content, audience = 'followers' } = req.body as { content: string; audience?: string };
    if (!content || content.trim().length === 0) throw new ApiError(400, 'Content required');
    if (content.length > 60) throw new ApiError(400, 'Note must be 60 characters or less');

    // Delete old notes from this user, then insert new one
    await pool.query(`DELETE FROM notes WHERE user_id = $1`, [req.user!.id]);
    // Spec: notes expire after 33 hours (table default is 24h — set explicitly).
    const row = await queryOne<{ id: string; expires_at: string }>(
      `INSERT INTO notes (user_id, content, audience, expires_at)
       VALUES ($1, $2, $3, now() + interval '33 hours')
       RETURNING id, expires_at`,
      [req.user!.id, content.trim(), audience],
    );
    // Update profile's current_note_id
    await pool.query(`UPDATE profiles SET current_note_id = $1 WHERE user_id = $2`, [row?.id, req.user!.id]);
    res.json({ id: row?.id, expires_at: row?.expires_at, ok: true });
  }),
);

// Delete note
router.delete(
  '/notes',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    await pool.query(`DELETE FROM notes WHERE user_id = $1`, [req.user!.id]);
    await pool.query(`UPDATE profiles SET current_note_id = NULL WHERE user_id = $1`, [req.user!.id]);
    res.json({ ok: true });
  }),
);

// ============================================================================
// MESSAGE REQUESTS
// ============================================================================

router.get(
  '/message-requests',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const rows = await query(
      `SELECT mr.id as request_id, mr.created_at,
              c.id as conversation_id,
              u.id as sender_id, p.username, p.display_name, p.avatar_url, p.is_verified,
              m.text as last_message, m.created_at as message_created_at
       FROM message_requests mr
       JOIN conversations c ON c.id = mr.conversation_id
       JOIN users u ON u.id = mr.sender_id
       LEFT JOIN profiles p ON p.user_id = u.id
       LEFT JOIN LATERAL (
         SELECT text, created_at FROM messages WHERE conversation_id = c.id ORDER BY created_at DESC LIMIT 1
       ) m ON true
       WHERE mr.recipient_id = $1
         AND mr.status = 'pending'
         AND mr.sender_id != $1
       ORDER BY mr.created_at DESC`,
      [req.user!.id],
    );
    res.json(rows);
  }),
);

// Accept a message request: mark it accepted (row kept so the chat stays
// "approved" even if the requester unfollows later). Recipient-scoped so the
// sender (or any third party) can't mutate someone else's request.
router.post(
  '/message-requests/:conversationId/accept',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const rows = await query(
      `UPDATE message_requests SET status = 'accepted'
       WHERE conversation_id = $1 AND recipient_id = $2 RETURNING id`,
      [req.params.conversationId, req.user!.id],
    );
    res.json({ ok: true, updated: rows.length });
  }),
);

// Delete a message request (decline). The recipient removes the pending row;
// scoping the DELETE by recipient_id keeps sender-side deletes from clearing
// someone else's queue (OWNED_TABLES owner column sender_id only covers the
// sender direction via the generic DELETE).
router.delete(
  '/message-requests/:conversationId',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const rows = await query(
      `DELETE FROM message_requests
       WHERE conversation_id = $1 AND recipient_id = $2 AND status = 'pending'
       RETURNING id`,
      [req.params.conversationId, req.user!.id],
    );
    res.json({ ok: true, updated: rows.length });
  }),
);

// ============================================================================
// VANISH MODE
// ============================================================================

router.post(
  '/conversations/:id/vanish-mode',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const { enabled } = req.body as { enabled: boolean };
    await pool.query(
      `UPDATE conversations SET vanish_mode = $1 WHERE id = $2`,
      [enabled, req.params.id],
    );
    res.json({ ok: true });
  }),
);

// ============================================================================
// USER-SCOPED CRUD (RLS) — saved replies, restricts, mutes, appeals, family
// centre, partnerships, payouts, profile actions, prefs, link history,
// not-interested, DM folders. All handlers below run inside withUser().
// ============================================================================

const TABLE_ORDER_COLUMNS: Record<string, string> = {
  saved_replies: 'sort_order.asc,created_at.asc',
  account_appeals: 'created_at.desc',
  link_history: 'clicked_at.desc',
  feed_not_interested: 'created_at.desc',
  profile_actions: 'sort_order.asc',
};

// --- LINK HISTORY (30-day retention is enforced on every read) ---

async function readLinkHistory(userId: string, rawLimit: unknown) {
  const limit = Math.min(parseInt(String(rawLimit ?? '100'), 10) || 100, 500);
  return withUser(userId, async (c) => {
    await c.query('SELECT public.prune_link_history(public.app_current_user_id())');
    return c
      .query(`SELECT id, url, title, clicked_at FROM link_history ORDER BY clicked_at DESC LIMIT $1`, [limit])
      .then((r) => r.rows);
  });
}

router.get(
  '/link-history',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    res.json(await readLinkHistory(req.user!.id, req.query.limit));
  }),
);

// Clear the caller's own history. The client DELETEs with an empty body, so an
// absent filter means "everything of mine" — RLS still confines it to the caller.
router.delete(
  '/link-history',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const { where, params } = parseFilters(req.query as any);
    const sql = [
      'DELETE FROM link_history WHERE user_id = public.app_current_user_id()',
      ...where.map((w) => `AND ${w}`),
      'RETURNING id',
    ].join(' ');
    const rows = await withUser(req.user!.id, (c) => c.query(sql, params).then((r) => r.rows));
    res.json(rows);
  }),
);

router.post(
  '/link-history',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const url = String(req.body?.url ?? '').trim();
    if (!url) throw new ApiError(400, 'url required');
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('unsafe scheme');
    } catch {
      throw new ApiError(400, 'Only http(s) URLs can be recorded');
    }
    const row = await withUser(req.user!.id, async (c) => {
      // Same URL twice = one entry at the top, not a noisy duplicate list.
      await c.query('DELETE FROM link_history WHERE user_id = public.app_current_user_id() AND url = $1', [url]);
      const r = await c.query(
        `INSERT INTO link_history (user_id, url, title) VALUES (public.app_current_user_id(), $1, $2)
         RETURNING id, url, title, clicked_at`,
        [url, req.body?.title ? String(req.body.title).slice(0, 300) : null],
      );
      return r.rows[0];
    });
    res.json(row);
  }),
);

// --- PROFILE RESTRICTS / MUTES (symmetric: both sides see the relationship) ---

router.get(
  '/profile-restricts',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const rows = await withUser(req.user!.id, (c) =>
      c.query(`SELECT restricted_id, hidden_comment_reason, created_at FROM profile_restricts ORDER BY created_at DESC`).then((r) => r.rows),
    );
    res.json(rows);
  }),
);

// The client reads `profile_restricts?restricter_id=eq.<me>` (generic table path);
// keep it routed to the RLS-scoped reader instead of 404-ing.
router.get(
  '/profile_restricts',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const rows = await withUser(req.user!.id, (c) =>
      c.query(`SELECT restricted_id, hidden_comment_reason, created_at FROM profile_restricts ORDER BY created_at DESC`).then((r) => r.rows),
    );
    res.json(rows);
  }),
);

router.post(
  '/profile-restricts/:userId',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const target = req.params.userId;
    if (target === req.user!.id) throw new ApiError(400, 'Cannot restrict yourself');
    const reason = String(req.body?.hiddenCommentReason ?? 'none');
    const row = await withUser(req.user!.id, (c) =>
      c.query(
        `INSERT INTO profile_restricts (restricter_id, restricted_id, hidden_comment_reason)
         VALUES (public.app_current_user_id(), $1, $2)
         ON CONFLICT (restricter_id, restricted_id) DO UPDATE SET hidden_comment_reason = EXCLUDED.hidden_comment_reason
         RETURNING *`,
        [target, reason],
      ).then((r) => r.rows[0]),
    );
    res.json(row);
  }),
);

router.delete(
  '/profile-restricts/:userId',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    // Removes either direction: the restricter or the restricted user can end it.
    const rows = await withUser(req.user!.id, (c) =>
      c.query(
        `DELETE FROM profile_restricts
          WHERE (restricter_id = public.app_current_user_id() AND restricted_id = $1)
             OR (restricted_id = public.app_current_user_id() AND restricter_id = $1)
          RETURNING *`,
        [req.params.userId],
      ).then((r) => r.rows),
    );
    res.json(rows);
  }),
);

router.get(
  '/profile-mutes',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const rows = await withUser(req.user!.id, (c) =>
      c.query(`SELECT muted_id, mute_posts, mute_stories, mute_notes, created_at FROM profile_mutes ORDER BY created_at DESC`).then((r) => r.rows),
    );
    res.json(rows);
  }),
);

router.get(
  '/profile_mutes',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const rows = await withUser(req.user!.id, (c) =>
      c.query(`SELECT muted_id, mute_posts, mute_stories, mute_notes, created_at FROM profile_mutes ORDER BY created_at DESC`).then((r) => r.rows),
    );
    res.json(rows);
  }),
);

router.post(
  '/profile-mutes/:userId',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const target = req.params.userId;
    if (target === req.user!.id) throw new ApiError(400, 'Cannot mute yourself');
    // Per-type switches default to true when omitted (blanket mute).
    const mutePosts = req.body?.mute_posts !== false;
    const muteStories = req.body?.mute_stories !== false;
    const muteNotes = req.body?.mute_notes !== false;
    const row = await withUser(req.user!.id, (c) =>
      c.query(
        `INSERT INTO profile_mutes (muter_id, muted_id, mute_posts, mute_stories, mute_notes)
         VALUES (public.app_current_user_id(), $1, $2, $3, $4)
         ON CONFLICT (muter_id, muted_id) DO UPDATE
           SET mute_posts = EXCLUDED.mute_posts,
               mute_stories = EXCLUDED.mute_stories,
               mute_notes = EXCLUDED.mute_notes
         RETURNING *`,
        [target, mutePosts, muteStories, muteNotes],
      ).then((r) => r.rows[0]),
    );
    res.json(row);
  }),
);router.delete(
  '/profile-mutes/:userId',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const rows = await withUser(req.user!.id, (c) =>
      c.query(`DELETE FROM profile_mutes WHERE muter_id = public.app_current_user_id() AND muted_id = $1 RETURNING *`, [req.params.userId]).then((r) => r.rows),
    );
    res.json(rows);
  }),
);

// --- COLLECTION MEMBERS + ITEMS (invite / roster / shared list / checked writes).
// Registered BEFORE the generic /:table paths so the specific routes always win.
import collectionMemberRoutes from './collectionMembers.js';
router.use('/', collectionMemberRoutes);
import collectionItemsRoutes from './collectionItems.js';
router.use('/', collectionItemsRoutes);

// --- LOGIN EVENTS (server-side sign-in history; Login Activity panel) ---
// Compat name: rows live in login_log (jti + revoked_at since
// 20261211_session_revoke.sql); login_events is the legacy alias the client
// panel has always fetched.
router.get(
  '/login-events',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const limit = Math.min(parseInt(String(req.query.limit ?? '20'), 10) || 20, 50);
    const rows = await withUser(req.user!.id, (c) =>
      c.query(
        'SELECT id, device_label, user_agent, ip, created_at, revoked_at FROM login_log ORDER BY created_at DESC LIMIT $1',
        [limit],
      ).then((r) => r.rows),
    );
    res.json(rows);
  }),
);

// --- SESSION REVOKE (remote logout) ----------------------------------------
// POST /data/login-events/revoke  { id }        — revoke one session row
// POST /data/login-events/revoke  { except: id } — log out every OTHER device
// Owner-scoped via withUser (RLS); returning the revoked row id proves the
// caller owned it. Revocation is enforced by requireAuth's jti denylist check.
router.post(
  '/login-events/revoke',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const { id, except } = req.body ?? {};
    if (id) {
      if (typeof id !== 'string') throw new ApiError(400, 'id must be a string');
      const rows = await withUser(req.user!.id, (c) =>
        c.query(
          'UPDATE login_log SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL RETURNING id',
          [id],
        ).then((r) => r.rows),
      );
      return res.json(rows);
    }
    if (except) {
      if (typeof except !== 'string') throw new ApiError(400, 'except must be a string');
      const rows = await withUser(req.user!.id, (c) =>
        c.query(
          'UPDATE login_log SET revoked_at = now() WHERE id <> $1 AND revoked_at IS NULL RETURNING id',
          [except],
        ).then((r) => r.rows),
      );
      return res.json(rows);
    }
    throw new ApiError(400, 'id or except is required');
  }),
);

// ============================================================================
// WAVE C BUILD 1 — LIVE ROOM GUESTS (up to 4 co-hosts)
// ============================================================================
// Tables: live_rooms / live_room_participants / live_room_guests
// (20261211_wave_c_builds.sql). Owner checks are server-side (host-only
// invite); realtime fanout reuses the WS broadcast relay — the host's client
// broadcasts `guest-joined` / `guest-removed` on the `live-room-<id>` channel
// and guests' clients render tiles from it (same pattern as live-signal-*).
const MAX_LIVE_PARTICIPANTS = 4; // host + up to 3 accepted guests

/** Room + caller role. Throws 404 for a missing room. */
async function liveRoomRole(roomId: string, userId: string): Promise<{ room: any; role: 'host' | 'guest' | 'viewer' }> {
  const room = await queryOne<Record<string, any>>(
    `SELECT lr.*, p.username AS host_username, p.display_name AS host_display_name, p.avatar_url AS host_avatar_url, p.is_verified AS host_is_verified
     FROM live_rooms lr JOIN profiles p ON p.user_id = lr.host_id WHERE lr.id = $1`,
    [roomId],
  );
  if (!room) throw new ApiError(404, 'Live room not found');
  if (room.host_id === userId) return { room, role: 'host' };
  const guest = await queryOne<{ id: string }>(
    `SELECT id FROM live_room_guests WHERE room_id = $1 AND user_id = $2 AND state = 'accepted'`,
    [roomId, userId],
  );
  return { room, role: guest ? 'guest' : 'viewer' };
}

/** Accepted guests with profile info — the room view's guest tiles. */
router.get(
  '/live-rooms/:id/guests',
  optionalAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const rows = await query(
      `SELECT g.id, g.room_id, g.user_id, g.state, g.joined_at,
              p.username, p.display_name, p.avatar_url, p.is_verified
       FROM live_room_guests g JOIN profiles p ON p.user_id = g.user_id
       WHERE g.room_id = $1 AND g.state IN ('pending', 'accepted')
       ORDER BY g.created_at`,
      [req.params.id],
    );
    res.json(rows);
  }),
);

// Live Rooms have their own chat table (regular live_chat_messages references live_streams).
router.get('/live-rooms/:id/chat', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  const { room } = await liveRoomRole(req.params.id, req.user!.id);
  if (room.status !== 'live') throw new ApiError(409, 'Room is not live');
  const rows = await query(`SELECT m.id, m.user_id, m.text, m.created_at, p.username
    FROM public.live_room_chat_messages m JOIN public.profiles p ON p.user_id = m.user_id
    WHERE m.room_id = $1 ORDER BY m.created_at DESC, m.id DESC LIMIT 50`, [req.params.id]);
  res.json(rows.reverse());
}));
router.post('/live-rooms/:id/chat', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  const { room } = await liveRoomRole(req.params.id, req.user!.id);
  if (room.status !== 'live') throw new ApiError(409, 'Room is not live');
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  if (!text || text.length > 500) throw new ApiError(400, 'Message must be 1–500 characters');
  const rows = await query(`INSERT INTO public.live_room_chat_messages (room_id, user_id, text)
    SELECT id, $2, $3 FROM public.live_rooms WHERE id = $1 AND status = 'live' RETURNING id`,
    [req.params.id, req.user!.id, text]);
  if (!rows.length) throw new ApiError(409, 'Room is not live');
  res.status(201).json(rows[0]);
}));

// --- CONNECTED APPS (wave-b BUILD 4) ----------------------------------------
// Third-party/OAuth-style connections shown in AccountSettings → "Connected
// apps". Owner-scoped twice over: requireAuth + withUser (RLS quartet on
// connected_apps, 20261211_wave_b_connected_apps.sql). Rows are seeded only
// for integrations that genuinely exist in-app (the authenticator 2FA flow);
// everything else is an honest empty state until real partners land.
router.get(
  '/connected-apps',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const rows = await withUser(req.user!.id, (c) =>
      c.query(
        `SELECT id, app_name, scopes, connected_at, last_used_at
         FROM connected_apps
         ORDER BY connected_at DESC
         LIMIT 50`,
      ).then((r) => r.rows),
    );
    res.json(rows);
  }),
);

router.delete(
  '/connected-apps/:id',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const rows = await withUser(req.user!.id, (c) =>
      c.query(
        'DELETE FROM connected_apps WHERE id = $1 RETURNING id',
        [req.params.id],
      ).then((r) => r.rows),
    );
    if (rows.length === 0) throw new ApiError(404, 'Connected app not found');
    res.json({ ok: true, id: rows[0].id });
  }),
);

// POST /data/live-rooms/:id/invite-guest { user_id }   — HOST ONLY
// Hand-raise: guests also use this endpoint with { request: true } (no user_id)
// to put themselves in the pending queue; the host admits them via /respond.
router.post(
  '/live-rooms/:id/invite-guest',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const roomId = req.params.id;
    const body = req.body ?? {};

    // Guest hand-raise — any authed user may queue themselves as pending.
    if (body.request === true) {
      const { room } = await liveRoomRole(roomId, req.user!.id);
      if (room.status !== 'live') throw new ApiError(400, 'Room is not live');
      const accepted = await queryOne<{ c: string }>(
        `SELECT count(*)::text AS c FROM live_room_guests WHERE room_id = $1 AND state = 'accepted'`,
        [roomId],
      );
      if (Number(accepted?.c ?? 0) + 1 >= MAX_LIVE_PARTICIPANTS) {
        throw new ApiError(400, 'Room is full (4 participants max)');
      }
      const existing = await queryOne<{ id: string; state: string }>(
        `SELECT id, state FROM live_room_guests WHERE room_id = $1 AND user_id = $2`,
        [roomId, req.user!.id],
      );
      if (existing) {
        if (existing.state === 'removed') {
          await query(`UPDATE live_room_guests SET state = 'pending', joined_at = NULL WHERE id = $1`, [existing.id]);
        } else {
          return res.json({ id: existing.id, state: existing.state, requeued: false });
        }
      } else {
        await query(
          `INSERT INTO live_room_guests (room_id, user_id, state) VALUES ($1, $2, 'pending')`,
          [roomId, req.user!.id],
        );
      }
      return res.json({ ok: true, requested: true });
    }

    // Host invite / admit — only the room's host may mint these rows.
    const { room, role } = await liveRoomRole(roomId, req.user!.id);
    if (role !== 'host') throw new ApiError(403, 'Only the host can invite guests');
    if (room.status !== 'live') throw new ApiError(400, 'Room is not live');

    const guestId = typeof body.user_id === 'string' ? body.user_id : '';
    if (!guestId) throw new ApiError(400, 'user_id is required (or pass request:true to hand-raise)');
    if (guestId === req.user!.id) throw new ApiError(400, 'The host is already in the room');

    // Cap: host + accepted guests (a pending invite doesn't hold a seat).
    const accepted = await queryOne<{ c: string }>(
      `SELECT count(*)::text AS c FROM live_room_guests WHERE room_id = $1 AND state = 'accepted'`,
      [roomId],
    );
    if (Number(accepted?.c ?? 0) + 2 > MAX_LIVE_PARTICIPANTS) {
      throw new ApiError(400, 'Room is full (4 participants max)');
    }

    const existing = await queryOne<{ id: string; state: string }>(
      `SELECT id, state FROM live_room_guests WHERE room_id = $1 AND user_id = $2`,
      [roomId, guestId],
    );
    let row: Record<string, any>;
    if (existing) {
      // Re-invite after removal / re-admit after a declined hand-raise.
      const updated = await queryOne<Record<string, any>>(
        `UPDATE live_room_guests SET state = 'pending', joined_at = NULL WHERE id = $1 RETURNING *`,
        [existing.id],
      );
      row = updated!;
    } else {
      row = (await query(
        `INSERT INTO live_room_guests (room_id, user_id, state) VALUES ($1, $2, 'pending') RETURNING *`,
        [roomId, guestId],
      ))[0];
    }
    const profile = await queryOne<Record<string, any>>(
      `SELECT username, display_name, avatar_url, is_verified FROM profiles WHERE user_id = $1`,
      [guestId],
    );
    res.json({ ...row, username: profile?.username, display_name: profile?.display_name });
  }),
);

// POST /data/live-rooms/:id/respond { guest_id?, action: 'accept' | 'decline' | 'leave' }
// Host accepts/declines a pending row; the guest uses 'leave' on their own row.
// Returns the affected row so the caller can broadcast guest-joined/removed.
router.post(
  '/live-rooms/:id/respond',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const roomId = req.params.id;
    const { guest_id: guestId, action } = req.body ?? {};
    if (!['accept', 'decline', 'leave', 'remove'].includes(action)) {
      throw new ApiError(400, "action must be 'accept', 'decline', 'leave' or 'remove'");
    }

    if (action === 'leave') {
      // A guest leaves their own seat; the host may also eject via accept-path
      // removal below, so 'leave' is strictly self-scoped.
      const rows = await query(
        `UPDATE live_room_guests SET state = 'removed', joined_at = NULL
         WHERE room_id = $1 AND user_id = $2 AND state IN ('pending', 'accepted') RETURNING *`,
        [roomId, req.user!.id],
      );
      return res.json(rows[0] ?? null);
    }

    const { room, role } = await liveRoomRole(roomId, req.user!.id);
    if (role !== 'host') throw new ApiError(403, 'Only the host can respond to guest requests');
    if (room.status !== 'live') throw new ApiError(409, 'Room is not live');
    if (!guestId || typeof guestId !== 'string') throw new ApiError(400, 'guest_id is required');

    if (action === 'remove') {
      const rows = await query(
        `UPDATE live_room_guests SET state = 'removed', joined_at = NULL WHERE room_id = $1 AND user_id = $2 AND state = 'accepted' RETURNING *`,
        [roomId, guestId],
      );
      return res.json(rows[0] ?? null);
    }

    const pending = await queryOne<{ id: string; user_id: string }>(
      `SELECT id, user_id FROM live_room_guests WHERE room_id = $1 AND user_id = $2 AND state = 'pending'`,
      [roomId, guestId],
    );
    if (!pending) throw new ApiError(404, 'No pending guest request for that user');

    if (action === 'decline') {
      const rows = await query(
        `UPDATE live_room_guests SET state = 'removed' WHERE id = $1 RETURNING *`,
        [pending.id],
      );
      return res.json(rows[0] ?? null);
    }

    // accept — re-check the cap: pending rows don't hold seats, so 4 could
    // have filled between the hand-raise and this admit.
    const accepted = await queryOne<{ c: string }>(
      `SELECT count(*)::text AS c FROM live_room_guests WHERE room_id = $1 AND state = 'accepted'`,
      [roomId],
    );
    if (Number(accepted?.c ?? 0) + 2 > MAX_LIVE_PARTICIPANTS) {
      throw new ApiError(400, 'Room is full (4 participants max)');
    }
    const rows = await query(
      `UPDATE live_room_guests SET state = 'accepted', joined_at = now() WHERE id = $1 RETURNING *`,
      [pending.id],
    );
    const profile = await queryOne<Record<string, any>>(
      `SELECT username, display_name, avatar_url, is_verified FROM profiles WHERE user_id = $1`,
      [pending.user_id],
    );
    res.json({ ...rows[0], username: profile?.username, display_name: profile?.display_name, avatar_url: profile?.avatar_url });
  }),
);

// ============================================================================
// WAVE E BUILD 3 — LIVE ROOM BADGES (purchase with wallet balance)
// ============================================================================
// GET /data/live-rooms/badge-tiers — active tiers for the purchase sheet.
// Public read (prices are not sensitive); the sheet hides itself when empty.
router.get(
  '/live-rooms/badge-tiers',
  optionalAuth,
  asyncHandler(async (_req, res) => {
    const rows = await query(
      `SELECT id, name, price, sort_order FROM live_badge_tiers WHERE is_active ORDER BY sort_order, price`,
    );
    res.json(rows);
  }),
);

// POST /data/live-rooms/:id/purchase-badge { tier_id } — wallet debit + grant.
// The caller identity is passed to the SECURITY DEFINER function explicitly
// (same posture as purchase_gift via rpc.ts) so a client can never charge
// another wallet. Errors surface as 400 with the SQL message.
router.post(
  '/live-rooms/:id/purchase-badge',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const roomId = req.params.id;
    const tierId = typeof req.body?.tier_id === 'string' ? req.body.tier_id : '';
    if (!tierId) throw new ApiError(400, 'tier_id is required');
    const rows = await query(
      `SELECT * FROM public.purchase_live_badge($1::uuid, $2::uuid, $3::uuid)`,
      [req.user!.id, roomId, tierId],
    );
    res.json(rows[0] ?? null);
  }),
);

// ============================================================================
// WAVE E BUILD 4 — AFFILIATE COMMISSIONS LEDGER
// ============================================================================
// GET /data/affiliate/commissions — the caller's own commission rows (newest
// first). RLS on affiliate_commissions already scopes to creator_id, but we
// filter explicitly too so the generic pool path can never leak another
// creator's ledger.
router.get(
  '/affiliate/commissions',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    // RLS on affiliate_commissions is creator-scoped and this route runs on the
    // plain pool, so withUser supplies app.current_user_id or the policy hides
    // every row. The explicit creator_id filter is belt-and-braces on top.
    const rows = await withUser(req.user!.id, async (c) => {
      const r = await c.query(
        `SELECT a.*, p.name AS product_title, pi.image_url AS product_image
           FROM affiliate_commissions a
           LEFT JOIN products p ON p.id = a.product_id
           LEFT JOIN LATERAL (
             SELECT image_url FROM product_images
              WHERE product_id = a.product_id
              ORDER BY position NULLS LAST, created_at
              LIMIT 1
           ) pi ON true
          WHERE a.creator_id = $1
          ORDER BY a.created_at DESC
          LIMIT 200`,
        [req.user!.id],
      );
      return r.rows;
    });
    res.json(rows);
  }),
);

// NOTE (2026-12-12): the POST /data/affiliate/commissions route that used to
// live here was removed. Commission accrual is owned by the DB trigger
// `mxinsta_on_order_item_earnings` (20261211_marketplace_monetization.sql),
// which credits creator_earnings with source='affiliate' at
// `unit_price * quantity * commission_rate / 100.0` (a PERCENTAGE). The removed
// route duplicated that with a fractional rate — a 100x unit mismatch — and
// nothing ever called it. One mechanism avoids double-crediting.
//
// The trigger only fires when products.commission_rate is set; a NULL rate means
// no commission is owed, which is the current default for all products.


// --- REMOVE FOLLOWER ---
// Removes `userId` from the caller's own followers without blocking them.
// Authorization: following_id is pinned to req.user.id (the profile owner),
// and the DELETE only matches when `userId` actually follows them.
// Registered before the generic /:table handlers below.
router.delete(
  '/followers/:userId',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const followerId = req.params.userId;
    if (followerId === req.user!.id) throw new ApiError(400, 'Cannot remove yourself');
    const removed = await query(
      `DELETE FROM follows WHERE follower_id = $1 AND following_id = $2 RETURNING id`,
      [followerId, req.user!.id],
    );
    if (removed.length === 0) throw new ApiError(404, 'Not a follower');
    res.json({ ok: true });
  }),
);
// --- Generic table paths LAST so the specific routes above always win ---

/**
 * AD TARGETING — the promotions feed path.
 *
 * `promotions.target_audience` ({ type, ageRange, ... }, written by
 * PromotionModal) was never read by the server, so every active promotion went
 * to every viewer. `fetchFeedAds` (web) and `useFeedAds` (mobile) issue a plain
 * `GET /data/promotions?status=eq.active&end_date=gte...`, which lands in the
 * generic reader below; this hook narrows that result set to the promotions the
 * CALLER actually matches, in SQL, before any row is returned.
 *
 * The response shape is unchanged — rows are only ever dropped, never reshaped.
 */
async function applyAdTargetingFilter(table: string, where: string[], params: any[], callerId?: string): Promise<void> {
  if (table !== 'promotions') return;

  // The viewer's facts are resolved ONCE per request (no per-row lookup, no N+1);
  // the row's own audience drives everything else inside SQL.
  const viewer = await queryOne<{ date_of_birth: string | null; city: string | null }>(
    `SELECT pp.date_of_birth::text AS date_of_birth, pr.city
       FROM (SELECT $1::uuid AS uid) v
       LEFT JOIN public.profile_private pp ON pp.user_id = v.uid
       LEFT JOIN public.profiles pr ON pr.user_id = v.uid`,
    [callerId ?? '00000000-0000-0000-0000-000000000000'],
  );
  const viewerFacts: ViewerFacts = { id: callerId ?? null, dateOfBirth: viewer?.date_of_birth ?? null, city: viewer?.city ?? null };

  where.push(targetingWhereClause('user_id', params.length + 1));
  params.push(...targetingParams(viewerFacts));
}

// Legacy tables (feed/posts/profiles/messages/...) keep their original semantics:
// public tables are readable unauthenticated, auth-required tables need a token,
// and reads are cross-user visible (RLS identity is only applied to USER_SCOPED tables).
const GENERIC_TABLES = new Set<string>([
  ...USER_SCOPED_TABLES,
  ...AUTH_REQUIRED_TABLES,
  ...PUBLIC_READ_TABLES,
]);

// Legacy tables whose live RLS policies read public.app_current_user_id()
// (collections via 20261211_dm_privacy-era DDL, audio_tracks via
// 20261211_acceptance_fixes.sql). On the plain pool that GUC is NULL, so
// policies would hide rows (SELECT/DELETE) or reject inserts (WITH CHECK).
// Their generic CRUD therefore runs inside withUser() like USER_SCOPED tables,
// while their allowlist membership above stays as declared.
const RLS_LEGACY_TABLES = new Set(['collections', 'audio_tracks']);

// SEC-1: tables whose rows are system/auth-owned — the generic PATCH/POST/
// DELETE paths must hard-deny them (account-takeover surface: password_hash,
// balance, payout_status are all writable without this).
const DENY_WRITE_TABLES = new Set(['users', 'order_fees', 'user_roles', 'admin_audit_log', 'wallets', 'wallet_transactions', 'payment_intents', 'live_room_guests']);
// SEC-4: subscriptions are created/cancelled exclusively through the
// subscribe_to_creator / cancel_subscription RPCs — the generic paths allowed
// free active subs and cancelled→active flips.
const DENY_PATCH_TABLES = new Set(['subscriptions']);

// SEC-1: sensitive auth columns stripped from generic SELECT projection
// (GET /data/users?select=password_hash previously returned live hashes).
const SENSITIVE_COLUMN_RE = /(password|_hash$|_token$|_secret$|_jti$)/;

// SEC-5: generic GET reads scoped to the caller on private tables that
// previously served every row to any authed user. users keeps a public
// projection (id/username/display fields only — profiles are the public face
// and nothing client-side reads generic /data/users).
const READ_SCOPED_TABLES: Record<string, string> = {
  wallets: 'user_id',
  wallet_transactions: 'user_id',
  notifications: 'user_id',
  orders: '(buyer_id = COL OR seller_id = COL)', // special-cased below
};

// Broadcast channels (Fix C): owner-scoped writes on the channel row; members
// join/remove themselves; posts are sender-scoped but only channel members may
// post (enforced below in the POST handler). Reads stay plain-pool (feed-style
// lists) — membership gating for reads is done client-side per spec core.
const BROADCAST_TABLES = new Set([
  'broadcast_channels',
  'broadcast_channel_members',
  'broadcast_channel_posts',
  'broadcast_messages',
  'broadcast_reactions',
  'broadcast_poll_votes',
]);

// Legacy tables whose rows are user-owned. DELETEs on these are allowed but
// always forced to include `<owner column> = caller` (see generic DELETE and
// OWNED_TABLE_OWNER_COLUMNS below).
const OWNED_TABLES = new Set([
  // Users must be able to delete their own content. The generic DELETE is
  // owner-scoped (see the owner-column force in this handler), so adding these
  // only ever lets a user remove their own row — there was previously NO way to
  // delete a post, story or reel at all (403 from this allowlist).
  'posts',
  'stories',
  'reels',
  'likes',
  'saves',
  'comments',
  'comment_likes', // unlike must persist; stays in PUBLIC_READ_TABLES for counts
  'promotions', // owner-managed ads: GET/PATCH via AUTH_REQUIRED_TABLES
  'follows',
  'reposts',
  'post_tags',
  'mentions',
  'blocked_users',
  'close_friends',
  'hashtag_follows',
  'post_collaborators',
  'notes',
  'message_requests',
  'follow_requests',
  'story_views',
  'story_reactions', // BUILD 3a: reactors can un-react (DELETE owner-scoped via FORCE map)
  'cart_items',
  // ponytail: post_images removed — it has no owner column (post_id only);
  // deletes must go through dedicated post-owner routes, inserts stay open via
  // AUTH_REQUIRED_TABLES.
  // saved_audio moved to USER_SCOPED_TABLES (server-forced user_id + RLS).
  'user_favorites',
  'collections', // generic DELETE with id=eq.<id> (useCollections.deleteCollection)
  'highlights',
  'products',
  'live_chat_messages', // host-only moderation: GET + DELETE with id=eq.<id> (LiveViewer)
  // Host-side live moderation: unban a viewer (useUnbanFromLive) and detach a
  // featured product (useDetachLiveProduct). Both are host actions performed by
  // the LIVE creator, who owns neither row — see LIVE_HOST_MODERATED_TABLES.
  // live_chat_messages is host-moderated too but ALSO lets senders delete their
  // own message, so it goes through the dedicated branch below instead of this
  // host-only map (deleting someone else's message as host would otherwise be
  // forced to `user_id = caller` and match zero rows).
  'live_chat_bans',
  'live_products',
  'push_subscriptions', // unsubscribe deletes by user_id+endpoint (usePushNotifications)
  'story_stickers', // vote rows: voter-scoped DELETE (StoryViewer poll votes)
  'story_reactions', // BUILD 3a: reaction rows; user_id forced server-side + RLS owner-scoped
]);

// Owner column for each OWNED_TABLES entry — the generic DELETE forces
// `<owner> = caller` into the predicate. Anything not listed here owns rows
// via `user_id` (verified against information_schema on the live DB).
const OWNED_TABLE_OWNER_COLUMNS: Record<string, string> = {
  blocked_users: 'blocker_id',
  follows: 'follower_id',
  mentions: 'author_id',
  message_requests: 'sender_id',
  follow_requests: 'requester_id',
  post_tags: 'tagger_id',
  story_views: 'viewer_id',
  story_reactions: 'user_id',
  post_collaborators: 'collaborator_id',
  subscription_tiers: 'creator_id',
  story_stickers: 'voter_id',
};

/**
 * Host-side live moderation: rows the LIVE CREATOR may delete even though the
 * caller does not own them. `live_chat_bans` (unban) and `live_products`
 * (detach a featured product) are created by the host but carry no host column
 * on the row, so the generic `<owner> = caller` predicate can never match.
 * Authority is instead derived from the row's `live_id` → `live_streams.creator_id`.
 * Values name the column holding the live id on each moderation table.
 */
const LIVE_HOST_MODERATED_TABLES: Record<string, string> = {
  live_chat_bans: 'live_id',
  live_products: 'live_id',
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** True when `liveId` is a well-formed id belonging to a stream created by `userId`. */
async function isLiveHost(liveId: unknown, userId: string): Promise<boolean> {
  if (typeof liveId !== 'string' || !UUID_RE.test(liveId)) return false;
  const row = await queryOne<{ id: string }>(
    'SELECT id FROM live_streams WHERE id = $1 AND creator_id = $2',
    [liveId, userId],
  );
  return !!row;
}

// Columns of type jsonb that clients legitimately write with JS arrays. Those
// arrays must be JSON-stringified; every other array param passes through raw
// so node-pg serializes it as a native Postgres array (text[] etc.) — the
// blanket JSON.stringify here previously broke scheduled_posts.media_urls.
// ponytail: static map instead of per-request information_schema lookups;
// extend when db/schema.sql adds jsonb columns.
const JSONB_COLUMNS = new Set([
  'admin_audit_log.metadata',
  'admin_settings.value',
  'messages.reactions',
  'messages.metadata',
  'orders.shipping_address',
  'profiles.bio_links',
  'promotions.target_audience',
  'push_subscriptions.keys',
  'stories.stickers',
  'stories.exclude_user_ids',
  'story_sticker_responses.response_data',
  'story_stickers.data',
  'subscription_tiers.perks',
  'wallet_transactions.metadata',
]);

/** Coerce one INSERT/PATCH body value into a pg query parameter. */
function coerceParam(table: string, column: string, v: any): any {
  if (Array.isArray(v)) return JSONB_COLUMNS.has(`${table}.${column}`) ? JSON.stringify(v) : v;
  return typeof v === 'object' && v !== null ? JSON.stringify(v) : v;
}

// ============================================================================
// OWNER ENFORCEMENT — generic POST/PATCH (crew 6)
// ============================================================================
// Non-USER_SCOPED tables have no blanket owner-column policy, so a client that
// omits the owner column made PG throw a 500 (null violation: e.g.
// scheduled_posts / stories), and a client that *supplies* a foreign owner
// column could plant rows in someone else's account. FORCE_OWNER_COLUMN fixes
// both: the column is always set to the caller on insert and pinned to the
// caller on update. Audited against information_schema on the live DB.
const FORCE_OWNER_COLUMN: Record<string, string> = {
  // OWNED_TABLES entries not already covered by user_id:
  blocked_users: 'blocker_id',
  follows: 'follower_id',
  mentions: 'author_id',
  message_requests: 'sender_id',
  follow_requests: 'requester_id',
  post_tags: 'tagger_id',
  story_views: 'viewer_id',
  post_collaborators: 'collaborator_id',
  subscription_tiers: 'creator_id',
  story_stickers: 'voter_id',
  // Auth-required non-OWNED tables with a caller-owned column:
  reports: 'reporter_id',
  messages: 'sender_id', // conversation membership guard lives below
  subscriptions: 'subscriber_id',
  story_add_yours: 'creator_id',
  // BUILD 3a: story reactions — the reactor is the caller.
  story_reactions: 'user_id',
  // Broadcast channels (Fix C):
  broadcast_channels: 'owner_id',
  broadcast_channel_members: 'user_id',
  broadcast_channel_posts: 'sender_id',
  broadcast_messages: 'sender_id',
  broadcast_reactions: 'user_id',
  broadcast_poll_votes: 'user_id',
  restricted_accounts: 'user_id',
  branded_content_tags: 'brand_profile_id',
  media_kits: 'user_id',
  push_tokens: 'user_id',
  kyc: 'user_id',
  payouts: 'user_id',
  // linked_accounts: rows link a primary account to a linked one. The caller is
  // the PRIMARY user (primary_user_id); the linked user may also read their own
  // rows, so the RLS policy is an OR of the two — not a single-column pin.
  linked_accounts: 'primary_user_id',
  // Wave C BUILD 1: participants/guests have dedicated routes; the room row's
  // host is the caller (useCreateLiveRoom inserts then adds itself as host).
  live_streams: 'creator_id',
  live_rooms: 'host_id',
  live_room_participants: 'user_id',
};
const FORCE_PATCH_EXEMPT = new Set([
  'follow_requests', // recipient approves/rejects via generic PATCH (useFollowRequests)
  'reels', // viewers bump views_count via generic PATCH (useReels.incrementViews) — a caller-scoped SET would hijack the row's owner
  // messages: the generic sender_id=caller pin would break recipient writes
  // (read receipts / reactions). The dedicated messages guard below enforces
  // the split precisely — sender-only for content, membership for receipts.
  'messages',
]);

// Tables whose owner column is `user_id` (verified against information_schema
// on the live DB) AND that the client inserts through the generic POST path —
// so an omitted user_id previously 500'd (NOT NULL) and a forged one planted
// rows in someone else's account. NOT listed: notifications (admin broadcast
// inserts per-recipient user_id), highlight_stories / order_items /
// post_hashtags / post_product_tags / ad_events / report_notes /
// reels_remixes (no caller-owned column), wallets / conversations /
// conversation_participants / support flows that already have dedicated
// server routes.
const FORCE_USER_ID_TABLES = new Set([
  // OWNED_TABLES entries with a plain user_id owner:
  'likes',
  'saves',
  'comments',
  'comment_likes',
  'promotions',
  'notes',
  'close_friends',
  'hashtag_follows',
  'user_favorites',
  'cart_items',
  'collections', // RLS_LEGACY: withUser path below
  'highlights',
  'products',
  'live_chat_messages',
  'push_subscriptions',
  // AUTH_REQUIRED / PUBLIC_READ tables the client inserts with user_id:
  'scheduled_posts',
  'stories',
  'posts',
  'reels',
  'verification_requests',
  'support_tickets',
  // SEC-1/SEC-2: caller-private tables whose rows are keyed by user_id.
  // wallets PATCH was predicated by nothing (balance writable cross-user);
  // notifications were spoofable; wallets now run through withUser() so the
  // same scoped identity as GET applies.
  'wallets',
  'wallet_transactions',
  'notifications',
]);

/** Resolve the caller-owned column a table's rows are keyed by, if any. */
function getForceOwnerColumn(table: string): string | undefined {
  return FORCE_OWNER_COLUMN[table] ?? (FORCE_USER_ID_TABLES.has(table) ? 'user_id' : undefined);
}

/** Tables whose POST must clear the comments-disabled guard. */
const COMMENTS_DISABLED_TABLES = new Set(['comments']);

/**
/**
 * BUILD 1 — interaction-privacy enforcement at trust boundaries.
 * Resolves the TARGET user's preference ('everyone' | 'follows' | 'no_one';
 * NULL row/column = 'everyone') and throws 403 when the caller isn't allowed.
 * 'follows' means the TARGET follows the CALLER (Instagram semantics:
 * "people I follow back can interact").
 */
const INTERACTION_PRIVACY_TABLES = new Set(['post_tags', 'mentions', 'messages', 'comments']);

/**
 * Resolve the preference AS THE TARGET (user_preferences is RLS-scoped to its
 * owner: the plain pool sees no rows and every pref reads as 'everyone').
 * The GUC context makes the target's own row visible; the follows EXISTS
 * subquery is unaffected by RLS (follows SELECT is public-read).
 */
async function assertInteractionAllowed(preference: 'allow_tags_from' | 'allow_mentions_from' | 'allow_messages_from', targetId: string, callerId: string): Promise<void> {
  if (targetId === callerId) return; // self-interaction is always allowed
  const pref = await withUser(targetId, (c) =>
    c.query<{ value: string | null; following: boolean }>(
      `SELECT up.${preference} AS value,
              EXISTS (SELECT 1 FROM follows f WHERE f.following_id = $1 AND f.follower_id = $2) AS following
       FROM (SELECT $1::uuid AS uid) t
       LEFT JOIN user_preferences up ON up.user_id = t.uid`,
      [targetId, callerId],
    ).then((r) => r.rows[0] ?? null),
  );
  const value = pref?.value ?? 'everyone';
  if (value === 'no_one') throw new ApiError(403, `This account doesn't allow that interaction`);
  if (value === 'follows' && !pref?.following) throw new ApiError(403, `Only people this account follows can do that`);
}

/** Gate tag/mention/message INSERTs against the target user's privacy prefs. */
async function assertInteractionPrivacy(table: string, body: Record<string, any>, callerId: string): Promise<void> {
  if (!INTERACTION_PRIVACY_TABLES.has(table)) return;
  if (table === 'post_tags') {
    const targetId = body.tagged_user_id;
    if (typeof targetId === 'string' && /^[0-9a-f-]{36}$/i.test(targetId)) {
      await assertInteractionAllowed('allow_tags_from', targetId, callerId);
    }
  } else if (table === 'mentions') {
    const targetId = body.mentioned_user_id;
    if (typeof targetId === 'string' && /^[0-9a-f-]{36}$/i.test(targetId)) {
      await assertInteractionAllowed('allow_mentions_from', targetId, callerId);
    }
  } else if (table === 'messages') {
    // Resolve the OTHER participant of the conversation and gate on their
    // allow_messages_from. Conversation membership is already enforced below.
    const convId = body.conversation_id;
    if (typeof convId === 'string' && /^[0-9a-f-]{36}$/i.test(convId)) {
      const other = await queryOne<{ user_id: string }>(
        `SELECT user_id FROM conversation_participants WHERE conversation_id = $1 AND user_id <> $2 LIMIT 1`,
        [convId, callerId],
      );
      if (other) await assertInteractionAllowed('allow_messages_from', other.user_id, callerId);
    }
  } else if (table === 'comments') {
    // Comments carry implicit mentions via the notify_on_mention trigger
    // (SECURITY DEFINER — bypasses RLS), so gate the caption text's @handles
    // here: 403 if ANY mentioned user forbids mentions from the caller.
    const text = typeof body.text === 'string' ? body.text : '';
    const handles = [...text.matchAll(/@([A-Za-z0-9_.]+)/g)].map((m) => m[1].toLowerCase());
    if (handles.length > 0) {
      const rows = await query<{ user_id: string; username: string }>(
        `SELECT user_id, lower(username) AS username FROM profiles WHERE lower(username) = ANY($1) LIMIT 10`,
        [handles],
      );
      for (const row of rows) {
        if (handles.includes(row.username)) {
          await assertInteractionAllowed('allow_mentions_from', row.user_id, callerId);
        }
      }
    }
  }
}

async function assertCommentsAllowed(table: string, body: Record<string, any>, callerId: string): Promise<void> {
  if (!COMMENTS_DISABLED_TABLES.has(table)) return;
  const parentId = body.post_id ?? body.reel_id;
  if (!parentId || typeof parentId !== 'string') return; // PG will reject the missing FK anyway
  const parent = await queryOne<{ comments_disabled: boolean | null; user_id: string }>(
    `SELECT p.comments_disabled, p.user_id
     FROM (
       SELECT user_id, comments_disabled FROM posts WHERE id = $1
       UNION ALL
       SELECT user_id, comments_disabled FROM reels WHERE id = $1
     ) p
     LIMIT 1`,
    [parentId],
  );
  if (!parent) throw new ApiError(404, 'Parent post or reel not found');
  if (parent.comments_disabled === true && parent.user_id !== callerId) {
    throw new ApiError(403, 'Comments are turned off for this ' + (body.post_id ? 'post' : 'reel'));
  }
}

router.get(
  '/:table',
  optionalAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const table = req.params.table;
    if (!GENERIC_TABLES.has(table)) return res.status(404).json({ error: 'Not found' });
    if (USER_SCOPED_TABLES.has(table) && !req.user) throw new ApiError(401, 'Unauthorized');
    if (AUTH_REQUIRED_TABLES.has(table) && !PUBLIC_READ_TABLES.has(table) && !req.user)
      throw new ApiError(401, 'Unauthorized');

    const select = parseSelect(req.query.select as string);
    const { where, params } = parseFilters(req.query as any);

    // SEC-1: strip sensitive auth columns (password_hash, mfa_secret, tokens)
    // from the projection, whatever the client asked for.
    if (select.columns.includes('*')) {
      const cols = await query<{ column_name: string }>(
        `SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name=$1`,
        [table],
      );
      const stripped = cols.map((c) => c.column_name).filter((c) => !SENSITIVE_COLUMN_RE.test(c));
      if (stripped.length > 0) {
        select.columns = stripped;
      }
    } else {
      select.columns = select.columns.filter((c) => !SENSITIVE_COLUMN_RE.test(c));
      if (select.columns.length === 0) throw new ApiError(400, 'No selectable columns');
    }

    // SEC-5: caller-scoped reads on private tables. Public profiles stay
    // world-readable; everything mapped here only ever shows the caller's rows
    // (orders: buyer or seller). Runs for authed users; anonymous requests on
    // these tables were already 401 (AUTH_REQUIRED_TABLES).
    const scopeCol = READ_SCOPED_TABLES[table];
    if (scopeCol && req.user) {
      if (table === 'orders') {
        where.push(`(buyer_id = $${params.length + 1} OR seller_id = $${params.length + 2})`);
        params.push(req.user.id, req.user.id);
      } else {
        where.push(`${safeIdent(scopeCol)} = $${params.length + 1}`);
        params.push(req.user.id);
      }
    }

    // Handle `or` filter
    if (req.query.or) {
      const orResult = parseOrFilter(req.query.or as string, params.length + 1);
      if (orResult.clause) {
        where.push(`(${orResult.clause})`);
        params.push(...orResult.params);
      }
    }

    // Private stories (is_private added by 20261211_acceptance_fixes.sql) must
    // not leak through this public-read list path — the client does no client
    // side filtering. Owner sees their own hidden stories; IS NOT TRUE keeps
    // the predicate null-safe.
    if (table === 'stories') {
      if (req.user) {
        params.push(req.user.id);
        where.push(`(is_private IS NOT TRUE OR user_id = $${params.length})`);
      } else {
        where.push(`(is_private IS NOT TRUE)`);
      }
    }

    // Mute filtering for the home feed and stories tray. Opt-in via
    // exclude_muted=eq.true; muted ids are read under the caller's RLS
    // identity so a muter only ever sees their own private mutes.
    if ((table === 'posts' || table === 'stories') && req.user && req.query.exclude_muted === 'eq.true') {
      const muteCol = table === 'posts' ? 'mute_posts' : 'mute_stories';
      const muted = await withUser(req.user.id, (c) =>
        c.query(`SELECT muted_id FROM profile_mutes WHERE ${muteCol} IS NOT FALSE`)
          .then((r: any) => r.rows.map((x: any) => x.muted_id)),
      );
      if (muted.length > 0) {
        params.push(muted);
        where.push(`user_id <> ALL($${params.length}::uuid[])`);
      }
    }

    // Soft-deleted live chat messages (host/sender moderation in demo mode,
    // see 20261221010000_live_chat_soft_delete.sql) must never surface in
    // reads. The generic GET builds unqualified column refs, so reference the
    // column directly — live_chat_messages is never aliased in buildSelectQuery.
    if (table === 'live_chat_messages') {
      where.push(`deleted_at IS NULL`);
    }

    // AD TARGETING: narrow the promotions list to the promotions THIS caller
    // matches. Runs before buildSelectQuery so the predicate is part of the same
    // query (no second round trip) and the response shape is untouched.
    await applyAdTargetingFilter(table, where, params, req.user?.id);

    const order = parseOrder((req.query.order as string) || TABLE_ORDER_COLUMNS[table]);
    const { limit, offset } = parseRange(req.query.range as string, req.query.limit as string, req.query.offset as string);

    // When relations are requested, ensure the parent join columns are included
    // in the main SELECT so loadRelations can map children to parents. Use the
    // same alias/FK-hint resolution as loadRelations: a key like
    // "posts:post_id(...)" or "profiles!fk(...)" does not name a table directly.
    if (Object.keys(select.relations).length > 0 && !select.columns.includes('*')) {
      for (const relKey of Object.keys(select.relations)) {
        const joinMap = await resolveJoin(table, parseRelationKey(relKey));
        if (joinMap && !select.columns.includes(joinMap.parentCol)) {
          select.columns.push(joinMap.parentCol);
        }
      }
    }

    const sql = buildSelectQuery(table, select, where, params, order, limit, offset);
    // USER_SCOPED tables (plus RLS-on legacy tables) run under the caller's RLS
    // identity; other legacy tables keep cross-user-visible reads
    // (feed/posts/profiles) via the plain pool.
    const rows = await ((USER_SCOPED_TABLES.has(table) || RLS_LEGACY_TABLES.has(table) || BROADCAST_TABLES.has(table)) && req.user
      ? withUser(req.user.id, (c) => c.query(sql, params).then((r) => r.rows))
      : query(sql, params));

    // Sign storage URLs if needed, then load nested relations
    await signRowUrls(table, rows);
    if (Object.keys(select.relations).length > 0) {
      await loadRelations(table, rows, select.relations, new Set(), req.user?.id);
    }
    res.json(rows);
  }),
);

router.post(
  '/:table',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const table = req.params.table;
    if (!GENERIC_TABLES.has(table)) return res.status(404).json({ error: 'Not found' });
    // SEC-1/SEC-4: same deny as PATCH — system-owned / RPC-owned tables.
    if (DENY_WRITE_TABLES.has(table)) throw new ApiError(403, 'This table is not writable through the generic API');
    if (DENY_PATCH_TABLES.has(table)) {
      throw new ApiError(403, 'Subscriptions are created only through the subscribe_to_creator RPC');
    }
    // Ownership column is forced server-side so a client can't plant rows in someone else's account.
    const OWNER_COLUMN: Record<string, string> = {
      family_links: 'guardian_id',
      profile_restricts: 'restricter_id',
      profile_mutes: 'muter_id',
    };
    const body: Record<string, any> = { ...(req.body || {}) };
    // Crew 6: force the caller into the owner column even when the client omits
    // it (previously a PG 500 on NOT NULL tables like scheduled_posts/stories)
    // and overwrite any client-supplied foreign owner.
    const forcedOwner = getForceOwnerColumn(table);
    const ownerColumn = OWNER_COLUMN[table] ?? forcedOwner ?? (USER_SCOPED_TABLES.has(table) ? 'user_id' : '');
    if (ownerColumn) body[ownerColumn] = req.user!.id;
    // post_collaborators: the collaborator is the INVITEE chosen by the
    // client, not the caller (the author issues invites). Forcing
    // collaborator_id rewrote every invite to the inviter. Keep the body's
    // collaborator_id and instead require the post being collaborated on to
    // belong to the caller.
    if (table === 'post_collaborators') {
      delete body.collaborator_id;
      const invitee = (req.body || {}).collaborator_id;
      if (!invitee) throw new ApiError(400, 'collaborator_id is required');
      body.collaborator_id = invitee;
      const owns = await queryOne<{ id: string }>('SELECT id FROM posts WHERE id = $1 AND user_id = $2', [
        body.post_id,
        req.user!.id,
      ]);
      if (!owns) throw new ApiError(403, 'You can only invite collaborators to your own posts');
    }
    // SEC-3: tagging a post is the post owner's action (mirrors the
    // post_collaborators branch above) — otherwise any user could plant
    // product tags on someone else's post.
    if (table === 'post_product_tags' && body.post_id) {
      const owns = await queryOne<{ id: string }>('SELECT id FROM posts WHERE id = $1 AND user_id = $2', [
        body.post_id,
        req.user!.id,
      ]);
      if (!owns) throw new ApiError(403, 'You can only tag products on your own posts');
    }
    // SEC-4 server-side floor: a tier priced at/below zero would make the
    // subscribe flow charge nothing (the DB CHECK is added alongside).
    if (table === 'subscription_tiers') {
      const price = Number(body.price);
      if (!Number.isFinite(price) || price <= 0) throw new ApiError(400, 'Tier price must be greater than 0');
    }
    // Broadcast channels (Fix C): only the channel OWNER may post. Membership
    // rows are self-scoped by the forced owner column (user_id = caller), so
    // joining is self-service; posting needs the extra owner check here.
    if (table === 'broadcast_channel_posts' && body.channel_id) {
      const owns = await queryOne<{ id: string }>(
        'SELECT id FROM broadcast_channels WHERE id = $1 AND owner_id = $2',
        [body.channel_id, req.user!.id],
      );
      if (!owns) throw new ApiError(403, 'Only the channel owner can broadcast');
    }
    if (table === 'broadcast_channel_members' && body.channel_id) {
      const exists = await queryOne<{ id: string }>('SELECT id FROM broadcast_channels WHERE id = $1', [
        body.channel_id,
      ]);
      if (!exists) throw new ApiError(404, 'Channel not found');
    }
    // Comments-disabled is a server gate now: a non-owner POSTing a comment on
    // a post/reel with comments_disabled = true gets a 403 (was client-only).
    if (table === 'comments') await assertCommentsAllowed(table, body, req.user!.id);
    // BUILD 1: tag / mention / message INSERTs respect the TARGET user's
    // interaction-privacy preference (403 when not allowed).
    await assertInteractionPrivacy(table, body, req.user!.id);
    // messages: the sender is forced above; also require the caller to belong
    // to the target conversation so they can't DM into someone else's chat.
    if (table === 'messages' && body.conversation_id) {
      const member = await queryOne<{ id: string }>(
        `SELECT id FROM conversation_participants WHERE conversation_id = $1 AND user_id = $2`,
        [body.conversation_id, req.user!.id],
      );
      if (!member) throw new ApiError(403, 'Not a participant of this conversation');
    }
    const keys = Object.keys(body).filter((k) => body[k] !== undefined);
    if (keys.length === 0) throw new ApiError(400, 'No fields to insert');
    const values = keys.map((k) => coerceParam(table, k, body[k]));
    const sql = `INSERT INTO ${safeIdent(table)} (${keys.map((k) => safeIdent(k)).join(', ')}) VALUES (${keys.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING *`;
    // USER_SCOPED tables, RLS-on legacy tables, and any table whose owner column
    // we just forced run inside the caller's RLS identity; other legacy tables
    // use the plain pool.
    const runsAsUser = (ownerColumn && USER_SCOPED_TABLES.has(table)) || RLS_LEGACY_TABLES.has(table) || (!!forcedOwner && !USER_SCOPED_TABLES.has(table)) || BROADCAST_TABLES.has(table);
    const rows = runsAsUser
      ? await withUser(req.user!.id, (c) => c.query(sql, values).then((r) => r.rows))
      : await query(sql, values);
    const row = rows[0];
    // Notify realtime subscribers (legacy behavior)
    const rtCfg = REALTIME_CHANNELS[table];
    if (rtCfg && row) await notifyChange(rtCfg.channel(row), rtCfg.event, row);
    // Web push for the highest-value notification writes. Fire-and-forget:
    // push failure must never fail the primary write.
    if (table === 'messages' && row) {
      const audience = await queryOne<{ user_id: string }>(
        'SELECT user_id FROM conversation_participants WHERE conversation_id = $1 AND user_id <> $2 LIMIT 1',
        [row.conversation_id, req.user!.id],
      );
      if (audience) {
        const senderName = await queryOne<{ display_name: string }>(
          'SELECT display_name FROM profiles WHERE user_id = $1',
          [req.user!.id],
        );
        void sendPushToUser(audience.user_id, {
          title: senderName?.display_name ?? 'New message',
          body: String(row.text ?? '').slice(0, 120),
        });
      }
    } else if (table === 'follows' && row) {
      void sendPushToUser(row.following_id, {
        title: 'New follower',
        body: 'Someone new started following you',
      });
    } else if (table === 'mentions' && row) {
      void sendPushToUser(row.mentioned_user_id, {
        title: 'You were mentioned',
        body: 'Tap to see the post you were tagged in',
      });
    } else if (table === 'live_streams' && row && row.status === 'live') {
      // Live-start push: fire-and-forget follower fanout on INSERT ... 'live'.
      void fanoutLiveStartPush(row.id, row.creator_id);
    }
    // Inbox live-update (Fix D): the client's conversations list subscribes to
    // the 'conversations-updates' channel (useConversations) — emit a second
    // NOTIFY so the WS relay fans the INSERT out to it. Client shim matches by
    // event/table; no client change needed.
    if (table === 'messages' && row) {
      void notifyChange('conversations-updates', rtCfg?.event ?? 'INSERT', row).catch(() => {});
    }
    res.json(row);
  }),
);

router.patch(
  '/:table',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    if (!GENERIC_TABLES.has(req.params.table)) return res.status(404).json({ error: 'Not found' });
    const table = req.params.table;
    const body = req.body || {};
    const keys = Object.keys(body);
    if (keys.length === 0) throw new ApiError(400, 'No fields to update');
    const { where, params } = parseFilters(req.query as any);
    if (where.length === 0) throw new ApiError(400, 'Update requires at least one filter');
    // SEC-1/SEC-4: system-owned and RPC-owned tables are unreachable through
    // the generic PATCH (see DENY_WRITE_TABLES / DENY_PATCH_TABLES).
    if (DENY_WRITE_TABLES.has(table)) throw new ApiError(403, 'This table is not writable through the generic API');
    if (DENY_PATCH_TABLES.has(table)) throw new ApiError(403, 'Subscriptions change only through the subscribe/cancel RPCs');
    // story_stickers is insert-only through this route (crew 6): votes INSERT,
    // unvotes DELETE with the voter-scoped predicate. Allowing a generic PATCH
    // would let any authed user rewrite another user's sticker rows.
    if (table === 'story_stickers') throw new ApiError(403, 'Stickers are insert-only; delete the vote row instead');
    // Crew 6: ignore attempts to move a row to another owner — the owner column
    // is silently pinned to the caller (consistent with POST forcing it
    // server-side). follow_requests is exempt: the *recipient* approves or
    // rejects via this generic PATCH (useFollowRequests), so a requester-scoped
    // predicate would strand their pending requests.
    // P0 (2026-12-11): the owner column must scope the WHERE predicate, NEVER
    // appear in the SET clause. The old code pushed `ownerCol = caller` into
    // the payload, so any authed user silently took ownership of any row they
    // could address (demo stole creator's posts; seed posts drifted). Now
    // client-supplied owner values are dropped and ownership is enforced as a
    // predicate — exactly like the DELETE path — so PATCH either updates a row
    // the caller owns or returns 0 rows.
    let setKeys = keys;
    const ownerCol = getForceOwnerColumn(table);
    // SEC-2: the owner column is stripped from the SET body for EVERY table
    // that has one, exemption notwithstanding — the exemption only waives the
    // ownership predicate (view-bump style updates), never the sanitize. The
    // old code let PATCH /data/reels {user_id: <attacker>} steal the row.
    if (ownerCol) {
      delete body[ownerCol];
      setKeys = keys.filter((k) => k !== ownerCol);
    }
    if (ownerCol && !FORCE_PATCH_EXEMPT.has(table)) {
      if (setKeys.length === 0) throw new ApiError(400, 'No fields to update');
      where.push(`${safeIdent(ownerCol)} = $${params.length + 1}`);
      params.push(req.user!.id);
    }
    // messages: recipient-scoped writes (read receipts, reactions) must be
    // allowed for the conversation participant who is NOT the sender, while
    // content mutations (text / is_unsent) stay strictly sender-only — that
    // hijack block is verified (foreign text PATCH returns []). Payloads that
    // only touch read_at/reactions get a conversation-membership predicate
    // instead of sender_id=caller, so the only user who SHOULD perform the
    // write (the recipient) can, and non-participants still get 0 rows.
    if (table === 'messages' && !where.some((w) => w.includes('sender_id'))) {
      const mutatesContent = setKeys.some((k) => k !== 'read_at' && k !== 'reactions');
      if (mutatesContent) {
        where.push(`sender_id = $${params.length + 1}`);
        params.push(req.user!.id);
      } else {
        where.push(
          `conversation_id IN (SELECT conversation_id FROM conversation_participants WHERE user_id = $${params.length + 1})`,
        );
        params.push(req.user!.id);
      }
    }
    // orders: only the seller may advance an order (pending → shipped →
    // completed fires the payout trigger). Without this, any authed user could
    // complete someone else's order and trigger the seller payout path.
    if (table === 'orders') {
      where.push(`seller_id = $${params.length + 1}`);
      params.push(req.user!.id);
    }
    // SET placeholders are numbered LAST, against the FINAL params array —
    // numbering them before the guards above push their bind values produced
    // colliding $n (SET status = $2 ... AND seller_id = $2) and a bind-count
    // mismatch (3 values vs 2 placeholders) on every seller order update.
    const setClauses = setKeys.map((k, i) => `${safeIdent(k)} = $${params.length + i + 1}`);
    const setValues = setKeys.map((k) => coerceParam(table, k, body[k]));
    const sql = `UPDATE ${safeIdent(table)} SET ${setClauses.join(', ')} WHERE ${where.join(' AND ')} RETURNING *`;
    const rows = USER_SCOPED_TABLES.has(table) || RLS_LEGACY_TABLES.has(table) || BROADCAST_TABLES.has(table)
      ? await withUser(req.user!.id, (c) => c.query(sql, [...params, ...setValues]).then((r) => r.rows))
      : await query(sql, [...params, ...setValues]);
    for (const row of rows) {
      // PATCH fires on UPDATE only. REALTIME_CHANNELS entries are keyed by
      // INSERT semantics (e.g. messages → messages-<conv>); re-emitting them
      // verbatim would push an UPDATE's row onto an INSERT channel. Map the
      // event to 'UPDATE' and let channels that exist for any event
      // (live-bans-*, event:'*') keep receiving it.
      const rtCfg = REALTIME_CHANNELS[table];
      if (rtCfg && rtCfg.event === '*') await notifyChange(rtCfg.channel(row), rtCfg.event, row);
      // Live-start push: fan out only on a real transition INTO 'live'.
      if (table === 'live_streams' && body.status === 'live' && row.status !== 'live') {
        void fanoutLiveStartPush(row.id, row.creator_id);
      }
    }
    res.json(rows);
  }),
);

router.delete(
  '/:table',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const table = req.params.table;
    if (table === 'live_room_guests' || table === 'live_room_chat_messages') throw new ApiError(403, 'Use the dedicated live room routes');
    if (['wallets', 'wallet_transactions', 'payment_intents'].includes(table)) throw new ApiError(403, 'Payment ledger is not writable through the generic API');
    const { where, params } = parseFilters(req.query as any);
    if (where.length === 0) throw new ApiError(400, 'Delete requires at least one filter');
    // RLS-scoped tables (USER_SCOPED + RLS-on legacy like collections) delete
    // under the caller's identity.
    if (USER_SCOPED_TABLES.has(table) || RLS_LEGACY_TABLES.has(table)) {
      const sql = `DELETE FROM ${safeIdent(table)} WHERE ${where.join(' AND ')} RETURNING *`;
      const rows = await withUser(req.user!.id, (c) => c.query(sql, params).then((r) => r.rows));
      return res.json(rows);
    }
    // Legacy tables: require genuine ownership. unlike/unfollow/etc. delete rows
    // the caller owns, so force the table's owner column into the predicate —
    // without it, any authed user could delete arbitrary rows (IDOR). Tables
    // without an owner column must use dedicated admin routes.
    if (!OWNED_TABLES.has(table)) throw new ApiError(403, 'Deletes not allowed for this table');
    /**
 * Host moderation (unban / detach product): authority comes from owning the
 * LIVE, not from owning the row — the row has no creator column to pin.
 * Resolved from the request's own `live_id` query param so the check never
 * depends on filter/placeholder ordering in `where`.
 */
const hostModCol = LIVE_HOST_MODERATED_TABLES[table];
if (hostModCol) {
  const liveId = typeof req.query[hostModCol] === 'string' ? (req.query[hostModCol] as string) : '';
  if (!(await isLiveHost(liveId.replace(/^eq\./, ''), req.user!.id))) {
    throw new ApiError(403, 'Only the host of this live can do that');
  }
  const sql = `DELETE FROM ${safeIdent(table)} WHERE ${where.join(' AND ')} RETURNING *`;
  const rows = await query(sql, params);
  return res.json(rows);
}
    /**
 * Host chat moderation: the stream's creator may delete ANY message in their
 * live, while senders may still delete their own. Authority comes from the DB
 * (live_streams.creator_id via the row's live_id — never a client claim):
 * every deleted row is re-checked in SQL, so a forged id=eq.<other-live> or a
 * non-host deleting a foreign message matches zero rows.
 *
 * Demo-mode guard: live_chat_messages carries demo_guard_no_delete, which
 * RAISES on DELETE while app_settings.demo_mode = true. Design around it —
 * in demo mode the moderation is a SOFT delete (deleted_at = now(), added by
 * db/migrations/20261221010000_live_chat_soft_delete.sql) with the identical
 * host-or-sender predicate; reads filter deleted_at IS NULL. Outside demo mode
 * the hard DELETE runs unchanged.
 */
    if (table === 'live_chat_messages') {
      const moderationAuth = `(m.user_id = $${params.length + 1}
               OR EXISTS (SELECT 1 FROM live_streams s
                          WHERE s.id = m.live_id AND s.creator_id = $${params.length + 1}))`;
      const demoMode = await queryOne<{ demo: boolean }>(
        `SELECT COALESCE((SELECT demo_mode FROM app_settings WHERE id), false) AS demo`,
      );
      if (demoMode?.demo) {
        const sql = `UPDATE live_chat_messages m
           SET deleted_at = now()
           WHERE ${where.join(' AND ')} AND m.deleted_at IS NULL AND ${moderationAuth}
           RETURNING m.*`;
        const rows = await query(sql, [...params, req.user!.id]);
        return res.json(rows);
      }
      const sql = `DELETE FROM live_chat_messages m
        WHERE ${where.join(' AND ')} AND ${moderationAuth}
        RETURNING m.*`;
      const rows = await query(sql, [...params, req.user!.id]);
      return res.json(rows);
    }
    const ownerCol = safeIdent(OWNED_TABLE_OWNER_COLUMNS[table] ?? 'user_id');
    const sql = `DELETE FROM ${safeIdent(table)} WHERE ${where.join(' AND ')} AND ${ownerCol} = $${params.length + 1} RETURNING *`;
    const rows = await query(sql, [...params, req.user!.id]);
    res.json(rows);
  }),
);


// ============================================================================
// HASHTAG ENDPOINTS
// ============================================================================

/**
 * GET /data/hashtags/trending — top hashtags by post count
 */
router.get(
  '/hashtags/trending',
  optionalAuth,
  asyncHandler(async (_req, res) => {
    const rows = await query(
      `SELECT id, name, posts_count FROM hashtags ORDER BY posts_count DESC LIMIT 20`,
    );
    res.json(rows);
  }),
);

/**
 * GET /data/hashtags/search?q=foo — search hashtags
 */
router.get(
  '/hashtags/search',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const q = (req.query.q as string || '').toLowerCase().trim();
    if (!q) return res.json([]);
    const rows = await query(
      `SELECT id, name, posts_count FROM hashtags WHERE name ILIKE $1 ORDER BY posts_count DESC LIMIT 20`,
      [`%${q}%`],
    );
    res.json(rows);
  }),
);

/**
 * GET /data/hashtags/:name — hashtag page with posts
 */
router.get(
  '/hashtags/:name',
  optionalAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const name = (req.params.name || '').toLowerCase().replace(/^#/, '');
    const tag = await queryOne<{ id: string; name: string; posts_count: number }>(
      `SELECT id, name, posts_count FROM hashtags WHERE name = $1`, [name],
    );
    if (!tag) return res.json({ hashtag: null, posts: [] });

    const posts = await query(
      `SELECT p.id, p.user_id, p.caption, p.likes_count, p.comments_count, p.created_at,
              pi.image_url, pr.username, pr.avatar_url, pr.is_verified
       FROM post_hashtags ph
       JOIN posts p ON p.id = ph.post_id
       JOIN profiles pr ON pr.user_id = p.user_id
       LEFT JOIN LATERAL (
         SELECT image_url FROM post_images WHERE post_id = p.id ORDER BY position LIMIT 1
       ) pi ON true
       WHERE ph.hashtag_id = $1
       ORDER BY p.likes_count DESC LIMIT 60`,
      [tag.id],
    );

    // Sign storage URLs
    for (const p of posts) {
      if (p.image_url) {
        p.image_url = await toSignedUrl(p.image_url);
      }
    }

    // Check if current user follows this hashtag
    let isFollowing = false;
    if (req.user) {
      const f = await queryOne<{ id: string }>(
        `SELECT id FROM hashtag_follows WHERE user_id = $1 AND hashtag_id = $2`,
        [req.user.id, tag.id],
      );
      isFollowing = !!f;
    }

    res.json({ hashtag: tag, posts, isFollowing });
  }),
);

/**
 * POST /data/hashtags/:name/follow — follow a hashtag
 */
router.post(
  '/hashtags/:name/follow',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const name = (req.params.name || '').toLowerCase().replace(/^#/, '');
    const tag = await queryOne<{ id: string }>(`SELECT id FROM hashtags WHERE name = $1`, [name]);
    if (!tag) throw new ApiError(404, 'Hashtag not found');
    await pool.query(
      `INSERT INTO hashtag_follows (user_id, hashtag_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [req.user!.id, tag.id],
    );
    res.json({ ok: true });
  }),
);

/**
 * DELETE /data/hashtags/:name/follow — unfollow a hashtag
 */
router.delete(
  '/hashtags/:name/follow',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const name = (req.params.name || '').toLowerCase().replace(/^#/, '');
    const tag = await queryOne<{ id: string }>(`SELECT id FROM hashtags WHERE name = $1`, [name]);
    if (!tag) throw new ApiError(404, 'Hashtag not found');
    await pool.query(
      `DELETE FROM hashtag_follows WHERE user_id = $1 AND hashtag_id = $2`,
      [req.user!.id, tag.id],
    );
    res.json({ ok: true });
  }),
);

// ============================================================================
// BLOCK / UNBLOCK USERS
// ============================================================================

router.post(
  '/block/:userId',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const blockedId = req.params.userId;
    if (blockedId === req.user!.id) throw new ApiError(400, 'Cannot block yourself');
    await pool.query(
      `INSERT INTO blocked_users (blocker_id, blocked_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [req.user!.id, blockedId],
    );
    // Also remove any follow relationship
    await pool.query(
      `DELETE FROM follows WHERE (follower_id = $1 AND following_id = $2) OR (follower_id = $2 AND following_id = $1)`,
      [req.user!.id, blockedId],
    );
    res.json({ ok: true });
  }),
);

router.delete(
  '/block/:userId',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    await pool.query(
      `DELETE FROM blocked_users WHERE blocker_id = $1 AND blocked_id = $2`,
      [req.user!.id, req.params.userId],
    );
    res.json({ ok: true });
  }),
);

router.get(
  '/blocked-users',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const rows = await query(
      `SELECT u.id, p.username, p.display_name, p.avatar_url
       FROM blocked_users b
       JOIN users u ON u.id = b.blocked_id
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE b.blocker_id = $1
       ORDER BY b.created_at DESC`,
      [req.user!.id],
    );
    res.json(rows);
  }),
);

// ============================================================================
// SUGGESTED USERS (based on mutual follows)
// ============================================================================

router.get(
  '/suggested-users',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    // Find users who are:
    // 1. Not already followed by the current user
    // 2. Not blocked by or blocking the current user
    // 3. Followed by people the current user follows (mutual connections)
    // 4. Ranked by number of mutual connections
    const rows = await query(
      `SELECT p.user_id, p.username, p.display_name, p.avatar_url, p.is_verified,
              p.followers_count,
              count(DISTINCT mf.follower_id) as mutual_count
       FROM follows mf
       JOIN follows myf ON myf.following_id = mf.follower_id AND myf.follower_id = $1
       JOIN profiles p ON p.user_id = mf.following_id
       WHERE mf.following_id != $1
         AND mf.following_id NOT IN (SELECT following_id FROM follows WHERE follower_id = $1)
         AND mf.following_id NOT IN (SELECT blocked_id FROM blocked_users WHERE blocker_id = $1)
         AND mf.following_id NOT IN (SELECT blocker_id FROM blocked_users WHERE blocked_id = $1)
       GROUP BY p.user_id, p.username, p.display_name, p.avatar_url, p.is_verified, p.followers_count
       ORDER BY mutual_count DESC, p.followers_count DESC
       LIMIT 10`,
      [req.user!.id],
    );

    // If not enough suggestions, add popular users
    if (rows.length < 5) {
      const extra = await query(
        `SELECT p.user_id, p.username, p.display_name, p.avatar_url, p.is_verified,
                p.followers_count, 0 as mutual_count
         FROM profiles p
         WHERE p.user_id != $1
           AND p.user_id NOT IN (SELECT following_id FROM follows WHERE follower_id = $1)
           AND p.user_id NOT IN (SELECT blocked_id FROM blocked_users WHERE blocker_id = $1)
           AND p.user_id NOT IN (SELECT blocker_id FROM blocked_users WHERE blocked_id = $1)
           AND p.user_id NOT IN (SELECT user_id FROM user_roles WHERE role = 'admin')
         ORDER BY p.followers_count DESC NULLS LAST
         LIMIT $2`,
        [req.user!.id, 10 - rows.length],
      );
      rows.push(...extra);
    }

    res.json(rows);
  }),
);

export default router;
