/**
 * MXInsta API client.
 *
 * Exports an `api` object with a fluent query/auth/storage/realtime surface
 * (auth, from(), channel(), storage, rpc). All calls go to the custom MXInsta
 * Express + WebSocket backend.
 */

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:4000';
const WS_BASE = (API_BASE.replace(/^http/, 'ws')) + '/realtime';

// --- Types ---
export interface User {
  id: string;
  email: string;
  [key: string]: any;
}

export interface Session {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  token_type: 'bearer';
  user: User | null;
}

// --- Token storage (replaces api auth session persistence) ---
const TOKEN_KEY = 'mxinsta_token';
const USER_KEY = 'mxinsta_user';

function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}
function setToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
  // Dispatch a storage event so onAuthStateChange listeners in the same tab fire
  window.dispatchEvent(new StorageEvent('storage', { key: TOKEN_KEY, newValue: token }));
}
function getUser(): any | null {
  const raw = localStorage.getItem(USER_KEY);
  return raw ? JSON.parse(raw) : null;
}
function setUser(user: any | null) {
  if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
  else localStorage.removeItem(USER_KEY);
}

// --- Fetch helper ---
async function apiFetch(path: string, opts: RequestInit = {}): Promise<any> {
  const token = getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(opts.headers as Record<string, string>),
  };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const res = await fetch(`${API_BASE}${path}`, { ...opts, headers });
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const body = await res.json();
      msg = body.error || msg;
    } catch {}
    const err: any = new Error(msg);
    err.status = res.status;
    throw err;
  }
  if (res.status === 204) return null;
  return res.json();
}

// ============================================================================
// QUERY BUILDER — mirrors api.from(table).select().eq().order()...
// ============================================================================
type Operator = 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte' | 'like' | 'ilike' | 'in' | 'is' | 'not.eq' | 'not.in';

class QueryBuilder {
  private table: string;
  private selectCols: string = '*';
  private filters: Record<string, string> = {};
  private orFilter?: string;
  private orderClause?: string;
  private rangeFrom?: number;
  private rangeTo?: number;
  private limitVal?: number;
  private offsetVal?: number;
  private isSingle = false;
  private isMaybeSingle = false;
  private countMode?: string;

  constructor(table: string) {
    this.table = table;
  }

  private addFilter(column: string, op: Operator, value: any): this {
    if (op === 'in') {
      this.filters[column] = `in.${Array.isArray(value) ? value.join(',') : value}`;
    } else if (op === 'is') {
      this.filters[column] = `is.${value}`;
    } else {
      this.filters[column] = `${op}.${value}`;
    }
    return this;
  }

  // --- Read modifiers ---
  select(cols: string = '*'): this {
    this.selectCols = cols;
    return this;
  }
  eq(column: string, value: any): this { return this.addFilter(column, 'eq', value); }
  neq(column: string, value: any): this { return this.addFilter(column, 'neq', value); }
  gt(column: string, value: any): this { return this.addFilter(column, 'gt', value); }
  gte(column: string, value: any): this { return this.addFilter(column, 'gte', value); }
  lt(column: string, value: any): this { return this.addFilter(column, 'lt', value); }
  lte(column: string, value: any): this { return this.addFilter(column, 'lte', value); }
  like(column: string, value: any): this { return this.addFilter(column, 'like', value); }
  ilike(column: string, value: any): this { return this.addFilter(column, 'ilike', value); }
  in_(column: string, value: any[]): this { return this.addFilter(column, 'in', value); }
  is(column: string, value: any): this { return this.addFilter(column, 'is', value); }
  or(filters: string): this { this.orFilter = filters; return this; }
  order(column: string, opts?: { ascending?: boolean }): this {
    this.orderClause = `${column}.${opts?.ascending ? 'asc' : 'desc'}`;
    return this;
  }
  range(from: number, to: number): this { this.rangeFrom = from; this.rangeTo = to; return this; }
  limit(count: number): this { this.limitVal = count; return this; }
  offset(count: number): this { this.offsetVal = count; return this; }
  single(): this { this.isSingle = true; return this; }
  maybeSingle(): this { this.isMaybeSingle = true; return this; }
  count(opts?: { head?: boolean }): this { this.countMode = 'exact'; return this; }

