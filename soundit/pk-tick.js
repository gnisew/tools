/* pk-tick.js — 播放時鐘 AudioWorklet（原本以 data: URL 內嵌在 wavesurfer.js）
 * 每 2 個 render quantum（256 frames）通知主執行緒一次，節奏與舊的 ScriptProcessor 相同。
 * 主執行緒用 port.postMessage(1/0) 開關通知。 */
class PKTick extends AudioWorkletProcessor {
	constructor () {
		super ();
		this.on = 0;
		this.c = 0;
		this.port.onmessage = (e) => { this.on = e.data; };
	}
	process () {
		if (this.on && (++this.c & 1) === 0) this.port.postMessage (0);
		return true;
	}
}
registerProcessor ('pk-tick', PKTick);
