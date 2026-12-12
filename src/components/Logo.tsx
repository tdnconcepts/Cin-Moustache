import Link from "next/link";

/** Logo : un ticket abricot frappé d'une patte, suivi du nom en caractères d'affiche. */
export function Logo({ label, light = false, href = "/" }: { label: string; light?: boolean; href?: string }) {
  return (
    <Link href={href} aria-label={label} className="inline-flex items-center gap-2.5 rounded-xl">
      <svg width="38" height="38" viewBox="0 0 40 40" aria-hidden="true">
        <path
          d="M8 4h24a4 4 0 0 1 4 4v8.500a3.500 3.500 0 0 0 0 7V32a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4v-8.500a3.500 3.500 0 0 0 0-7V8a4 4 0 0 1 4-4z"
          fill="#F2793A"
        />
        <g fill="#2A1B33">
          <ellipse cx="20" cy="24.500" rx="6.200" ry="5" />
          <ellipse cx="11.800" cy="18.500" rx="2.500" ry="3.200" />
          <ellipse cx="16.800" cy="13.300" rx="2.500" ry="3.300" />
          <ellipse cx="23.200" cy="13.300" rx="2.500" ry="3.300" />
          <ellipse cx="28.200" cy="18.500" rx="2.500" ry="3.200" />
        </g>
      </svg>
      <span className={`font-display text-[1.45rem] font-semibold tracking-tight ${light ? "text-cream" : "text-ink"}`}>
        MyPet<span className={light ? "text-apricot" : "text-apricot-deep"}>Movie</span>
      </span>
    </Link>
  );
}
