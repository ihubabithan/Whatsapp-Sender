import axios from "axios";
import type { TemplateMediaHeader, WhatsAppConfig } from "../types/app";

const GRAPH_VERSION = "v23.0";

function buildHeaderParameter(header: TemplateMediaHeader) {
  const value = header.value.trim();
  const media = {
    ...(header.sourceType === "id" ? { id: value } : { link: value }),
    ...(header.mediaType === "document" && header.filename?.trim() ? { filename: header.filename.trim() } : {}),
  };

  return {
    type: header.mediaType,
    [header.mediaType]: media,
  };
}

export async function sendTemplateMessage(
  config: WhatsAppConfig,
  to: string,
  templateName: string,
  languageCode: string,
  bodyParameters: string[] = [],
  mediaHeader?: TemplateMediaHeader,
) {
  const sanitizedConfig = {
    accessToken: config.accessToken.trim(),
    phoneNumberId: config.phoneNumberId.trim(),
  };
  const sanitizedTemplateName = templateName.trim();
  const sanitizedLanguageCode = languageCode.trim();
  const populatedParameters = bodyParameters.map((value) => value.trim()).filter(Boolean);
  const components = [
    ...(mediaHeader?.value.trim()
      ? [
          {
            type: "header",
            parameters: [buildHeaderParameter(mediaHeader)],
          },
        ]
      : []),
    ...(populatedParameters.length
      ? [
          {
            type: "body",
            parameters: populatedParameters.map((value) => ({
              type: "text",
              text: value,
            })),
          },
        ]
      : []),
  ];
  const templatePayload = {
    name: sanitizedTemplateName,
    language: {
      code: sanitizedLanguageCode,
    },
    ...(components.length ? { components } : {}),
  };
  const payload = buildTemplateMessagePayload(to, templatePayload);

  const response = await axios.post(
    buildMessagesEndpoint(sanitizedConfig.phoneNumberId),
    payload,
    {
      headers: {
        Authorization: `Bearer ${sanitizedConfig.accessToken}`,
        "Content-Type": "application/json",
      },
      timeout: 30000,
    },
  );

  return response.data;
}

export function buildMessagesEndpoint(phoneNumberId: string) {
  return `https://graph.facebook.com/${GRAPH_VERSION}/${phoneNumberId.trim()}/messages`;
}

export function buildTemplateMessagePayload(to: string, template: unknown) {
  return {
    messaging_product: "whatsapp",
    to,
    type: "template",
    template,
  };
}
