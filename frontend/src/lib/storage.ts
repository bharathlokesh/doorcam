import type {
  DoorcamSettings,
  DoorcamStats,
  KnownFace,
  KnownFaceRecord,
  VisitorEvent,
} from "@/types/doorcam";

const DB_NAME = "sentinel_doorcam_db";
const DB_VERSION = 1;
const STORE_FACES = "known_faces";
const STORE_EVENTS = "visitor_events";
const SETTINGS_KEY = "sentinel_doorcam_settings_v1";

export const DEFAULT_SETTINGS: DoorcamSettings = {
  camera_name: "Front Porch DoorCam",
  recognition_threshold: 0.48,
  event_cooldown_seconds: 15,
  auto_log_visitors: true,
  alert_on_unknown: true,
  chime_enabled: true,
  motion_sensitivity: 0.03,
};

function generateId(): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is not available in this environment."));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_FACES)) {
        db.createObjectStore(STORE_FACES, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(STORE_EVENTS)) {
        const store = db.createObjectStore(STORE_EVENTS, { keyPath: "id" });
        store.createIndex("created_at", "created_at", { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Failed to open IndexedDB"));
  });
}

async function getAllFromStore<T>(storeName: string): Promise<T[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readonly");
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result as T[]) ?? []);
    req.onerror = () => reject(req.error);
  });
}

async function getFromStore<T>(storeName: string, key: string): Promise<T | undefined> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readonly");
    const req = tx.objectStore(storeName).get(key);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => reject(req.error);
  });
}

