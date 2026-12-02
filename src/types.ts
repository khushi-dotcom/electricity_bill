export interface MeterConfig {
  id: string;
  name: string;
  beforeReading: number | string;
  draftAfter: string;
}

export interface House {
  id: string;
  name: string;
  divisor: number;
  meters: MeterConfig[];
  draftY: string;
  draftX: string;
  draftLabel: string;
  createdAt: number;
}

export interface BillMeterRecord {
  id: string;
  name: string;
  A: number;
  B: number;
  d1: number;
  d2: number;
  dues: number;
}

export interface BillRecord {
  id: string;
  houseId: string;
  houseName: string;
  label: string;
  savedAt: number;
  Y: number;
  X: number;
  divisor: number;
  sumD1: number;
  outsideUnits: number;
  totalDues: number;
  meters: BillMeterRecord[];
}

export interface DatabaseBackup {
  version: number;
  exportedAt: string;
  houses: House[];
  bills: BillRecord[];
}

export interface CalculatedMeterRow extends MeterConfig {
  A: number;
  B: number;
  hasA: boolean;
  hasB: boolean;
  d1: number | null;
  invalidOrder: boolean;
  d2: number | null;
  duesExact: number | null;
  duesRounded: number | null;
}

export interface BillCalculation {
  Y: number | null;
  X: number | null;
  divisor: number;
  meters: CalculatedMeterRow[];
  sumD1: number | null;
  outsideUnits: number | null;
  outsideShare: number | null;
  totalDues: number | null;
  anyNegativeD1: boolean;
  sumExceedsY: boolean;
  canSave: boolean;
}

export interface ExtractedBillData {
  fileName: string;
  unitsConsumed: number | null;
  payableAmount: number | null;
  totalBillAmount: number | null;
  currentMonthBill: number | null;
  billMonth: string | null;
  billPeriod: string | null;
  caNumber: string | null;
  provider: string | null;
}
