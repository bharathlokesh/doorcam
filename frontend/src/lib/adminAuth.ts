const ADMIN_AUTH_KEY = "sentinel_doorcam_admin_auth_v1";

interface StoredAdminAuth {
  salt: string;
  hash: string;
  updatedAt: string;
}

function generateSalt(): string {
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  }
  return `${Date.now().toString(16)}${Math.random().toString(16).slice(2, 14)}`;
}

async function sha256Hex(input: string): Promise<string> {
  if (typeof crypto !== "undefined" && crypto.subtle) {
    const encoded = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest("SHA-256", encoded);
    return Array.from(new Uint8Array(digest), (b) =>
      b.toString(16).padStart(2, "0")
    ).join("");
  }
  // Fallback deterministic hash for non-secure contexts
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h2 >>> 0).toString(16).padStart(8, "0")}${(h1 >>> 0).toString(16).padStart(8, "0")}`;
}

function readStoredAuth(): StoredAdminAuth | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(ADMIN_AUTH_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredAdminAuth>;
    if (!parsed.salt || !parsed.hash) return null;
    return {
      salt: parsed.salt,
      hash: parsed.hash,
      updatedAt: parsed.updatedAt ?? "",
    };
  } catch {
    return null;
  }
}

export function hasAdminPassword(): boolean {
  return readStoredAuth() !== null;
}

export async function setAdminPassword(password: string): Promise<void> {
  const trimmed = password.trim();
  if (trimmed.length < 4) {
    throw new Error("Admin password must be at least 4 characters.");
  }
  const salt = generateSalt();
  const hash = await sha256Hex(`${salt}:${trimmed}`);
  const record: StoredAdminAuth = {
    salt,
    hash,
    updatedAt: new Date().toISOString(),
  };
  localStorage.setItem(ADMIN_AUTH_KEY, JSON.stringify(record));
}

export async function verifyAdminPassword(password: string): Promise<boolean> {
  const stored = readStoredAuth();
  if (!stored) return false;
  const candidate = await sha256Hex(`${stored.salt}:${password.trim()}`);
  return candidate === stored.hash;
}

export async function changeAdminPassword(
  currentPassword: string,
  newPassword: string
): Promise<void> {
  const ok = await verifyAdminPassword(currentPassword);
  if (!ok) {
    throw new Error("Current admin password is incorrect.");
  }
  await setAdminPassword(newPassword);
}
