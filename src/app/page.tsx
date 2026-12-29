// src/app/page.tsx
import Link from "next/link";
import { getPublishedSchools } from "@/lib/data/schools";

export default async function HomePage() {
  const schools = await getPublishedSchools();
  return (
    <main className="mx-auto max-w-4xl px-6 py-10">
      <div className="flex items-center justify-between gap-4 border-b border-border pb-4">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          ShalaCheck — School Fee Transparency
        </h1>
        <Link
          href="/admin"
          className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground whitespace-nowrap shrink-0"
        >
          Admin Console
        </Link>
      </div>
      <ul className="mt-6 space-y-2">
        {schools.map((s) => (
          <li key={s.id}>
            <a
              href={`/schools/${s.slug}`}
              className="text-sm text-foreground underline-offset-4 hover:underline"
            >
              {s.name}
            </a>
          </li>
        ))}
      </ul>
    </main>
  );
}