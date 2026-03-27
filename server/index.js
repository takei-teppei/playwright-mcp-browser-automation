import express from "express";
import cors from "cors";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const app = express();
app.use(cors());
app.use(express.json({ limit: "50mb" }));

// --- 設定 ---

const OLLAMA_BASE_URL = process.env.OLLAMA_BASE_URL || "http://localhost:11434";
const MODEL_NAME = process.env.MODEL_NAME || "qwen2.5:7b";

// --- MCP Client ---

let mcpClient = null;
let mcpTools = [];

async function initMCP() {
  const transport = new StdioClientTransport({
    command: "npx",
    args: ["@playwright/mcp@latest", "--headless"],
  });

  mcpClient = new Client({ name: "nl-browser-automation", version: "1.0.0" });
  await mcpClient.connect(transport);

  const { tools } = await mcpClient.listTools();
  mcpTools = tools;

  console.log(
    "MCP Tools available:",
    tools.map((t) => t.name)
  );
}

async function callMCPTool(name, args) {
  console.log(`[MCP] Calling: ${name}`, JSON.stringify(args));
  return await mcpClient.callTool({ name, arguments: args });
}

// --- パターンマッチングによる計画生成 ---
// 7Bモデルの日本語JSON出力が不安定なため、よくあるパターンはルールベースで処理し、
// LLMは意図の分類のみに使う

function parseUserIntent(message) {
  const msg = message.trim();

  // パターン: URL を開いて
  const urlMatch = msg.match(/(https?:\/\/[^\s]+)\s*(を|に)?\s*(開|アクセス|移動|見)/);
  if (urlMatch) {
    return {
      type: "open",
      url: urlMatch[1],
      summary: `${urlMatch[1]} を開きます`,
    };
  }

  // パターン: 〇〇で△△を検索
  const searchPatterns = [
    /(?:YouTube|ユーチューブ|youtube)で[「「]?(.+?)[」」]?を?(検索|探|調べ|見つけ|search)/i,
    /(?:YouTube|ユーチューブ|youtube)で(.+?)(?:の動画|の映像|を見|を探)/i,
    /(?:Google|グーグル|google)で[「「]?(.+?)[」」]?を?(検索|探|調べ|search)/i,
    /(?:Amazon|アマゾン|amazon)で[「「]?(.+?)[」」]?を?(検索|探|調べ|search)/i,
  ];

  for (const pattern of searchPatterns) {
    const match = msg.match(pattern);
    if (match) {
      const query = match[1].trim();
      let site, url;

      if (/youtube|ユーチューブ/i.test(msg)) {
        site = "YouTube";
        url = "https://www.youtube.com";
      } else if (/amazon|アマゾン/i.test(msg)) {
        site = "Amazon";
        url = "https://www.amazon.co.jp";
      } else {
        site = "Google";
        url = "https://www.google.com";
      }

      return {
        type: "search",
        site,
        url,
        query,
        summary: `${site}で「${query}」を検索します`,
      };
    }
  }

  // パターン: 〇〇を検索して（サイト指定なし → Google）
  const genericSearch = msg.match(/[「「]?(.+?)[」」]?を?(検索|探|調べ|search)/i);
  if (genericSearch) {
    const query = genericSearch[1].trim();
    return {
      type: "search",
      site: "Google",
      url: "https://www.google.com",
      query,
      summary: `Googleで「${query}」を検索します`,
    };
  }

  // パターン: 〇〇を開いて（サイト名）
  const siteMap = {
    youtube: "https://www.youtube.com",
    ユーチューブ: "https://www.youtube.com",
    google: "https://www.google.com",
    グーグル: "https://www.google.com",
    amazon: "https://www.amazon.co.jp",
    アマゾン: "https://www.amazon.co.jp",
    twitter: "https://www.x.com",
    ツイッター: "https://www.x.com",
    github: "https://www.github.com",
    yahoo: "https://www.yahoo.co.jp",
    ヤフー: "https://www.yahoo.co.jp",
  };

  for (const [name, url] of Object.entries(siteMap)) {
    if (msg.toLowerCase().includes(name)) {
      if (/開|アクセス|移動|見せ|表示/.test(msg)) {
        return {
          type: "open",
          url,
          summary: `${name} を開きます`,
        };
      }
    }
  }

  // パターン: スクロール
  if (/下に?(スクロール|scroll)/i.test(msg)) {
    return { type: "scroll", direction: "down", summary: "下にスクロールします" };
  }
  if (/上に?(スクロール|scroll)/i.test(msg)) {
    return { type: "scroll", direction: "up", summary: "上にスクロールします" };
  }

  // パターン: 戻る
  if (/戻|back/i.test(msg)) {
    return { type: "back", summary: "前のページに戻ります" };
  }

  // パターン: クリック
  const clickMatch = msg.match(/[「「]?(.+?)[」」]?を?(クリック|click|押|タップ)/i);
  if (clickMatch) {
    return {
      type: "click",
      target: clickMatch[1].trim(),
      summary: `「${clickMatch[1].trim()}」をクリックします`,
    };
  }

  // パターンに一致しない場合 → LLM で解析
  return null;
}

