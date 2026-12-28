# RedactScrub Companion Extension

Minimal Manifest V3 Chrome extension for offline PDF risk quick-scan and PII checksum validation. Zero sensitive permissions (`contextMenus` only), zero network requests, zero tracking.

## Features

- **PDF Risk Check**: drop or pick a local PDF to scan `%PDF-` header, `%%EOF` incremental revisions, `/Info` fields, and hidden structure markers (`/Metadata`, `/Annots`, `/AcroForm`, `/Outlines`, `/Thumb`, `/EmbeddedFiles`, `/JavaScript`, `/OCProperties`, `/PieceInfo`, `/Encrypt`) entirely in popup memory.
- **PII & Cmd+A Check**: locally validate card numbers (Luhn), IBAN (ISO 7064 Mod-97), German Steuer-ID (11-digit Mod-11/10), and US SSN format, plus a 4-step `Cmd+A` forensic checklist.
- **Context menu shortcuts**: open RedactScrub's offline redactor and metadata scrubber in a new tab.

## Development

```bash
npm test   # Vitest unit tests
npm run pack   # builds dist/redactscrub-extension-v1.0.0.zip
```

Load unpacked from Chrome (`chrome://extensions` → Developer mode → Load unpacked) pointing at this directory or at `dist/` after unzipping.

## Links

- https://redactscrub.com/
- https://redactscrub.com/privacy/
