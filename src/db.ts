import type { BillRecord, DatabaseBackup, House, MeterConfig } from './types';

const DB_NAME = 'electricity-bill-db';
const DB_VERSION = 1;

export const DEFAULT_HOUSE: House = {
  id: 'valentine-house',
  name: 'Valentine House',
  divisor: 4,
  meters: [
    {
      id: 'm-1',
      name: 'Meter 1',
      people: ['Khushi'],
      beforeReading: 0,
      draftAfter: '',
    },
    {
      id: 'm-2',
      name: 'Meter 2',
      people: ['Vasundhara'],
      beforeReading: 0,
      draftAfter: '',
    },
    {
      id: 'm-3',
      name: 'Meter 3',
      people: ['Kirti', 'Rupali'],
      beforeReading: 0,
      draftAfter: '',
    },
  ],
  draftY: '',
  draftX: '',
  draftLabel: '',
  createdAt: Date.now(),
};

function normalizeMeter(
  rawMeter: Partial<MeterConfig> & { id?: string; name?: string },
  index: number,
  houseId: string
): { meter: MeterConfig; migrated: boolean } {
  if (Array.isArray(rawMeter.people) && rawMeter.people.length > 0) {
    return {
      meter: {
        id: rawMeter.id || crypto.randomUUID(),
        name: rawMeter.name?.trim() || `Meter ${index + 1}`,
        people: rawMeter.people.map((p, i) => String(p).trim() || `Person ${i + 1}`),
        beforeReading: rawMeter.beforeReading ?? 0,
        draftAfter: rawMeter.draftAfter ?? '',
      },
      migrated: false,
    };
  }

  // Legacy migration: convert older single-name meters into Meter N + people[]
  const rawName = (rawMeter.name || '').trim();
  let people: string[];
  if (
    houseId === 'valentine-house' &&
    /rupali\s*&\s*kirti|kirti\s*&\s*rupali/i.test(rawName)
  ) {
    people = ['Kirti', 'Rupali'];
  } else if (rawName.includes('&')) {
    people = rawName
      .split('&')
      .map((s) => s.trim())
      .filter(Boolean);
    if (people.length === 0) people = [`Person ${index + 1}`];
  } else {
    people = [rawName || `Person ${index + 1}`];
  }

  return {
    meter: {
      id: rawMeter.id || crypto.randomUUID(),
      name: `Meter ${index + 1}`,
      people,
      beforeReading: rawMeter.beforeReading ?? 0,
      draftAfter: rawMeter.draftAfter ?? '',
    },
    migrated: true,
  };
}

function normalizeHouse(rawHouse: House): { house: House; migrated: boolean } {
  let anyMigrated = false;
  const meters = (rawHouse.meters || []).map((m, idx) => {
    const res = normalizeMeter(m, idx, rawHouse.id);
    if (res.migrated) anyMigrated = true;
    return res.meter;
  });

  return {
    house: {
      ...rawHouse,
      meters,
    },
    migrated: anyMigrated,
  };
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('houses')) {
        db.createObjectStore('houses', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('bills')) {
        const billStore = db.createObjectStore('bills', { keyPath: 'id' });
        billStore.createIndex('houseId', 'houseId', { unique: false });
      }
      if (!db.objectStoreNames.contains('meta')) {
        db.createObjectStore('meta', { keyPath: 'key' });
      }
    };

    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function reqToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function txToPromise(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Database transaction aborted.'));
  });
}

export async function initDB(): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(['houses', 'meta'], 'readwrite');
  const metaStore = tx.objectStore('meta');
  const houseStore = tx.objectStore('houses');

  const seeded = await reqToPromise(metaStore.get('seeded'));
  const existingHouses = await reqToPromise<House[]>(houseStore.getAll());

  if (!seeded && existingHouses.length === 0) {
    houseStore.put(DEFAULT_HOUSE);
    metaStore.put({ key: 'seeded', value: true });
  } else {
    // Migrate any legacy houses that don't yet have meter.people[]
    for (const h of existingHouses) {
      const { house, migrated } = normalizeHouse(h);
      if (migrated) {
        houseStore.put(house);
      }
    }
  }

  await txToPromise(tx);
}

