import { redirect } from "next/navigation";

/** The old sign-up address. Links and bookmarks still arrive here and are sent on, with whatever they carried. */
export default function RegisterPage({ searchParams }: { searchParams?: Record<string, string | string[] | undefined> }) {
  const query = new URLSearchParams(
    Object.entries(searchParams ?? {}).flatMap(([key, value]) => (Array.isArray(value) ? value : [value ?? ""]).map((one): [string, string] => [key, one])),
  ).toString();
  redirect(query ? `/signup/interpreter?${query}` : "/signup/interpreter");
}
