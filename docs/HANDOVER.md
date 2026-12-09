# Home App (MH Money Express Frontend & Web Portal) — Project Handover & Developer Guide

> **Production v1 (30 November 2026):** Branch `production-v1` contains the compiled production portal and current transaction, Cash Counter, reporting, RBF, phone-validation, and stock-error handling changes. Deploy it with the matching Moneygram branch and follow [PRODUCTION_DEPLOYMENT.md](PRODUCTION_DEPLOYMENT.md).

> **Current cross-application handover:** Read `/home/erpnext/frappe-mmel/MMEL_CURRENT_HANDOVER.md` first. It records the live November 2026 RBF/sanctions state and current dirty branches. This file remains detailed background.

> **Site policy (5 November 2026):** `rbf-test.local` has been deleted. Use only `mmel.local`, and never create a Frappe site or database without the user's explicit permission. Prefer preview-only checks unless a state-changing test is separately approved.

## 1. Executive Summary & Purpose

The **Home** application (`apps/home`) is a high-performance Single Page Application (SPA) built using **React 19**, **Vite**, and **Tailwind CSS**, integrated into the **Frappe / ERPNext** backend framework. It serves as the primary teller, cashier, dealer, and customer-facing portal for **MH Money Express (MMEL)**, providing:

1. **Money Transfers (`/money-transfer`)**: Remittance transaction entry with customer lookup, real-time Annual FX & MoneyGram limit checks, optional cash denomination tallying, and professional thermal receipt printing.
2. **Retail Currency Exchange / Forex (`/exchange`)**: Multi-currency Buy and Sell operations with live ERPNext daily master rates, auto-calculated conversions, Reserve Bank of Fiji (RBF) compliance checks, and thermal receipt generation.
3. **Dealer Exchange (`/dealer-exchange`)**: Wholesale foreign currency exchange for commercial dealers with custom rates and settlement tracking.
4. **Reports & Branch Analytics (`/report`)**:
   - **Transaction Records**: Multi-transaction federated view (Retail FX, Dealer FX, Money Transfer) with dedicated transaction type switcher, strict status filter (Paid, Cancelled, All), searchable Customer link filter, and Branch Location selector.
   - **Day End Closing Report**: Teller reconciliation and OET summary by date.
   - **Currency Stock**: Vault inventory balances, valuation rates, and note/coin tallies by currency.
5. **Brand Landing Page (`/` and `/home`)**: Modern zig-zag alternating layout in signature MH Red (`#E00000`) and carbon obsidian theme, featuring a live currency calculator, interactive service showcase, and real-time exchange rate table.

---

## 🌟 New Updated Features & Frontend Architecture Changes (Latest Release)

This section highlights the critical frontend upgrades, bug fixes, and workflow enhancements implemented across the MH Money Express web portal.

### 1. Dynamic Purchase vs. Sales Invoice Support (`TransferSuccess.jsx`)
- **Dual Invoice Pipeline**:
  - For **BUY** transactions, the backend provisions a `Purchase Invoice` (`ACC-PINV-.YYYY.-`) linked to the customer's matching `Supplier` record.
  - For **SELL** transactions, the backend provisions a `Sales Invoice` (`CX-.#####`) linked to the `Customer`.
- **Intelligent Resource Fetching**:
  - `TransferSuccess.jsx` now uses dynamic fallback resolution: it queries `/api/resource/Sales Invoice/...` first, and if 404 or missing, queries `/api/resource/Purchase Invoice/...`.
  - Accurately passes invoice records, customer/supplier profiles, and line-item details to success dialogs and printable receipts.

### 2. Dual-Mode Thermal & PDF Receipt Printing (`SalesInvoice.jsx`)
- **Smart Party & Document Heading Detection**:
  - `SalesInvoice.jsx` inspects whether `invoiceData.supplier` is populated:
    - **BUY Transactions**: Heading dynamically prints **`Purchase Invoice`**, and counterparty label displays **`Supplier:`** with the supplier's name and code.
    - **SELL Transactions**: Heading dynamically prints **`Sales Invoice`**, and counterparty label displays **`Customer:`** with the customer's name and code.
  - Correctly renders foreign currency denominations received or issued, exchange rate valuation, and local currency FJD cash totals.

### 3. Dynamic WebSocket Host Resolution (Mixed Content Fix)
- **Eliminated Hardcoded IP**:
  - Replaced hardcoded insecure socket URL (`ws://187.127.109.162:5000`) in `TransferSuccess.jsx` with dynamic runtime resolution:
    ```javascript
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = window.location.hostname;
    const socketUrl = `${protocol}//${host}:5000`;
    ```
  - Eliminates browser Mixed Content blocks on SSL/HTTPS production deployments (`https://moneygram.advtinni.com`).

