// vendor/supabase.js: supabase-js v2'yi tek dosyalik ESM olarak paketler (derleme adimi yalniz bunu uretmek icindir).
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';

const { version } = JSON.parse(readFileSync(new URL('../node_modules/@supabase/supabase-js/package.json', import.meta.url)));
await build({
  entryPoints: ['node_modules/@supabase/supabase-js/dist/index.mjs'],
  outfile: 'vendor/supabase.js',
  bundle: true, format: 'esm', platform: 'browser', minify: true, legalComments: 'none',
  banner: { js: `// @supabase/supabase-js ${version} (esbuild ile paketlendi: npm run vendor)` },
});
