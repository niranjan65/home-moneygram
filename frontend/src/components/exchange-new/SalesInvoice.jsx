import React, { useRef } from 'react';
import mhlogo from "../../assets/MH.png";

// ─── Number helpers ───────────────────────────────────────────────────────────
const fmt = (val, decimals = 2) =>
  Number(val || 0).toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

// ─── Convert number to words (including cents/decimals) ──────────────────────
const toWords = (num) => {
  const val = Number(num || 0);
  if (isNaN(val) || val === 0) return 'Zero Dollars Only';

  const ones = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
    'Seventeen', 'Eighteen', 'Nineteen'
  ];
  const tens = [
    '', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'
  ];

  const convert = (n) => {
    if (n < 20) return ones[n];
    if (n < 100) return tens[Math.floor(n / 10)] + (n % 10 ? ' ' + ones[n % 10] : '');
    if (n < 1000) return ones[Math.floor(n / 100)] + ' Hundred' + (n % 100 ? ' ' + convert(n % 100) : '');
    if (n < 1000000) return convert(Math.floor(n / 1000)) + ' Thousand' + (n % 1000 ? ' ' + convert(n % 1000) : '');
    if (n < 1000000000) return convert(Math.floor(n / 1000000)) + ' Million' + (n % 1000000 ? ' ' + convert(n % 1000000) : '');
    return convert(Math.floor(n / 1000000000)) + ' Billion' + (n % 1000000000 ? ' ' + convert(n % 1000000000) : '');
  };

  const absVal = Math.abs(val);
  const [dollarStr, centStr = '00'] = absVal.toFixed(2).split('.');
  const dollars = parseInt(dollarStr, 10);
  const cents = parseInt(centStr.slice(0, 2), 10);

  const parts = [];

  if (dollars > 0) {
    const dollarWord = convert(dollars);
    parts.push(`${dollarWord} ${dollars === 1 ? 'Dollar' : 'Dollars'}`);
  } else if (cents > 0) {
    parts.push('Zero Dollars');
  }

  if (cents > 0) {
    const centWord = convert(cents);
    parts.push(`and ${centWord} ${cents === 1 ? 'Cent' : 'Cents'}`);
  }

  if (parts.length === 0) {
    return 'Zero Dollars Only';
  }

  return parts.join(' ') + ' Only';
};

// ─── Helpers for Clean Date & Time ───────────────────────────────────────────
const formatInvoiceDate = (rawDate) => {
  if (!rawDate || rawDate === '—') return '—';
  const str = String(rawDate).trim();
  const datePart = (str.includes(' ') || str.includes('T')) ? str.split(/[\sT]/)[0] : str.split('.')[0];

  if (/^\d{2}[\/\-]\d{2}[\/\-]\d{4}$/.test(datePart)) {
    return datePart.replace(/-/g, '/');
  }

  const ymdMatch = datePart.match(/^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})$/);
  if (ymdMatch) {
    const [, year, month, day] = ymdMatch;
    return `${day.padStart(2, '0')}/${month.padStart(2, '0')}/${year}`;
  }

  const parsed = new Date(str);
  if (!isNaN(parsed.getTime())) {
    const d = String(parsed.getDate()).padStart(2, '0');
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    const y = parsed.getFullYear();
    return `${d}/${m}/${y}`;
  }

  return datePart;
};

const formatInvoiceTime = (rawTime, fallbackDatetime) => {
  let timeStr = '';
  if (rawTime && String(rawTime).trim() !== '' && String(rawTime).trim() !== '—') {
    timeStr = String(rawTime).trim();
  } else if (fallbackDatetime && String(fallbackDatetime).trim() !== '' && String(fallbackDatetime).trim() !== '—') {
    const s = String(fallbackDatetime).trim();
    if (s.includes(' ')) {
      timeStr = s.split(' ')[1] || '';
    } else if (s.includes('T')) {
      timeStr = s.split('T')[1] || '';
    }
  }

  if (!timeStr || timeStr === '—') return '';

  const clean = timeStr.split('.')[0].replace(/[Zz]$/, '').trim();
  if (/am|pm/i.test(clean)) {
    return clean;
  }

  const parts = clean.split(':');
  if (parts.length >= 2) {
    let hours = parseInt(parts[0], 10);
    const minutes = parts[1].padStart(2, '0');
    const seconds = parts[2] ? parts[2].padStart(2, '0') : '';
    if (!isNaN(hours)) {
      const ampm = hours >= 12 ? 'PM' : 'AM';
      hours = hours % 12;
      hours = hours ? hours : 12;
      const formattedHours = String(hours).padStart(2, '0');
      return seconds
        ? `${formattedHours}:${minutes}:${seconds} ${ampm}`
        : `${formattedHours}:${minutes} ${ampm}`;
    }
  }

  return clean;
};

