"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Bell,
  BellRing,
  CheckCircle2,
  Clock,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  UserCheck,
  UserPlus,
  Users,
  Video,
  X,
} from "lucide-react";
import EnrollModal from "@/components/EnrollModal";
import EventsTimeline from "@/components/EventsTimeline";
import KnownFacesManager from "@/components/KnownFacesManager";
import LiveDoorcamMonitor, {
  type LiveDoorcamMonitorHandle,
} from "@/components/LiveDoorcamMonitor";
import SettingsPanel from "@/components/SettingsPanel";
import SmartDoor3D, { type DoorAccessState } from "@/components/SmartDoor3D";
import {
  fetchEvents,
  fetchFaces,
  fetchHealth,
  fetchSettings,
  mediaUrl,
  triggerDoorbell,
  updateEvent,
} from "@/lib/api";
import { playDoorbellChime } from "@/lib/chime";
import { DEFAULT_SETTINGS } from "@/lib/storage";
import type {
  AnalyzeFrameResponse,
  DetectedFace,
  DoorcamSettings,
  DoorcamStats,
  KnownFace,
  VisitorEvent,
} from "@/types/doorcam";

type TabId = "live" | "doorbell" | "faces" | "events" | "settings";

const DEFAULT_STATS: DoorcamStats = {
  total_events: 0,
  today_events: 0,
  known_visits: 0,
  unknown_alerts: 0,
  unacknowledged_alerts: 0,
  doorbell_rings: 0,
  enrolled_faces: 0,
};

