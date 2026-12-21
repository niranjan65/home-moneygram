## OET Code Source: On App Mount (Cached)

The OET codes are **fetched on app mount** and then cached/stored, not fetched on demand per user interaction.

### How it works:

1. **Hook**: `useAppConfiguration` (in `apps/home/frontend/src/hooks/useAppConfiguration.js`)
   - Makes a single API call on mount: `/api/method/moneygram.moneygram.api.app_configuration.get_app_configuration`
   - Fetches all POT (Proof of Travel) records from the `App Configuration` doctype's `purpose_of_travel` child table
   - Extracts `oet_code` and `purpose_of_travel` from each record

2. **API**: `get_app_configuration` (in `apps/moneygram/moneygram/moneygram/api/app_configuration.py`)
   - Calls `frappe.get_single("App Configuration")`
   - Returns the `purpose_of_travel` child table rows
   - Each row has fields: `oet_code`, `purpose_of_travel`, `description`

3. **Storage**: The options are stored in React state via `useState` and persist for the app session
   - State shape: `{ loading, error, potOptions: [{code, label, description, purpose}] }`
   - Once loaded, the data is reused across all components that use this hook (`DealerPersonalInfoSection`, `ExchangeSection`, etc.)

### Where it's used:

- **DealerPersonalInfoSection.jsx** (line 82): `const { potOptions, loading: potLoading, error: potError } = useAppConfiguration();`
- **ExchangeSection.jsx** (line 38): Same hook usage
- The OET `<select>` field maps over `potOptions` to populate `<option>` elements (seen in `DealerPersonalInfoSection.jsx` line 988)

### Summary:
- ✅ **Fetched once** on app mount
- ✅ **Cached in hook state** - available globally
- ✅ **No on-demand API calls** after initial load
- ✅ Shows "Loading..." state (`potLoading`) while fetching
- ✅ Shows error state (`potError`) if fetch fails


The OET codes are **fetched on app mount and cached**, not fetched on demand per interaction.

**Summary of the flow:**

1. **`useAppConfiguration` hook** makes a single API call to `/api/method/moneygram.moneygram.api.app_configuration.get_app_configuration` when the component mounts (empty `[]` dependency array)

2. The API returns all POT (Proof of Travel) records from the `App Configuration` doctype's child table

3. The hook processes and caches the options in React state: `{ loading, error, potOptions: [{code, label, description, purpose}] }`

4. Once loaded, the same cached data is reused across all components (`DealerPersonalInfoSection`, `ExchangeSection`, etc.) - no additional API calls are made

5. The OET `<select>` field simply maps over the cached `potOptions` to populate the dropdown

This means the OET codes are loaded once when the app starts, and the dropdown options are available instantly for all subsequent interactions without additional network requests.

---

Based on my investigation of `RbfComplianceSection.jsx`, **yes - the purpose of transaction is fetched on demand**, not cached on app mount like the OET codes.

## How Purpose of Transaction is Fetched:

### 1. **API Call on Demand** (lines 146-157 in RbfComplianceSection.jsx)
```javascript
useEffect(() => {
  const query = new URLSearchParams({ transaction_type: transactionType, transaction_direction: direction });
  fetch(`/api/method/moneygram.moneygram.api.rbf_compliance.get_configuration?${query}`, { credentials: 'include' })
    .then(result => setConfig(result.message || { enabled: false, purposes: [], documents: [] }))
}, [transactionType, direction]);
```

This fetches from: `/api/method/moneygram.moneygram.api.rbf_compliance.get_configuration?transaction_type=MONEY_EXCHANGE&transaction_direction=SEND`

### 2. **Populates the Dropdown** (lines 493-506)
The `<select>` for "Purpose of Transaction" is populated from the fetched `config.purposes`:
```jsx
<select>
  <option value="">Select Purpose of Transaction</option>
  {(config.purposes || []).map(item => (
    <option key={item.name} value={item.name}>
      {item.purpose_code} — {item.purpose_name}
    </option>
  ))}
</select>
```

### 3. **Trigger Conditions**
The fetch happens when:
- `transactionType` changes (MONEY_EXCHANGE vs MONEY_TRANSFER)
- `direction` changes (SEND vs RECEIVE)

### 4. **API Endpoint** (`rbf_compliance.py`)
- Queries `RBF Exchange Purpose` DocType
- Filters by `is_active=1` and `transaction_type`
- Returns purposes relevant to the specific transaction type/direction

---

## Comparison: OET vs Purpose of Transaction

| Aspect | OET Codes | Purpose of Transaction |
|--------|-----------|----------------------|
| **Fetch Timing** | On app mount (once) | On demand (per transaction type) |
| **Cache** | Cached in React state globally | Fetched per component instance |
| **API** | `/api/method/moneygram.moneygram.api.app_configuration.get_app_configuration` | `/api/method/moneygram.moneygram.api.rbf_compliance.get_configuration` |
| **Dependency** | App Configuration doctype | RBF Exchange Purpose DocType + transaction type |
| **Update Frequency** | Never after initial load | Every time transaction type changes |

So the **Purpose of Transaction is definitely fetched on demand** - each time the transaction type changes, the available purposes are re-fetched from the server to show only the relevant options for that transaction type.