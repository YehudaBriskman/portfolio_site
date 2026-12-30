import type { ProjectPicture } from "@/data/projects";
import Shot from "@/components/projects/Shot";
import Ring from "@/components/motion/Ring";
import { useProjectWords } from "@/i18n/pages";

/*
 * Further pictures of the work, after the cover: one column on a phone, two
 * from `sm` up with an odd first one across both. The caption is read; the
 * alt says what is in the picture.
 */
export default function ProjectPictures({ pictures }: { pictures: ProjectPicture[] }) {
  const w = useProjectWords();
  if (pictures.length === 0) return null;
  const wide = pictures.length % 2 === 1;

  return (
    <section aria-labelledby="pictures-heading">
      <h2 id="pictures-heading" className="display-tight inline-flex items-center gap-2 text-2xl sm:text-3xl">
        <Ring size={12} />
        {w.pictures}
      </h2>
      <ul className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2">
        {pictures.map((p, i) => {
          const across = wide && i === 0;
          return (
            <li key={p.src} className={`min-w-0 ${across ? "sm:col-span-2" : ""}`}>
              <figure>
                <Shot
                  src={p.src}
                  alt={p.alt}
                  className="aspect-[16/10]"
                  sizes={across ? "(min-width: 1280px) 960px, 100vw" : "(min-width: 1280px) 470px, (min-width: 640px) 50vw, 100vw"}
                />
                <figcaption className="mt-2 text-sm leading-relaxed text-bone/85">{p.caption}</figcaption>
              </figure>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