  private buildQuery(): URLSearchParams {
    const params = new URLSearchParams();
    params.set('select', this.selectCols);
    for (const [col, val] of Object.entries(this.filters)) {
      params.set(col, val);
    }
    if (this.orFilter) params.set('or', this.orFilter);
    if (this.orderClause) params.set('order', this.orderClause);
    if (this.rangeFrom !== undefined && this.rangeTo !== undefined) {
      params.set('range', `${this.rangeFrom}-${this.rangeTo}`);
    }
    if (this.limitVal !== undefined) params.set('limit', String(this.limitVal));
    if (this.offsetVal !== undefined) params.set('offset', String(this.offsetVal));
    return params;
  }

  // --- Terminal: SELECT ---
  async then<T = any[]>(onFulfilled: (v: any) => any, onRejected?: (e: any) => any): Promise<any> {
    return this.execute().then(onFulfilled, onRejected);
  }

  private async execute(): Promise<any> {
    const qs = this.buildQuery().toString();
    const rows = await apiFetch(`/data/${this.table}?${qs}`);
    if (this.isSingle || this.isMaybeSingle) {
      const row = rows[0] ?? null;
      if (this.isSingle && !row) {
        const err: any = new Error('No rows found');
        err.code = 'PGRST116';
        throw err;
      }
      return { data: row, error: null };
    }
    return { data: rows, error: null };
  }

  // --- Terminal: INSERT ---
  insert(values: any | any[]): this {
    this._writeValues = Array.isArray(values) ? values : [values];
    this._writeOp = 'insert';
    return this;
  }
  update(values: any): this {
    this._writeValues = values;
    this._writeOp = 'update';
    return this;
  }
  upsert(values: any | any[]): this {
    this._writeValues = Array.isArray(values) ? values : [values];
    this._writeOp = 'upsert';
    return this;
  }
  delete(): this {
    this._writeOp = 'delete';
    return this;
  }

  private _writeOp?: 'insert' | 'update' | 'upsert' | 'delete';
  private _writeValues?: any;

  // For insert/update/delete/upsert, api returns a thenable too
  // We override then to handle write ops
  private async executeWrite(): Promise<any> {
    if (this._writeOp === 'insert' || this._writeOp === 'upsert') {
      const vals = Array.isArray(this._writeValues) ? this._writeValues[0] : this._writeValues;
      const row = await apiFetch(`/data/${this.table}`, {
        method: 'POST',
        body: JSON.stringify(vals),
      });
      return { data: row, error: null };
    }
    if (this._writeOp === 'update') {
      const qs = this.buildQuery().toString();
      const rows = await apiFetch(`/data/${this.table}?${qs}`, {
        method: 'PATCH',
        body: JSON.stringify(this._writeValues),
      });
      if (this.isSingle || this.isMaybeSingle) {
        return { data: rows[0] ?? null, error: null };
      }
      return { data: rows, error: null };
    }
    if (this._writeOp === 'delete') {
      const qs = this.buildQuery().toString();
      const rows = await apiFetch(`/data/${this.table}?${qs}`, { method: 'DELETE' });
      if (this.isSingle || this.isMaybeSingle) {
        return { data: rows[0] ?? null, error: null };
      }
      return { data: rows, error: null };
    }
    return this.execute();
  }

  // Override then to dispatch to write or read
  // (already defined above for read; we need a unified then)
  // Actually, api's then works for both. Let me reconcile.
  // The issue: we defined then() above for reads. For writes, api also
  // supports .then(). We need then() to check _writeOp.
  // Re-defining:

