"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Camera, Lock, Upload, UserPlus, X, CheckCircle2, AlertCircle } from "lucide-react";
import { hasAdminPassword, verifyAdminPassword } from "@/lib/adminAuth";
import { enrollFace, enrollFromEvent, addFaceSample } from "@/lib/api";
import type { KnownFace, PersonRole } from "@/types/doorcam";

interface EnrollModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: (face: KnownFace) => void;
  mode: "new" | "sample" | "from_event";
  existingFace?: KnownFace | null;
  eventId?: string | null;
  eventSnapshotUrl?: string | null;
  initialBlob?: Blob | null;
}

const ROLES: { value: PersonRole; label: string }[] = [
  { value: "Owner", label: "house/shop Owner" },
  { value: "family", label: "Family" },
  { value: "friend", label: "Friend" },
  { value: "delivery", label: "Delivery" },
  { value: "staff", label: "Staff / Service" },
  { value: "vip", label: "VIP" },
  { value: "guest", label: "Guest" },
];

export default function EnrollModal(props: EnrollModalProps) {
  if (!props.open) return null;
  const instanceKey = `${props.mode}-${props.existingFace?.id ?? ""}-${props.eventId ?? ""}`;
  return <EnrollModalBody key={instanceKey} {...props} />;
}

function EnrollModalBody({
  onClose,
  onSuccess,
  mode,
  existingFace,
  eventId,
  eventSnapshotUrl,
  initialBlob,
}: EnrollModalProps) {
  const [name, setName] = useState(
    mode === "sample" && existingFace ? existingFace.name : ""
  );
  const [role, setRole] = useState<string>(
    mode === "sample" && existingFace ? existingFace.role : "family"
  );
  const [notes, setNotes] = useState(
    mode === "sample" && existingFace ? existingFace.notes : ""
  );
  const [adminPassword, setAdminPassword] = useState("");
  const [selectedBlob, setSelectedBlob] = useState<Blob | null>(initialBlob ?? null);
  const [uploadedPreviewUrl, setUploadedPreviewUrl] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const initialBlobUrl = useMemo(
    () => (initialBlob ? URL.createObjectURL(initialBlob) : null),
    [initialBlob]
  );

  useEffect(() => {
    return () => {
      if (initialBlobUrl) URL.revokeObjectURL(initialBlobUrl);
    };
  }, [initialBlobUrl]);

  const stopMiniCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, []);

  const previewUrl =
    uploadedPreviewUrl ??
    initialBlobUrl ??
    (mode === "from_event" ? eventSnapshotUrl ?? null : null);

  const startMiniCamera = async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => { });
        }
      }, 50);
    } catch {
      setError("Could not access webcam. Please upload an image instead.");
    }
  };

  const captureFromMiniCamera = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        setSelectedBlob(blob);
        setUploadedPreviewUrl(URL.createObjectURL(blob));
        stopMiniCamera();
      },
      "image/jpeg",
      0.92
    );
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    stopMiniCamera();
    setSelectedBlob(file);
    setUploadedPreviewUrl(URL.createObjectURL(file));
    setError(null);
  };

  const isOwner = role.toLowerCase() === "owner";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode !== "sample" && !name.trim()) {
      setError("Please enter the person's name.");
      return;
    }
    if (mode !== "sample" && !isOwner && !notes.trim()) {
      setError("Please enter the purpose of visiting.");
      return;
    }
    if (mode !== "from_event" && !selectedBlob) {
      setError("Please capture a webcam snapshot or upload a clear photo.");
      return;
    }
    if (!hasAdminPassword()) {
      setError("Admin password is not configured. Set it in the Admin Panel first.");
      return;
    }
    if (!adminPassword.trim()) {
      setError("Please enter the admin password to authorize enrollment.");
      return;
    }

    const finalNotes = isOwner ? "" : notes.trim();

    setSubmitting(true);
    try {
      const passwordValid = await verifyAdminPassword(adminPassword);
      if (!passwordValid) {
        setError("Incorrect admin password. Enrollment denied.");
        setSubmitting(false);
        return;
      }

      let face: KnownFace;
      if (mode === "from_event" && eventId) {
        const res = await enrollFromEvent(eventId, {
          name: name.trim(),
          role,
          notes: finalNotes,
        });
        face = res.face;
      } else if (mode === "sample" && existingFace && selectedBlob) {
        face = await addFaceSample(existingFace.id, selectedBlob);
      } else if (selectedBlob) {
        face = await enrollFace({
          name: name.trim(),
          role,
          notes: finalNotes,
          file: selectedBlob,
        });
      } else {
        throw new Error("Missing image sample.");
      }
      onSuccess(face);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to enroll face.");
    } finally {
      setSubmitting(false);
    }
  };

  const title =
    mode === "sample"
      ? `Add Face Sample — ${existingFace?.name}`
      : mode === "from_event"
        ? "Identify & Enroll Visitor"
        : "Enroll Known Person";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1D2B22]/45 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-2xl border border-[#C7D8C5] bg-[#FCFDFB] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#E3EDE2] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#B8CEB6] bg-[#E3EDE2] text-[#3F6B4E]">
              <UserPlus className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-[#1D2B22]">{title}</h3>
              <p className="text-xs text-[#4F6355]">
                {mode === "sample"
                  ? "Adding another angle or lighting sample improves recognition accuracy."
                  : "Face embeddings are stored locally for instant known/unknown recognition."}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#607566] hover:bg-[#EFF4EE] hover:text-[#1D2B22]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {mode !== "from_event" && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium uppercase tracking-wider text-[#4F6355]">
                  Face Photo Sample
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={cameraActive ? stopMiniCamera : startMiniCamera}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#C7D8C5] bg-[#EFF4EE] px-2.5 py-1 text-xs font-medium text-[#1D2B22] hover:border-[#4A7C59]"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    {cameraActive ? "Cancel Cam" : "Use Webcam"}
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#B8CEB6] bg-[#E3EDE2] px-2.5 py-1 text-xs font-medium text-[#2E553A] hover:bg-[#D5E4D4]"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Upload Photo
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleFileChange}
                  />
                </div>
              </div>

              <div className="relative flex h-52 w-full items-center justify-center overflow-hidden rounded-xl border border-dashed border-[#B8CEB6] bg-[#F4F7F3]">
                {cameraActive ? (
                  <>
                    <video
                      ref={videoRef}
                      playsInline
                      muted
                      className="h-full w-full -scale-x-100 object-cover"
                    />
                    <button
                      type="button"
                      onClick={captureFromMiniCamera}
                      className="absolute bottom-3 rounded-full bg-[#4A7C59] px-4 py-1.5 text-xs font-semibold text-[#FAFBF8] shadow-lg hover:bg-[#3B6548]"
                    >
                      Capture Face Snapshot
                    </button>
                  </>
                ) : previewUrl ? (
                  <img
                    src={previewUrl}
                    alt="Face preview"
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <div className="text-center text-xs text-[#607566]">
                    <Camera className="mx-auto mb-2 h-8 w-8 text-[#8BA893]" />
                    Capture from webcam or upload a clear front-facing photo
                  </div>
                )}
              </div>
            </div>
          )}

          {mode === "from_event" && previewUrl && (
            <div className="overflow-hidden rounded-xl border border-[#D4E0D3] bg-[#F4F7F3]">
              <img
                src={previewUrl}
                alt="Visitor snapshot"
                className="h-48 w-full object-contain"
              />
            </div>
          )}

          {mode !== "sample" && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#3F5346]">
                  Full Name *
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your Name"
                  className="w-full rounded-lg border border-[#B8CEB6] bg-[#F4F7F3] px-3 py-2 text-sm text-[#1D2B22] placeholder:text-[#74897A] focus:border-[#4A7C59] focus:outline-none"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#3F5346]">
                  Relationship / Role
                </label>
                <select
                  value={role}
                  onChange={(e) => {
                    const nextRole = e.target.value;
                    setRole(nextRole);
                    if (nextRole.toLowerCase() === "owner") {
                      setNotes("");
                    }
                    setError(null);
                  }}
                  className="w-full rounded-lg border border-[#B8CEB6] bg-[#F4F7F3] px-3 py-2 text-sm text-[#1D2B22] focus:border-[#4A7C59] focus:outline-none"
                >
                  {ROLES.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {mode !== "sample" && !isOwner && (
            <div>
              <label className="mb-1 block text-xs font-medium text-[#3F5346]">
                Purpose of Visiting *
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Purpose of visit"
                className="w-full rounded-lg border border-[#B8CEB6] bg-[#F4F7F3] px-3 py-2 text-sm text-[#1D2B22] placeholder:text-[#74897A] focus:border-[#4A7C59] focus:outline-none"
                required
              />
            </div>
          )}

          <div>
            <label className="mb-1 flex items-center gap-1.5 text-xs font-medium text-[#3F5346]">
              <Lock className="h-3.5 w-3.5 text-[#4A7C59]" />
              Admin Password *
            </label>
            <input
              type="password"
              value={adminPassword}
              onChange={(e) => setAdminPassword(e.target.value)}
              placeholder="Enter admin password to confirm enrollment"
              className="w-full rounded-lg border border-[#B8CEB6] bg-[#F4F7F3] px-3 py-2 text-sm text-[#1D2B22] placeholder:text-[#74897A] focus:border-[#4A7C59] focus:outline-none"
              required
            />
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-[#F3B8B8] bg-[#FDECEC] px-3 py-2 text-xs text-[#912018]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#C7D8C5] bg-[#EFF4EE] px-4 py-2 text-xs font-medium text-[#3F5346] hover:bg-[#E3EDE2]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#4A7C59] px-4 py-2 text-xs font-semibold text-[#FAFBF8] hover:bg-[#3B6548] disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              {submitting
                ? "Processing Face..."
                : mode === "sample"
                  ? "Save Sample"
                  : "Enroll Person"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