export default function DoorCamDashboard() {
  const [activeTab, setActiveTab] = useState<TabId>("live");
  const [engineMode, setEngineMode] = useState("browser_face_api");
  const [modelsReady, setModelsReady] = useState(false);
  const [settings, setSettings] = useState<DoorcamSettings>(DEFAULT_SETTINGS);
  const [stats, setStats] = useState<DoorcamStats>(DEFAULT_STATS);
  const [faces, setFaces] = useState<KnownFace[]>([]);
  const [events, setEvents] = useState<VisitorEvent[]>([]);

  const [enrollOpen, setEnrollOpen] = useState(false);
  const [enrollMode, setEnrollMode] = useState<"new" | "sample" | "from_event">("new");
  const [enrollTargetFace, setEnrollTargetFace] = useState<KnownFace | null>(null);
  const [enrollEvent, setEnrollEvent] = useState<VisitorEvent | null>(null);
  const [enrollInitialBlob, setEnrollInitialBlob] = useState<Blob | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const monitorRef = useRef<LiveDoorcamMonitorHandle | null>(null);
  const notifRef = useRef<HTMLDivElement | null>(null);

  // 3D Smart Door Access State
  const [doorAccessState, setDoorAccessState] = useState<DoorAccessState>("locked");
  const [authorizedFace, setAuthorizedFace] = useState<DetectedFace | null>(null);
  const [isBellRinging, setIsBellRinging] = useState(false);
  const doorResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bellTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadAll = useCallback(async () => {
    const [health, facesList, eventsData, settingsData] = await Promise.all([
      fetchHealth(),
      fetchFaces(),
      fetchEvents({ limit: 50 }),
      fetchSettings(),
    ]);
    setEngineMode(health.engine_mode);
    setModelsReady(health.models_ready);
    setStats(eventsData.stats);
    setFaces(facesList);
    setEvents(eventsData.events);
    setSettings(settingsData);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetchHealth(),
      fetchFaces(),
      fetchEvents({ limit: 50 }),
      fetchSettings(),
    ]).then(([health, facesList, eventsData, settingsData]) => {
      if (!active) return;
      setEngineMode(health.engine_mode);
      setModelsReady(health.models_ready);
      setStats(eventsData.stats);
      setFaces(facesList);
      setEvents(eventsData.events);
      setSettings(settingsData);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!notifOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [notifOpen]);

  const handleEventsLogged = useCallback((newEvents: VisitorEvent[]) => {
    if (newEvents.length === 0) return;
    setEvents((prev) => {
      const existingIds = new Set(prev.map((e) => e.id));
      const unique = newEvents.filter((e) => !existingIds.has(e.id));
      return [...unique, ...prev];
    });
    fetchEvents({ limit: 50 })
      .then((d) => setStats(d.stats))
      .catch(() => {});
  }, []);

  useEffect(() => {
    return () => {
      if (doorResetTimerRef.current) clearTimeout(doorResetTimerRef.current);
      if (bellTimerRef.current) clearTimeout(bellTimerRef.current);
    };
  }, []);

  const handleRingBell = useCallback(async () => {
    if (bellTimerRef.current) clearTimeout(bellTimerRef.current);
    setIsBellRinging(true);
    if (settings.chime_enabled) {
      playDoorbellChime();
    }
    try {
      const blob = await monitorRef.current?.captureFrameBlob();
      const res = await triggerDoorbell(blob);
      handleEventsLogged([res.event]);
    } catch {
      // ignore transient ring error
    } finally {
      bellTimerRef.current = setTimeout(() => {
        setIsBellRinging(false);
      }, 2600);
    }
  }, [handleEventsLogged, settings.chime_enabled]);

  const handleAnalysisUpdate = useCallback(
    (analysis: AnalyzeFrameResponse | null, cameraActive: boolean) => {
      if (doorResetTimerRef.current) {
        clearTimeout(doorResetTimerRef.current);
        doorResetTimerRef.current = null;
      }

      if (!cameraActive || !analysis) {
        setAuthorizedFace(null);
        setDoorAccessState("locked");
        return;
      }

      const known = analysis.faces.find((f) => f.status === "known") ?? null;
      const unknown = analysis.faces.find((f) => f.status === "unknown") ?? null;

      if (known) {
        setAuthorizedFace(known);
        setDoorAccessState("open");
        return;
      }

      if (unknown) {
        setAuthorizedFace(null);
        setDoorAccessState("denied");
        return;
      }

      // No face currently visible: hold briefly before relocking
      doorResetTimerRef.current = setTimeout(() => {
        setAuthorizedFace(null);
        setDoorAccessState("locked");
      }, 2800);
    },
    []
  );

  const openEnrollNew = () => {
    setEnrollMode("new");
    setEnrollTargetFace(null);
    setEnrollEvent(null);
    setEnrollInitialBlob(null);
    setEnrollOpen(true);
  };

  const openEnrollFromSnapshot = (blob: Blob) => {
    setEnrollMode("new");
    setEnrollTargetFace(null);
    setEnrollEvent(null);
    setEnrollInitialBlob(blob);
    setEnrollOpen(true);
  };

  const handleEnrollFromFrameSidebar = async () => {
    const blob = await monitorRef.current?.captureFrameBlob();
    if (blob) {
      openEnrollFromSnapshot(blob);
    } else {
      openEnrollNew();
    }
  };

  const openAddSample = (face: KnownFace) => {
    setEnrollMode("sample");
    setEnrollTargetFace(face);
    setEnrollEvent(null);
    setEnrollInitialBlob(null);
    setEnrollOpen(true);
  };

  const openEnrollFromEvent = (ev: VisitorEvent) => {
    setEnrollMode("from_event");
    setEnrollTargetFace(null);
    setEnrollEvent(ev);
    setEnrollInitialBlob(null);
    setEnrollOpen(true);
  };

  const unacknowledgedActivityCount = events.filter(
    (e) => e.event_type !== "doorbell_ring" && e.status === "unacknowledged"
  ).length;

  const tabs: { id: TabId; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: "live", label: "Live DoorCam", icon: <Video className="h-4 w-4" /> },
    {
      id: "faces",
      label: "Known Faces",
      icon: <Users className="h-4 w-4" />,
      badge: faces.length,
    },
    {
      id: "doorbell",
      label: "Doorbell Rings",
      icon: <BellRing className="h-4 w-4" />,
      badge: stats.doorbell_rings,
    },
    {
      id: "events",
      label: "Activity Log",
      icon: <Clock className="h-4 w-4" />,
      badge: unacknowledgedActivityCount > 0 ? unacknowledgedActivityCount : undefined,
    },
    { id: "settings", label: "Settings", icon: <Sliders className="h-4 w-4" /> },
  ];

  const isLiveTab = activeTab === "live";

  return (
    <div
      className={`flex flex-col bg-[linear-gradient(155deg,#FAFAF7_0%,#F4F7F3_45%,#E3ECE2_100%)] text-[#1D2B22] ${
        isLiveTab ? "min-h-screen lg:h-screen lg:overflow-hidden" : "min-h-screen"
      }`}
    >
      {/* Top Bar */}
      <header className="sticky top-0 z-30 shrink-0 border-b border-[#D4E0D3] bg-[#FCFDFB]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#B8CEB6] bg-[#E4EDE3] text-[#3F6B4E] shadow-xs">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-sm font-bold tracking-tight text-[#1D2B22] sm:text-base">
                Sentinel AI DoorCam
              </h1>
              <p className="hidden text-[11px] text-[#4F6355] sm:block">
                Real-time visitor recognition &amp; smart doorbell security console
              </p>
            </div>
          </div>

          {/* Visitor Notification Button (Known & Unknown Visitor Counts) */}
          <div ref={notifRef} className="relative">
            <button
              type="button"
              onClick={() => setNotifOpen((prev) => !prev)}
              className="inline-flex items-center gap-2 rounded-xl border border-[#C7D8C5] bg-[#EFF4EE] px-3 py-1.5 text-xs font-semibold text-[#1D2B22] shadow-2xs transition hover:border-[#4A7C59] hover:bg-[#E3EDE2]"
              title="Known & Unknown Visitor Notifications"
            >
              <Bell className="h-4 w-4 text-[#3F6B4E]" />
              <span className="hidden sm:inline">Notifications</span>
              <span className="inline-flex items-center gap-1 rounded-full border border-[#B5D8C4] bg-[#E4F2EA] px-2 py-0.5 text-[11px] font-bold text-[#2E6F4E]">
                <UserCheck className="h-3 w-3" />
                {stats.known_visits}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-[#EED0A3] bg-[#FDF3E3] px-2 py-0.5 text-[11px] font-bold text-[#9A5B13]">
                <ShieldAlert className="h-3 w-3" />
                {stats.unknown_alerts}
              </span>
            </button>

            {notifOpen && (
              <div className="absolute right-0 top-full z-40 mt-2 w-80 rounded-2xl border border-[#C7D8C5] bg-[#FCFDFB] p-3 shadow-xl">
                <div className="flex items-center justify-between border-b border-[#E3EDE2] pb-2">
                  <div>
                    <h3 className="text-xs font-bold text-[#1D2B22]">Visitor Notifications</h3>
                    <p className="text-[11px] text-[#4F6355]">
                      Known: {stats.known_visits} • Unknown: {stats.unknown_alerts}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setNotifOpen(false)}
                    className="rounded-lg p-1 text-[#607566] hover:bg-[#EFF4EE] hover:text-[#1D2B22]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="mt-2 grid grid-cols-2 gap-2">
                  <div className="rounded-xl border border-[#B5D8C4] bg-[#E4F2EA]/70 px-2.5 py-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#2E6F4E]">
                      <UserCheck className="h-3.5 w-3.5" />
                      <span>Known Visitors</span>
                    </div>
                    <p className="mt-0.5 text-base font-bold text-[#1D2B22]">
                      {stats.known_visits}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#EED0A3] bg-[#FDF3E3]/80 px-2.5 py-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#9A5B13]">
                      <ShieldAlert className="h-3.5 w-3.5" />
                      <span>Unknown Visitors</span>
                    </div>
                    <p className="mt-0.5 text-base font-bold text-[#1D2B22]">
                      {stats.unknown_alerts}
                    </p>
                  </div>
                </div>

                <div className="mt-2.5 max-h-56 space-y-1.5 overflow-y-auto pr-0.5">
                  {events
                    .filter(
                      (ev) =>
                        ev.event_type === "known_visitor" || ev.event_type === "unknown_visitor"
                    )
                    .slice(0, 6)
                    .map((ev) => {
                      const isKnown = ev.event_type === "known_visitor";
                      return (
                        <div
                          key={ev.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-[#D4E0D3] bg-[#F4F7F3] px-2.5 py-2"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`h-2 w-2 shrink-0 rounded-full ${
                                  isKnown ? "bg-[#2E6F4E]" : "bg-[#B45309]"
                                }`}
                              />
                              <p className="truncate text-xs font-semibold text-[#1D2B22]">
                                {ev.person_name}
                              </p>
                            </div>
                            <p className="truncate text-[10px] text-[#4F6355]">{ev.summary}</p>
                          </div>
                          {ev.status === "unacknowledged" && (
                            <button
                              type="button"
                              onClick={async () => {
                                await updateEvent(ev.id, { status: "acknowledged" });
                                loadAll();
                              }}
                              title="Acknowledge"
                              className="shrink-0 rounded-lg border border-[#B5D8C4] bg-[#E4F2EA] p-1 text-[#2E6F4E] hover:bg-[#D3E9DC]"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      );
                    })}

                  {events.filter(
                    (ev) =>
                      ev.event_type === "known_visitor" || ev.event_type === "unknown_visitor"
                  ).length === 0 && (
                    <p className="py-4 text-center text-[11px] text-[#607566]">
                      No known or unknown visitor notifications yet.
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("events");
                    setNotifOpen(false);
                  }}
                  className="mt-2.5 w-full rounded-xl border border-[#C7D8C5] bg-[#EFF4EE] py-1.5 text-xs font-semibold text-[#2E553A] hover:bg-[#E3EDE2]"
                >
                  Open Activity Log
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main
        className={`mx-auto w-full max-w-[1600px] px-4 sm:px-5 ${
          isLiveTab
            ? "flex-1 py-3 lg:flex lg:min-h-0 lg:flex-col"
            : "py-5"
        }`}
      >
        <div
          className={`grid grid-cols-1 gap-3.5 ${
            isLiveTab
              ? "lg:flex-1 lg:min-h-0 lg:grid-cols-[185px_minmax(0,1fr)_280px] xl:grid-cols-[195px_minmax(0,1fr)_300px]"
              : "lg:grid-cols-[185px_minmax(0,1fr)] xl:grid-cols-[195px_minmax(0,1fr)]"
          }`}
        >
          {/* Left Side Vertical Navigation Sidebar */}
          <aside className="grid grid-cols-2 gap-2 self-start rounded-2xl border border-[#D4E0D3] bg-[#FCFDFB] p-2 shadow-xs lg:flex lg:flex-col">
            {tabs.map((tab, idx) => {
              const active = activeTab === tab.id;
              return (
                <React.Fragment key={tab.id}>
                  <button
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition ${
                      active
                        ? "border-[#B8CEB6] bg-[#E3EDE2] text-[#1D2B22] shadow-2xs"
                        : "border-transparent text-[#4F6355] hover:bg-[#F3F6F2] hover:text-[#1D2B22]"
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      {tab.icon}
                      <span>{tab.label}</span>
                    </span>
                    {tab.badge !== undefined && (
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                          tab.id === "events" && stats.unacknowledged_alerts > 0
                            ? "bg-[#4A7C59] text-[#FAFBF8]"
                            : "bg-[#E3EDE2] text-[#2E553A]"
                        }`}
                      >
                        {tab.badge}
                      </span>
                    )}
                  </button>

                  {idx === 0 && (
                    <button
                      type="button"
                      onClick={handleEnrollFromFrameSidebar}
                      className="flex items-center justify-between gap-2 rounded-xl border border-[#C7D8C5] bg-[#EFF4EE] px-3 py-2.5 text-left text-xs font-semibold text-[#2E553A] transition hover:bg-[#E3EDE2]"
                    >
                      <span className="inline-flex items-center gap-2">
                        <UserPlus className="h-4 w-4" />
                        <span>Enroll From Frame</span>
                      </span>
                    </button>
                  )}
                </React.Fragment>
              );
            })}
          </aside>

          {/* Active Center View */}
          {isLiveTab && (
            <>
              {/* Enlarged & Centered Front Porch DoorCam Monitor */}
              <div className="flex justify-center lg:h-full lg:min-h-0">
                <div className="w-full lg:h-full lg:min-h-0">
                  <LiveDoorcamMonitor
                    ref={monitorRef}
                    settings={settings}
                    engineMode={engineMode}
                    fillHeight
                    isRinging={isBellRinging}
                    onRingDoorbell={handleRingBell}
                    onEventsLogged={handleEventsLogged}
                    onAnalysisUpdate={handleAnalysisUpdate}
                  />
                </div>
              </div>

              {/* Right 3D Smart Door Simulation Panel */}
              <SmartDoor3D
                doorState={doorAccessState}
                personName={authorizedFace?.person_name ?? null}
                personRole={authorizedFace?.person_role ?? null}
                confidence={authorizedFace?.confidence ?? null}
                isRinging={isBellRinging}
                onRingBell={handleRingBell}
              />
            </>
          )}

          {activeTab === "doorbell" && (
            <div className="min-w-0">
              <EventsTimeline
                events={events}
                lockedEventType="doorbell_ring"
                onEventsChanged={loadAll}
                onEnrollFromEvent={openEnrollFromEvent}
              />
            </div>
          )}

          {activeTab === "faces" && (
            <div className="min-w-0">
              <KnownFacesManager
                faces={faces}
                onEnrollNew={openEnrollNew}
                onAddSample={openAddSample}
                onFacesChanged={loadAll}
              />
            </div>
          )}

          {activeTab === "events" && (
            <div className="min-w-0">
              <EventsTimeline
                events={events}
                excludeEventTypes={["doorbell_ring"]}
                onEventsChanged={loadAll}
                onEnrollFromEvent={openEnrollFromEvent}
              />
            </div>
          )}

          {activeTab === "settings" && (
            <div className="min-w-0">
              <SettingsPanel
                settings={settings}
                engineMode={engineMode}
                modelsReady={modelsReady}
                onSettingsUpdated={(updated) => setSettings(updated)}
                onModelsRefreshed={loadAll}
              />
            </div>
          )}
        </div>
      </main>

      {/* Enroll / Sample / Identify Modal */}
      <EnrollModal
        open={enrollOpen}
        onClose={() => setEnrollOpen(false)}
        onSuccess={() => {
          loadAll();
        }}
        mode={enrollMode}
        existingFace={enrollTargetFace}
        eventId={enrollEvent?.id}
        eventSnapshotUrl={mediaUrl(enrollEvent?.snapshot_path)}
        initialBlob={enrollInitialBlob}
      />
    </div>
  );
}
