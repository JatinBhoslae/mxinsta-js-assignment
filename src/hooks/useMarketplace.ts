import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';

/**
 * Creator marketplace data layer — talks to the dedicated /marketplace REST
 * routes (server/src/routes/marketplace.ts). Negotiation status flow:
 * pending -> accepted | declined | countered (creator) -> accepted | declined (brand).
 */

const API = import.meta.env.VITE_API_URL || '';

function authHeaders(): Record<string, string> {
  const token = typeof localStorage !== 'undefined' ? localStorage.getItem('mxinsta_token') : null;
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { ...authHeaders(), ...(init?.headers as Record<string, string> | undefined) },
  });
  if (!res.ok) {
    let msg = `Request failed: ${res.status}`;
    try {
      const body = await res.json();
      if (body?.error) msg = body.error;
    } catch {
      /* non-JSON error body */
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type OfferStatus = 'pending' | 'accepted' | 'declined' | 'countered';

export interface MarketplaceCreator {
  user_id: string;
  username: string;
  display_name?: string | null;
  avatar_url?: string | null;
  is_verified?: boolean;
  creator_category?: string | null;
  followers_count?: number | null;
  posts_count?: number | null;
  bio?: string | null;
  account_type?: string | null;
}

export interface OfferHistoryEntry {
  by: string;
  action: string;
  rate: number | null;
  message?: string | null;
  at: string;
}

export interface MarketplaceOffer {
  id: string;
  brand_id: string;
  creator_id: string;
  message?: string | null;
  rate?: number | string | null;
  status: OfferStatus;
  niche?: string | null;
  countered_by?: string | null;
  history?: OfferHistoryEntry[];
  created_at: string;
  updated_at: string;
  brand_username?: string;
  brand_display_name?: string | null;
  brand_avatar_url?: string | null;
  creator_username?: string;
  creator_display_name?: string | null;
  creator_avatar_url?: string | null;
  creator_is_verified?: boolean;
}

export interface CreatorFilters {
  niche?: string;
  search?: string;
  limit?: number;
}

export interface OfferFilters {
  niche?: string;
  minRate?: number;
  maxRate?: number;
  creator?: string;
  search?: string;
}

function toQuery(filters: object): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(filters)) {
    if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
  }
  const s = qs.toString();
  return s ? `?${s}` : '';
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

export function useMarketplaceCreators(filters: CreatorFilters = {}) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['marketplace', 'creators', filters],
    queryFn: () => api<MarketplaceCreator[]>(`/marketplace/creators${toQuery(filters)}`),
    enabled: !!user?.id,
  });
}

export function useMarketplaceOffers(filters: OfferFilters = {}) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['marketplace', 'offers', filters],
    queryFn: () => api<MarketplaceOffer[]>(`/marketplace/offers${toQuery(filters)}`),
    enabled: !!user?.id,
  });
}

// ---------------------------------------------------------------------------
// Mutations
// ---------------------------------------------------------------------------

export function useCreateOffer() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { creator_id: string; message?: string; rate?: number; niche?: string }) =>
      api<MarketplaceOffer>('/marketplace/offers', { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['marketplace', 'offers'] });
    },
  });
}

export type OfferAction = 'accept' | 'decline' | 'counter';

export function useRespondToOffer() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      action,
      rate,
      message,
    }: {
      id: string;
      action: OfferAction;
      rate?: number;
      message?: string;
    }) =>
      api<MarketplaceOffer>(`/marketplace/offers/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ action, rate, message }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['marketplace', 'offers'] });
    },
  });
}