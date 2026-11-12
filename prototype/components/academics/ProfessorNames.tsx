import Link from "next/link";
import { getProfessorNameIndex } from "@/lib/academics/professor-data";
import { professorSlugFor } from "@/lib/academics/professors";

/**
 * Professor names as written in the data ("J Kepler" or "John Kepler; Fabian Nagel"),
 * each linked to its professor page when one exists. Names without a page stay plain text.
 */
export default async function ProfessorNames({ names }: { names: string }) {
  const index = await getProfessorNameIndex();
  const parts = names.split(";").map((n) => n.trim()).filter(Boolean);
  return (
    <>
      {parts.map((n, i) => {
        const slug = professorSlugFor(index, n);
        return (
          <span key={n}>
            {i > 0 && "; "}
            {slug ? <Link className="gso-link" href={`/academics/professors/${slug}`}>{n}</Link> : n}
          </span>
        );
      })}
    </>
  );
}
