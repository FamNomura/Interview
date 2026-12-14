import type { QuestionItem } from "../types/index.js";

export interface BuildPlaylistOptions {
  focusOnly: boolean;
  shuffle: boolean;
  randomFn?: () => number;
}

/**
 * 質問文が空欄（または空白のみ）の項目を除外し、
 * 集中練習フィルタと非破壊シャッフルを適用した再生用配列を返す。
 */
export function buildPlaylist(
  items: readonly QuestionItem[],
  options: BuildPlaylistOptions
): QuestionItem[] {
  const validItems = items.filter((item) => item.question.trim().length > 0);
  const filtered = options.focusOnly
    ? validItems.filter((item) => item.isFocused)
    : validItems;

  const copy = [...filtered];
  if (!options.shuffle) {
    return copy;
  }

  const rand = options.randomFn ?? Math.random;
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = tmp;
  }
  return copy;
}
