import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  createFallbackAppData,
  DEBUG,
  decodeDeckFromShareHash,
  InMemoryDebugLogger,
  parseAppDataSafely,
  parseDeckSafely,
  PracticeEngine,
  type AppPersistedData,
  type Deck,
  type EngineSnapshot,
  type FeatureFlags,
  type PracticeSettings,
  type QuestionItem,
  type SpeechVoiceInfo,
} from "@interview-app/core";
import { LocalStorageAdapter } from "./adapters/LocalStorageAdapter";
import { WebAudioCueAdapter } from "./adapters/WebAudioCueAdapter";
import { WebSpeechAdapter } from "./adapters/WebSpeechAdapter";
import { downloadDebugLog } from "./adapters/debugDownload";
import { EditorView } from "./components/EditorView";
import { PracticeView } from "./components/PracticeView";
import { SettingsView } from "./components/SettingsView";

export interface AppMountConfig {
  flags: FeatureFlags;
  presetUrl: string | null;
  storageKey: string;
}

export const App: React.FC<{ config: AppMountConfig }> = ({ config }) => {
  const loggerRef = useRef(new InMemoryDebugLogger());
  const storageRef = useRef(new LocalStorageAdapter(config.storageKey));
  const speechRef = useRef(new WebSpeechAdapter(loggerRef.current));
  const soundRef = useRef(new WebAudioCueAdapter());

  const [tab, setTab] = useState<"practice" | "editor" | "settings">("practice");
  const [toast, setToast] = useState<string | null>(null);
  const [voices, setVoices] = useState<SpeechVoiceInfo[]>([]);

  const [appData, setAppData] = useState<AppPersistedData>(() => {
    const fallback = createFallbackAppData(config.flags.defaultThinkingSec);
    const parsed = parseAppDataSafely(storageRef.current.load(), fallback);
    if (!parsed.ok && parsed.errorMessage) {
      loggerRef.current.warn("Storage", parsed.errorMessage);
    }
    return parsed.data;
  });

  const engineRef = useRef<PracticeEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new PracticeEngine(appData.settings, {
      speech: speechRef.current,
      soundCue: soundRef.current,
      logger: loggerRef.current,
    });
  }

  const [snapshot, setSnapshot] = useState<EngineSnapshot>(() =>
    engineRef.current!.getSnapshot()
  );

  const activeDeck: Deck = useMemo(() => {
    return (
      appData.decks.find((d) => d.id === appData.activeDeckId) ??
      appData.decks[0]!
    );
  }, [appData]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2600);
  };

  // 1) Engine購読 & 画面離脱時の安全な音声停止
  useEffect(() => {
    const engine = engineRef.current!;
    const unsubscribe = engine.subscribe(setSnapshot);

    const onVisibility = () => {
      if (document.hidden) engine.handleInterrupt();
    };
    const onUnload = () => engine.handleInterrupt();

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("beforeunload", onUnload);

    return () => {
      unsubscribe();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("beforeunload", onUnload);
      engine.handleInterrupt();
    };
  }, []);

  // 2) ボイス一覧取得（Chrome等は非同期で voiceschanged が発火）
  useEffect(() => {
    const refreshVoices = () => setVoices(speechRef.current.getVoices());
    refreshVoices();
    if ("speechSynthesis" in window) {
      window.speechSynthesis.addEventListener("voiceschanged", refreshVoices);
      return () => {
        window.speechSynthesis.removeEventListener("voiceschanged", refreshVoices);
      };
    }
  }, []);

  // 3) 記事別プリセットJSON読み込み & URL共有ハッシュ復元
  useEffect(() => {
    const hashRes = decodeDeckFromShareHash(window.location.hash);
    if (hashRes.ok && hashRes.deck) {
      const sharedDeck: Deck = {
        ...hashRes.deck,
        id: `shared-${Date.now()}`,
        title: `${hashRes.deck.title}（共有）`,
      };
      setAppData((prev) => ({
        ...prev,
        activeDeckId: sharedDeck.id,
        decks: [sharedDeck, ...prev.decks],
      }));
      showToast("共有された質問デッキを読み込みました");
      return;
    }

    if (config.presetUrl && !storageRef.current.load()) {
      fetch(config.presetUrl)
        .then((res) => (res.ok ? res.json() : Promise.reject(res.status)))
        .then((json) => {
          const parsed = parseDeckSafely(json);
          if (parsed.ok && parsed.data) {
            const presetDeck = parsed.data;
            setAppData((prev) => ({
              ...prev,
              activeDeckId: presetDeck.id,
              decks: [presetDeck],
            }));
            loggerRef.current.info("Preset", "Loaded preset JSON", config.presetUrl);
          }
        })
        .catch((err) => {
          loggerRef.current.warn("Preset", "Failed to load preset JSON", String(err));
        });
    }
  }, [config.presetUrl]);

  // 4) デッキ切替・アイテム変更をEngineへ反映 & localStorage自動保存
  useEffect(() => {
    engineRef.current?.loadItems(activeDeck.items);
  }, [activeDeck]);

  useEffect(() => {
    engineRef.current?.updateSettings(appData.settings);
  }, [appData.settings]);

  useEffect(() => {
    storageRef.current.save(JSON.stringify(appData));
  }, [appData]);

  const updateSettings = (patch: Partial<PracticeSettings>) => {
    setAppData((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...patch },
    }));
  };

  const updateActiveDeckItems = (items: QuestionItem[]) => {
    setAppData((prev) => ({
      ...prev,
      decks: prev.decks.map((d) =>
        d.id === activeDeck.id
          ? { ...d, items, updatedAt: new Date().toISOString() }
          : d
      ),
    }));
  };

  const handleCopyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(label);
    } catch {
      showToast("コピーに失敗しました（ブラウザ権限をご確認ください）");
    }
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(appData, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `interview-decks-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("JSONをエクスポートしました");
  };

  const handleImportJson = (raw: string) => {
    const parsed = parseAppDataSafely(raw, appData);
    if (!parsed.ok) {
      showToast(parsed.errorMessage ?? "JSONの読み込みに失敗しました");
      return;
    }
    setAppData(parsed.data);
    showToast("JSONデータを復元しました");
  };

  return (
    <div className="app-shell">
      <header className="app-header">
        <h2 className="app-title">面接練習アプリ</h2>
        <select
          className="deck-select"
          value={activeDeck.id}
          onChange={(e) =>
            setAppData((prev) => ({ ...prev, activeDeckId: e.target.value }))
          }
        >
          {appData.decks.map((d) => (
            <option key={d.id} value={d.id}>
              {d.title} ({d.items.length})
            </option>
          ))}
        </select>
      </header>

      <nav className="tab-bar">
        <button
          type="button"
          className={`tab-btn ${tab === "practice" ? "active" : ""}`}
          onClick={() => setTab("practice")}
        >
          練習
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === "editor" ? "active" : ""}`}
          onClick={() => setTab("editor")}
        >
          質問一覧・編集
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === "settings" ? "active" : ""}`}
          onClick={() => setTab("settings")}
        >
          設定
        </button>
      </nav>

      {tab === "practice" && (
        <PracticeView
          snapshot={snapshot}
          settings={appData.settings}
          flags={config.flags}
          onUpdateSettings={updateSettings}
          onStart={() => engineRef.current?.start()}
          onPause={() => engineRef.current?.pause()}
          onResume={() => engineRef.current?.resume()}
          onStop={() => engineRef.current?.stop()}
          onPrev={() => engineRef.current?.prev()}
          onNext={() => engineRef.current?.next()}
          onSpeakQuestion={() => engineRef.current?.speakQuestion()}
          onSpeakAnswer={() => engineRef.current?.speakAnswer()}
          onSkipThinking={() => engineRef.current?.skipThinking()}
          onCopyText={handleCopyText}
        />
      )}

      {tab === "editor" && (
        <EditorView
          decks={appData.decks}
          activeDeck={activeDeck}
          flags={config.flags}
          onAddDeck={(title) => {
            const nextDeck: Deck = {
              id: `deck-${Date.now()}`,
              title,
              items: [],
              updatedAt: new Date().toISOString(),
            };
            setAppData((prev) => ({
              ...prev,
              activeDeckId: nextDeck.id,
              decks: [...prev.decks, nextDeck],
            }));
          }}
          onDeleteDeck={(deckId) => {
            setAppData((prev) => {
              const remaining = prev.decks.filter((d) => d.id !== deckId);
              if (remaining.length === 0) return prev;
              return {
                ...prev,
                activeDeckId: remaining[0]!.id,
                decks: remaining,
              };
            });
          }}
          onUpdateDeckItems={updateActiveDeckItems}
          onExportJson={handleExportJson}
          onImportJson={handleImportJson}
          onCopyText={handleCopyText}
        />
      )}

      {tab === "settings" && (
        <SettingsView
          settings={appData.settings}
          voices={voices}
          onUpdateSettings={updateSettings}
        />
      )}

      {toast && <div className="toast">{toast}</div>}

      {/* === DEBUG LOG BLOCK: BEGIN === */}
      {DEBUG && (
        <div className="debug-bar">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => downloadDebugLog(loggerRef.current)}
          >
            Debug Log DL (.txt)
          </button>
        </div>
      )}
      {/* === DEBUG LOG BLOCK: END === */}
    </div>
  );
};
