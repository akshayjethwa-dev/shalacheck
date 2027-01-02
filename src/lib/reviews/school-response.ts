import { z } from "zod";
import {
  detectPII,
  detectSpamLink,
  maskMildProfanity,
} from "@/lib/reviews/moderation";
import type { SchoolResponderRole } from "@/types";

export const SCHOOL_RESPONDER_ROLES: ReadonlyArray<SchoolResponderRole> = [
  "Principal",
  "Trustee",
  "Administrator",
  "Authorized Representative",
] as const;

const SEVERE_PROFANITY_RE =
  /\b(?:fuck\w*|motherfuck\w*|bastard\w*|bitch\w*|asshole\w*|cunt\w*|dickhead\w*|madarchod\w*|bhenchod\w*|bhosd\w*|chutiya\w*|randi|harami\w*|gandu\w*)\b/i;

const REVIEWER_IDENTITY_RE =
  /\b(?:rev_[a-z0-9]{4,}|parent\s+of\s+[A-Z][a-z]+|mother\s+of\s+[A-Z][a-z]+|father\s+of\s+[A-Z][a-z]+|ward\s+[A-Z][a-z]+|roll\s*(?:no|number)\.?\s*\d{1,6}|admission\s*(?:no|number)\.?\s*\d{2,10})\b/;

export const schoolResponseSchema = z.object({
  response: z
    .string()
    .trim()
    .min(20, "School response must be at least 20 characters.")
    .max(1500, "School response must be 1,500 characters or fewer."),
  responderRole: z.enum(
    ["Principal", "Trustee", "Administrator", "Authorized Representative"],
    { message: "Select a responder role." }
  ),
});

export const schoolFlagTicketSchema = z.object({
  reasonCategory: z.enum(
    [
      "PII",
      "slur",
      "spam",
      "unsupported_allegation",
      "off_topic",
      "suspected_fraud",
    ],
    { message: "Select a reason category." }
  ),
  details: z
    .string()
    .trim()
    .min(10, "Provide brief context (at least 10 characters).")
    .max(1000, "Details must be 1,000 characters or fewer."),
  reporterRole: z
    .enum(["Principal", "Trustee", "Administrator", "Staff", "Parent", "Other"])
    .default("Administrator"),
});

export interface SchoolResponseModerationResult {
  allowed: boolean;
  error?: string;
  sanitizedText: string;
  maskedProfanity: boolean;
  flags: string[];
}

/**
 * Moderates a school right-of-reply response before publishing.
 * Blocks PII, reviewer identity leaks, spam links, and severe profanity.
 * Masks mild profanity cleanly.
 */
export function validateSchoolResponseText(
  rawText: string,
  reviewerAuthorUid?: string
): SchoolResponseModerationResult {
  const text = rawText.trim();
  const flags: string[] = [];

  if (text.length < 20) {
    return {
      allowed: false,
      error: "School response must be at least 20 characters.",
      sanitizedText: text,
      maskedProfanity: false,
      flags,
    };
  }

  // Block any attempt to expose reviewer identity or ID
  if (
    REVIEWER_IDENTITY_RE.test(text) ||
    (reviewerAuthorUid &&
      reviewerAuthorUid.length >= 6 &&
      text.toLowerCase().includes(reviewerAuthorUid.toLowerCase()))
  ) {
    return {
      allowed: false,
      error:
        "School responses cannot reveal or reference a reviewer’s identity, student name, roll number, or account ID.",
      sanitizedText: text,
      maskedProfanity: false,
      flags: ["Blocked: possible reviewer identity disclosure"],
    };
  }

  // Block PII (email, phone, Aadhaar-like, named staff)
  const pii = detectPII(text);
  if (pii.length > 0) {
    return {
      allowed: false,
      error: `Remove personal information before posting (${pii.join(", ")}).`,
      sanitizedText: text,
      maskedProfanity: false,
      flags: pii.map((p) => `Blocked PII: ${p}`),
    };
  }

  // Block spam links
  if (detectSpamLink(text)) {
    return {
      allowed: false,
      error: "External or promotional links are not allowed in school responses.",
      sanitizedText: text,
      maskedProfanity: false,
      flags: ["Blocked: external link"],
    };
  }

  // Block severe profanity / slurs
  if (SEVERE_PROFANITY_RE.test(text)) {
    return {
      allowed: false,
      error: "Abusive language or slurs are not allowed in school responses.",
      sanitizedText: text,
      maskedProfanity: false,
      flags: ["Blocked: severe profanity"],
    };
  }

  // Mask mild profanity
  const masked = maskMildProfanity(text);
  if (masked.masked) {
    flags.push("Mild profanity masked");
  }

  return {
    allowed: true,
    sanitizedText: masked.text,
    maskedProfanity: masked.masked,
    flags,
  };
}
