const DEFAULT_MAX_CHUNK_LENGTH = 80;

/**
 * Web Speech API の長文途切れバグを防ぐため、
 * 改行・句点・感嘆符・疑問符で分割し、さらに長すぎる文を読点等で安全に分割する。
 */
export function splitTextIntoChunks(
  text: string,
  maxLength = DEFAULT_MAX_CHUNK_LENGTH
): string[] {
  const normalized = text.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];

  const rawSentences = normalized
    .split(/(?<=[。！？!?])\s*|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  const chunks: string[] = [];

  for (const sentence of rawSentences) {
    if (sentence.length <= maxLength) {
      chunks.push(sentence);
      continue;
    }

    // 読点（、や,）でさらに分割を試みる
    const clauses = sentence
      .split(/(?<=[、,])/)
      .map((c) => c.trim())
      .filter((c) => c.length > 0);

    let buffer = "";
    for (const clause of clauses) {
      if ((buffer + clause).length <= maxLength) {
        buffer += clause;
      } else {
        if (buffer) chunks.push(buffer);
        if (clause.length <= maxLength) {
          buffer = clause;
        } else {
          // 読点すらない超長文は強制スライス
          for (let i = 0; i < clause.length; i += maxLength) {
            chunks.push(clause.slice(i, i + maxLength));
          }
          buffer = "";
        }
      }
    }
    if (buffer) chunks.push(buffer);
  }

  return chunks;
}
