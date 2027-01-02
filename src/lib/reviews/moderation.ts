import { z } from "zod";
import type {
  ReviewerReviewRatings,
  ReviewRejectionReasonCategory,
} from "@/types";

export const REJECTION_REASON_CATEGORIES: ReadonlyArray<{
  value: ReviewRejectionReasonCategory;
  label: string;
  description: string;
}> = [
  {
    value: "PII",
    label: "PII",
    description:
      "Contains phone numbers, emails, student names, addresses, or private identifiers.",
  },
  {
    value: "slur",
    label: "Slur",
    description: "Contains slurs, hate speech, or abusive profanity.",
  },
  {
    value: "spam",
    label: "Spam",
    description: "Promotional links, ads, repetitive text, or bot submission.",
  },
  {
    value: "unsupported_allegation",
    label: "Unsupported allegation",
    description:
      "Makes serious legal or criminal claims without verifiable evidence.",
  },
  {
    value: "off_topic",
    label: "Off-topic",
    description:
      "Not about this school’s teaching, safety, infrastructure, or experience.",
  },
  {
    value: "suspected_fraud",
    label: "Suspected fraud",
    description:
      "Indicators of coordinated fake reviews, impersonation, or paid astroturfing.",
  },
] as const;

export const REJECTION_REASON_LABELS: Record<
  ReviewRejectionReasonCategory,
  string
> = Object.fromEntries(
  REJECTION_REASON_CATEGORIES.map((c) => [c.value, c.label])
) as Record<ReviewRejectionReasonCategory, string>;

export const ROLE_LABELS: Record<
  "parent" | "student" | "alumni" | "teacher",
  string
> = {
  parent: "Parent",
  student: "Student",
  alumni: "Alumni",
  teacher: "Teacher",
};

export const CLASS_BAND_LABELS: Record<
  "pre_primary" | "primary" | "middle" | "secondary" | "sr_secondary",
  string
> = {
  pre_primary: "Pre-primary",
  primary: "Primary",
  middle: "Middle",
  secondary: "Secondary",
  sr_secondary: "Sr. Secondary",
};

export const LANGUAGE_LABELS: Record<"en" | "gu" | "hi", string> = {
  en: "English",
  gu: "Gujarati",
  hi: "Hindi",
};

// --- PII Patterns (context-aware to avoid false positives on years/fees) ---
const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/;

// Matches Indian mobile numbers (with optional +91/0091/91/0 prefix) and STD landlines (e.g. 02692-234567).
// Never matches 4-digit years like "2024", academic ranges like "2024-25", or fee strings like "₹50,000".
const INDIAN_MOBILE_RE =
  /(?:(?:\+|00)?91[\s.-]?|0)?(?<![\d₹,])([6-9]\d{4}[\s.-]?\d{5}|[6-9]\d{2}[\s.-]\d{3}[\s.-]\d{4})(?![\d,])\b/;
const INDIAN_LANDLINE_RE = /(?<!\d)0\d{2,4}[\s.-]\d{6,8}(?!\d)/;
const PHONE_CONTEXT_RE =
  /\b(?:call|phone|mob(?:ile)?|whatsapp|contact|ph|tel|cell|num(?:ber)?)\b[\s:.-]*(?:\+?\d[\d\s()-]{6,14}\d)/i;

