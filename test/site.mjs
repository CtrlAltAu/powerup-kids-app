// Builds a throwaway copy of the app for tests and serves it on localhost.
//   fake:     Firebase, the phone and the stores are all stand-ins (test/fakes)
//   emulator: the real Firebase SDK, pointed at the local emulators
import { createServer } from 'node:http';
import { cp, readFile, rm, writeFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { build } from 'esbuild';

const fake = (f) => resolve('test/fakes', f);
const native = Object.fromEntries(['@capacitor/core', '@capacitor/app', '@capacitor/browser', '@capacitor/filesystem', '@capacitor/haptics',
  '@capacitor/local-notifications', '@capacitor/push-notifications', '@capacitor/share', '@capacitor/splash-screen', '@capacitor-community/text-to-speech', '@revenuecat/purchases-capacitor'].map((m) => [m, fake('native.js')]));
const firebase = { 'firebase/app': fake('firebase.js'), 'firebase/auth': fake('firebase.js'), 'firebase/firestore': fake('firebase.js') };
const types = { '.html': 'text/html', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

export async function startSite(mode = 'fake', projectId) {
  const site = resolve(`test/.site-${mode}`);
  await rm(site, { recursive: true, force: true });
  await cp('product', site, { recursive: true });
  let html = await readFile(join(site, 'app.html'), 'utf8');
  if (projectId) html = html.replace('projectId: "powerup-kids-app"', `projectId: "${projectId}"`);
  await writeFile(join(site, 'index.html'), html);
  await build({
    entryPoints: { app: mode === 'fake' ? 'src/vendor.js' : 'test/fakes/emulator.js' },
    outdir: join(site, 'vendor'), bundle: true, splitting: true, format: 'esm',
    external: ['html2canvas', 'dompurify', 'canvg'], logLevel: 'error',
    alias: mode === 'fake' ? { ...firebase, ...native } : native,
    plugins: [{ name: 'store-keys', setup(b) {
      b.onLoad({ filter: /src[\\/]config\.js$/ }, async ({ path }) => ({
        contents: (await readFile(path, 'utf8')).replace("ios: '', android: ''", "ios: 'appl_test', android: 'goog_test'").replace('parentPush: false', 'parentPush: true'), loader: 'js' }));
    } }]
  });
  const server = createServer(async (req, res) => {
    try {
      const path = new URL(req.url, 'http://x').pathname;
      const file = join(site, path === '/' ? 'index.html' : path);
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': types[extname(file)] || 'text/plain' }).end(body);
    } catch { res.writeHead(404).end(); }
  }).listen(0);
  return {
    base: `http://localhost:${server.address().port}/`,
    async stop() { server.close(); await rm(site, { recursive: true, force: true }); }
  };
}
