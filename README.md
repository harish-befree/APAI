# APAI: SOA / ROA generator and compliance reviewer

APAI reviews Australian Statements of Advice (SOA) and Records of Advice (ROA) against
the Corporations Act, ASIC RG 175 and current ATO caps, and drafts an SOA / ROA from the
client's source documents and the adviser's instructions.

This repo is the working copy. It started from the single-file build **v104**
(kept unchanged in `reference/apai-v104.html`). Make all further changes here.

## Run it locally

You need Python 3 (no packages to install).

1. Copy `.env.example` to `.env` and add your API keys (optional: the app runs without AI).
2. In this folder run:

   ```powershell
   py server.py
   ```

3. Open http://localhost:8765

## API keys and other secrets

- Keys go in `.env` only. `.env` is in `.gitignore`, so it is never committed.
- `server.py` reads `.env` and adds the key to each AI request on the way out. The
  browser only learns whether a key is set, never its value.
- The key fields in Settings are read-only and say where the key comes from.
- After editing `.env`, restart the server.

| Variable | Used for |
| --- | --- |
| `ANTHROPIC_API_KEY` | Provider B (Claude) |
| `GEMINI_API_KEY` | Provider A (Gemini) |
| `APAI_PORT` | Local port, default 8765 |

## Layout

```
server.py                 local server: static site + key-holding AI relay
.env.example              template for .env (copy, then fill in)
public/
  index.html              page markup only
  css/app.css             all styles
  knowledge/*.md          built-in knowledge base (training program, admin, insurance)
  assets/soa-template-kit.json   Word template parts for SOA output
  js/
    theme.js              light / dark, applied before first paint
    loader.js             loads knowledge + config, then every app file in order
    engine/               analysis engine: rules, fact extraction, analyse, docx reader
    ui/                   state, rates, spelling, audit screens, findings, page chrome
    ai/                   AI providers, reference library, reviews, drafting
    output/soa-docx.js    Word output in the practice template
    generate/             SOA / ROA generator, adviser queries, template learning
    gates.js              workflow gates
    server-keys.js        API key boundary
    boot.js               start-up
    shell/                router, practice details, templates hub
reference/apai-v104.html  original single-file build (read only)
```

## Boundaries

- **Keys:** only `server.py` touches API keys. `/api` routes accept requests from this
  page only and the server listens on `127.0.0.1`, so other sites and other machines
  can't use your keys.
- **Network:** AI calls go through `/api/claude` and `/api/gemini`. Fetches of public
  pages go through `/api/fetch`, which only reaches `gov.au` sites. Spelling, PDF and
  OCR libraries still load from cdn.jsdelivr.net on first use.
- **Files:** each JS file starts with a header that says what it owns. Files are plain
  scripts that share top-level names and load in the fixed order in `js/loader.js`, so
  a file may use only what earlier files define while it loads. To add a file, list it
  in `loader.js` after its dependencies.
- **Knowledge:** edit the Markdown in `public/knowledge/`. The app reads it at start-up.

## Gates

`js/gates.js` holds the workflow gates. A step opens only after the gates before it pass:

1. `sources`: client source documents loaded
2. `queries`: adviser queries resolved
3. `final-soa`: final SOA / ROA marked

Changing the source documents resets every gate.
