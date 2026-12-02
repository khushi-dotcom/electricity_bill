import React, { useMemo, useState } from 'react';
import { Copy, Search, Trash2 } from 'lucide-react';
import type { BillRecord } from '../types';
import { formatINR, formatUnits } from '../utils/calculations';

interface BillHistoryProps {
  houseName: string;
  bills: BillRecord[];
  onCopyBill: (bill: BillRecord) => void;
  onRequestDeleteBill: (bill: BillRecord) => void;
}

export default function BillHistory({
  houseName,
  bills,
  onCopyBill,
  onRequestDeleteBill,
}: BillHistoryProps) {
  const [query, setQuery] = useState('');

  const filteredBills = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return bills;
    return bills.filter(
      (b) =>
        b.label.toLowerCase().includes(trimmed) ||
        b.meters.some(
          (m) =>
            m.name.toLowerCase().includes(trimmed) ||
            (m.meterName && m.meterName.toLowerCase().includes(trimmed))
        )
    );
  }, [bills, query]);

  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Saved Bill History — {houseName}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            {bills.length === 0
              ? 'No archived cycles yet'
              : `${bills.length} ${bills.length === 1 ? 'saved cycle' : 'saved cycles'}`}
          </p>
        </div>

        {bills.length > 2 && (
          <div className="relative w-full sm:w-56">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter by month or person..."
              className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-3 text-xs text-slate-900 transition-colors placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-100"
            />
          </div>
        )}
      </div>

      {bills.length === 0 ? (
        <div className="px-6 py-10 text-center">
          <p className="mx-auto max-w-md text-sm text-slate-500">
            No saved bills yet. When you click{' '}
            <span className="font-medium text-slate-700">
              Save Bill &amp; Roll Over Readings
            </span>
            , the monthly snapshot will be archived here and each meter&apos;s After (A)
            reading will automatically become next month&apos;s Before (B) reading.
          </p>
        </div>
      ) : filteredBills.length === 0 ? (
        <div className="px-6 py-8 text-center text-sm text-slate-500">
          No saved bills match &ldquo;{query}&rdquo;.
        </div>
      ) : (
        <div className="divide-y divide-slate-200">
          {filteredBills.map((bill) => (
            <article key={bill.id} className="px-6 py-4 transition-colors hover:bg-slate-50/40">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">{bill.label}</h3>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                    <span>{new Date(bill.savedAt).toLocaleDateString('en-IN')}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums text-slate-700">
                      Bill {formatINR(bill.X)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{formatUnits(bill.Y)} units</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      Outside {formatUnits(bill.outsideUnits)} (÷{bill.divisor})
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onCopyBill(bill)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap shrink-0"
                  >
                    <Copy className="h-3.5 w-3.5 text-slate-500" />
                    Copy
                  </button>
                  <button
                    type="button"
                    onClick={() => onRequestDeleteBill(bill)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-transparent px-2.5 text-xs font-medium text-red-600 transition-colors hover:border-red-200 hover:bg-red-50 whitespace-nowrap shrink-0"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-x-6 gap-y-2 border-t border-slate-100 pt-3 sm:grid-cols-2 lg:grid-cols-4">
                {bill.meters.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-baseline justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-medium text-slate-900">{p.name}</span>
                      {p.sharedBy && p.sharedBy > 1 && (
                        <span className="ml-1 font-mono text-[11px] text-slate-400">
                          ÷{p.sharedBy}
                        </span>
                      )}
                      <div className="font-mono text-[11px] tabular-nums text-slate-500">
                        {formatUnits(p.B)} → {formatUnits(p.A)}
                      </div>
                    </div>
                    <div className="shrink-0 text-right font-mono tabular-nums">
                      <span className="font-semibold text-slate-900">
                        {formatINR(p.dues)}
                      </span>
                      <div className="text-[11px] text-slate-400">
                        {formatUnits(p.d2)}u
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