// Aadhaar-like: 4-4-4 grouped digits or 12 contiguous digits with Aadhaar/UID context.
const AADHAAR_GROUPED_RE = /(?<!\d)\d{4}[\s-]\d{4}[\s-]\d{4}(?!\d)/;
const AADHAAR_CONTEXT_RE =
  /\b(?:aadhaar|aadhar|uidai|uid)\b[\s:#=.-]*\d{12}(?!\d)/i;

// Named staff: "Mr./Mrs./Ms./Teacher + Capitalised Name" (case-sensitive on the name).
// Note: period is optional only on honorifics, never on "Teacher", so "Great teacher. Very helpful" won't match.
const NON_PERSON_AFTER_TEACHER = new Set([
  "Is",
  "Are",
  "Was",
  "Were",
  "Has",
  "Have",
  "Had",
  "Can",
  "Could",
  "Will",
  "Would",
  "Should",
  "May",
  "Must",
  "Quality",
  "Attention",
  "Staff",
  "Ratio",
  "Training",
  "Support",
  "Turnover",
  "Experience",
  "And",
  "But",
  "Or",
  "The",
  "This",
  "That",
  "In",
  "On",
  "At",
  "For",
  "To",
  "From",
  "With",
  "Very",
  "Really",
  "Always",
  "Never",
  "Here",
  "There",
  "Good",
  "Great",
  "Bad",
  "Best",
  "Worst",
  "Not",
  "Also",
  "Who",
  "Which",
]);

const STAFF_NAME_RE =
  /\b(?:(?:Mr|Mrs|Ms|Miss|Dr|Prof)\.?|Teacher)[ \t]+([A-Z][a-z]{1,24})(?:[ \t]+([A-Z][a-z]{1,24}))?\b/g;

// --- Spam Link Patterns ---
const FULL_URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>]{3,}/i;
const SHORT_OR_BARE_LINK_RE =
  /\b(?:bit\.ly|tinyurl\.com|goo\.gl|t\.me|wa\.me|rb\.gy|shorturl\.at)\/[^\s<>]+|\b[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.(?:com|in|org|net|co\.in|io|xyz|info|biz|me|ly|app|shop|site|online|click)(?:\/[^\s<>]*)?\b/i;

const SPAM_PHRASE_RE =
  /\b(whatsapp\s*me|call\s*now|click\s*here|guaranteed\s*admission|promo\s*code|discount\s*offer)\b/i;

// --- Profanity Filter (tiered: severe -> reject, mild -> mask + hold) ---
const SEVERE_PROFANITY_RE =
  /\b(?:fuck\w*|motherfuck\w*|bastard\w*|bitch\w*|asshole\w*|cunt\w*|dickhead\w*|madarchod\w*|bhenchod\w*|bhosd\w*|chutiya\w*|randi|harami\w*|gandu\w*)\b/i;

const MILD_PROFANITY_RE =
  /\b(?:damn|crap|crappy|hell|bloody|idiot|idiotic|moron|stupid|bullshit|pissed|wtf|sucks|sucked|dumb|jerk|loser)\b/gi;

// --- Allegation Keywords (NEVER auto-publish; manual review required) ---
const ALLEGATION_KEYWORD_RULES: ReadonlyArray<{
  keyword: string;
  regex: RegExp;
}> = [
  { keyword: "molest", regex: /\bmolest\w*\b/i },
  { keyword: "hit", regex: /\b(?:hit|hits|hitting)\b/i },
  { keyword: "abuse", regex: /\babus(?:e|ed|es|ing|ive)\b/i },
  { keyword: "fraud", regex: /\bfraud\w*\b/i },
  { keyword: "cheating", regex: /\bcheat(?:s|ed|ing|er|ers)?\b/i },
  { keyword: "harassment", regex: /\bharass\w*\b/i },
];

export type PreModerationDecision = "manual_review" | "reject";

export interface PreModerationResult {
  /**
   * Outcome of automated pre-moderation.
   * Reviews are NEVER auto-published; safe reviews go to normal "pending"
   * moderation, flagged/PII/allegation/mild-profanity reviews are held with
   * `requiresManualReview: true`, and spam links or severe profanity are
   * auto-rejected so the reviewer can edit and resubmit.
   */
  decision: PreModerationDecision;
  status: "pending" | "rejected";
  canAutoPublish: false;
  requiresManualReview: boolean;
  flagged: boolean;
  automatedFlags: string[];
  piiDetected: string[];
  allegationKeywords: string[];
  hasAllegationKeywords: boolean;
  hasSpamLink: boolean;
  profanitySeverity: "none" | "mild" | "severe";
  maskedProfanity: boolean;
  sanitizedWorksWell: string;
  sanitizedCouldBeBetter: string;
  rejectionReasonCategory?: ReviewRejectionReasonCategory;
  rejectionNote?: string;
}

function maskProfaneWord(word: string): string {
  if (word.length <= 2) return "*".repeat(word.length);
  return `${word[0]}${"*".repeat(word.length - 2)}${word[word.length - 1]}`;
}

export function maskMildProfanity(text: string): {
  text: string;
  masked: boolean;
} {
  let masked = false;
  const next = text.replace(MILD_PROFANITY_RE, (match) => {
    masked = true;
    return maskProfaneWord(match);
  });
  return { text: next, masked };
}

export function detectNamedStaffPII(text: string): string[] {
  const hits = new Set<string>();
  const re = new RegExp(STAFF_NAME_RE.source, "g");
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    const full = match[0];
    const firstWord = match[1] ?? "";
    const isTeacherPrefix = /^Teacher\b/.test(full);
    if (isTeacherPrefix && NON_PERSON_AFTER_TEACHER.has(firstWord)) {
      continue;
    }
    hits.add(full);
  }
  return Array.from(hits);
}

