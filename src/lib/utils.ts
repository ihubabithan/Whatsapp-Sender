import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDate(value: string | number | Date) {
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export function prettyJson(value: unknown) {
  if (!value) return "";
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

export function normalizePhone(input: string) {
  return input.replace(/[\s()-]/g, "").replace(/^\+/, "");
}

export function splitPhoneInput(input: string) {
  return input
    .split(/[\n,;\t]+/g)
    .map(normalizePhone)
    .filter(Boolean);
}

export function isValidPhone(input: string) {
  const value = normalizePhone(input);
  return /^[1-9]\d{7,14}$/.test(value);
}

export function uniqueValues(values: string[]) {
  return Array.from(new Set(values.map(normalizePhone).filter(Boolean)));
}

export function friendlyApiError(error: unknown) {
  const anyError = error as {
    response?: { status?: number; data?: { error?: { message?: string; code?: number; type?: string } } };
    code?: string;
    message?: string;
  };
  const status = anyError.response?.status;
  const meta = anyError.response?.data?.error;
  const message = meta?.message?.toLowerCase() ?? "";
  if (meta?.code === 131005 || message.includes("access denied")) return "Meta denied this API call. Check that this access token has WhatsApp messaging permission for this exact Phone Number ID.";
  if (!navigator.onLine) return "You appear to be offline. Check your internet connection.";
  if (status === 401 || status === 403) return "Meta rejected the credentials or permissions. Check the access token and app permissions.";
  if (status === 400 && meta?.message?.toLowerCase().includes("template")) return "Meta could not send this template. Check template name, approval status, and language.";
  if (status === 400) return meta?.message ?? "Meta rejected the request. Check phone number ID, template, language, and recipient.";
  if (status === 429) return "Meta rate limit reached. Wait a little, then retry failed messages.";
  if (anyError.code === "ECONNABORTED") return "The request timed out. Check your connection and retry.";
  return meta?.message ?? anyError.message ?? "Something went wrong while contacting Meta.";
}

export function estimateEta(startedAt: number | null, completed: number, total: number) {
  if (!startedAt || completed === 0) return "Calculating";
  const elapsed = Date.now() - startedAt;
  const remaining = Math.max(total - completed, 0);
  const ms = (elapsed / completed) * remaining;
  if (ms < 1000) return "Under 1s";
  const seconds = Math.round(ms / 1000);
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return mins ? `${mins}m ${secs}s` : `${secs}s`;
}
