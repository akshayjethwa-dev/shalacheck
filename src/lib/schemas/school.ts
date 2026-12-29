import { z } from "zod";

export const boardEnum = z.enum(["CBSE", "GSEB", "ICSE", "Other"]);
export const mediumEnum = z.enum(["English", "Gujarati", "Hindi"]);
export const statusEnum = z.enum(["draft", "published", "archived"]);

export const schoolSchema = z.object({
  name: z.string().min(2).max(200),
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Kebab-case only"),
  board: boardEnum,
  medium: mediumEnum,
  location: z.object({
    city: z.string().min(1),
    area: z.string().optional(),
    pincode: z.string().regex(/^\d{6}$/).optional(),
    lat: z.number().optional(),
    lng: z.number().optional(),
  }),
  address: z.string().min(5),
  udiseCode: z.string().optional(),
  cbseAffiliationNo: z.string().optional(),
  status: statusEnum,
  claimStatus: z.enum(["unclaimed", "claimed", "verified"]),
  infrastructure: z.object({
    campusAreaSqm: z.number().optional(),
    totalTeachers: z.number().int().optional(),
    facilities: z.array(z.string()).default([]),
    toiletsBoys: z.number().int().optional(),
    toiletsGirls: z.number().int().optional(),
    toiletsCWSN: z.number().int().optional(),
    disclosureUrl: z.string().url().optional(),
    udiseUrl: z.string().url().optional(),
  }),
  labels: z.object({
    frcVerified: z.boolean().default(false),
    udiseVerified: z.boolean().default(false),
    cbseDisclosureVerified: z.boolean().default(false),
  }),
  seo: z
    .object({
      title: z.string().optional(),
      description: z.string().optional(),
      ogImage: z.string().url().optional(),
    })
    .optional(),
});

export type SchoolInput = z.infer<typeof schoolSchema>;