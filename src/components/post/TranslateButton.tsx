import { useState } from 'react';

const API = import.meta.env.VITE_API_URL || '';

interface TranslateResponse {
  translated?: string;
}

interface TranslateButtonProps {
  /** Original text to translate. */
  text: string;
}

type ViewState = 'idle' | 'loading' | 'translated';

/**
 * Instagram-style "See translation" toggle.
 *
 * Translates the given text to English via POST /translate (no auth
 * required) and caches the result in component state. The original text
 * stays visible; when translated, a "See original" toggle switches back
 * without re-fetching. On error or when the provider returns the text
 * unchanged, nothing extra is shown (the original is kept silently).
 */
export default function TranslateButton({ text }: TranslateButtonProps) {
  const [view, setView] = useState<ViewState>('idle');
  const [translated, setTranslated] = useState<string | null>(null);

  const handleToggle = async () => {
    // Toggle back to the original without re-fetching.
    if (view === 'translated') {
      setView('idle');
      return;
    }
    // Already fetched previously — just show the cached translation.
    if (translated !== null) {
      setView('translated');
      return;
    }

    setView('loading');
    try {
      const res = await fetch(`${API}/translate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, target: 'en' }),
      });
      if (!res.ok) throw new Error(`Translate failed: ${res.status}`);
      const data = (await res.json()) as TranslateResponse;
      const value = typeof data.translated === 'string' ? data.translated.trim() : '';
      // Empty or unchanged translation -> silently keep the original.
      if (!value || value === text.trim()) {
        setView('idle');
        return;
      }
      setTranslated(value);
      setView('translated');
    } catch {
      // Silent failure: keep the original text.
      setView('idle');
    }
  };

  if (!text.trim()) return null;

  return (
    <div className="mt-0.5">
      {view === 'translated' && translated !== null && (
        <p className="text-sm text-foreground whitespace-pre-wrap break-words">
          {translated}
        </p>
      )}
      {view === 'loading' ? (
        <span className="text-xs text-muted-foreground">Translating…</span>
      ) : (
        <button
          type="button"
          onClick={handleToggle}
          className="text-xs font-semibold text-muted-foreground hover:text-foreground btn-press transition-colors"
        >
          {view === 'translated' ? 'See original' : 'See translation'}
        </button>
      )}
    </div>
  );
}
