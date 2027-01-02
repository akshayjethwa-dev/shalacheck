import "server-only";
import { OTP_DELIVERY_FAILURE_MESSAGE } from "@/lib/reviewer/constants";

export interface SmsDeliveryResult {
  ok: boolean;
  provider?: "twilio" | "msg91" | "webhook";
  error?: string;
}

function isSafeWebhookUrl(rawUrl: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") return false;

  const host = parsed.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "::1" ||
    host === "169.254.169.254" ||
    host.endsWith(".local") ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
  ) {
    return false;
  }
  return true;
}

async function sendViaTwilio(
  e164Phone: string,
  otp: string
): Promise<SmsDeliveryResult> {
  const sid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const token = process.env.TWILIO_AUTH_TOKEN?.trim();
  const from = process.env.TWILIO_FROM_NUMBER?.trim();
  if (!sid || !token || !from) {
    return { ok: false, error: OTP_DELIVERY_FAILURE_MESSAGE };
  }

  const endpoint = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(
    sid
  )}/Messages.json`;
  const auth = Buffer.from(`${sid}:${token}`).toString("base64");
  const body = new URLSearchParams({
    To: e164Phone,
    From: from,
    Body: `Your ShalaCheck verification code is ${otp}. It expires in 5 minutes. Do not share this code.`,
  });

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body,
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });

  if (!res.ok) {
    return { ok: false, error: OTP_DELIVERY_FAILURE_MESSAGE };
  }

  return { ok: true, provider: "twilio" };
}

async function sendViaMsg91(
  e164Phone: string,
  otp: string
): Promise<SmsDeliveryResult> {
  const authKey = process.env.MSG91_AUTH_KEY?.trim();
  const templateId = process.env.MSG91_TEMPLATE_ID?.trim();
  if (!authKey || !templateId) {
    return { ok: false, error: OTP_DELIVERY_FAILURE_MESSAGE };
  }

  // MSG91 expects digits without "+" (e.g. "919876543210")
  const mobile = e164Phone.replace(/^\+/, "");
  const res = await fetch("https://control.msg91.com/api/v5/otp", {
    method: "POST",
    headers: {
      authkey: authKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      template_id: templateId,
      mobile,
      otp,
      otp_expiry: 5,
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });

  if (!res.ok) {
    return { ok: false, error: OTP_DELIVERY_FAILURE_MESSAGE };
  }

  return { ok: true, provider: "msg91" };
}

async function sendViaWebhook(
  e164Phone: string,
  otp: string
): Promise<SmsDeliveryResult> {
  const webhookUrl = process.env.OTP_SMS_WEBHOOK_URL?.trim();
  if (!webhookUrl || !isSafeWebhookUrl(webhookUrl)) {
    return { ok: false, error: OTP_DELIVERY_FAILURE_MESSAGE };
  }

  const secret = process.env.OTP_SMS_WEBHOOK_SECRET?.trim();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (secret) {
    headers.Authorization = `Bearer ${secret}`;
  }

  const res = await fetch(webhookUrl, {
    method: "POST",
    headers,
    body: JSON.stringify({
      to: e164Phone,
      otp,
      expiresInSeconds: 300,
    }),
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(8000),
  });

  if (!res.ok) {
    return { ok: false, error: OTP_DELIVERY_FAILURE_MESSAGE };
  }

  return { ok: true, provider: "webhook" };
}

/**
 * Single-attempt SMS OTP delivery adapter. Never retries in a loop and never
 * logs the recipient phone number or OTP code.
 */
export async function sendOtpSms(
  e164Phone: string,
  otp: string
): Promise<SmsDeliveryResult> {
  try {
    if (
      process.env.TWILIO_ACCOUNT_SID?.trim() &&
      process.env.TWILIO_AUTH_TOKEN?.trim() &&
      process.env.TWILIO_FROM_NUMBER?.trim()
    ) {
      return await sendViaTwilio(e164Phone, otp);
    }

    if (
      process.env.MSG91_AUTH_KEY?.trim() &&
      process.env.MSG91_TEMPLATE_ID?.trim()
    ) {
      return await sendViaMsg91(e164Phone, otp);
    }

    if (process.env.OTP_SMS_WEBHOOK_URL?.trim()) {
      return await sendViaWebhook(e164Phone, otp);
    }

    return { ok: false, error: OTP_DELIVERY_FAILURE_MESSAGE };
  } catch {
    return { ok: false, error: OTP_DELIVERY_FAILURE_MESSAGE };
  }
}
