import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildAiReviewPrompt,
  buildShareUrl,
  createDefaultSettings,
  createFallbackAppData,
  decodeDeckFromShareHash,
  parseAppDataSafely,
  parseBulkQuestions,
  PracticeEngine,
  splitTextIntoChunks,
  type Deck,
  type QuestionItem,
  type SoundCuePort,
  type SoundCueType,
  type SpeechPort,
  type SpeechSpeakOptions,
} from "../src/index.js";

class MockSpeechPort implements SpeechPort {
  supported = true;
  spokenTexts: string[] = [];
  cancelCount = 0;
  unlockCount = 0;
  private pendingOptions: SpeechSpeakOptions | null = null;

  isSupported(): boolean {
    return this.supported;
  }
  getVoices() {
    return [{ id: "ja-JP", name: "Japanese", lang: "ja-JP" }];
  }
  unlock(): void {
    this.unlockCount += 1;
  }
  speak(text: string, options: SpeechSpeakOptions): void {
    this.spokenTexts.push(text);
    this.pendingOptions = options;
  }
  cancel(): void {
    this.cancelCount += 1;
    this.pendingOptions = null;
  }
  finishCurrent(): void {
    const opts = this.pendingOptions;
    this.pendingOptions = null;
    opts?.onEnd();
  }
  failCurrent(reason = "blocked"): void {
    const opts = this.pendingOptions;
    this.pendingOptions = null;
    opts?.onError(reason);
  }
}

class MockSoundCuePort implements SoundCuePort {
  played: SoundCueType[] = [];
  unlockCount = 0;
  unlock(): void {
    this.unlockCount += 1;
  }
  play(type: SoundCueType): void {
    this.played.push(type);
  }
}

