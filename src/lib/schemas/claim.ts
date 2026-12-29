import { z } from "zod";
import type { School } from "@/types";

export const CLAIM_ROLE_OPTIONS = [
  "Principal",
  "Managing Trustee",
  "Administrator",
  "Accountant / Bursar",
  "Authorized Representative",
  "Other",
] as const;

export const MAX_CLAIM_DOCUMENT_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_INLINE_FIRESTORE_ATTACHMENT_BYTES = 650 * 1024; // 650 KB safe under 1 MB doc cap

export const ALLOWED_CLAIM_DOCUMENT_TYPES = [
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
] as const;

const ALLOWED_EXTENSIONS = new Set([".pdf", ".png", ".jpg", ".jpeg", ".webp"]);

/**
 * Shared public, government, or free-email hostnames that must never be
 * treated as a school's own official domain.
 */
const GENERIC_OR_PORTAL_DOMAINS = new Set([
  "gmail.com",
  "googlemail.com",
  "yahoo.com",
  "yahoo.in",
  "outlook.com",
  "hotmail.com",
  "live.com",
  "icloud.com",
  "proton.me",
  "protonmail.com",
  "rediffmail.com",
  "drive.google.com",
  "docs.google.com",
  "dropbox.com",
  "onedrive.live.com",
  "udiseplus.gov.in",
  "cbse.gov.in",
  "cbseschool.org",
  "saras.cbse.gov.in",
  "gseb.org",
  "gsebeservice.com",
  "cisce.org",
  "frcguru.in",
  "gujarat.gov.in",
  "nic.in",
  "gov.in",
]);

function normalizeHost(hostname: string): string {
  return hostname.trim().toLowerCase().replace(/^www\./, "");
}

function getBaseDomain(host: string): string {
  const clean = normalizeHost(host);
  const parts = clean.split(".").filter(Boolean);
  if (parts.length <= 2) return clean;
  // Handle common Indian/UK two-label public suffixes (e.g. .ac.in, .edu.in, .co.in, .org.in)
  const lastTwo = parts.slice(-2).join(".");
  if (
    /^(ac|edu|co|org|net|res|gov|nic)\.in$/.test(lastTwo) ||
    /^(co|org|ac)\.uk$/.test(lastTwo)
  ) {
    return parts.slice(-3).join(".");
  }
  return parts.slice(-2).join(".");
}

export function extractEmailDomain(email: string): string {
  const idx = email.lastIndexOf("@");
  if (idx === -1) return "";
  return normalizeHost(email.slice(idx + 1));
}

export function extractSchoolKnownDomain(
  school: Pick<School, "infrastructure">
): string | null {
  const candidates = [
    school.infrastructure.disclosureUrl,
    school.infrastructure.udiseUrl,
  ];

  for (const raw of candidates) {
    if (!raw || !raw.trim()) continue;
    try {
      const parsed = new URL(raw.trim());
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") continue;
      const host = normalizeHost(parsed.hostname);
      if (!host || !host.includes(".")) continue;
      const base = getBaseDomain(host);
      if (
        GENERIC_OR_PORTAL_DOMAINS.has(host) ||
        GENERIC_OR_PORTAL_DOMAINS.has(base)
      ) {
        continue;
      }
      return base;
    } catch {
      continue;
    }
  }

  return null;
}

export function doesEmailMatchSchoolDomain(
  email: string,
  schoolKnownDomain: string | null
): boolean {
  if (!schoolKnownDomain) return false;
  const emailDomain = extractEmailDomain(email);
  if (!emailDomain) return false;
  const target = normalizeHost(schoolKnownDomain);
  return emailDomain === target || emailDomain.endsWith(`.${target}`);
}

export function sanitizeClaimFileName(fileName: string): string {
  const base = fileName.split(/[\\/]/).pop() ?? "document";
  const cleaned = base
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .replace(/_{2,}/g, "_")
    .slice(0, 120);
  return cleaned || "document";
}

export function validateClaimDocumentMeta(
  fileName: string,
  mimeType: string,
  sizeBytes: number
): string | null {
  if (sizeBytes <= 0) {
    return "Uploaded document appears to be empty.";
  }
  if (sizeBytes > MAX_CLAIM_DOCUMENT_BYTES) {
    return "Verification document must be 5 MB or smaller.";
  }
  const extIndex = fileName.lastIndexOf(".");
  const ext = extIndex >= 0 ? fileName.slice(extIndex).toLowerCase() : "";
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    return "Upload a PDF, PNG, JPG, or WebP document.";
  }
  if (
    !ALLOWED_CLAIM_DOCUMENT_TYPES.includes(
      mimeType as (typeof ALLOWED_CLAIM_DOCUMENT_TYPES)[number]
    )
  ) {
    return "Unsupported document type. Upload a PDF, PNG, JPG, or WebP file.";
  }
  return null;
}

export const claimSubmissionSchema = z.object({
  schoolSlug: z
    .string()
    .trim()
    .min(1, "School identifier is required")
    .max(160),
  claimantName: z
    .string()
    .trim()
    .min(2, "Enter your full name")
    .max(120, "Name must be 120 characters or fewer"),
  role: z.enum(CLAIM_ROLE_OPTIONS),
  email: z
    .string()
    .trim()
    .email("Enter a valid official school email address")
    .max(180),
  recaptchaToken: z.string().trim().max(4000).optional(),
});

export const rejectClaimSchema = z.object({
  claimId: z.string().trim().min(1, "Claim ID is required").max(120),
  reason: z
    .string()
    .trim()
    .min(10, "Provide a clear rejection reason (at least 10 characters).")
    .max(1000, "Rejection reason must be 1000 characters or fewer."),
});

export const approveClaimSchema = z.object({
  claimId: z.string().trim().min(1, "Claim ID is required").max(120),
});
