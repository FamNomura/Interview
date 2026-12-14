import type { QuestionItem } from "../types/index.js";

/**
 * 以下の2形式を自動判定して QuestionItem[] に変換する:
 * 1) Q: 質問 / A: 回答 形式（複数行・A省略可）
 * 2) タブ区切り（スプレッドシート等のコピペ：1列目=質問, 2列目=回答）
 */
export function parseBulkQuestions(
  rawText: string,
  idGenerator: () => string = defaultIdGenerator
): QuestionItem[] {
  const normalized = rawText.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];

  const hasQAFormat = /^Q[:：]/im.test(normalized);
  if (hasQAFormat) {
    return parseQAFormat(normalized, idGenerator);
  }
  return parseTabOrLineFormat(normalized, idGenerator);
}

function parseQAFormat(
  text: string,
  idGenerator: () => string
): QuestionItem[] {
  const lines = text.split("\n");
  const items: QuestionItem[] = [];
  let currentQ: string | null = null;
  let currentA: string[] = [];
  let mode: "Q" | "A" | null = null;

  const flush = () => {
    if (currentQ !== null && currentQ.trim().length > 0) {
      items.push({
        id: idGenerator(),
        question: currentQ.trim(),
        answer: currentA.join("\n").trim(),
        isFocused: false,
      });
    }
    currentQ = null;
    currentA = [];
    mode = null;
  };

  for (const line of lines) {
    const qMatch = line.match(/^Q[:：]\s*(.*)$/i);
    if (qMatch) {
      flush();
      currentQ = qMatch[1] ?? "";
      mode = "Q";
      continue;
    }
    const aMatch = line.match(/^A[:：]\s*(.*)$/i);
    if (aMatch && currentQ !== null) {
      currentA.push(aMatch[1] ?? "");
      mode = "A";
      continue;
    }
    if (mode === "Q" && currentQ !== null) {
      currentQ += `\n${line}`;
    } else if (mode === "A") {
      currentA.push(line);
    }
  }
  flush();
  return items;
}

function parseTabOrLineFormat(
  text: string,
  idGenerator: () => string
): QuestionItem[] {
  const items: QuestionItem[] = [];
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const [q = "", ...rest] = line.split("\t");
    if (!q.trim()) continue;
    items.push({
      id: idGenerator(),
      question: q.trim(),
      answer: rest.join("\t").trim(),
      isFocused: false,
    });
  }
  return items;
}

let seq = 0;
function defaultIdGenerator(): string {
  seq += 1;
  return `q-${Date.now()}-${seq}`;
}
