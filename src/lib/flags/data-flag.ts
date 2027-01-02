import { z } from "zod";

export const FLAG_DAILY_RATE_LIMIT = 5;
export const FLAG_DAILY_WINDOW_MS = 24 * 60 * 60 * 1000;
export const MAX_FLAG_EVIDENCE_BYTES = 450 * 1024; // 450 KB (safe for inline Firestore evidence doc)

export const ALLOWED_FLAG_EVIDENCE_TYPES = [
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
] as const;

export type DataFlagStatus = "open" | "resolved" | "dismissed";

export interface DataFlagEvidenceMeta {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}

export interface DataFlagRecord {
  id: string;
  schoolId: string;
  schoolSlug: string;
  schoolName?: string;
  section: string;
  blockRef?: string | null;
  message: string;
  contact?: string | null;
  contactEmail?: string | null;
  evidence: DataFlagEvidenceMeta | null;
  status: DataFlagStatus;
  resolutionNote?: string | null;
  resolvedBy?: string | null;
  resolvedAt?: string | null;
  createdAt: string;
}

export function normalizeFlagStatus(raw: unknown): DataFlagStatus {
  if (raw === "resolved") return "resolved";
  if (raw === "dismissed") return "dismissed";
  return "open"; // maps both "open" and legacy "pending"
}

export const dataFlagSubmissionSchema = z.object({
  section: z.enum([
    "overview",
    "fees",
    "facts",
    "parent-experience",
    "compare",
  ]),
  blockRef: z.string().trim().max(160).optional().or(z.literal("")),
  message: z
    .string()
    .trim()
    .min(10, "Please share at least 10 characters explaining what is wrong.")
    .max(1500, "Please keep your message under 1,500 characters."),
  contact: z
    .string()
    .trim()
    .max(120, "Contact info must be 120 characters or fewer.")
    .optional()
    .or(z.literal("")),
  contactEmail: z
    .string()
    .trim()
    .email("Enter a valid email address or leave this blank.")
    .optional()
    .or(z.literal("")),
});
