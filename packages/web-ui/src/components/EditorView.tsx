import React, { useMemo, useState } from "react";
import {
  buildAiReviewPrompt,
  buildShareUrl,
  parseBulkQuestions,
  type Deck,
  type FeatureFlags,
  type QuestionItem,
} from "@interview-app/core";

interface Props {
  decks: Deck[];
  activeDeck: Deck;
  flags: FeatureFlags;
  onAddDeck: (title: string) => void;
  onDeleteDeck: (deckId: string) => void;
  onUpdateDeckItems: (items: QuestionItem[]) => void;
  onExportJson: () => void;
  onImportJson: (raw: string, merge: boolean) => void;
  onCopyText: (text: string, label: string) => void;
}

export const EditorView: React.FC<Props> = ({
  decks,
  activeDeck,
  flags,
  onAddDeck,
  onDeleteDeck,
  onUpdateDeckItems,
  onExportJson,
  onImportJson,
  onCopyText,
}) => {
  const [newDeckTitle, setNewDeckTitle] = useState("");
  const [questionInput, setQuestionInput] = useState("");
  const [answerInput, setAnswerInput] = useState("");
  const [bulkText, setBulkText] = useState("");
  const [showBulk, setShowBulk] = useState(false);

  const shareInfo = useMemo(
    () => buildShareUrl(activeDeck, window.location.href),
    [activeDeck]
  );

  const handleAddItem = () => {
    if (!questionInput.trim()) return;
    const nextItem: QuestionItem = {
      id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      question: questionInput.trim(),
      answer: answerInput.trim(),
      isFocused: false,
    };
    onUpdateDeckItems([...activeDeck.items, nextItem]);
    setQuestionInput("");
    setAnswerInput("");
  };

  const handleBulkImport = () => {
    const parsed = parseBulkQuestions(bulkText);
    if (parsed.length === 0) return;
    onUpdateDeckItems([...activeDeck.items, ...parsed]);
    setBulkText("");
    setShowBulk(false);
  };

  const moveItem = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= activeDeck.items.length) return;
    const copy = [...activeDeck.items];
    const tmp = copy[index]!;
    copy[index] = copy[target]!;
    copy[target] = tmp;
    onUpdateDeckItems(copy);
  };

  const toggleFocus = (id: string) => {
    onUpdateDeckItems(
      activeDeck.items.map((it) =>
        it.id === id ? { ...it, isFocused: !it.isFocused } : it
      )
    );
  };

  const updateItemField = (
    id: string,
    field: "question" | "answer",
    value: string
  ) => {
    onUpdateDeckItems(
      activeDeck.items.map((it) =>
        it.id === id ? { ...it, [field]: value } : it
      )
    );
  };

  const removeItem = (id: string) => {
    onUpdateDeckItems(activeDeck.items.filter((it) => it.id !== id));
  };

  return (
    <div className="panel">
      {/* デッキ管理 */}
      {flags.allowEdit && (
        <div className="card">
          <div className="card-label">
            <span>質問セット（デッキ）管理</span>
          </div>
          <div className="row">
            <input
              className="input"
              style={{ flex: 1 }}
              placeholder="新しいデッキ名（例：最終面接用）"
              value={newDeckTitle}
              onChange={(e) => setNewDeckTitle(e.target.value)}
            />
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={!newDeckTitle.trim()}
              onClick={() => {
                onAddDeck(newDeckTitle.trim());
                setNewDeckTitle("");
              }}
            >
              追加
            </button>
            {decks.length > 1 && (
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() => onDeleteDeck(activeDeck.id)}
              >
                現在のデッキを削除
              </button>
            )}
          </div>
        </div>
      )}

      {/* 共有・JSON入出力 */}
      {(flags.allowShare || flags.allowExport) && (
        <div className="card">
          <div className="card-label">
            <span>共有・バックアップ</span>
          </div>
          <div className="row">
            {flags.allowShare && (
              <button
                type="button"
                className="btn btn-accent btn-sm"
                disabled={!shareInfo.canShare}
                onClick={() => {
                  if (shareInfo.url) {
                    onCopyText(shareInfo.url, "共有URLをコピーしました");
                  }
                }}
              >
                このデッキをURL共有
              </button>
            )}
            {flags.allowExport && (
              <>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={onExportJson}
                >
                  JSONエクスポート
                </button>
                <label className="btn btn-sm" style={{ margin: 0 }}>
                  JSONインポート
                  <input
                    type="file"
                    accept="application/json"
                    style={{ display: "none" }}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = () => {
                        if (typeof reader.result === "string") {
                          onImportJson(reader.result, false);
                        }
                      };
                      reader.readAsText(file);
                      e.target.value = "";
                    }}
                  />
                </label>
              </>
            )}
          </div>
          {flags.allowShare && !shareInfo.canShare && shareInfo.disabledReason && (
            <div className="banner warn" style={{ marginTop: 10, marginBottom: 0 }}>
              {shareInfo.disabledReason}
            </div>
          )}
        </div>
      )}

      {/* 質問の新規登録・一括取り込み */}
      {flags.allowEdit && (
        <div className="card">
          <div className="card-label">
            <span>質問を追加</span>
            {flags.allowBulkImport && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setShowBulk((v) => !v)}
              >
                {showBulk ? "1件ずつ入力に戻る" : "テキスト一括取り込み"}
              </button>
            )}
          </div>

          {showBulk ? (
            <div>
              <textarea
                className="textarea"
                placeholder={"Q: 志望動機は？\nA: 御社の...\n\nまたはスプレッドシートのタブ区切りコピペに対応"}
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
              />
              <div className="row" style={{ marginTop: 8 }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={!bulkText.trim()}
                  onClick={handleBulkImport}
                >
                  一括追加する
                </button>
              </div>
            </div>
          ) : (
            <div>
              <div className="field">
                <label>質問文（必須）</label>
                <textarea
                  className="textarea"
                  placeholder="例：あなたの強みを教えてください。"
                  value={questionInput}
                  onChange={(e) => setQuestionInput(e.target.value)}
                />
              </div>
              <div className="field">
                <label>自分の回答（空欄でも可）</label>
                <textarea
                  className="textarea"
                  placeholder="回答メモ（空欄のままでも練習できます）"
                  value={answerInput}
                  onChange={(e) => setAnswerInput(e.target.value)}
                />
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={!questionInput.trim()}
                onClick={handleAddItem}
              >
                質問を追加
              </button>
            </div>
          )}
        </div>
      )}

      {/* 登録済み質問リスト */}
      {activeDeck.items.map((item, idx) => (
        <div className="card" key={item.id}>
          <div className="card-label">
            <span>#{idx + 1}</span>
            <div className="row">
              <button
                type="button"
                className={`toggle-chip ${item.isFocused ? "on" : ""}`}
                onClick={() => toggleFocus(item.id)}
              >
                {item.isFocused ? "★集中" : "☆集中"}
              </button>
              {flags.allowAiCopy && (
                <button
                  type="button"
                  className="btn btn-sm btn-accent"
                  onClick={() =>
                    onCopyText(
                      buildAiReviewPrompt(item),
                      "AI添削用プロンプト付きでコピーしました"
                    )
                  }
                >
                  AI添削コピー
                </button>
              )}
              {flags.allowEdit && (
                <>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={idx === 0}
                    onClick={() => moveItem(idx, -1)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={idx === activeDeck.items.length - 1}
                    onClick={() => moveItem(idx, 1)}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={() => removeItem(item.id)}
                  >
                    削除
                  </button>
                </>
              )}
            </div>
          </div>

          {flags.allowEdit ? (
            <>
              <textarea
                className="textarea"
                style={{ marginBottom: 6, minHeight: 54 }}
                value={item.question}
                onChange={(e) => updateItemField(item.id, "question", e.target.value)}
              />
              <textarea
                className="textarea"
                style={{ minHeight: 64 }}
                placeholder="回答（任意）"
                value={item.answer}
                onChange={(e) => updateItemField(item.id, "answer", e.target.value)}
              />
            </>
          ) : (
            <>
              <p className="question-text" style={{ marginBottom: 6 }}>
                {item.question}
              </p>
              <p className="answer-text">
                {item.answer.trim() || "（回答は登録されていません）"}
              </p>
            </>
          )}
        </div>
      ))}
    </div>
  );
};
