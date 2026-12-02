import type {
  BillCalculation,
  BillRecord,
  CalculatedMeterRow,
  CalculatedPersonRow,
  House,
} from '../types';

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

  const meterRows: CalculatedMeterRow[] = house.meters.map((m) => {
    const people =
      Array.isArray(m.people) && m.people.length > 0 ? m.people : [m.name || 'Person 1'];
    const peopleCount = Math.max(1, people.length);
    const A = parseFloat(m.draftAfter);
    const B = parseFloat(String(m.beforeReading));
    const hasA = m.draftAfter !== '' && !Number.isNaN(A);
    const hasB = m.beforeReading !== '' && !Number.isNaN(B);
    const meterDiff = hasA && hasB ? A - B : null;
    const perPersonD1 = meterDiff !== null ? meterDiff / peopleCount : null;
    const invalidOrder = hasA && hasB && A < B;
    return {
      ...m,
      people,
      A,
      B,
      hasA,
      hasB,
      meterDiff,
      peopleCount,
      perPersonD1,
      invalidOrder,
    };
  });

  const allMetersReady =
    meterRows.length > 0 && meterRows.every((r) => r.meterDiff !== null);

  // Sum of personal D1 across all people equals sum of (A - B) across all meters
  const sumD1 = allMetersReady
    ? meterRows.reduce((acc, r) => acc + (r.meterDiff ?? 0), 0)
    : null;

  const outsideUnits = allMetersReady && hasY && sumD1 !== null ? Y - sumD1 : null;
  const outsideShare = outsideUnits !== null ? outsideUnits / divisor : null;

  const peopleRows: CalculatedPersonRow[] = [];
  for (const m of meterRows) {
    m.people.forEach((personName, idx) => {
      const d1 = m.perPersonD1;
      const d2 = d1 !== null && outsideShare !== null ? d1 + outsideShare : null;
      const duesExact = d2 !== null && hasX && hasY ? (d2 * X) / Y : null;
      const duesRounded = duesExact !== null ? Math.round(duesExact) : null;
      peopleRows.push({
        id: `${m.id}-p-${idx}`,
        meterId: m.id,
        meterName: m.name,
        name: personName,
        sharedBy: m.peopleCount,
        A: m.A,
        B: m.B,
        hasA: m.hasA,
        hasB: m.hasB,
        meterDiff: m.meterDiff,
        d1,
        invalidOrder: m.invalidOrder,
        d2,
        duesExact,
        duesRounded,
      });
    });
  }

  const totalDues =
    peopleRows.length > 0 && peopleRows.every((p) => p.duesRounded !== null)
      ? peopleRows.reduce((acc, p) => acc + (p.duesRounded ?? 0), 0)
      : null;

  const anyNegativeD1 = meterRows.some((r) => r.invalidOrder);
  const sumExceedsY = outsideUnits !== null && outsideUnits < 0;
  const canSave = hasY && hasX && allMetersReady && !anyNegativeD1 && peopleRows.length > 0;

  return {
    Y: hasY ? Y : null,
    X: hasX ? X : null,
    divisor,
    meters: meterRows,
    people: peopleRows,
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
    `Outside Units: ${formatUnits(calc.outsideUnits ?? 0)} (÷${calc.divisor} = +${formatUnits(outsideShare)} units/person)`,
    '',
    ...calc.people.map((p) => {
      const shareTag = p.sharedBy > 1 ? ` [${p.meterName} ÷${p.sharedBy}]` : '';
      return `• ${p.name}${shareTag}: ${formatINR(p.duesRounded ?? 0)} (${formatUnits(p.d1 ?? 0)} + ${formatUnits(outsideShare)} = ${formatUnits(p.d2 ?? 0)} units)`;
    }),
  ];
  return lines.join('\n');
}

export function buildSavedBillSummaryText(bill: BillRecord): string {
  const outsideShare = bill.outsideUnits / bill.divisor;
  const lines = [
    `*${bill.houseName} — Electricity Bill (${bill.label})*`,
    `Total Bill: ${formatINR(bill.X)} | Total Units: ${bill.Y}`,
    `Outside Units: ${formatUnits(bill.outsideUnits)} (÷${bill.divisor} = +${formatUnits(outsideShare)} units/person)`,
    '',
    ...bill.meters.map((p) => {
      const shareTag =
        p.sharedBy && p.sharedBy > 1 && p.meterName
          ? ` [${p.meterName} ÷${p.sharedBy}]`
          : '';
      return `• ${p.name}${shareTag}: ${formatINR(p.dues)} (${formatUnits(p.d1)} + ${formatUnits(outsideShare)} = ${formatUnits(p.d2)} units)`;
    }),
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
