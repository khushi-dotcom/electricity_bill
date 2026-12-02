import React, { useEffect, useState } from 'react';
import { AlertCircle, X } from 'lucide-react';
import type { House, MeterConfig } from '../types';

interface HouseModalProps {
  initialHouse: House | null;
  onClose: () => void;
  onSave: (house: House) => void;
}

function createDefaultMeters(): MeterConfig[] {
  return [
    {
      id: crypto.randomUUID(),
      name: 'Meter 1',
      people: ['Person 1'],
      beforeReading: 0,
      draftAfter: '',
    },
    {
      id: crypto.randomUUID(),
      name: 'Meter 2',
      people: ['Person 2'],
      beforeReading: 0,
      draftAfter: '',
    },
    {
      id: crypto.randomUUID(),
      name: 'Meter 3',
      people: ['Person 3'],
      beforeReading: 0,
      draftAfter: '',
    },
  ];
}

function getTotalPeople(meters: MeterConfig[]): number {
  return meters.reduce((sum, m) => sum + Math.max(1, m.people.length), 0);
}

export default function HouseModal({ initialHouse, onClose, onSave }: HouseModalProps) {
  const isEditing = Boolean(initialHouse);

  const [name, setName] = useState<string>(initialHouse ? initialHouse.name : '');
  const [meters, setMeters] = useState<MeterConfig[]>(() => {
    if (initialHouse) {
      return initialHouse.meters.map((m, idx) => ({
        ...m,
        name: m.name || `Meter ${idx + 1}`,
        people:
          Array.isArray(m.people) && m.people.length > 0
            ? [...m.people]
            : [m.name || `Person ${idx + 1}`],
      }));
    }
    return createDefaultMeters();
  });
  const [meterCount, setMeterCount] = useState<number>(
    initialHouse ? initialHouse.meters.length : 3
  );
  const [divisor, setDivisor] = useState<string>(
    initialHouse ? String(initialHouse.divisor) : '3'
  );
  const [divisorTouched, setDivisorTouched] = useState<boolean>(isEditing);
  const [error, setError] = useState<string>('');

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const updateMetersAndMaybeDivisor = (updater: (prev: MeterConfig[]) => MeterConfig[]) => {
    setMeters((prev) => {
      const next = updater(prev);
      if (!divisorTouched) {
        setDivisor(String(getTotalPeople(next)));
      }
      return next;
    });
  };

  const handleCountChange = (val: string) => {
    const parsed = parseInt(val, 10);
    const count = Math.max(1, Math.min(20, Number.isNaN(parsed) ? 1 : parsed));
    setMeterCount(count);
    updateMetersAndMaybeDivisor((prev) => {
      if (count === prev.length) return prev;
      if (count < prev.length) return prev.slice(0, count);
      const next = [...prev];
      for (let i = prev.length; i < count; i++) {
        next.push({
          id: crypto.randomUUID(),
          name: `Meter ${i + 1}`,
          people: [`Person ${i + 1}`],
          beforeReading: 0,
          draftAfter: '',
        });
      }
      return next;
    });
  };

  const handleMeterFieldChange = (
    index: number,
    field: 'name' | 'beforeReading',
    value: string
  ) => {
    setMeters((prev) =>
      prev.map((m, i) => (i === index ? { ...m, [field]: value } : m))
    );
  };

  const handlePeopleCountChange = (meterIndex: number, rawVal: string) => {
    const parsed = parseInt(rawVal, 10);
    const count = Math.max(1, Math.min(10, Number.isNaN(parsed) ? 1 : parsed));
    updateMetersAndMaybeDivisor((prev) =>
      prev.map((m, i) => {
        if (i !== meterIndex) return m;
        if (count === m.people.length) return m;
        if (count < m.people.length) {
          return { ...m, people: m.people.slice(0, count) };
        }
        const nextPeople = [...m.people];
        for (let p = m.people.length; p < count; p++) {
          nextPeople.push(`Person ${p + 1}`);
        }
        return { ...m, people: nextPeople };
      })
    );
  };

  const handlePersonNameChange = (
    meterIndex: number,
    personIndex: number,
    value: string
  ) => {
    setMeters((prev) =>
      prev.map((m, i) => {
        if (i !== meterIndex) return m;
        const nextPeople = m.people.map((p, idx) => (idx === personIndex ? value : p));
        return { ...m, people: nextPeople };
      })
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Please enter a house name.');
      return;
    }
    const parsedDivisor = parseFloat(divisor);
    if (Number.isNaN(parsedDivisor) || parsedDivisor <= 0) {
      setError('Outside split divisor must be greater than 0.');
      return;
    }

    const cleanMeters: MeterConfig[] = meters.map((m, idx) => ({
      ...m,
      name: m.name.trim() || `Meter ${idx + 1}`,
      people: m.people.map((p, pIdx) => p.trim() || `Person ${pIdx + 1}`),
      beforeReading: Number(m.beforeReading) || 0,
      draftAfter: m.draftAfter ?? '',
    }));

    const housePayload: House = {
      id: initialHouse ? initialHouse.id : crypto.randomUUID(),
      name: trimmedName,
      divisor: parsedDivisor,
      meters: cleanMeters,
      draftY: initialHouse?.draftY ?? '',
      draftX: initialHouse?.draftX ?? '',
      draftLabel: initialHouse?.draftLabel ?? '',
      createdAt: initialHouse?.createdAt || Date.now(),
    };

    onSave(housePayload);
  };

  const totalPeople = getTotalPeople(meters);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[1px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="house-modal-title"
    >
      <div
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h2 id="house-modal-title" className="text-base font-semibold text-slate-900">
            {isEditing ? `Edit ${initialHouse?.name}` : 'Add New House'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 overflow-y-auto px-6 py-5">
            {error && (
              <div className="mb-4 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800">
                <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
                <span>{error}</span>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <label className="flex flex-col gap-1.5 sm:col-span-3">
                <span className="text-xs font-medium text-slate-600">House Name</span>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="e.g. Rose Villa"
                  autoFocus
                  className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 transition-colors placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
                />
              </label>

              <label className="flex flex-col gap-1.5 sm:col-span-1">
                <span className="text-xs font-medium text-slate-600">Number of Meters</span>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={meterCount}
                  onChange={(e) => handleCountChange(e.target.value)}
                  className="h-10 rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm tabular-nums text-slate-900 transition-colors focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
                />
              </label>

              <label className="flex flex-col gap-1.5 sm:col-span-2">
                <span className="text-xs font-medium text-slate-600">
                  Outside Split Divisor (Total People: {totalPeople})
                </span>
                <input
                  type="number"
                  min={1}
                  step="any"
                  value={divisor}
                  onChange={(e) => {
                    setDivisorTouched(true);
                    setDivisor(e.target.value);
                    if (error) setError('');
                  }}
                  className="h-10 rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm tabular-nums text-slate-900 transition-colors focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
                />
              </label>
            </div>

            <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
              Formula:{' '}
              <code className="font-mono font-medium text-slate-900">
                D1 = (A − B) / N
              </code>
              <span className="mx-2 text-slate-400">·</span>
              <code className="font-mono font-medium text-slate-900">
                D2 = D1 + (Y − ΣD1) / {divisor || '?'}
              </code>
            </div>

            <div className="mt-5 divide-y divide-slate-200 rounded-lg border border-slate-200">
              {meters.map((m, meterIdx) => (
                <div key={m.id} className="space-y-3 p-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1.2fr_110px_130px]">
                    <label className="flex flex-col gap-1">
                      <span className="text-xs font-medium text-slate-500">Meter Label</span>
                      <input
                        type="text"
                        value={m.name}
                        onChange={(e) =>
                          handleMeterFieldChange(meterIdx, 'name', e.target.value)
                        }
                        placeholder={`Meter ${meterIdx + 1}`}
                        className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-900 transition-colors placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
                      />
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="text-xs font-medium text-slate-500">No. of People</span>
                      <input
                        type="number"
                        min={1}
                        max={10}
                        value={m.people.length}
                        onChange={(e) =>
                          handlePeopleCountChange(meterIdx, e.target.value)
                        }
                        className="h-9 rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm tabular-nums text-slate-900 transition-colors focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
                      />
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="text-xs font-medium text-slate-500">
                        Initial Before (B)
                      </span>
                      <input
                        type="number"
                        step="any"
                        value={m.beforeReading}
                        onChange={(e) =>
                          handleMeterFieldChange(meterIdx, 'beforeReading', e.target.value)
                        }
                        className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-right font-mono text-sm tabular-nums text-slate-900 transition-colors focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
                      />
                    </label>
                  </div>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between text-xs text-slate-500">
                      <span>
                        {m.people.length === 1
                          ? 'Person on this meter'
                          : `People sharing ${m.name || `Meter ${meterIdx + 1}`} (D1 divided by ${m.people.length})`}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {m.people.map((personName, pIdx) => (
                        <input
                          key={`${m.id}-person-${pIdx}`}
                          type="text"
                          value={personName}
                          onChange={(e) =>
                            handlePersonNameChange(meterIdx, pIdx, e.target.value)
                          }
                          placeholder={`Person ${pIdx + 1} name`}
                          className="h-9 rounded-lg border border-slate-200 bg-slate-50/70 px-3 text-sm text-slate-900 transition-colors placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-100"
                        />
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 bg-slate-50 px-6 py-3.5">
            <button
              type="button"
              onClick={onClose}
              className="h-9 rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-blue-600 whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-9 rounded-lg bg-blue-700 px-4 text-sm font-medium text-white transition-colors hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-blue-600 whitespace-nowrap shrink-0"
            >
              {isEditing ? 'Save Changes' : 'Create House'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
