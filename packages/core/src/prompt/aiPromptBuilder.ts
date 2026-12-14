import type { QuestionItem } from "../types/index.js";

export function buildPlainCopyText(item: QuestionItem): string {
  const answerText = item.answer.trim() || "（未記入）";
  return `【質問】\n${item.question.trim()}\n\n【自分の回答】\n${answerText}`;
}

export function buildAiReviewPrompt(item: QuestionItem): string {
  const answerText = item.answer.trim();
  if (!answerText) {
    return [
      "以下の面接質問に対して、回答の構成案と伝えるべきポイントを3つ提案してください。",
      "",
      `【質問】`,
      item.question.trim(),
    ].join("\n");
  }

  return [
    "以下の面接質問に対する私の回答を添削してください。",
    "1. 良い点",
    "2. 改善すべき点（結論の明確さ・具体性・説得力）",
    "3. 改善後の回答例（話し言葉で30秒〜1分程度）",
    "",
    "【質問】",
    item.question.trim(),
    "",
    "【私の回答】",
    answerText,
  ].join("\n");
}