  // We'll use a single then that dispatches based on _writeOp.
  // (The above then() is overridden by this one at runtime since it's defined later
  // in the class body — but TS doesn't allow duplicate methods. So we remove the
  // earlier then() and keep only this unified one.)

  // Actually we can't have two then() methods. Let me fix this properly.
}

// Reconcile: we need a single then(). Let me rewrite the class cleanly.
export class QueryBuilder2 {
  private table: string;
  private selectCols: string = '*';
  private filters: Record<string, string> = {};
  private orFilter?: string;
  private orderClause?: string;
  private rangeFrom?: number;
  private rangeTo?: number;
  private limitVal?: number;
  private offsetVal?: number;
  private isSingle = false;
  private isMaybeSingle = false;
  private _writeOp?: 'insert' | 'update' | 'upsert' | 'delete';
  private _writeValues?: any;

  constructor(table: string) { this.table = table; }

  private addFilter(column: string, op: Operator, value: any): this {
    if (op === 'in') this.filters[column] = `in.${Array.isArray(value) ? value.join(',') : value}`;
    else if (op === 'is') this.filters[column] = `is.${value}`;
    else if (op === 'not.in') this.filters[column] = `not.in.${Array.isArray(value) ? value.join(',') : value}`;
    else this.filters[column] = `${op}.${value}`;
    return this;
  }

  select(cols: string = '*', _opts?: { count?: string; head?: boolean }): this { this.selectCols = cols; return this; }
  eq(c: string, v: any): this { return this.addFilter(c, 'eq', v); }
  neq(c: string, v: any): this { return this.addFilter(c, 'neq', v); }
  gt(c: string, v: any): this { return this.addFilter(c, 'gt', v); }
  gte(c: string, v: any): this { return this.addFilter(c, 'gte', v); }
  lt(c: string, v: any): this { return this.addFilter(c, 'lt', v); }
  lte(c: string, v: any): this { return this.addFilter(c, 'lte', v); }
  like(c: string, v: any): this { return this.addFilter(c, 'like', v); }
  ilike(c: string, v: any): this { return this.addFilter(c, 'ilike', v); }
  in_(c: string, v: any[]): this { return this.addFilter(c, 'in', v); }
  // api uses .in() not .in_() — but `in` is a reserved word in TS.
  // The frontend calls .in() — we handle it via a proxy below.
  is(c: string, v: any): this { return this.addFilter(c, 'is', v); }
  /** `.in()` — api uses this name (reserved word in TS class methods, but works at runtime via bracket). */
  in(c: string, v: any[]): this { return this.addFilter(c, 'in', v); }
  /** `.not(column, operator, value)` — api negation. */
  not(c: string, op: string, v: any): this { return this.addFilter(c, `not.${op}` as any, v); }
  or(f: string): this { this.orFilter = f; return this; }
  order(c: string, opts?: { ascending?: boolean }): this {
    this.orderClause = `${c}.${opts?.ascending ? 'asc' : 'desc'}`;
    return this;
  }
  range(from: number, to: number): this { this.rangeFrom = from; this.rangeTo = to; return this; }
  limit(n: number): this { this.limitVal = n; return this; }
  offset(n: number): this { this.offsetVal = n; return this; }
  single(): this { this.isSingle = true; return this; }
  maybeSingle(): this { this.isMaybeSingle = true; return this; }
  count(): this { return this; }

  insert(v: any | any[], _opts?: { onConflict?: string }): this { this._writeOp = 'insert'; this._writeValues = Array.isArray(v) ? v : [v]; return this; }
  update(v: any): this { this._writeOp = 'update'; this._writeValues = v; return this; }
  upsert(v: any | any[], _opts?: { onConflict?: string }): this { this._writeOp = 'upsert'; this._writeValues = Array.isArray(v) ? v : [v]; return this; }
  delete(_opts?: { count?: string }): this { this._writeOp = 'delete'; return this; }

