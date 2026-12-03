<div align="center">
  <img src="assets/logo.jpg" alt="Qube Map Logo" width="88" height="88" />
  <h1>Qube Map (<code>qube-map</code>)</h1>
  <p><strong>Local-first AST Reverse-Engineering, API/Security Mapping &amp; <code>agents.md</code> Generator</strong></p>

  <p>
    <img src="https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
    <img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React" />
    <img src="https://img.shields.io/badge/React%20Flow-12-FF0072?style=flat-square" alt="React Flow" />
    <img src="https://img.shields.io/badge/Ollama-qwen3.5%3A4b-000000?style=flat-square" alt="Ollama" />
    <img src="https://img.shields.io/badge/agents.md-%3C2%2C500%20tokens-10B981?style=flat-square" alt="Token Budget" />
  </p>

  <img src="assets/hero-banner.jpg" alt="Qube Map Hero Banner" width="100%" />
</div>

---

## Overview

**Qube Map** deterministically extracts a TypeScript/JavaScript repository's Abstract Syntax Tree (AST) dependency graph, classifies architectural roles locally using 0ms heuristics + optional **Ollama (`qwen3.5:4b`)**, compiles a token-efficient **`agents.md`** blueprint (`< 2,500` tokens), and renders interactive **Architecture**, **Functions & API**, **Security & Auth**, and **File Browser** views in a Linear/Stripe-inspired dark-mode web UI.

---

## Key Features

- **Deterministic AST Extraction (`typescript` Compiler API)**: Extracts exported symbols, function signatures, imports/re-exports, intra-/cross-file function calls, HTTP route handlers, and UI `fetch()` / `axios` calls.
- **SHA-256 Incremental Caching**: Hashes every source file and persists `.qube-map-cache.json` so unchanged files are skipped in milliseconds on subsequent scans.
- **0ms Heuristics + Low-Spec Local Ollama (`qwen3.5:4b`)**: Pre-classifies config, test, type, hook, barrel, and entrypoint files in 0ms; optionally classifies remaining modules via Ollama with strict Zod + JSON Schema validation (`num_ctx: 2048`, `temperature: 0.1`), falling back cleanly offline.
- **Token-Budgeted `agents.md` + `repo-map.json`**: Ranks modules by centrality (`fanIn` / `fanOut`) and compiles a concise architectural blueprint guaranteed to stay under **2,500 tokens**.
- **Functions & API Visualizer**: Maps individual functions, React components, UI `fetch()` calls, and backend `/api/*` endpoints in an interactive React Flow + Dagre graph.
- **Security & Auth Mapping**: Links UI `fetch()` calls to backend endpoints, detects auth guards (JWT, sessions, bearer headers, middleware) and input validation (Zod, path-traversal guards), and flags unauthenticated mutations or risky sinks.
- **Built-in File Browser & Folder Picker**: Open any local project folder directly from the UI (`/api/browse`), inspect source files with line numbers, and click AST symbol pills to jump straight to definitions.

---

## How It Works

```text
  Repository
      │
      ▼
  [walker.ts]          ──▶ Respects .gitignore, computes SHA-256, loads .qube-map-cache.json
      │
      ▼
  [astParser.ts]       ──▶ TypeScript Compiler API: symbols, imports, API routes, fetch(), security
      │
      ├──▶ [heuristics.ts]   (0ms deterministic role classification)
      └──▶ [ollamaClient.ts] (optional local qwen3.5:4b + Zod JSON Schema)
      │
      ▼
  [graphBuilder.ts]    ──▶ Resolves relative imports, scores centrality, links UI fetch() ↔ API
      │
      ├──▶ [agentsMdWriter.ts] ──▶ Outputs agents.md (<2,500 tokens) + repo-map.json
      └──▶ [src/web/*]         ──▶ Interactive Dark-Mode React Flow + Dagre Web UI
```

---

## Project Setup

