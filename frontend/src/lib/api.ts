import {
  areBrowserModelsLoaded,
  dataUrlToBlob,
  detectAndRecognizeBlob,
  ensureBrowserFaceModels,
  extractPrimaryFaceFromBlob,
} from "@/lib/faceAi";
import {
  addSampleToFaceRecord,
  clearEventRecords,
  createEventRecord,
  createKnownFaceRecord,
  deleteEventRecord,
  deleteKnownFaceRecord,
  getEventRecord,
  getStoredSettings,
  getStoredStats,
  listEvents,
  listFaceRecords,
  listKnownFaces,
  saveStoredSettings,
  updateEventRecord,
  updateKnownFaceRecord,
} from "@/lib/storage";
import type {
  AnalyzeFrameResponse,
  DoorcamSettings,
  DoorcamStats,
  HealthResponse,
  KnownFace,
  VisitorEvent,
} from "@/types/doorcam";

const lastLoggedAt = new Map<string, number>();

function canLogEvent(key: string, cooldownSeconds: number): boolean {
  const now = Date.now();
  const prev = lastLoggedAt.get(key);
  if (prev !== undefined && (now - prev) / 1000 < cooldownSeconds) {
    return false;
  }
  lastLoggedAt.set(key, now);
  return true;
}

export function mediaUrl(path: string | null | undefined): string | null {
  return path ?? null;
}

export async function fetchHealth(): Promise<HealthResponse> {
  await ensureBrowserFaceModels();
  const stats = await getStoredStats();
  return {
    status: "ok",
    engine_mode: "browser_face_api",
    models_ready: areBrowserModelsLoaded(),
    stats,
  };
}

export async function downloadModels(): Promise<{
  ready: boolean;
  engine_mode: string;
  downloaded: string[];
  errors: string[];
}> {
  try {
    await ensureBrowserFaceModels();
    return {
      ready: true,
      engine_mode: "browser_face_api",
      downloaded: [
        "tiny_face_detector_model",
        "face_landmark_68_model",
        "face_recognition_model",
      ],
      errors: [],
    };
  } catch (err) {
    return {
      ready: false,
      engine_mode: "browser_face_api",
      downloaded: [],
      errors: [err instanceof Error ? err.message : "Failed to load browser AI models"],
    };
  }
}

export async function analyzeFrame(
  blob: Blob,
  logEvents = true
): Promise<AnalyzeFrameResponse> {
  const settings = getStoredSettings();
  const knownRecords = await listFaceRecords();
  const { analysis, snapshotDataUrl } = await detectAndRecognizeBlob(
    blob,
    knownRecords,
    settings.recognition_threshold
  );

  const loggedEvents: VisitorEvent[] = [];
  if (logEvents && settings.auto_log_visitors && analysis.faces.length > 0) {
    for (const face of analysis.faces) {
      const key = face.status === "known" && face.person_id ? `known:${face.person_id}` : "unknown:visitor";
      if (!canLogEvent(key, settings.event_cooldown_seconds)) {
        continue;
      }
      const isKnown = face.status === "known";
      const ev = await createEventRecord({
        event_type: isKnown ? "known_visitor" : "unknown_visitor",
        person_id: face.person_id,
        person_name: face.person_name,
        person_role: face.person_role,
        confidence: face.confidence,
        snapshot_path: snapshotDataUrl,
        bounding_box: face.bbox,
        status: isKnown ? "acknowledged" : "unacknowledged",
        summary: isKnown
          ? `Recognized ${face.person_name} (${face.person_role || "guest"}) at the door.`
          : "Unrecognized visitor detected at the front door.",
      });
      loggedEvents.push(ev);
    }
  }

  return {
    ...analysis,
    logged_events: loggedEvents,
  };
}

