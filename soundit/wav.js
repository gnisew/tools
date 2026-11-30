/* [新增] 串流模式要用的轉換（16／24-bit、抖動）；載入失敗不影響舊路徑 */
try { importScripts ('pcm-convert.js'); } catch (e) {}

function interleave(L, R, Arr) {
    var len = L.length + R.length;
    var out = new Arr(len);
    var i = 0, j = 0, n = L.length;
    while (j < n) {
        out[i++] = L[j];
        out[i++] = R[j];
        ++j;
    }
    return out;
}

function writeString(view, offset, string) {
    for (var i = 0; i < string.length; i++) {
        view.setUint8(offset + i, string.charCodeAt(i));
    }
}

/* [新增] 寫入 RIFF／fmt／(fact)／data 標頭，回傳資料區起點。totalSamples＝所有聲道的取樣點總數 */
function writeHeader(view, totalSize, totalSamples, numChannels, sampleRate, bitDepth) {
    var bytesPerSample = bitDepth / 8;
    var dataLen = totalSamples * bytesPerSample;
    var isFloat = bitDepth === 32;
    var fmtSize = isFloat ? 18 : 16;

    writeString(view, 0, 'RIFF');
    view.setUint32(4, totalSize - 8, true);
    writeString(view, 8, 'WAVE');

    var p = 12;
    writeString(view, p, 'fmt ');
    view.setUint32(p + 4, fmtSize, true);
    view.setUint16(p + 8, isFloat ? 3 : 1, true);
    view.setUint16(p + 10, numChannels, true);
    view.setUint32(p + 12, sampleRate, true);
    view.setUint32(p + 16, sampleRate * numChannels * bytesPerSample, true);
    view.setUint16(p + 20, numChannels * bytesPerSample, true);
    view.setUint16(p + 22, bitDepth, true);
    if (isFloat) view.setUint16(p + 24, 0, true);
    p += 8 + fmtSize;

    if (isFloat) {
        writeString(view, p, 'fact');
        view.setUint32(p + 4, 4, true);
        view.setUint32(p + 8, totalSamples / numChannels, true);
        p += 12;
    }

    writeString(view, p, 'data');
    view.setUint32(p + 4, dataLen, true);
    return p + 8;
}

function wavSize(totalSamples, bitDepth) {
    var isFloat = bitDepth === 32;
    return 12 + 8 + (isFloat ? 18 : 16) + (isFloat ? 12 : 0) + 8 + totalSamples * (bitDepth / 8);
}

function encodeWAV(samples, numChannels, sampleRate, bitDepth) {
    var totalSize = wavSize(samples.length, bitDepth);
    var buffer = new ArrayBuffer(totalSize);
    var view = new DataView(buffer);
    var p = writeHeader(view, totalSize, samples.length, numChannels, sampleRate, bitDepth);

    if (bitDepth === 16) {
        for (var i = 0; i < samples.length; ++i, p += 2)
            view.setInt16(p, samples[i], true);
    } else if (bitDepth === 24) {
        for (var i = 0; i < samples.length; ++i, p += 3) {
            var v = samples[i];
            view.setUint8(p,     v & 0xff);
            view.setUint8(p + 1, (v >> 8) & 0xff);
            view.setUint8(p + 2, (v >> 16) & 0xff);
        }
    } else {
        for (var i = 0; i < samples.length; ++i, p += 4)
            view.setFloat32(p, samples[i], true);
    }

    return buffer;
}


/* ---------------------------------------------------------------------------
 * [新增] 串流模式（標頭帶 stream:1）
 * 主執行緒只送 Float32 小塊 { l, r, m }（m＝要與 l 平均的另一聲道），最後送 { end:1 }；
 * 這裡邊轉換邊寫進「一次配置好」的最終 ArrayBuffer，不再有 Int16／Int32 全長陣列與 interleave 的副本。
 * 每處理完一塊回 { ack:1 }，主執行緒據此限制在途塊數（避免主執行緒送得比這裡處理快而堆積記憶體）。
 * --------------------------------------------------------------------------- */
