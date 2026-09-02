export type WhatsAppConfig = {
  accessToken: string;
  phoneNumberId: string;
  languageCode: string;
};

export type TemplateMediaHeader = {
  mediaType: "image" | "document" | "video";
  sourceType: "link" | "id";
  value: string;
  filename?: string;
};

export type SavedTemplate = {
  id: string;
  name: string;
  createdAt: string;
};

export type RowStatus = "Pending" | "Sending" | "Success" | "Failed";

export type NumberRow = {
  id: string;
  phone: string;
  variables: Record<string, string>;
  selected: boolean;
  status: RowStatus;
  response?: unknown;
  timestamp?: string;
};

export type DynamicField = {
  id: string;
  label: string;
  defaultValue: string;
};

export type ImportSummary = {
  totalImported: number;
  duplicatesSkipped: number;
  invalidNumbers: string[];
};
