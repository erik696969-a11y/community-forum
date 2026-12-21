'use client';

// Keď je aplikácia pripnutá na ploche telefónu, ostáva otvorená aj po novom nasadení
// a ukazuje starú verziu. Pri návrate do aplikácie (a každých 15 minút) sa pozrieme
// na /api/version; ak je nová verzia, stránku obnovíme. Ak má človek rozpísaný text,
// neobnovujeme sami, iba ukážeme pruh „Nová verzia – obnoviť“.

import { useEffect, useState } from 'react';

const CURRENT = process.env.NEXT_PUBLIC_APP_VERSION || 'dev';
const LABEL = {
  en: 'A new version of the app is ready. Tap to update.',
  es: 'Hay una nueva versión de la aplicación. Toque para actualizar.',
  fr: 'Une nouvelle version est disponible. Touchez pour mettre à jour.',
  de: 'Eine neue Version ist verfügbar. Tippen zum Aktualisieren.',
};

function hasTypedText() {
  return [...document.querySelectorAll('textarea, input:not([type]), input[type="text"], input[type="search"]')].some(
    (el) => (el.value || '').trim() !== ''
  );
}

export default function UpdateChecker() {
  const [stale, setStale] = useState(false);

  useEffect(() => {
    if (CURRENT === 'dev') return undefined;
    let busy = false;
    async function check() {
      if (busy || document.visibilityState !== 'visible') return;
      busy = true;
      try {
        const res = await fetch('/api/version', { cache: 'no-store' });
        const { version } = await res.json();
        if (version && version !== 'dev' && version !== CURRENT) {
          if (hasTypedText()) setStale(true);
          else window.location.reload();
        }
      } catch {
        // bez siete nič nerobíme
      } finally {
        busy = false;
      }
    }
    check();
    const onVisible = () => check();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    const timer = setInterval(check, 15 * 60 * 1000);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
      clearInterval(timer);
    };
  }, []);

  if (!stale) return null;
  const lang = (typeof navigator !== 'undefined' && navigator.language ? navigator.language.slice(0, 2) : 'en').toLowerCase();
  return (
    <button
      type="button"
      onClick={() => window.location.reload()}
      className="fixed top-0 inset-x-0 z-50 bg-harbor text-white text-sm font-semibold px-4 py-3 text-center print:hidden"
      style={{ paddingTop: 'calc(env(safe-area-inset-top) + 0.75rem)' }}
    >
      {LABEL[lang] || LABEL.en}
    </button>
  );
}
