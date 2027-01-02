import { z } from "zod";

export const NON_INDIAN_PHONE_MESSAGE =
  "Only Indian mobile numbers (+91) are supported. Non-Indian numbers cannot receive an OTP.";

export const INVALID_INDIAN_PHONE_MESSAGE =
  "Enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.";

export interface PhoneNormalizationResult {
  ok: true;
  e164: string; // "+919876543210"
  national: string; // "9876543210"
}

export interface PhoneNormalizationError {
  ok: false;
  code: "NON_INDIAN_NUMBER" | "INVALID_NUMBER";
  message: string;
}

/**
 * Validates and normalizes an Indian mobile number to E.164 (`+91XXXXXXXXXX`).
 * Explicitly rejects non-Indian international prefixes with a clear error message.
 */
export function normalizeIndianPhone(
  raw: string
): PhoneNormalizationResult | PhoneNormalizationError {
  const trimmed = raw.trim();
  if (!trimmed) {
    return {
      ok: false,
      code: "INVALID_NUMBER",
      message: INVALID_INDIAN_PHONE_MESSAGE,
    };
  }

  // Strip common formatting separators (spaces, hyphens, parentheses, dots).
  const compact = trimmed.replace(/[\s\-().]/g, "");

  // Reject any unexpected non-digit characters (other than a single leading "+").
  if (!/^\+?\d+$/.test(compact)) {
    return {
      ok: false,
      code: "INVALID_NUMBER",
      message: INVALID_INDIAN_PHONE_MESSAGE,
    };
  }

  // Explicit international prefix with "+"
  if (compact.startsWith("+")) {
    if (!compact.startsWith("+91")) {
      return {
        ok: false,
        code: "NON_INDIAN_NUMBER",
        message: NON_INDIAN_PHONE_MESSAGE,
      };
    }
    const national = compact.slice(3);
    if (!/^[6-9]\d{9}$/.test(national)) {
      return {
        ok: false,
        code: "INVALID_NUMBER",
        message: INVALID_INDIAN_PHONE_MESSAGE,
      };
    }
    return { ok: true, e164: `+91${national}`, national };
  }

  // International prefix using "00"
  if (compact.startsWith("00")) {
    if (!compact.startsWith("0091")) {
      return {
        ok: false,
        code: "NON_INDIAN_NUMBER",
        message: NON_INDIAN_PHONE_MESSAGE,
      };
    }
    const national = compact.slice(4);
    if (!/^[6-9]\d{9}$/.test(national)) {
      return {
        ok: false,
        code: "INVALID_NUMBER",
        message: INVALID_INDIAN_PHONE_MESSAGE,
      };
    }
    return { ok: true, e164: `+91${national}`, national };
  }

  // 12-digit format starting with 91
  if (compact.length === 12) {
    if (!compact.startsWith("91")) {
      return {
        ok: false,
        code: "NON_INDIAN_NUMBER",
        message: NON_INDIAN_PHONE_MESSAGE,
      };
    }
    const national = compact.slice(2);
    if (!/^[6-9]\d{9}$/.test(national)) {
      return {
        ok: false,
        code: "INVALID_NUMBER",
        message: INVALID_INDIAN_PHONE_MESSAGE,
      };
    }
    return { ok: true, e164: `+91${national}`, national };
  }

  // Standard 10-digit Indian mobile number
  if (compact.length === 10) {
    if (!/^[6-9]\d{9}$/.test(compact)) {
      return {
        ok: false,
        code: "INVALID_NUMBER",
        message: INVALID_INDIAN_PHONE_MESSAGE,
      };
    }
    return { ok: true, e164: `+91${compact}`, national: compact };
  }

  // Longer than 10 digits without 91 prefix is almost certainly non-Indian.
  if (compact.length > 10 && !compact.startsWith("91")) {
    return {
      ok: false,
      code: "NON_INDIAN_NUMBER",
      message: NON_INDIAN_PHONE_MESSAGE,
    };
  }

  return {
    ok: false,
    code: "INVALID_NUMBER",
    message: INVALID_INDIAN_PHONE_MESSAGE,
  };
}

export const sendOtpRequestSchema = z.object({
  phone: z.string().trim().min(1, "Phone number is required.").max(32),
});

export const verifyOtpRequestSchema = z.object({
  challengeId: z.string().trim().min(16, "Invalid OTP session.").max(128),
  otp: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Enter the 6-digit verification code."),
});