export function detectPII(text: string): string[] {
  const found: string[] = [];
  if (!text.trim()) return found;

  if (EMAIL_RE.test(text)) {
    found.push("email address");
  }
  if (
    INDIAN_MOBILE_RE.test(text) ||
    INDIAN_LANDLINE_RE.test(text) ||
    PHONE_CONTEXT_RE.test(text)
  ) {
    found.push("phone number");
  }
  if (AADHAAR_GROUPED_RE.test(text) || AADHAAR_CONTEXT_RE.test(text)) {
    found.push("Aadhaar-like number");
  }
  if (detectNamedStaffPII(text).length > 0) {
    found.push("named staff member");
  }
  return found;
}

export function detectAllegationKeywords(text: string): string[] {
  if (!text.trim()) return [];
  const hits: string[] = [];
  for (const rule of ALLEGATION_KEYWORD_RULES) {
    if (rule.regex.test(text)) {
      hits.push(rule.keyword);
    }
  }
  return hits;
}

export function detectSpamLink(text: string): boolean {
  if (!text.trim()) return false;
  if (FULL_URL_RE.test(text)) return true;
  // Strip email addresses before checking bare domains so an email triggers PII (hold), not spam-link reject.
  const withoutEmails = text.replace(
    new RegExp(EMAIL_RE.source, "g"),
    " "
  );
  return SHORT_OR_BARE_LINK_RE.test(withoutEmails);
}

/**
 * Runs deterministic automated pre-moderation rules on review text and ratings.
 * - PII (email, phone, Aadhaar-like, named staff) -> hold for manual review.
 * - Mild profanity -> mask in text & hold for manual review.
 * - Severe profanity / slurs -> reject (`slur`).
 * - Spam links -> reject (`spam`).
 * - Allegation keywords (molest, hit, abuse, fraud, cheating, harassment) ->
 *   NEVER auto-publish; always require human review.
 * - Legitimate years (e.g. "2024"), fees, and class numbers never trigger PII.
 */
export function evaluatePreModeration(input: {
  worksWell: string;
  couldBeBetter: string;
  ratings: ReviewerReviewRatings;
  editedAfterSchoolResponse?: boolean;
  resubmittedAfterRejection?: boolean;
}): PreModerationResult {
  const combined = `${input.worksWell} ${input.couldBeBetter}`.trim();
  const flags = new Set<string>();

  // 1. PII detection (hold for manual review)
  const piiDetected = detectPII(combined);
  for (const kind of piiDetected) {
    flags.add(`Possible PII: ${kind}`);
  }

  // 2. Allegation keywords (NEVER auto-publish; manual review required)
  const allegationKeywords = detectAllegationKeywords(combined);
  const hasAllegationKeywords = allegationKeywords.length > 0;
  if (hasAllegationKeywords) {
    flags.add(
      `Allegation keyword — manual review required (${allegationKeywords.join(", ")})`
    );
  }

  // 3. Spam links & promotional phrases
  const hasSpamLink = detectSpamLink(combined);
  if (hasSpamLink) {
    flags.add("Spam link detected — auto-rejected");
  }
  if (combined.length > 0 && SPAM_PHRASE_RE.test(combined)) {
    flags.add("Spam risk: promotional phrase");
  }

  // 4. Profanity filter (severe -> reject, mild -> mask + hold)
  let profanitySeverity: "none" | "mild" | "severe" = "none";
  let sanitizedWorksWell = input.worksWell;
  let sanitizedCouldBeBetter = input.couldBeBetter;
  let maskedProfanity = false;

  if (SEVERE_PROFANITY_RE.test(combined)) {
    profanitySeverity = "severe";
    flags.add("Language filter: severe profanity/slur — auto-rejected");
  } else {
    const ww = maskMildProfanity(input.worksWell);
    const cb = maskMildProfanity(input.couldBeBetter);
    if (ww.masked || cb.masked) {
      profanitySeverity = "mild";
      maskedProfanity = true;
      sanitizedWorksWell = ww.text;
      sanitizedCouldBeBetter = cb.text;
      flags.add("Language filter: mild profanity masked");
    }
  }

  // 5. Additional quality/pattern flags
  if (combined.length > 0) {
    const letters = combined.replace(/[^A-Za-z]/g, "");
    if (letters.length >= 25) {
      const upper = letters.replace(/[^A-Z]/g, "").length;
      if (upper / letters.length > 0.75) {
        flags.add("Spam risk: excessive uppercase");
      }
    }
  }

  const values = Object.values(input.ratings).filter(
    (v): v is number => typeof v === "number" && v >= 1 && v <= 5
  );
  if (values.length >= 4) {
    const allOne = values.every((v) => v === 1);
    const allFive = values.every((v) => v === 5);
    if ((allOne || allFive) && combined.length < 30) {
      flags.add("Pattern alert: extreme ratings without detail");
    }
  }

  if (input.editedAfterSchoolResponse) {
    flags.add("Edited after school response");
  }
  if (input.resubmittedAfterRejection) {
    flags.add("Resubmitted after rejection");
  }

  // Rejection decision (spam link or severe profanity)
  let decision: PreModerationDecision = "manual_review";
  let rejectionReasonCategory: ReviewRejectionReasonCategory | undefined;
  let rejectionNote: string | undefined;

  if (hasSpamLink) {
    decision = "reject";
    rejectionReasonCategory = "spam";
    rejectionNote =
      "Automated check: external or promotional links are not allowed in reviews. Remove links, then edit and resubmit.";
  } else if (profanitySeverity === "severe") {
    decision = "reject";
    rejectionReasonCategory = "slur";
    rejectionNote =
      "Automated check: abusive language or slurs are not allowed in reviews. Please revise your wording and resubmit.";
  }

  const automatedFlags = Array.from(flags);
  const requiresManualReview =
    decision === "manual_review" &&
    (piiDetected.length > 0 ||
      hasAllegationKeywords ||
      maskedProfanity ||
      automatedFlags.length > 0);

  return {
    decision,
    status: decision === "reject" ? "rejected" : "pending",
    canAutoPublish: false,
    requiresManualReview,
    flagged: automatedFlags.length > 0,
    automatedFlags,
    piiDetected,
    allegationKeywords,
    hasAllegationKeywords,
    hasSpamLink,
    profanitySeverity,
    maskedProfanity,
    sanitizedWorksWell,
    sanitizedCouldBeBetter,
    ...(rejectionReasonCategory ? { rejectionReasonCategory } : {}),
    ...(rejectionNote ? { rejectionNote } : {}),
  };
}

