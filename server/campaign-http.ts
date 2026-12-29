import type { IncomingMessage, ServerResponse } from "node:http";
import { CAMPAIGN_HTTP_BODY_LIMIT, interpretCampaign, type CampaignInterpretOptions } from "./campaign-service.js";
import { answerJsonPost, clientIp } from "./json-endpoint.js";

type CampaignHttpOptions = Pick<CampaignInterpretOptions, "interpret" | "resolveStage">;

/** Dev QA is reachable only from the machine running the server. */
export function isLoopbackAddress(address: string | undefined): boolean {
  if (!address) return false;
  const normalized = address.toLowerCase();
  if (normalized === "::1" || normalized === "0:0:0:0:0:0:0:1") return true;
  const ipv4 = normalized.startsWith("::ffff:") ? normalized.slice(7) : normalized;
  const octets = ipv4.split(".");
  return octets.length === 4
    && octets[0] === "127"
    && octets.every((octet) => /^\d{1,3}$/u.test(octet) && Number(octet) <= 255);
}

export function handleCampaignInterpret(req: IncomingMessage, res: ServerResponse, options: CampaignHttpOptions = {}): Promise<void> {
  return answerJsonPost(req, res, CAMPAIGN_HTTP_BODY_LIMIT, (body, signal) =>
    interpretCampaign(body, clientIp(req), { ...options, signal }));
}