  private buildQuery(): URLSearchParams {
    const p = new URLSearchParams();
    p.set('select', this.selectCols);
    for (const [c, v] of Object.entries(this.filters)) p.set(c, v);
    if (this.orFilter) p.set('or', this.orFilter);
    if (this.orderClause) p.set('order', this.orderClause);
    if (this.rangeFrom !== undefined && this.rangeTo !== undefined) p.set('range', `${this.rangeFrom}-${this.rangeTo}`);
    if (this.limitVal !== undefined) p.set('limit', String(this.limitVal));
    if (this.offsetVal !== undefined) p.set('offset', String(this.offsetVal));
    return p;
  }

  private async execute(): Promise<any> {
    // Write ops
    if (this._writeOp === 'insert' || this._writeOp === 'upsert') {
      const vals = Array.isArray(this._writeValues) ? this._writeValues[0] : this._writeValues;
      const row = await apiFetch(`/data/${this.table}`, { method: 'POST', body: JSON.stringify(vals) });
      return { data: row, error: null };
    }
    if (this._writeOp === 'update') {
      const qs = this.buildQuery().toString();
      const rows = await apiFetch(`/data/${this.table}?${qs}`, { method: 'PATCH', body: JSON.stringify(this._writeValues) });
      if (this.isSingle || this.isMaybeSingle) return { data: rows[0] ?? null, error: null };
      return { data: rows, error: null };
    }
    if (this._writeOp === 'delete') {
      const qs = this.buildQuery().toString();
      const rows = await apiFetch(`/data/${this.table}?${qs}`, { method: 'DELETE' });
      if (this.isSingle || this.isMaybeSingle) return { data: rows[0] ?? null, error: null };
      return { data: rows, error: null };
    }
    // Read
    const qs = this.buildQuery().toString();
    const rows = await apiFetch(`/data/${this.table}?${qs}`);
    if (this.isSingle || this.isMaybeSingle) {
      const row = rows[0] ?? null;
      if (this.isSingle && !row) {
        const err: any = new Error('No rows found');
        err.code = 'PGRST116';
        throw err;
      }
      return { data: row, error: null };
    }
    return { data: rows, error: null };
  }

  then<T = any>(onFulfilled: (v: any) => any, onRejected?: (e: any) => any): Promise<any> {
    return this.execute().then(onFulfilled, onRejected);
  }
}

// Proxy to handle `.in()` (reserved word) and provide the QueryBuilder
function from(table: string): QueryBuilder2 {
  const qb = new QueryBuilder2(table);
  // `.in` is a reserved word in TS class methods but works fine as a property
  // at runtime. We attach it here.
  (qb as any).in = (col: string, vals: any[]) => qb.in_(col, vals);
  return qb;
}

