/* Soundit 重採樣 Worker
 * 在背景執行 resample-sinc.js（多相 windowed-sinc），長檔案轉換取樣率時不佔用主執行緒。
 *
 * 訊息：
 *   主執行緒 → Worker  { id, samples: Float32Array, in_rate, out_rate }   （samples 以 transfer 傳入）
 *   Worker → 主執行緒  { id, samples: Float32Array }                       （成功；以 transfer 傳回）
 *                       { id, samples: null, message? }                    （無法處理：比例太怪、載入失敗或出錯；
 *                                                                           呼叫端要改走主執行緒路徑）
 */
'use strict';

try { importScripts ('resample-sinc.js'); } catch (e) {}

function fail ( id, err ) {
	self.postMessage ({ id: id, samples: null, message: err ? (err.message || String ( err )) : '' });
}

self.onmessage = function ( ev ) {
	var m = ev.data || {};
	try {
		var R = self.PKResample;
		var job = (R && R.sinc && m.samples) ? R.sinc ( m.samples, m.in_rate, m.out_rate ) : null;
		if (!job) { fail ( m.id ); return ; }
		job.then (function ( out ) {
			self.postMessage ({ id: m.id, samples: out }, [ out.buffer ]);
		}).catch (function ( err ) { fail ( m.id, err ); });
	}
	catch ( err ) { fail ( m.id, err ); }
};
