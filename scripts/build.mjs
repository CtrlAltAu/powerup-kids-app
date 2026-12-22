// npm run build
//   1. bundles src/ into product/vendor/
//   2. copies product/app.html over product/index.html
//   3. fills www/, the folder the iPhone and Android apps are built from
import { build } from 'esbuild';
import { cp, mkdir, rm, copyFile } from 'node:fs/promises';

await rm('product/vendor', { recursive: true, force: true });
await build({
  entryPoints: { app: 'src/vendor.js' },
  outdir: 'product/vendor',
  bundle: true, splitting: true, format: 'esm', minify: true,
  target: ['es2022', 'safari16'],
  chunkNames: 'chunk-[hash]',
  legalComments: 'none',
  // Optional jsPDF extras for turning web pages into PDFs. We draw ours.
  external: ['html2canvas', 'dompurify', 'canvg']
});
await copyFile('product/app.html', 'product/index.html');
await rm('www', { recursive: true, force: true });
await mkdir('www', { recursive: true });
for (const item of ['index.html', 'privacy.html', 'terms.html', 'delete-account.html', 'icon.svg', 'fonts', 'vendor']) {
  await cp(`product/${item}`, `www/${item}`, { recursive: true });
}
console.log('Built product/ and www/');