### 4. Client-Side Image Resizing & Compression (HTTP 413 Fix)
- **Problem**: Uploading raw, uncompressed KYC scans or high-res smartphone photos (e.g. 2MB–10MB) resulted in `HTTP 413 Request Entity Too Large` rejections from Nginx.
- **Solution**: Added automated client-side canvas downscaling and compression before calling `upload_file`. Images are scaled to a max dimension of 1600px and JPEG quality 0.82, keeping payload sizes comfortably below 600 KB without sacrificing legibility of passport or ID text.

### 5. Unified Transaction Records Integration (`Reports.jsx`)
- **Seamless Display of BUY and SELL Invoices**:
  - The federated transaction records view now surfaces both `Purchase Invoice` (for BUY Forex) and `Sales Invoice` (for SELL Forex) under the Transaction Records table.
  - Status filters (`Paid`, `Cancelled`, `All`), Customer filters, and Branch Location filters apply seamlessly across both invoice types.

---

## 2. Repository & Remote Configuration

- **Repository Directory**: `/home/erpnext/frappe-mmel/apps/home`
- **Git Remote**: `upstream`
- **Git URL**: `https://github.com/niranjan65/home-moneygram.git`
- **Active Branch**: `main`

---

## 3. Directory Structure & Key Files

```text
apps/home/
├── HANDOVER.md                           <-- Primary developer handover documentation
├── README.md                             <-- Quick-start and app overview
├── pyproject.toml                        <-- Python packaging metadata for Frappe app
├── home/                                 <-- Frappe Python backend wrapper
│   ├── hooks.py                          <-- Frappe hooks and routing
│   ├── modules.txt
│   ├── public/
│   │   └── frontend/                     <-- Production Vite bundle (assets, JS, CSS, images)
│   └── www/
│       └── home.html                     <-- Frappe web template entry (auto-synced from dist)
└── frontend/                             <-- React SPA Source Code
    ├── package.json                      <-- Dependencies & build scripts
    ├── vite.config.js                    <-- Vite configuration (base: /assets/home/frontend/)
    ├── index.html                        <-- HTML template
    └── src/
        ├── App.jsx                       <-- Client-side routing (<BrowserRouter basename="/home">)
        ├── main.jsx                      <-- React root mount point
        ├── context/
        │   ├── SettingsContext.jsx       <-- User profile, branch warehouses, theme, session
        │   ├── ExchangeContext.jsx       <-- Multi-step exchange flow state
        │   └── UserContext.jsx           <-- Frappe authenticated teller user state
        ├── components/
        │   ├── layout/Navbar.jsx         <-- Top navigation bar with active tab high-contrast styling
        │   ├── layout/Footer.jsx         <-- MH Money Express footer with RBF regulatory declaration
        │   ├── MoneyTransferInvoice.jsx  <-- Printable Money Transfer receipt (words & cents, 12h time)
        │   ├── ThermalReceiptPrint.jsx   <-- Thermal POS receipt printer for Forex
        │   ├── DenominationPanel.jsx     <-- Note and coin counting interface
        │   ├── SoldiLanding.jsx          <-- Modern landing page with alternating zig-zag layout
        │   ├── SoldiExchangeForm.jsx     <-- Currency converter card
        │   ├── SoldiAboutSection.jsx     <-- About MH Money Express section
        │   ├── SoldiRatesSection.jsx     <-- Real-time rates table with currency search
        │   ├── why-choose-us.jsx         <-- Value proposition grid
        │   ├── ProtectedRoute.jsx        <-- Session route guard
        │   └── PublicRoute.jsx           <-- Guest route guard
        ├── features/exchange/            <-- Currency Exchange feature slice
        │   ├── components/
        │   │   ├── ReceiverForm.jsx      <-- Main customer retail exchange form
        │   │   ├── DealerForm.jsx        <-- Dealer exchange form
        │   │   └── sections/
        │   │       ├── ExchangeSection.jsx    <-- Rate banner & conversion math
        │   │       ├── GovernmentIdSection.jsx<-- Customer lookup, 3-limit rules & RBF compliance
        │   │       └── SourcePurposeSection.jsx
        │   ├── hooks/
        │   │   ├── useCustomer.js        <-- Customer search by ID/DOB & limit auto-fill
        │   │   ├── useERPNextRates.js    <-- Daily buying/selling rate fetcher
        │   │   └── useExchangeCalculation.js <-- Forex arithmetic (sendAmount / effectiveRate)
        │   └── api/
        │       ├── createMoneyTransfer.js
        │       ├── createCurrencyExchange.js
        │       └── customer.js
        └── pages/
            ├── MoneyTransfer.jsx         <-- Money Transfer page with customer limits sidebar
            ├── MoneyExchange.jsx         <-- Retail Forex Buy/Sell page
            ├── DealerExchange.jsx        <-- Dealer wholesale exchange page
            ├── Reports.jsx               <-- Transaction records, Day-end closing & currency stock
            ├── Stocks.jsx                <-- Vault currency inventory
            ├── Login.jsx                 <-- Teller authentication
            └── TransactionHistory.jsx
```

