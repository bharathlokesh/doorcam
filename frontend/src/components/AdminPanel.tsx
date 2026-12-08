"use client";

import React, { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Lock,
  LockOpen,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
} from "lucide-react";
import KnownFacesManager from "@/components/KnownFacesManager";
import {
  changeAdminPassword,
  hasAdminPassword,
  setAdminPassword,
  verifyAdminPassword,
} from "@/lib/adminAuth";
import { mediaUrl } from "@/lib/api";
import type { KnownFace, VisitorEvent } from "@/types/doorcam";

interface AdminPanelProps {
  faces: KnownFace[];
  events: VisitorEvent[];
  unlocked: boolean;
  onUnlockChange: (unlocked: boolean) => void;
  onEnrollNew: () => void;
  onAddSample: (face: KnownFace) => void;
  onEnrollFromEvent: (event: VisitorEvent) => void;
  onFacesChanged: () => void;
}

export default function AdminPanel({
  faces,
  events,
  unlocked,
  onUnlockChange,
  onEnrollNew,
  onAddSample,
  onEnrollFromEvent,
  onFacesChanged,
}: AdminPanelProps) {
  const [configured, setConfigured] = useState<boolean>(() => hasAdminPassword());
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  // Change password panel state
  const [showChangePw, setShowChangePw] = useState(false);
  const [currentPw, setCurrentPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [confirmNewPw, setConfirmNewPw] = useState("");
  const [pwStatus, setPwStatus] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const pendingUnknowns = events
    .filter((ev) => !ev.person_id && ev.snapshot_path)
    .slice(0, 6);

  const handleSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (password.trim().length < 4) {
      setAuthError("Admin password must be at least 4 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setAuthError("Passwords do not match.");
      return;
    }
    setAuthBusy(true);
    try {
      await setAdminPassword(password);
      setConfigured(true);
      setPassword("");
      setConfirmPassword("");
      onUnlockChange(true);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Failed to save admin password.");
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!password.trim()) {
      setAuthError("Please enter your admin password.");
      return;
    }
    setAuthBusy(true);
    try {
      const ok = await verifyAdminPassword(password);
      if (!ok) {
        setAuthError("Incorrect admin password.");
        return;
      }
      setPassword("");
      onUnlockChange(true);
    } finally {
      setAuthBusy(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwStatus(null);
    if (newPw.trim().length < 4) {
      setPwStatus({ type: "err", text: "New password must be at least 4 characters." });
      return;
    }
    if (newPw !== confirmNewPw) {
      setPwStatus({ type: "err", text: "New passwords do not match." });
      return;
    }
    try {
      await changeAdminPassword(currentPw, newPw);
      setCurrentPw("");
      setNewPw("");
      setConfirmNewPw("");
      setPwStatus({ type: "ok", text: "Admin password updated." });
    } catch (err) {
      setPwStatus({
        type: "err",
        text: err instanceof Error ? err.message : "Could not update password.",
      });
    }
  };

  // First-time Admin Password Setup
  if (!configured) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-[#D4E0D3] bg-[#FCFDFB] p-6 shadow-sm">
        <div className="flex items-center gap-3 border-b border-[#E3EDE2] pb-4">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#B8CEB6] bg-[#E3EDE2] text-[#3F6B4E]">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-base font-bold text-[#1D2B22]">Set Up Admin Password</h2>
            <p className="text-xs text-[#4F6355]">
              Only authorized admins can enroll or manage known persons.
            </p>
          </div>
        </div>

        <form onSubmit={handleSetupSubmit} className="mt-5 space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#3F5346]">
              Create Admin Password *
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 4 characters"
              className="w-full rounded-xl border border-[#B8CEB6] bg-[#F4F7F3] px-3 py-2 text-sm text-[#1D2B22] placeholder:text-[#74897A] focus:border-[#4A7C59] focus:outline-none"
              required
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#3F5346]">
              Confirm Admin Password *
            </label>
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter admin password"
              className="w-full rounded-xl border border-[#B8CEB6] bg-[#F4F7F3] px-3 py-2 text-sm text-[#1D2B22] placeholder:text-[#74897A] focus:border-[#4A7C59] focus:outline-none"
              required
            />
          </div>

          {authError && (
            <div className="flex items-start gap-2 rounded-lg border border-[#F3B8B8] bg-[#FDECEC] px-3 py-2 text-xs text-[#912018]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{authError}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={authBusy}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#4A7C59] px-4 py-2.5 text-xs font-semibold text-[#FAFBF8] hover:bg-[#3B6548] disabled:opacity-50"
          >
            <KeyRound className="h-4 w-4" />
            {authBusy ? "Saving..." : "Save Password & Open Admin Panel"}
          </button>
        </form>
      </div>
    );
  }

  // Locked Admin Sign-In Gate
  if (!unlocked) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-[#D4E0D3] bg-[#FCFDFB] p-6 shadow-sm">
        <div className="flex items-center gap-3 border-b border-[#E3EDE2] pb-4">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#B8CEB6] bg-[#E3EDE2] text-[#3F6B4E]">
            <Lock className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-base font-bold text-[#1D2B22]">Admin Panel Locked</h2>
            <p className="text-xs text-[#4F6355]">
              Enter your admin password to enroll or manage authorized persons.
            </p>
          </div>
        </div>

        <form onSubmit={handleLoginSubmit} className="mt-5 space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#3F5346]">
              Admin Password *
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter admin password"
              className="w-full rounded-xl border border-[#B8CEB6] bg-[#F4F7F3] px-3 py-2 text-sm text-[#1D2B22] placeholder:text-[#74897A] focus:border-[#4A7C59] focus:outline-none"
              required
            />
          </div>

          {authError && (
            <div className="flex items-start gap-2 rounded-lg border border-[#F3B8B8] bg-[#FDECEC] px-3 py-2 text-xs text-[#912018]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{authError}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={authBusy}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#4A7C59] px-4 py-2.5 text-xs font-semibold text-[#FAFBF8] hover:bg-[#3B6548] disabled:opacity-50"
          >
            <LockOpen className="h-4 w-4" />
            {authBusy ? "Verifying..." : "Unlock Admin Dashboard"}
          </button>
        </form>
      </div>
    );
  }

  // Unlocked Admin Dashboard
  return (
    <div className="space-y-5">
      {/* Admin Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#D4E0D3] bg-[#FCFDFB] p-4 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#B5D8C4] bg-[#E4F2EA] text-[#2E6F4E]">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-[#1D2B22]">Admin Enrollment Dashboard</h2>
            <p className="text-xs text-[#4F6355]">
              Password-protected enrollment &amp; management of authorized persons
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onEnrollNew}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#4A7C59] px-4 py-2 text-xs font-semibold text-[#FAFBF8] shadow-xs hover:bg-[#3B6548]"
          >
            <UserPlus className="h-4 w-4" />
            Enroll New Person
          </button>

          <button
            type="button"
            onClick={() => {
              setShowChangePw((v) => !v);
              setPwStatus(null);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#C7D8C5] bg-[#EFF4EE] px-3 py-2 text-xs font-medium text-[#2E553A] hover:bg-[#E3EDE2]"
          >
            <KeyRound className="h-3.5 w-3.5" />
            Change Password
          </button>

          <button
            type="button"
            onClick={() => onUnlockChange(false)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#F3B8B8] bg-[#FDECEC] px-3 py-2 text-xs font-semibold text-[#B42318] hover:bg-[#FAD9D9]"
          >
            <Lock className="h-3.5 w-3.5" />
            Lock Admin
          </button>
        </div>
      </div>

      {/* Collapsible Change Password Form */}
      {showChangePw && (
        <form
          onSubmit={handleChangePassword}
          className="space-y-3 rounded-2xl border border-[#D4E0D3] bg-[#FCFDFB] p-4 shadow-xs"
        >
          <h3 className="text-sm font-semibold text-[#1D2B22]">Change Admin Password</h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input
              type="password"
              value={currentPw}
              onChange={(e) => setCurrentPw(e.target.value)}
              placeholder="Current password"
              className="rounded-xl border border-[#B8CEB6] bg-[#F4F7F3] px-3 py-2 text-xs text-[#1D2B22] focus:border-[#4A7C59] focus:outline-none"
              required
            />
            <input
              type="password"
              value={newPw}
              onChange={(e) => setNewPw(e.target.value)}
              placeholder="New password (min 4 chars)"
              className="rounded-xl border border-[#B8CEB6] bg-[#F4F7F3] px-3 py-2 text-xs text-[#1D2B22] focus:border-[#4A7C59] focus:outline-none"
              required
            />
            <input
              type="password"
              value={confirmNewPw}
              onChange={(e) => setConfirmNewPw(e.target.value)}
              placeholder="Confirm new password"
              className="rounded-xl border border-[#B8CEB6] bg-[#F4F7F3] px-3 py-2 text-xs text-[#1D2B22] focus:border-[#4A7C59] focus:outline-none"
              required
            />
          </div>
          <div className="flex items-center justify-between gap-3">
            {pwStatus ? (
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                  pwStatus.type === "ok" ? "text-[#2E6F4E]" : "text-[#B42318]"
                }`}
              >
                {pwStatus.type === "ok" ? (
                  <CheckCircle2 className="h-4 w-4" />
                ) : (
                  <AlertCircle className="h-4 w-4" />
                )}
                {pwStatus.text}
              </span>
            ) : (
              <span />
            )}
            <button
              type="submit"
              className="rounded-xl bg-[#4A7C59] px-4 py-2 text-xs font-semibold text-[#FAFBF8] hover:bg-[#3B6548]"
            >
              Update Password
            </button>
          </div>
        </form>
      )}

      {/* Unknown Visitors Ready to Identify & Enroll */}
      {pendingUnknowns.length > 0 && (
        <div className="space-y-3 rounded-2xl border border-[#D4E0D3] bg-[#FCFDFB] p-4 shadow-xs">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-[#B45309]" />
            <h3 className="text-sm font-semibold text-[#1D2B22]">
              Recent Unknown Visitors — Identify &amp; Enroll
            </h3>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {pendingUnknowns.map((ev) => {
              const snap = mediaUrl(ev.snapshot_path);
              return (
                <div
                  key={ev.id}
                  className="flex items-center gap-3 rounded-xl border border-[#D4E0D3] bg-[#F4F7F3] p-2.5"
                >
                  {snap && (
                    <img
                      src={snap}
                      alt={ev.person_name}
                      className="h-14 w-16 shrink-0 rounded-lg border border-[#B8CEB6] bg-[#1A241E] object-cover"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-[#1D2B22]">
                      {ev.person_name}
                    </p>
                    <p className="truncate text-[11px] text-[#4F6355]">
                      {new Date(ev.created_at).toLocaleString()}
                    </p>
                    <button
                      type="button"
                      onClick={() => onEnrollFromEvent(ev)}
                      className="mt-1.5 inline-flex items-center gap-1 rounded-lg border border-[#B8CEB6] bg-[#E3EDE2] px-2.5 py-1 text-[11px] font-semibold text-[#2E553A] hover:bg-[#D5E4D4]"
                    >
                      <UserPlus className="h-3 w-3" />
                      Enroll Person
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Full Enrolled Faces Management */}
      <KnownFacesManager
        faces={faces}
        canManage
        onEnrollNew={onEnrollNew}
        onAddSample={onAddSample}
        onFacesChanged={onFacesChanged}
      />
    </div>
  );
}