export async function getAllHouses(): Promise<House[]> {
  const db = await openDB();
  const tx = db.transaction('houses', 'readonly');
  const houses = await reqToPromise<House[]>(tx.objectStore('houses').getAll());
  return houses
    .map((h) => normalizeHouse(h).house)
    .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
}

export async function saveHouse(house: House): Promise<House> {
  const db = await openDB();
  const tx = db.transaction('houses', 'readwrite');
  tx.objectStore('houses').put(house);
  await txToPromise(tx);
  return house;
}

export async function deleteHouseById(houseId: string): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(['houses', 'bills'], 'readwrite');
  tx.objectStore('houses').delete(houseId);

  const billStore = tx.objectStore('bills');
  const index = billStore.index('houseId');
  const billKeys = await reqToPromise(index.getAllKeys(houseId));
  for (const key of billKeys) {
    billStore.delete(key);
  }

  await txToPromise(tx);
}

export async function getBillsByHouse(houseId: string): Promise<BillRecord[]> {
  const db = await openDB();
  const tx = db.transaction('bills', 'readonly');
  const index = tx.objectStore('bills').index('houseId');
  const bills = await reqToPromise<BillRecord[]>(index.getAll(houseId));
  return bills.sort((a, b) => b.savedAt - a.savedAt);
}

export async function saveBillAndRollover(
  billRecord: BillRecord,
  updatedHouse: House
): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(['bills', 'houses'], 'readwrite');
  tx.objectStore('bills').put(billRecord);
  tx.objectStore('houses').put(updatedHouse);
  await txToPromise(tx);
}

export async function deleteBillById(billId: string): Promise<void> {
  const db = await openDB();
  const tx = db.transaction('bills', 'readwrite');
  tx.objectStore('bills').delete(billId);
  await txToPromise(tx);
}

export async function exportDatabase(): Promise<DatabaseBackup> {
  const db = await openDB();
  const tx = db.transaction(['houses', 'bills'], 'readonly');
  const houses = await reqToPromise<House[]>(tx.objectStore('houses').getAll());
  const bills = await reqToPromise<BillRecord[]>(tx.objectStore('bills').getAll());
  return {
    version: DB_VERSION,
    exportedAt: new Date().toISOString(),
    houses,
    bills,
  };
}

export async function importDatabase(payload: unknown): Promise<void> {
  if (
    !payload ||
    typeof payload !== 'object' ||
    !Array.isArray((payload as DatabaseBackup).houses) ||
    !Array.isArray((payload as DatabaseBackup).bills)
  ) {
    throw new Error('Invalid backup file format. Expected houses and bills arrays.');
  }

  const typed = payload as DatabaseBackup;
  for (const h of typed.houses) {
    if (
      !h ||
      typeof h.id !== 'string' ||
      typeof h.name !== 'string' ||
      !Array.isArray(h.meters)
    ) {
      throw new Error('Backup contains an invalid house entry.');
    }
  }
  for (const b of typed.bills) {
    if (
      !b ||
      typeof b.id !== 'string' ||
      typeof b.houseId !== 'string' ||
      !Array.isArray(b.meters)
    ) {
      throw new Error('Backup contains an invalid bill entry.');
    }
  }

  const db = await openDB();
  const tx = db.transaction(['houses', 'bills', 'meta'], 'readwrite');
  const houseStore = tx.objectStore('houses');
  const billStore = tx.objectStore('bills');

  houseStore.clear();
  billStore.clear();

  for (const h of typed.houses) houseStore.put(normalizeHouse(h).house);
  for (const b of typed.bills) billStore.put(b);
  tx.objectStore('meta').put({ key: 'seeded', value: true });

  await txToPromise(tx);
}
