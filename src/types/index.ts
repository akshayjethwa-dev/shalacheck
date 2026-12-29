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
  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy?: string;
  updatedBy?: string;
}