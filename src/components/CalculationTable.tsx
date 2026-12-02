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
            Per-person breakdown with shared-meter division and outside-meter split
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
              {calc.people.map((p) => (
                <th
                  key={p.id}
                  className="px-5 py-3 text-right font-semibold text-slate-900 whitespace-nowrap"
                >
                  <div>{p.name}</div>
                  <div className="mt-0.5 font-mono text-[11px] font-normal text-slate-400">
                    {p.meterName}
                    {p.sharedBy > 1 ? ` · ÷${p.sharedBy}` : ''}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            <tr className="transition-colors hover:bg-slate-50/50">
              <td className="px-6 py-3 text-left text-slate-700">After Units (A)</td>
              {calc.people.map((p) => (
                <td
                  key={p.id}
                  className="px-5 py-3 text-right font-mono tabular-nums text-slate-900"
                >
                  {p.hasA ? formatUnits(p.A) : '—'}
                </td>
              ))}
            </tr>

            <tr className="transition-colors hover:bg-slate-50/50">
              <td className="px-6 py-3 text-left text-slate-700">Before Units (B)</td>
              {calc.people.map((p) => (
                <td
                  key={p.id}
                  className="px-5 py-3 text-right font-mono tabular-nums text-slate-600"
                >
                  {p.hasB ? formatUnits(p.B) : '—'}
                </td>
              ))}
            </tr>

            <tr className="transition-colors hover:bg-slate-50/50">
              <td className="px-6 py-3 text-left text-slate-700">
                Meter Difference <span className="font-mono text-xs text-slate-500">(A − B)</span>
              </td>
              {calc.people.map((p) => (
                <td
                  key={p.id}
                  className={`px-5 py-3 text-right font-mono tabular-nums ${
                    p.invalidOrder ? 'font-semibold text-red-600' : 'text-slate-600'
                  }`}
                >
                  {p.meterDiff !== null ? formatUnits(p.meterDiff) : '—'}
                </td>
              ))}
            </tr>

            <tr className="transition-colors hover:bg-slate-50/50">
              <td className="px-6 py-3 text-left text-slate-700">
                People Sharing Meter <span className="font-mono text-xs text-slate-500">(N)</span>
              </td>
              {calc.people.map((p) => (
                <td
                  key={p.id}
                  className="px-5 py-3 text-right font-mono tabular-nums text-slate-600"
                >
                  {p.sharedBy}
                </td>
              ))}
            </tr>

            <tr className="transition-colors hover:bg-slate-50/50">
              <td className="px-6 py-3 text-left text-slate-700">
                Personal Difference{' '}
                <span className="font-mono text-xs text-slate-500">(D1 = (A − B) / N)</span>
              </td>
              {calc.people.map((p) => (
                <td
                  key={p.id}
                  className={`px-5 py-3 text-right font-mono tabular-nums ${
                    p.invalidOrder ? 'font-semibold text-red-600' : 'font-medium text-slate-900'
                  }`}
                >
                  {p.d1 !== null ? formatUnits(p.d1) : '—'}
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
              {calc.people.map((p) => (
                <td
                  key={p.id}
                  className="px-5 py-3 text-right font-mono tabular-nums text-slate-900"
                >
                  {p.d2 !== null ? formatUnits(p.d2) : '—'}
                </td>
              ))}
            </tr>

            <tr className="border-t border-blue-100 bg-blue-50/60">
              <td className="px-6 py-3.5 text-left font-semibold text-slate-900">
                Dues per Person{' '}
                <span className="font-mono text-xs font-normal text-slate-600">
                  (D2 × X / Y)
                </span>
              </td>
              {calc.people.map((p) => (
                <td
                  key={p.id}
                  className="px-5 py-3.5 text-right font-mono text-base font-bold tabular-nums text-blue-700"
                >
                  {p.duesRounded !== null ? formatINR(p.duesRounded) : '—'}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}
