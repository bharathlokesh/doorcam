"use client";

import React, { useMemo, useState } from "react";
import {
  Camera,
  Check,
  Edit3,
  Plus,
  Search,
  Trash2,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { deleteFace, mediaUrl, updateFace } from "@/lib/api";
import type { KnownFace } from "@/types/doorcam";

interface KnownFacesManagerProps {
  faces: KnownFace[];
  canManage?: boolean;
  onOpenAdmin?: () => void;
  onEnrollNew: () => void;
  onAddSample: (face: KnownFace) => void;
  onFacesChanged: () => void;
}

const ROLE_STYLES: Record<string, string> = {
  Owner: "border-[#B5D8C4] bg-[#E4F2EA] text-[#2E6F4E]",
  owner: "border-[#B5D8C4] bg-[#E4F2EA] text-[#2E6F4E]",
  family: "border-[#B5D8C4] bg-[#E4F2EA] text-[#2E6F4E]",
  friend: "border-[#B8CEB6] bg-[#E3EDE2] text-[#2E553A]",
  delivery: "border-[#EED0A3] bg-[#FDF3E3] text-[#9A5B13]",
  staff: "border-[#C7D8C5] bg-[#EFF4EE] text-[#3F6B4E]",
  vip: "border-[#D9C7DC] bg-[#F6EFF8] text-[#6B3F73]",
  guest: "border-[#D4E0D3] bg-[#F4F7F3] text-[#4F6355]",
};

export default function KnownFacesManager({
  faces,
  canManage = false,
  onOpenAdmin,
  onEnrollNew,
  onAddSample,
  onFacesChanged,
}: KnownFacesManagerProps) {
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editRole, setEditRole] = useState("family");
  const [editNotes, setEditNotes] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return faces.filter((f) => {
      if (roleFilter !== "all" && f.role !== roleFilter) return false;
      if (!q) return true;
      return (
        f.name.toLowerCase().includes(q) ||
        f.role.toLowerCase().includes(q) ||
        f.notes.toLowerCase().includes(q)
      );
    });
  }, [faces, search, roleFilter]);

  const startEdit = (face: KnownFace) => {
    setEditingId(face.id);
    setEditName(face.name);
    setEditRole(face.role);
    setEditNotes(face.notes);
  };

  const saveEdit = async (faceId: string) => {
    const isOwner = editRole.toLowerCase() === "owner";
    if (!editName.trim()) return;
    if (!isOwner && !editNotes.trim()) return;
    setBusyId(faceId);
    try {
      await updateFace(faceId, {
        name: editName.trim(),
        role: editRole,
        notes: isOwner ? "" : editNotes.trim(),
      });
      setEditingId(null);
      onFacesChanged();
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (face: KnownFace) => {
    setBusyId(face.id);
    try {
      await deleteFace(face.id);
      onFacesChanged();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#D4E0D3] bg-[#FCFDFB] p-4 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#B8CEB6] bg-[#E3EDE2] text-[#3F6B4E]">
            <Users className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-[#1D2B22]">Known Faces Directory</h2>
            <p className="text-xs text-[#4F6355]">
              {faces.length} enrolled {faces.length === 1 ? "person" : "people"} recognized
              automatically at the door
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#74897A]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name or notes..."
              className="rounded-xl border border-[#B8CEB6] bg-[#F4F7F3] py-2 pl-8 pr-3 text-xs text-[#1D2B22] placeholder:text-[#74897A] focus:border-[#4A7C59] focus:outline-none"
            />
          </div>

          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="rounded-xl border border-[#B8CEB6] bg-[#F4F7F3] px-3 py-2 text-xs text-[#1D2B22] focus:border-[#4A7C59] focus:outline-none"
          >
            <option value="all">All Roles</option>
            <option value="Owner">Owner</option>
            <option value="family">Family</option>
            <option value="friend">Friend</option>
            <option value="delivery">Delivery</option>
            <option value="staff">Staff</option>
            <option value="vip">VIP</option>
            <option value="guest">Guest</option>
          </select>

          {canManage ? (
            <button
              type="button"
              onClick={onEnrollNew}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#4A7C59] px-4 py-2 text-xs font-semibold text-[#FAFBF8] shadow-xs hover:bg-[#3B6548]"
            >
              <Plus className="h-4 w-4" />
              Enroll New Person
            </button>
          ) : (
            onOpenAdmin && (
              <button
                type="button"
                onClick={onOpenAdmin}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#B8CEB6] bg-[#EFF4EE] px-3.5 py-2 text-xs font-semibold text-[#2E553A] hover:bg-[#E3EDE2]"
              >
                Admin Panel to Enroll
              </button>
            )
          )}
        </div>
      </div>

      {/* Directory Grid */}
      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#B8CEB6] bg-[#FCFDFB]/90 py-16 text-center">
          <UserCheck className="mb-3 h-10 w-10 text-[#8BA893]" />
          <p className="text-sm font-medium text-[#1D2B22]">
            {faces.length === 0 ? "No known faces enrolled yet" : "No matching profiles found"}
          </p>
          <p className="mt-1 max-w-sm text-xs text-[#4F6355]">
            {canManage
              ? "Enroll family members, friends, or regular couriers so your AI DoorCam greets them as known visitors instead of triggering unknown alerts."
              : "Only an administrator can enroll new persons from the Admin Panel."}
          </p>
          {faces.length === 0 && canManage && (
            <button
              type="button"
              onClick={onEnrollNew}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#4A7C59] px-4 py-2 text-xs font-semibold text-[#FAFBF8] hover:bg-[#3B6548]"
            >
              <Plus className="h-4 w-4" />
              Enroll First Person
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((face) => {
            const thumb = mediaUrl(face.thumbnail_path);
            const isEditing = editingId === face.id;
            const roleClass = ROLE_STYLES[face.role] || ROLE_STYLES.guest;

            return (
              <div
                key={face.id}
                className="flex flex-col justify-between rounded-2xl border border-[#D4E0D3] bg-[#FCFDFB] p-4 shadow-xs transition hover:border-[#AEC4AD]"
              >
                <div className="flex items-start gap-3.5">
                  <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-[#C7D8C5] bg-[#EFF4EE]">
                    {thumb ? (
                      <img
                        src={thumb}
                        alt={face.name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-[#74897A]">
                        <UserCheck className="h-7 w-7" />
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    {isEditing ? (
                      <div className="space-y-2">
                        <input
                          type="text"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className="w-full rounded-lg border border-[#B8CEB6] bg-[#F4F7F3] px-2.5 py-1 text-xs text-[#1D2B22]"
                        />
                        <select
                          value={editRole}
                          onChange={(e) => {
                            const nextRole = e.target.value;
                            setEditRole(nextRole);
                            if (nextRole.toLowerCase() === "owner") {
                              setEditNotes("");
                            }
                          }}
                          className="w-full rounded-lg border border-[#B8CEB6] bg-[#F4F7F3] px-2 py-1 text-xs text-[#1D2B22]"
                        >
                          <option value="Owner">house/shop Owner</option>
                          <option value="family">Family</option>
                          <option value="friend">Friend</option>
                          <option value="delivery">Delivery</option>
                          <option value="staff">Staff</option>
                          <option value="vip">VIP</option>
                          <option value="guest">Guest</option>
                        </select>
                        {editRole.toLowerCase() !== "owner" && (
                          <input
                            type="text"
                            value={editNotes}
                            onChange={(e) => setEditNotes(e.target.value)}
                            placeholder="Purpose of visit *"
                            className="w-full rounded-lg border border-[#B8CEB6] bg-[#F4F7F3] px-2.5 py-1 text-xs text-[#1D2B22]"
                            required
                          />
                        )}
                      </div>
                    ) : (
                      <>
                        <div className="flex items-center gap-2">
                          <h3 className="truncate text-sm font-semibold text-[#1D2B22]">
                            {face.name}
                          </h3>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-medium capitalize ${roleClass}`}
                          >
                            {face.role}
                          </span>
                        </div>
                        <p className="mt-1 line-clamp-2 text-xs text-[#4F6355]">
                          {face.role.toLowerCase() === "owner"
                            ? "House / Shop Owner"
                            : face.notes || "No purpose listed"}
                        </p>
                        <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-[#607566]">
                          <span>
                            {face.sample_count} sample{face.sample_count === 1 ? "" : "s"}
                          </span>
                          <span>
                            {face.visit_count} visit{face.visit_count === 1 ? "" : "s"}
                          </span>
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {canManage && (
                  <div className="mt-4 flex items-center justify-between border-t border-[#E3EDE2] pt-3">
                    {isEditing ? (
                      <div className="flex w-full justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#C7D8C5] bg-[#EFF4EE] px-2.5 py-1 text-xs text-[#3F5346] hover:bg-[#E3EDE2]"
                        >
                          <X className="h-3.5 w-3.5" />
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={busyId === face.id}
                          onClick={() => saveEdit(face.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#4A7C59] px-2.5 py-1 text-xs font-semibold text-[#FAFBF8] hover:bg-[#3B6548]"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Save
                        </button>
                      </div>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => onAddSample(face)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#C7D8C5] bg-[#EFF4EE] px-2.5 py-1.5 text-xs font-medium text-[#2E553A] hover:bg-[#E3EDE2]"
                        >
                          <Camera className="h-3.5 w-3.5" />
                          Add Angle
                        </button>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => startEdit(face)}
                            className="rounded-lg p-1.5 text-[#607566] hover:bg-[#EFF4EE] hover:text-[#1D2B22]"
                            title="Edit person"
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            disabled={busyId === face.id}
                            onClick={() => handleDelete(face)}
                            className="rounded-lg p-1.5 text-[#607566] hover:bg-[#FDECEC] hover:text-[#B42318]"
                            title="Remove person"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
