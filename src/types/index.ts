export interface School {
  id: string;
  name: string;
  slug: string;
  board: "CBSE" | "GSEB" | "ICSE" | "Other";
  medium: "English" | "Gujarati" | "Hindi";
  location: {
    city: string;
    area?: string;
    pincode?: string;
    lat?: number;
    lng?: number;
  };
  address: string;
  udiseCode?: string;
  cbseAffiliationNo?: string;
  status: "draft" | "published" | "archived";
  claimStatus: "unclaimed" | "claimed" | "verified";
  frcNotApplicable?: boolean;
  frcNotApplicableReason?: string;
  infrastructure: {
    campusAreaSqm?: number;
    totalTeachers?: number;
    facilities: string[];
    toiletsBoys?: number;
    toiletsGirls?: number;
    toiletsCWSN?: number;
    disclosureUrl?: string;
    udiseUrl?: string;
  };
  labels: {
    frcVerified: boolean;
    udiseVerified: boolean;
    cbseDisclosureVerified: boolean;
  };
  seo?: {
    title?: string;
    description?: string;
    ogImage?: string;
  };
  createdAt?: string | null;
  updatedAt?: string | null;
  createdBy?: string;
  updatedBy?: string;
}

export interface StandardFee {
  id: string;                  // canonical slug: 'jr-kg', 'class-1', 'class-11-science'
  name: string;                // display: 'Jr. KG', 'Class 1', 'Class 11 (Science)'
  baseStandard: string;        // 'Jr. KG' | 'Class 1' | 'Class 11'  — for grouping
  stream: string | null;       // extracted from name if CSV embeds it
  order: number;               // sort order in table
  fees: (number | null)[];     // length must equal schedule.years.length
}

export interface FeeSchedule {
  id: string;
  schoolId: string;

  // Identity of this schedule — the composite key
  board: "CBSE" | "GSEB" | "ICSE" | "Other";
  medium: "English" | "Gujarati" | "Hindi" | "Other";
  stream: string | null;       // null for schools without streams; 'General' | 'Science' | 'Commerce' | 'Arts' | custom

  // Shape is per-schedule, not per-school
  years: string[];             // canonical 'YYYY-YY' strings, oldest first, contiguous
  standards: StandardFee[];    // each with its own fees[] aligned to years[]

  source: {
    type:
      | "FRC"
      | "SchoolSubmitted"
      | "ParentReportedVerified"
      | "ParentReportedUnverified";
    url?: string;
    retrievedAt: string;
  };

  /** Draft duplicates are hidden from the public page until identity is changed. */
  status?: "published" | "draft";
  duplicatedFromId?: string;
  notes: string[];             // Footnotes
  dismissedFootnoteSuggestions?: string[]; // Fingerprints of dismissed auto-suggestions
  createdAt: string;
  updatedAt: string;
}

export interface CompletenessCheck {
  id: "fee_or_exemption" | "infrastructure" | "slug";
  label: string;
  detail: string;
  passed: boolean;
}

export interface SchoolCompleteness {
  canPublish: boolean;
  percentage: number;
  checks: CompletenessCheck[];
  missingGateItems: string[];
}

export interface AdminSchoolSummary extends School {
  feeScheduleCount: number;
  completeness: SchoolCompleteness;
}

export interface SchoolClaimDocumentMeta {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  storedInline?: boolean;
}

export interface SchoolClaim {
  id: string;
  referenceId: string;
  schoolId: string;
  schoolName: string;
  schoolSlug: string;
  claimantName: string;
  role: string;
  email: string;
  emailDomain: string;
  schoolKnownDomain: string | null;
  domainMatch: boolean;
  requiresManualReview: boolean;
  document: SchoolClaimDocumentMeta | null;
  status: "pending" | "approved" | "rejected";
  rejectionReason?: string | null;
  reviewedBy?: string | null;
  reviewedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}