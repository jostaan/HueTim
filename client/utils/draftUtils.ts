export interface ParsedOutline {
  preambleLines: string[];
  items: string[];
}

export function parseOutlineSections(outlineText: string): ParsedOutline {
  const lines = outlineText.split(/\r?\n/);
  const preambleLines: string[] = [];
  const items: string[] = [];
  let inItems = false;

  for (const line of lines) {
    const trimmed = line.trim();
    const numberedMatch = trimmed.match(/^\d+[.)]\s+(.+)$/);
    if (numberedMatch) {
      inItems = true;
      items.push(numberedMatch[1].trim());
      continue;
    }

    if (!inItems) {
      if (trimmed.length > 0) {
        preambleLines.push(line.trimEnd());
      }
    } else if (items.length > 0 && trimmed.length > 0) {
      items[items.length - 1] = `${items[items.length - 1]}\n${trimmed}`;
    }
  }

  return { preambleLines, items };
}

export function serializeOutlineSections(parsed: ParsedOutline): string {
  const parts: string[] = [];
  if (parsed.preambleLines.length > 0) {
    parts.push(parsed.preambleLines.join('\n'));
  }
  if (parsed.items.length > 0) {
    const numbered = parsed.items.map(
      (item, idx) => `${idx + 1}. ${item.trim()}`
    );
    parts.push(numbered.join('\n\n'));
  }
  return parts.join('\n\n').trim();
}

export function moveOutlineItem(
  outlineText: string,
  index: number,
  direction: -1 | 1
): string {
  const parsed = parseOutlineSections(outlineText);
  const nextIndex = index + direction;
  if (
    index < 0 ||
    index >= parsed.items.length ||
    nextIndex < 0 ||
    nextIndex >= parsed.items.length
  ) {
    return outlineText;
  }
  const nextItems = [...parsed.items];
  const [item] = nextItems.splice(index, 1);
  nextItems.splice(nextIndex, 0, item);
  return serializeOutlineSections({
    preambleLines: parsed.preambleLines,
    items: nextItems,
  });
}

export function deleteOutlineItem(outlineText: string, index: number): string {
  const parsed = parseOutlineSections(outlineText);
  if (index < 0 || index >= parsed.items.length) {
    return outlineText;
  }
  const nextItems = parsed.items.filter((_, idx) => idx !== index);
  return serializeOutlineSections({
    preambleLines: parsed.preambleLines,
    items: nextItems,
  });
}

export function addOutlineItem(outlineText: string, itemText: string): string {
  const clean = itemText.trim();
  if (!clean) {
    return outlineText;
  }
  const parsed = parseOutlineSections(outlineText);
  return serializeOutlineSections({
    preambleLines: parsed.preambleLines,
    items: [...parsed.items, clean],
  });
}

export function splitDraftParagraphs(text: string): string[] {
  return text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
}

export function replaceDraftParagraph(
  text: string,
  paragraphIndex: number,
  replacement: string
): string {
  const paragraphs = splitDraftParagraphs(text);
  if (paragraphIndex < 0 || paragraphIndex >= paragraphs.length) {
    return text;
  }
  const cleanReplacement = replacement.trim();
  if (!cleanReplacement) {
    return text;
  }
  const next = [...paragraphs];
  next[paragraphIndex] = cleanReplacement;
  return next.join('\n\n');
}

export function countVietnameseWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) {
    return 0;
  }
  return trimmed.split(/\s+/).length;
}
