import LZString from "lz-string";
import type { Deck } from "../types/index.js";
import { parseDeckSafely } from "../validation/schema.js";

export const MAX_SHARE_URL_LENGTH = 2000;
export const SHARE_HASH_PREFIX = "#share=";

export interface ShareUrlResult {
  canShare: boolean;
  url: string | null;
  urlLength: number;
  maxLength: number;
  disabledReason: string | null;
}

/**
 * 選択中の1デッキのみを圧縮して共有URLを生成する。
 * 上限超過時は canShare: false とし、共有ボタン非活性＋明示メッセージに使う情報を返す。
 */
export function buildShareUrl(
  deck: Deck,
  baseUrl: string,
  maxLength = MAX_SHARE_URL_LENGTH
): ShareUrlResult {
  const cleanBase = baseUrl.split("#")[0] ?? baseUrl;
  const payload = JSON.stringify({
    id: deck.id,
    title: deck.title,
    items: deck.items,
    updatedAt: deck.updatedAt,
  });
  const compressed = LZString.compressToEncodedURIComponent(payload);
  const fullUrl = `${cleanBase}${SHARE_HASH_PREFIX}${compressed}`;

  if (fullUrl.length > maxLength) {
    return {
      canShare: false,
      url: null,
      urlLength: fullUrl.length,
      maxLength,
      disabledReason:
        "文字数が上限を超えているためURL共有できません（自分用の練習・JSON保存はそのまま利用できます）",
    };
  }

  return {
    canShare: true,
    url: fullUrl,
    urlLength: fullUrl.length,
    maxLength,
    disabledReason: null,
  };
}

export function decodeDeckFromShareHash(hash: string): {
  ok: boolean;
  deck: Deck | null;
  errorMessage: string | null;
} {
  if (!hash.startsWith(SHARE_HASH_PREFIX)) {
    return { ok: false, deck: null, errorMessage: null };
  }
  const encoded = hash.slice(SHARE_HASH_PREFIX.length);
  if (!encoded) {
    return { ok: false, deck: null, errorMessage: "共有データが空です。" };
  }

  try {
    const decompressed = LZString.decompressFromEncodedURIComponent(encoded);
    if (!decompressed) {
      return {
        ok: false,
        deck: null,
        errorMessage: "共有URLの復元に失敗しました（URLが途中で切れている可能性があります）。",
      };
    }
    const parsed = JSON.parse(decompressed);
    const validated = parseDeckSafely(parsed);
    return {
      ok: validated.ok,
      deck: validated.data,
      errorMessage: validated.errorMessage,
    };
  } catch {
    return {
      ok: false,
      deck: null,
      errorMessage: "共有URLのデータ形式が不正です。",
    };
  }
}
