import { Fragment } from "react";

/**
 * Mise en valeur unique des titres : dans messages/*.json, les mots entourés d'astérisques
 * (« Trois scènes, et *c'est dans la boîte* ») sont affichés en italique coloré.
 * `tone` choisit la couleur selon le fond : abricot (fond clair), abricot vif (fond nuit), encre (fond abricot).
 */
export function Accent({ text, tone = "apricot" }: { text: string; tone?: "apricot" | "night" | "ink" }) {
  return (
    <>
      {text.split("*").map((part, i) =>
        i % 2 === 1 ? (
          <em key={i} className={`accent accent-${tone}`}>
            {part}
          </em>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        )
      )}
    </>
  );
}
