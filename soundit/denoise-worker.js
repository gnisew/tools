/* Soundit 降噪 Worker
 * 在背景執行 RNNoise（rnn_denoise.js / rnn_denoise.wasm），處理期間介面不會凍結。
 *
 * 訊息：
 *   主執行緒 → Worker  { id, rate, chans: [Float32Array, ...] }   （chans 以 transfer 傳入；rate＝音訊「真實」取樣率）
 *   Worker → 主執行緒  { type:'progress', id, p }                 p = 0~100
 *                       { type:'done', id, chans: [Float32Array, ...] }
 *                       { type:'error', id, message }
 *
 * 設計重點（皆已用實測驗證）：
 *   - RNN 狀態每次呼叫都會重設，所以長音訊分塊處理時，每塊前後各多帶 OVERLAP 秒暖機，
 *     輸出只取中間；重疊 0.5 秒時與整段處理的差異約 45 dB SNR（不重疊只有約 32 dB）。
 *   - rnn_denoise.js 內建的 wasm_denoise_stream_perf 不會釋放輸入與輸出緩衝；
 *     這裡處理完立刻 _free 輸入、wasm_freeBuffer 輸出，記憶體不會隨處理量成長。
 *   - [新增] RNNoise 以 48 kHz 訓練。非 48 kHz 的音訊先用 PKResample.sinc 轉成 48 kHz、處理完再轉回，
 *     並把長度補齊／截成與原檔相同。resample-sinc.js 載入失敗，或比例太怪（sinc 回傳 null）時，
 *     退回舊做法：直接把真實取樣率交給 wasm（wasm 內部自己處理）。
 *   - [新增] wasm 的輸出會延遲約一個影格（10 ms，約 round(rate/100) - 1 個取樣點，實測 48k=479、44.1k=440）。
 *     處理時在尾端補零、丟掉開頭多出的點，讓輸出與輸入逐點對齊。要關閉設 COMPENSATE = false。
 */
'use strict';

var CHUNK_SEC = 10;
var OVERLAP_SEC = 0.5;
var RNN_RATE = 48000;
var COMPENSATE = true;

var ready = false;
var pending = [];

self.Module = {
	print: function () {},
	printErr: function () {},
	onRuntimeInitialized: function () {
		ready = true;
		var list = pending;
		pending = [];
		for (var i = 0; i < list.length; ++i) handle ( list[i] );
	}
};

try {
	importScripts ('rnn_denoise.js');
} catch (e) {
	self.postMessage ({ type: 'error', id: 0, message: 'load: ' + (e && e.message ? e.message : e) });
}

/* [新增] 重採樣器；載不到就算了，之後走退路 */
try { importScripts ('resample-sinc.js'); } catch (e) {}

/* 單段降噪：複製進 wasm → 處理 → 複製結果 → 釋放輸入與輸出 */
function runOnce ( arr, rate ) {
	var n = arr.length;
	/* [新增] 延遲補償：尾端多補 lat 個 0，結果丟掉開頭 lat 個點 */
	var lat = COMPENSATE ? Math.max ( 0, Math.round ( rate / 100 ) - 1 ) : 0;
	var m = n + lat;
	var ptr = Module._malloc ( m * 4 );
	var view = new Float32Array ( wasmMemory.buffer, ptr, m );
	view.set ( arr );
	if (lat) view.fill ( 0, n );
	var outp = wasm_rnnDenoise_rawmem ( ptr, rate, 1, m );
	/* 呼叫後才取 buffer：wasm 記憶體可能在呼叫中成長 */
	var res = new Float32Array ( wasmMemory.buffer, outp + lat * 4, n ).slice ();
	Module._free ( ptr );
	wasm_freeBuffer ();
	return res;
}

/* 同步、分塊、以 rate 當作 wasm 的取樣率標示 */
function denoiseAt ( x, rate, onChunk ) {
	var n = x.length;
	var C = Math.max ( 1, Math.round ( CHUNK_SEC * rate ) );
	var O = Math.round ( OVERLAP_SEC * rate );

	if (n <= C + 2 * O) {
		var one = runOnce ( x, rate );
		onChunk ( 1 );
		return one;
	}

	var out = new Float32Array ( n );
	var total = Math.ceil ( n / C );
	for (var s = 0, k = 0; s < n; s += C, ++k) {
		var a = Math.max ( 0, s - O );
		var b = Math.min ( n, s + C + O );
		var y = runOnce ( x.subarray ( a, b ), rate );
		var keep = Math.min ( C, n - s );
		out.set ( y.subarray ( s - a, s - a + keep ), s );
		onChunk ( (k + 1) / total );
	}
	return out;
}

/* [新增] 長度統一成 n（轉來轉去可能差幾個點） */
function fitLen ( a, n ) {
	if (a.length === n) return a;
	var b = new Float32Array ( n );
	b.set ( a.subarray ( 0, n ) );
	return b;
}

/* [新增] 單一聲道：非 48 kHz 時前後各轉一次。回傳 Promise<Float32Array> */
function denoiseChannel ( x, rate, onChunk ) {
	var R = self.PKResample;
	if (rate === RNN_RATE || !R || !R.sinc) return Promise.resolve ( denoiseAt ( x, rate, onChunk ) );

	var up = R.sinc ( x, rate, RNN_RATE );
	if (!up) return Promise.resolve ( denoiseAt ( x, rate, onChunk ) );	/* 比例太怪：退回舊做法 */

	return up.then (function ( u ) {
		var y = denoiseAt ( u, RNN_RATE, function ( f ) { onChunk ( 0.05 + f * 0.9 ); } );
		var back = R.sinc ( y, RNN_RATE, rate );
		if (!back) throw new Error ('resample back failed');
		return back;
	}).then (function ( z ) {
		onChunk ( 1 );
		return fitLen ( z, x.length );
	});
}

function handle ( msg ) {
	if (!ready) { pending.push ( msg ); return ; }

	var chans = msg.chans;
	var rate = msg.rate || 44100;
	var out = [];
	var transfer = [];
	var last_p = -1;

	function step ( c ) {
		if (c >= chans.length) return Promise.resolve ();
		return denoiseChannel ( chans[c], rate, function ( frac ) {
			var p = Math.floor ( (c + frac) / chans.length * 100 );
			if (p !== last_p) {
				last_p = p;
				self.postMessage ({ type: 'progress', id: msg.id, p: p });
			}
		}).then (function ( res ) {
			out.push ( res );
			transfer.push ( res.buffer );
			return step ( c + 1 );
		});
	}

	step ( 0 ).then (function () {
		self.postMessage ({ type: 'done', id: msg.id, chans: out }, transfer );
	}).catch (function ( err ) {
		self.postMessage ({ type: 'error', id: msg.id, message: err && err.message ? err.message : String ( err ) });
	});
}

self.onmessage = function ( ev ) {
	handle ( ev.data );
};
