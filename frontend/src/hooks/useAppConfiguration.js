import { sessionFetch as fetch } from "../api/sessionClient.js";
import { useState, useEffect } from 'react';

export function useAppConfiguration() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [potOptions, setPotOptions] = useState([]);

  useEffect(() => {
    async function fetchConfig() {
      try {
        setLoading(true);
        const potRes = await fetch("/api/method/moneygram.moneygram.api.app_configuration.get_app_configuration");

        if (potRes.ok) {
          const data = await potRes.json();
          const options = (data?.message || [])
            .filter(item => item.doctype === 'POT' && item.oet_code)
            .map(item => ({
              code: item.oet_code,
              label: `${item.oet_code} - ${item.purpose_of_travel}`,
              description: item.description,
              purpose: item.purpose_of_travel
            }))
            .sort((a, b) => parseInt(a.code) - parseInt(b.code));
          setPotOptions(options);
        }
      } catch (err) {
        console.error("[useAppConfiguration]", err);
        setError(err.message ?? "Failed to load App Configuration");
      } finally {
        setLoading(false);
      }
    }

    fetchConfig();
  }, []);

  return { loading, error, potOptions };
}

let cachedMoneyFieldLimit = null;
let moneyFieldLimitPromise = null;

export function useAppMoneyFieldLimit() {
  const [loading, setLoading] = useState(cachedMoneyFieldLimit === null);
  const [error, setError] = useState(null);
  const [fieldLimits, setFieldLimits] = useState(() => (cachedMoneyFieldLimit !== null ? cachedMoneyFieldLimit : {}));

  useEffect(() => {
    if (cachedMoneyFieldLimit !== null) {
      setFieldLimits(cachedMoneyFieldLimit);
      setLoading(false);
      return;
    }

    let isMounted = true;

    async function fetchConfig() {
      try {
        setLoading(true);
        if (!moneyFieldLimitPromise) {
          moneyFieldLimitPromise = fetch("/api/method/moneygram.moneygram.api.app_configuration.get_global_money_field_limit")
            .then(async (potRes) => {
              if (potRes.ok) {
                const data = await potRes.json();
                return data?.message !== undefined ? data.message : {};
              }
              return {};
            })
            .catch((err) => {
              moneyFieldLimitPromise = null;
              throw err;
            });
        }

        const options = await moneyFieldLimitPromise;
        cachedMoneyFieldLimit = options;
        if (isMounted) {
          setFieldLimits(options);
        }
      } catch (err) {
        console.error("[useAppConfiguration]", err);
        if (isMounted) {
          setError(err.message ?? "Failed to load App Configuration");
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    }

    fetchConfig();

    return () => {
      isMounted = false;
    };
  }, []);

  return { loading, error, fieldLimits };
}