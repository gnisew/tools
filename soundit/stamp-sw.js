/* stamp-sw.js — 部署前執行：node stamp-sw.js [網站資料夾，預設 .]
 * 依 sw.js 清單內所有檔案的內容算出雜湊，寫回 CACHE_NAME（任何檔案有變動，版本字串就會變，
 * 瀏覽器才會偵測到新的 Service Worker 並跳出「有新版本」提示）。不必再手動遞增 v56 → v57。 */
const fs = require ('fs'), path = require ('path'), crypto = require ('crypto');
const dir = process.argv[2] || '.';
const swPath = path.join (dir, 'sw.js');
let sw = fs.readFileSync (swPath, 'utf8');

const files = [...new Set ([...sw.matchAll (/'\.\/([^']+)'/g)].map (m => m[1]))]
	.filter (f => { const p = path.join (dir, f); return fs.existsSync (p) && fs.statSync (p).isFile (); })
	.sort ();

const h = crypto.createHash ('sha1');
for (const f of files) { h.update (f); h.update (fs.readFileSync (path.join (dir, f))); }
const ver = 'soundit-' + h.digest ('hex').slice (0, 8);

if (!/const CACHE_NAME = '[^']*';/.test (sw)) { console.error ('找不到 CACHE_NAME'); process.exit (1); }
sw = sw.replace (/const CACHE_NAME = '[^']*';/, "const CACHE_NAME = '" + ver + "';");
fs.writeFileSync (swPath, sw);
console.log ('CACHE_NAME =', ver, '（' + files.length + ' 個檔案）');
