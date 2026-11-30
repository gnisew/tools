(function ( w, d, PKAE ) {
	'use strict';

	/* ======================================================================
	 * [新增] 精簡專案（連結原始檔）與「缺少的素材」視窗
	 *
	 *   saveDialog ( app, name, info, run, cancelCb )  儲存專案前的選項視窗：完整專案／精簡專案，並列出每份音訊會怎麼存
	 *   open ( app, opt )                              「缺少的素材」視窗：選資料夾、選檔案、拖進來、逐個連結
	 *   resolve ( link, ai )                           載入專案時自動找原檔（記住的資料夾、原網址），不彈視窗
	 *
	 * 比對一律用「檔案大小＋指紋」（audioSrc.hash）；大小或指紋不同的檔案不會自動接上，只能由使用者逐個確認。
	 * 瀏覽器不允許網頁自己去讀專案檔旁邊的檔案，所以靠「選資料夾（Chromium 系可記住）」「選檔案」「拖進來」三種方式。
	 * ====================================================================== */

	var AUDIO_RE = /\.(mp3|wav|flac|ogg|oga|opus|m4a|aac|weba|webm|aif|aiff|wma|mp4)$/i;

	function zh () {
		try { return !/^en/i.test ( PKLocale.getLang () ); } catch (e) { return true; }
	}
	function X ( a, b ) { return zh () ? a : b; }
	function esc ( s ) {
		return String ( s === undefined || s === null ? '' : s ).replace ( /[&<>"']/g, function ( c ) {
			return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ c ];
		});
	}
	function fmtSize ( n ) {
		n = n || 0;
		if (n < 1024) return n + ' B';
		if (n < 1048576) return (n / 1024).toFixed ( 1 ) + ' KB';
		if (n < 1073741824) return (n / 1048576).toFixed ( 1 ) + ' MB';
		return (n / 1073741824).toFixed ( 2 ) + ' GB';
	}
	function fmtDur ( s ) {
		s = Math.max (0, Math.round ( s || 0 ));
		var m = Math.floor ( s / 60 ), r = s % 60;
		return m + ':' + (r < 10 ? '0' : '') + r;
	}
	function baseName ( n ) { return String ( n || '' ).replace ( /^.*[\/\\]/, '' ).replace ( /\.[^.]+$/, '' ).toLowerCase (); }
	function A () { return PKAE._deps.audioSrc; }

	/* ---------------------------------------------------------------- 記住的資料夾（IndexedDB） */
	function dbOpen () {
		return new Promise ( function ( ok ) {
			var req;
			try { req = w.indexedDB.open ('soundit-link', 1); } catch (e) { ok ( null ); return ; }
			req.onupgradeneeded = function () { req.result.createObjectStore ('k'); };
			req.onsuccess = function () { ok ( req.result ); };
			req.onerror = req.onblocked = function () { ok ( null ); };
		});
	}
	function dirsGet () {
		return dbOpen ().then ( function ( db ) {
			if (!db) return [];
			return new Promise ( function ( ok ) {
				try {
					var r = db.transaction ('k').objectStore ('k').get ('dirs');
					r.onsuccess = function () { db.close (); ok ( r.result || [] ); };
					r.onerror = function () { db.close (); ok ( [] ); };
				} catch (e) { db.close (); ok ( [] ); }
			});
		});
	}
	function dirsPut ( list ) {
		return dbOpen ().then ( function ( db ) {
			if (!db) return false;
			return new Promise ( function ( ok ) {
				try {
					var tx = db.transaction ('k', 'readwrite');
					tx.objectStore ('k').put ( list, 'dirs' );
					tx.oncomplete = function () { db.close (); ok ( true ); };
					tx.onerror = tx.onabort = function () { db.close (); ok ( false ); };
				} catch (e) { db.close (); ok ( false ); }
			});
		});
	}
	async function rememberDir ( h ) {
		var list = await dirsGet ();
		for (var i = 0; i < list.length; ++i) {
			try { if (await list[i].isSameEntry ( h )) return ; } catch (e) {}
		}
		list.unshift ( h );
		await dirsPut ( list.slice (0, 6) );
	}
	async function hasPerm ( h, ask ) {
		try {
			var o = { mode: 'read' }, s = await h.queryPermission ( o );
			if (s === 'granted') return true;
			if (ask) return (await h.requestPermission ( o )) === 'granted';
		} catch (e) {}
		return false;
	}

	/* ---------------------------------------------------------------- 檔案清單（掃資料夾／拖進來的項目）
	 * 每筆 { name, size, get: () => Promise<File> }，大小在掃描時就取得，比對時才讀內容 */
	async function walkHandle ( dir, out, depth, budget ) {
		if (depth > 8) return ;
		for await (var pair of dir.entries ()) {
			if (budget.n <= 0) return ;
			var nm = pair[0], h = pair[1];
			if (h.kind === 'directory') { await walkHandle ( h, out, depth + 1, budget ); continue; }
			if (!AUDIO_RE.test ( nm )) continue;
			try {
				var f = await h.getFile ();
				--budget.n;
				out.push ({ name: nm, size: f.size, get: (function ( file ) { return function () { return Promise.resolve ( file ); }; })( f ) });
			} catch (e) {}
		}
	}
	function fileEntry ( f ) {
		return { name: f.name, size: f.size, get: function () { return Promise.resolve ( f ); } };
	}
	function readAll ( reader ) {
		return new Promise ( function ( ok ) {
			var all = [];
			(function more () {
				reader.readEntries ( function ( r ) {
					if (!r.length) { ok ( all ); return ; }
					all = all.concat ( Array.prototype.slice.call ( r ) );
					more ();
				}, function () { ok ( all ); });
			})();
		});
	}
	async function walkEntry ( en, out, depth, budget ) {
		if (budget.n <= 0 || depth > 8) return ;
		if (en.isFile) {
			if (!AUDIO_RE.test ( en.name )) return ;
			await new Promise ( function ( ok ) {
				en.file ( function ( f ) { --budget.n; out.push ( fileEntry ( f ) ); ok (); }, function () { ok (); });
			});
		}
		else if (en.isDirectory) {
			var list = await readAll ( en.createReader () );
			for (var i = 0; i < list.length; ++i) await walkEntry ( list[i], out, depth + 1, budget );
		}
	}
	function readBytes ( f ) {
		if (f.arrayBuffer) return f.arrayBuffer ();
		return new Promise ( function ( ok, bad ) {
			var r = new FileReader ();
			r.onload = function () { ok ( r.result ); };
			r.onerror = function () { bad ( new Error ('read') ); };
			r.readAsArrayBuffer ( f );
		});
	}

	/* ---------------------------------------------------------------- 自動找（載入專案時，不彈視窗） */
	var idx_p = null, idx_t = 0;
	function dirIndex () {
		if (idx_p && Date.now () - idx_t < 20000) return idx_p;
		idx_t = Date.now ();
		idx_p = (async function () {
			var out = [], budget = { n: 20000 }, list = await dirsGet ();
			for (var i = 0; i < list.length; ++i) {
				if (!(await hasPerm ( list[i], false ))) continue;
				try { await walkHandle ( list[i], out, 0, budget ); } catch (e) {}
			}
			return out;
		})();
		return idx_p;
	}

	/* 從候選清單裡找「大小與指紋都對得上」的檔案；回傳位元組或 null */
	async function findExact ( link, entries ) {
		if (!link || !link.size) return null;
		var c = entries.filter ( function ( e ) { return e.size === link.size; });
		var nm = baseName ( link.n );
		c.sort ( function ( a, b ) { return (baseName ( b.name ) === nm) - (baseName ( a.name ) === nm); });
		for (var i = 0; i < c.length && i < 12; ++i) {
			try {
				var bytes = await readBytes ( await c[i].get () );
				if (bytes.byteLength === link.size && (!link.h || A ().hash ( bytes ) === link.h)) return { bytes: bytes, name: c[i].name };
			} catch (e) {}
		}
		return null;
	}

	async function fetchLink ( link ) {
		if (!link.url || typeof w.fetch !== 'function') return null;
		try {
			var res = await w.fetch ( link.url );
			if (!res.ok) return null;
			var bytes = await res.arrayBuffer ();
			if (link.size && bytes.byteLength !== link.size) return null;
			if (link.h && A ().hash ( bytes ) !== link.h) return null;
			return { bytes: bytes, url: link.url };
		} catch (e) { return null; }
	}

	/* 載入專案（amss-format.js）時呼叫：回傳 { bytes, url? } 或 null（找不到就放占位） */
	function resolve ( link ) {
		return (async function () {
			if (!link || !link.size) return null;
			var hit = null;
			try { hit = await findExact ( link, await dirIndex () ); } catch (e) {}
			if (hit) return { bytes: hit.bytes };
			return await fetchLink ( link );
		})();
	}

	/* ---------------------------------------------------------------- 樣式 */
	function css () {
		if (d.getElementById ('pk_pl_css')) return ;
		var s = d.createElement ('style');
		s.id = 'pk_pl_css';
		s.textContent =
			'.pk_pl_note{font-size:12px;opacity:.75;margin:6px 0;line-height:1.5}' +
			'.pk_pl_bar{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 8px}' +
			'.pk_pl_btn{font:inherit;font-size:12px;padding:4px 10px;border-radius:4px;cursor:pointer;border:1px solid rgba(128,128,128,.5);background:rgba(128,128,128,.15);color:inherit}' +
			'.pk_pl_btn:hover{background:rgba(90,242,255,.25)}' +
			'.pk_pl_list{max-height:46vh;overflow:auto;border:1px solid rgba(128,128,128,.3);border-radius:4px;min-width:min(520px,80vw)}' +
			'.pk_pl_row{display:flex;gap:10px;align-items:center;justify-content:space-between;padding:7px 9px;border-bottom:1px solid rgba(128,128,128,.2);font-size:12px}' +
			'.pk_pl_row:last-child{border-bottom:0}' +
			'.pk_pl_main{min-width:0;flex:1}' +
			'.pk_pl_main b{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600}' +
			'.pk_pl_meta{opacity:.65;font-size:11px}' +
			'.pk_pl_st{text-align:right;flex:0 0 auto;max-width:48%}' +
			'.pk_pl_ok{color:#6ad28a}.pk_pl_bad{color:#ff9d6a}.pk_pl_warn{color:#ffd36a;display:block;margin-bottom:4px;text-align:left}' +
			'.pk_pl_drop{outline:2px dashed #5af2ff;outline-offset:-4px}' +
			'.pk_pl_opt{margin:6px 0 8px}.pk_pl_opt label{display:inline}.pk_pl_sum{display:block;margin:2px 0 8px 22px;font-size:12px;opacity:.75;line-height:1.5}';
		d.head.appendChild ( s );
	}

	function modalKeys ( app, q, id ) {
		app.ui.InteractionHandler.checkAndSet ('modal');
		app.ui.KeyHandler.addCallback ( id, function () { q.Destroy (); }, [27] );
	}
	function modalDone ( app, id ) {
		app.ui.InteractionHandler.on = false;
		app.ui.KeyHandler.removeCallback ( id );
	}

	/* ================================================================ 儲存專案：選項視窗 */
	function saveDialog ( app, name, info, run, cancelCb ) {
		css ();
		var KEY = 'pk_proj_lean', lean_pref = false, finished = false;
		try { lean_pref = w.localStorage.getItem ( KEY ) === '1'; } catch (e) {}
		var can_lean = info.link > 0;
		if (!can_lean) lean_pref = false;

		function sizeText ( bytes, est ) {
			if (est > 0) return (bytes > 0 ? fmtSize ( bytes ) + X (' ＋ 待壓縮的 FLAC（最多 ', ' + FLAC to encode (up to ') : X ('待壓縮的 FLAC（最多 ', 'FLAC to encode (up to ')) + fmtSize ( est ) + X ('）', ')');
			return fmtSize ( bytes );
		}
		var full_txt = X ('專案檔約 ', 'Project file about ') + sizeText ( info.full_bytes, info.full_est );
		var lean_txt = info.inline
			? X (info.link + ' 個連結、' + info.inline + ' 個內含（', info.link + ' linked, ' + info.inline + ' embedded (') + sizeText ( info.lean_bytes, info.lean_est ) + X ('）', ')')
			: X (info.link + ' 個連結，專案檔只有編輯資料（通常是 KB 等級）', info.link + ' linked; the project file holds edit data only (usually KBs)');

		var rows = info.items.map ( function ( it ) {
			var how;
			if (it.missing) how = '<span class="pk_pl_bad">' + X ('連結（尚未找到原檔）', 'Link (source not found yet)') + '</span>';
			else if (it.mode === 'file') how = X ('原檔 ', 'Original file ') + fmtSize ( it.bytes ) + '<span class="pk_pl_meta pk_pl_lean_only"> → ' + X ('只存連結', 'link only') + '</span>';
			else if (it.mode === 'flac') how = X ('內含 FLAC ', 'Embedded FLAC ') + (it.bytes ? fmtSize ( it.bytes ) : X ('（最多 ', '(up to ') + fmtSize ( it.est ) + X ('）', ')')) + '<span class="pk_pl_meta"> · ' + X ('處理過／錄音／剪貼的音訊，沒有原檔可連結', 'processed, recorded or pasted audio — no source to link') + '</span>';
			else how = X ('內含原始取樣 ', 'Embedded raw samples ') + fmtSize ( it.bytes );
			return '<div class="pk_pl_row"><div class="pk_pl_main"><b title="' + esc ( it.name ) + '">' + esc ( it.name ) + '</b></div><div class="pk_pl_st">' + how + '</div></div>';
		}).join ('');

		var body =
			'<div class="pk_row"><label for="pksvn">' + X ('檔名', 'File name') + '</label>' +
			'<input style="min-width:250px" class="pk_txt" type="text" id="pksvn" value="' + esc ( name || 'soundit-project' ) + '"></div>' +
			'<div class="pk_pl_opt"><input type="radio" class="pk_check" id="pksv1" name="pksvmode" value="full"' + (lean_pref ? '' : ' checked') + '>' +
			'<label for="pksv1">' + X ('完整專案', 'Full project') + '</label>' +
			'<span class="pk_pl_sum">' + X ('音訊放在檔案裡，單一檔案帶走就能開。', 'Audio is inside the file; one file is all you need to take along. ') + esc ( full_txt ) + '</span>' +
			'<input type="radio" class="pk_check" id="pksv2" name="pksvmode" value="lean"' + (lean_pref ? ' checked' : '') + (can_lean ? '' : ' disabled') + '>' +
			'<label for="pksv2"' + (can_lean ? '' : ' class="pk_dis"') + '>' + X ('精簡專案（連結原始檔）', 'Lean project (link source files)') + '</label>' +
			'<span class="pk_pl_sum">' + (can_lean
				? esc ( lean_txt ) + '。' + X ('開啟時需要原始檔（不能改名、不能改內容），找不到的可以之後再連結。', ' The original files are needed to open it (do not rename or edit them); missing ones can be linked afterwards.')
				: X ('沒有可連結的原始檔（音訊都是處理過、錄音或剪貼的）。', 'No source files to link (all audio is processed, recorded or pasted).')) + '</span></div>' +
			'<div class="pk_pl_list">' + rows + '</div>' +
			(info.missing ? '<div class="pk_pl_note">' + X ('有 ' + info.missing + ' 份音訊還沒連結到原檔，兩種模式都只會存下它們的連結。', info.missing + ' audio source(s) are not linked yet; both modes keep only their links.') + '</div>' : '');

		new PKSimpleModal ({
			title: X ('儲存專案', 'Save project'),
			clss: 'pk_modal_anim pk_fnt10',
			ondestroy: function () {
				modalDone ( app, 'modalPlSave' );
				if (!finished) { finished = true; cancelCb && cancelCb ( false ); }
			},
			buttons: [{
				title: X ('儲存', 'Save'), clss: 'pk_modal_a_accpt',
				callback: function ( q ) {
					var inp = q.el_body.querySelector ('#pksvn');
					var nm = (inp && inp.value.trim ()) || name || 'soundit-project';
					var lean = !!(q.el_body.querySelector ('#pksv2') && q.el_body.querySelector ('#pksv2').checked);
					try { w.localStorage.setItem ( KEY, lean ? '1' : '0' ); } catch (e) {}
					finished = true;
					q.Destroy ();
					run ( nm, lean, function ( ok ) { cancelCb && cancelCb ( !!ok ); });
				}
			}],
			body: body,
			setup: function ( q ) {
				modalKeys ( app, q, 'modalPlSave' );
				w.setTimeout ( function () {
					if (!q.el_body) return ;
					var lean_only = q.el_body.querySelectorAll ('.pk_pl_lean_only');
					function sync () {
						var on = !!(q.el_body.querySelector ('#pksv2') && q.el_body.querySelector ('#pksv2').checked);
						for (var i = 0; i < lean_only.length; ++i) lean_only[i].style.display = on ? '' : 'none';
					}
					q.el_body.addEventListener ('change', sync );
					sync ();
					var inp = q.el_body.querySelector ('#pksvn');
					inp && inp.select && inp.select ();
				}, 20 );
			}
		}).Show ();
	}

	/* ================================================================ 缺少的素材視窗 */
	var cur = null;

	function open ( app, opt ) {
		var mt = app.multitrack;
		if (!mt || !mt.GetMissing) return false;
		css ();
		if (cur) { cur.refresh (); return true; }

		var rows = mt.GetMissing ().map ( function ( m ) { return { m: m, ok: false, warn: null, busy: false }; });
		if (!rows.length) { try { OneUp ( X ('沒有缺少的素材', 'No missing media'), 1200 ); } catch (e) {} return false; }

		var modal = null, body = null, status_el = null, remembered = 0, prompt_dirs = 0, drop_on = false;
		var file_input = d.createElement ('input');
		file_input.type = 'file';
		file_input.accept = 'audio/*,.flac,.m4a,.aac,.opus,.ogg,.mp3,.wav';
		file_input.style.display = 'none';
		var pick_row = -1;

		function left () { return rows.filter ( function ( r ) { return !r.ok; }).length; }

		function rowHtml ( r, i ) {
			var inf = r.m.info, l = inf.link;
			var meta = [];
			if (l.size) meta.push ( fmtSize ( l.size ) );
			if (inf.rate) meta.push ( (inf.rate / 1000) + ' kHz' );
			if (inf.ch) meta.push ( inf.ch + ' ch' );
			if (inf.rate && inf.len) meta.push ( fmtDur ( inf.len / inf.rate ) );
			if (r.m.clips > 1) meta.push ( X (r.m.clips + ' 個片段使用', 'used by ' + r.m.clips + ' clips') );
			var st;
			if (r.ok) st = '<span class="pk_pl_ok">✔ ' + X ('已連結', 'Linked') + '</span>';
			else if (r.busy) st = '<span class="pk_pl_meta">' + X ('比對中…', 'Checking…') + '</span>';
			else if (r.warn) st = '<span class="pk_pl_warn">⚠ ' + esc ( r.warn.why ) + '</span>' +
				'<button class="pk_pl_btn" data-act="force" data-i="' + i + '">' + X ('仍要連結', 'Link anyway') + '</button> ' +
				'<button class="pk_pl_btn" data-act="cancel" data-i="' + i + '">' + X ('取消', 'Cancel') + '</button>';
			else st = '<span class="pk_pl_bad">✖ ' + X ('找不到', 'Not found') + '</span> <button class="pk_pl_btn" data-act="pick" data-i="' + i + '">' + X ('選擇檔案…', 'Choose file…') + '</button>';
			return '<div class="pk_pl_row"><div class="pk_pl_main"><b title="' + esc ( r.m.name ) + '">' + esc ( r.m.name ) + '</b><span class="pk_pl_meta">' + esc ( meta.join (' · ') ) + (l.url ? ' · ' + esc ( l.url ) : '') + '</span></div><div class="pk_pl_st">' + st + '</div></div>';
		}

		function draw () {
			if (!body) return ;
			var n = left ();
			var bar = '<div class="pk_pl_bar">' +
				(w.showDirectoryPicker ? '<button class="pk_pl_btn" data-act="dir">' + X ('選擇素材資料夾…', 'Choose media folder…') + '</button>' : '') +
				'<button class="pk_pl_btn" data-act="files">' + X ('選擇檔案…（可多選）', 'Choose files… (multiple)') + '</button>' +
				(prompt_dirs ? '<button class="pk_pl_btn" data-act="grant">' + X ('授權記住的資料夾（' + prompt_dirs + '）', 'Allow remembered folders (' + prompt_dirs + ')') + '</button>' : '') +
				'</div>';
			body.innerHTML =
				'<div class="pk_pl_note">' + (n
					? X ('專案已經開好；還缺 ' + n + ' 份素材，缺的片段先顯示成灰色、不出聲。把原始檔案或資料夾拖進這個視窗，或用下面的按鈕，會依「大小＋內容」自動比對，不會接錯檔。',
						'The project is open; ' + n + ' source(s) are still missing and show as grey, silent clips. Drop the original files or a folder onto this window, or use the buttons below — files are matched by size and content, so a wrong file is never linked silently.')
					: X ('全部素材都已連結。', 'All media is linked.')) + '</div>' + bar +
				'<div class="pk_pl_list">' + rows.map ( rowHtml ).join ('') + '</div>' +
				'<div class="pk_pl_note" id="pkplst"></div>';
			status_el = body.querySelector ('#pkplst');
		}
		function say ( s ) { if (status_el) status_el.textContent = s || ''; }

		/* 把位元組解碼、登記來源、換掉占位緩衝 */
		async function link ( r, bytes, found_name ) {
			var inf = r.m.info, dec = PKAE._deps.amssDecode;
			var b = await dec ( bytes, inf.rate );
			A ().set ( b, { bytes: bytes, kind: 1, url: inf.link.url || '' });
			A ().clearMissing ( r.m.buffer );
			mt.ReplaceBuffer ( r.m.buffer, b );
			r.m.buffer = b;
			r.ok = true;
			r.warn = null;
			return b;
		}

		/* 一批檔案去比對所有還沒連結的素材。回傳 { linked, warned } */
		async function matchFiles ( entries ) {
			var linked = 0, warned = 0;
			for (var i = 0; i < rows.length; ++i) {
				var r = rows[i];
				if (r.ok) continue;
				r.busy = true; draw ();
				var hit = null;
				try { hit = await findExact ( r.m.info.link, entries ); } catch (e) {}
				if (hit) {
					try { await link ( r, hit.bytes, hit.name ); ++linked; }
					catch (e) { r.warn = { why: X ('這個檔案解碼失敗', 'This file could not be decoded') }; }
				}
				else {
					/* 檔名相同但內容不同：不自動接，等使用者確認 */
					var nm = baseName ( r.m.info.link.n || r.m.name ), same = entries.filter ( function ( e ) { return baseName ( e.name ) === nm; })[0];
					if (same && !r.warn) { r.warn = { entry: same, why: X ('找到同名檔案「' + same.name + '」，但大小不同（原本 ' + fmtSize ( r.m.info.link.size ) + '，這個 ' + fmtSize ( same.size ) + '）', 'Found "' + same.name + '" with the same name, but its size differs (was ' + fmtSize ( r.m.info.link.size ) + ', this is ' + fmtSize ( same.size ) + ')') }; ++warned; }
				}
				r.busy = false;
				draw ();
			}
			return { linked: linked, warned: warned };
		}

		async function runMatch ( entries, label ) {
			if (!entries.length) { say ( X ('沒有找到音訊檔', 'No audio files found') ); return ; }
			say ( X ('比對中…（' + entries.length + ' 個檔案）', 'Matching… (' + entries.length + ' files)') );
			var res = await matchFiles ( entries );
			say ( X ('已連結 ' + res.linked + ' 份' + (res.warned ? '；' + res.warned + ' 份找到同名但內容不同的檔案，請確認' : '') + (left () ? '；還缺 ' + left () + ' 份' : ''),
				res.linked + ' linked' + (res.warned ? '; ' + res.warned + ' same-name file(s) with different content need confirmation' : '') + (left () ? '; ' + left () + ' still missing' : '')) );
			if (!left ()) finishSoon ();
		}

		function finishSoon () { w.setTimeout ( function () { cur && modal && modal.Destroy && modal.Destroy (); }, 1400 ); }

		async function checkPrompt () {
			var list = await dirsGet (), n = 0;
			for (var i = 0; i < list.length; ++i) if (!(await hasPerm ( list[i], false ))) ++n;
			prompt_dirs = n;
			remembered = list.length;
		}

		async function pickDir () {
			var h = null;
			try { h = await w.showDirectoryPicker ({ mode: 'read' }); } catch (e) { return ; }
			say ( X ('掃描資料夾中…', 'Scanning folder…') );
			var out = [];
			try { await walkHandle ( h, out, 0, { n: 20000 } ); } catch (e) {}
			await rememberDir ( h );
			idx_p = null;
			await runMatch ( out );
		}

		async function grantDirs () {
			var list = await dirsGet ();
			for (var i = 0; i < list.length; ++i) await hasPerm ( list[i], true );
			idx_p = null;
			await checkPrompt ();
			draw ();
			say ( X ('掃描記住的資料夾中…', 'Scanning remembered folders…') );
			await runMatch ( await dirIndex () );
		}

		/* 逐個素材手動連結：大小與指紋都對 → 直接接上；否則顯示警告，等使用者按「仍要連結」 */
		async function pickOne ( i, file ) {
			var r = rows[i];
			if (!r || !file) return ;
			r.busy = true; draw ();
			try {
				var bytes = await readBytes ( file ), l = r.m.info.link;
				if (bytes.byteLength === l.size && (!l.h || A ().hash ( bytes ) === l.h)) {
					await link ( r, bytes, file.name );
					say ( '' );
					if (!left ()) finishSoon ();
				}
				else r.warn = { file: file, why: X ('這個檔案和當初的不一樣（原本 ' + fmtSize ( l.size ) + '，這個 ' + fmtSize ( bytes.byteLength ) + (bytes.byteLength === l.size ? '，內容不同' : '') + '）。連結後片段的長度、波形可能對不上', 'This file differs from the original (was ' + fmtSize ( l.size ) + ', this is ' + fmtSize ( bytes.byteLength ) + (bytes.byteLength === l.size ? ', content differs' : '') + '). Clip length and waveform may not line up') };
			}
			catch (e) { r.warn = { why: X ('讀取或解碼失敗', 'Could not read or decode the file') }; }
			r.busy = false;
			draw ();
		}

		async function forceLink ( i ) {
			var r = rows[i];
			if (!r || !r.warn) return ;
			var wn = r.warn, f = wn.file;
			r.busy = true; draw ();
			try {
				if (!f && wn.entry) f = await wn.entry.get ();
				var bytes = await readBytes ( f );
				await link ( r, bytes, f.name );
				if (!left ()) finishSoon ();
			}
			catch (e) { r.warn = { why: X ('讀取或解碼失敗', 'Could not read or decode the file') }; }
			r.busy = false;
			draw ();
		}

		/* 拖進視窗：檔案或資料夾。要在 drop 事件裡「同步」取出項目，之後才能慢慢掃 */
		function onDragOver ( e ) {
			if (!e.dataTransfer || Array.prototype.indexOf.call ( e.dataTransfer.types || [], 'Files' ) < 0) return ;
			e.preventDefault ();
			e.stopPropagation ();
			try { e.dataTransfer.dropEffect = 'copy'; } catch (x) {}
			if (!drop_on && modal && modal.el) { drop_on = true; modal.el.classList.add ('pk_pl_drop'); }
		}
		function onDragLeave ( e ) {
			if (e.relatedTarget) return ;
			drop_on = false;
			modal && modal.el && modal.el.classList.remove ('pk_pl_drop');
		}
		function onDrop ( e ) {
			if (!e.dataTransfer || Array.prototype.indexOf.call ( e.dataTransfer.types || [], 'Files' ) < 0) return ;
			e.preventDefault ();
			e.stopPropagation ();
			e.stopImmediatePropagation ();		/* 不讓一般的「拖檔案匯入」接手 */
			drop_on = false;
			modal && modal.el && modal.el.classList.remove ('pk_pl_drop');
			var dt = e.dataTransfer, ens = [], plain = Array.prototype.slice.call ( dt.files || [] ), i;
			if (dt.items && dt.items.length && dt.items[0].webkitGetAsEntry)
				for (i = 0; i < dt.items.length; ++i) { var en = dt.items[i].webkitGetAsEntry (); if (en) ens.push ( en ); }
			(async function () {
				var out = [], budget = { n: 20000 };
				if (ens.length) for (var k = 0; k < ens.length; ++k) await walkEntry ( ens[k], out, 0, budget );
				else out = plain.filter ( function ( f ) { return AUDIO_RE.test ( f.name ); }).map ( fileEntry );
				await runMatch ( out );
			})();
		}

		function onClick ( e ) {
			var t = e.target;
			while (t && t !== body && !(t.getAttribute && t.getAttribute ('data-act'))) t = t.parentNode;
			if (!t || t === body) return ;
			var act = t.getAttribute ('data-act'), i = t.getAttribute ('data-i') / 1;
			if (act === 'dir') pickDir ();
			else if (act === 'files' || act === 'pick') {
				pick_row = act === 'pick' ? i : -1;
				file_input.multiple = act === 'files';
				file_input.value = '';
				file_input.click ();
			}
			else if (act === 'grant') grantDirs ();
			else if (act === 'force') forceLink ( i );
			else if (act === 'cancel') { rows[i].warn = null; draw (); }
		}
		file_input.onchange = function () {
			var fs = Array.prototype.slice.call ( file_input.files || [] );
			if (!fs.length) return ;
			if (pick_row >= 0) pickOne ( pick_row, fs[0] );
			else runMatch ( fs.map ( fileEntry ) );
		};

		function teardown () {
			w.removeEventListener ('dragover', onDragOver, true);
			w.removeEventListener ('dragleave', onDragLeave, true);
			w.removeEventListener ('drop', onDrop, true);
			try { file_input.parentNode && file_input.parentNode.removeChild ( file_input ); } catch (e) {}
			cur = null;
		}

		modal = new PKSimpleModal ({
			title: X ('缺少的素材', 'Missing media'),
			clss: 'pk_modal_anim pk_fnt10',
			ondestroy: function () { teardown (); modalDone ( app, 'modalPlMiss' ); },
			buttons: [{ title: X ('完成', 'Done'), clss: 'pk_modal_a_accpt', callback: function ( q ) { q.Destroy (); } }],
			body: '',
			setup: function ( q ) { modalKeys ( app, q, 'modalPlMiss' ); }
		});
		body = modal.el_body;
		body.addEventListener ('click', onClick );
		d.body.appendChild ( file_input );
		w.addEventListener ('dragover', onDragOver, true);
		w.addEventListener ('dragleave', onDragLeave, true);
		w.addEventListener ('drop', onDrop, true);
		draw ();
		modal.Show ();

		cur = {
			refresh: function () {
				var live = mt.GetMissing ();
				live.forEach ( function ( m ) {
					if (!rows.some ( function ( r ) { return r.m.buffer === m.buffer; })) rows.push ({ m: m, ok: false, warn: null, busy: false });
				});
				draw ();
			}
		};

		/* 記住的資料夾：已授權的先自動比對一次（載入專案時 resolve 已試過，從選單開啟才需要）；還沒授權的顯示按鈕 */
		(async function () {
			await checkPrompt ();
			draw ();
			if (!(opt && opt.auto) && remembered > prompt_dirs) {
				say ( X ('掃描記住的資料夾中…', 'Scanning remembered folders…') );
				idx_p = null;
				var ents = await dirIndex ();
				if (ents.length) await runMatch ( ents ); else say ( '' );
			}
		})();
		return true;
	}

	PKAE._deps.projectLink = { saveDialog: saveDialog, open: open, resolve: resolve };

})( window, document, PKAudioEditor );