---

## 4. Key Workflows & Architectural Decisions

### 4.1. Money Transfer Remittance Workflow (`MoneyTransfer.jsx`)
- **Unified Customer Search & Auto-Fill (No Radio Buttons)**:
  - Tellers search customers seamlessly in real time by Customer ID, Full Name, Phone, Government ID, or Date of Birth.
  - The form eliminates awkward "New Customer" vs "Existing Customer" radio buttons: selecting a customer automatically hydrates their profile, KYC documents, and current regulatory limits.
  - For new customers, the system automatically fetches the next sequential customer identifier in `ME0001` format (`MEXXXX`) from `moneygram.moneygram.api.get_transactions.generate_unique_customer_id`.
- **Customer Currency Limits Sidebar**:
  - Positioned outside the main form in a dedicated sticky right-hand column (`lg:col-span-4 lg:sticky lg:top-8`).
  - Displays the **Annual FX & MoneyGram Limit** (`custom_annual_fx_and_moneygram_limit`).
  - Leaves the left-hand form (`lg:col-span-8`) clean and undisturbed in a responsive 2-column layout.
- **Cash Denomination Toggle (`enable_currency_denomination`)**:
  - **Cash Denominations Enabled**: Teller inputs physical notes and coins. The total entered must equal the transfer amount.
  - **Cash Denominations Disabled**: Tellers can submit remittances without entering cash breakdown. The backend handles this gracefully without creating unnecessary Stock Entries.
- **Stock Validation Logic**:
  - **Send (Inward Remittance)**: Stock validation is skipped (`runStockCheck` returns `true`) because customer cash enters the teller drawer, increasing inventory.
  - **Receive (Payout)**: If cash denominations are enabled, stock is validated against ERPNext `Bin` records to prevent overdrafts.
- **Confirmation & Success State**:
  - Displays clean confirmation with formatted currency and amount (`Your transfer of FJD 1,231.00 has been securely processed.`).
  - Customer name and transaction reference are highlighted.
- **Printable Receipt (`MoneyTransferInvoice.jsx`)**:
  - Formatted for POS thermal printers and standard printers.
  - Formats date as `DD/MM/YYYY` and time in clean **12-hour AM/PM format** (`hh:mm:ss AM/PM`), completely stripping internal microseconds.
  - Converts numbers to words (e.g., `One Thousand Two Hundred Thirty One Dollars and Zero Cents Only`).
  - Raw internal customer ID is hidden on customer copy for privacy and professional formatting.

### 4.2. Retail Currency Exchange (Forex) Workflow (`MoneyExchange.jsx`)
- **Customer Lookup & Sequential ID Provisioning**:
  - Seamless lookup in `GovernmentIdSection.jsx` without radio buttons.
  - New customers are provisioned with sequential `MEXXXX` identifiers (e.g. `ME0001`, `ME0002`...).
- **Rate Source**: Fetched daily from ERPNext `Currency Master Data` via `moneygram.api.get_currency_exchange_rate`.
- **Branch-Specific Cash Routing**:
  - Payment Entries created by the exchange submission automatically post against the teller's branch cash drawer account configured in `App Configuration.warehouse_accounts`.
- **Conversion Math** (in `useExchangeCalculation.js`):
  - **BUY (Customer sells foreign currency, MH pays FJD)**:
    $$\text{receiverAmount (FJD)} = \text{roundTo5Cents}\left(\frac{\text{sendAmount}}{\text{buyingRate}}\right)$$
  - **SELL (Customer buys foreign currency, MH receives FJD)**:
    $$\text{receiverAmount (FJD)} = \text{roundTo5Cents}\left(\frac{\text{sendAmount}}{\text{sellingRate}}\right)$$