var st = null;

function startStream(h) {
    var bits = (h.bit_depth / 1) || 16;
    var ch = h.channels / 1;
    var n = h.samples / 1 || 0;
    var total = n * ch;
    var size = wavSize(total, bits);
    var buffer = new ArrayBuffer(size);
    var view = new DataView(buffer);
    var p = writeHeader(view, size, total, ch, h.sample_rate / 1, bits);
    st = {
        bits: bits, ch: ch, n: n, buffer: buffer, view: view, u8: new Uint8Array(buffer),
        p: p, done: 0, last_pct: -1,
        conv: self.PKPCM ? self.PKPCM.create(bits, h.dither | 0).convert : null
    };
}

function writeChunk(c) {
    var l = c.l, r = c.r, m = c.m;
    var n = Math.min(l.length, st.n - st.done);
    var u8 = st.u8, view = st.view, conv = st.conv, p = st.p, bits = st.bits;
    var i, a, b, v;

    if (bits === 16) {
        for (i = 0; i < n; ++i) {
            a = m ? (l[i] + m[i]) * 0.5 : l[i];
            v = conv(a);
            u8[p++] = v & 0xff; u8[p++] = (v >> 8) & 0xff;
            if (r) {
                v = conv(r[i]);
                u8[p++] = v & 0xff; u8[p++] = (v >> 8) & 0xff;
            }
        }
    } else if (bits === 24) {
        for (i = 0; i < n; ++i) {
            a = m ? (l[i] + m[i]) * 0.5 : l[i];
            v = conv(a);
            u8[p++] = v & 0xff; u8[p++] = (v >> 8) & 0xff; u8[p++] = (v >> 16) & 0xff;
            if (r) {
                v = conv(r[i]);
                u8[p++] = v & 0xff; u8[p++] = (v >> 8) & 0xff; u8[p++] = (v >> 16) & 0xff;
            }
        }
    } else {
        for (i = 0; i < n; ++i) {
            a = m ? (l[i] + m[i]) * 0.5 : l[i];
            view.setFloat32(p, a, true); p += 4;
            if (r) { view.setFloat32(p, r[i], true); p += 4; }
        }
    }

    st.p = p;
    st.done += n;
    var pct = st.n ? Math.min(99, ((st.done / st.n) * 100) >> 0) : 0;
    if (pct !== st.last_pct) { st.last_pct = pct; postMessage({ percentage: pct }); }
    postMessage({ ack: 1 });
}

function finishStream() {
    var blob = new Blob([st.buffer], { type: 'audio/wav' });
    st = null;
    postMessage(blob);
}

var sample_rate = 44100;

var channels = 1;
var bit_depth = 16;

var left_buf = null;
var right_buf = null;
var first_buffer = true;

onmessage = function( ev ) {
    if (!ev.data) return ;

    /* [新增] 串流模式：資料塊與結束訊號（舊路徑不會進來這裡） */
    if (st && !ev.data.sample_rate) {
        if (ev.data.end) finishStream();
        else writeChunk(ev.data);
        return ;
    }

	if (ev.data.sample_rate) {
        if (ev.data.stream) { startStream(ev.data); return ; }
		sample_rate = ev.data.sample_rate / 1;
        channels = ev.data.channels / 1;
        bit_depth = (ev.data.bit_depth / 1) || 16;

		return ;
	}

    if (first_buffer) {
        left_buf = ev.data;
        first_buffer = false;

        if (channels > 1) return ;
    }
    else if (channels > 1) {
        right_buf = ev.data;
    }

    var Arr = bit_depth === 32 ? Float32Array :
              bit_depth === 24 ? Int32Array :
              Int16Array;

    var L = new Arr (left_buf);
    var R = right_buf ? new Arr (right_buf) : null;
    var interleaved = R ? interleave (L, R, Arr) : L;

    var encoded = encodeWAV(interleaved, channels, sample_rate, bit_depth);
    var audioBlob = new Blob([encoded], { type: 'audio/wav' });

    postMessage( audioBlob );
}
