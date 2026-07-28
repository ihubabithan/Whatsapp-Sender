import axios from "axios";
import type { WhatsAppConfig } from "../types/app";

const GRAPH_VERSION = "v23.0";

export async function sendTemplateMessage(config: WhatsAppConfig, to: string, templateName: string, languageCode: string, bodyParameters: string[] = []) {
  const populatedParameters = bodyParameters.map((value) => value.trim()).filter(Boolean);
  const templatePayload = {
    name: templateName,
    language: {
      code: languageCode,
    },
    ...(populatedParameters.length
      ? {
          components: [
            {
              type: "body",
              parameters: populatedParameters.map((value) => ({
                type: "text",
                text: value,
              })),
            },
          ],
        }
      : {}),
  };

  const response = await axios.post(
    `https://graph.facebook.com/${GRAPH_VERSION}/${config.phoneNumberId}/messages`,
    {
      messaging_product: "whatsapp",
      to,
      type: "template",
      template: templatePayload,
    },
    {
      headers: {
        Authorization: `Bearer ${config.accessToken}`,
        "Content-Type": "application/json",
      },
      timeout: 30000,
    },
  );

  return response.data;
}
