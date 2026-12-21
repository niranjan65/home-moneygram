import React, { useEffect, useRef } from 'react';
import { Banknote, RefreshCw, Globe } from 'lucide-react';
import { DenominationPanel } from './DenominationPanel';

export const DenominationSection = ({
  senderInfo,
  receiverInfo,
  exchangeType,
  sendAmount,
  receiverGets,
  denomLoading,
  denomError,
  selectedDenomCountry,
  senderDenomRowsRef,
  receiverDenomRowsRef,
  initialSenderRows,
  initialReceiverRows,
  onSenderStatusChange,
  onReceiverStatusChange,
  senderAvailabilityByDenomination,
  receiverAvailabilityByDenomination,
}) => {
  const amountMode = senderInfo?.amountMode && receiverInfo?.amountMode;
  const callbacks = useRef({ onSenderStatusChange, onReceiverStatusChange });
  callbacks.current = { onSenderStatusChange, onReceiverStatusChange };
  useEffect(() => {
    if (!amountMode) return;
    const incoming = Number(exchangeType === 'BUY' ? sendAmount : receiverGets) || 0;
    const outgoing = Number(exchangeType === 'BUY' ? receiverGets : sendAmount) || 0;
    senderDenomRowsRef.current = [{ id: 'currency-in', denom: 1, count: incoming }];
    receiverDenomRowsRef.current = [{ id: 'currency-out', denom: 1, count: outgoing }];
    callbacks.current.onSenderStatusChange?.({ total: incoming, target: incoming });
    callbacks.current.onReceiverStatusChange?.({ total: outgoing, target: outgoing });
  }, [amountMode, exchangeType, sendAmount, receiverGets, senderDenomRowsRef, receiverDenomRowsRef]);
  if (amountMode) {
    const incoming = Number(exchangeType === 'BUY' ? sendAmount : receiverGets) || 0;
    const outgoing = Number(exchangeType === 'BUY' ? receiverGets : sendAmount) || 0;
    const available = Number(receiverAvailabilityByDenomination?.['1'] || 0);
    const insufficient = outgoing > available;
    return (
      <div className="rounded-xl border border-line bg-surface-alt/70 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-line">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-muted">Currency Summary</p>
            <p className="text-xs text-muted mt-0.5">Single currency item mode — no note/coin breakdown needed</p>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold tabular-nums border ${
              insufficient
                ? 'border-danger-border bg-danger-bg text-danger-fg'
                : 'border-line bg-surface text-muted'
            }`}
          >
            Available: {receiverInfo.currency} {available.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            {insufficient ? ' — insufficient stock' : ''}
          </span>
        </div>
        <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="rounded-lg border border-line bg-surface px-4 py-3">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted">Receive from customer</span>
            <p className="mt-1 text-lg font-extrabold tabular-nums text-emerald-600 dark:text-emerald-400">
              {senderInfo.currency} {incoming.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </p>
          </div>
          <div className="rounded-lg border border-line bg-surface px-4 py-3">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted">Pay to customer</span>
            <p className="mt-1 text-lg font-extrabold tabular-nums text-ink">
              {receiverInfo.currency} {outgoing.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </p>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
      {senderInfo ? (
        <DenominationPanel
          title="Currency In"
          subtitle="Cash received from customer"
          flag={senderInfo.flag}
          symbol={senderInfo.symbol}
          currency={senderInfo.currency}
          notes={senderInfo.notes}
          coins={senderInfo.coins}
          targetAmount={exchangeType === 'BUY' ? sendAmount : receiverGets}
          initialRows={initialSenderRows}
          availabilityByDenomination={senderAvailabilityByDenomination}
          onRowsChange={rows => {
            senderDenomRowsRef.current = rows;
            const total = rows.reduce((s, r) => s + r.denom * r.count, 0);
            const target = exchangeType === 'BUY' ? sendAmount : receiverGets;
            onSenderStatusChange?.({ total, target });
          }}
          accentColor="#f97316"
        />
      ) : (
        <div className="rounded-xl border-2 border-dashed border-orange-200 bg-orange-50/40 flex flex-col items-center justify-center p-8 gap-2 text-center">
          <Banknote size={18} className="text-orange-300" />
          <p className="font-medium text-gray-400 text-body">FJD denomination data not found</p>
          <p className="text-caption text-gray-400">Add Fiji to DENOMINATION DATA</p>
        </div>
      )}

      {denomLoading ? (
        <div className="rounded-xl border border-gray-200 flex flex-col items-center justify-center p-8 gap-2 bg-gray-50">
          <RefreshCw size={18} className="animate-spin text-[#E00000]/80" />
          <p className="font-medium text-muted text-body">Loading denomination data…</p>
        </div>
      ) : denomError ? (
        <div className="rounded-xl border border-[#E00000]/20 bg-[#E00000]/5 flex items-center justify-center p-7">
          <p className="font-medium text-danger text-label text-center">{denomError}</p>
        </div>
      ) : receiverInfo ? (
        <DenominationPanel
          title="Currency Out"
          subtitle={`Cash to disburse to customer`}
          flag={receiverInfo.flag}
          symbol={receiverInfo.symbol}
          currency={receiverInfo.currency}
          notes={receiverInfo.notes}
          coins={receiverInfo.coins}
          targetAmount={exchangeType === 'BUY' ? receiverGets : sendAmount}
          initialRows={initialReceiverRows}
          availabilityByDenomination={receiverAvailabilityByDenomination}
          onRowsChange={rows => {
            receiverDenomRowsRef.current = rows;
            const total = rows.reduce((s, r) => s + r.denom * r.count, 0);
            const target = exchangeType === 'BUY' ? receiverGets : sendAmount;
            onReceiverStatusChange?.({ total, target });
          }}
          accentColor="#dc2626"
        />
      ) : (
        <div className="rounded-xl border-2 border-dashed border-gray-200 bg-gray-50 flex flex-col items-center justify-center p-8 gap-2 text-center">
          <Globe size={18} className="text-gray-300" />
          <p className="font-medium text-muted text-body">No denomination configured</p>
          <p className="text-caption text-muted">Select a supported destination country</p>
        </div>
      )}
    </div>
  );
};
