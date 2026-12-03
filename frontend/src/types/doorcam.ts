export type PersonRole =
  | "Owner"
  | "family"
  | "friend"
  | "delivery"
  | "staff"
  | "vip"
  | "guest";

export interface FaceBBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DetectedFace {
  bbox: FaceBBox;
  landmarks: number[][];
  detection_score: number;
  status: "known" | "unknown";
  person_id: string | null;
  person_name: string;
  person_role: string | null;
  confidence: number;
  thumbnail_path: string | null;
}

export interface KnownFaceRecord {
  id: string;
  name: string;
  role: PersonRole | string;
  notes: string;
  thumbnail_path: string | null;
  embeddings: number[][];
  created_at: string;
}

export interface KnownFace {
  id: string;
  name: string;
  role: PersonRole | string;
  notes: string;
  thumbnail_path: string | null;
  created_at: string;
  sample_count: number;
  visit_count: number;
  last_seen_at: string | null;
}

export type EventType = "known_visitor" | "unknown_visitor" | "doorbell_ring" | "motion";
export type EventStatus = "unacknowledged" | "acknowledged" | "dismissed";

export interface VisitorEvent {
  id: string;
  event_type: EventType;
  person_id: string | null;
  person_name: string;
  person_role: string | null;
  confidence: number;
  snapshot_path: string | null;
  bounding_box: FaceBBox | null;
  status: EventStatus;
  summary: string;
  created_at: string;
}

export interface DoorcamStats {
  total_events: number;
  today_events: number;
  known_visits: number;
  unknown_alerts: number;
  unacknowledged_alerts: number;
  doorbell_rings: number;
  enrolled_faces: number;
}

export interface DoorcamSettings {
  camera_name: string;
  recognition_threshold: number;
  event_cooldown_seconds: number;
  auto_log_visitors: boolean;
  alert_on_unknown: boolean;
  chime_enabled: boolean;
  motion_sensitivity: number;
}

export interface AnalyzeFrameResponse {
  engine_mode: string;
  frame_width: number;
  frame_height: number;
  motion_score: number;
  latency_ms: number;
  faces: DetectedFace[];
  logged_events: VisitorEvent[];
}

export interface HealthResponse {
  status: string;
  engine_mode: string;
  models_ready: boolean;
  stats: DoorcamStats;
}
