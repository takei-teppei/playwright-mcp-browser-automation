# NL Browser Automation - Natural Language Browser Automation

A demo application that automates web browser operations simply by giving instructions in natural language. An AI agent controls the browser through Playwright MCP.

**No external API costs** — Runs entirely locally using Ollama (local LLM).

## Architecture

```
User (Natural Language)
  ↓
React UI (Chat Interface)
  ↓  SSE (Server-Sent Events)
Express Server
  ↓  Pattern Matching + LLM Fallback
Ollama + Qwen2.5 7B (Local LLM)
  ↓  MCP Protocol
Playwright MCP Server
  ↓
Headless Browser (Actual browser operations)
```

## How It Works

1. **Pattern Matching** — Common commands (open URL, search on YouTube/Google, scroll, go back) are parsed using regex rules for fast and reliable execution.
2. **LLM Fallback** — If no pattern matches, Ollama classifies the user's intent.
3. **Deterministic Execution** — The server converts the intent into a step-by-step plan and executes each step reliably via Playwright MCP (navigate → snapshot → type → press Enter → screenshot).
4. **Real-time Feedback** — Each step is streamed to the client via SSE, so users can see the progress live.

## Setup

### Prerequisites

- Node.js 20+
- Ollama (https://ollama.com)
- GPU recommended (NVIDIA VRAM 8GB+), but CPU works too

### 1. Install Ollama + Model

```bash
# After installing Ollama
ollama pull qwen2.5:7b
```

### 2. Start the Server

```bash
cd server
npm install
npm run dev
```

The Playwright MCP Server (`@playwright/mcp`) will be automatically downloaded on first run.

### 3. Start the Client (separate terminal)

```bash
cd client
npm install
npm run dev
```

### 4. Open in Browser

http://localhost:5173

## Environment Variables (Optional)

```bash
# Ollama URL (default: http://localhost:11434)
export OLLAMA_BASE_URL="http://localhost:11434"

# Model name (default: qwen2.5:7b)
export MODEL_NAME="qwen2.5:7b"
```

## Usage Examples

The app currently supports Japanese natural language commands:

```
"https://example.com を開いて"          → Opens the specified URL
"Googleで"Playwright MCP"を検索して"     → Searches Google for "Playwright MCP"
"YouTubeで猫の動画を探して"               → Searches YouTube for cat videos
"ページを下にスクロールして"               → Scrolls the page down
"前のページに戻って"                      → Goes back to the previous page
```

> **Note:** Pattern matching is currently optimized for Japanese input. English support can be added by extending the patterns in `server/index.js`.

## Health Check

```bash
curl http://localhost:3001/api/health
```

Returns Ollama connection status, available models, and MCP tool list.

## Tech Stack

- **Frontend**: React 19 + Vite 6
- **Backend**: Express + MCP SDK
- **AI**: Ollama + Qwen2.5 7B (local, free)
- **Browser**: Playwright MCP Server (headless)
- **Communication**: SSE (Server-Sent Events)

## Why This Architecture?

Small local LLMs (7B parameters) struggle with reliable multi-step tool calling. Instead of relying on the LLM to chain tool calls, this project uses a **hybrid approach**:

- **Rule-based pattern matching** handles common commands with 100% reliability
- **LLM** is only used for intent classification when patterns don't match
- **Server-side execution engine** ensures every step runs deterministically

This makes the system fast, predictable, and cost-free.
