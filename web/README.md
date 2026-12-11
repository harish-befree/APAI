# APAI: SOA / ROA Compliance Auditor

Single-page web app. No server and no build step: `web/index.html` is the whole site.

## Deploy
- **GitHub Pages:** Settings > Pages > Source: "GitHub Actions". Push to `main`; the workflow in `.github/workflows/pages.yml` publishes `web/index.html`.
- **Netlify / Vercel / Cloudflare Pages:** point at this repo, no build command, publish directory `/`.

## Privacy notes
- Documents are read in the browser. Client data and settings are kept in that browser's local storage and are only sent out when you use the External AI features (your own API key).
- Do not commit client documents to this repository.
- A public site is open to anyone with the link. Use a private repo with access control (GitHub Pages on a paid plan, Cloudflare Access, Netlify password) before real client work.
