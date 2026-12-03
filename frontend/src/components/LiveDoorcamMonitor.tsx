"use client";

import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import {
  BellRing,
  Camera,
  CameraOff,
  FlipHorizontal,
  Pause,
  Play,
  ScanFace,
  Sparkles,
  Upload,
  UserCheck,
  UserX,
  Activity,
} from "lucide-react";
import { analyzeFrame, triggerDoorbell } from "@/lib/api";
import { playAlertBeep, playDoorbellChime } from "@/lib/chime";
import type {
  AnalyzeFrameResponse,
  DetectedFace,
  DoorcamSettings,
  VisitorEvent,
} from "@/types/doorcam";

export interface LiveDoorcamMonitorHandle {
  captureFrameBlob: () => Promise<Blob | null>;
}

interface LiveDoorcamMonitorProps {
  settings: DoorcamSettings;
  engineMode: string;
  fillHeight?: boolean;
  isRinging?: boolean;
  onRingDoorbell?: () => Promise<void> | void;
  onEventsLogged: (events: VisitorEvent[]) => void;
  onAnalysisUpdate?: (analysis: AnalyzeFrameResponse | null, cameraActive: boolean) => void;
}

type FeedSource = "browser" | "snapshot";

const LiveDoorcamMonitor = forwardRef<LiveDoorcamMonitorHandle, LiveDoorcamMonitorProps>(
  function LiveDoorcamMonitor(
    {
      settings,
      engineMode,
      fillHeight = false,
      isRinging = false,
      onRingDoorbell,
      onEventsLogged,
      onAnalysisUpdate,
    },
    ref
  ) {
    const [source, setSource] = useState<FeedSource>("browser");
    const [cameraActive, setCameraActive] = useState(false);
    const [aiPaused, setAiPaused] = useState(false);
    const [mirrorFeed, setMirrorFeed] = useState(true);
    const [scanIntervalMs, setScanIntervalMs] = useState(800);
    const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
    const [selectedDeviceId, setSelectedDeviceId] = useState<string>("");

    const [analysis, setAnalysis] = useState<AnalyzeFrameResponse | null>(null);
    const [snapshotUrl, setSnapshotUrl] = useState<string | null>(null);
    const [lastError, setLastError] = useState<string | null>(null);
    const [doorbellFeedback, setDoorbellFeedback] = useState<string | null>(null);
    const [ringing, setRinging] = useState(false);

    const videoRef = useRef<HTMLVideoElement | null>(null);
    const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const captureCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const streamRef = useRef<MediaStream | null>(null);
    const inFlightRef = useRef(false);
    const lastAlertSoundAtRef = useRef<number>(0);
    const uploadInputRef = useRef<HTMLInputElement | null>(null);
    const lastStaticBlobRef = useRef<Blob | null>(null);

    const refreshMediaDevices = useCallback(async () => {
      if (typeof navigator === "undefined" || !navigator.mediaDevices?.enumerateDevices) return;
      try {
        const list = await navigator.mediaDevices.enumerateDevices();
        const videoInputs = list.filter((d) => d.kind === "videoinput");
        setDevices(videoInputs);
        if (videoInputs.length > 0 && !selectedDeviceId) {
          setSelectedDeviceId(videoInputs[0].deviceId);
        }
      } catch {
        // ignore
      }
    }, [selectedDeviceId]);

    useEffect(() => {
      let active = true;
      if (typeof navigator !== "undefined" && navigator.mediaDevices?.enumerateDevices) {
        navigator.mediaDevices
          .enumerateDevices()
          .then((list) => {
            if (!active) return;
            const videoInputs = list.filter((d) => d.kind === "videoinput");
            setDevices(videoInputs);
            if (videoInputs.length > 0) {
              setSelectedDeviceId((prev) => prev || videoInputs[0].deviceId);
            }
          })
          .catch(() => {});
      }
      return () => {
        active = false;
      };
    }, []);

    const stopCamera = useCallback(() => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
      setCameraActive(false);
      setAnalysis(null);
      onAnalysisUpdate?.(null, false);
    }, [onAnalysisUpdate]);

    useEffect(() => {
      return () => stopCamera();
    }, [stopCamera]);

    const startBrowserCamera = async (deviceIdOverride?: string) => {
      setLastError(null);
      stopCamera();
      try {
        const targetDevice = deviceIdOverride ?? selectedDeviceId;
        const constraints: MediaStreamConstraints = {
          video: targetDevice
            ? { deviceId: { exact: targetDevice }, width: { ideal: 1280 }, height: { ideal: 720 } }
            : { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" },
          audio: false,
        };
        const stream = await navigator.mediaDevices.getUserMedia(constraints);
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setSource("browser");
        setCameraActive(true);
        refreshMediaDevices();
      } catch (err) {
        setLastError(
          err instanceof Error
            ? `Camera access failed: ${err.message}`
            : "Unable to access webcam. Check browser permissions."
        );
      }
    };

    const captureCurrentBlob = useCallback(async (): Promise<Blob | null> => {
      if (source === "browser") {
        const video = videoRef.current;
        if (!video || !video.videoWidth || !video.videoHeight) return null;
        if (!captureCanvasRef.current) {
          captureCanvasRef.current = document.createElement("canvas");
        }
        const canvas = captureCanvasRef.current;
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext("2d");
        if (!ctx) return null;
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        return new Promise((resolve) => {
          canvas.toBlob((blob) => resolve(blob), "image/jpeg", 0.85);
        });
      }

      if (source === "snapshot" && lastStaticBlobRef.current) {
        return lastStaticBlobRef.current;
      }
      return null;
    }, [source]);

    useImperativeHandle(
      ref,
      () => ({
        captureFrameBlob: captureCurrentBlob,
      }),
      [captureCurrentBlob]
    );

    const runAnalysisOnce = useCallback(
      async (logEvents = true) => {
        if (inFlightRef.current) return;
        inFlightRef.current = true;
        try {
          const blob = await captureCurrentBlob();
          if (!blob) return;
          const result = await analyzeFrame(blob, logEvents);
          setAnalysis(result);
          setLastError(null);
          onAnalysisUpdate?.(result, true);

          if (result.logged_events.length > 0) {
            onEventsLogged(result.logged_events);
          }

          const hasUnknown = result.faces.some((f) => f.status === "unknown");
          if (hasUnknown && settings.alert_on_unknown && settings.chime_enabled) {
            const now = Date.now();
            if (now - lastAlertSoundAtRef.current > 8000) {
              lastAlertSoundAtRef.current = now;
              playAlertBeep();
            }
          }
        } catch (err) {
          setLastError(err instanceof Error ? err.message : "Frame analysis failed");
        } finally {
          inFlightRef.current = false;
        }
      },
      [
        captureCurrentBlob,
        onAnalysisUpdate,
        onEventsLogged,
        settings.alert_on_unknown,
        settings.chime_enabled,
      ]
    );

    useEffect(() => {
      if (!cameraActive || aiPaused || source === "snapshot") return;
      const id = setInterval(() => {
        runAnalysisOnce(true);
      }, scanIntervalMs);
      return () => clearInterval(id);
    }, [cameraActive, aiPaused, source, scanIntervalMs, runAnalysisOnce]);

    useEffect(() => {
      const canvas = overlayCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const frameW = analysis?.frame_width || 1280;
      const frameH = analysis?.frame_height || 720;
      canvas.width = frameW;
      canvas.height = frameH;
      ctx.clearRect(0, 0, frameW, frameH);

      if (!analysis || analysis.faces.length === 0) return;

      const isMirrored = source === "browser" && mirrorFeed;

      analysis.faces.forEach((face: DetectedFace) => {
        const { x, y, width, height } = face.bbox;
        const drawX = isMirrored ? frameW - (x + width) : x;
        const isKnown = face.status === "known";
        const accent = isKnown ? "#3D8B5E" : "#C97A34";
        const bgPill = isKnown ? "rgba(252, 253, 251, 0.95)" : "rgba(253, 248, 238, 0.96)";
        const textColor = isKnown ? "#2E6F4E" : "#9A5B13";

        ctx.strokeStyle = isKnown ? "rgba(61, 139, 94, 0.42)" : "rgba(201, 122, 52, 0.45)";
        ctx.lineWidth = 2;
        ctx.strokeRect(drawX, y, width, height);

        const corner = Math.max(14, Math.min(width, height) * 0.22);
        ctx.strokeStyle = accent;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(drawX, y + corner);
        ctx.lineTo(drawX, y);
        ctx.lineTo(drawX + corner, y);
        ctx.moveTo(drawX + width - corner, y);
        ctx.lineTo(drawX + width, y);
        ctx.lineTo(drawX + width, y + corner);
        ctx.moveTo(drawX + width, y + height - corner);
        ctx.lineTo(drawX + width, y + height);
        ctx.lineTo(drawX + width - corner, y + height);
        ctx.moveTo(drawX + corner, y + height);
        ctx.lineTo(drawX, y + height);
        ctx.lineTo(drawX, y + height - corner);
        ctx.stroke();

        if (face.landmarks && face.landmarks.length > 0) {
          ctx.fillStyle = isKnown ? "#6AB488" : "#F59E0B";
          face.landmarks.forEach(([lx, ly]) => {
            const dlx = isMirrored ? frameW - lx : lx;
            ctx.beginPath();
            ctx.arc(dlx, ly, 2.5, 0, Math.PI * 2);
            ctx.fill();
          });
        }

        const confPct = Math.round(face.confidence * 100);
        const label = isKnown
          ? `${face.person_name}${face.person_role ? ` • ${face.person_role}` : ""} (${confPct}%)`
          : "Unknown Visitor • Alert";

        ctx.font = "600 14px Inter, system-ui, sans-serif";
        const textWidth = ctx.measureText(label).width;
        const pillW = textWidth + 18;
        const pillH = 26;
        const pillX = Math.max(4, Math.min(drawX, frameW - pillW - 4));
        const pillY = y - pillH - 6 >= 4 ? y - pillH - 6 : y + height + 6;

        ctx.fillStyle = bgPill;
        ctx.beginPath();
        ctx.roundRect(pillX, pillY, pillW, pillH, 6);
        ctx.fill();
        ctx.strokeStyle = accent;
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.fillStyle = textColor;
        ctx.fillText(label, pillX + 9, pillY + 17.5);
      });
    }, [analysis, mirrorFeed, source]);

    const handleRingDoorbell = async () => {
      if (onRingDoorbell) {
        await onRingDoorbell();
        return;
      }
      setRinging(true);
      setDoorbellFeedback(null);
      if (settings.chime_enabled) {
        playDoorbellChime();
      }
      try {
        const blob = await captureCurrentBlob();
        const res = await triggerDoorbell(blob);
        onEventsLogged([res.event]);
        setDoorbellFeedback(`Doorbell rang — ${res.event.summary}`);
        setTimeout(() => setDoorbellFeedback(null), 5000);
      } catch (err) {
        setLastError(err instanceof Error ? err.message : "Failed to trigger doorbell");
      } finally {
        setRinging(false);
      }
    };

    const handleUploadTestPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      stopCamera();
      setSource("snapshot");
      lastStaticBlobRef.current = file;
      setSnapshotUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return URL.createObjectURL(file);
      });
      try {
        const res = await analyzeFrame(file, true);
        setAnalysis(res);
        onAnalysisUpdate?.(res, true);
        if (res.logged_events.length > 0) {
          onEventsLogged(res.logged_events);
        }
      } catch (err) {
        setLastError(err instanceof Error ? err.message : "Failed to analyze uploaded image");
      }
    };

    const knownCount = analysis?.faces.filter((f) => f.status === "known").length ?? 0;
    const unknownCount = analysis?.faces.filter((f) => f.status === "unknown").length ?? 0;

    return (
      <div
        className={`flex flex-col gap-2.5 rounded-2xl border border-[#D4E0D3] bg-[#FCFDFB] p-3.5 shadow-sm ${
          fillHeight ? "lg:h-full lg:min-h-0" : ""
        }`}
      >
        {/* Top Camera Bar (Single Compact Row) */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex h-2.5 w-2.5 rounded-full ${
                cameraActive ? "animate-pulse bg-[#2E6F4E]" : "bg-[#B8CEB6]"
              }`}
            />
            <div>
              <h2 className="text-sm font-semibold leading-tight text-[#1D2B22]">
                {settings.camera_name}
              </h2>
              <p className="text-[11px] text-[#4F6355]">
                {cameraActive
                  ? "Live Webcam • On-Device AI Recognition Active"
                  : source === "snapshot" && snapshotUrl
                  ? "Snapshot Inspection Mode"
                  : "Camera Standby — Start live webcam or upload a test frame"}
              </p>
            </div>
          </div>

          {/* Source & Device Selector */}
          <div className="flex flex-wrap items-center gap-1.5">
            {devices.length > 0 && source === "browser" && (
              <select
                value={selectedDeviceId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setSelectedDeviceId(nextId);
                  if (cameraActive) startBrowserCamera(nextId);
                }}
                className="max-w-[175px] rounded-lg border border-[#C7D8C5] bg-[#F4F7F3] px-2 py-1 text-xs text-[#1D2B22] focus:border-[#4A7C59] focus:outline-none"
              >
                {devices.map((d, idx) => (
                  <option key={d.deviceId || idx} value={d.deviceId}>
                    {d.label || `Webcam ${idx + 1}`}
                  </option>
                ))}
              </select>
            )}

            <select
              value={scanIntervalMs}
              onChange={(e) => setScanIntervalMs(Number(e.target.value))}
              title="AI Scan Frequency"
              className="rounded-lg border border-[#C7D8C5] bg-[#F4F7F3] px-2 py-1 text-xs text-[#1D2B22] focus:border-[#4A7C59] focus:outline-none"
            >
              <option value={500}>Scan: Fast (0.5s)</option>
              <option value={800}>Scan: Balanced (0.8s)</option>
              <option value={1600}>Scan: Eco (1.6s)</option>
            </select>

            <button
              type="button"
              onClick={() => setMirrorFeed((m) => !m)}
              title="Mirror Horizontal"
              className={`rounded-lg border p-1.5 text-xs ${
                mirrorFeed
                  ? "border-[#B8CEB6] bg-[#E3EDE2] text-[#3F6B4E]"
                  : "border-[#C7D8C5] bg-[#FCFDFB] text-[#607566]"
              }`}
            >
              <FlipHorizontal className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Viewport (Expands to Fill Available Height & Width) */}
        <div
          className={`relative w-full overflow-hidden rounded-xl border border-[#C7D8C5] bg-[#1A241E] ${
            fillHeight ? "aspect-video lg:aspect-auto lg:flex-1 lg:min-h-0" : "aspect-video"
          }`}
        >
          {source === "browser" && (
            <video
              ref={videoRef}
              playsInline
              muted
              className={`h-full w-full object-contain ${mirrorFeed ? "-scale-x-100" : ""} ${
                cameraActive ? "block" : "hidden"
              }`}
            />
          )}

          {source === "snapshot" && snapshotUrl && (
            <img
              src={snapshotUrl}
              alt="DoorCam frame"
              className="h-full w-full object-contain"
            />
          )}

          <canvas
            ref={overlayCanvasRef}
            className="pointer-events-none absolute inset-0 h-full w-full object-contain"
          />

          {/* Standby Empty State (Sage Green + Off White) */}
          {!cameraActive && !(source === "snapshot" && snapshotUrl) && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-[linear-gradient(150deg,#FAFAF7_0%,#F1F5F0_48%,#E1ECE0_100%)] p-6 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-[#B8CEB6] bg-[#FCFDFB] text-[#4A7C59] shadow-sm">
                <ScanFace className="h-8 w-8" />
              </div>
              <div className="max-w-md space-y-1">
                <h3 className="text-base font-semibold text-[#1D2B22]">
                  Smart AI DoorCam Monitor Ready
                </h3>
                <p className="text-xs leading-relaxed text-[#4F6355]">
                  Start your live webcam to detect faces in real time directly in your browser,
                  distinguish known family &amp; guests from unknown visitors, and log doorbell alerts.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => startBrowserCamera()}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#4A7C59] px-4 py-2.5 text-xs font-semibold text-[#FAFBF8] shadow-sm hover:bg-[#3B6548]"
                >
                  <Camera className="h-4 w-4" />
                  Start Live Webcam
                </button>
                <button
                  type="button"
                  onClick={() => uploadInputRef.current?.click()}
                  className="inline-flex items-center gap-2 rounded-xl border border-[#B8CEB6] bg-[#FCFDFB] px-4 py-2.5 text-xs font-medium text-[#1D2B22] hover:bg-[#EFF4EE]"
                >
                  <Upload className="h-4 w-4" />
                  Test with Photo
                </button>
              </div>
            </div>
          )}

          {/* Live HUD Badges */}
          {(cameraActive || (source === "snapshot" && snapshotUrl)) && (
            <div className="pointer-events-none absolute inset-x-3 top-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#C7D8C5] bg-[#FCFDFB]/95 px-2.5 py-1 text-[11px] font-semibold text-[#1D2B22] shadow-xs backdrop-blur">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      aiPaused ? "bg-[#D97706]" : "animate-pulse bg-[#2E6F4E]"
                    }`}
                  />
                  {aiPaused ? "AI PAUSED" : cameraActive ? "LIVE AI" : "SNAPSHOT"}
                </span>

                {analysis && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#C7D8C5] bg-[#FCFDFB]/95 px-2.5 py-1 text-[11px] font-medium text-[#3F6B4E] shadow-xs backdrop-blur">
                    <Sparkles className="h-3 w-3" />
                    {analysis.latency_ms}ms
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                {knownCount > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#B5D8C4] bg-[#E4F2EA]/95 px-2.5 py-1 text-[11px] font-semibold text-[#2E6F4E] shadow-xs backdrop-blur">
                    <UserCheck className="h-3.5 w-3.5" />
                    {knownCount} Known
                  </span>
                )}
                {unknownCount > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#EED0A3] bg-[#FDF3E3]/95 px-2.5 py-1 text-[11px] font-semibold text-[#9A5B13] shadow-xs backdrop-blur">
                    <UserX className="h-3.5 w-3.5" />
                    {unknownCount} Unknown
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Doorbell Toast */}
          {doorbellFeedback && (
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-xl border border-[#B8CEB6] bg-[#FCFDFB]/95 px-4 py-2 text-xs font-medium text-[#2E553A] shadow-lg backdrop-blur">
              <span className="inline-flex items-center gap-2">
                <BellRing className="h-4 w-4 animate-bounce text-[#4A7C59]" />
                {doorbellFeedback}
              </span>
            </div>
          )}
        </div>

        {/* Bottom Controls & Telemetry (Single Compact Row) */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {cameraActive ? (
              <button
                type="button"
                onClick={stopCamera}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#F3B8B8] bg-[#FDECEC] px-3 py-1.5 text-xs font-semibold text-[#B42318] hover:bg-[#FAD9D9]"
              >
                <CameraOff className="h-3.5 w-3.5" />
                Stop Camera
              </button>
            ) : (
              <button
                type="button"
                onClick={() => startBrowserCamera()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#4A7C59] px-3 py-1.5 text-xs font-semibold text-[#FAFBF8] hover:bg-[#3B6548]"
              >
                <Camera className="h-3.5 w-3.5" />
                Start Webcam
              </button>
            )}

            {cameraActive && (
              <button
                type="button"
                onClick={() => setAiPaused((p) => !p)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#C7D8C5] bg-[#EFF4EE] px-2.5 py-1.5 text-xs font-medium text-[#1D2B22] hover:border-[#AEC4AD]"
              >
                {aiPaused ? (
                  <Play className="h-3.5 w-3.5 text-[#2E6F4E]" />
                ) : (
                  <Pause className="h-3.5 w-3.5 text-[#B45309]" />
                )}
                {aiPaused ? "Resume AI" : "Pause AI"}
              </button>
            )}

            <button
              type="button"
              onClick={handleRingDoorbell}
              disabled={ringing || isRinging}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold disabled:opacity-70 ${
                ringing || isRinging
                  ? "border-[#E6B86A] bg-[#FEF3C7] text-[#92400E]"
                  : "border-[#C3D6C1] bg-[#E7EFE6] text-[#2E553A] hover:bg-[#D8E6D6]"
              }`}
            >
              <BellRing className={`h-3.5 w-3.5 ${ringing || isRinging ? "animate-bounce" : ""}`} />
              {ringing || isRinging ? "Ringing..." : "Ring Doorbell"}
            </button>

            <button
              type="button"
              onClick={() => uploadInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#C7D8C5] bg-[#FCFDFB] px-2.5 py-1.5 text-xs font-medium text-[#3F5346] hover:bg-[#F4F7F3]"
            >
              <Upload className="h-3.5 w-3.5" />
              Upload Photo
            </button>
            <input
              ref={uploadInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleUploadTestPhoto}
            />
          </div>

          {/* Motion & Engine Telemetry */}
          <div className="flex items-center gap-2.5 text-xs text-[#4F6355]">
            <div className="flex items-center gap-1.5">
              <Activity className="h-3.5 w-3.5 text-[#4A7C59]" />
              <span>Motion:</span>
              <div className="h-1.5 w-14 overflow-hidden rounded-full bg-[#E3EDE2]">
                <div
                  className="h-full bg-[#4A7C59] transition-all duration-300"
                  style={{
                    width: `${Math.min(100, Math.round((analysis?.motion_score ?? 0) * 600))}%`,
                  }}
                />
              </div>
            </div>
            <span className="rounded-md border border-[#C7D8C5] bg-[#EFF4EE] px-2 py-0.5 font-mono text-[11px] text-[#3F5346]">
              {engineMode === "browser_face_api" ? "Browser Face AI" : engineMode}
            </span>
          </div>
        </div>

        {lastError && (
          <div className="rounded-xl border border-[#F3B8B8] bg-[#FDECEC] px-3.5 py-2 text-xs text-[#912018]">
            {lastError}
          </div>
        )}
      </div>
    );
  }
);

export default LiveDoorcamMonitor;