// ============================================================================
// AUTH — mirrors api.auth.*
// ============================================================================
const auth = {
  async signUp({ email, password, options }: { email: string; password: string; options?: { data?: any; emailRedirectTo?: string } }) {
    const meta = options?.data || {};
    try {
      const res = await apiFetch('/auth/signup', {
        method: 'POST',
        body: JSON.stringify({ email, password, username: meta.username, display_name: meta.display_name }),
      });
      if (res.session) {
        setUser(res.user);
        setToken(res.session.access_token);
      }
      return { data: { user: res.user, session: res.session ? { ...res.session, refresh_token: '', expires_in: 604800, token_type: 'bearer' as const } : null }, error: null };
    } catch (error: any) {
      return { data: { user: null, session: null }, error };
    }
  },

  async signInWithPassword({ email, password }: { email: string; password: string }) {
    try {
      const res = await apiFetch('/auth/signin', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      if (res.mfa_required) {
        return { data: { user: res.user, session: null, mfa_required: true }, error: null };
      }
      if (res.session) {
        setUser(res.user);
        setToken(res.session.access_token);
      }
      return { data: { user: res.user, session: res.session ? { ...res.session, refresh_token: '', expires_in: 604800, token_type: 'bearer' as const } : null }, error: null };
    } catch (error: any) {
      return { data: { user: null, session: null }, error };
    }
  },

  async signOut() {
    try { await apiFetch('/auth/signout', { method: 'POST' }); } catch {}
    setUser(null);
    setToken(null);
    return { error: null };
  },

  /**
   * Mirrors api.auth.resetPasswordForEmail. The backend always returns
   * ok (no email enumeration); in production it sends a reset email.
   */
  async resetPasswordForEmail(email: string, _options?: { redirectTo?: string }) {
    try {
      const res = await apiFetch('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      // In development the backend returns a reset_token so the client can
      // complete the reset without email delivery. Production ignores it.
      return { data: { reset_token: res?.reset_token ?? null }, error: null };
    } catch (error: any) {
      return { data: null, error };
    }
  },

  /**
   * Completes a password reset with a reset token. Mirrors api's
   * updateUser-with-token flow: the backend issues a 1h `purpose: reset`
   * JWT from /auth/forgot-password and verifies it on this endpoint.
   */
  async resetPasswordForToken(token: string, password: string) {
    try {
      await apiFetch('/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token, password }),
      });
      return { data: {}, error: null };
    } catch (error: any) {
      return { data: null, error };
    }
  },

  async getSession() {
    const token = getToken();
    if (!token) return { data: { session: null }, error: null };
    const cachedUser = getUser();
    const cachedSession = {
      access_token: token,
      refresh_token: '',
      expires_in: 604800,
      token_type: 'bearer' as const,
      user: cachedUser,
    };
    try {
      const res = await apiFetch('/auth/session');
      const user = res.user ?? cachedUser;
      if (user) setUser(user);
      return { data: { session: { ...cachedSession, user } }, error: null };
    } catch (error: any) {
      const status = error?.status;
      // Only drop the session when the server says the token is invalid.
      // Network errors, 5xx, and CORS failures must keep the existing login.
      if (status === 401 || status === 403) {
        setToken(null);
        setUser(null);
        return { data: { session: null }, error };
      }
      return { data: { session: cachedSession }, error };
    }
  },

  async getUser() {
    const user = getUser();
    if (user) return { data: { user }, error: null };
    try {
      const res = await apiFetch('/auth/session');
      setUser(res.user);
      return { data: { user: res.user }, error: null };
    } catch (error: any) {
      if (error?.status === 401 || error?.status === 403) {
        setToken(null);
        setUser(null);
      }
      return { data: { user: getUser() }, error };
    }
  },

  async updateUser({ email, password }: { email?: string; password?: string }) {
    if (email) {
      await apiFetch('/auth/update-email', { method: 'POST', body: JSON.stringify({ email }) });
    }
    if (password) {
      await apiFetch('/auth/update-password', { method: 'POST', body: JSON.stringify({ password }) });
    }
    return { data: { user: getUser() }, error: null };
  },

  onAuthStateChange(callback: (event: string, session: any) => void) {
    const emit = () => {
      const token = getToken();
      const session = token
        ? { access_token: token, refresh_token: '', expires_in: 604800, token_type: 'bearer' as const, user: getUser() }
        : null;
      callback(token ? 'SIGNED_IN' : 'SIGNED_OUT', session);
    };
    emit();
    const handler = (e: StorageEvent) => {
      if (e.key === TOKEN_KEY || e.key === USER_KEY || e.key === null) emit();
    };
    window.addEventListener('storage', handler);
    return { data: { subscription: { unsubscribe: () => window.removeEventListener('storage', handler) } } };
  },

  mfa: {
    async enroll(_opts?: any) {
      const res = await apiFetch('/auth/mfa/enroll', { method: 'POST' });
      return { data: res, error: null };
    },
    async challenge(_opts?: any) {
      const res = await apiFetch('/auth/mfa/challenge', { method: 'POST' });
      return { data: res, error: null };
    },
    async verify({ code, factorId: _factorId, challengeId: _challengeId }: { code: string; factorId?: string; challengeId?: string }) {
      const res = await apiFetch('/auth/mfa/verify', { method: 'POST', body: JSON.stringify({ code }) });
      return { data: res, error: null };
    },
    async listFactors(_opts?: any) {
      const res = await apiFetch('/auth/mfa/factors');
      return { data: res, error: null };
    },
    async unenroll(_opts?: any) {
      const res = await apiFetch('/auth/mfa/unenroll', { method: 'POST' });
      return { data: res, error: null };
    },
  },
};

// ============================================================================
// STORAGE — mirrors api.storage.from(bucket).upload/getPublicUrl/createSignedUrl
// ============================================================================
function storageFrom(bucket: string) {
  return {
    async upload(path: string, file: BodyInit | Blob | File, options?: { contentType?: string; upsert?: boolean }) {
      const formData = new FormData();
      formData.append('file', file as Blob);
      const token = getToken();
      const res = await fetch(`${API_BASE}/storage/v1/object/${bucket}/${path}`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: formData,
      });
      if (!res.ok) {
        const body = await res.text();
        return { data: null, error: new Error(body) };
      }
      const data = await res.json();
      return { data, error: null };
    },

    getPublicUrl(path: string) {
      return { data: { publicUrl: `${API_BASE}/storage/v1/object/public/${bucket}/${path}` } };
    },

    async createSignedUrl(path: string, expiresIn: number) {
      try {
        const res = await apiFetch(`/storage/v1/object/sign/${bucket}/${path}`, {
          method: 'POST',
          body: JSON.stringify({ expiresIn }),
        });
        return { data: { signedUrl: res.signedUrl as string }, error: null };
      } catch (error: any) {
        return { data: null, error };
      }
    },

    async remove(paths: string[]) {
      try {
        const res = await apiFetch(`/storage/v1/object/${bucket}`, {
          method: 'DELETE',
          body: JSON.stringify({ prefixes: paths }),
        });
        return { data: res.data ?? paths, error: null };
      } catch (e: any) {
        return { data: null, error: e };
      }
    },
  };
}

