// src/app/schools/[slug]/page.tsx
import { notFound } from "next/navigation";
import { getPublishedSchools, getSchoolBySlug } from "@/lib/data/schools";

export async function generateStaticParams() {
  const schools = await getPublishedSchools();
  // Cache Components requires at least one param for build-time validation.
  // If no schools are published yet, return a placeholder slug so the
  // build can validate the route shape. Unlisted paths still render at
  // request time.
  if (schools.length === 0) {
    return [{ slug: "placeholder" }];
  }
  return schools.map((s) => ({ slug: s.slug }));
}

export default async function SchoolPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const school = await getSchoolBySlug(slug);
  if (!school) notFound();

  return (
    <article>
      <h1>{school.name}</h1>
      <p>{school.board} · {school.medium}</p>
      <p>{school.address}</p>
    </article>
  );
}