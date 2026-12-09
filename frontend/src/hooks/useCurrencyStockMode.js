import { useEffect, useState } from 'react';
import { sessionFetch } from '../api/sessionClient';

export function useCurrencyStockMode() {
  const [enabled, setEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    const refresh = () => sessionFetch('/api/method/moneygram.currency_stock.get_mode')
      .then(r => { if (!r.ok) throw new Error('Unable to load currency stock mode'); return r.json(); })
      .then(r => { if (active) { setEnabled(Boolean(r.message?.enabled)); setLoading(false); } })
      .catch(() => { if (active) setLoading(false); });
    refresh();
    window.addEventListener('focus', refresh);
    return () => { active = false; window.removeEventListener('focus', refresh); };
  }, []);
  return { enabled, loading };
}