const storage = { from: storageFrom };

// ============================================================================
// CHANNEL — mirrors api.channel(name).on(...).subscribe()
// ============================================================================
type ChannelCallback = (status: 'SUBSCRIBED' | 'CHANNEL_ERROR' | 'TIMED_OUT' | 'CLOSED') => void;

/**
 * Map a postgres_changes handler's registered table to the WS channel names the
 * backend fans that table's NOTIFY events out to (server REALTIME_CHANNELS).
 * Used to drop cross-channel leaks: the backend pushes a table's events to
 * per-entity channels (e.g. every live-chat insert also lands on
 * 'live-likes-<id>'), and handlers must only fire on their own table's
 * channels.
 */
const TABLE_CHANNEL_PREFIXES: Record<string, string[]> = {
  likes: ['likes-'],
  comments: ['comments-'],
  notifications: ['notifications-changes', 'notifications-'],
  messages: ['messages-', 'conversations-updates'],
  conversations: ['conversations-'],
  live_chat_messages: ['live-chat-', 'live-likes-'],
  live_chat_bans: ['live-bans-'],
  profiles: ['presence-'],
  live_rooms: ['live-room-'],
};

/**
 * Parse a api realtime filter string like `live_id=eq.<uuid>` into
 * { column, op, value }. Handles quoted values and embedded `or(...)` /
 * comma-separated lists conservatively (returns null when not simple).
 */
function parseFilterString(filter?: string): { column: string; op: string; value: string } | null {
  if (!filter) return null;
  const m = /^([A-Za-z_][A-Za-z0-9_]*)=(?:not\.)?(eq|neq|lt|lte|gt|gte|in|is)\.(.+)$/.exec(filter.trim());
  if (!m) return null;
  return { column: m[1], op: m[2], value: m[3].replace(/^"|"$/g, '') };
}