// ─── The printable invoice layout ────────────────────────────────────────────
export const InvoiceDocument = ({ invoiceData }) => {
  const d = invoiceData || {};

  const currency = d.currency ?? 'FJD';
  const company = d.company ?? 'MH Money Express';
  const txnId = d.name ?? d.transaction_id ?? '—';
  const postingDate = formatInvoiceDate(d.posting_date || d.creation || d.modified);
  const postingTime = formatInvoiceTime(d.posting_time || d.time, d.posting_date || d.creation || d.modified);
  const generatedAt = postingDate !== '—' ? `${postingDate}${postingTime ? ' ' + postingTime : ''}` : (postingTime || '—');

  const customerName =
    d.custom_customer_full_name ||
    d.custom_full_name ||
    d.customer_name ||
    d.supplier_name ||
    d.full_name ||
    d.customerFullName ||
    '—';
  const customerId = d.customer || d.supplier || d.customer_id || '';
  const contactEmail = d.contact_email || d.email || d.receiver_mailid || '';
  const contactMobile = d.contact_mobile || d.mobile_no || d.phone || d.mobile || '';
  const dob = d.dob || d.custom_date_of_birth || '';

  const remarks = d.remarks || d.custom_remarks || '';
  const inWords = d.in_words;

  const rows = (d.items ?? []).map(item => ({
    code: item.item_code ?? '—',
    name: item.item_name ?? '—',
    qty: item.qty ?? 0,
    rate: item.rate ?? 0,
    amount: item.amount ?? 0,
    warehouse: item.warehouse ?? '—',
  }));

  // Currency amount mode stores one stock item per ISO currency code.  The
  // denomination mode stores note/coin item codes, so keep its existing table.
  const singleItemMode = rows.length > 0 && rows.every((row) =>
    /^[A-Z]{3}$/.test(String(row.code || '').trim())
  );
  const isBuyTx = String(d?.exchange_type || '').toUpperCase() === 'BUY' || String(d?.doctype || '') === 'Purchase Invoice';

  const taxes = Array.isArray(d.taxes) ? d.taxes : [];
  const netTotal = d.net_total ?? d.total ?? 0;
  const totalTaxes = d.total_taxes_and_charges ?? 0;
  const discountAmount = d.discount_amount ?? 0;
  const grandTotal = d.grand_total ?? 0;
  const roundedTotal = d.rounded_total ?? grandTotal;
  const outstandingAmount = d.outstanding_amount ?? roundedTotal;

  const isCancelled = invoiceData?.docstatus === 2 || String(d.status || '').toLowerCase() === 'cancelled';

  const exRate =
    d.exchange_rate ??
    d.exchangeRate ??
    (d.conversion_rate && Number(d.conversion_rate) !== 1 ? d.conversion_rate : null) ??
    null;

  const senderCurrency =
    d.you_send_currency_type ||
    d.senderCurrency ||
    d.foreignCurrency ||
    d.foreign_currency ||
    null;

  const receiverCurrency =
    d.they_receive_currency_type ||
    d.receiverCurrency ||
    d.localCurrency ||
    currency ||
    'FJD';

  const exchangeRateText =
    exRate && Number(exRate) > 0
      ? senderCurrency && receiverCurrency && senderCurrency !== receiverCurrency
        ? `1 ${receiverCurrency} = ${fmt(exRate, 4)} ${senderCurrency}`
        : fmt(exRate, 4)
      : null;

  const branchName = d.branch || d.warehouse || rows[0]?.warehouse || '—';
  const cashierName = d.cashier || d.owner_full_name || d.owner || d.modified_by || '—';
  const customerCountry = d.country || d.custom_country || d.nationality || '—';
  const customerCityProvince = d.city || d.province || d.state || d.custom_city || d.custom_province || '—';
  const companyEmail = d.company_email || 'info@mhmoneyexpress.com';

  return (
    <div id="invoice-print-area" className="bg-white font-sans text-slate-900 w-full p-6 print:p-4" style={{ fontSize: '12px' }}>

      {/* Print-specific styles to force single-page layout */}
      <style>{`
        @media print {
          @page { size: A4; margin: 10mm; }
          body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          #invoice-print-area { font-size: 11px !important; }
        }
      `}</style>

      {/* ── Header ── */}
      <div className="flex justify-between items-start border-b border-slate-300 pb-3 mb-4">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-slate-900 uppercase">
            {company}
          </h1>
          <div className="text-xs text-slate-600 mt-0.5">{companyEmail}</div>
          {d.company_address_display && (
            <div className="text-xs text-slate-600">{d.company_address_display}</div>
          )}
        </div>
        <img src={mhlogo} alt="MH Logo" className="h-9 w-auto object-contain" />
      </div>

      {/* ── Summary Box ── */}
      <div className="border border-slate-300 p-4 mb-4 flex justify-between items-stretch gap-4 bg-slate-50/40">
        <div className="space-y-1 text-xs">
          <div className="text-base font-bold text-slate-900 mb-1">
            {isCancelled
              ? 'Cancelled Transaction'
              : isBuyTx
                ? 'Foreign Currency Purchase'
                : 'Foreign Currency Sale'}
          </div>
          <div><span className="font-semibold">Branch:</span> {branchName}</div>
          <div><span className="font-semibold">Receipt No:</span> {txnId}</div>
          <div><span className="font-semibold">Date:</span> {postingDate}</div>
          <div><span className="font-semibold">Cashier:</span> {cashierName}</div>
        </div>

        <div className="bg-[#001a66] text-white px-6 py-4 flex flex-col justify-center items-end min-w-[200px]">
          <div className="text-[11px] uppercase tracking-wider text-blue-100">
            Total {currency} Amount
          </div>
          <div className="text-2xl font-bold mt-1">{fmt(roundedTotal)}</div>
          <div className="text-[11px] text-blue-200 mt-1">
            {rows.length} line {rows.length === 1 ? 'item' : 'items'}
          </div>
        </div>
      </div>

      {/* ── Transaction Details ── */}
      <div className="border border-slate-300 p-4 mb-4">
        <h2 className="text-sm font-bold text-slate-900 mb-2">Transaction Details</h2>
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="bg-slate-100 border border-slate-300 text-left">
              <th className="p-2 border-r border-slate-300 font-semibold">Currency</th>
              <th className="p-2 border-r border-slate-300 font-semibold text-right">Amount</th>
              <th className="p-2 border-r border-slate-300 font-semibold text-right">Rate</th>
              <th className="p-2 font-semibold text-right">{currency} Amount</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, idx) => (
              <tr key={idx} className="border-x border-b border-slate-300">
                <td className="p-2 border-r border-slate-300">
                  <div className="font-bold text-slate-900">{row.code}</div>
                  {row.name && row.name !== row.code && (
                    <div className="text-[11px] text-slate-500">{row.name}</div>
                  )}
                </td>
                <td className="p-2 border-r border-slate-300 text-right">{fmt(row.qty)}</td>
                <td className="p-2 border-r border-slate-300 text-right">
                  {exRate && Number(exRate) > 0 ? fmt(exRate, 4) : fmt(row.rate, 4)}
                </td>
                <td className="p-2 text-right font-medium">{fmt(row.amount)}</td>
              </tr>
            ))}
            <tr className="border-x border-b border-slate-300 bg-slate-50 font-bold">
              <td colSpan={3} className="p-2 border-r border-slate-300 text-right">
                Total {currency} Amount
              </td>
              <td className="p-2 text-right">{fmt(roundedTotal)}</td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* ── Customer Details ── */}
      <div className="border border-slate-300 p-4">
        <h2 className="text-sm font-bold text-slate-900 mb-2">Customer Details</h2>
        <div className="border border-slate-300 grid grid-cols-2 text-xs">
          <div className="p-2.5 border-r border-b border-slate-300">
            <div className="text-[11px] text-slate-500">Customer Name</div>
            <div className="font-bold text-slate-900 uppercase mt-0.5">{customerName}</div>
          </div>
          <div className="p-2.5 border-b border-slate-300">
            <div className="text-[11px] text-slate-500">Phone</div>
            <div className="font-bold text-slate-900 mt-0.5">{contactMobile || '—'}</div>
          </div>
          <div className="p-2.5 border-r border-slate-300">
            <div className="text-[11px] text-slate-500">Country</div>
            <div className="font-bold text-slate-900 uppercase mt-0.5">{customerCountry}</div>
          </div>
          <div className="p-2.5">
            <div className="text-[11px] text-slate-500">City / Province</div>
            <div className="font-bold text-slate-900 uppercase mt-0.5">{customerCityProvince}</div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default InvoiceDocument;
