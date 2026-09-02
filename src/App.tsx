import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { createColumnHelper, flexRender, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Image as ImageIcon,
  Moon,
  Plus,
  RefreshCcw,
  Save,
  Search,
  Send,
  Settings,
  Sun,
  Trash2,
  Upload,
  UsersRound,
} from "lucide-react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import * as XLSX from "xlsx";
import { Button } from "./components/ui/button";
import { Card, CardContent, CardHeader } from "./components/ui/card";
import { Input } from "./components/ui/input";
import { Select } from "./components/ui/select";
import { Badge } from "./components/ui/badge";
import { configSchema, templateSchema, type ConfigFormValues, type TemplateFormValues } from "./schemas/forms";
import { buildMessagesEndpoint, buildTemplateMessagePayload, sendTemplateMessage } from "./services/metaApi";
import { useAppStore } from "./store/appStore";
import type { DynamicField, NumberRow, RowStatus, TemplateMediaHeader } from "./types/app";
import { estimateEta, formatDate, friendlyApiError, isValidPhone, normalizePhone, prettyJson, splitPhoneInput } from "./lib/utils";

const languages = ["en", "en_US", "ta", "ta_IN", "hi", "hi_IN", "ml", "ml_IN", "te", "te_IN", "kn", "kn_IN", "mr", "gu", "bn", "ar", "es", "fr"];
const navItems = [
  { id: "send", label: "Bulk Sender", icon: Send },
  { id: "config", label: "Configuration", icon: Settings },
  { id: "templates", label: "Saved Templates", icon: Copy },
] as const;
type PageId = (typeof navItems)[number]["id"];
type HeaderMediaType = "none" | TemplateMediaHeader["mediaType"];

function statusClass(status: RowStatus) {
  if (status === "Success") return "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300";
  if (status === "Failed") return "bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300";
  if (status === "Sending") return "bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300";
  return "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300";
}

function rowVariables(row: NumberRow) {
  return row.variables ?? {};
}

function dynamicValue(row: NumberRow, field: DynamicField) {
  return rowVariables(row)[field.label] || field.defaultValue || "";
}

function isHttpUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function cleanMediaValue(value: string) {
  const trimmed = value.trim();
  return trimmed.match(/^\[[^\]]+\]\((https?:\/\/[^)]+)\)$/i)?.[1] ?? trimmed;
}

function looksLikeIndianLocalMobile(value: string) {
  return /^[6-9]\d{9}$/.test(normalizePhone(value));
}

function recipientForMeta(value: string) {
  const normalized = normalizePhone(value);
  return looksLikeIndianLocalMobile(normalized) ? `91${normalized}` : normalized;
}

const numberRowColumnHelper = createColumnHelper<NumberRow>();

function FieldLabel({ children }: { children: ReactNode }) {
  return <span className="mb-1 block text-xs font-semibold uppercase text-slate-500">{children}</span>;
}

function MetricPill({ label, value, tone = "slate" }: { label: string; value: string | number; tone?: "slate" | "emerald" | "rose" | "sky" | "amber" }) {
  const tones = {
    slate: "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300",
    emerald: "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300",
    rose: "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300",
    sky: "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-300",
    amber: "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300",
  };
  return (
    <div className={`rounded-lg border px-3 py-2 ${tones[tone]}`}>
      <p className="text-[11px] font-semibold uppercase">{label}</p>
      <p className="mt-0.5 text-lg font-black leading-none">{value}</p>
    </div>
  );
}

