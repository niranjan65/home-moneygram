# Home Portal Production v2 Deployment

This document covers the React/Frappe portal on branch `production-v2`. Deploy it together with the Moneygram app branch of the same name.

## Included workflows

- Buy Forex and Sell Forex;
- Send Money and Receive Money;
- Dealer Exchange;
- Branch Transfer and Vault Transfer;
- Cash Counter opening, closing, recount, manager approval, and reports;
- transaction, stock, and Cash Counter reporting;
- RBF compliance capture and printable transaction documents.

## Backend dependency

The portal requires the `moneygram` app from `production-v2`. All master-data fixtures, roles, location mappings, denomination items, branch prices, compliance defaults, and negative-stock enforcement are owned by Moneygram. See `apps/moneygram/PRODUCTION_DEPLOYMENT.md`.

## Production build

```bash
cd /home/erpnext/frappe-mmel/apps/home
git fetch upstream
git switch production-v2
npm install
npm run build

cd /home/erpnext/frappe-mmel
bench --site <site-name> clear-cache
bench restart
```

`npm run build` creates the versioned JavaScript/CSS bundle under `home/public/frontend/` and copies the generated entry document to both `home/www/home.html` and `home/www/frontend.html`. The generated bundle and entry files are committed on the production branch.

## Required post-deployment verification

1. `/home` loads with HTTP 200 and no browser console errors.
2. Login returns the active user and permitted locations.
3. The selected navigation tab remains visually active when moving between Buy Forex and Sell Forex.
4. A closed location opens the Cash Counter opening-count screen before transaction entry.
5. A manager can see all permitted locations, pending approvals, and Cash Counter reports.
6. Buy/Sell/Send/Receive pages show a clear stock-availability message before or during submission when requested cash is unavailable.
7. Exact available stock can be used; a quantity above available stock is blocked.
8. Reports display Open Register/Close Register records and location filters correctly.
9. Receipts and invoices render dates, phone numbers, currency directions, and RBF details correctly.

## Operational data deliberately excluded

The Home repository contains no business fixtures. It never packages passwords, user assignments, customers, KYC uploads, rates, balances, stock quantities, or transaction history. Those records remain site data.

## Rollback

The frontend is a static versioned build. To roll back, select the previously approved Home commit, run `npm run build`, clear the site cache, and restart services. Backend rollback must use the matching Moneygram commit and must not reverse database migrations without a reviewed recovery plan.

## Production v2 notes — 30 November 2026

The production build includes the current Cash Counter UI, reports, manager approval views, phone/country validation work, stock error display, and transaction workflow fixes. It is compiled and verified together with the matching Moneygram production branch.
