import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { NumberRow, SavedTemplate, WhatsAppConfig } from "../types/app";
import { isValidPhone, normalizePhone } from "../lib/utils";

type AppState = {
  config: WhatsAppConfig | null;
  testSucceeded: boolean;
  templates: SavedTemplate[];
  rows: NumberRow[];
  lastUsedTemplate: string;
  lastUsedLanguage: string;
  setConfigDraftTested: (value: boolean) => void;
  saveConfig: (config: WhatsAppConfig) => void;
  addTemplate: (name: string) => void;
  deleteTemplate: (id: string) => void;
  setLastUsed: (template: string, language: string) => void;
  addBlankRow: () => void;
  addNumbers: (numbers: Array<string | { phone: string; variables?: Record<string, string> }>) => { added: number; duplicates: number; invalid: string[] };
  updateRow: (id: string, patch: Partial<NumberRow>) => void;
  deleteRows: (ids: string[]) => void;
  clearRows: () => void;
  selectAll: (selected: boolean, ids?: string[]) => void;
  resetFailedToPending: () => void;
};

function makeRow(phone: string, variables: Record<string, string> = {}): NumberRow {
  return {
    id: crypto.randomUUID(),
    phone,
    variables,
    selected: true,
    status: "Pending",
  };
}

function sanitizeRows(rows: NumberRow[] = []) {
  return rows.map((row) => ({
    ...row,
    variables: row.variables ?? {},
  }));
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      config: null,
      testSucceeded: false,
      templates: [],
      rows: [],
      lastUsedTemplate: "",
      lastUsedLanguage: "",
      setConfigDraftTested: (value) => set({ testSucceeded: value }),
      saveConfig: (config) => set({ config, testSucceeded: true, lastUsedLanguage: config.languageCode }),
      addTemplate: (name) =>
        set((state) => {
          if (state.templates.some((template) => template.name === name)) return state;
          return {
            templates: [{ id: crypto.randomUUID(), name, createdAt: new Date().toISOString() }, ...state.templates],
            lastUsedTemplate: state.lastUsedTemplate || name,
          };
        }),
      deleteTemplate: (id) =>
        set((state) => ({
          templates: state.templates.filter((template) => template.id !== id),
          lastUsedTemplate: state.templates.find((template) => template.id === id)?.name === state.lastUsedTemplate ? "" : state.lastUsedTemplate,
        })),
      setLastUsed: (template, language) => set({ lastUsedTemplate: template, lastUsedLanguage: language }),
      addBlankRow: () => set((state) => ({ rows: [makeRow(""), ...state.rows] })),
      addNumbers: (numbers) => {
        const inputs = numbers.map((item) => (typeof item === "string" ? { phone: item, variables: {} } : item));
        const seenInImport = new Set<string>();
        const normalized = inputs
          .map((item) => ({ phone: normalizePhone(item.phone), variables: item.variables ?? {} }))
          .filter((item) => item.phone)
          .filter((item) => {
            if (seenInImport.has(item.phone)) return false;
            seenInImport.add(item.phone);
            return true;
          });
        const existing = new Set(get().rows.map((row) => row.phone));
        const invalid = normalized.filter((item) => !isValidPhone(item.phone)).map((item) => item.phone);
        const valid = normalized.filter((item) => isValidPhone(item.phone));
        const next = valid.filter((item) => !existing.has(item.phone));
        const duplicates = valid.length - next.length + inputs.length - normalized.length;
        if (next.length) set((state) => ({ rows: [...next.map((item) => makeRow(item.phone, item.variables)), ...state.rows] }));
        return { added: next.length, duplicates, invalid };
      },
      updateRow: (id, patch) =>
        set((state) => ({
          rows: state.rows.map((row) => (row.id === id ? { ...row, variables: row.variables ?? {}, ...patch } : row)),
        })),
      deleteRows: (ids) => {
        const idSet = new Set(ids);
        set((state) => ({ rows: state.rows.filter((row) => !idSet.has(row.id)) }));
      },
      clearRows: () => set({ rows: [] }),
      selectAll: (selected, ids) => {
        const idSet = ids ? new Set(ids) : null;
        set((state) => ({
          rows: state.rows.map((row) => (!idSet || idSet.has(row.id) ? { ...row, selected } : row)),
        }));
      },
      resetFailedToPending: () =>
        set((state) => ({
          rows: state.rows.map((row) => (row.status === "Failed" ? { ...row, status: "Pending", response: undefined, timestamp: undefined } : row)),
        })),
    }),
    {
      name: "official-whatsapp-sender",
      version: 2,
      migrate: (persisted) => {
        const state = persisted as Partial<AppState>;
        return {
          config: state.config ?? null,
          templates: state.templates ?? [],
          rows: sanitizeRows(state.rows),
          lastUsedTemplate: state.lastUsedTemplate ?? "",
          lastUsedLanguage: state.lastUsedLanguage ?? "",
        };
      },
      partialize: (state) => ({
        config: state.config,
        templates: state.templates,
        rows: sanitizeRows(state.rows).slice(0, 5000),
        lastUsedTemplate: state.lastUsedTemplate,
        lastUsedLanguage: state.lastUsedLanguage,
      }),
    },
  ),
);
