const { createApp, ref, onMounted, nextTick } = Vue;

createApp({
    setup() {
        const containerRef = ref(null);
        const canvasRef = ref(null);
        let ctx = null, width = 0, height = 0;

        const score = ref(0);
        const answered = ref(false);
        const correct = ref(false);
        const message = ref([]);
        // 題目只存角度，旋轉螢幕只重畫、不換題
        let q = null;

        const DOT = 0.75;   // 選項圓點距離（相對光線長度）
        const HINT_SCORE = 3;     // 前 3 分有虛線提示
        const FOOD_SCORE = 6;     // 拿到 6 分後（第 7 分起）改用點心
        const TILT_SCORE = 2;     // 拿到 2 分後鏡子開始傾斜
        const FOODS = ['🍩', '🍪', '🧁', '🍰', '🍮', '🍭', '🍫', '🍦', '🍡', '🥟', '🍿', '🥨', '🍓', '🍉'];
        const dotR = () => 18 * scale();                         // 圓點半徑
        const hitR = () => Math.max(30, dotR() + 12);            // 點擊範圍比圖示大，手指好點
        const rad = (d) => d * Math.PI / 180;
        const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
        const shuffle = (arr) => {
            for (let i = arr.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                [arr[i], arr[j]] = [arr[j], arr[i]];
            }
            return arr;
        };

        // ===== 版面：圖形盡量放大並置中 =====
        const fit = (h) => Math.max(80, Math.min(width * 0.47, (h - 60) / 1.32));
        // 圖形若會伸到右下角的「下一題」按鈕，底部就預留空間
        const usableHeight = () => width / 2 - fit(height) < 190 ? height - 70 : height;
        const radius = () => fit(usableHeight());
        const center = () => ({ x: width / 2, y: (usableHeight() - radius() * 1.32) / 2 + radius() + 8 });
        const scale = () => Math.min(1.6, Math.max(0.75, radius() / 300));
        const point = (dir, dist = radius()) => ({
            x: center().x + Math.cos(rad(dir)) * dist,
            y: center().y + Math.sin(rad(dir)) * dist
        });
        const normal = () => q.tilt - 90;

        // ===== 出題 =====
        const generateLevel = () => {
            const s = pick([-1, 1]);                  // 反射光在法線哪一側
            const i = pick([30, 35, 55, 60]);         // 入射角
            const tilt = score.value < TILT_SCORE ? 0 : pick([-1, 1]) * pick([10, 15, 20]);

            // 錯誤選項：彼此、正確答案、入射光都至少相差 20 度，圓點不重疊
            const used = [-s * i, s * i];
            const wrong = [];
            for (const a of shuffle([0, s * (90 - i), s * (i > 45 ? i - 28 : i + 28), -s * (90 - i)])) {
                if (wrong.length < 2 && used.every(u => Math.abs(u - a) >= 20)) {
                    used.push(a);
                    wrong.push({ a, ok: false });
                }
            }
            const options = shuffle([{ a: s * i, ok: true }, ...wrong])
                ;
            const food = score.value >= FOOD_SCORE;
            const labels = food ? shuffle([...FOODS]).slice(0, 3) : ['A', 'B', 'C'];
            options.forEach((o, k) => o.label = labels[k]);

            // 出題時就決定提示與圖示，作答加分後畫面不會跟著變
            q = { s, i, tilt, options, food, hint: score.value < HINT_SCORE, chosen: null };
            answered.value = false;
            nextTick(draw);
        };

        // ===== 繪圖 =====
        const line = (a, b, color, w, dash = []) => {
            ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = w * scale();
            ctx.setLineDash(dash); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
            ctx.restore();
        };
        const ray = (from, to, color) => {
            line(from, to, color, 6);
            const a = Math.atan2(to.y - from.y, to.x - from.x), s = 24 * scale();
            const x = from.x + (to.x - from.x) * 0.5, y = from.y + (to.y - from.y) * 0.5;
            ctx.save(); ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(x, y);
            ctx.lineTo(x - s * Math.cos(a - 0.5), y - s * Math.sin(a - 0.5));
            ctx.lineTo(x - s * Math.cos(a + 0.5), y - s * Math.sin(a + 0.5));
            ctx.fill(); ctx.restore();
        };
        const circle = (p, r, fill, stroke) => {
            ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
            ctx.fillStyle = fill; ctx.fill();
            ctx.lineWidth = 3; ctx.strokeStyle = stroke; ctx.stroke();
        };
        const text = (str, p, color, size) => {
            ctx.save(); ctx.font = `bold ${size * scale()}px sans-serif`;
            ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillStyle = color; ctx.fillText(str, p.x, p.y); ctx.restore();
        };
        const arc = (to, r, color) => {
            const c = center(), from = normal();
            ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = 4; ctx.beginPath();
            ctx.arc(c.x, c.y, r, rad(Math.min(from, to)), rad(Math.max(from, to))); ctx.stroke(); ctx.restore();
            text(`${q.i}°`, point((from + to) / 2, r + 28 * scale()), color, 24);
        };

        const draw = () => {
            if (!ctx || !q) return;
            ctx.clearRect(0, 0, width, height);
            const c = center(), R = radius(), n = normal(), done = answered.value;

            // 鏡子（背面有斜線）
            const m1 = point(q.tilt, R * 0.9), m2 = point(q.tilt + 180, R * 0.9);
            for (let k = 0; k <= 16; k++) {
                const p = { x: m2.x + (m1.x - m2.x) * k / 16, y: m2.y + (m1.y - m2.y) * k / 16 };
                line(p, { x: p.x + Math.cos(rad(q.tilt + 125)) * 18 * scale(), y: p.y + Math.sin(rad(q.tilt + 125)) * 18 * scale() }, '#64748b', 3);
            }
            line(m1, m2, '#e2e8f0', 9);

            // 法線
            line(c, point(n, R * 0.92), '#94a3b8', 3, [8, 10]);
            text('法線', point(n, R), '#cbd5e1', 22);

            // 選項虛線
            if (!done && q.hint) q.options.forEach(o => line(c, point(n + o.a, R * DOT), '#475569', 3, [4, 10]));

            // 入射光與光源
            const src = point(n - q.s * q.i);
            ray(src, c, '#facc15');
            circle(src, 18 * scale(), '#facc15', '#fff');

            // 作答後：反射光與兩個角度
            if (done) {
                ray(c, point(n + q.s * q.i), '#4ade80');
                arc(n - q.s * q.i, R * 0.28, '#facc15');
                arc(n + q.s * q.i, R * 0.36, '#4ade80');
            }

            // 選項：A、B、C 圓點，或點心 Emoji
            q.options.forEach((o, k) => {
                const p = point(n + o.a, R * DOT);
                const mark = done && o.ok ? '#16a34a' : done && k === q.chosen ? '#dc2626' : null;
                ctx.save();
                ctx.globalAlpha = done && !mark ? 0.25 : 1;
                if (q.food) {
                    if (mark) circle(p, dotR() * 1.8, mark, '#fff');
                    text(o.label, p, '#fff', 46);
                } else {
                    circle(p, dotR(), mark || '#334155', '#cbd5e1');
                    text(o.label, p, '#fff', 20);
                }
                ctx.restore();
            });
        };

        // ===== 作答與流程 =====
        const handleDown = (e) => {
            if (answered.value) return;
            const r = canvasRef.value.getBoundingClientRect();
            const x = e.clientX - r.left, y = e.clientY - r.top;
            const k = q.options.findIndex(o => {
                const p = point(normal() + o.a, radius() * DOT);
                return Math.hypot(x - p.x, y - p.y) < hitR();
            });
            if (k < 0) return;

            q.chosen = k;
            correct.value = q.options[k].ok;
            if (correct.value) score.value += 1;        // 答對得 1 分
            // 分成兩段，手機上會在中間換行
            message.value = [correct.value ? '✅ 答對 +1　' : '❌ 答錯了　', `入射角＝反射角＝${q.i}°`];
            answered.value = true;
            nextTick(draw);
        };

        const nextQuestion = () => generateLevel();   // 不限題數

        const resizeCanvas = () => {
            const dpr = window.devicePixelRatio || 1;
            width = containerRef.value.clientWidth;
            height = containerRef.value.clientHeight;
            canvasRef.value.width = width * dpr; canvasRef.value.height = height * dpr;
            ctx = canvasRef.value.getContext('2d');
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            draw();
        };

        onMounted(() => {
            generateLevel();
            new ResizeObserver(resizeCanvas).observe(containerRef.value);
        });

        return { containerRef, canvasRef, score, answered, correct, message, handleDown, nextQuestion };
    }
}).mount('#app');
