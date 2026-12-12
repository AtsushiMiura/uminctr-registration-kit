import assert from 'node:assert/strict';
import {mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile} from 'node:fs/promises';
import {basename, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import JSZip from 'jszip';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = path => readFile(join(root, path), 'utf8');
const pkg = JSON.parse(await read('package.json'));
const lock = JSON.parse(await read('package-lock.json'));
assert.equal(pkg.version, lock.packages[''].version);
const version = pkg.version.replace(/\.0$/, '');
const names = ['LICENSE.txt', 'THIRD_PARTY_NOTICES.txt', 'background.js', 'content.js',
  'manifest.json', 'panel.css', 'panel.html', 'panel.js', 'parse-worker.js'];

const notices = ['UMIN-CTR extension third-party licenses\n'];
for (const [path, meta] of Object.entries(lock.packages)) {
  if (!path || meta.dev) continue;
  const files = (await readdir(join(root, path))).filter(f => /^licen[sc]e(?:\.|$)/i.test(f));
  const texts = await Promise.all(files.map(file => read(join(path, file))));
  if (!texts.length && path === 'node_modules/isarray') {
    texts.push((await read(join(path, 'README.md'))).split('## License').at(1));
  }
  assert.ok(texts.length && texts.every(text => text?.trim()), `Missing license for ${path}`);
  notices.push(`\n${path} ${meta.version}\n${texts.join('\n')}`);
}

const packageDir = join(root, '../dist');
const archives = new Map();

for (const production of [false, true]) {
  const environment = production ? '本番・登録前' : '練習環境';
  const outdir = join(root, production ? 'dist-production' : 'dist');
  const manifest = JSON.parse(await read('static/manifest.json'));
  manifest.version = pkg.version;
  manifest.version_name = version;
  if (production) {
    manifest.name = 'UMIN-CTR 転記補助（本番・登録前）';
    manifest.description = '定型DOCXを端末内で読み込み、UMIN本番の正式登録前の下書きへ転記・照合します。正式登録や登録済み試験の更新は行いません。';
    manifest.action.default_title = manifest.name + 'を開く';
  }
  const html = (await read('static/panel.html')).replaceAll('__VERSION__', version).replaceAll('__ENVIRONMENT__', environment);
  assert.ok(manifest.name.includes(environment) && html.includes(environment) && html.includes(version));
  assert.deepEqual(manifest.permissions, ['activeTab', 'scripting', 'sidePanel']);
  assert.deepEqual(manifest.optional_host_permissions, ['https://center6.umin.ac.jp/*']);
  assert.ok(!manifest.host_permissions && !manifest.optional_permissions && !manifest.content_scripts);
  assert.ok(manifest.content_security_policy.extension_pages.split(';').some(v => v.trim() === "connect-src 'none'"));

  // Assemble a fresh set in memory. Never archive the contents of a working directory.
  const files = new Map([
    ['manifest.json', JSON.stringify(manifest, null, 2) + '\n'],
    ['panel.html', html], ['panel.css', await read('static/panel.css')],
    ['LICENSE.txt', await read('../LICENSE')], ['THIRD_PARTY_NOTICES.txt', notices.join('\n')]
  ]);
  const bundle = await build({
    absWorkingDir: root, entryPoints: ['src/panel.ts','src/parse-worker.ts','src/background.ts','src/content.ts'],
    outdir, write: false, bundle: true, platform: 'browser', format: 'iife', target: 'chrome116',
    legalComments: 'eof', define: {__UMIN_PRODUCTION__: String(production)}
  });
  for (const file of bundle.outputFiles) files.set(basename(file.path), file.contents);
  assert.deepEqual([...files.keys()].sort(), names);
  await mkdir(outdir, {recursive: true});
  for (const entry of await readdir(outdir, {withFileTypes: true})) {
    if (!entry.isFile() || !files.has(entry.name)) throw new Error(`Unexpected file in ${outdir}. Move it elsewhere before building.`);
  }
  for (const [name, data] of files) await writeFile(join(outdir, name), data);
  if (process.argv.includes('--zip')) {
    const zip = new JSZip();
    for (const [name, data] of files) zip.file(name, data);
    const filename = production ? 'umin-ctr-production-draft.zip' : 'umin-ctr-practice.zip';
    archives.set(filename, await zip.generateAsync({type: 'nodebuffer', compression: 'DEFLATE'}));
  }
}

// Only replace the two distribution files after both builds have passed validation.
if (archives.size) {
  await mkdir(packageDir, {recursive: true});
  const staging = await mkdtemp(join(packageDir, '.package-'));
  try {
    for (const [name, data] of archives) await writeFile(join(staging, name), data);
    for (const name of archives.keys()) {
      const destination = join(packageDir, name);
      await rename(join(staging, name), destination);
      console.log(destination);
    }
  } finally {
    await rm(staging, {recursive: true, force: true});
  }
}
console.log(`Built ${pkg.name} ${pkg.version} (separate practice and production-draft builds).`);