class Channel {
  private name: string;
  private ws: WebSocket | null = null;
  private handlers: Array<{ type: string; filter?: any; callback: (payload: any) => void }> = [];
  private presenceHandlers: Array<{ event: string; callback: (payload: any) => void }> = [];
  private broadcastHandlers: Array<{ event: string; callback: (payload: any) => void }> = [];
  private subscribeCallback?: ChannelCallback;
  private presenceData: any = null;
  private subscribed = false;

  constructor(name: string) { this.name = name; }

  on(type: string, filterOrEvent: any, callback?: (payload: any) => void): this {
    // Support both 2-arg (type, callback) and 3-arg (type, filter, callback) signatures.
    // When called with 2 args, filterOrEvent is actually the callback.
    if (callback === undefined && typeof filterOrEvent === 'function') {
      callback = filterOrEvent;
      filterOrEvent = type === 'postgres_changes' ? { event: '*' } : { event: 'sync' };
    }
    if (type === 'postgres_changes') {
      this.handlers.push({ type, filter: filterOrEvent, callback: callback! });
    } else if (type === 'presence') {
      this.presenceHandlers.push({ event: filterOrEvent?.event || 'sync', callback: callback! });
    } else if (type === 'broadcast') {
      this.broadcastHandlers.push({ event: filterOrEvent?.event, callback: callback! });
    }
    return this;
  }

  subscribe(callback?: ChannelCallback): this {
    this.subscribeCallback = callback;
    const token = getToken();
    const url = `${WS_BASE}?token=${encodeURIComponent(token || '')}`;
    this.ws = new WebSocket(url);

    this.ws.onopen = () => {
      this.ws!.send(JSON.stringify({ type: 'subscribe', channel: this.name }));
      this.subscribed = true;
      this.subscribeCallback?.('SUBSCRIBED');
    };

    this.ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === 'postgres_changes') {
          for (const h of this.handlers) {
            if (h.type !== 'postgres_changes') continue;
            // Match event type ('*' = all).
            const filterEvent = h.filter?.event;
            if (filterEvent && filterEvent !== '*' && filterEvent !== msg.event) continue;
            // Match the registered table against this channel's name. The
            // backend fans a table's NOTIFY events out to per-entity channels
            // derived from the channel naming convention, and some channels
            // carry events for the same table used by several features (e.g.
            // 'live-likes-<id>' and 'live-chat-<id>' both receive every
            // live_chat_messages INSERT). Without this check a handler would
            // fire for messages belonging to other channels/tables.
            const filterTable = h.filter?.table;
            if (filterTable) {
              const prefixes = TABLE_CHANNEL_PREFIXES[filterTable];
              if (prefixes && prefixes.length && !prefixes.some((p) => this.name.startsWith(p))) continue;
            }
            // Match the filter predicate against the row (e.g.
            // 'live_id=eq.<uuid>'), when both sides expose it.
            if (h.filter?.filter) {
              const cond = parseFilterString(h.filter.filter);
              const row = msg.payload?.new ?? msg.payload?.old;
              if (cond && row && typeof row === 'object') {
                const rowVal = row[cond.column];
                if (rowVal !== undefined && String(rowVal) !== cond.value) continue;
              }
            }
            h.callback({ eventType: msg.event, new: msg.payload.new, old: msg.payload.old, errors: [] });
          }
        } else if (msg.type === 'presence') {
          this._presenceState = msg.payload || {};
          for (const h of this.presenceHandlers) {
            if (h.event === 'sync') {
              h.callback({ presenceState: msg.payload });
            }
          }
        } else if (msg.type === 'broadcast') {
          for (const h of this.broadcastHandlers) {
            if (h.event === msg.event) {
              h.callback(msg.payload);
            }
          }
        }
      } catch {}
    };

    this.ws.onerror = () => {
      this.subscribeCallback?.('CHANNEL_ERROR');
    };

    this.ws.onclose = () => {
      this.subscribeCallback?.('CLOSED');
    };

    return this;
  }

  async track(data: any): Promise<this> {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'presence', action: 'track', channel: this.name, payload: data }));
      this.presenceData = data;
    }
    return this;
  }

  async untrack(): Promise<this> {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'presence', action: 'untrack', channel: this.name }));
    }
    return this;
  }

  send(payload: { type: 'broadcast'; event: string; payload: any }): this {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'broadcast', channel: this.name, event: payload.event, payload: payload.payload }));
    }
    return this;
  }

  unsubscribe(): this {
    if (this.ws) {
      // A socket still handshaking (CONNECTING) cannot be closed cleanly:
      // close() aborts it and the browser logs "WebSocket is closed before the
      // connection is established" (InvalidStateError). Defer the close until
      // the handshake settles, and never send on a non-OPEN socket.
      const ws = this.ws;
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'unsubscribe', channel: this.name }));
        ws.close();
      } else if (ws.readyState === WebSocket.CONNECTING) {
        ws.addEventListener('open', () => ws.close(), { once: true });
        ws.addEventListener('error', () => ws.close(), { once: true });
      }
      this.ws = null;
    }
    return this;
  }

  /** Returns the current presence state for this channel (sync snapshot). */
  presenceState(): Record<string, any[]> {
    return this._presenceState || {};
  }
  private _presenceState: Record<string, any[]> = {};
}

