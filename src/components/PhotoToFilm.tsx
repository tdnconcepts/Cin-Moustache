import { Icon } from "./Icon";

/**
 * « Sa photo » et « son film », côte à côte : rien à faire glisser, la comparaison se lit d'un coup d'œil.
 * Composant sans état : les textes viennent de la page (messages/*.json).
 */
export function PhotoToFilm({
  before,
  after,
  beforeLabel,
  afterLabel,
  caption,
  note,
  tag,
}: {
  before: string;
  after: string;
  beforeLabel: string;
  afterLabel: string;
  caption: string;
  note: string;
  tag: string | null;
}) {
  return (
    <figure className="mx-auto w-full max-w-[30rem]">
      <div className="flex items-center gap-3 sm:gap-5">
        <div className="flex-1">
          <div className="poster">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={before} alt="" loading="lazy" />
          </div>
          <p className="mt-3 text-center font-bold">{beforeLabel}</p>
        </div>
        <Icon name="arrow" size={28} className="mb-9 flex-none text-apricot-deep" />
        <div className="flex-1">
          <div className="poster">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={after} alt="" loading="lazy" />
            {tag && <span className="tag-sim absolute left-3 top-3 z-10">{tag}</span>}
          </div>
          <p className="mt-3 text-center font-bold">{afterLabel}</p>
        </div>
      </div>
      <figcaption className="mt-5 text-center">
        <span className="block text-[1.05rem] font-semibold">{caption}</span>
        <span className="mt-2 block text-sm text-ink-soft">{note}</span>
      </figcaption>
    </figure>
  );
}
