import React from 'react';
import { AlertTriangle } from 'lucide-react';
import type { BillCalculation } from '../types';
import { formatINR, formatUnits } from '../utils/calculations';

interface CalculationTableProps {
  calc: BillCalculation;
}

export default function CalculationTable({ calc }: CalculationTableProps) {
  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-6 py-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Calculation Table</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Live step-by-step breakdown across all meters
          </p>
        </div>

        {calc.sumExceedsY && calc.sumD1 !== null && calc.Y !== null && (
          <div className="flex items-center gap-1.5 text-xs font-medium text-amber-700">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
            <span>
              Warning: ΣD1 ({formatUnits(calc.sumD1)}) exceeds Y ({formatUnits(calc.Y)})
            </span>
          </div>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
              <th className="px-6 py-3 text-left font-medium text-slate-600">
                Metric / Formula
              </th>
              {calc.meters.map((m) => (
                <th
                  key={m.id}
                  className="px-5 py-3 text-right font-semibold text-slate-900 whitespace-nowrap"
                >
                  {m.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            <tr className="transition-colors hover:bg-slate-50/50">
              <td className="px-6 py-3 text-left text-slate-700">After Units (A)</td>
              {calc.meters.map((m) => (
                <td
                  key={m.id}
                  className="px-5 py-3 text-right font-mono tabular-nums text-slate-900"
                >
                  {m.hasA ? formatUnits(m.A) : '—'}
                </td>
              ))}
            </tr>

            <tr className="transition-colors hover:bg-slate-50/50">
              <td className="px-6 py-3 text-left text-slate-700">Before Units (B)</td>
              {calc.meters.map((m) => (
                <td
                  key={m.id}
                  className="px-5 py-3 text-right font-mono tabular-nums text-slate-600"
                >
                  {m.hasB ? formatUnits(m.B) : '—'}
                </td>
              ))}
            </tr>

            <tr className="transition-colors hover:bg-slate-50/50">
              <td className="px-6 py-3 text-left text-slate-700">
                Difference <span className="font-mono text-xs text-slate-500">(D1 = A − B)</span>
              </td>
              {calc.meters.map((m) => (
                <td
                  key={m.id}
                  className={`px-5 py-3 text-right font-mono tabular-nums ${
                    m.invalidOrder ? 'font-semibold text-red-600' : 'text-slate-900'
                  }`}
                >
                  {m.d1 !== null ? formatUnits(m.d1) : '—'}
                </td>
              ))}
            </tr>

            <tr className="transition-colors hover:bg-slate-50/50">
              <td className="px-6 py-3 text-left text-slate-700">
                Total Difference{' '}
                <span className="font-mono text-xs text-slate-500">
                  (D2 = D1 + (Y − ΣD1) / {calc.divisor})
                </span>
              </td>
              {calc.meters.map((m) => (
                <td
                  key={m.id}
                  className="px-5 py-3 text-right font-mono tabular-nums text-slate-900"
                >
                  {m.d2 !== null ? formatUnits(m.d2) : '—'}
                </td>
              ))}
            </tr>

            <tr className="border-t border-blue-100 bg-blue-50/60">
              <td className="px-6 py-3.5 text-left font-semibold text-slate-900">
                Dues per Meter{' '}
                <span className="font-mono text-xs font-normal text-slate-600">
                  (D2 × X / Y)
                </span>
              </td>
              {calc.meters.map((m) => (
                <td
                  key={m.id}
                  className="px-5 py-3.5 text-right font-mono text-base font-bold tabular-nums text-blue-700"
                >
                  {m.duesRounded !== null ? formatINR(m.duesRounded) : '—'}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}
