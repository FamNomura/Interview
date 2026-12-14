import type { DebugLoggerPort } from "../debug.js";
import { InMemoryDebugLogger } from "../debug.js";
import type {
  AudioRecorderPort,
  SoundCuePort,
  SpeechPort,
  TimerPort,
} from "../ports/index.js";
import { defaultTimerPort, NoopAudioRecorder } from "../ports/index.js";
import type {
  EnginePhase,
  EngineSnapshot,
  PracticeSettings,
  QuestionItem,
} from "../types/index.js";
import { buildPlaylist } from "./playlist.js";
import { splitTextIntoChunks } from "./textChunker.js";

export interface PracticeEngineDeps {
  speech: SpeechPort;
  soundCue: SoundCuePort;
  recorder?: AudioRecorderPort;
  timer?: TimerPort;
  logger?: DebugLoggerPort;
  randomFn?: () => number;
  /** 音声非対応フォールバック時の1チャンクあたり表示ms */
  fallbackChunkMs?: number;
}

type SnapshotListener = (snapshot: EngineSnapshot) => void;

export class PracticeEngine {
  private readonly speech: SpeechPort;
  private readonly soundCue: SoundCuePort;
  private readonly recorder: AudioRecorderPort;
  private readonly timer: TimerPort;
  private readonly logger: DebugLoggerPort;
  private readonly randomFn?: () => number;
  private readonly fallbackChunkMs: number;

  private rawItems: QuestionItem[] = [];
  private settings: PracticeSettings;
  private playlist: QuestionItem[] = [];
  private currentIndex = 0;
  private phase: EnginePhase = "IDLE";
  private pausedFromPhase: EngineSnapshot["pausedFromPhase"] = null;
  private currentChunks: string[] = [];
  private currentChunkIndex = 0;
  private remainingThinkingSec = 0;
  private notice: string | null = null;

  // 割り込み時の古い非同期コールバックを完全無効化する世代トークン
  private sessionToken = 0;
  private thinkingIntervalId: number | null = null;
  private fallbackTimeoutId: number | null = null;

  private listeners = new Set<SnapshotListener>();

  constructor(settings: PracticeSettings, deps: PracticeEngineDeps) {
    this.settings = settings;
    this.speech = deps.speech;
    this.soundCue = deps.soundCue;
    this.recorder = deps.recorder ?? new NoopAudioRecorder();
    this.timer = deps.timer ?? defaultTimerPort;
    this.logger = deps.logger ?? new InMemoryDebugLogger();
    this.randomFn = deps.randomFn;
    this.fallbackChunkMs = deps.fallbackChunkMs ?? 1800;
  }

