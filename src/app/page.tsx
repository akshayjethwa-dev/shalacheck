// src/app/page.tsx
import { getPublishedSchools } from "@/lib/data/schools";

export default async function HomePage() {
  const schools = await getPublishedSchools();
  return (
    <main>
      <h1>ShalaCheck — School Fee Transparency</h1>
      <ul>
        {schools.map((s) => (
          <li key={s.id}>
            <a href={`/schools/${s.slug}`}>{s.name}</a>
          </li>
        ))}
      </ul>
    </main>
  );
}