export async function triggerDoorbell(blob?: Blob | null): Promise<{
  event: VisitorEvent;
  faces_detected: number;
}> {
  const settings = getStoredSettings();
  let snapshotDataUrl: string | null = null;
  let facesDetected = 0;
  let personId: string | null = null;
  let personName = "Doorbell Visitor";
  let personRole: string | null = null;
  let confidence = 0;
  let bbox = null;
  let summary = "Doorbell button pressed (no face clearly visible).";

  if (blob) {
    const knownRecords = await listFaceRecords();
    const res = await detectAndRecognizeBlob(
      blob,
      knownRecords,
      settings.recognition_threshold
    );
    snapshotDataUrl = res.snapshotDataUrl;
    facesDetected = res.analysis.faces.length;
    if (res.analysis.faces.length > 0) {
      const primary = res.analysis.faces.reduce((best, cur) =>
        cur.bbox.width * cur.bbox.height > best.bbox.width * best.bbox.height ? cur : best
      );
      personId = primary.person_id;
      personName = primary.person_name;
      personRole = primary.person_role;
      confidence = primary.confidence;
      bbox = primary.bbox;
      summary =
        primary.status === "known"
          ? `Doorbell pressed by ${personName} (${personRole || "guest"}).`
          : "Doorbell pressed by an unrecognized visitor.";
    }
  }

  const event = await createEventRecord({
    event_type: "doorbell_ring",
    person_id: personId,
    person_name: personName,
    person_role: personRole,
    confidence,
    snapshot_path: snapshotDataUrl,
    bounding_box: bbox,
    status: "unacknowledged",
    summary,
  });

  return { event, faces_detected: facesDetected };
}

export async function fetchFaces(): Promise<KnownFace[]> {
  return listKnownFaces();
}

export async function enrollFace(payload: {
  name: string;
  role: string;
  notes: string;
  file: Blob;
}): Promise<KnownFace> {
  const { embedding, thumbnailDataUrl } = await extractPrimaryFaceFromBlob(payload.file);
  return createKnownFaceRecord({
    name: payload.name,
    role: payload.role,
    notes: payload.notes,
    thumbnailDataUrl,
    embedding,
  });
}

export async function addFaceSample(faceId: string, file: Blob): Promise<KnownFace> {
  const { embedding } = await extractPrimaryFaceFromBlob(file);
  return addSampleToFaceRecord(faceId, embedding);
}

export async function updateFace(
  faceId: string,
  payload: { name?: string; role?: string; notes?: string }
): Promise<KnownFace> {
  return updateKnownFaceRecord(faceId, payload);
}

export async function deleteFace(faceId: string): Promise<void> {
  await deleteKnownFaceRecord(faceId);
}

export async function fetchEvents(params?: {
  event_type?: string;
  status?: string;
  search?: string;
  limit?: number;
}): Promise<{ events: VisitorEvent[]; stats: DoorcamStats }> {
  return listEvents(params);
}

export async function updateEvent(
  eventId: string,
  payload: { status?: "unacknowledged" | "acknowledged" | "dismissed"; summary?: string }
): Promise<VisitorEvent> {
  return updateEventRecord(eventId, payload);
}

export async function enrollFromEvent(
  eventId: string,
  payload: { name: string; role: string; notes: string }
): Promise<{ face: KnownFace; event: VisitorEvent }> {
  const existing = await getEventRecord(eventId);
  if (!existing) throw new Error("Event not found.");
  if (!existing.snapshot_path) throw new Error("Event does not have a saved snapshot.");

  const blob = await dataUrlToBlob(existing.snapshot_path);
  const { embedding, thumbnailDataUrl } = await extractPrimaryFaceFromBlob(blob);
  const face = await createKnownFaceRecord({
    name: payload.name,
    role: payload.role,
    notes: payload.notes,
    thumbnailDataUrl,
    embedding,
  });

  const event = await updateEventRecord(eventId, {
    status: "acknowledged",
    person_id: face.id,
    person_name: face.name,
    person_role: face.role,
    event_type: existing.event_type === "unknown_visitor" ? "known_visitor" : existing.event_type,
    summary: `Identified & enrolled as ${face.name} (${face.role}).`,
  });

  return { face, event };
}

export async function deleteEvent(eventId: string): Promise<void> {
  await deleteEventRecord(eventId);
}

export async function clearAllEvents(): Promise<void> {
  await clearEventRecords();
}

export async function fetchSettings(): Promise<DoorcamSettings> {
  return getStoredSettings();
}

export async function updateSettings(
  payload: Partial<DoorcamSettings>
): Promise<DoorcamSettings> {
  return saveStoredSettings(payload);
}
