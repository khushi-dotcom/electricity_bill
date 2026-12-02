import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  Home,
  Pencil,
  Plus,
  Save,
  Trash2,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import {
  deleteBillById,
  deleteHouseById,
  exportDatabase,
  getAllHouses,
  getBillsByHouse,
  importDatabase,
  initDB,
  saveBillAndRollover,
  saveHouse,
} from './db';
import type { BillRecord, ExtractedBillData, House } from './types';
import {
  buildLiveSummaryText,
  buildSavedBillSummaryText,
  calculateBill,
  copyToClipboard,
  formatINR,
  formatUnits,
  getDefaultMonthLabel,
} from './utils/calculations';
import HouseModal from './components/HouseModal';
import ConfirmModal from './components/ConfirmModal';
import CalculationTable from './components/CalculationTable';
import BillHistory from './components/BillHistory';
import BillImportBar from './components/BillImportBar';
import CopyrightFooter from './components/CopyrightFooter';

interface ConfirmDialogState {
  title: string;
  message: string;
  confirmLabel: string;
  tone: 'danger' | 'warning';
  onConfirm: () => void | Promise<void>;
}

export default function App() {
  const [loading, setLoading] = useState(true);
  const [houses, setHouses] = useState<House[]>([]);
  const [activeHouseId, setActiveHouseId] = useState<string | null>(null);
  const [bills, setBills] = useState<BillRecord[]>([]);
  const [modalState, setModalState] = useState<{ open: boolean; house: House | null }>({
    open: false,
    house: null,
  });
  const [confirmState, setConfirmState] = useState<ConfirmDialogState | null>(null);
  const [extractedBill, setExtractedBill] = useState<ExtractedBillData | null>(null);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const statusTimerRef = useRef<number | null>(null);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        await initDB();
        const loadedHouses = await getAllHouses();
        if (!mounted) return;
        setHouses(loadedHouses);
        if (loadedHouses.length > 0) {
          setActiveHouseId(loadedHouses[0].id);
        }
      } catch (err) {
        if (mounted) {
          setErrorMsg(
            err instanceof Error ? err.message : 'Failed to initialize local database.'
          );
        }
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
      if (statusTimerRef.current) window.clearTimeout(statusTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!activeHouseId) {
      setBills([]);
      return;
    }
    let mounted = true;
    getBillsByHouse(activeHouseId)
      .then((loadedBills) => {
        if (mounted) setBills(loadedBills);
      })
      .catch(() => {
        if (mounted) setErrorMsg('Could not load saved bill history.');
      });
    return () => {
      mounted = false;
    };
  }, [activeHouseId]);

  const activeHouse = useMemo(
    () => houses.find((h) => h.id === activeHouseId) || null,
    [houses, activeHouseId]
  );

  const calc = useMemo(() => calculateBill(activeHouse), [activeHouse]);

  const flashStatus = (msg: string) => {
    setErrorMsg('');
    setStatusMsg(msg);
    if (statusTimerRef.current) window.clearTimeout(statusTimerRef.current);
    statusTimerRef.current = window.setTimeout(() => setStatusMsg(''), 3600);
  };

  const updateActiveHouse = (updater: House | ((house: House) => House)) => {
    if (!activeHouse) return;
    const updated = typeof updater === 'function' ? updater(activeHouse) : updater;
    setHouses((prev) => prev.map((h) => (h.id === updated.id ? updated : h)));
    saveHouse(updated).catch(() => {
      setErrorMsg('Failed to persist draft changes to local storage.');
    });
  };

  const handleBillFieldChange = (
    field: 'draftLabel' | 'draftY' | 'draftX',
    value: string
  ) => {
    updateActiveHouse((house) => ({ ...house, [field]: value }));
  };

  const handleBillExtracted = (data: ExtractedBillData) => {
    setExtractedBill(data);
    const chosenAmount =
      data.payableAmount ?? data.totalBillAmount ?? data.currentMonthBill;

    updateActiveHouse((house) => ({
      ...house,
      draftY: data.unitsConsumed !== null ? String(data.unitsConsumed) : house.draftY,
      draftX: chosenAmount !== null ? String(chosenAmount) : house.draftX,
      draftLabel: data.billMonth || house.draftLabel,
    }));

    const parts: string[] = [];
    if (data.unitsConsumed !== null) parts.push(`${formatUnits(data.unitsConsumed)} units`);
    if (chosenAmount !== null) parts.push(formatINR(chosenAmount));
    if (data.billMonth) parts.push(data.billMonth);
    flashStatus(
      parts.length > 0
        ? `Filled from Adani bill: ${parts.join(' · ')}.`
        : 'Bill scanned. Review or adjust values below.'
    );
  };

  const handleMeterReadingChange = (
    meterId: string,
    field: 'draftAfter' | 'beforeReading',
    value: string
  ) => {
    updateActiveHouse((house) => ({
      ...house,
      meters: house.meters.map((m) => (m.id === meterId ? { ...m, [field]: value } : m)),
    }));
  };

  const commitSaveBill = async () => {
    if (!activeHouse || !calc || !calc.canSave || calc.Y === null || calc.X === null) {
      return;
    }

    const label = activeHouse.draftLabel?.trim() || getDefaultMonthLabel();
    const billRecord: BillRecord = {
      id: crypto.randomUUID(),
      houseId: activeHouse.id,
      houseName: activeHouse.name,
      label,
      savedAt: Date.now(),
      Y: calc.Y,
      X: calc.X,
      divisor: calc.divisor,
      sumD1: calc.sumD1 ?? 0,
      outsideUnits: calc.outsideUnits ?? 0,
      totalDues: calc.totalDues ?? 0,
      meters: calc.people.map((p) => ({
        id: p.id,
        meterId: p.meterId,
        meterName: p.meterName,
        sharedBy: p.sharedBy,
        name: p.name,
        A: p.A,
        B: p.B,
        d1: p.d1 ?? 0,
        d2: p.d2 ?? 0,
        dues: p.duesRounded ?? 0,
      })),
    };

    const rolledOverHouse: House = {
      ...activeHouse,
      draftY: '',
      draftX: '',
      draftLabel: '',
      meters: calc.meters.map((m) => ({
        id: m.id,
        name: m.name,
        people: [...m.people],
        beforeReading: m.A,
        draftAfter: '',
      })),
    };

    try {
      await saveBillAndRollover(billRecord, rolledOverHouse);
      setHouses((prev) =>
        prev.map((h) => (h.id === rolledOverHouse.id ? rolledOverHouse : h))
      );
      setBills((prev) => [billRecord, ...prev]);
      setExtractedBill(null);
      flashStatus(`Saved "${label}" bill and rolled After (A) into Before (B) readings.`);
    } catch {
      setErrorMsg('Failed to save bill record to local database.');
    }
  };

  const handleSaveBillClick = () => {
    if (!activeHouse || !calc || !calc.canSave) {
      setErrorMsg('Enter valid Y, X, and After (A) readings (with A ≥ B) first.');
      return;
    }

    if (calc.sumExceedsY && calc.sumD1 !== null && calc.Y !== null) {
      setConfirmState({
        title: 'Personal meters exceed total units',
        message: `The sum of personal meters (${formatUnits(calc.sumD1)} units) is greater than the Total Bill Units Y (${formatUnits(calc.Y)} units). This creates a negative outside-meter adjustment. Save and roll over readings anyway?`,
        confirmLabel: 'Save Anyway',
        tone: 'warning',
        onConfirm: async () => {
          setConfirmState(null);
          await commitSaveBill();
        },
      });
      return;
    }

    void commitSaveBill();
  };

  const handleSaveModalHouse = async (housePayload: House) => {
    try {
      await saveHouse(housePayload);
      setHouses((prev) => {
        const exists = prev.some((h) => h.id === housePayload.id);
        return exists
          ? prev.map((h) => (h.id === housePayload.id ? housePayload : h))
          : [...prev, housePayload];
      });
      setActiveHouseId(housePayload.id);
      setModalState({ open: false, house: null });
      flashStatus(`Saved ${housePayload.name}.`);
    } catch {
      setErrorMsg('Failed to save house settings.');
    }
  };

  const handleRequestDeleteHouse = () => {
    if (!activeHouse || houses.length <= 1) return;
    const target = activeHouse;
    setConfirmState({
      title: `Delete ${target.name}?`,
      message: `This will permanently remove "${target.name}" along with all ${bills.length} saved bill records for this house.`,
      confirmLabel: 'Delete House',
      tone: 'danger',
      onConfirm: async () => {
        setConfirmState(null);
        try {
          await deleteHouseById(target.id);
          const remaining = houses.filter((h) => h.id !== target.id);
          setHouses(remaining);
          setActiveHouseId(remaining[0]?.id || null);
          flashStatus(`Deleted ${target.name}.`);
        } catch {
          setErrorMsg('Failed to delete house.');
        }
      },
    });
  };

  const handleRequestDeleteBill = (bill: BillRecord) => {
    setConfirmState({
      title: `Delete "${bill.label}" bill?`,
      message: `Remove the saved ${bill.label} bill (${formatINR(bill.X)}) from ${bill.houseName} history? Current meter readings will not be changed.`,
      confirmLabel: 'Delete Record',
      tone: 'danger',
      onConfirm: async () => {
        setConfirmState(null);
        try {
          await deleteBillById(bill.id);
          setBills((prev) => prev.filter((b) => b.id !== bill.id));
          flashStatus(`Deleted "${bill.label}" from history.`);
        } catch {
          setErrorMsg('Failed to delete bill record.');
        }
      },
    });
  };

  const handleCopyLiveSummary = async () => {
    if (!activeHouse || !calc || calc.totalDues === null) return;
    try {
      await copyToClipboard(buildLiveSummaryText(activeHouse, calc));
      flashStatus('Copied bill summary to clipboard.');
    } catch {
      setErrorMsg('Could not copy summary to clipboard.');
    }
  };

  const handleCopySavedBill = async (bill: BillRecord) => {
    try {
      await copyToClipboard(buildSavedBillSummaryText(bill));
      flashStatus(`Copied "${bill.label}" summary to clipboard.`);
    } catch {
      setErrorMsg('Could not copy bill summary.');
    }
  };

  const handleExportDB = async () => {
    try {
      const data = await exportDatabase();
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `electricity-bills-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      flashStatus('Exported local database backup.');
    } catch {
      setErrorMsg('Failed to export database backup.');
    }
  };

  const handleImportDB = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      await importDatabase(JSON.parse(text));
      const reloaded = await getAllHouses();
      setHouses(reloaded);
      const nextId = reloaded[0]?.id || null;
      setActiveHouseId(nextId);
      if (nextId) {
        const reloadedBills = await getBillsByHouse(nextId);
        setBills(reloadedBills);
      } else {
        setBills([]);
      }
      flashStatus('Database backup restored successfully.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to import backup file.');
    } finally {
      e.target.value = '';
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-6">
        <div className="w-full max-w-md space-y-3 rounded-xl border border-slate-200 bg-white p-6">
          <div className="h-5 w-48 animate-pulse rounded bg-slate-200" />
          <div className="h-4 w-72 animate-pulse rounded bg-slate-100" />
          <div className="h-24 w-full animate-pulse rounded bg-slate-100" />
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 lg:flex-row">
      {/* Workspace Sidebar */}
      <aside className="flex w-full flex-col border-b border-slate-200 bg-white lg:sticky lg:top-0 lg:h-screen lg:w-64 lg:shrink-0 lg:border-r lg:border-b-0">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-700 text-white">
              <Zap className="h-4 w-4" />
            </div>
            <span className="text-sm font-bold tracking-tight text-slate-900 whitespace-nowrap">
              Electricity Ledger
            </span>
          </div>

          <button
            type="button"
            onClick={() => setModalState({ open: true, house: null })}
            className="inline-flex h-8 items-center gap-1 rounded-lg bg-blue-700 px-3 text-xs font-medium text-white transition-colors hover:bg-blue-800 lg:hidden whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            Add House
          </button>
        </div>

        {/* Houses Navigation */}
        <div className="flex-1 overflow-x-auto px-3 py-3 lg:overflow-y-auto lg:py-4">
          <div className="mb-2 hidden px-2 text-xs font-medium text-slate-400 lg:block">
            Houses
          </div>

          <nav
            aria-label="Houses"
            className="flex flex-row gap-1.5 lg:flex-col lg:gap-1"
          >
            {houses.map((h) => {
              const isActive = h.id === activeHouseId;
              return (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => {
                    setActiveHouseId(h.id);
                    setExtractedBill(null);
                    setErrorMsg('');
                  }}
                  className={`flex items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors whitespace-nowrap shrink-0 lg:w-full ${
                    isActive
                      ? 'bg-blue-50 font-semibold text-blue-800'
                      : 'font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Home
                    className={`h-4 w-4 shrink-0 ${
                      isActive ? 'text-blue-700' : 'text-slate-400'
                    }`}
                  />
                  <span className="truncate">{h.name}</span>
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={() => setModalState({ open: true, house: null })}
            className="mt-3 hidden h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:border-blue-400 hover:bg-blue-50/40 hover:text-blue-700 lg:flex whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            Add New House
          </button>
        </div>

        {/* Backup & Restore Actions */}
        <div className="border-t border-slate-200 px-3 py-3">
          <div className="mb-2 hidden px-2 text-xs font-medium text-slate-400 lg:block">
            Local Backup
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleExportDB}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5 text-slate-500" />
              Export DB
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap"
            >
              <Upload className="h-3.5 w-3.5 text-slate-500" />
              Import DB
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json"
              hidden
              onChange={handleImportDB}
            />
          </div>
        </div>
      </aside>

      {/* Main Workspace */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 px-4 py-3.5 backdrop-blur-sm sm:px-6 lg:px-8">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-sm">
                <span className="hidden text-slate-400 sm:inline">Houses</span>
                <span className="hidden text-slate-300 sm:inline">/</span>
                <h1 className="truncate text-base font-bold tracking-tight text-slate-900">
                  {activeHouse ? activeHouse.name : 'Electricity Bill Calculator'}
                </h1>
              </div>
            </div>

            {activeHouse && (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setModalState({ open: true, house: activeHouse })}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap shrink-0"
                >
                  <Pencil className="h-3.5 w-3.5 text-slate-500" />
                  Edit House &amp; Meters
                </button>
                {houses.length > 1 && (
                  <button
                    type="button"
                    onClick={handleRequestDeleteHouse}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 text-xs font-medium text-red-600 transition-colors hover:bg-red-50 whitespace-nowrap shrink-0"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Delete</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </header>

        {/* Main Scrollable Content */}
        <main className="mx-auto w-full max-w-5xl flex-1 space-y-6 px-4 py-6 sm:px-6 lg:px-8">
          {/* Status / Error Alerts */}
          {statusMsg && (
            <div
              role="status"
              className="flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
            >
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                <span>{statusMsg}</span>
              </div>
              <button
                type="button"
                onClick={() => setStatusMsg('')}
                aria-label="Dismiss message"
                className="text-emerald-700 hover:text-emerald-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
            >
              <div className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
                <span>{errorMsg}</span>
              </div>
              <button
                type="button"
                onClick={() => setErrorMsg('')}
                aria-label="Dismiss error"
                className="text-red-700 hover:text-red-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {activeHouse && calc && (
            <>
              {/* Section 1: Bill Parameters & Meter Readings */}
              <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                <div className="border-b border-slate-200 px-6 py-4">
                  <h2 className="text-base font-semibold text-slate-900">
                    Current Bill &amp; Meter Readings
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Upload an Adani Electricity bill PDF or enter totals manually, then add
                    each meter&apos;s After (A) reading.
                  </p>
                </div>

                {/* Adani Bill PDF / Image Auto-fill Bar */}
                <BillImportBar
                  extracted={extractedBill}
                  currentAmountX={activeHouse.draftX ?? ''}
                  onExtracted={handleBillExtracted}
                  onSelectAmount={(amount) =>
                    handleBillFieldChange('draftX', String(amount))
                  }
                  onClearExtracted={() => setExtractedBill(null)}
                  onError={(msg) => setErrorMsg(msg)}
                />

                {/* Consolidated Bill Inputs */}
                <div className="grid grid-cols-1 gap-4 px-6 py-5 sm:grid-cols-3">
                  <label className="flex flex-col gap-1.5">
                    <span className="text-xs font-medium text-slate-600">
                      Billing Month / Label
                    </span>
                    <input
                      type="text"
                      value={activeHouse.draftLabel ?? ''}
                      onChange={(e) => handleBillFieldChange('draftLabel', e.target.value)}
                      placeholder={getDefaultMonthLabel()}
                      className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 transition-colors placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
                    />
                  </label>

                  <label className="flex flex-col gap-1.5">
                    <span className="text-xs font-medium text-slate-600">
                      Total Units Consumed (Y)
                    </span>
                    <div className="relative">
                      <input
                        type="number"
                        step="any"
                        min="0"
                        value={activeHouse.draftY ?? ''}
                        onChange={(e) => handleBillFieldChange('draftY', e.target.value)}
                        placeholder="e.g. 500"
                        className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-3 pr-12 font-mono text-sm tabular-nums text-slate-900 transition-colors placeholder:font-sans placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
                      />
                      <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-slate-400">
                        kWh
                      </span>
                    </div>
                  </label>

                  <label className="flex flex-col gap-1.5">
                    <span className="text-xs font-medium text-slate-600">
                      Total Bill Amount (X) in ₹
                    </span>
                    <div className="relative">
                      <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 font-mono text-sm text-slate-400">
                        ₹
                      </span>
                      <input
                        type="number"
                        step="any"
                        min="0"
                        value={activeHouse.draftX ?? ''}
                        onChange={(e) => handleBillFieldChange('draftX', e.target.value)}
                        placeholder="e.g. 4000"
                        className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-7 pr-3 font-mono text-sm tabular-nums text-slate-900 transition-colors placeholder:font-sans placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
                      />
                    </div>
                  </label>
                </div>

                {/* Meter Readings Rows */}
                <div className="border-t border-slate-200">
                  <div className="hidden grid-cols-[minmax(170px,1.4fr)_84px_1fr_1fr_130px] items-center gap-4 bg-slate-50/80 px-6 py-2.5 text-xs font-medium text-slate-500 sm:grid">
                    <span>Meter &amp; People</span>
                    <span className="text-center">People</span>
                    <span>Before Units (B) — stored</span>
                    <span>After Units (A) — current</span>
                    <span className="text-right">Personal (D1)</span>
                  </div>

                  <div className="divide-y divide-slate-100">
                    {calc.meters.map((m) => (
                      <div
                        key={m.id}
                        className={`grid grid-cols-1 items-center gap-3 px-6 py-3.5 transition-colors sm:grid-cols-[minmax(170px,1.4fr)_84px_1fr_1fr_130px] sm:gap-4 ${
                          m.invalidOrder ? 'bg-red-50/50' : 'hover:bg-slate-50/40'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2 sm:block">
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-slate-900">
                              {m.name}
                            </div>
                            <div className="mt-0.5 text-xs text-slate-500">
                              {m.people.join(', ')}
                            </div>
                          </div>
                          <div className="text-right font-mono text-xs tabular-nums sm:hidden">
                            <span className="text-slate-500">
                              {m.peopleCount} {m.peopleCount === 1 ? 'person' : 'people'}
                            </span>
                            <div
                              className={
                                m.invalidOrder
                                  ? 'font-semibold text-red-600'
                                  : 'text-slate-700'
                              }
                            >
                              D1:{' '}
                              {m.perPersonD1 !== null
                                ? `${formatUnits(m.perPersonD1)} u`
                                : '—'}
                            </div>
                          </div>
                        </div>

                        <div className="hidden text-center font-mono text-xs tabular-nums text-slate-600 sm:block">
                          {m.peopleCount}
                          {m.peopleCount > 1 && (
                            <div className="text-[11px] text-slate-400">
                              ÷{m.peopleCount}
                            </div>
                          )}
                        </div>

                        <label className="flex flex-col gap-1">
                          <span className="text-xs text-slate-500 sm:hidden">
                            Before Units (B) — stored
                          </span>
                          <input
                            type="number"
                            step="any"
                            value={m.beforeReading}
                            onChange={(e) =>
                              handleMeterReadingChange(m.id, 'beforeReading', e.target.value)
                            }
                            aria-label={`${m.name} Before Units (B)`}
                            className="h-10 rounded-lg border border-slate-200 bg-slate-50/70 px-3 font-mono text-sm tabular-nums text-slate-700 transition-colors focus:border-blue-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-100"
                          />
                        </label>

                        <div className="flex flex-col gap-1">
                          <label className="flex flex-col gap-1">
                            <span className="text-xs text-slate-500 sm:hidden">
                              After Units (A) — current
                            </span>
                            <input
                              type="number"
                              step="any"
                              value={m.draftAfter ?? ''}
                              onChange={(e) =>
                                handleMeterReadingChange(m.id, 'draftAfter', e.target.value)
                              }
                              placeholder="Current reading"
                              aria-label={`${m.name} After Units (A)`}
                              className={`h-10 rounded-lg border bg-white px-3 font-mono text-sm tabular-nums text-slate-900 transition-colors placeholder:font-sans placeholder:text-slate-400 focus:outline-none focus:ring-2 ${
                                m.invalidOrder
                                  ? 'border-red-400 focus:border-red-600 focus:ring-red-100'
                                  : 'border-slate-200 focus:border-blue-600 focus:ring-blue-100'
                              }`}
                            />
                          </label>
                          {m.invalidOrder && (
                            <span className="text-xs font-medium text-red-600">
                              After (A) is less than Before (B)
                            </span>
                          )}
                        </div>

                        <div
                          className={`hidden text-right font-mono tabular-nums sm:block ${
                            m.invalidOrder
                              ? 'text-sm font-semibold text-red-600'
                              : m.perPersonD1 !== null
                                ? 'text-sm font-medium text-slate-900'
                                : 'text-sm text-slate-400'
                          }`}
                        >
                          {m.perPersonD1 !== null ? (
                            <>
                              <div>{formatUnits(m.perPersonD1)}</div>
                              {m.peopleCount > 1 && m.meterDiff !== null && (
                                <div className="text-[11px] font-normal text-slate-400">
                                  {formatUnits(m.meterDiff)} ÷ {m.peopleCount} each
                                </div>
                              )}
                            </>
                          ) : (
                            '—'
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </section>

              {/* Section 2: Amount Owed Summary */}
              <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">
                      Amount Owed by Person
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Rounded to the nearest whole rupee (₹)
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={calc.totalDues === null}
                      onClick={handleCopyLiveSummary}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      <Copy className="h-3.5 w-3.5 text-slate-500" />
                      Copy Summary
                    </button>
                    <button
                      type="button"
                      disabled={!calc.canSave}
                      onClick={handleSaveBillClick}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-700 px-4 text-xs font-medium text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      <Save className="h-3.5 w-3.5" />
                      Save Bill &amp; Roll Over Readings
                    </button>
                  </div>
                </div>

                {/* Per-Person Dues Strip */}
                <div
                  className={`grid bg-white ${
                    calc.people.length === 1
                      ? 'grid-cols-1'
                      : calc.people.length === 2
                        ? 'grid-cols-1 sm:grid-cols-2'
                        : calc.people.length === 3
                          ? 'grid-cols-1 sm:grid-cols-3'
                          : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
                  }`}
                >
                  {calc.people.map((p) => (
                    <div
                      key={p.id}
                      className="-mr-px -mb-px flex flex-col justify-between border-r border-b border-slate-200 bg-white px-6 py-5"
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-sm font-semibold text-slate-900">{p.name}</span>
                        <span className="font-mono text-[11px] text-slate-400 whitespace-nowrap">
                          {p.meterName}
                          {p.sharedBy > 1 ? ` · ÷${p.sharedBy}` : ''}
                        </span>
                      </div>
                      <div className="mt-2 font-mono text-2xl font-bold tracking-tight tabular-nums text-blue-700">
                        {p.duesRounded !== null ? formatINR(p.duesRounded) : '—'}
                      </div>
                      <div className="mt-1.5 font-mono text-xs tabular-nums text-slate-500">
                        {p.d2 !== null && p.d1 !== null && calc.outsideShare !== null
                          ? `${formatUnits(p.d1)} + ${formatUnits(calc.outsideShare)} = ${formatUnits(p.d2)} units`
                          : 'Waiting for readings'}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Summary Metrics Strip */}
                <div className="grid grid-cols-2 gap-4 border-t border-slate-200 bg-slate-50/80 px-6 py-4 lg:grid-cols-4">
                  <div>
                    <div className="text-xs text-slate-500">Personal Meters (ΣD1)</div>
                    <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900">
                      {calc.sumD1 !== null ? `${formatUnits(calc.sumD1)} units` : '—'}
                    </div>
                  </div>

                  <div>
                    <div className="text-xs text-slate-500">Outside Meter (Y − ΣD1)</div>
                    <div
                      className={`mt-0.5 flex items-center gap-1 font-mono text-sm font-semibold tabular-nums ${
                        calc.sumExceedsY ? 'text-amber-700' : 'text-slate-900'
                      }`}
                    >
                      {calc.sumExceedsY && (
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                      )}
                      <span>
                        {calc.outsideUnits !== null
                          ? `${formatUnits(calc.outsideUnits)} units`
                          : '—'}
                      </span>
                    </div>
                  </div>

                  <div>
                    <div className="text-xs text-slate-500">
                      Outside Share Added Each (÷{calc.divisor})
                    </div>
                    <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900">
                      {calc.outsideShare !== null
                        ? `${formatUnits(calc.outsideShare)} units`
                        : '—'}
                    </div>
                  </div>

                  <div>
                    <div className="text-xs text-slate-500">Sum of Person Dues</div>
                    <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900">
                      {calc.totalDues !== null ? formatINR(calc.totalDues) : '—'}
                      {calc.X !== null && (
                        <span className="font-normal text-slate-500">
                          {' '}
                          / {formatINR(calc.X)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </section>

              {/* Section 3: Strict Calculation Table */}
              <CalculationTable calc={calc} />

              {/* Section 4: Saved Bill History */}
              <BillHistory
                houseName={activeHouse.name}
                bills={bills}
                onCopyBill={handleCopySavedBill}
                onRequestDeleteBill={handleRequestDeleteBill}
              />
            </>
          )}
        </main>

        <CopyrightFooter />
      </div>

      {/* Add / Edit House Modal */}
      {modalState.open && (
        <HouseModal
          initialHouse={modalState.house}
          onClose={() => setModalState({ open: false, house: null })}
          onSave={handleSaveModalHouse}
        />
      )}

      {/* Confirmation Modal */}
      {confirmState && (
        <ConfirmModal
          title={confirmState.title}
          message={confirmState.message}
          confirmLabel={confirmState.confirmLabel}
          tone={confirmState.tone}
          onConfirm={confirmState.onConfirm}
          onCancel={() => setConfirmState(null)}
        />
      )}
    </div>
  );
}
