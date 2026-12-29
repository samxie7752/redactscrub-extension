# RedactScrub Companion Extension

Minimal Manifest V3 Chrome extension for offline PDF risk quick-scan and local PII checksum validation. Built with zero sensitive permissions (`contextMenus` only), zero runtime dependencies, zero network requests, and zero tracking.

> **Install in 1 Click (Free · Chrome / Edge / Brave):**
> **[RedactScrub on Chrome Web Store](https://chromewebstore.google.com/detail/jphmjellpgbfolanpjkleepmmkfclhbg)**

---

## Features

- **Offline PDF Risk Quick-Scan**
  - Drop or pick a local PDF to inspect `%PDF-` header version, `%%EOF` incremental revision count, `/Info` metadata fields (`Title`, `Author`, `Creator`, `Producer`, `Subject`, `Keywords`), and hidden structure markers (`/Metadata`, `/Annots`, `/AcroForm`, `/Outlines`, `/Thumb`, `/EmbeddedFiles`, `/JavaScript`, `/OCProperties`, `/PieceInfo`, `/Encrypt`) entirely in popup memory.
  - Uses native browser `DecompressionStream('deflate')` to unpack `/ObjStm` (`/FlateDecode`) object streams with strict zip-bomb caps (`20` streams max, `2 MB` per stream, `6 MB` total inflated).
  - Enforces a `25 MB` short-circuit cap for responsive popup scanning, and gives honest warnings for encrypted PDFs, oversized files, partial `/ObjStm` scans, and heuristic-only checks — never claims an absolute "Clean" guarantee.
- **Offline PII Checksum Validator & `Cmd+A` Checklist**
  - Validates credit card numbers (**Luhn**), **IBAN** (ISO 7064 Mod-97 across 26 country lengths), **German Steuer-ID** (11-digit § 139b AO ISO/IEC 7064 Mod 11,10 and digit distribution rules), and **US SSN** format ranges entirely locally.
  - Includes a 4-step `Cmd+A` forensic verification checklist before sharing sensitive PDFs.
- **Context Menu Shortcuts**
  - Right-click to open the offline PDF redactor (`https://redactscrub.com/`) or metadata scrubber (`https://redactscrub.com/remove-pdf-metadata/`) in a new tab.
- **Bilingual UI (`en` + `de`)**
  - Auto-follows the browser language via `_locales/en` and `_locales/de` plus `data-i18n` popup strings.

---

## Zero-Network / Privacy Audit

This repository is published so security-minded users can audit the exact code in ~30 seconds:

- **Minimal permission**: `manifest.json` declares **only** `"permissions": ["contextMenus"]` — no `tabs`, `<all_urls>`, `host_permissions`, `cookies`, or content scripts.
- **Strict MV3 CSP**: `script-src 'self'; object-src 'self';`
- **Zero runtime dependencies**: `package.json` has no `dependencies` (only `vitest` in `devDependencies` for unit tests).
- **Zero network / telemetry / persistence**: no `fetch`, `XMLHttpRequest`, `WebSocket`, `sendBeacon`, analytics, or persistent storage. Dropped PDF bytes and PII inputs stay strictly in popup memory and are discarded when the popup closes.

Quick audit command:

```bash
cat manifest.json
git grep -E 'fetch\(|XMLHttpRequest|WebSocket|sendBeacon|host_permissions' -- ':!README.md' ':!tests/'
```

*(The `git grep` command checks all runtime extension files and should return zero matches.)*

---

## Install Locally (Developer Mode)

1. Clone this repository:
   ```bash
   git clone https://github.com/samxie7752/redactscrub-extension.git
   ```
2. Open `chrome://extensions/` in Chrome (or Edge / Brave).
3. Enable **Developer mode** (top-right).
4. Click **Load unpacked** and select the cloned `redactscrub-extension` folder.

---

## Development & Tests

```bash
npm test       # 18 Vitest unit tests (manifest, PDF quick-scan, PII checksums)
npm run pack   # Build dist/redactscrub-extension-v1.0.0.zip
```

Note: `scripts/pack.mjs` only bundles runtime extension entries (`manifest.json`, `background.js`, `popup.*`, `src/`, `_locales/`, `icons/`). `LICENSE` and `README.md` are repository documentation only and do not alter the submitted Chrome Web Store ZIP.

---

## Companion Projects & Links

- **Offline PDF Redactor & Metadata Scrubber:** [redactscrub.com](https://redactscrub.com/)
- **Privacy Policy:** [redactscrub.com/privacy/](https://redactscrub.com/privacy/)
- **PDF Redaction Forensics Checklist:** [pdf-redaction-forensics-checklist](https://github.com/samxie7752/pdf-redaction-forensics-checklist)

Licensed under [MIT](./LICENSE).
