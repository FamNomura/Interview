export interface QuestionItem {
  id: string;
  question: string;
  answer: string; // 空文字許容
  isFocused: boolean; // 集中練習チェック
}

export interface Deck {
  id: string;
  title: string;
  items: QuestionItem[];
  updatedAt: string;
}

export type PlayMode = "manual" | "auto";

export type EnginePhase =
  | "IDLE"
  | "SPEAKING_QUESTION"
  | "THINKING"
  | "SPEAKING_ANSWER"
  | "PAUSED"
  | "COMPLETED";

export interface SpeechSettings {
  rate: number; // 0.5 ~ 2.0
  pitch: number; // 0.5 ~ 2.0
  voiceId: string | null;
}

export interface PracticeSettings {
  mode: PlayMode;
  thinkingSec: number; // デフォルト 0（なし）
  shuffle: boolean;
  loop: boolean;
  focusOnly: boolean;
  hideQuestion: boolean;
  hideAnswer: boolean;
  soundCueEnabled: boolean;
  speech: SpeechSettings;
}

export interface FeatureFlags {
  allowEdit: boolean;
  allowBulkImport: boolean;
  allowShare: boolean;
  allowExport: boolean;
  allowAiCopy: boolean;
  defaultThinkingSec: number;
}

export const DEFAULT_FEATURE_FLAGS: FeatureFlags = {
  allowEdit: true,
  allowBulkImport: true,
  allowShare: true,
  allowExport: true,
  allowAiCopy: true,
  defaultThinkingSec: 0,
};

export interface AppPersistedData {
  version: 1;
  activeDeckId: string;
  decks: Deck[];
  settings: PracticeSettings;
}

export interface EngineSnapshot {
  phase: EnginePhase;
  pausedFromPhase: "SPEAKING_QUESTION" | "THINKING" | "SPEAKING_ANSWER" | null;
  playlist: QuestionItem[];
  currentIndex: number;
  currentItem: QuestionItem | null;
  currentChunks: string[];
  currentChunkIndex: number;
  remainingThinkingSec: number;
  canPlay: boolean;
  speechAvailable: boolean;
  notice: string | null;
}
