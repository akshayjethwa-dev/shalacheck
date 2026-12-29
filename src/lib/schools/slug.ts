const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function slugifyPart(input: string): string {
  return input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-");
}

export function generateSchoolSlug(name: string, city: string): string {
  const namePart = slugifyPart(name);
  const cityPart = slugifyPart(city);

  if (!namePart && !cityPart) return "";
  if (!cityPart) return namePart.slice(0, 140);
  if (!namePart) return cityPart.slice(0, 140);

  // Avoid repeating the city if the school name already ends with it
  if (namePart === cityPart || namePart.endsWith(`-${cityPart}`)) {
    return namePart.slice(0, 140);
  }

  return `${namePart}-${cityPart}`.slice(0, 140).replace(/-+$/, "");
}

export function isValidSlug(slug: string | null | undefined): boolean {
  if (!slug) return false;
  return SLUG_PATTERN.test(slug.trim());
}
