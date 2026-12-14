import { z } from "zod";
import type { AppPersistedData, Deck, PracticeSettings } from "../types/index.js";

export const questionItemSchema = z.object({
  id: z.string().min(1),
  question: z.string(),
  answer: z.string().default(""),
  isFocused: z.boolean().default(false),
});

export const deckSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  items: z.array(questionItemSchema),
  updatedAt: z.string().default(() => new Date().toISOString()),
});

export const practiceSettingsSchema = z.object({
  mode: z.enum(["manual", "auto"]).default("auto"),
  thinkingSec: z.number().int().min(0).max(600).default(0),
  shuffle: z.boolean().default(false),
  loop: z.boolean().default(false),
  focusOnly: z.boolean().default(false),
  hideQuestion: z.boolean().default(false),
  hideAnswer: z.boolean().default(false),
  soundCueEnabled: z.boolean().default(true),
  speech: z
    .object({
      rate: z.number().min(0.5).max(2.0).default(1.0),
      pitch: z.number().min(0.5).max(2.0).default(1.0),
      voiceId: z.string().nullable().default(null),
    })
    .default({ rate: 1.0, pitch: 1.0, voiceId: null }),
});

export const appPersistedDataSchema = z.object({
  version: z.literal(1),
  activeDeckId: z.string().min(1),
  decks: z.array(deckSchema).min(1),
  settings: practiceSettingsSchema,
});

export function createDefaultSettings(defaultThinkingSec = 0): PracticeSettings {
  return {
    mode: "auto",
    thinkingSec: Math.max(0, Math.min(600, Math.floor(defaultThinkingSec))),
    shuffle: false,
    loop: false,
    focusOnly: false,
    hideQuestion: false,
    hideAnswer: false,
    soundCueEnabled: true,
    speech: {
      rate: 1.0,
      pitch: 1.0,
      voiceId: null,
    },
  };
}

export function createSampleDecks(): Deck[] {
  const now = new Date().toISOString();
  return [
    {
      id: "deck-sample-general",
      title: "基本面接（サンプル）",
      updatedAt: now,
      items: [
        {
          id: "q-sample-1",
          question: "自己紹介と、これまでの経歴を簡潔にお話しください。",
          answer:
            "これまで業務改善とチーム運営を中心に担当してきました。現場の課題を仕組みで解決することを得意としています。",
          isFocused: true,
        },
        {
          id: "q-sample-2",
          question: "あなたが仕事をする上で最も大切にしている価値観は何ですか？",
          answer: "", // 回答なし混在サンプル
          isFocused: false,
        },
        {
          id: "q-sample-3",
          question: "困難な課題を乗り越えた具体的なエピソードを教えてください。",
          answer:
            "手作業による集計ミスが多発していた業務を自動化し、作業時間を半分以下に削減しつつミスをゼロにしました。",
          isFocused: true,
        },
      ],
    },
  ];
}

export function createFallbackAppData(defaultThinkingSec = 0): AppPersistedData {
  const decks = createSampleDecks();
  return {
    version: 1,
    activeDeckId: decks[0]!.id,
    decks,
    settings: createDefaultSettings(defaultThinkingSec),
  };
}

export interface SafeParseResult<T> {
  ok: boolean;
  data: T;
  errorMessage: string | null;
}

export function parseAppDataSafely(
  rawJson: string | null,
  fallback: AppPersistedData
): SafeParseResult<AppPersistedData> {
  if (!rawJson) {
    return { ok: true, data: fallback, errorMessage: null };
  }
  try {
    const parsed = JSON.parse(rawJson);
    const result = appPersistedDataSchema.safeParse(parsed);
    if (!result.success) {
      return {
        ok: false,
        data: fallback,
        errorMessage: "保存データの形式が不正だったため、初期データを読み込みました。",
      };
    }
    const valid = result.data;
    const hasActive = valid.decks.some((d) => d.id === valid.activeDeckId);
    if (!hasActive) {
      valid.activeDeckId = valid.decks[0]!.id;
    }
    return { ok: true, data: valid, errorMessage: null };
  } catch {
    return {
      ok: false,
      data: fallback,
      errorMessage: "保存データの読み込みに失敗したため、初期データを復元しました。",
    };
  }
}

export function parseDeckSafely(raw: unknown): SafeParseResult<Deck | null> {
  const result = deckSchema.safeParse(raw);
  if (!result.success) {
    return {
      ok: false,
      data: null,
      errorMessage: "デッキデータの形式が正しくありません。",
    };
  }
  return { ok: true, data: result.data, errorMessage: null };
}