function channel(name: string): Channel {
  return new Channel(name);
}

// ============================================================================
// RPC — mirrors api.rpc(fn, params)
// ============================================================================
async function rpc<T = any>(fn: string, params: Record<string, any> = {}): Promise<{ data: T; error: any }> {
  try {
    const data = await apiFetch(`/rpc/${fn}`, { method: 'POST', body: JSON.stringify(params) });
    return { data: data as T, error: null };
  } catch (error) {
    return { data: null as any, error };
  }
}

// ============================================================================
// CHANNEL HELPER — getChannelNames (for postgres_changes routing)
// ============================================================================
// The backend routes NOTIFY events to WS channels by name. The frontend
// subscribes to channels like "messages-<conversationId>" or "likes-<postId>".
// The channel name is set by the frontend code directly.

// ============================================================================
// FUNCTIONS — mirrors api.functions.invoke(name, { body })
// Used by admin panels to call edge-function-equivalent endpoints.
// ============================================================================
const functions = {
  async invoke(name: string, opts: { body?: any; headers?: Record<string, string>; method?: string } = {}): Promise<{ data: any; error: any }> {
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
      const token = getToken();
      if (token) headers['Authorization'] = `Bearer ${token}`;
      // Map admin helper names to Express /admin routes
      const routeMap: Record<string, string> = {
        'admin-stats': 'stats',
        'admin-users': 'users',
        'admin-data': 'data',
        'admin-settings': 'settings',
        'publish-scheduled-posts': 'publish-scheduled',
        'create-demo-accounts': 'demo-accounts',
        'seed-data': 'seed-data',
      };
      const route = routeMap[name] || name;
      const res = await fetch(`${API_BASE}/admin/${route}`, {
        method: opts.method || 'POST',
        headers,
        body: JSON.stringify(opts.body || {}),
      });
      if (!res.ok) {
        const text = await res.text();
        return { data: null, error: new Error(text) };
      }
      const data = await res.json();
      return { data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
};

// ============================================================================
// CHANNEL REGISTRY — for removeChannel()
// ============================================================================
const channelRegistry = new Map<string, Channel>();

function channelTracked(name: string, _opts?: any): Channel {
  const ch = new Channel(name);
  channelRegistry.set(name, ch);
  return ch;
}

function removeChannel(ch: Channel): void {
  ch.unsubscribe();
  // Remove from registry by matching
  for (const [name, c] of channelRegistry) {
    if (c === ch) {
      channelRegistry.delete(name);
      break;
    }
  }
}

// ============================================================================
// EXPORT — the `api` object
// ============================================================================
export const api = {
  auth,
  from,
  storage,
  channel: channelTracked,
  removeChannel,
  rpc,
  functions,
};

export type ApiClient = typeof api;