/**
 * Computes deterministic automated moderation flags from review text and ratings.
 * Merges with any flags already stored on the Firestore document.
 */
export function computeAutomatedReviewFlags(input: {
  worksWell: string;
  couldBeBetter: string;
  ratings: ReviewerReviewRatings;
  editedAfterSchoolResponse?: boolean;
  resubmittedAfterRejection?: boolean;
  storedFlags?: string[];
}): string[] {
  const evaluated = evaluatePreModeration({
    worksWell: input.worksWell,
    couldBeBetter: input.couldBeBetter,
    ratings: input.ratings,
    editedAfterSchoolResponse: input.editedAfterSchoolResponse,
    resubmittedAfterRejection: input.resubmittedAfterRejection,
  });
  const flags = new Set<string>(input.storedFlags ?? []);
  for (const f of evaluated.automatedFlags) {
    flags.add(f);
  }
  return Array.from(flags);
}

export function summarizeRatings(ratings: ReviewerReviewRatings): {
  avg: number | null;
  count: number;
} {
  const values = Object.values(ratings).filter(
    (v): v is number => typeof v === "number" && v >= 1 && v <= 5
  );
  if (values.length === 0) return { avg: null, count: 0 };
  const sum = values.reduce((acc, v) => acc + v, 0);
  return {
    avg: Math.round((sum / values.length) * 10) / 10,
    count: values.length,
  };
}

export const publishReviewSchema = z.object({
  reviewId: z.string().trim().min(1, "Review ID is required.").max(200),
});

export const rejectReviewSchema = z.object({
  reviewId: z.string().trim().min(1, "Review ID is required.").max(200),
  reasonCategory: z.enum(
    [
      "PII",
      "slur",
      "spam",
      "unsupported_allegation",
      "off_topic",
      "suspected_fraud",
    ],
    { message: "Select a rejection reason category." }
  ),
  note: z
    .string()
    .trim()
    .max(500, "Moderator note must be 500 characters or fewer.")
    .optional(),
});

export const requestClarificationSchema = z.object({
  reviewId: z.string().trim().min(1, "Review ID is required.").max(200),
  note: z
    .string()
    .trim()
    .min(10, "Enter a clear clarification request (at least 10 characters).")
    .max(500, "Clarification request must be 500 characters or fewer."),
});
