import { readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

const CONTENT_SECURITY_POLICY = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "connect-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

const BUNDLED_PACKAGES = ['react', 'react-dom', 'scheduler'];

/** 開発サーバーは通信とインラインのスクリプトを使うので、CSP は書き出しのときだけ入れる。 */
function contentSecurityPolicy(): Plugin {
  return {
    name: 'content-security-policy',
    apply: 'build',
    transformIndexHtml: () => [
      {
        tag: 'meta',
        attrs: {
          'http-equiv': 'Content-Security-Policy',
          content: CONTENT_SECURITY_POLICY,
        },
        injectTo: 'head-prepend',
      },
    ],
  };
}

/** 入れた版とライセンス文がずれないように、書き出すたびに部品から集める。 */
function thirdPartyNotices(): Plugin {
  return {
    name: 'third-party-notices',
    apply: 'build',
    generateBundle() {
      const notices = BUNDLED_PACKAGES.map((name) => {
        const folder = new URL(`./node_modules/${name}/`, import.meta.url);
        const { version } = JSON.parse(
          readFileSync(new URL('package.json', folder), 'utf8'),
        ) as { version: string };
        const license = readFileSync(new URL('LICENSE', folder), 'utf8').trim();
        return `${name} ${version}\n\n${license}\n`;
      });
      this.emitFile({
        type: 'asset',
        fileName: 'THIRD_PARTY_NOTICES.txt',
        source: notices.join(`\n${'-'.repeat(72)}\n\n`),
      });
    },
  };
}

export default defineConfig({
  // どのサブフォルダに置いても動くように、相対パスで読み込む。
  base: './',
  plugins: [react(), contentSecurityPolicy(), thirdPartyNotices()],
  build: {
    // 古いブラウザ向けの先読みの補助は通信（fetch）を使い、CSP とぶつかる。
    modulePreload: { polyfill: false },
  },
  test: {
    include: ['tests/**/*.test.ts'],
  },
});
