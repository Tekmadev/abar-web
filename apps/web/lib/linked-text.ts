/** A piece of a sentence: plain text, or a link when it has an `href`. */
export interface TextPart {
  text: string;
  href?: string;
}

/** Marks where a link goes in a filled-in sentence; never part of the copy itself. */
const LINK = '\u0000';

/**
 * Splits a sentence into text and links, so a form can show it without the catalogue. The
 * sentence's placeholders become the links, wherever a language puts them.
 */
export function withLinks<Name extends string>(
  fill: (marks: Record<Name, string>) => string,
  links: Record<Name, Required<TextPart>>,
): TextPart[] {
  const names = Object.keys(links) as Name[];
  const marks = Object.fromEntries(names.map((name) => [name, `${LINK}${name}${LINK}`])) as Record<
    Name,
    string
  >;
  return fill(marks)
    .split(LINK)
    .flatMap((part, index): TextPart[] => {
      // The split alternates: text at even places, a link's name at odd ones.
      if (index % 2 === 1) return [links[part as Name]];
      return part === '' ? [] : [{ text: part }];
    });
}
