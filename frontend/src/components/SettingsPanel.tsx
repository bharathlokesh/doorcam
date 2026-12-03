"use client";

import React, { useState } from "react";
import { CheckCircle2, Cpu, RefreshCw, Save, Sliders } from "lucide-react";
import { downloadModels, updateSettings } from "@/lib/api";
import type { DoorcamSettings } from "@/types/doorcam";

interface SettingsPanelProps {
  settings: DoorcamSettings;
  engineMode: string;
  modelsReady: boolean;
  onSettingsUpdated: (settings: DoorcamSettings) => void;
  onModelsRefreshed: () => void;
}

export default function SettingsPanel({
  settings,
  engineMode,
  modelsReady,
  onSettingsUpdated,
  onModelsRefreshed,
}: SettingsPanelProps) {
  const [draft, setDraft] = useState<DoorcamSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [modelNotice, setModelNotice] = useState<string | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedNotice(null);
    try {
      const updated = await updateSettings(draft);
      onSettingsUpdated(updated);
      setSavedNotice("Settings saved locally.");
      setTimeout(() => setSavedNotice(null), 3500);
    } finally {
      setSaving(false);
    }
  };

  const handleVerifyModels = async () => {
    setDownloading(true);
    setModelNotice(null);
    try {
      const res = await downloadModels();
      setModelNotice(
        res.ready
          ? "Browser neural weights loaded & verified."
          : `Model check failed: ${res.errors.join(", ")}`
      );
      onModelsRefreshed();
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
      <form
        onSubmit={handleSave}
        className="space-y-5 rounded-2xl border border-[#D4E0D3] bg-[#FCFDFB] p-5 shadow-xs lg:col-span-2"
      >
        <div className="flex items-center gap-3 border-b border-[#E3EDE2] pb-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#B8CEB6] bg-[#E3EDE2] text-[#3F6B4E]">
            <Sliders className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-[#1D2B22]">
              DoorCam AI &amp; Alert Settings
            </h2>
            <p className="text-xs text-[#4F6355]">
              Tune face matching sensitivity, cooldown windows, and smart alerts
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#3F5346]">
              Camera Label
            </label>
            <input
              type="text"
              value={draft.camera_name}
              onChange={(e) => setDraft({ ...draft, camera_name: e.target.value })}
              className="w-full rounded-xl border border-[#B8CEB6] bg-[#F4F7F3] px-3 py-2 text-sm text-[#1D2B22] focus:border-[#4A7C59] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#3F5346]">
              Event Cooldown (seconds)
            </label>
            <input
              type="number"
              min={1}
              max={300}
              value={draft.event_cooldown_seconds}
              onChange={(e) =>
                setDraft({ ...draft, event_cooldown_seconds: Number(e.target.value) || 15 })
              }
              className="w-full rounded-xl border border-[#B8CEB6] bg-[#F4F7F3] px-3 py-2 text-sm text-[#1D2B22] focus:border-[#4A7C59] focus:outline-none"
            />
            <p className="mt-1 text-[11px] text-[#607566]">
              Prevents duplicate logs while the same visitor stands at the door.
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-[#D4E0D3] bg-[#F4F7F3] p-4">
          <div className="flex items-center justify-between">
            <label className="text-xs font-medium text-[#1D2B22]">
              Face Recognition Similarity Threshold
            </label>
            <span className="rounded-md border border-[#B8CEB6] bg-[#E3EDE2] px-2 py-0.5 font-mono text-xs font-semibold text-[#2E553A]">
              {Math.round(draft.recognition_threshold * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={0.32}
            max={0.72}
            step={0.01}
            value={draft.recognition_threshold}
            onChange={(e) =>
              setDraft({ ...draft, recognition_threshold: Number(e.target.value) })
            }
            className="mt-3 w-full accent-[#4A7C59]"
          />
          <div className="mt-2 flex items-center justify-between text-[11px] text-[#607566]">
            <button
              type="button"
              onClick={() => setDraft({ ...draft, recognition_threshold: 0.4 })}
              className="hover:text-[#1D2B22]"
            >
              Lenient (40%)
            </button>
            <button
              type="button"
              onClick={() => setDraft({ ...draft, recognition_threshold: 0.48 })}
              className="font-semibold text-[#4A7C59] hover:underline"
            >
              Balanced Default (48%)
            </button>
            <button
              type="button"
              onClick={() => setDraft({ ...draft, recognition_threshold: 0.58 })}
              className="hover:text-[#1D2B22]"
            >
              Strict (58%)
            </button>
          </div>
        </div>

        <div className="space-y-3">
          {[
            {
              key: "auto_log_visitors" as const,
              title: "Automatically log visitor events",
              desc: "Save snapshot & timeline entry whenever a known or unknown face appears.",
            },
            {
              key: "alert_on_unknown" as const,
              title: "Unknown visitor alerts",
              desc: "Flag unrecognized visitors as unacknowledged alerts and play alert chime.",
            },
            {
              key: "chime_enabled" as const,
              title: "Smart doorbell chime audio",
              desc: "Play synthesized chime in browser when doorbell is pressed.",
            },
          ].map((item) => (
            <label
              key={item.key}
              className="flex cursor-pointer items-center justify-between rounded-xl border border-[#D4E0D3] bg-[#F4F7F3] px-4 py-3"
            >
              <div>
                <p className="text-xs font-semibold text-[#1D2B22]">{item.title}</p>
                <p className="text-[11px] text-[#4F6355]">{item.desc}</p>
              </div>
              <input
                type="checkbox"
                checked={Boolean(draft[item.key])}
                onChange={(e) => setDraft({ ...draft, [item.key]: e.target.checked })}
                className="h-4 w-4 accent-[#4A7C59]"
              />
            </label>
          ))}
        </div>

        <div className="flex items-center justify-between pt-2">
          {savedNotice ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#2E6F4E]">
              <CheckCircle2 className="h-4 w-4" />
              {savedNotice}
            </span>
          ) : (
            <span />
          )}
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#4A7C59] px-4 py-2 text-xs font-semibold text-[#FAFBF8] hover:bg-[#3B6548] disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            {saving ? "Saving..." : "Save Settings"}
          </button>
        </div>
      </form>

      {/* AI Diagnostics Card */}
      <div className="space-y-4 rounded-2xl border border-[#D4E0D3] bg-[#FCFDFB] p-5 shadow-xs">
        <div className="flex items-center gap-3 border-b border-[#E3EDE2] pb-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#B8CEB6] bg-[#E3EDE2] text-[#3F6B4E]">
            <Cpu className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-[#1D2B22]">Browser AI Vision Engine</h3>
            <p className="text-xs text-[#4F6355]">100% client-side — no backend required</p>
          </div>
        </div>

        <div className="space-y-2.5 text-xs">
          <div className="flex items-center justify-between rounded-xl border border-[#D4E0D3] bg-[#F4F7F3] px-3 py-2.5">
            <span className="text-[#4F6355]">Active Pipeline</span>
            <span className="font-mono font-semibold text-[#2E553A]">
              {engineMode === "browser_face_api" ? "TinyFace + ResNet" : engineMode}
            </span>
          </div>
          <div className="flex items-center justify-between rounded-xl border border-[#D4E0D3] bg-[#F4F7F3] px-3 py-2.5">
            <span className="text-[#4F6355]">Model Weights</span>
            <span
              className={`font-semibold ${
                modelsReady ? "text-[#2E6F4E]" : "text-[#B45309]"
              }`}
            >
              {modelsReady ? "Loaded in Browser" : "Loading"}
            </span>
          </div>
          <div className="flex items-center justify-between rounded-xl border border-[#D4E0D3] bg-[#F4F7F3] px-3 py-2.5">
            <span className="text-[#4F6355]">Storage</span>
            <span className="font-mono text-[#1D2B22]">IndexedDB (Local)</span>
          </div>
        </div>

        <button
          type="button"
          onClick={handleVerifyModels}
          disabled={downloading}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#C7D8C5] bg-[#EFF4EE] px-4 py-2.5 text-xs font-medium text-[#1D2B22] hover:bg-[#E3EDE2] disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${downloading ? "animate-spin" : ""}`} />
          {downloading ? "Verifying Browser Models..." : "Verify Browser AI Models"}
        </button>

        {modelNotice && (
          <p className="rounded-lg border border-[#D4E0D3] bg-[#F4F7F3] px-3 py-2 text-[11px] text-[#3F5346]">
            {modelNotice}
          </p>
        )}
      </div>
    </div>
  );
}
