import { z } from "zod";

export const configSchema = z.object({
  accessToken: z.string().trim().min(10, "Access token is required"),
  phoneNumberId: z.string().trim().min(5, "Phone Number ID is required"),
  languageCode: z.string().trim().min(2, "Choose a language"),
});

export const templateSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Template name is required")
    .regex(/^[a-z0-9_]+$/, "Use lowercase letters, numbers, and underscores"),
});

export type ConfigFormValues = z.infer<typeof configSchema>;
export type TemplateFormValues = z.infer<typeof templateSchema>;
