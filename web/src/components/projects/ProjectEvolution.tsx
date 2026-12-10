import type { ProjectStep } from "@/data/projects";
import Ring from "@/components/motion/Ring";
import { useProjectWords } from "@/i18n/pages";

/*
 * How the project grew, oldest first, in the owner's words. The releases
 * themselves are GitHub's to list: a version typed here goes stale.
 */
export default function ProjectEvolution({ steps }: { steps: ProjectStep[] }) {
  const w = useProjectWords();
  if (steps.length === 0) return null;

  return (
    <section aria-labelledby="evolution-heading">
      <h2 id="evolution-heading" className="display-tight inline-flex items-center gap-2 text-2xl sm:text-3xl">
        <Ring size={12} />
        {w.evolution}
      </h2>
      <ol className="mt-6 divide-y divide-edge border-y border-edge">
        {steps.map((s) => (
          <li key={`${s.when} ${s.what}`} className="py-4 sm:grid sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)] sm:gap-12">
            <span className="mono text-xs uppercase tracking-[0.18em] tabular-nums text-clay" dir="auto">
              {s.when}
            </span>
            <p className="mt-2 max-w-[62ch] text-base leading-[1.65] text-bone/85 sm:mt-0">{s.what}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