- **Regulatory Triggers (Reserve Bank of Fiji)**:
  - If `Available FX Balance` $\le 0$ or $<$ amount: Requires **RBF Approval ID**.
  - If `Annual FX & MG Limit` $\le 0$ or $<$ amount: Requires **Customer TIN Number**.
  - If `Annual Compliance Limit` $\le 0$ or $<$ amount: Requires an uploaded **Tax Clearance Certificate from RBF**.

### 4.3. Transaction Records Report (`Reports.jsx`)
- **Unified Multi-Transaction Query (`get_all_transactions`)**:
  Federates three transaction sources into a single table:
  1. **Retail Currency Exchange**: Sales Invoices linked to `Currency Exchange For Customer`.
  2. **Dealer Exchange**: Wholesale transactions from `Currency Exchange For Dealer`.
  3. **Money Transfer**: Remittances from `Money Transfer` DocType.
- **Status Filter**:
  - `Paid`: Strictly filters submitted/paid transactions (`docstatus = 1`).
  - `Cancelled`: Strictly filters cancelled transactions (`docstatus = 2`).
  - `All`: Returns both active and cancelled transactions (`docstatus IN (1, 2)`).
- **Searchable Customer Link Filter**:
  - Uses `CustomerLinkFilter` dropdown backed by `get_customers_list`.
  - Searches by customer full name or ERPNext customer ID (`Debrup Singha` or `Debrup Singha_2001-02-10`).
- **Branch Location Filter (Replaced "Warehouse")**:
  - All user-facing labels renamed from `Warehouse` to **`Branch Location`** across table headers, dropdowns, search placeholders, CSV export headers, stock views, and receipts.
  - Dropdown defaults to **`All Branch Locations`**, allowing tellers and managers to inspect transactions across all branches or filter by their specific branch.
- **Defensive Client-Side Filtering**:
  - `filtered = rows.filter(...)` applies local filter checks on `selectedStatus`, `selectedType`, `selectedWarehouse`, and `selectedCustomer` as a safety layer so that changing dropdowns instantly updates the view without lag or stale rows.
- **Removed Outstanding Amount**:
  - The Outstanding Amount column and all outstanding calculations were completely removed from the report and CSV exports as transactions are paid upon settlement.
- **Type Badge Reliability**:
  - Type column includes robust fallback rendering (`Currency Exchange`, `Dealer Exchange`, or `Money Transfer`), ensuring badges are never blank.

---

## 5. Build & Deployment Procedure

### 5.1. Standard Frontend Build
Whenever making edits in `apps/home/frontend/`:
```bash
# 1. Navigate to the frontend directory
cd /home/erpnext/frappe-mmel/apps/home/frontend

# 2. Compile production bundle
npm run build
# Note: npm run build automatically runs:
# vite build --base=/assets/home/frontend/ && cp ../home/public/frontend/index.html ../home/www/home.html

# 3. Clear Frappe site cache
bench --site mmel.local clear-cache
```

### 5.2. Verification in Browser
- Open: `http://<server-ip>:83/home` or `http://mmel.local:83/home`
- Always perform a hard refresh (`Ctrl + Shift + R` or `Cmd + Shift + R`) to ensure the browser loads the new hashed Vite bundle.

---

## 6. Multi-Bench Synchronization

The production server hosts two benches:
- **`frappe-mmel`**: Active production bench on Port 83 (`mmel.local`). All daily work is done here.
- **`frappe-bench`**: Secondary bench on Port 80/81 (`adv.abhirup.moneygram`).

If syncing changes from `frappe-mmel` to `frappe-bench`:
```bash
# 1. Sync modified frontend source files
rsync -av /home/erpnext/frappe-mmel/apps/home/frontend/src/ /home/erpnext/frappe-bench/apps/home/frontend/src/

# 2. Build in frappe-bench
cd /home/erpnext/frappe-bench/apps/home/frontend && npm run build
bench --site adv.abhirup.moneygram clear-cache
```

---

## 7. Developer Rules & Gotchas

1. **Do Not Edit `home/www/home.html` Directly**:
   `home.html` is an auto-generated entry point created by Vite and copied by `yarn copy-html-entry`. Always edit `frontend/index.html` or source React components.
2. **Vite Base Path**:
   `vite.config.js` uses `--base=/assets/home/frontend/`. Do not remove or change this path; Frappe desk and web routing rely on it for static asset delivery.
3. **React Router Basename**:
   The router root is `<BrowserRouter basename="/home">`. All internal `<Link>` and `navigate()` paths must be relative to `/home`.
4. **Denomination Sum Validation**:
   When `enable_currency_denomination` is enabled in Money Transfer, the sum of `denomination * qty` MUST match the transaction amount before submission is allowed.