// 意図から実行ステップに変換
function intentToSteps(intent) {
  switch (intent.type) {
    case "open":
      return [
        { action: "navigate", url: intent.url },
        { action: "wait", ms: 2000 },
        { action: "snapshot" },
        { action: "screenshot" },
      ];

    case "search":
      return [
        { action: "navigate", url: intent.url },
        { action: "wait", ms: 2000 },
        { action: "snapshot" },
        { action: "type", text: intent.query, ref: "SEARCH_INPUT" },
        { action: "wait", ms: 500 },
        { action: "presskey", key: "Enter" },
        { action: "wait", ms: 3000 },
        { action: "snapshot" },
        { action: "screenshot" },
      ];

    case "scroll":
      return [
        { action: "scroll", direction: intent.direction },
        { action: "wait", ms: 1000 },
        { action: "screenshot" },
      ];

    case "back":
      return [
        { action: "back" },
        { action: "wait", ms: 2000 },
        { action: "snapshot" },
        { action: "screenshot" },
      ];

    case "click":
      return [
        { action: "snapshot" },
        { action: "click", target: intent.target },
        { action: "wait", ms: 2000 },
        { action: "snapshot" },
        { action: "screenshot" },
      ];

    default:
      return [];
  }
}

// LLM による意図解析（パターンマッチで対応できない場合のフォールバック）
async function classifyWithLLM(message) {
  const prompt = `Classify this Japanese browser command into one category.
Output ONLY one JSON object.

Categories:
- {"type":"open","url":"<url>","summary":"<Japanese summary>"}
- {"type":"search","site":"Google","url":"https://www.google.com","query":"<search term>","summary":"<Japanese summary>"}
- {"type":"search","site":"YouTube","url":"https://www.youtube.com","query":"<search term>","summary":"<Japanese summary>"}
- {"type":"scroll","direction":"down","summary":"<Japanese summary>"}
- {"type":"back","summary":"<Japanese summary>"}
- {"type":"unknown","summary":"<Japanese summary>"}

User command: ${message}`;

  try {
    const body = {
      model: MODEL_NAME,
      messages: [{ role: "user", content: prompt }],
      stream: false,
      format: "json",
    };

    const res = await fetch(`${OLLAMA_BASE_URL}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify(body),
    });

    if (!res.ok) throw new Error("Ollama error");

    const data = await res.json();
    const content = data.message?.content || "{}";
    return JSON.parse(content);
  } catch (err) {
    console.error("[LLM classify] Failed:", err.message);
    return null;
  }
}

// --- スナップショットから入力フィールドのrefを見つける ---

function findSearchInputRef(snapshotText) {
  const lines = snapshotText.split("\n");

  // ref の形式: [ref=e34] のように角括弧内
  const refRegex = /\[ref=(\w+)\]/;

  // 1. combobox/textbox + 検索/search を優先
  for (const line of lines) {
    const refMatch = line.match(refRegex);
    if (refMatch) {
      const lower = line.toLowerCase();
      if (
        (lower.includes("combobox") || lower.includes("textbox")) &&
        (lower.includes("検索") || lower.includes("search"))
      ) {
        console.log("[FindRef] Found search input:", refMatch[1], "in:", line.trim());
        return refMatch[1];
      }
    }
  }

  // 2. combobox/textbox 全般
  for (const line of lines) {
    const refMatch = line.match(refRegex);
    if (refMatch) {
      const lower = line.toLowerCase();
      if (lower.includes("combobox") || lower.includes("textbox")) {
        console.log("[FindRef] Found input field:", refMatch[1], "in:", line.trim());
        return refMatch[1];
      }
    }
  }

  // 3. search ロール
  for (const line of lines) {
    const refMatch = line.match(refRegex);
    if (refMatch) {
      const lower = line.toLowerCase();
      if (lower.includes("searchbox") || (lower.includes("search") && !lower.includes("button"))) {
        console.log("[FindRef] Found search element:", refMatch[1], "in:", line.trim());
        return refMatch[1];
      }
    }
  }

  console.log("[FindRef] No input field found in snapshot");
  return null;
}

// --- クリック対象を見つける ---

function findClickTarget(snapshotText, target) {
  const lines = snapshotText.split("\n");
  const refRegex = /\[ref=(\w+)\]/;
  for (const line of lines) {
    const refMatch = line.match(refRegex);
    if (refMatch && line.includes(target)) {
      console.log("[FindClick] Found:", refMatch[1], "for target:", target);
      return refMatch[1];
    }
  }
  console.log("[FindClick] No element found for target:", target);
  return null;
}

// --- ステップを実行 ---

async function executeStep(step, context, sendEvent) {
  const stepNum = context.stepCount;

  switch (step.action) {
    case "navigate": {
      sendEvent("tool_start", { step: stepNum, tool: "browser_navigate", label: `${step.url} に移動` });
      await callMCPTool("browser_navigate", { url: step.url });
      sendEvent("tool_done", { step: stepNum, tool: "browser_navigate", success: true });
      break;
    }

    case "snapshot": {
      sendEvent("tool_start", { step: stepNum, tool: "browser_snapshot", label: "ページ状態を確認" });
      const result = await callMCPTool("browser_snapshot", {});
      const text = result.content.map((c) => c.text || "").join("\n");
      context.lastSnapshot = text;
      console.log("[Snapshot] Length:", text.length, "chars");
      // デバッグ: スナップショットの最初の500文字を表示
      console.log("[Snapshot] Content preview:", text.substring(0, 1500));
      sendEvent("tool_done", { step: stepNum, tool: "browser_snapshot", success: true });
      break;
    }

    case "type": {
      let ref = step.ref;
      if (ref === "SEARCH_INPUT" && context.lastSnapshot) {
        ref = findSearchInputRef(context.lastSnapshot);
        console.log("[Resolve] SEARCH_INPUT →", ref);
      }
      if (!ref) {
        console.log("[Type] No ref found, skipping");
        sendEvent("tool_done", { step: stepNum, tool: "browser_type", success: false, error: "入力フィールドが見つかりません" });
        break;
      }
      sendEvent("tool_start", { step: stepNum, tool: "browser_type", label: `テキスト入力: "${step.text}"` });
      await callMCPTool("browser_type", { ref, text: step.text });
      sendEvent("tool_done", { step: stepNum, tool: "browser_type", success: true });
      break;
    }

    case "presskey": {
      sendEvent("tool_start", { step: stepNum, tool: "browser_press_key", label: `キー押下: ${step.key}` });
      await callMCPTool("browser_press_key", { key: step.key });
      sendEvent("tool_done", { step: stepNum, tool: "browser_press_key", success: true });
      break;
    }

    case "click": {
      let ref = step.ref;
      if (!ref && step.target && context.lastSnapshot) {
        ref = findClickTarget(context.lastSnapshot, step.target);
        console.log("[Resolve] Click target →", ref);
      }
      if (!ref) {
        sendEvent("tool_done", { step: stepNum, tool: "browser_click", success: false, error: "要素が見つかりません" });
        break;
      }
      sendEvent("tool_start", { step: stepNum, tool: "browser_click", label: `クリック: ${step.target || ref}` });
      await callMCPTool("browser_click", { element: step.target || "element", ref });
      sendEvent("tool_done", { step: stepNum, tool: "browser_click", success: true });
      break;
    }

    case "scroll": {
      sendEvent("tool_start", { step: stepNum, tool: "browser_scroll", label: `スクロール ${step.direction}` });
      // Playwright MCP の browser_scroll はページ全体をスクロール
      await callMCPTool("browser_press_key", {
        key: step.direction === "up" ? "PageUp" : "PageDown",
      });
      sendEvent("tool_done", { step: stepNum, tool: "browser_scroll", success: true });
      break;
    }

    case "back": {
      sendEvent("tool_start", { step: stepNum, tool: "browser_navigate_back", label: "前のページに戻る" });
      await callMCPTool("browser_navigate_back", {});
      sendEvent("tool_done", { step: stepNum, tool: "browser_navigate_back", success: true });
      break;
    }

    case "screenshot": {
      sendEvent("tool_start", { step: stepNum, tool: "browser_take_screenshot", label: "スクリーンショットを撮影" });
      const result = await callMCPTool("browser_take_screenshot", {});
      for (const c of result.content) {
        if (c.type === "image") {
          context.lastScreenshot = c.data;
          sendEvent("screenshot", { data: c.data });
        }
      }
      sendEvent("tool_done", { step: stepNum, tool: "browser_take_screenshot", success: true });
      break;
    }

    case "wait": {
      await new Promise((r) => setTimeout(r, step.ms || 1000));
      context.stepCount--; // wait はステップとしてカウントしない
      break;
    }
  }
}

// --- SSE エンドポイント ---

app.post("/api/chat/stream", async (req, res) => {
  const { sessionId, message } = req.body;

  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  });

  function sendEvent(type, data) {
    res.write(`data: ${JSON.stringify({ type, ...data })}\n\n`);
  }

  try {
    console.log(`\n[Chat] === New request ===`);
    console.log(`[Chat] User message: ${message}`);

    // Phase 1: 意図を解析
    sendEvent("status", { message: "操作を計画中..." });

    let intent = parseUserIntent(message);

    if (!intent) {
      console.log("[Chat] No pattern match, trying LLM...");
      sendEvent("status", { message: "AIで意図を解析中..." });
      intent = await classifyWithLLM(message);
    }

    if (!intent || intent.type === "unknown") {
      sendEvent("reply", {
        message: "すみません、操作を理解できませんでした。以下のように指示してください:\n\n" +
          "- 「YouTubeで猫の動画を探して」\n" +
          "- 「https://example.com を開いて」\n" +
          "- 「Googleで天気を調べて」\n" +
          "- 「下にスクロールして」\n" +
          "- 「戻って」",
        screenshot: null,
        totalSteps: 0,
      });
      sendEvent("done", {});
      res.end();
      return;
    }

    console.log("[Chat] Intent:", JSON.stringify(intent));

    // Phase 2: ステップに変換
    const steps = intentToSteps(intent);
    console.log("[Chat] Steps:", steps.map((s) => s.action).join(" → "));

    sendEvent("thinking", { message: intent.summary });

    // Phase 3: 確実に実行
    const context = {
      stepCount: 0,
      lastSnapshot: null,
      lastScreenshot: null,
    };

    for (const step of steps) {
      context.stepCount++;
      try {
        await executeStep(step, context, sendEvent);
      } catch (err) {
        console.error(`[Execute] Step ${context.stepCount} (${step.action}) failed:`, err.message);
        sendEvent("tool_done", {
          step: context.stepCount,
          tool: step.action,
          success: false,
          error: err.message,
        });
      }
    }

    // Phase 4: 結果を返す
    sendEvent("reply", {
      message: intent.summary,
      screenshot: context.lastScreenshot,
      totalSteps: context.stepCount,
    });

    sendEvent("done", {});
  } catch (err) {
    console.error("Error:", err);
    sendEvent("error", { message: err.message });
  }

  res.end();
});

// ヘルスチェック
app.get("/api/health", async (req, res) => {
  try {
    const ollamaRes = await fetch(`${OLLAMA_BASE_URL}/v1/models`);
    const models = await ollamaRes.json();
    res.json({
      status: "ok",
      ollama: "connected",
      model: MODEL_NAME,
      availableModels: models.data?.map((m) => m.id) || [],
      mcpTools: mcpTools.map((t) => t.name),
    });
  } catch (err) {
    res.status(503).json({
      status: "error",
      ollama: "disconnected",
      error: err.message,
    });
  }
});

// --- 起動 ---

const PORT = 3001;

await initMCP();
console.log(`Using Ollama at: ${OLLAMA_BASE_URL}`);
console.log(`Using model: ${MODEL_NAME}`);
app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
