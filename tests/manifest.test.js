import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8'));

describe('manifest and extension hygiene', () => {
  const manifest = readJson('manifest.json');

  it('uses MV3 with zero sensitive permissions', () => {
    expect(manifest.manifest_version).toBe(3);
    expect(manifest.permissions).toEqual(['contextMenus']);
    expect(manifest.host_permissions).toBeUndefined();
    expect(manifest.optional_permissions).toBeUndefined();
    expect(manifest.content_scripts).toBeUndefined();
    expect(JSON.stringify(manifest)).not.toContain('<all_urls>');
    const forbidden = [
      'tabs',
      'activeTab',
      'scripting',
      'storage',
      'downloads',
      'cookies',
      'webRequest',
      'clipboardRead',
    ];
    for (const perm of forbidden) {
      expect(manifest.permissions).not.toContain(perm);
    }
  });

  it('declares a local-only CSP with no remote script origins', () => {
    const csp = manifest.content_security_policy.extension_pages;
    expect(csp).toContain("script-src 'self'");
    expect(csp).not.toMatch(/https?:\/\//i);
    expect(csp).not.toContain('unsafe-eval');
    expect(csp).not.toContain('unsafe-inline');
  });

  it('aligns EN and DE locale keys, satisfies store length limits, and resolves __MSG_ placeholders', () => {
    const en = readJson('_locales/en/messages.json');
    const de = readJson('_locales/de/messages.json');
    expect(Object.keys(de).sort()).toEqual(Object.keys(en).sort());

    for (const dict of [en, de]) {
      for (const [key, entry] of Object.entries(dict)) {
        expect(typeof entry.message, key).toBe('string');
        expect(entry.message.trim().length, key).toBeGreaterThan(0);
      }
    }

    expect(en.extName.message.length).toBeLessThanOrEqual(45);
    expect(de.extName.message.length).toBeLessThanOrEqual(45);
    expect(en.extDesc.message.length).toBeLessThanOrEqual(132);
    expect(de.extDesc.message.length).toBeLessThanOrEqual(132);

    const manifestJson = JSON.stringify(manifest);
    for (const dict of [en, de]) {
      for (const key of Object.keys(dict)) {
        if (manifestJson.includes(`__MSG_${key}__`)) {
          expect(dict[key]).toBeTruthy();
        }
      }
    }
  });

  it('wires every data-i18n key in popup.html to both EN and DE locales', () => {
    const html = fs.readFileSync(path.join(root, 'popup.html'), 'utf8');
    const en = readJson('_locales/en/messages.json');
    const de = readJson('_locales/de/messages.json');
    const keys = new Set();
    for (const match of html.matchAll(/data-i18n(?:-placeholder)?="([^"]+)"/g)) {
      keys.add(match[1]);
    }
    expect(keys.size).toBeGreaterThan(10);
    for (const key of keys) {
      expect(en[key]?.message, `EN ${key}`).toBeTruthy();
      expect(de[key]?.message, `DE ${key}`).toBeTruthy();
    }
  });

  it('ships all declared icon files', () => {
    const iconPaths = new Set([
      ...Object.values(manifest.icons),
      ...Object.values(manifest.action.default_icon),
    ]);
    expect(iconPaths.size).toBe(4);
    for (const rel of iconPaths) {
      const full = path.join(root, rel);
      expect(fs.existsSync(full), rel).toBe(true);
      expect(fs.statSync(full).size, rel).toBeGreaterThan(0);
    }
    expect(fs.existsSync(path.join(root, 'background.js'))).toBe(true);
    expect(fs.existsSync(path.join(root, manifest.action.default_popup))).toBe(true);
  });
});
