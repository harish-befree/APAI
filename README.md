# APAI: SOA / ROA Compliance Auditor and Generator

Single-file web app (`index.html`, version v132). It reviews Australian SOAs and ROAs against
the Corporations Act, ASIC RG 175 and ATO caps, and drafts an SOA / ROA from source documents.
Everything runs in the browser. No build step.

## Run locally
    py server.py
then open http://localhost:8765 (or just open `index.html`).

## Deploy (GitHub Pages)
1. Move `web/pages.yml` to `.github/workflows/pages.yml`.
2. Push to `main`. In Settings > Pages set Source to "GitHub Actions".

## Privacy
- Documents are read in the browser. Client data and settings stay in that browser's local storage.
- AI keys are entered in Settings and stored in the browser only. Do not commit keys or client documents.
- A public site is open to anyone with the link. Use a private repo with access control for real client work.
