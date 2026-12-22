const INLINE_LINK = /\[([^\]]+)\]\(((?:\/|https?:\/\/)[^\s)]+)\)/g;

type InlinePart = { text: string; href?: string; index: number };

export function inlineParts(content: string): InlinePart[] {
  const parts: InlinePart[] = [];
  let last = 0;
  for (const match of content.matchAll(INLINE_LINK)) {
    const [raw, text, href] = match;
    if (match.index > last) parts.push({ text: content.slice(last, match.index), index: last });
    parts.push({ text, href, index: match.index });
    last = match.index + raw.length;
  }
  if (last < content.length) parts.push({ text: content.slice(last), index: last });
  return parts;
}

export const inlineText = (content = "") => inlineParts(content).map((part) => part.text).join("");