async function putInStore<T>(storeName: string, value: T): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    tx.objectStore(storeName).put(value);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function deleteFromStore(storeName: string, key: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    tx.objectStore(storeName).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function clearStore(storeName: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    tx.objectStore(storeName).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export function getStoredSettings(): DoorcamSettings {
  if (typeof window === "undefined") return { ...DEFAULT_SETTINGS };
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveStoredSettings(updates: Partial<DoorcamSettings>): DoorcamSettings {
  const next = { ...getStoredSettings(), ...updates };
  if (typeof window !== "undefined") {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
  }
  return next;
}

export async function listFaceRecords(): Promise<KnownFaceRecord[]> {
  const records = await getAllFromStore<KnownFaceRecord>(STORE_FACES);
  return records.sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function listKnownFaces(): Promise<KnownFace[]> {
  const [records, events] = await Promise.all([
    listFaceRecords(),
    getAllFromStore<VisitorEvent>(STORE_EVENTS),
  ]);
  return records.map((rec) => {
    const personEvents = events.filter((e) => e.person_id === rec.id);
    const lastSeen =
      personEvents.length > 0
        ? personEvents.reduce((max, e) => (e.created_at > max ? e.created_at : max), "")
        : null;
    return {
      id: rec.id,
      name: rec.name,
      role: rec.role,
      notes: rec.notes,
      thumbnail_path: rec.thumbnail_path,
      created_at: rec.created_at,
      sample_count: rec.embeddings.length,
      visit_count: personEvents.length,
      last_seen_at: lastSeen,
    };
  });
}

export async function createKnownFaceRecord(params: {
  name: string;
  role: string;
  notes: string;
  thumbnailDataUrl: string | null;
  embedding: number[];
}): Promise<KnownFace> {
  const record: KnownFaceRecord = {
    id: generateId(),
    name: params.name.trim(),
    role: params.role.trim() || "guest",
    notes: params.notes.trim(),
    thumbnail_path: params.thumbnailDataUrl,
    embeddings: [params.embedding],
    created_at: new Date().toISOString(),
  };
  await putInStore(STORE_FACES, record);
  const faces = await listKnownFaces();
  return faces.find((f) => f.id === record.id)!;
}

export async function addSampleToFaceRecord(
  faceId: string,
  embedding: number[]
): Promise<KnownFace> {
  const existing = await getFromStore<KnownFaceRecord>(STORE_FACES, faceId);
  if (!existing) throw new Error("Known person not found.");
  const updated: KnownFaceRecord = {
    ...existing,
    embeddings: [...existing.embeddings, embedding],
  };
  await putInStore(STORE_FACES, updated);
  const faces = await listKnownFaces();
  return faces.find((f) => f.id === faceId)!;
}

export async function updateKnownFaceRecord(
  faceId: string,
  payload: { name?: string; role?: string; notes?: string }
): Promise<KnownFace> {
  const existing = await getFromStore<KnownFaceRecord>(STORE_FACES, faceId);
  if (!existing) throw new Error("Known person not found.");
  const updated: KnownFaceRecord = {
    ...existing,
    name: payload.name !== undefined ? payload.name.trim() : existing.name,
    role: payload.role !== undefined ? payload.role.trim() : existing.role,
    notes: payload.notes !== undefined ? payload.notes.trim() : existing.notes,
  };
  await putInStore(STORE_FACES, updated);

  // Sync updated name/role on matching visitor events
  const events = await getAllFromStore<VisitorEvent>(STORE_EVENTS);
  await Promise.all(
    events
      .filter((e) => e.person_id === faceId)
      .map((e) =>
        putInStore(STORE_EVENTS, {
          ...e,
          person_name: updated.name,
          person_role: updated.role,
        })
      )
  );

  const faces = await listKnownFaces();
  return faces.find((f) => f.id === faceId)!;
}

export async function deleteKnownFaceRecord(faceId: string): Promise<void> {
  await deleteFromStore(STORE_FACES, faceId);
}

export async function listEvents(params?: {
  event_type?: string;
  status?: string;
  search?: string;
  limit?: number;
}): Promise<{ events: VisitorEvent[]; stats: DoorcamStats }> {
  const all = await getAllFromStore<VisitorEvent>(STORE_EVENTS);
  const sorted = all.sort((a, b) => b.created_at.localeCompare(a.created_at));
  const faces = await listFaceRecords();

  const filtered = sorted.filter((ev) => {
    if (params?.event_type && params.event_type !== "all" && ev.event_type !== params.event_type) {
      return false;
    }
    if (params?.status && params.status !== "all" && ev.status !== params.status) {
      return false;
    }
    if (params?.search?.trim()) {
      const q = params.search.trim().toLowerCase();
      if (
        !ev.person_name.toLowerCase().includes(q) &&
        !ev.summary.toLowerCase().includes(q)
      ) {
        return false;
      }
    }
    return true;
  });

  const limited = params?.limit ? filtered.slice(0, params.limit) : filtered;
  const stats = computeStats(sorted, faces.length);
  return { events: limited, stats };
}

export async function createEventRecord(
  event: Omit<VisitorEvent, "id" | "created_at">
): Promise<VisitorEvent> {
  const record: VisitorEvent = {
    ...event,
    id: generateId(),
    created_at: new Date().toISOString(),
  };
  await putInStore(STORE_EVENTS, record);

  // Keep storage bounded to latest 50 events with snapshots
  const all = await getAllFromStore<VisitorEvent>(STORE_EVENTS);
  if (all.length > 50) {
    const oldest = all
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .slice(0, all.length - 50);
    await Promise.all(oldest.map((e) => deleteFromStore(STORE_EVENTS, e.id)));
  }

  return record;
}

export async function getEventRecord(eventId: string): Promise<VisitorEvent | undefined> {
  return getFromStore<VisitorEvent>(STORE_EVENTS, eventId);
}

export async function updateEventRecord(
  eventId: string,
  updates: Partial<VisitorEvent>
): Promise<VisitorEvent> {
  const existing = await getFromStore<VisitorEvent>(STORE_EVENTS, eventId);
  if (!existing) throw new Error("Event not found.");
  const updated: VisitorEvent = { ...existing, ...updates };
  await putInStore(STORE_EVENTS, updated);
  return updated;
}

export async function deleteEventRecord(eventId: string): Promise<void> {
  await deleteFromStore(STORE_EVENTS, eventId);
}

export async function clearEventRecords(): Promise<void> {
  await clearStore(STORE_EVENTS);
}

export async function getStoredStats(): Promise<DoorcamStats> {
  const [events, faces] = await Promise.all([
    getAllFromStore<VisitorEvent>(STORE_EVENTS),
    listFaceRecords(),
  ]);
  return computeStats(events, faces.length);
}

function computeStats(events: VisitorEvent[], enrolledFaces: number): DoorcamStats {
  const todayPrefix = new Date().toISOString().slice(0, 10);
  return {
    total_events: events.length,
    today_events: events.filter((e) => e.created_at.startsWith(todayPrefix)).length,
    known_visits: events.filter((e) => e.event_type === "known_visitor").length,
    unknown_alerts: events.filter((e) => e.event_type === "unknown_visitor").length,
    unacknowledged_alerts: events.filter((e) => e.status === "unacknowledged").length,
    doorbell_rings: events.filter((e) => e.event_type === "doorbell_ring").length,
    enrolled_faces: enrolledFaces,
  };
}