function App() {
  const [page, setPage] = useState<PageId>("send");
  const [dark, setDark] = useState(() => localStorage.getItem("theme") === "dark");

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    localStorage.setItem("theme", dark ? "dark" : "light");
  }, [dark]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        setPage("send");
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "t") {
        event.preventDefault();
        setPage("templates");
      }
      if ((event.ctrlKey || event.metaKey) && event.key === ",") {
        event.preventDefault();
        setPage("config");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-950 dark:bg-slate-950 dark:text-slate-100">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-72 border-r border-slate-200 bg-white/90 p-4 backdrop-blur dark:border-slate-800 dark:bg-slate-950/90 lg:block">
        <div className="mb-8 flex items-center gap-3 px-2">
          <div className="grid h-10 w-10 place-items-center rounded-lg bg-emerald-600 text-white">
            <Send size={20} />
          </div>
          <div>
            <h1 className="text-lg font-bold">WhatsApp Cloud Sender</h1>
            <p className="text-xs text-slate-500">Official Meta API</p>
          </div>
        </div>
        <nav className="space-y-2">
          {navItems.map((item) => (
            <button
              key={item.id}
              onClick={() => setPage(item.id)}
              className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-semibold transition ${
                page === item.id ? "bg-emerald-600 text-white shadow-sm" : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-900"
              }`}
            >
              <item.icon size={18} />
              {item.label}
            </button>
          ))}
        </nav>
      </aside>

      <main className="lg:pl-72">
        <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/85 px-4 py-3 backdrop-blur dark:border-slate-800 dark:bg-slate-950/85">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-emerald-600">Meta WhatsApp Cloud API</p>
              <h2 className="text-xl font-bold">{navItems.find((item) => item.id === page)?.label}</h2>
            </div>
            <div className="flex items-center gap-2">
              <div className="flex rounded-lg border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-950 lg:hidden">
                {navItems.map((item) => (
                  <button key={item.id} onClick={() => setPage(item.id)} className={`rounded-md p-2 ${page === item.id ? "bg-emerald-600 text-white" : ""}`} title={item.label}>
                    <item.icon size={17} />
                  </button>
                ))}
              </div>
              <Button variant="outline" size="icon" onClick={() => setDark((value) => !value)} title="Toggle theme">
                {dark ? <Sun size={18} /> : <Moon size={18} />}
              </Button>
            </div>
          </div>
        </header>

        <section className="soft-grid mx-auto min-h-[calc(100vh-73px)] max-w-7xl p-4 sm:p-6">
          {page === "config" && <ConfigurationPage />}
          {page === "templates" && <TemplatesPage />}
          {page === "send" && <SenderPage goToConfig={() => setPage("config")} goToTemplates={() => setPage("templates")} />}
        </section>
      </main>
    </div>
  );
}

function ConfigurationPage() {
  const config = useAppStore((state) => state.config);
  const saveConfig = useAppStore((state) => state.saveConfig);
  const testSucceeded = useAppStore((state) => state.testSucceeded);
  const setConfigDraftTested = useAppStore((state) => state.setConfigDraftTested);
  const [showToken, setShowToken] = useState(false);
  const [testPhone, setTestPhone] = useState("");
  const [testTemplate, setTestTemplate] = useState("hello_world");
  const [testResponse, setTestResponse] = useState<unknown>(null);
  const { register, handleSubmit, watch, reset, formState } = useForm<ConfigFormValues>({
    resolver: zodResolver(configSchema),
    defaultValues: config ?? { accessToken: "", phoneNumberId: "", languageCode: "en_US" },
  });
  const configPreview = watch();
  const testRecipient = testPhone.trim() ? recipientForMeta(testPhone) : "919876543210";
  const testTemplateName = testTemplate.trim() || "hello_world";
  const testPayloadPreview = buildTemplateMessagePayload(testRecipient, {
    name: testTemplateName,
    language: { code: configPreview.languageCode || "en_US" },
  });

  useEffect(() => {
    if (config) reset(config);
  }, [config, reset]);

  useEffect(() => {
    const subscription = watch(() => setConfigDraftTested(false));
    return () => subscription.unsubscribe();
  }, [watch, setConfigDraftTested]);

  const testMutation = useMutation({
    mutationFn: async (values: ConfigFormValues) => {
      const number = testPhone.trim();
      if (!isValidPhone(number)) throw new Error("Enter a valid test phone number with country code.");
      if (!testTemplate.trim()) throw new Error("Enter a test template name.");
      return sendTemplateMessage(values, recipientForMeta(number), testTemplate.trim(), values.languageCode);
    },
    onSuccess: (data) => {
      setConfigDraftTested(true);
      setTestResponse(data);
      toast.success("Test message sent successfully.");
      console.info("Meta test response", data);
    },
    onError: (error) => {
      setConfigDraftTested(false);
      setTestResponse((error as { response?: { data?: unknown } }).response?.data ?? { message: friendlyApiError(error) });
      toast.error(friendlyApiError(error));
    },
  });

  const onSave = (values: ConfigFormValues) => {
    saveConfig(values);
    toast.success("Configuration saved to this browser.");
  };

  return (
    <div className="grid gap-5 xl:grid-cols-[1fr_380px]">
      <Card>
        <CardHeader>
          <h3 className="text-lg font-bold">WhatsApp Configuration</h3>
          <p className="text-sm text-slate-500">Configuration is stored locally only after a successful test send.</p>
        </CardHeader>
        <CardContent>
          <form className="grid gap-5" onSubmit={handleSubmit(onSave)}>
            <label className="grid gap-2">
              <span className="text-sm font-semibold">Access Token</span>
              <div className="relative">
                <Input type={showToken ? "text" : "password"} placeholder="EAAG..." {...register("accessToken")} className="pr-12" />
                <button type="button" className="absolute right-3 top-2.5 text-slate-500" onClick={() => setShowToken((value) => !value)} title="Show or hide access token">
                  {showToken ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              {formState.errors.accessToken && <span className="text-xs text-rose-600">{formState.errors.accessToken.message}</span>}
            </label>
            <div className="grid gap-5 md:grid-cols-2">
              <label className="grid gap-2">
                <span className="text-sm font-semibold">Phone Number ID</span>
                <Input placeholder="1234567890" {...register("phoneNumberId")} />
                {formState.errors.phoneNumberId && <span className="text-xs text-rose-600">{formState.errors.phoneNumberId.message}</span>}
              </label>
              <label className="grid gap-2">
                <span className="text-sm font-semibold">Default Language Code</span>
                <Select {...register("languageCode")}>
                  {languages.map((language) => (
                    <option key={language} value={language}>
                      {language}
                    </option>
                  ))}
                </Select>
              </label>
            </div>
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-900 dark:bg-emerald-950/40">
              <div className="mb-4 flex items-center justify-between gap-3">
                <div>
                  <h4 className="font-bold">Test Connection</h4>
                  <p className="text-sm text-slate-600 dark:text-slate-400">Sends one real template message using the Official Meta Cloud API.</p>
                </div>
                {testSucceeded && <Badge className="bg-emerald-600 text-white">Test passed</Badge>}
              </div>
              <div className="grid gap-3 md:grid-cols-[1fr_1fr_auto]">
                <Input placeholder="Test phone number, e.g. 919876543210" value={testPhone} onChange={(event) => setTestPhone(event.target.value)} />
                <Input placeholder="Template name for test" value={testTemplate} onChange={(event) => setTestTemplate(event.target.value)} />
                <Button type="button" disabled={testMutation.isPending} onClick={handleSubmit((values) => testMutation.mutate(values))}>
                  {testMutation.isPending ? <RefreshCcw className="animate-spin" size={16} /> : <Send size={16} />}
                  {testMutation.isPending ? "Sending..." : "Test Message"}
                </Button>
              </div>
              {testSucceeded && <p className="mt-3 text-sm font-semibold text-emerald-700 dark:text-emerald-300">Test message sent successfully.</p>}
              {testMutation.isError && <p className="mt-3 text-sm font-semibold text-rose-600">{friendlyApiError(testMutation.error)}</p>}
              {testResponse ? (
                <pre className="mt-3 max-h-64 overflow-auto rounded-lg bg-slate-950 p-3 text-xs text-slate-100">{prettyJson(testResponse)}</pre>
              ) : null}
            </div>
            <Button type="submit" disabled={!testSucceeded}>
              <Save size={16} />
              Confirm & Save
            </Button>
          </form>
        </CardContent>
      </Card>
      <Card className="self-start">
        <CardHeader>
          <h3 className="font-bold">Configuration Preview</h3>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div>
            <p className="mb-2 text-sm font-semibold">Saved JSON Shape</p>
            <pre className="overflow-auto rounded-lg bg-slate-950 p-4 text-xs text-emerald-200">{prettyJson(config ?? { accessToken: "", phoneNumberId: "", languageCode: "en_US" })}</pre>
          </div>
          <div>
            <p className="mb-2 text-sm font-semibold">Test Request Preview</p>
            <pre className="overflow-auto rounded-lg bg-slate-950 p-4 text-xs text-emerald-200">
              {prettyJson({
                method: "POST",
                endpoint: configPreview.phoneNumberId ? buildMessagesEndpoint(configPreview.phoneNumberId) : "https://graph.facebook.com/v23.0/{phone-number-id}/messages",
                headers: {
                  Authorization: configPreview.accessToken ? "Bearer <hidden>" : "Bearer <missing>",
                  "Content-Type": "application/json",
                },
                body: testPayloadPreview,
              })}
            </pre>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function TemplatesPage() {
  const templates = useAppStore((state) => state.templates);
  const addTemplate = useAppStore((state) => state.addTemplate);
  const deleteTemplate = useAppStore((state) => state.deleteTemplate);
  const setLastUsed = useAppStore((state) => state.setLastUsed);
  const lastUsedLanguage = useAppStore((state) => state.lastUsedLanguage);
  const [query, setQuery] = useState("");
  const { register, handleSubmit, reset, formState } = useForm<TemplateFormValues>({
    resolver: zodResolver(templateSchema),
    defaultValues: { name: "" },
  });
  const filtered = templates.filter((template) => template.name.toLowerCase().includes(query.toLowerCase()));

  const onSubmit = (values: TemplateFormValues) => {
    addTemplate(values.name);
    reset();
    toast.success("Template saved.");
  };

  return (
    <div className="grid gap-5 xl:grid-cols-[400px_1fr]">
      <Card className="self-start">
        <CardHeader>
          <h3 className="text-lg font-bold">Save Template</h3>
          <p className="text-sm text-slate-500">Use Meta-approved template names, such as hello_world.</p>
        </CardHeader>
        <CardContent>
          <form className="grid gap-3" onSubmit={handleSubmit(onSubmit)}>
            <Input placeholder="hello_world" {...register("name")} />
            {formState.errors.name && <span className="text-xs text-rose-600">{formState.errors.name.message}</span>}
            <Button type="submit">
              <Plus size={16} />
              Save Template
            </Button>
          </form>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-lg font-bold">Saved Templates</h3>
            <p className="text-sm text-slate-500">Select a template here to make it the send-page default.</p>
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="absolute left-3 top-2.5 text-slate-400" size={16} />
            <Input className="pl-9" placeholder="Search templates" value={query} onChange={(event) => setQuery(event.target.value)} />
          </div>
        </CardHeader>
        <CardContent>
          {filtered.length === 0 ? (
            <EmptyState title="No templates found" text="Add approved Meta templates to avoid typing names during bulk sends." />
          ) : (
            <div className="overflow-hidden rounded-lg border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-100 text-xs uppercase text-slate-500 dark:bg-slate-900">
                  <tr>
                    <th className="p-3">Template Name</th>
                    <th className="p-3">Created Date</th>
                    <th className="p-3 text-right">Delete</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((template) => (
                    <tr key={template.id} className="border-t border-slate-100 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-900/60">
                      <td className="p-3">
                        <button onClick={() => setLastUsed(template.name, lastUsedLanguage)} className="font-semibold text-emerald-700 hover:underline dark:text-emerald-300">
                          {template.name}
                        </button>
                      </td>
                      <td className="p-3 text-slate-500">{formatDate(template.createdAt)}</td>
                      <td className="p-3 text-right">
                        <Button variant="ghost" size="icon" onClick={() => confirm("Delete this template?") && deleteTemplate(template.id)} title="Delete template">
                          <Trash2 size={16} />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function SenderPage({ goToConfig, goToTemplates }: { goToConfig: () => void; goToTemplates: () => void }) {
  const config = useAppStore((state) => state.config);
  const templates = useAppStore((state) => state.templates);
  const rows = useAppStore((state) => state.rows);
  const addBlankRow = useAppStore((state) => state.addBlankRow);
  const addNumbers = useAppStore((state) => state.addNumbers);
  const updateRow = useAppStore((state) => state.updateRow);
  const deleteRows = useAppStore((state) => state.deleteRows);
  const clearRows = useAppStore((state) => state.clearRows);
  const selectAll = useAppStore((state) => state.selectAll);
  const resetFailedToPending = useAppStore((state) => state.resetFailedToPending);
  const lastUsedTemplate = useAppStore((state) => state.lastUsedTemplate);
  const lastUsedLanguage = useAppStore((state) => state.lastUsedLanguage);
  const setLastUsed = useAppStore((state) => state.setLastUsed);
  const [template, setTemplate] = useState(lastUsedTemplate);
  const [language, setLanguage] = useState(lastUsedLanguage || config?.languageCode || "en_US");
  const [search, setSearch] = useState("");
  const [pageSize, setPageSize] = useState(500);
  const [pageIndex, setPageIndex] = useState(0);
  const [sending, setSending] = useState(false);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [headerMediaType, setHeaderMediaType] = useState<HeaderMediaType>(() => {
    const saved = localStorage.getItem("whatsapp-header-media-type") ?? localStorage.getItem("whatsapp-header-image-source");
    if (saved === "image" || saved === "document" || saved === "video") return saved;
    if (saved === "link" || saved === "id") return "image";
    return "none";
  });
  const [headerMediaSource, setHeaderMediaSource] = useState<TemplateMediaHeader["sourceType"]>(() => {
    const saved = localStorage.getItem("whatsapp-header-media-source") ?? localStorage.getItem("whatsapp-header-image-source");
    return saved === "id" ? "id" : "link";
  });
  const [headerMediaValue, setHeaderMediaValue] = useState(() => localStorage.getItem("whatsapp-header-media-value") ?? localStorage.getItem("whatsapp-header-image-value") ?? "");
  const [headerDocumentFilename, setHeaderDocumentFilename] = useState(() => localStorage.getItem("whatsapp-header-document-filename") ?? "");
  const [dynamicFields, setDynamicFields] = useState<DynamicField[]>(() => {
    const saved = localStorage.getItem("whatsapp-dynamic-fields");
    return saved ? (JSON.parse(saved) as DynamicField[]) : [];
  });
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!template && lastUsedTemplate) setTemplate(lastUsedTemplate);
  }, [lastUsedTemplate, template]);

  useEffect(() => {
    if (config?.languageCode && !lastUsedLanguage) setLanguage(config.languageCode);
  }, [config?.languageCode, lastUsedLanguage]);

  useEffect(() => {
    setLastUsed(template, language);
  }, [template, language, setLastUsed]);

  useEffect(() => {
    localStorage.setItem("whatsapp-dynamic-fields", JSON.stringify(dynamicFields));
  }, [dynamicFields]);

  useEffect(() => {
    localStorage.setItem("whatsapp-header-media-type", headerMediaType);
    localStorage.setItem("whatsapp-header-media-source", headerMediaSource);
    localStorage.setItem("whatsapp-header-media-value", headerMediaValue);
    localStorage.setItem("whatsapp-header-document-filename", headerDocumentFilename);
  }, [headerDocumentFilename, headerMediaSource, headerMediaType, headerMediaValue]);

  const filteredRows = useMemo(() => rows.filter((row) => row.phone.includes(search) || row.status.toLowerCase().includes(search.toLowerCase())), [rows, search]);
  const pagedRows = useMemo(() => filteredRows.slice(pageIndex * pageSize, pageIndex * pageSize + pageSize), [filteredRows, pageIndex, pageSize]);
  const totalPages = Math.max(Math.ceil(filteredRows.length / pageSize), 1);
  const stats = useMemo(() => {
    const total = rows.length;
    const success = rows.filter((row) => row.status === "Success").length;
    const failed = rows.filter((row) => row.status === "Failed").length;
    const sendingCount = rows.filter((row) => row.status === "Sending").length;
    const pending = rows.filter((row) => row.status === "Pending").length;
    const completed = success + failed;
    return { total, success, failed, pending, sendingCount, completed, successRate: total ? Math.round((success / total) * 100) : 0 };
  }, [rows]);
  const mediaHeader = useMemo<TemplateMediaHeader | undefined>(() => {
    const value = cleanMediaValue(headerMediaValue);
    if (headerMediaType === "none" || !value) return undefined;
    return { mediaType: headerMediaType, sourceType: headerMediaSource, value, filename: headerDocumentFilename };
  }, [headerDocumentFilename, headerMediaSource, headerMediaType, headerMediaValue]);
  const isHelloWorldTemplate = template.trim() === "hello_world";
  const effectiveMediaHeader = isHelloWorldTemplate ? undefined : mediaHeader;
  const selectedRows = useMemo(() => rows.filter((row) => row.selected), [rows]);

  const validationErrors = [
    !config && "Configuration missing",
    config && !config.accessToken && "Access token missing",
    config && !config.phoneNumberId && "Phone Number ID missing",
    !template && "Choose a template",
    !isHelloWorldTemplate && headerMediaType !== "none" && !cleanMediaValue(headerMediaValue) && "Add the media header value",
    !isHelloWorldTemplate && mediaHeader?.sourceType === "link" && !isHttpUrl(mediaHeader.value) && "Media URL must start with http:// or https://",
    rows.length === 0 && "Add at least one phone number",
    rows.length > 0 && selectedRows.length === 0 && "Select at least one number",
    selectedRows.some((row) => !isValidPhone(row.phone)) && "Fix invalid selected phone numbers",
    !isHelloWorldTemplate && dynamicFields.some((field) => selectedRows.some((row) => !dynamicValue(row, field).trim())) && "Fill all selected dynamic field values",
    !navigator.onLine && "Internet unavailable",
  ].filter(Boolean) as string[];
  const canSend = validationErrors.length === 0 && !sending;

  const addDynamicField = (label = `Field ${dynamicFields.length + 1}`) => {
    setDynamicFields((fields) => {
      if (fields.some((field) => field.label.toLowerCase() === label.toLowerCase())) return fields;
      return [...fields, { id: crypto.randomUUID(), label, defaultValue: "" }];
    });
  };

  const bodyParametersForRow = (row: NumberRow) => (isHelloWorldTemplate ? [] : dynamicFields.map((field) => dynamicValue(row, field)));

  const handleAddNumbers = useCallback(
    (values: Array<string | { phone: string; variables?: Record<string, string> }>) => {
      const result = addNumbers(values);
      if (result.added) toast.success(`${result.added} number${result.added === 1 ? "" : "s"} added.`);
      if (result.duplicates) toast.info(`${result.duplicates} duplicate${result.duplicates === 1 ? "" : "s"} skipped.`);
      if (result.invalid.length) toast.error(`${result.invalid.length} invalid number${result.invalid.length === 1 ? "" : "s"} skipped.`);
    },
    [addNumbers],
  );

  const handleExcel = async (file: File) => {
    const data = await file.arrayBuffer();
    const workbook = XLSX.read(data);
    const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
    const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: "" });
    const phoneKeys = json.length ? Object.keys(json[0]).filter((key) => /mobile|phone|number/i.test(key)) : [];
    const phoneKey = phoneKeys[0];
    const variableKeys = json.length && phoneKey ? Object.keys(json[0]).filter((key) => key !== phoneKey && String(key).trim()) : [];
    if (variableKeys.length) {
      setDynamicFields((fields) => {
        const existing = new Set(fields.map((field) => field.label.toLowerCase()));
        const imported = variableKeys
          .filter((key) => !existing.has(key.toLowerCase()))
          .map((key) => ({ id: crypto.randomUUID(), label: key, defaultValue: "" }));
        return [...fields, ...imported];
      });
    }
    const importedRows =
      phoneKey && json.length
        ? json.map((row) => ({
            phone: String(row[phoneKey] ?? ""),
            variables: Object.fromEntries(variableKeys.map((key) => [key, String(row[key] ?? "").trim()])),
          }))
        : [];
    const fallback = importedRows.length ? importedRows : XLSX.utils.sheet_to_json<unknown[]>(firstSheet, { header: 1 }).flat().map(String);
    const result = addNumbers(fallback);
    toast.success(`Imported ${result.added}. Duplicates skipped: ${result.duplicates}. Invalid: ${result.invalid.length}.`);
  };

  const sendRows = async (targets: NumberRow[]) => {
    const sendableTargets = targets;
    const runErrors = [
      !config && "Configuration missing",
      config && !config.accessToken && "Access token missing",
      config && !config.phoneNumberId && "Phone Number ID missing",
      !template && "Choose a template",
      !isHelloWorldTemplate && headerMediaType !== "none" && !cleanMediaValue(headerMediaValue) && "Add the media header value",
      !isHelloWorldTemplate && mediaHeader?.sourceType === "link" && !isHttpUrl(mediaHeader.value) && "Media URL must start with http:// or https://",
      sendableTargets.length === 0 && "Select at least one number",
      sendableTargets.some((row) => !isValidPhone(row.phone)) && "Fix invalid selected phone numbers",
      !isHelloWorldTemplate && dynamicFields.some((field) => sendableTargets.some((row) => !dynamicValue(row, field).trim())) && "Fill all selected dynamic field values",
      !navigator.onLine && "Internet unavailable",
    ].filter(Boolean) as string[];

    if (runErrors.length) {
      toast.error(runErrors[0]);
      return;
    }
    if (!config) return;

    setSending(true);
    setStartedAt(Date.now());
    let successCount = 0;
    let failedCount = 0;

    for (const row of sendableTargets) {
      updateRow(row.id, { status: "Sending", response: undefined });
      try {
        const response = await sendTemplateMessage(config, recipientForMeta(row.phone), template, language, bodyParametersForRow(row), effectiveMediaHeader);
        successCount += 1;
        updateRow(row.id, { status: "Success", response, timestamp: new Date().toISOString() });
      } catch (error) {
        failedCount += 1;
        updateRow(row.id, {
          status: "Failed",
          response: { message: friendlyApiError(error), raw: (error as { response?: { data?: unknown } }).response?.data ?? String(error) },
          timestamp: new Date().toISOString(),
        });
      }
    }
    setSending(false);
    if (failedCount) {
      toast.error(`Send run completed. Accepted: ${successCount}. Failed: ${failedCount}.`);
    } else {
      toast.success(`Send run completed. Accepted by Meta: ${successCount}.`);
    }
  };

  const exportRows = (scope: "Success" | "Failed" | "All") => {
    const exportable = rows
      .filter((row) => scope === "All" || row.status === scope)
      .map((row) => ({
        "Phone Number": row.phone,
        Status: row.status,
        Timestamp: row.timestamp ?? "",
        ...Object.fromEntries(dynamicFields.map((field) => [field.label, dynamicValue(row, field)])),
        "Meta Response": prettyJson(row.response),
      }));
    if (!exportable.length) {
      toast.info(`No ${scope.toLowerCase()} rows to export.`);
      return;
    }
    const worksheet = XLSX.utils.json_to_sheet(exportable);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, scope);
    XLSX.writeFile(workbook, `whatsapp-${scope.toLowerCase()}-report.xlsx`);
  };
  return (
    <div className="grid gap-5">
      <section className="grid gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-950 sm:grid-cols-2 xl:grid-cols-5">
        <MetricPill label="Total" value={stats.total} />
        <MetricPill label="Selected" value={selectedRows.length} tone={selectedRows.length ? "emerald" : "amber"} />
        <MetricPill label="Accepted" value={stats.success} tone="emerald" />
        <MetricPill label="Failed" value={stats.failed} tone="rose" />
        <MetricPill label="Rate" value={`${stats.successRate}%`} tone="sky" />
      </section>

      <div className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(300px,360px)]">
        <div className="grid min-w-0 gap-5">
          <Card>
            <CardHeader className="flex flex-col gap-3 border-b-0 pb-2 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex items-center gap-3">
                <div className="grid h-10 w-10 place-items-center rounded-lg bg-emerald-600 text-white">
                  <Send size={18} />
                </div>
                <div>
                  <h3 className="text-lg font-bold">Campaign Setup</h3>
                  <p className="text-sm text-slate-500">{template || "No template selected"} / {language}</p>
                </div>
              </div>
              <Badge className={canSend ? "bg-emerald-600 text-white" : "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300"}>
                {canSend ? "Ready" : "Needs attention"}
              </Badge>
            </CardHeader>
            <CardContent className="grid gap-4">
              {validationErrors.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm font-medium text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                  <AlertTriangle size={16} />
                  {validationErrors.join(" | ")}
                  {!config && (
                    <Button size="sm" variant="outline" onClick={goToConfig}>
                      Configure
                    </Button>
                  )}
                  {!template && (
                    <Button size="sm" variant="outline" onClick={goToTemplates}>
                      Add Template
                    </Button>
                  )}
                </div>
              )}

              <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_160px]">
                <label className="relative">
                  <FieldLabel>Template</FieldLabel>
                  <Select value={template} onChange={(event) => setTemplate(event.target.value)}>
                    <option value="">Choose template</option>
                    {templates.map((item) => (
                      <option key={item.id} value={item.name}>
                        {item.name}
                      </option>
                    ))}
                  </Select>
                  <ChevronDown className="pointer-events-none absolute right-3 top-8 text-slate-400" size={16} />
                </label>
                <label>
                  <FieldLabel>Language</FieldLabel>
                  <Select value={language} onChange={(event) => setLanguage(event.target.value)}>
                    {languages.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </Select>
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button variant="secondary" onClick={addBlankRow} title="Add number">
                  <Plus size={16} />
                  Add Number
                </Button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls"
                  className="hidden"
                  onChange={(event) => event.target.files?.[0] && handleExcel(event.target.files[0])}
                />
                <Button variant="outline" onClick={() => fileInputRef.current?.click()}>
                  <Upload size={16} />
                  Upload Excel
                </Button>
              </div>
            </CardContent>
          </Card>

          {!isHelloWorldTemplate && (
            <Card>
              <CardHeader className="flex items-center gap-3 border-b-0 pb-2">
                <div className="grid h-10 w-10 place-items-center rounded-lg bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300">
                  <ImageIcon size={18} />
                </div>
                <div>
                  <h3 className="text-lg font-bold">Header Media</h3>
                  <p className="text-sm text-slate-500">{headerMediaType === "none" ? "No media" : `${headerMediaType} / ${headerMediaSource}`}</p>
                </div>
              </CardHeader>
              <CardContent className="grid gap-4 md:grid-cols-[150px_130px_minmax(0,1fr)_180px]">
                <label>
                  <FieldLabel>Header</FieldLabel>
                  <Select value={headerMediaType} onChange={(event) => setHeaderMediaType(event.target.value as HeaderMediaType)}>
                    <option value="none">No media</option>
                    <option value="image">Image</option>
                    <option value="document">Document</option>
                    <option value="video">Video</option>
                  </Select>
                </label>
                <label>
                  <FieldLabel>Source</FieldLabel>
                  <Select value={headerMediaSource} disabled={headerMediaType === "none"} onChange={(event) => setHeaderMediaSource(event.target.value as TemplateMediaHeader["sourceType"])}>
                    <option value="link">URL</option>
                    <option value="id">Media ID</option>
                  </Select>
                </label>
                <label>
                  <FieldLabel>{headerMediaSource === "id" ? "Media ID" : "Media URL"}</FieldLabel>
                  <Input
                    value={headerMediaValue}
                    disabled={headerMediaType === "none"}
                    placeholder={headerMediaSource === "id" ? "1234567890" : "https://example.com/file.pdf"}
                    onChange={(event) => setHeaderMediaValue(event.target.value)}
                  />
                </label>
                <label>
                  <FieldLabel>Filename</FieldLabel>
                  <Input
                    value={headerDocumentFilename}
                    disabled={headerMediaType !== "document"}
                    placeholder="brochure.pdf"
                    onChange={(event) => setHeaderDocumentFilename(event.target.value)}
                  />
                </label>
              </CardContent>
            </Card>
          )}

          <DynamicFieldsCard fields={dynamicFields} setFields={setDynamicFields} addField={addDynamicField} disabled={isHelloWorldTemplate} />

          <DropZone onFiles={(files) => files[0] && handleExcel(files[0])} onPasteNumbers={handleAddNumbers} />
        </div>

        <aside className="grid min-w-0 content-start gap-5">
          <Card>
            <CardHeader className="flex items-center gap-3 border-b-0 pb-2">
              <div className="grid h-10 w-10 place-items-center rounded-lg bg-slate-100 text-slate-700 dark:bg-slate-900 dark:text-slate-300">
                <UsersRound size={18} />
              </div>
              <div>
                <h3 className="text-lg font-bold">Send Status</h3>
                <p className="text-sm text-slate-500">{selectedRows.length} selected / {stats.pending + stats.sendingCount} remaining</p>
              </div>
            </CardHeader>
            <CardContent className="grid gap-4">
              <div className="grid grid-cols-2 gap-3">
                <MetricPill label="Selected" value={selectedRows.length} tone={selectedRows.length ? "emerald" : "amber"} />
                <MetricPill label="Pending" value={stats.pending} />
              </div>
              <div>
                <div className="mb-2 flex justify-between text-sm font-semibold">
                  <span>{sending ? "Sending..." : "Progress"}</span>
                  <span>{stats.completed} / {stats.total}</span>
                </div>
                <div className="h-3 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div className="h-full bg-emerald-600 transition-all" style={{ width: `${stats.total ? (stats.completed / stats.total) * 100 : 0}%` }} />
                </div>
              </div>
              <div className="grid gap-2 text-sm text-slate-600 dark:text-slate-400">
                <span>Accepted: {stats.success}</span>
                <span>Failed: {stats.failed}</span>
                <span>ETA: {estimateEta(startedAt, stats.completed, stats.total)}</span>
              </div>
            </CardContent>
          </Card>
        </aside>
      </div>

      <NumbersTable
        rows={pagedRows}
        allRows={rows}
        filteredRows={filteredRows}
        search={search}
        setSearch={(value) => {
          setSearch(value);
          setPageIndex(0);
        }}
        pageIndex={pageIndex}
        setPageIndex={setPageIndex}
        pageSize={pageSize}
        setPageSize={setPageSize}
        totalPages={totalPages}
        addNumbers={handleAddNumbers}
        updateRow={updateRow}
        deleteRows={deleteRows}
        clearRows={clearRows}
        selectAll={selectAll}
        retryFailed={() => {
          const failed = rows.filter((row) => row.status === "Failed");
          resetFailedToPending();
          sendRows(failed);
        }}
        sendSelected={() => sendRows(selectedRows)}
        canSend={canSend}
        exportRows={exportRows}
        sending={sending}
        dynamicFields={dynamicFields}
      />
    </div>
  );
}

function NumbersTable(props: {
  rows: NumberRow[];
  allRows: NumberRow[];
  filteredRows: NumberRow[];
  search: string;
  setSearch: (value: string) => void;
  pageIndex: number;
  setPageIndex: (value: number) => void;
  pageSize: number;
  setPageSize: (value: number) => void;
  totalPages: number;
  addNumbers: (numbers: Array<string | { phone: string; variables?: Record<string, string> }>) => void;
  updateRow: (id: string, patch: Partial<NumberRow>) => void;
  deleteRows: (ids: string[]) => void;
  clearRows: () => void;
  selectAll: (selected: boolean, ids?: string[]) => void;
  retryFailed: () => void;
  sendSelected: () => void;
  canSend: boolean;
  exportRows: (scope: "Success" | "Failed" | "All") => void;
  sending: boolean;
  dynamicFields: DynamicField[];
}) {
  const {
    rows,
    allRows,
    filteredRows,
    search,
    setSearch,
    pageIndex,
    setPageIndex,
    pageSize,
    setPageSize,
    totalPages,
    addNumbers,
    updateRow,
    deleteRows,
    clearRows,
    selectAll,
    retryFailed,
    sendSelected,
    canSend,
    exportRows,
    sending,
    dynamicFields,
  } = props;
  const parentRef = useRef<HTMLDivElement>(null);
  const selectedIds = filteredRows.filter((row) => row.selected).map((row) => row.id);
  const columns = useMemo(
    () => [
      numberRowColumnHelper.display({
        id: "select",
        cell: ({ row }) => (
          <input type="checkbox" checked={row.original.selected} onChange={(event) => updateRow(row.original.id, { selected: event.target.checked })} />
        ),
      }),
      numberRowColumnHelper.accessor("phone", {
        header: "Phone Number",
        cell: ({ row }) => (
          <Input
            value={row.original.phone}
            onPaste={(event) => {
              const text = event.clipboardData.getData("text");
              const parts = splitPhoneInput(text);
              if (parts.length > 1) {
                event.preventDefault();
                deleteRows([row.original.id]);
                addNumbers(parts);
              }
            }}
            onChange={(event) => updateRow(row.original.id, { phone: event.target.value.replace(/\s/g, "") })}
            className={!isValidPhone(row.original.phone) ? "border-rose-400" : ""}
            placeholder="+91XXXXXXXXXX"
          />
        ),
      }),
      numberRowColumnHelper.display({
        id: "variables",
        header: "Dynamic Fields",
        cell: ({ row }) =>
          dynamicFields.length ? (
            <div className="grid gap-1">
              {dynamicFields.slice(0, 3).map((field) => (
                <label key={field.id} className="grid grid-cols-[92px_1fr] items-center gap-2 text-xs">
                  <span className="truncate text-slate-500" title={field.label}>
                    {field.label}
                  </span>
                  <Input
                    value={rowVariables(row.original)[field.label] ?? ""}
                    placeholder={field.defaultValue || `{{${field.label}}}`}
                    onChange={(event) =>
                      updateRow(row.original.id, {
                        variables: { ...rowVariables(row.original), [field.label]: event.target.value },
                      })
                    }
                    className="h-8"
                  />
                </label>
              ))}
              {dynamicFields.length > 3 && <span className="text-xs text-slate-500">+{dynamicFields.length - 3} more fields use defaults/import values</span>}
            </div>
          ) : (
            <span className="text-xs text-slate-500">No variables</span>
          ),
      }),
      numberRowColumnHelper.accessor("status", {
        header: "Status",
        cell: ({ row }) => <Badge className={statusClass(row.original.status)}>{row.original.status === "Failed" ? "Retry" : row.original.status}</Badge>,
      }),
      numberRowColumnHelper.display({
        id: "response",
        header: "Response",
        cell: ({ row }) => <span className="line-clamp-2 text-xs text-slate-500">{prettyJson(row.original.response) || "-"}</span>,
      }),
      numberRowColumnHelper.display({
        id: "delete",
        header: "Delete",
        cell: ({ row }) => (
          <Button variant="ghost" size="icon" onClick={() => deleteRows([row.original.id])} title="Delete number">
            <Trash2 size={16} />
          </Button>
        ),
      }),
    ],
    [addNumbers, deleteRows, dynamicFields, updateRow],
  );
  const table = useReactTable({ data: rows, columns, getCoreRowModel: getCoreRowModel(), getRowId: (row) => row.id });
  const virtualizer = useVirtualizer({
    count: table.getRowModel().rows.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 58,
    overscan: 12,
  });

  return (
    <Card>
      <CardHeader className="grid gap-3 xl:grid-cols-[1fr_auto]">
        <div>
          <h3 className="text-lg font-bold">Numbers Table</h3>
          <p className="text-sm text-slate-500">Virtualized for large lists. Current page shows up to {pageSize.toLocaleString()} rows.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={!canSend} onClick={sendSelected}>
            {sending ? <RefreshCcw className="animate-spin" size={15} /> : <Send size={15} />}
            {sending ? "Sending..." : "Send Selected"}
          </Button>
          <Button variant="outline" size="sm" onClick={() => selectAll(true, filteredRows.map((row) => row.id))}>Select All</Button>
          <Button variant="outline" size="sm" onClick={() => deleteRows(selectedIds)} disabled={!selectedIds.length}>Delete Selected</Button>
          <Button variant="danger" size="sm" onClick={() => confirm("Clear all numbers?") && clearRows()} disabled={!allRows.length}>Clear All</Button>
          <Button variant="secondary" size="sm" onClick={retryFailed} disabled={sending || !allRows.some((row) => row.status === "Failed")}>
            <RefreshCcw size={15} />
            Retry Failed
          </Button>
        </div>
      </CardHeader>
      <CardContent className="grid gap-4">
        <div className="grid gap-3 md:grid-cols-[1fr_auto_auto_auto_auto]">
          <div className="relative">
            <Search className="absolute left-3 top-2.5 text-slate-400" size={16} />
            <Input className="pl-9" placeholder="Search by number or status" value={search} onChange={(event) => setSearch(event.target.value)} />
          </div>
          <Button variant="outline" onClick={() => exportRows("Success")}><Download size={16} /> Export Success</Button>
          <Button variant="outline" onClick={() => exportRows("Failed")}><Download size={16} /> Export Failed</Button>
          <Button variant="outline" onClick={() => exportRows("All")}><Download size={16} /> Export All</Button>
          <Select value={String(pageSize)} onChange={(event) => setPageSize(Number(event.target.value))}>
            {[100, 500, 1000, 2500].map((size) => <option key={size} value={size}>{size} rows</option>)}
          </Select>
        </div>

        {allRows.length === 0 ? (
          <EmptyState title="No numbers yet" text="Add numbers manually, paste a column, or drag an Excel file into the upload area." />
        ) : (
          <div className="overflow-hidden rounded-lg border border-slate-200 dark:border-slate-800">
            <div className="grid min-w-[980px] grid-cols-[48px_1fr_1.5fr_120px_1.2fr_80px] bg-slate-100 text-xs font-bold uppercase text-slate-500 dark:bg-slate-900">
              {table.getHeaderGroups()[0].headers.map((header) => (
                <div key={header.id} className="p-3">
                  {flexRender(header.column.columnDef.header, header.getContext())}
                </div>
              ))}
            </div>
            <div ref={parentRef} className="h-[560px] overflow-auto">
              <div style={{ height: `${virtualizer.getTotalSize()}px`, position: "relative" }}>
                {virtualizer.getVirtualItems().map((virtualRow) => {
                  const row = table.getRowModel().rows[virtualRow.index];
                  return (
                    <div
                      key={row.id}
                    className="grid min-w-[980px] grid-cols-[48px_1fr_1.5fr_120px_1.2fr_80px] items-center border-t border-slate-100 bg-white text-sm dark:border-slate-800 dark:bg-slate-950"
                      style={{ position: "absolute", top: 0, left: 0, width: "100%", minHeight: `${virtualRow.size}px`, transform: `translateY(${virtualRow.start}px)` }}
                    >
                      {row.getVisibleCells().map((cell) => (
                        <div key={cell.id} className="min-w-0 p-2">
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <span className="text-slate-500">
            Showing {rows.length} of {filteredRows.length} filtered rows
          </span>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" disabled={pageIndex === 0} onClick={() => setPageIndex(Math.max(pageIndex - 1, 0))}>Previous</Button>
            <span>Page {pageIndex + 1} / {totalPages}</span>
            <Button variant="outline" size="sm" disabled={pageIndex + 1 >= totalPages} onClick={() => setPageIndex(Math.min(pageIndex + 1, totalPages - 1))}>Next</Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function DynamicFieldsCard({
  fields,
  setFields,
  addField,
  disabled = false,
}: {
  fields: DynamicField[];
  setFields: React.Dispatch<React.SetStateAction<DynamicField[]>>;
  addField: () => void;
  disabled?: boolean;
}) {
  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 border-b-0 pb-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-lg font-bold">Template Variables</h3>
          <p className="text-sm text-slate-500">{disabled ? "Inactive for hello_world" : `${fields.length} body field${fields.length === 1 ? "" : "s"}`}</p>
        </div>
        <Button variant="secondary" onClick={() => addField()} disabled={disabled}>
          <Plus size={16} />
          Add Field
        </Button>
      </CardHeader>
      <CardContent className="grid gap-3">
        {disabled && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm font-medium text-slate-600 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-300">
            `hello_world` uses a fixed Meta sample template.
          </div>
        )}
        <div className="grid gap-3">
          {fields.length === 0 ? (
            <EmptyState title="No variables" text="Excel columns besides the phone number appear here as template variables." />
          ) : (
            fields.map((field, index) => (
              <div key={field.id} className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-900/40 md:grid-cols-[90px_1fr_1fr_auto]">
                <Badge className="bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-200">{`{{${index + 1}}}`}</Badge>
                <label className="grid gap-1">
                  <FieldLabel>Field Name</FieldLabel>
                  <Input
                    value={field.label}
                    disabled={disabled}
                    placeholder="Punch Time"
                    onChange={(event) =>
                      setFields((current) =>
                        current.map((item) => (item.id === field.id ? { ...item, label: event.target.value } : item)),
                      )
                    }
                  />
                </label>
                <label className="grid gap-1">
                  <FieldLabel>Default Value</FieldLabel>
                  <Input
                    value={field.defaultValue}
                    disabled={disabled}
                    placeholder="5:30 PM"
                    onChange={(event) =>
                      setFields((current) =>
                        current.map((item) => (item.id === field.id ? { ...item, defaultValue: event.target.value } : item)),
                      )
                    }
                  />
                </label>
                <Button variant="ghost" size="icon" onClick={() => setFields((current) => current.filter((item) => item.id !== field.id))} disabled={disabled} title="Delete field">
                  <Trash2 size={16} />
                </Button>
              </div>
            ))
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function DropZone({ onFiles, onPasteNumbers }: { onFiles: (files: File[]) => void; onPasteNumbers: (numbers: string[]) => void }) {
  const [dragging, setDragging] = useState(false);
  return (
    <div
      tabIndex={0}
      onDragOver={(event) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        onFiles(Array.from(event.dataTransfer.files).filter((file) => /\.(xlsx|xls)$/i.test(file.name)));
      }}
      onPaste={(event) => {
        const numbers = splitPhoneInput(event.clipboardData.getData("text"));
        if (numbers.length) onPasteNumbers(numbers);
      }}
      className={`grid min-h-28 place-items-center rounded-lg border border-dashed p-6 text-center transition ${
        dragging ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/30" : "border-slate-300 bg-white dark:border-slate-800 dark:bg-slate-950"
      }`}
    >
      <div>
        <FileSpreadsheet className="mx-auto mb-2 text-emerald-600" />
        <p className="font-semibold">Drag & drop Excel here, or paste copied phone-number columns</p>
        <p className="text-sm text-slate-500">Supports newline, comma, semicolon, and tab separated numbers.</p>
      </div>
    </div>
  );
}

function EmptyState({ title, text }: { title: string; text: string }) {
  return (
    <div className="grid min-h-52 place-items-center rounded-lg border border-dashed border-slate-300 bg-slate-50 p-8 text-center dark:border-slate-800 dark:bg-slate-900/40">
      <div>
        <div className="mx-auto mb-3 grid h-11 w-11 place-items-center rounded-lg bg-slate-200 dark:bg-slate-800">
          <Check size={20} />
        </div>
        <h4 className="font-bold">{title}</h4>
        <p className="mt-1 max-w-md text-sm text-slate-500">{text}</p>
      </div>
    </div>
  );
}

export default App;
