"use client";

import React, { useState } from "react";
import {
  BellRing,
  CheckCircle2,
  Clock,
  EyeOff,
  Search,
  ShieldAlert,
  Trash2,
  UserCheck,
  UserPlus,
  X,
} from "lucide-react";
import { clearAllEvents, deleteEvent, mediaUrl, updateEvent } from "@/lib/api";
import type { EventType, VisitorEvent } from "@/types/doorcam";

interface EventsTimelineProps {
  events: VisitorEvent[];
  compact?: boolean;
  compactLimit?: number;
  canEnroll?: boolean;
  lockedEventType?: "doorbell_ring";
  excludeEventTypes?: EventType[];
  title?: string;
  subtitle?: string;
  onEventsChanged: () => void;
  onEnrollFromEvent: (event: VisitorEvent) => void;
}

function formatTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return iso;
  }
}

export default function EventsTimeline({
  events,
  compact = false,
  compactLimit = 3,
  canEnroll = false,
  lockedEventType,
  excludeEventTypes,
  title,
  subtitle,
  onEventsChanged,
  onEnrollFromEvent,
}: EventsTimelineProps) {
  const [typeFilter, setTypeFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [historyLimit, setHistoryLimit] = useState<number>(10);
  const [search, setSearch] = useState("");
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const activeTypeFilter = lockedEventType ?? typeFilter;
  const baseEvents = events.filter((ev) => {
    if (lockedEventType && ev.event_type !== lockedEventType) return false;
    if (excludeEventTypes?.includes(ev.event_type)) return false;
    return true;
  });

  const visibleEvents = baseEvents.filter((ev) => {
    if (activeTypeFilter !== "all" && ev.event_type !== activeTypeFilter) return false;
    if (statusFilter !== "all" && ev.status !== statusFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        ev.person_name.toLowerCase().includes(q) ||
        ev.summary.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const handleStatus = async (eventId: string, status: "acknowledged" | "dismissed") => {
    setBusyId(eventId);
    try {
      await updateEvent(eventId, { status });
      onEventsChanged();
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (eventId: string) => {
    setBusyId(eventId);
    try {
      await deleteEvent(eventId);
      onEventsChanged();
    } finally {
      setBusyId(null);
    }
  };

  const handleClearAll = async () => {
    if (lockedEventType || (excludeEventTypes && excludeEventTypes.length > 0)) {
      await Promise.all(baseEvents.map((ev) => deleteEvent(ev.id)));
    } else {
      await clearAllEvents();
    }
    onEventsChanged();
  };

  const badgeForEvent = (ev: VisitorEvent) => {
    if (ev.event_type === "known_visitor") {
      return {
        label: "Known Visitor",
        icon: <UserCheck className="h-3.5 w-3.5" />,
        cls: "border-[#B5D8C4] bg-[#E4F2EA] text-[#2E6F4E]",
      };
    }
    if (ev.event_type === "doorbell_ring") {
      return {
        label: "Doorbell Ring",
        icon: <BellRing className="h-3.5 w-3.5" />,
        cls: "border-[#C3D6C1] bg-[#E7EFE6] text-[#2E553A]",
      };
    }
    return {
      label: "Unknown Alert",
      icon: <ShieldAlert className="h-3.5 w-3.5" />,
      cls: "border-[#F3B8B8] bg-[#FDECEC] text-[#B42318]",
    };
  };

  return (
    <div className="space-y-4">
      {!compact && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#D4E0D3] bg-[#FCFDFB] p-4 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#B8CEB6] bg-[#E3EDE2] text-[#3F6B4E]">
              {lockedEventType === "doorbell_ring" ? (
                <BellRing className="h-5 w-5" />
              ) : (
                <Clock className="h-5 w-5" />
              )}
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#1D2B22]">
                {title ??
                  (lockedEventType === "doorbell_ring"
                    ? "Doorbell Rings History"
                    : "Visitor Activity & Alerts")}
              </h2>
              <p className="text-xs text-[#4F6355]">
                {subtitle ??
                  `${baseEvents.length} recorded ${
                    lockedEventType === "doorbell_ring" ? "doorbell ring" : "doorcam"
                  } events with snapshots & recognition scores`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#74897A]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search visitor..."
                className="rounded-xl border border-[#B8CEB6] bg-[#F4F7F3] py-2 pl-8 pr-3 text-xs text-[#1D2B22] placeholder:text-[#74897A] focus:border-[#4A7C59] focus:outline-none"
              />
            </div>

            {!lockedEventType && (
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="rounded-xl border border-[#B8CEB6] bg-[#F4F7F3] px-3 py-2 text-xs text-[#1D2B22]"
              >
                <option value="all">All Event Types</option>
                <option value="known_visitor">Known Visitors</option>
                <option value="unknown_visitor">Unknown Alerts</option>
                {!excludeEventTypes?.includes("doorbell_ring") && (
                  <option value="doorbell_ring">Doorbell Rings</option>
                )}
              </select>
            )}

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-xl border border-[#B8CEB6] bg-[#F4F7F3] px-3 py-2 text-xs text-[#1D2B22]"
            >
              <option value="all">All Statuses</option>
              <option value="unacknowledged">Unacknowledged</option>
              <option value="acknowledged">Acknowledged</option>
              <option value="dismissed">Dismissed</option>
            </select>

            <select
              value={historyLimit}
              onChange={(e) => setHistoryLimit(Number(e.target.value))}
              className="rounded-xl border border-[#B8CEB6] bg-[#F4F7F3] px-3 py-2 text-xs text-[#1D2B22]"
            >
              <option value={10}>Show: Latest 10</option>
              <option value={25}>Show: Latest 25</option>
              <option value={50}>Show: Latest 50</option>
            </select>

            {baseEvents.length > 0 && (
              <button
                type="button"
                onClick={handleClearAll}
                className="rounded-xl border border-[#F3B8B8] bg-[#FDECEC] px-3 py-2 text-xs font-medium text-[#B42318] hover:bg-[#FAD9D9]"
              >
                Clear All
              </button>
            )}
          </div>
        </div>
      )}

      {visibleEvents.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#B8CEB6] bg-[#F4F7F3] py-10 text-center">
          <Clock className="mb-2 h-8 w-8 text-[#8BA893]" />
          <p className="text-xs font-medium text-[#1D2B22]">No visitor events recorded yet</p>
          <p className="mt-1 max-w-xs text-[11px] text-[#4F6355]">
            Events appear automatically when faces are detected or when the doorbell is pressed.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {(compact
            ? visibleEvents.slice(0, compactLimit)
            : visibleEvents.slice(0, historyLimit)
          ).map((ev) => {
            const badge = badgeForEvent(ev);
            const snap = mediaUrl(ev.snapshot_path);
            const isUnknown = !ev.person_id && ev.snapshot_path;
            const isUnack = ev.status === "unacknowledged";

            return (
              <div
                key={ev.id}
                className={`flex overflow-hidden rounded-xl border transition ${compact ? "gap-2.5 p-2.5" : "gap-3 p-3"
                  } ${isUnack
                    ? "border-[#E6C594] bg-[#FCF7ED]"
                    : "border-[#D4E0D3] bg-[#F4F7F3]"
                  }`}
              >
                {snap && (
                  <button
                    type="button"
                    onClick={() => setLightboxUrl(snap)}
                    className={`shrink-0 overflow-hidden rounded-lg border border-[#B8CEB6] bg-[#1A241E] hover:border-[#4A7C59] ${compact ? "h-12 w-14" : "h-16 w-20"
                      }`}
                  >
                    <img
                      src={snap}
                      alt={ev.person_name}
                      className="h-full w-full object-cover"
                    />
                  </button>
                )}

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badge.cls}`}
                      >
                        {badge.icon}
                        {badge.label}
                      </span>
                      <span className="truncate text-xs font-semibold text-[#1D2B22]">
                        {ev.person_name}
                      </span>
                      {ev.confidence > 0 && (
                        <span className="shrink-0 font-mono text-[10px] text-[#607566]">
                          {Math.round(ev.confidence * 100)}%
                        </span>
                      )}
                    </div>
                    <span className="text-[10px] text-[#74897A]">{formatTime(ev.created_at)}</span>
                  </div>

                  <p
                    className={`mt-1 text-[#3F5346] ${compact ? "line-clamp-2 text-[11px] leading-snug" : "text-xs"
                      }`}
                  >
                    {ev.summary}
                  </p>

                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {isUnack && (
                      <button
                        type="button"
                        disabled={busyId === ev.id}
                        onClick={() => handleStatus(ev.id, "acknowledged")}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#B5D8C4] bg-[#E4F2EA] px-2 py-1 text-[11px] font-medium text-[#2E6F4E] hover:bg-[#D3E9DC]"
                      >
                        <CheckCircle2 className="h-3 w-3" />
                        Acknowledge
                      </button>
                    )}

                    {canEnroll && isUnknown && (
                      <button
                        type="button"
                        onClick={() => onEnrollFromEvent(ev)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#C7D8C5] bg-[#E3EDE2] px-2 py-1 text-[11px] font-medium text-[#2E553A] hover:bg-[#D5E4D4]"
                      >
                        <UserPlus className="h-3 w-3" />
                        Identify &amp; Enroll
                      </button>
                    )}

                    {ev.status !== "dismissed" && isUnack && (
                      <button
                        type="button"
                        disabled={busyId === ev.id}
                        onClick={() => handleStatus(ev.id, "dismissed")}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#C7D8C5] bg-[#FCFDFB] px-2 py-1 text-[11px] text-[#4F6355] hover:bg-[#EFF4EE]"
                      >
                        <EyeOff className="h-3 w-3" />
                        Dismiss
                      </button>
                    )}

                    {!compact && (
                      <button
                        type="button"
                        disabled={busyId === ev.id}
                        onClick={() => handleDelete(ev.id)}
                        className="ml-auto rounded-lg p-1 text-[#74897A] hover:bg-[#FDECEC] hover:text-[#B42318]"
                        title="Delete event"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Snapshot Lightbox */}
      {lightboxUrl && (
        <div
          onClick={() => setLightboxUrl(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1D2B22]/65 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-3xl overflow-hidden rounded-2xl border border-[#C7D8C5] bg-[#FCFDFB] p-2 shadow-2xl"
          >
            <button
              type="button"
              onClick={() => setLightboxUrl(null)}
              className="absolute right-4 top-4 rounded-full border border-[#C7D8C5] bg-[#FCFDFB]/95 p-1.5 text-[#3F5346] shadow-sm hover:text-[#1D2B22]"
            >
              <X className="h-5 w-5" />
            </button>
            <img
              src={lightboxUrl}
              alt="Event snapshot"
              className="max-h-[80vh] w-auto rounded-xl object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
}
