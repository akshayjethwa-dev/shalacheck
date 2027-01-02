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

export interface FactCompleteness {
  percentage: number; // 0-100 across key fields
  filledCount: number;
  totalCount: number;
  filledFields: string[];
  missingFields: string[];
  academicYear?: string;
  source?: FactSource;
  isLow: boolean; // true when percentage < 40
}

export interface AdminSchoolSummary extends School {
  feeScheduleCount: number;
  completeness: SchoolCompleteness;
  factCompleteness: FactCompleteness;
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

export type FactSource = "UDISE+" | "CBSE_DISCLOSURE" | "SCHOOL_SUBMITTED";

export interface SchoolFactsFields {
  // Staffing
  enrolmentTotal?: number;
  teachersTotal?: number;
  ptr?: number; // computed from enrolment/teachers, stored for query
  teachersTrainedPct?: number;
  teachersPostGradPct?: number;
  // Infrastructure
  campusAreaSqm?: number;
  classrooms?: number;
  labs?: number;
  library?: boolean;
  playground?: boolean;
  computers?: number;
  internet?: boolean;
  // Safety
  toiletsBoys?: number;
  toiletsGirls?: number;
  toiletsCWSN?: number;
  drinkingWater?: boolean;
  electricity?: boolean;
  boundaryWall?: boolean;
  ramps?: boolean;
  cctv?: boolean;
  fireSafety?: boolean;
  // Accessibility & inclusion
  cwsnFacilities?: boolean;
  // Activities
  activities?: string[]; // sports, music, dance, gym, swimming, indoor_games, health_checkup
  // Outcomes
  class10PassPct?: number;
  class12PassPct?: number;
  // Identity
  establishedYear?: number;
  coed?: "coed" | "boys" | "girls";
}

export type SchoolFactFieldKey = keyof SchoolFactsFields;
export type NotApplicableFieldKey = SchoolFactFieldKey | "hostel" | "transport";

export interface PreservedAlternateValue<
  T = SchoolFactsFields[SchoolFactFieldKey],
> {
  source: FactSource;
  value: T;
  sourceUrl?: string;
  retrievedAt?: string;
}

export interface CbseBoardResultYear {
  year: string; // e.g. "2024-25" or "2025"
  class10PassPct?: number;
  class12PassPct?: number;
}

export interface CbseDisclosureDetails {
  inspectionVideoUrl?: string;
  teacherSectionRatio?: number;
  /** Aggregate teacher counts by category — never individual teacher names. */
  teacherCountsByCategory?: {
    pgt?: number;
    tgt?: number;
    prt?: number;
    ntt?: number;
  };
  /** Up to last 3 years of Class 10 and Class 12 board pass percentages. */
  boardResultsHistory?: CbseBoardResultYear[];
  feeStructureNote?: string;
}

export interface SchoolFacts {
  schoolId: string;
  academicYear: string; // e.g. "2025-26"
  source: FactSource;
  sourceUrl?: string;
  retrievedAt: string; // ISO date
  lastVerifiedAt?: string; // ISO date when admin last verified
  fields: SchoolFactsFields;
  fieldSources?: Partial<Record<SchoolFactFieldKey, FactSource>>;
  fieldSourceUrls?: Partial<Record<SchoolFactFieldKey, string>>;
  preservedAlternates?: Partial<
    Record<SchoolFactFieldKey, PreservedAlternateValue[]>
  >;
  notApplicable?: Partial<Record<NotApplicableFieldKey, boolean>>;
  cbseDisclosure?: CbseDisclosureDetails;
  stalenessStatus?: "fresh" | "stale" | "outdated";
  stalenessLabel?: string | null;
  stalenessCheckedAt?: string;
  ptrFlagged?: boolean;
  ptrFlagReason?: string;
  /** Approval workflow for SCHOOL_SUBMITTED facts; legacy docs without it remain visible. */
  approvalStatus?: "pending" | "approved" | "rejected";
  evidenceMeta?: {
    fileName: string;
    mimeType: string;
    sizeBytes: number;
  };
  submittedBy?: string;
  submittedNote?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  rejectionNote?: string;
  version?: number;
  updatedAt: string;
}

export interface SchoolFactsRecord extends SchoolFacts {
  id: string; // `${schoolId}_${academicYear}_${source}`
}

export interface SchoolFactsVersionSnapshot {
  version: number;
  savedAt: string;
  savedBy?: string;
  snapshot: SchoolFacts;
}

export interface FactFieldDiff {
  key: string;
  label: string;
  serverValue: string;
  localValue: string;
}

export interface StoredOfficialScoreComponent {
  id:
    | "teachers_staffing"
    | "infrastructure_safety"
    | "learning_resources"
    | "accessibility_inclusion";
  title: string;
  weight: number;
  points: number | null;
  normalizedPct: number | null;
  presentCount: number;
  requiredCount: number;
  missingFields: string[];
  insufficient: boolean;
}

export interface RatingDistribution {
  1: number;
  2: number;
  3: number;
  4: number;
  5: number;
}

export interface BayesianDimensionAggregate {
  /** Bayesian adjusted average: (sum + m * prior) / (n + m), rounded to 2 decimals. */
  average: number;
  /** Unadjusted arithmetic mean: sum / n, rounded to 2 decimals. */
  rawAverage: number;
  sum: number;
  n: number;
  distribution: RatingDistribution;
}

export interface StoredParentScoreAggregate {
  reviewCount: number;
  olderReviewCount?: number;
  eligible?: boolean;
  /** Bayesian shrunk headline average (1–5) when reviewCount >= 5; null otherwise. */
  averageRating: number | null;
  /** 0–100 equivalent of averageRating when reviewCount >= 5; null otherwise. */
  score: number | null;
  wouldRecommendPct: number | null;
  /** Bayesian average per dimension (convenience map). */
  dimensionAverages: Partial<Record<keyof ReviewerReviewRatings, number>>;
  /** Full per-dimension Bayesian stats: average, rawAverage, sum, n, and 1–5 distribution. */
  dimensions?: Partial<
    Record<keyof ReviewerReviewRatings, BayesianDimensionAggregate>
  >;
  priorWeightM?: number;
  priorMean?: number;
  computedAt: string;
}

export interface StoredSchoolScoreDoc {
  schoolId: string;
  official: {
    status: "scored" | "insufficient_data" | "no_official_facts";
    score: number | null;
    components: StoredOfficialScoreComponent[];
    missingFields: string[];
    insufficientComponents: string[];
    academicYear?: string;
    source?: "UDISE+" | "CBSE_DISCLOSURE";
    retrievedAt?: string;
    lastVerifiedAt?: string;
    sourceUrl?: string;
    computedAt: string;
    displayLabel: string;
  };
  /** Parent-only verified reviews (role === "parent"). */
  parent?: StoredParentScoreAggregate;
  /** Student, alumni, and teacher verified reviews (excluded from Parent Score). */
  community?: StoredParentScoreAggregate;
  methodologyVersion: string;
}

export interface ReviewerSessionSummary {
  authenticated: boolean;
  reviewerId?: string;
  verifiedAt?: string;
  expiresAt?: string;
}

export interface ReviewerReviewRatings {
  teachingQuality?: number;
  teacherAttention?: number;
  safety?: number;
  infrastructure?: number;
  administration?: number;
  valueForMoney?: number;
  activities?: number;
  transport?: number;
}

export type TransportMode =
  | "school_bus"
  | "private_vehicle"
  | "walk"
  | "public_transport"
  | "other";

export type HomeworkLoad = "light" | "moderate" | "heavy";

export type TeacherChangesLevel = "none" | "occasional" | "frequent";

export type ReviewSubmissionKind = "review" | "fee_report";

export interface OperationalExperience {
  commuteMinutes?: number;
  transportMode?: TransportMode;
  homeworkLoad?: HomeworkLoad;
  teacherChanges?: TeacherChangesLevel;
  campusSecurity?: number;
  washroomCleanliness?: number;
}

export interface ReviewerReviewSubmission {
  id: string;
  schoolId: string;
  schoolSlug: string;
  schoolName: string;
  authorUid: string;
  reviewerId: string;
  submitterPhoneHash: string;
  role: "parent" | "student" | "alumni" | "teacher";
  childClassBand:
    | "pre_primary"
    | "primary"
    | "middle"
    | "secondary"
    | "sr_secondary";
  yearsAtSchool: "current" | "left" | "alumni";
  ratings: ReviewerReviewRatings;
  /** Preference only — explicitly excluded from quality scores. */
  academicPressure?: number;
  /** Operational day-to-day fields — displayed separately from star ratings. */
  submissionKind?: ReviewSubmissionKind;
  operational?: OperationalExperience;
  wouldRecommend: "yes" | "no";
  worksWell: string;
  couldBeBetter: string;
  /** Stored as submitted; never translated. */
  language: "en" | "gu" | "hi";
  status: "pending" | "verified" | "rejected" | "deleted";
  createdAt: string;
  updatedAt?: string;
  editedAt?: string;
  schoolResponse?: string;
  schoolRespondedAt?: string;
  editedAfterSchoolResponse?: boolean;
  deletedAt?: string;
}

/** Safe subset returned to the verified reviewer who owns the review (no submitterPhoneHash). */
export interface OwnerEditableReview {
  id: string;
  schoolSlug: string;
  schoolName: string;
  authorUid?: string;
  role: "parent" | "student" | "alumni" | "teacher";
  childClassBand:
    | "pre_primary"
    | "primary"
    | "middle"
    | "secondary"
    | "sr_secondary";
  yearsAtSchool: "current" | "left" | "alumni";
  ratings: ReviewerReviewRatings;
  academicPressure?: number;
  submissionKind?: ReviewSubmissionKind;
  operational?: OperationalExperience;
  wouldRecommend: "yes" | "no";
  worksWell: string;
  couldBeBetter: string;
  language: "en" | "gu" | "hi";
  status: "pending" | "verified" | "rejected" | "deleted";
  createdAt: string;
  updatedAt?: string;
  editedAt?: string;
  schoolRespondedAt?: string;
  editedAfterSchoolResponse?: boolean;
  deletedAt?: string;
  moderationReasonCategory?: ReviewRejectionReasonCategory;
  moderationNote?: string;
  automatedModeration?: boolean;
  maskedProfanity?: boolean;
  requiresManualReview?: boolean;
  hasAllegationKeywords?: boolean;
  resubmittedAfterRejection?: boolean;
}

export interface ReviewerSubmittedSchoolSummary {
  id: string;
  schoolSlug: string;
  schoolName: string;
  status: "pending" | "verified" | "rejected" | "deleted";
  updatedAt: string;
  editedAt?: string;
  editedAfterSchoolResponse?: boolean;
  moderationReasonCategory?: ReviewRejectionReasonCategory;
  moderationNote?: string;
}

export type ReviewRejectionReasonCategory =
  | "PII"
  | "slur"
  | "spam"
  | "unsupported_allegation"
  | "off_topic"
  | "suspected_fraud";

export interface AdminModerationReview {
  id: string;
  schoolId: string;
  schoolSlug: string;
  schoolName: string;
  authorUid: string;
  role: "parent" | "student" | "alumni" | "teacher";
  childClassBand:
    | "pre_primary"
    | "primary"
    | "middle"
    | "secondary"
    | "sr_secondary";
  yearsAtSchool: "current" | "left" | "alumni";
  ratings: ReviewerReviewRatings;
  academicPressure?: number;
  submissionKind?: ReviewSubmissionKind;
  operational?: OperationalExperience;
  wouldRecommend: "yes" | "no";
  worksWell: string;
  couldBeBetter: string;
  language: "en" | "gu" | "hi";
  status: "pending" | "verified" | "rejected" | "deleted";
  automatedFlags: string[];
  isFlagged: boolean;
  requiresManualReview?: boolean;
  hasAllegationKeywords?: boolean;
  allegationKeywords?: string[];
  maskedProfanity?: boolean;
  automatedModeration?: boolean;
  resubmittedAfterRejection?: boolean;
  submittedAt: string;
  updatedAt?: string;
  editedAt?: string;
  editedAfterSchoolResponse?: boolean;
  moderationReasonCategory?: ReviewRejectionReasonCategory;
  moderationNote?: string;
  clarificationRequested?: boolean;
  clarificationNote?: string;
  clarificationRequestedAt?: string;
  moderatedAt?: string;
  moderatedBy?: string;
  schoolResponse?: string;
  schoolRespondedAt?: string;
  schoolResponderRole?: SchoolResponderRole;
  helpfulCount?: number;
  campaignAlertId?: string;
}

export type SchoolResponderRole =
  | "Principal"
  | "Trustee"
  | "Administrator"
  | "Authorized Representative";

/** Safe public representation of a published review (never includes authorUid or submitterPhoneHash). */
export interface PublicSchoolReview {
  id: string;
  schoolSlug: string;
  role: "parent" | "student" | "alumni" | "teacher";
  childClassBand:
    | "pre_primary"
    | "primary"
    | "middle"
    | "secondary"
    | "sr_secondary";
  yearsAtSchool: "current" | "left" | "alumni";
  ratings: ReviewerReviewRatings;
  /** Preference only — never scored. */
  academicPressure?: number;
  /** Operational day-to-day details — displayed separately from star ratings. */
  submissionKind?: ReviewSubmissionKind;
  operational?: OperationalExperience;
  wouldRecommend: "yes" | "no";
  worksWell: string;
  couldBeBetter: string;
  language: "en" | "gu" | "hi";
  createdAt: string;
  editedAt?: string;
  editedAfterSchoolResponse?: boolean;
  schoolResponse?: string;
  schoolRespondedAt?: string;
  schoolResponderRole?: SchoolResponderRole;
  helpfulCount: number;
  viewerVotedHelpful?: boolean;
}

export interface ModerationAlert {
  id: string;
  schoolId: string;
  schoolSlug: string;
  schoolName: string;
  reasons: string[];
  reviewIds: string[];
  summary: string;
  status: "open" | "resolved";
  detectedAt: string;
  updatedAt: string;
  resolvedAt?: string;
  resolvedBy?: string;
}

export interface ModerationTicket {
  id: string;
  schoolId: string;
  schoolSlug: string;
  schoolName: string;
  reviewId: string;
  reasonCategory: ReviewRejectionReasonCategory;
  details: string;
  reporterRole: string;
  status: "open" | "resolved";
  createdAt: string;
  resolvedAt?: string;
  resolvedBy?: string;
  resolutionNote?: string;
}