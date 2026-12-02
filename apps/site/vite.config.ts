import { defineConfig } from 'vite';
import typstPlugin from './typst/vite.ts';

// Engine assets are static files under apps/site/public — vendor/
// (unicorn/keystone/capstone) and vendor-c/clang — copied from the kernel's
// node_modules by scripts/sync-vendors.mjs, so each kernel's default vendor
// base `<page-base>/<dir>/` resolves in dev and dist with base './'.
// The typst plugin pre-renders `$…$` math and `typst :results svg` diagrams
// at build time; no Typst engine ships to the client.

export default defineConfig({
  base: './',
  plugins: [typstPlugin()],
  resolve: {
    alias: {
      '@didact/core': new URL('../../packages/core/src', import.meta.url)
        .pathname,
      '@didact/kernel-asm64': new URL(
        '../../packages/kernel-asm64/src',
        import.meta.url,
      ).pathname,
      '@didact/kernel-c': new URL(
        '../../packages/kernel-c/src',
        import.meta.url,
      ).pathname,
      '@didact/kernel-mips': new URL(
        '../../packages/kernel-mips/src',
        import.meta.url,
      ).pathname,
      '@computer-org/kernel-drmips': new URL(
        '../../packages/kernel-drmips/src',
        import.meta.url,
      ).pathname,
    },
  },
});
