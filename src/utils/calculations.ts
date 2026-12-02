import type { BillCalculation, BillRecord, House } from '../types';

export function formatINR(num: number): string {
  return `₹${Math.round(num).toLocaleString('en-IN')}`;
}

export function formatUnits(num: number): string {
  return Number(num.toFixed(2)).toString();
}

export function getDefaultMonthLabel(): string {
  return new Date().toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
  });
}

export function calculateBill(house: House | null): BillCalculation | null {
  if (!house) return null;

  const Y = parseFloat(house.draftY);
  const X = parseFloat(house.draftX);
  const hasY = !Number.isNaN(Y) && Y > 0;
  const hasX = !Number.isNaN(X) && X >= 0;
  const divisor = Number(house.divisor) || 4;

  const rows = house.meters.map((m) => {
    const A = parseFloat(m.draftAfter);
    const B = parseFloat(String(m.beforeReading));
    const hasA = m.draftAfter !== '' && !Number.isNaN(A);
    const hasB = m.beforeReading !== '' && !Number.isNaN(B);
    const d1 = hasA && hasB ? A - B : null;
    const invalidOrder = hasA && hasB && A < B;
    return { ...m, A, B, hasA, hasB, d1, invalidOrder };
  });

  const allD1Ready = rows.length > 0 && rows.every((r) => r.d1 !== null);
  const sumD1 = allD1Ready ? rows.reduce((acc, r) => acc + (r.d1 ?? 0), 0) : null;
  const outsideUnits = allD1Ready && hasY && sumD1 !== null ? Y - sumD1 : null;
  const outsideShare = outsideUnits !== null ? outsideUnits / divisor : null;

  const finalMeters = rows.map((r) => {
    const d2 = r.d1 !== null && outsideShare !== null ? r.d1 + outsideShare : null;
    const duesExact = d2 !== null && hasX && hasY ? (d2 * X) / Y : null;
    const duesRounded = duesExact !== null ? Math.round(duesExact) : null;
    return { ...r, d2, duesExact, duesRounded };
  });

  const totalDues =
    finalMeters.length > 0 && finalMeters.every((m) => m.duesRounded !== null)
      ? finalMeters.reduce((acc, m) => acc + (m.duesRounded ?? 0), 0)
      : null;

  const anyNegativeD1 = rows.some((r) => r.invalidOrder);
  const sumExceedsY = outsideUnits !== null && outsideUnits < 0;
  const canSave = hasY && hasX && allD1Ready && !anyNegativeD1 && finalMeters.length > 0;

  return {
    Y: hasY ? Y : null,
    X: hasX ? X : null,
    divisor,
    meters: finalMeters,
    sumD1,
    outsideUnits,
    outsideShare,
    totalDues,
    anyNegativeD1,
    sumExceedsY,
    canSave,
  };
}

export function buildLiveSummaryText(house: House, calc: BillCalculation): string {
  const label = house.draftLabel?.trim() || getDefaultMonthLabel();
  const outsideShare = calc.outsideShare ?? 0;
  const lines = [
    `*${house.name} — Electricity Bill (${label})*`,
    `Total Bill: ${formatINR(calc.X ?? 0)} | Total Units: ${calc.Y ?? 0}`,
    `Outside Units: ${formatUnits(calc.outsideUnits ?? 0)} (÷${calc.divisor} = +${formatUnits(outsideShare)} units/meter)`,
    '',
    ...calc.meters.map(
      (m) =>
        `• ${m.name}: ${formatINR(m.duesRounded ?? 0)} (${formatUnits(m.d1 ?? 0)} + ${formatUnits(outsideShare)} = ${formatUnits(m.d2 ?? 0)} units)`
    ),
  ];
  return lines.join('\n');
}

export function buildSavedBillSummaryText(bill: BillRecord): string {
  const outsideShare = bill.outsideUnits / bill.divisor;
  const lines = [
    `*${bill.houseName} — Electricity Bill (${bill.label})*`,
    `Total Bill: ${formatINR(bill.X)} | Total Units: ${bill.Y}`,
    `Outside Units: ${formatUnits(bill.outsideUnits)} (÷${bill.divisor} = +${formatUnits(outsideShare)} units/meter)`,
    '',
    ...bill.meters.map(
      (m) =>
        `• ${m.name}: ${formatINR(m.dues)} (${formatUnits(m.d1)} + ${formatUnits(outsideShare)} = ${formatUnits(m.d2)} units)`
    ),
  ];
  return lines.join('\n');
}

export async function copyToClipboard(text: string): Promise<void> {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // Fallback below if iframe clipboard permission is restricted
    }
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();
  document.execCommand('copy');
  document.body.removeChild(textarea);
}
