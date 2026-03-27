import React, { useState, useRef, useEffect } from "react";

const SESSION_ID = crypto.randomUUID();

// ツールアイコンのマッピング
const TOOL_ICONS = {
  browser_navigate: "\u{1F310}",
  browser_click: "\u{1F5B1}",
  browser_type: "\u{2328}",
  browser_snapshot: "\u{1F4CB}",
  browser_take_screenshot: "\u{1F4F7}",
  browser_scroll: "\u{2195}",
  browser_go_back: "\u{2B05}",
  browser_go_forward: "\u{27A1}",
  browser_press_key: "\u{1F3B9}",
  browser_select_option: "\u{1F4DD}",
  browser_hover: "\u{1F4A8}",
};

function App() {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [steps, setSteps] = useState([]);
  const [statusText, setStatusText] = useState("");
  const [liveScreenshot, setLiveScreenshot] = useState(null);
  const bottomRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, steps]);

  const sendMessage = async () => {
    const text = input.trim();
    if (!text || loading) return;

    setInput("");
    setMessages((prev) => [...prev, { role: "user", text }]);
    setLoading(true);
    setSteps([]);
    setStatusText("接続中...");
    setLiveScreenshot(null);

    try {
      const res = await fetch("/api/chat/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: SESSION_ID, message: text }),
      });

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          try {
            const event = JSON.parse(line.slice(6));
            handleSSEEvent(event);
          } catch {
            // ignore parse errors
          }
        }
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { role: "assistant", text: `\u274C \u901A\u4FE1\u30A8\u30E9\u30FC: ${err.message}` },
      ]);
    } finally {
      setLoading(false);
      setSteps([]);
      setStatusText("");
    }
  };

  const handleSSEEvent = (event) => {
    switch (event.type) {
      case "status":
        setStatusText(event.message);
        break;

      case "thinking":
        setStatusText(event.message);
        break;

      case "tool_start":
        setSteps((prev) => [
          ...prev,
          {
            step: event.step,
            tool: event.tool,
            label: event.label,
            status: "running",
          },
        ]);
        setStatusText(`Step ${event.step}: ${event.label}`);
        break;

      case "tool_done":
        setSteps((prev) =>
          prev.map((s) =>
            s.step === event.step
              ? { ...s, status: event.success ? "done" : "error" }
              : s
          )
        );
        break;

      case "screenshot":
        setLiveScreenshot(event.data);
        break;

      case "reply":
        setMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            text: event.message,
            screenshot: event.screenshot || liveScreenshot || null,
            totalSteps: event.totalSteps,
          },
        ]);
        setLiveScreenshot(null);
        break;

      case "error":
        setMessages((prev) => [
          ...prev,
          { role: "assistant", text: `\u274C \u30A8\u30E9\u30FC: ${event.message}` },
        ]);
        break;

      case "done":
        break;
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const examplePrompts = [
    "https://example.com \u3092\u958B\u3044\u3066",
    "Google\u3067\u300CPlaywright MCP\u300D\u3092\u691C\u7D22\u3057\u3066",
    "YouTube\u3067\u732B\u306E\u52D5\u753B\u3092\u63A2\u3057\u3066",
    "Amazon\u3067\u300C\u30EF\u30A4\u30E4\u30EC\u30B9\u30A4\u30E4\u30DB\u30F3\u300D\u3092\u691C\u7D22\u3057\u3066",
  ];

  return (
    <div style={styles.container}>
      {/* ヘッダー */}
      <header style={styles.header}>
        <div style={styles.headerLeft}>
          <h1 style={styles.title}>NL Browser Automation</h1>
          <span style={styles.badge}>Playwright MCP</span>
        </div>
        <p style={styles.subtitle}>
          \u81EA\u7136\u8A00\u8A9E\u3060\u3051\u3067\u30D6\u30E9\u30A6\u30B6\u3092\u64CD\u4F5C
        </p>
      </header>

      {/* メインコンテンツ */}
      <div style={styles.main}>
        {/* チャットエリア */}
        <div style={styles.chatArea}>
          {messages.length === 0 && !loading && (
            <div style={styles.empty}>
              <div style={styles.emptyIcon}>{"\u{1F310}"}</div>
              <h2 style={styles.emptyTitle}>
                {"\u4F55\u3092\u3057\u307E\u3057\u3087\u3046\u304B\uFF1F"}
              </h2>
              <p style={styles.emptyDesc}>
                {"\u65E5\u672C\u8A9E\u3067\u30D6\u30E9\u30A6\u30B6\u64CD\u4F5C\u3092\u6307\u793A\u3057\u3066\u304F\u3060\u3055\u3044"}
              </p>
              <div style={styles.exampleGrid}>
                {examplePrompts.map((prompt, i) => (
                  <button
                    key={i}
                    style={styles.exampleBtn}
                    onClick={() => {
                      setInput(prompt);
                      inputRef.current?.focus();
                    }}
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((msg, i) => (
            <div
              key={i}
              style={{
                ...styles.messageRow,
                justifyContent:
                  msg.role === "user" ? "flex-end" : "flex-start",
              }}
            >
              <div
                style={{
                  ...styles.message,
                  ...(msg.role === "user"
                    ? styles.userMsg
                    : styles.assistantMsg),
                }}
              >
                <div style={styles.roleLabel}>
                  {msg.role === "user" ? "You" : "AI Agent"}
                  {msg.totalSteps > 0 && (
                    <span style={styles.stepBadge}>
                      {msg.totalSteps} steps
                    </span>
                  )}
                </div>
                <div style={styles.messageText}>{msg.text}</div>
                {msg.screenshot && (
                  <img
                    src={`data:image/png;base64,${msg.screenshot}`}
                    alt="\u30B9\u30AF\u30EA\u30FC\u30F3\u30B7\u30E7\u30C3\u30C8"
                    style={styles.screenshot}
                  />
                )}
              </div>
            </div>
          ))}

          {/* ローディング中のステップ表示 */}
          {loading && (
            <div style={styles.messageRow}>
              <div style={{ ...styles.message, ...styles.assistantMsg }}>
                <div style={styles.roleLabel}>AI Agent</div>

                {/* ステップリスト */}
                {steps.length > 0 && (
                  <div style={styles.stepList}>
                    {steps.map((s) => (
                      <div key={s.step} style={styles.stepItem}>
                        <span style={styles.stepIcon}>
                          {s.status === "running"
                            ? "\u{23F3}"
                            : s.status === "done"
                              ? "\u2705"
                              : "\u274C"}
                        </span>
                        <span style={styles.stepToolIcon}>
                          {TOOL_ICONS[s.tool] || "\u{1F527}"}
                        </span>
                        <span style={styles.stepLabel}>{s.label}</span>
                      </div>
                    ))}
                  </div>
                )}

                {/* ライブスクリーンショット */}
                {liveScreenshot && (
                  <img
                    src={`data:image/png;base64,${liveScreenshot}`}
                    alt="\u30E9\u30A4\u30D6\u30D7\u30EC\u30D3\u30E5\u30FC"
                    style={{ ...styles.screenshot, opacity: 0.8 }}
                  />
                )}

                <div style={styles.statusBar}>
                  <span style={styles.spinner} />
                  <span>{statusText}</span>
                </div>
              </div>
            </div>
          )}

          <div ref={bottomRef} />
        </div>
      </div>

      {/* 入力エリア */}
      <div style={styles.inputArea}>
        <div style={styles.inputWrapper}>
          <textarea
            ref={inputRef}
            style={styles.input}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={"\u4F8B: Google\u3067\u300C\u4ECA\u65E5\u306E\u5929\u6C17\u300D\u3092\u691C\u7D22\u3057\u3066"}
            rows={1}
            disabled={loading}
          />
          <button
            style={{
              ...styles.button,
              ...(loading || !input.trim() ? styles.buttonDisabled : {}),
            }}
            onClick={sendMessage}
            disabled={loading || !input.trim()}
          >
            {loading ? "\u2026" : "\u2191"}
          </button>
        </div>
        <p style={styles.hint}>
          Enter \u3067\u9001\u4FE1 / Shift+Enter \u3067\u6539\u884C
        </p>
      </div>
    </div>
  );
}

// --- Styles ---

const styles = {
  container: {
    display: "flex",
    flexDirection: "column",
    height: "100vh",
    fontFamily:
      "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Hiragino Sans', sans-serif",
    background: "#0a0a0f",
    color: "#e4e4e7",
  },
  header: {
    padding: "12px 24px",
    borderBottom: "1px solid #1a1a2e",
    background: "#0f0f1a",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
  },
  headerLeft: {
    display: "flex",
    alignItems: "center",
    gap: "12px",
  },
  title: {
    margin: 0,
    fontSize: "18px",
    fontWeight: 700,
    color: "#a78bfa",
  },
  badge: {
    fontSize: "10px",
    padding: "2px 8px",
    borderRadius: "999px",
    background: "#7c3aed22",
    color: "#a78bfa",
    border: "1px solid #7c3aed44",
    fontWeight: 600,
  },
  subtitle: {
    margin: 0,
    fontSize: "12px",
    color: "#52525b",
  },
  main: {
    flex: 1,
    overflow: "hidden",
    display: "flex",
  },
  chatArea: {
    flex: 1,
    overflowY: "auto",
    padding: "20px 24px",
  },

  // Empty state
  empty: {
    textAlign: "center",
    marginTop: "80px",
  },
  emptyIcon: {
    fontSize: "48px",
    marginBottom: "16px",
  },
  emptyTitle: {
    fontSize: "20px",
    fontWeight: 600,
    color: "#e4e4e7",
    marginBottom: "8px",
  },
  emptyDesc: {
    fontSize: "14px",
    color: "#52525b",
    marginBottom: "32px",
  },
  exampleGrid: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: "8px",
    maxWidth: "500px",
    margin: "0 auto",
  },
  exampleBtn: {
    padding: "12px 16px",
    borderRadius: "12px",
    border: "1px solid #1a1a2e",
    background: "#0f0f1a",
    color: "#a1a1aa",
    fontSize: "13px",
    cursor: "pointer",
    textAlign: "left",
    transition: "all 0.2s",
  },

  // Messages
  messageRow: {
    display: "flex",
    marginBottom: "16px",
  },
  message: {
    padding: "14px 18px",
    borderRadius: "16px",
    maxWidth: "80%",
    fontSize: "14px",
    lineHeight: "1.7",
  },
  userMsg: {
    background: "#7c3aed",
    color: "#fff",
    borderBottomRightRadius: "4px",
  },
  assistantMsg: {
    background: "#141420",
    border: "1px solid #1a1a2e",
    borderBottomLeftRadius: "4px",
    minWidth: "300px",
  },
  roleLabel: {
    fontSize: "11px",
    color: "#71717a",
    marginBottom: "6px",
    fontWeight: 600,
    textTransform: "uppercase",
    letterSpacing: "0.5px",
    display: "flex",
    alignItems: "center",
    gap: "8px",
  },
  stepBadge: {
    fontSize: "10px",
    padding: "1px 6px",
    borderRadius: "999px",
    background: "#7c3aed22",
    color: "#a78bfa",
  },
  messageText: {
    whiteSpace: "pre-wrap",
    wordBreak: "break-word",
  },
  screenshot: {
    marginTop: "12px",
    maxWidth: "100%",
    borderRadius: "8px",
    border: "1px solid #27272a",
  },

  // Steps
  stepList: {
    display: "flex",
    flexDirection: "column",
    gap: "6px",
    marginBottom: "12px",
  },
  stepItem: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    fontSize: "13px",
    color: "#a1a1aa",
    padding: "4px 0",
  },
  stepIcon: {
    fontSize: "14px",
    width: "20px",
    textAlign: "center",
  },
  stepToolIcon: {
    fontSize: "13px",
  },
  stepLabel: {
    fontSize: "13px",
  },

  // Status
  statusBar: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    color: "#a78bfa",
    fontSize: "13px",
    fontStyle: "italic",
  },
  spinner: {
    display: "inline-block",
    width: "12px",
    height: "12px",
    border: "2px solid #7c3aed44",
    borderTopColor: "#a78bfa",
    borderRadius: "50%",
    animation: "spin 0.8s linear infinite",
  },

  // Input
  inputArea: {
    padding: "12px 24px 16px",
    borderTop: "1px solid #1a1a2e",
    background: "#0f0f1a",
  },
  inputWrapper: {
    display: "flex",
    gap: "8px",
    alignItems: "flex-end",
    background: "#141420",
    borderRadius: "16px",
    border: "1px solid #27272a",
    padding: "4px 4px 4px 16px",
  },
  input: {
    flex: 1,
    padding: "10px 0",
    border: "none",
    background: "transparent",
    color: "#e4e4e7",
    fontSize: "14px",
    resize: "none",
    outline: "none",
    fontFamily: "inherit",
  },
  button: {
    width: "36px",
    height: "36px",
    borderRadius: "12px",
    border: "none",
    background: "#7c3aed",
    color: "#fff",
    fontSize: "18px",
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    transition: "background 0.2s",
  },
  buttonDisabled: {
    background: "#27272a",
    color: "#52525b",
    cursor: "not-allowed",
  },
  hint: {
    textAlign: "center",
    fontSize: "11px",
    color: "#3f3f46",
    marginTop: "8px",
  },
};

// CSS animation for spinner
const styleSheet = document.createElement("style");
styleSheet.textContent = `
  @keyframes spin {
    to { transform: rotate(360deg); }
  }
  textarea::placeholder {
    color: #3f3f46;
  }
  button:hover:not(:disabled) {
    filter: brightness(1.15);
  }
  .example-btn:hover {
    border-color: #7c3aed44 !important;
    color: #e4e4e7 !important;
  }
`;
document.head.appendChild(styleSheet);

export default App;