  subscribe(listener: SnapshotListener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  getSnapshot(): EngineSnapshot {
    const currentItem = this.playlist[this.currentIndex] ?? null;
    return {
      phase: this.phase,
      pausedFromPhase: this.pausedFromPhase,
      playlist: [...this.playlist],
      currentIndex: this.currentIndex,
      currentItem,
      currentChunks: [...this.currentChunks],
      currentChunkIndex: this.currentChunkIndex,
      remainingThinkingSec: this.remainingThinkingSec,
      canPlay: this.playlist.length > 0,
      speechAvailable: this.isSpeechUsable(),
      notice: this.notice,
    };
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }

  private isSpeechUsable(): boolean {
    if (!this.speech.isSupported()) return false;
    // ブラウザによっては初期ロード直後に voices が空のケースがあるため supported のみで可とし、
    // 実際の speak 失敗時にフォールバックさせる
    return true;
  }

  loadItems(items: QuestionItem[]): void {
    this.stopInternal("IDLE");
    this.rawItems = [...items];
    this.rebuildPlaylist();
    if (this.playlist.length === 0) {
      this.notice = this.settings.focusOnly
        ? "集中練習にチェックされた質問がありません。"
        : "質問を追加してください。";
    } else {
      this.notice = null;
    }
    this.logger.info("Engine", "Loaded items", {
      rawCount: this.rawItems.length,
      playableCount: this.playlist.length,
    });
    this.emit();
  }

  updateSettings(nextSettings: PracticeSettings): void {
    const needRebuild =
      this.settings.shuffle !== nextSettings.shuffle ||
      this.settings.focusOnly !== nextSettings.focusOnly;

    this.settings = nextSettings;
    if (needRebuild) {
      this.stopInternal("IDLE");
      this.rebuildPlaylist();
      this.notice =
        this.playlist.length === 0
          ? this.settings.focusOnly
            ? "集中練習にチェックされた質問がありません。"
            : "質問を追加してください。"
          : null;
    }
    this.logger.info("Engine", "Updated settings", {
      mode: nextSettings.mode,
      thinkingSec: nextSettings.thinkingSec,
      shuffle: nextSettings.shuffle,
      loop: nextSettings.loop,
      focusOnly: nextSettings.focusOnly,
    });
    this.emit();
  }

  private rebuildPlaylist(): void {
    this.playlist = buildPlaylist(this.rawItems, {
      focusOnly: this.settings.focusOnly,
      shuffle: this.settings.shuffle,
      randomFn: this.randomFn,
    });
    this.currentIndex = 0;
  }

  /**
   * 練習開始（iOS Safari対策として最初に unlock を実行）
   */
  start(): void {
    if (this.playlist.length === 0) {
      this.notice = "質問を追加してください。";
      this.emit();
      return;
    }
    this.speech.unlock();
    this.soundCue.unlock();

    if (this.phase === "PAUSED") {
      this.resume();
      return;
    }
    if (this.phase === "COMPLETED") {
      this.currentIndex = 0;
    }
    this.notice = null;
    this.speakCurrentQuestion(0);
  }

  /**
   * 手動操作：「質問を読む」
   */
  speakQuestion(): void {
    if (this.playlist.length === 0) return;
    this.speech.unlock();
    this.soundCue.unlock();
    this.notice = null;
    this.speakCurrentQuestion(0);
  }

  /**
   * 手動操作：「回答を読む」
   */
  speakAnswer(): void {
    const item = this.playlist[this.currentIndex];
    if (!item) return;
    this.speech.unlock();
    this.soundCue.unlock();
    this.startAnswerPhase(item, 0);
  }

  /**
   * 一時停止（speechSynthesis.pause() のブラウザバグ回避のため cancel + チャンク位置保持）
   */
  pause(): void {
    if (
      this.phase !== "SPEAKING_QUESTION" &&
      this.phase !== "THINKING" &&
      this.phase !== "SPEAKING_ANSWER"
    ) {
      return;
    }
    const prevPhase = this.phase;
    this.invalidateSession();
    this.phase = "PAUSED";
    this.pausedFromPhase = prevPhase;
    this.logger.info("Engine", "Paused", {
      pausedFromPhase: prevPhase,
      chunkIndex: this.currentChunkIndex,
      remainingThinkingSec: this.remainingThinkingSec,
    });
    this.emit();
  }

  resume(): void {
    if (this.phase !== "PAUSED" || !this.pausedFromPhase) return;
    const resumePhase = this.pausedFromPhase;
    this.pausedFromPhase = null;
    this.speech.unlock();
    this.soundCue.unlock();

    this.logger.info("Engine", "Resuming", {
      resumePhase,
      chunkIndex: this.currentChunkIndex,
      remainingThinkingSec: this.remainingThinkingSec,
    });

    if (resumePhase === "SPEAKING_QUESTION") {
      this.speakCurrentQuestion(this.currentChunkIndex);
    } else if (resumePhase === "THINKING") {
      this.startThinkingPhase(this.remainingThinkingSec);
    } else if (resumePhase === "SPEAKING_ANSWER") {
      const item = this.playlist[this.currentIndex];
      if (item) {
        this.startAnswerPhase(item, this.currentChunkIndex);
      }
    }
  }

  /**
   * シンキングタイム中のスキップ（即座に回答へ進む）
   */
  skipThinking(): void {
    if (this.phase !== "THINKING") return;
    const item = this.playlist[this.currentIndex];
    if (!item) return;
    this.invalidateSession();
    void this.recorder.stopRecording();
    this.remainingThinkingSec = 0;
    this.startAnswerPhase(item, 0);
  }

  next(): void {
    if (this.playlist.length === 0) return;
    this.invalidateSession();

    if (this.currentIndex + 1 < this.playlist.length) {
      this.currentIndex += 1;
      this.notice = null;
      this.speakCurrentQuestion(0);
      return;
    }

    if (this.settings.loop) {
      if (this.settings.shuffle) {
        this.rebuildPlaylist();
      } else {
        this.currentIndex = 0;
      }
      this.notice = null;
      this.speakCurrentQuestion(0);
      return;
    }

    this.phase = "COMPLETED";
    this.currentChunks = [];
    this.currentChunkIndex = 0;
    this.notice = "すべての質問が完了しました。";
    if (this.settings.soundCueEnabled) {
      this.soundCue.play("complete");
    }
    this.logger.info("Engine", "Playlist completed");
    this.emit();
  }

  prev(): void {
    if (this.playlist.length === 0) return;
    this.invalidateSession();
    this.currentIndex = Math.max(0, this.currentIndex - 1);
    this.notice = null;
    this.speakCurrentQuestion(0);
  }

  stop(): void {
    this.stopInternal("IDLE");
    this.notice = null;
    this.emit();
  }

  /**
   * タブ非表示・画面離脱時の安全な強制停止
   */
  handleInterrupt(): void {
    this.logger.warn("Engine", "Interrupted (visibility/unmount)");
    this.stop();
  }

  private stopInternal(targetPhase: EnginePhase): void {
    this.invalidateSession();
    void this.recorder.stopRecording();
    this.phase = targetPhase;
    this.pausedFromPhase = null;
    this.currentChunks = [];
    this.currentChunkIndex = 0;
    this.remainingThinkingSec = 0;
  }

  private invalidateSession(): number {
    this.sessionToken += 1;
    this.speech.cancel();
    if (this.thinkingIntervalId !== null) {
      this.timer.clearInterval(this.thinkingIntervalId);
      this.thinkingIntervalId = null;
    }
    if (this.fallbackTimeoutId !== null) {
      this.timer.clearTimeout(this.fallbackTimeoutId);
      this.fallbackTimeoutId = null;
    }
    return this.sessionToken;
  }

  private speakCurrentQuestion(startChunkIndex: number): void {
    const item = this.playlist[this.currentIndex];
    if (!item) return;

    const token = this.invalidateSession();
    const chunks = splitTextIntoChunks(item.question);
    this.phase = "SPEAKING_QUESTION";
    this.pausedFromPhase = null;
    this.currentChunks = chunks;
    this.currentChunkIndex = Math.min(startChunkIndex, Math.max(0, chunks.length - 1));
    this.emit();

    this.playChunksSequentially(chunks, this.currentChunkIndex, token, () => {
      if (this.sessionToken !== token) return;
      if (this.settings.mode === "manual") {
        this.phase = "IDLE";
        this.emit();
        return;
      }
      // 自動モード：シンキングタイムが1秒以上なら THINKING、0秒なら直接回答へ
      if (this.settings.thinkingSec > 0) {
        this.startThinkingPhase(this.settings.thinkingSec);
      } else {
        this.startAnswerPhase(item, 0);
      }
    });
  }

  private startThinkingPhase(seconds: number): void {
    const item = this.playlist[this.currentIndex];
    if (!item) return;

    const token = this.invalidateSession();
    this.phase = "THINKING";
    this.pausedFromPhase = null;
    this.remainingThinkingSec = Math.max(0, Math.ceil(seconds));
    this.emit();

    if (this.settings.soundCueEnabled) {
      this.soundCue.play("thinkingStart");
    }
    // フェーズ2予約フック
    void this.recorder.startRecording(item.id);

    this.thinkingIntervalId = this.timer.setInterval(() => {
      if (this.sessionToken !== token) return;
      this.remainingThinkingSec -= 1;
      if (this.remainingThinkingSec <= 0) {
        if (this.thinkingIntervalId !== null) {
          this.timer.clearInterval(this.thinkingIntervalId);
          this.thinkingIntervalId = null;
        }
        void this.recorder.stopRecording();
        if (this.settings.soundCueEnabled) {
          this.soundCue.play("thinkingEnd");
        }
        this.startAnswerPhase(item, 0);
      } else {
        this.emit();
      }
    }, 1000);
  }

  private startAnswerPhase(item: QuestionItem, startChunkIndex: number): void {
    const trimmedAnswer = item.answer.trim();
    if (!trimmedAnswer) {
      this.invalidateSession();
      this.notice = "回答は登録されていません";
      this.logger.info("Engine", "Skipped empty answer", { itemId: item.id });

      if (this.settings.mode === "auto") {
        // 少しだけ表示してから次へ進める
        const token = this.sessionToken;
        this.phase = "IDLE";
        this.emit();
        this.fallbackTimeoutId = this.timer.setTimeout(() => {
          if (this.sessionToken !== token) return;
          this.next();
        }, 800);
      } else {
        this.phase = "IDLE";
        this.emit();
      }
      return;
    }

    const token = this.invalidateSession();
    const chunks = splitTextIntoChunks(trimmedAnswer);
    this.phase = "SPEAKING_ANSWER";
    this.pausedFromPhase = null;
    this.notice = null;
    this.currentChunks = chunks;
    this.currentChunkIndex = Math.min(startChunkIndex, Math.max(0, chunks.length - 1));
    this.emit();

    this.playChunksSequentially(chunks, this.currentChunkIndex, token, () => {
      if (this.sessionToken !== token) return;
      if (this.settings.mode === "auto") {
        this.next();
      } else {
        this.phase = "IDLE";
        this.emit();
      }
    });
  }

  private playChunksSequentially(
    chunks: string[],
    index: number,
    token: number,
    onAllDone: () => void
  ): void {
    if (this.sessionToken !== token) return;
    if (index >= chunks.length) {
      onAllDone();
      return;
    }

    this.currentChunkIndex = index;
    this.emit();

    const chunkText = chunks[index]!;

    // 音声API非対応時のタイマー進行フォールバック
    if (!this.speech.isSupported()) {
      this.notice = "音声読み上げ非対応のため、テキスト表示のみで進行します。";
      this.emit();
      this.fallbackTimeoutId = this.timer.setTimeout(() => {
        if (this.sessionToken !== token) return;
        this.playChunksSequentially(chunks, index + 1, token, onAllDone);
      }, this.fallbackChunkMs);
      return;
    }

    this.speech.speak(chunkText, {
      rate: this.settings.speech.rate,
      pitch: this.settings.speech.pitch,
      voiceId: this.settings.speech.voiceId,
      onEnd: () => {
        if (this.sessionToken !== token) return;
        this.playChunksSequentially(chunks, index + 1, token, onAllDone);
      },
      onError: (reason) => {
        if (this.sessionToken !== token) return;
        this.logger.warn("Speech", "TTS error, falling back to timer", {
          reason,
          chunkIndex: index,
        });
        this.notice = "音声再生がブロックまたは失敗したため、タイマー進行に切り替えます。";
        this.emit();
        this.fallbackTimeoutId = this.timer.setTimeout(() => {
          if (this.sessionToken !== token) return;
          this.playChunksSequentially(chunks, index + 1, token, onAllDone);
        }, this.fallbackChunkMs);
      },
    });
  }
}