### Prerequisites
- **Node.js** `>= 20` (tested on `v26.13.1`)
- **npm** `>= 10`
- *(Optional)* **Ollama** running locally on `http://127.0.0.1:11434` with `qwen3.5:4b` pulled:
  ```bash
  ollama pull qwen3.5:4b
  ```

### Installation

```bash
git clone <your-repo-url> qube-map
cd qube-map
npm install
```

### 1. Run the CLI

Scan any local TypeScript/JavaScript repository to generate `agents.md` and `repo-map.json`:

```bash
npx tsx bin/qube-map.ts /path/to/your-project
```

**CLI Options:**

| Flag | Description | Default |
| :--- | :--- | :--- |
| `--out <dir>` | Output directory for `agents.md` & `repo-map.json` | `<target-dir>` |
| `--no-llm` | Skip Ollama and use 0ms deterministic heuristics only | `false` |
| `--force` | Ignore `.qube-map-cache.json` and re-parse all files | `false` |
| `--model <name>` | Ollama model name | `qwen3.5:4b` |
| `--ollama-url <url>` | Ollama server base URL | `http://127.0.0.1:11434` |

### 2. Launch the Web Viewer

```bash
npm run dev
```

Open `http://127.0.0.1:5173/` in your browser. Use the **Open** button in the top bar to browse and scan any project folder on your machine.

### 3. Type-Check & Production Build

```bash
npm run build
```

---

## Screenshots

### 1. Architecture Graph & Symbol Inspector
![Architecture Graph](assets/screenshots/architecture-graph.png)

### 2. Functions & API Flow Visualizer
![Functions and API Visualizer](assets/screenshots/functions-api-map.png)

### 3. Security & Auth Mapping (`UI ↔ API` Connections & Endpoint Coverage)
![Security & Auth Mapping](assets/screenshots/security-auth.png)

### 4. File Browser & AST Symbol Jump
![File Browser](assets/screenshots/file-browser.png)

### 5. `agents.md` Blueprint Preview & Token Budget
![agents.md Preview](assets/screenshots/agents-md-preview.png)

---

## Project Structure

```text
qube-map/
├── package.json
├── tsconfig.json
├── vite.config.ts                    # Vite config + /api/initial, /api/scan, /api/browse, /api/file
├── bin/
│   └── qube-map.ts                   # CLI entry point
├── assets/
│   ├── logo.jpg                      # Brand icon
│   ├── hero-banner.jpg               # README hero banner
│   └── screenshots/                  # Verified UI screenshots
└── src/
    ├── core/
    │   ├── types.ts                  # AST, Graph, Cache, API, and Security schemas
    │   ├── walker.ts                 # File walker with SHA-256 caching & .gitignore support
    │   ├── astParser.ts              # Deterministic TypeScript Compiler API AST extractor
    │   ├── graphBuilder.ts           # Import resolver, centrality scorer & UI↔API linker
    │   ├── heuristics.ts             # 0ms deterministic pre-classifier & fallback
    │   ├── ollamaClient.ts           # Low-spec Ollama client (qwen3.5:4b + Zod)
    │   ├── agentsMdWriter.ts         # Compiles agents.md (<2,500 tokens) & repo-map.json
    │   └── scanner.ts                # End-to-end scan orchestrator
    └── web/
        ├── App.tsx                   # Main dashboard, scan bar & tab navigation
        ├── ArchitectureViewer.tsx    # React Flow + Dagre module graph & symbol inspector
        ├── FunctionApiVisualizer.tsx # Function call & UI fetch() ↔ API endpoint graph
        ├── SecurityAuthView.tsx      # Auth coverage, UI↔API links & security findings
        ├── FileBrowser.tsx           # Directory tree, line-numbered viewer & symbol jump
        ├── FolderPickerModal.tsx     # Local filesystem folder browser modal
        └── AgentsMdPreview.tsx       # Rendered agents.md preview & token budget meter
```