describe("PracticeEngine & Core Edge Cases", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("リスト0件時は再生不可(canPlay=false)となりクラッシュしない", () => {
    const speech = new MockSpeechPort();
    const sound = new MockSoundCuePort();
    const engine = new PracticeEngine(createDefaultSettings(0), {
      speech,
      soundCue: sound,
    });

    engine.loadItems([]);
    expect(engine.getSnapshot().canPlay).toBe(false);
    engine.start();
    expect(speech.spokenTexts).toHaveLength(0);
    expect(engine.getSnapshot().notice).toContain("質問を追加");
  });

  it("質問文が空欄の項目は除外され、回答が空欄の項目は自動スキップされる", () => {
    const speech = new MockSpeechPort();
    const sound = new MockSoundCuePort();
    const engine = new PracticeEngine(createDefaultSettings(0), {
      speech,
      soundCue: sound,
    });

    const items: QuestionItem[] = [
      { id: "1", question: "   ", answer: "無視されるべき", isFocused: false },
      { id: "2", question: "質問A。", answer: "   ", isFocused: false },
      { id: "3", question: "質問B。", answer: "回答B。", isFocused: false },
    ];
    engine.loadItems(items);

    expect(engine.getSnapshot().playlist).toHaveLength(2);
    engine.start();
    expect(speech.spokenTexts).toEqual(["質問A。"]);
    expect(speech.unlockCount).toBe(1);

    // 質問A終了 → 回答が空欄のため自動スキップ通知 → 800ms後に質問Bへ
    speech.finishCurrent();
    expect(engine.getSnapshot().notice).toBe("回答は登録されていません");

    vi.advanceTimersByTime(800);
    expect(speech.spokenTexts).toEqual(["質問A。", "質問B。"]);
  });

  it("一時停止はcancel()でチャンク位置を保持し、再開時はその文頭から読み直す", () => {
    const speech = new MockSpeechPort();
    const sound = new MockSoundCuePort();
    const engine = new PracticeEngine(createDefaultSettings(0), {
      speech,
      soundCue: sound,
    });

    engine.loadItems([
      { id: "1", question: "一文目です。二文目です。三文目です。", answer: "", isFocused: false },
    ]);
    engine.start();
    expect(speech.spokenTexts).toEqual(["一文目です。"]);

    speech.finishCurrent();
    expect(speech.spokenTexts).toEqual(["一文目です。", "二文目です。"]);

    engine.pause();
    expect(engine.getSnapshot().phase).toBe("PAUSED");
    expect(engine.getSnapshot().currentChunkIndex).toBe(1);

    engine.resume();
    expect(speech.spokenTexts).toEqual(["一文目です。", "二文目です。", "二文目です。"]);
  });

  it("シンキングタイム設定時は合図音が鳴り、終了後に回答へ遷移する", () => {
    const speech = new MockSpeechPort();
    const sound = new MockSoundCuePort();
    const engine = new PracticeEngine(createDefaultSettings(3), {
      speech,
      soundCue: sound,
    });

    engine.loadItems([
      { id: "1", question: "質問1。", answer: "回答1。", isFocused: false },
    ]);
    engine.start();
    speech.finishCurrent();

    expect(engine.getSnapshot().phase).toBe("THINKING");
    expect(sound.played).toEqual(["thinkingStart"]);

    vi.advanceTimersByTime(3000);
    expect(sound.played).toEqual(["thinkingStart", "thinkingEnd"]);
    expect(engine.getSnapshot().phase).toBe("SPEAKING_ANSWER");
    expect(speech.spokenTexts).toEqual(["質問1。", "回答1。"]);
  });

  it("音声API非対応でもタイマーフォールバックで完走する", () => {
    const speech = new MockSpeechPort();
    speech.supported = false;
    const sound = new MockSoundCuePort();
    const engine = new PracticeEngine(createDefaultSettings(0), {
      speech,
      soundCue: sound,
      fallbackChunkMs: 500,
    });

    engine.loadItems([
      { id: "1", question: "質問1。", answer: "回答1。", isFocused: false },
    ]);
    engine.start();
    vi.advanceTimersByTime(500);
    expect(engine.getSnapshot().phase).toBe("SPEAKING_ANSWER");
    vi.advanceTimersByTime(500);
    expect(engine.getSnapshot().phase).toBe("COMPLETED");
  });

  it("集中練習モードとループ再生が正しく機能する", () => {
    const speech = new MockSpeechPort();
    const sound = new MockSoundCuePort();
    const settings = {
      ...createDefaultSettings(0),
      focusOnly: true,
      loop: true,
    };
    const engine = new PracticeEngine(settings, { speech, soundCue: sound });

    engine.loadItems([
      { id: "1", question: "通常質問。", answer: "", isFocused: false },
      { id: "2", question: "集中質問。", answer: "集中回答。", isFocused: true },
    ]);
    expect(engine.getSnapshot().playlist).toHaveLength(1);

    engine.start();
    speech.finishCurrent(); // 質問終了
    speech.finishCurrent(); // 回答終了 → ループで先頭へ
    expect(speech.spokenTexts).toEqual(["集中質問。", "集中回答。", "集中質問。"]);
  });

  it("破損したlocalStorage JSONは安全に初期データへフォールバックする", () => {
    const fallback = createFallbackAppData(0);
    const result = parseAppDataSafely("{broken json", fallback);
    expect(result.ok).toBe(false);
    expect(result.data.decks.length).toBeGreaterThan(0);
    expect(result.errorMessage).toBeTruthy();
  });

  it("長文チャンク分割・一括パーサー・AIプロンプト生成が動作する", () => {
    const chunks = splitTextIntoChunks("一文目です。二文目です！\n三文目です？");
    expect(chunks).toEqual(["一文目です。", "二文目です！", "三文目です？"]);

    const parsed = parseBulkQuestions("Q: 志望動機は？\nA: 御社の技術力です。\nQ: 強みは？");
    expect(parsed).toHaveLength(2);
    expect(parsed[1]?.answer).toBe("");

    const prompt = buildAiReviewPrompt(parsed[0]!);
    expect(prompt).toContain("【質問】");
    expect(prompt).toContain("【私の回答】");
  });

  it("URL共有は1デッキを圧縮復元でき、上限超過時は共有不可(canShare=false)になる", () => {
    const smallDeck: Deck = {
      id: "d1",
      title: "テスト",
      updatedAt: "2026-12-15T00:00:00.000Z",
      items: [{ id: "1", question: "質問", answer: "回答", isFocused: false }],
    };
    const okRes = buildShareUrl(smallDeck, "https://example.com/practice/");
    expect(okRes.canShare).toBe(true);
    expect(okRes.url).toBeTruthy();

    const hash = "#" + okRes.url!.split("#")[1]!;
    const decoded = decodeDeckFromShareHash(hash);
    expect(decoded.ok).toBe(true);
    expect(decoded.deck?.title).toBe("テスト");

    const hugeDeck: Deck = {
      ...smallDeck,
      items: Array.from({ length: 120 }, (_, i) => ({
        id: `q-${i}`,
        question: `非常に長い面接の質問テキストです。バリエーション番号${i}について具体的に説明してください。`,
        answer: `これは非常に長い模範回答テキストです。プロジェクト番号${i}での経験や数値成果を詳細に語ります。`,
        isFocused: i % 2 === 0,
      })),
    };
    const ngRes = buildShareUrl(hugeDeck, "https://example.com/practice/", 2000);
    expect(ngRes.canShare).toBe(false);
    expect(ngRes.disabledReason).toContain("自分用の練習・JSON保存はそのまま利用できます");
  });
});
