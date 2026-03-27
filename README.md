# NL Browser Automation - 自然言語ブラウザ自動化

[English version (README.en.md)](./README.en.md)

自然言語（日本語）でブラウザ操作を指示するだけで、AIエージェントが Playwright MCP を通じてブラウザを自動操作するデモアプリケーション。

**外部API課金不要** — Ollama（ローカルLLM）を使用するため、すべてローカルで完結します。

## アーキテクチャ

```
ユーザー（自然言語）
  ↓
React UI（チャット形式）
  ↓  SSE（Server-Sent Events）
Express Server
  ↓  OpenAI互換API（Tool Use / Function Calling）
Ollama + Qwen2.5 7B（ローカルLLM）
  ↓  MCP Protocol
Playwright MCP Server
  ↓
Headless Browser（実際のブラウザ操作）
```

## セットアップ

### 前提条件

- Node.js 20+
- Ollama（https://ollama.com）
- GPU推奨（NVIDIA VRAM 8GB以上）、CPUでも動作可

### 1. Ollama + モデルの準備

```bash
# Ollamaインストール後
ollama pull qwen2.5:7b
```

### 2. サーバー起動

```bash
cd server
npm install
npm run dev
```

初回起動時に Playwright MCP Server (`@playwright/mcp`) が自動ダウンロードされます。

### 3. クライアント起動（別ターミナル）

```bash
cd client
npm install
npm run dev
```

### 4. アクセス

http://localhost:5173 を開く

## 環境変数（オプション）

```bash
# Ollama のURL（デフォルト: http://localhost:11434）
export OLLAMA_BASE_URL="http://localhost:11434"

# 使用モデル（デフォルト: qwen2.5:7b）
export MODEL_NAME="qwen2.5:7b"
```

## 使い方の例

```
「https://example.com を開いて」
「Googleで"Playwright MCP"を検索して」
「検索結果の最初のリンクをクリックして」
「ページを下にスクロールして」
「前のページに戻って」
「YouTubeで猫の動画を探して」
```

## ヘルスチェック

```bash
curl http://localhost:3001/api/health
```

Ollama接続状態、利用可能モデル、MCPツール一覧を確認できます。

## 技術スタック

- **Frontend**: React 19 + Vite 6
- **Backend**: Express + MCP SDK
- **AI**: Ollama + Qwen2.5 7B（ローカル、無料）
- **Browser**: Playwright MCP Server (headless)
- **通信**: SSE (Server-Sent Events)
