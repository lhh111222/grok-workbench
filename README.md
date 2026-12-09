# Grok Workbench

A local-first web workbench for the [xAI Grok API](https://docs.x.ai). Pack a few source files, set a system prompt, and talk to Grok from your own machine.

No accounts, no cloud UI, no npm dependencies. One Node process binds to `127.0.0.1` and proxies streaming chat to `https://api.x.ai/v1`.

## Why

Grok is useful for reading a small slice of a repo, not for dumping the whole tree into a chat box. This tool keeps that loop short:

1. Drop the files you actually need.
2. See a rough token estimate.
3. Attach the pack to the next message, or copy it.
4. Stream a reply from Grok.

The API key never leaves this computer except as a `Bearer` token to xAI.

## Features

- Streaming chat against `grok-4.7` and other Grok models
- Browser-side context packer for source files
- System prompt and temperature controls
- Optional key in Settings (this browser) or `XAI_API_KEY` in `.env`
- Loopback-only HTTP server, Content-Security-Policy, no runtime dependencies

## Quick start

Requires [Node.js 18+](https://nodejs.org/).

```bash
git clone https://github.com/lhh111222/grok-workbench.git
cd grok-workbench
copy .env.example .env   # Windows
# cp .env.example .env   # macOS / Linux
```

Put your key from [console.x.ai](https://console.x.ai) into `.env`:

```
XAI_API_KEY=xai-...
```

Then:

```bash
npm start
```

Open [http://127.0.0.1:8787](http://127.0.0.1:8787). If you skip `.env`, paste the key in **Settings** instead.

## How it works

```
browser  →  Node (127.0.0.1:8787)  →  api.x.ai/v1/chat/completions
```

| Path | Role |
| --- | --- |
| `public/` | Static UI (HTML / CSS / JS) |
| `server.js` | Static files + streaming proxy |
| `lib/validate.js` | Request size and shape checks |
| `test/` | `node --test` |

Context packing happens in the browser. The server only forwards a validated JSON body and pipes SSE back.

## Security

- Listens on `127.0.0.1` by default, not `0.0.0.0`
- Does not log API keys
- Does not write chat history to disk
- Rejects non-https base URLs

Treat this as a personal tool. Do not expose the port to the internet.

## Tests

```bash
npm test
```

## License

[MIT](LICENSE)

---

## 中文说明

Grok Workbench 是一个跑在本机的 Grok API 工作台：把若干源码文件打成上下文包，写系统提示词，然后和 Grok 对话。

```bash
git clone https://github.com/lhh111222/grok-workbench.git
cd grok-workbench
copy .env.example .env
npm start
```

浏览器打开 `http://127.0.0.1:8787`。API Key 可写在 `.env` 的 `XAI_API_KEY`，或在页面 Settings 里保存到当前浏览器。密钥只用于访问 xAI，不会上传到这个项目的任何服务器。
