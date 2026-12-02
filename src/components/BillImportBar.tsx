import React, { useRef, useState } from 'react';
import { FileText, FileUp, Loader2, X } from 'lucide-react';
import type { ExtractedBillData } from '../types';

interface BillImportBarProps {
  extracted: ExtractedBillData | null;
  currentAmountX: string;
  onExtracted: (data: ExtractedBillData) => void;
  onSelectAmount: (amount: number) => void;
  onClearExtracted: () => void;
  onError: (msg: string) => void;
}

const ACCEPTED_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

const MAX_FILE_BYTES = 10 * 1024 * 1024;

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read the selected file.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read the selected file.'));
    reader.readAsDataURL(file);
  });
}

function formatExactINR(amount: number): string {
  return `₹${amount.toLocaleString('en-IN', {
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export default function BillImportBar({
  extracted,
  currentAmountX,
  onExtracted,
  onSelectAmount,
  onClearExtracted,
  onError,
}: BillImportBarProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [dragActive, setDragActive] = useState(false);

  const processFile = async (file: File) => {
    const mimeType =
      file.type ||
      (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : '');

    if (!ACCEPTED_MIME_TYPES.has(mimeType)) {
      onError('Please upload a PDF or image (PNG, JPG, WebP) of your electricity bill.');
      return;
    }

    if (file.size > MAX_FILE_BYTES) {
      onError('Bill file is larger than 10 MB. Please upload a smaller PDF or image.');
      return;
    }

    setExtracting(true);
    onError('');

    try {
      const fileData = await readFileAsBase64(file);
      const response = await fetch('/api/extract-bill', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileData, mimeType }),
      });

      const payload = await response.json();
      if (!response.ok) {
        throw new Error(
          typeof payload?.error === 'string'
            ? payload.error
            : 'Could not extract values from this bill. Please enter them manually.'
        );
      }

      onExtracted({
        fileName: file.name,
        unitsConsumed: payload.unitsConsumed ?? null,
        payableAmount: payload.payableAmount ?? null,
        totalBillAmount: payload.totalBillAmount ?? null,
        currentMonthBill: payload.currentMonthBill ?? null,
        billMonth: payload.billMonth ?? null,
        billPeriod: payload.billPeriod ?? null,
        caNumber: payload.caNumber ?? null,
        provider: payload.provider ?? null,
      });
    } catch (err) {
      onError(
        err instanceof Error
          ? err.message
          : 'Failed to scan bill. You can still enter values manually.'
      );
    } finally {
      setExtracting(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void processFile(file);
    }
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file && !extracting) {
      void processFile(file);
    }
  };

  // Build deduplicated selectable bill amount options when Adani bill has multiple totals
  const amountOptions: Array<{ label: string; value: number }> = [];
  if (extracted) {
    const seen = new Set<number>();
    const pushIfUnique = (label: string, val: number | null) => {
      if (val !== null && !seen.has(val)) {
        seen.add(val);
        amountOptions.push({ label, value: val });
      }
    };
    pushIfUnique('Payable', extracted.payableAmount);
    pushIfUnique('Total (A+B+C)', extracted.totalBillAmount);
    pushIfUnique('Current Month', extracted.currentMonthBill);
  }

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!extracting) setDragActive(true);
      }}
      onDragLeave={() => setDragActive(false)}
      onDrop={handleDrop}
      className={`border-b border-slate-200 px-6 py-3.5 transition-colors ${
        dragActive ? 'bg-blue-50/70' : 'bg-slate-50/60'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <FileText className="h-4 w-4 shrink-0 text-slate-400" />
          <div className="min-w-0 text-xs text-slate-600">
            {extracting ? (
              <span className="font-medium text-blue-700">
                Reading Adani Electricity bill and extracting units &amp; amount…
              </span>
            ) : (
              <span>
                <span className="font-medium text-slate-800">Auto-fill from Adani Bill:</span>{' '}
                Upload or drop a PDF / screenshot to fill Units (Y) and Bill Amount (X), or type
                manually below.
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <input
            ref={inputRef}
            type="file"
            accept="application/pdf,image/png,image/jpeg,image/webp"
            hidden
            onChange={handleFileChange}
          />
          <button
            type="button"
            disabled={extracting}
            onClick={() => inputRef.current?.click()}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800 transition-colors hover:border-blue-400 hover:bg-blue-50/40 hover:text-blue-700 disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            {extracting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600" />
                Scanning…
              </>
            ) : (
              <>
                <FileUp className="h-3.5 w-3.5 text-slate-500" />
                Upload Bill PDF
              </>
            )}
          </button>
        </div>
      </div>

      {extracted && !extracting && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/80 pt-3">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
            <span className="font-medium text-emerald-700">Bill imported</span>
            <span aria-hidden="true">·</span>
            <span className="max-w-[200px] truncate text-slate-700" title={extracted.fileName}>
              {extracted.fileName}
            </span>
            {extracted.caNumber && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">CA {extracted.caNumber}</span>
              </>
            )}
            {extracted.billPeriod && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{extracted.billPeriod}</span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {amountOptions.length > 1 && (
              <div
                role="group"
                aria-label="Choose extracted bill amount"
                className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-200/70 p-0.5"
              >
                {amountOptions.map((opt) => {
                  const active = Number(currentAmountX) === opt.value;
                  return (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => onSelectAmount(opt.value)}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-white text-blue-700 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {opt.label}{' '}
                      <span className="font-mono tabular-nums">
                        {formatExactINR(opt.value)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            <button
              type="button"
              onClick={onClearExtracted}
              aria-label="Dismiss imported bill summary"
              className="flex h-6 w-6 items-center justify-center rounded text-slate-400 transition-colors hover:bg-slate-200/70 hover:text-slate-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
