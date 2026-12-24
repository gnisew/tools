const { createApp, ref, onMounted, watch } = Vue;

createApp({
    setup() {
        const containerRef = ref(null);
        const canvasRef = ref(null);
        let ctx = null, width = 0, height = 0;

        const simParams = ref({
            sourceX: 200,
            mirrorAngle: 0,
            showAngles: false,
            showLabels: false
        });

        // [增加] 遊戲狀態
        // [修改] 不限題數；兩種模式的題號與分數分開累積
        const stats = { guess: { round: 1, score: 0 }, target: { round: 1, score: 0 } };
        let boomStart = 0; // [增加] 爆炸動畫起始時間
        const game = ref({ mode: 'explore', round: 1, score: 0, guess: 45, answered: false, message: '', target: null });
        let saved = null;

        const incidence = (sx, mirrorAngle) => {
            const a = Math.atan2(80 - getInterfaceY(), sx - width / 2);
            return Math.abs(deg(a - rad(mirrorAngle - 90)));
        };
        const rand = (min, max) => min + Math.random() * (max - min);

        // [增加] 出題
        const newRound = () => {
            const g = game.value, p = simParams.value;
            g.answered = false; g.message = ''; g.guess = 45; g.target = null;
            g.shot = false; g.tries = 0; // [增加]
            const cx = width / 2, cy = getInterfaceY();
            for (let i = 0; i < 500; i++) {
                // [修改] 猜角度前 3 題平面鏡，第 4 題起傾斜
                const flat = g.mode === 'guess' && g.round <= 3;
                const m = flat ? 0 : rand(-30, 30), sx = rand(20, width - 20), th = incidence(sx, m);
                if (th < 5 || th > 75) continue;
                if (g.mode === 'guess' && !flat && Math.abs(m) < 8) continue; // [增加] 傾斜要看得出來
                if (g.mode === 'guess') { p.sourceX = sx; p.mirrorAngle = m; return; }
                // 打靶：靶心放在「正確鏡面角度」的反射線上
                const ray = calculateRay(sx, 80, cx, cy, m);
                const ux = (ray.end.x - cx), uy = (ray.end.y - cy), n = Math.hypot(ux, uy);
                const d = rand(180, 420), tx = cx + ux / n * d, ty = cy + uy / n * d;
                if (Math.abs(m) < 8 || tx < 180 || tx > width - 30 || ty < 30 || ty > cy - 50) continue;
                p.sourceX = sx; p.mirrorAngle = 0; g.target = { x: tx, y: ty };
                return;
            }
        };

        const setMode = (mode) => {
            const g = game.value;
            if (mode === g.mode) return; // [增加] 重按同一模式不換題
            if (g.mode === 'explore') saved = { ...simParams.value };
            else stats[g.mode] = { round: g.answered ? g.round + 1 : g.round, score: g.score };
            g.mode = mode;
            if (stats[mode]) Object.assign(g, stats[mode]);
            if (mode === 'explore') {
                Object.assign(simParams.value, { sourceX: saved ? saved.sourceX : 200, mirrorAngle: saved ? saved.mirrorAngle : 0 });
                g.answered = false; g.shot = false; g.message = ''; g.target = null; // [修改]
            } else newRound();
        };

        // [增加] 作答
        const submit = () => {
            const g = game.value;
            if (g.answered || g.shot) return; // [修改] 沒動鏡子不重複發射
            if (g.mode === 'guess') {
                g.answered = true;
                const real = incidence(simParams.value.sourceX, simParams.value.mirrorAngle);
                const err = Math.abs(real - g.guess);
                const pts = err <= 1 ? 15 : err <= 5 ? 10 : 0;
                g.score += pts;
                g.message = `答案 ${real.toFixed(1)}°，差 ${err.toFixed(1)}°，` + (pts ? `+${pts} 分` : '沒得分');
            } else {
                const cx = width / 2, cy = getInterfaceY(), t = g.target;
                const ray = calculateRay(simParams.value.sourceX, 80, cx, cy, simParams.value.mirrorAngle);
                const ux = ray.end.x - cx, uy = ray.end.y - cy, n = Math.hypot(ux, uy);
                const along = ((t.x - cx) * ux + (t.y - cy) * uy) / n;
                const miss = along > 0 ? Math.abs((t.x - cx) * uy - (t.y - cy) * ux) / n : Infinity;
                const hit = miss <= 25;
                // [修改] 打中才算完成；越少次打中分數越高
                g.tries++;
                g.shot = true;
                g.answered = hit;
                const pts = g.tries === 1 ? 10 : g.tries === 2 ? 7 : 5;
                if (hit) {
                    g.score += pts;
                    boomStart = performance.now();
                    requestAnimationFrame(animateBoom); // [增加]
                }
                g.message = hit ? `第 ${g.tries} 次命中！+${pts} 分` : '沒打中，調整鏡子再試一次';
            }
        };

        const nextRound = () => {
            const g = game.value;
            g.round++; // [修改]
            newRound();
        };

        const isDragging = ref(false);
        const dragTarget = ref(null);

        // 工具函數
        const rad = (deg) => deg * Math.PI / 180;
        const deg = (r) => r * 180 / Math.PI;
        // [修改] 窄螢幕玩遊戲時鏡子上移，避免被角落按鈕擋到
        const getInterfaceY = () => height * (width < 700 && game.value.mode !== 'explore' ? 0.58 : 0.7);
        
        const getMirrorCoords = (cx, cy, angleDeg, len = 320) => {
            const r = rad(angleDeg || 0);
            const dx = (len / 2) * Math.cos(r);
            const dy = (len / 2) * Math.sin(r);
            return { x1: cx - dx, y1: cy - dy, x2: cx + dx, y2: cy + dy };
        };

        const calculateRay = (sx, sy, cx, cy, angleDeg) => {
            const mRad = rad(angleDeg || 0);
            const normalRad = mRad - Math.PI / 2;
            const dx = cx - sx, dy = cy - sy;
            const dist = Math.sqrt(dx * dx + dy * dy);
            const ix = dx / dist, iy = dy / dist;
            const nx = Math.cos(normalRad), ny = Math.sin(normalRad);
            const dot = ix * nx + iy * ny;
            const rx = ix - 2 * dot * nx, ry = iy - 2 * dot * ny;
            const len = Math.max(width, height) * 1.5;
            return { 
                start: { x: sx, y: sy }, 
                hit: { x: cx, y: cy }, 
                end: { x: cx + rx * len, y: cy + ry * len }, 
                normalAngle: normalRad 
            };
        };

        const drawDashedArrow = (x1, y1, x2, y2, color) => {
            ctx.save(); ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 4;
            ctx.setLineDash([12, 12]); ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
            const angle = Math.atan2(y2 - y1, x2 - x1);
            const drawHead = (px, py) => {
                ctx.beginPath(); const s = 14; ctx.moveTo(px, py);
                ctx.lineTo(px - s * Math.cos(angle - Math.PI / 6), py - s * Math.sin(angle - Math.PI / 6));
                ctx.lineTo(px - s * Math.cos(angle + Math.PI / 6), py - s * Math.sin(angle + Math.PI / 6));
                ctx.setLineDash([]); ctx.fill();
            };
            drawHead(x1 + (x2 - x1) * 0.6, y1 + (y2 - y1) * 0.6);
            drawHead(x2, y2); ctx.restore();
        };

        // --- 主繪圖 ---
const draw = () => {
            if (!ctx) return;
            ctx.clearRect(0, 0, width, height);
            const cy = getInterfaceY();
            const cx = width / 2;
            const mc = getMirrorCoords(cx, cy, simParams.value.mirrorAngle);

            // 1. 畫背景格線 (略，保持原樣)
            ctx.strokeStyle = '#1e293b'; ctx.lineWidth = 1;
            ctx.beginPath();
            for(let i=0; i<width; i+=40) { ctx.moveTo(i,0); ctx.lineTo(i,height); }
            for(let i=0; i<height; i+=40) { ctx.moveTo(0,i); ctx.lineTo(width,i); }
            ctx.stroke();

            // 2. 畫反射面 (鏡子)
            ctx.save(); 
            ctx.lineWidth = 8; ctx.strokeStyle = '#94a3b8';
            ctx.beginPath(); ctx.moveTo(mc.x1, mc.y1); ctx.lineTo(mc.x2, mc.y2); ctx.stroke();
            ctx.lineWidth = 3; ctx.strokeStyle = '#f8fafc';
            ctx.beginPath(); ctx.moveTo(mc.x1, mc.y1); ctx.lineTo(mc.x2, mc.y2); ctx.stroke();
            // 鏡子拖拽點
            ctx.beginPath(); ctx.arc(mc.x2, mc.y2, 12, 0, Math.PI * 2); ctx.fillStyle = 'white'; ctx.fill(); ctx.stroke();
            ctx.restore();

            const ray = calculateRay(simParams.value.sourceX, 80, cx, cy, simParams.value.mirrorAngle);

            // [增加] 遊戲中的顯示規則
            const g = game.value;
            const exploring = g.mode === 'explore';
            const reveal = exploring || g.answered || g.shot; // [修改]

            // [增加] 畫靶心
            if (g.target && !(g.mode === 'target' && g.answered)) { // [修改] 命中後靶消失
                [[25, '#ef4444'], [16, '#f8fafc'], [8, '#ef4444']].forEach(([r, color]) => {
                    ctx.beginPath(); ctx.arc(g.target.x, g.target.y, r, 0, Math.PI * 2);
                    ctx.fillStyle = color; ctx.fill();
                });
            }

            // 3. 畫法線
            ctx.save(); ctx.setLineDash([4, 6]); ctx.strokeStyle = 'rgba(255,255,255,0.4)';
            ctx.beginPath(); ctx.moveTo(cx, cy);
            ctx.lineTo(cx + Math.cos(ray.normalAngle) * 300, cy + Math.sin(ray.normalAngle) * 300);
            ctx.stroke(); ctx.restore();

            // 4. 畫光線 (入射線與反射線)
            drawDashedArrow(ray.start.x, ray.start.y, ray.hit.x, ray.hit.y, '#facc15');
            if (reveal) drawDashedArrow(ray.hit.x, ray.hit.y, ray.end.x, ray.end.y, '#facc15'); // [修改] 作答前隱藏反射線

            // 5. 角度弧度與標籤 (入射角、反射角)
            if (exploring ? simParams.value.showAngles : reveal) { // [修改]
                const nAng = ray.normalAngle;
                const sAng = Math.atan2(ray.start.y - cy, ray.start.x - cx);
                const eAng = 2 * nAng - sAng; // [修改] 避免大角度時紅色弧線畫錯邊
                let degVal = Math.abs(deg(sAng - nAng));
                if (degVal > 180) degVal = 360 - degVal;
                const display = degVal.toFixed(1) + '°';

                ctx.save();
                ctx.font = 'bold 21px Arial';
                ctx.textAlign = 'center';
                
                // 繪製弧線
                ctx.lineWidth = 2;
                ctx.strokeStyle = '#facc15'; // 入射弧
                ctx.beginPath(); ctx.arc(cx, cy, 60, nAng, sAng, sAng < nAng); ctx.stroke();
                ctx.strokeStyle = '#ef4444'; // 反射弧
                ctx.beginPath(); ctx.arc(cx, cy, 60, nAng, eAng, eAng < nAng); ctx.stroke();

                // 標註「入射角」與度數
                // [修改] 角度很小時，把左右兩組文字撐開避免重疊
                const side = sAng < nAng ? -1 : 1;
                const spread = Math.max(Math.abs(sAng - nAng) / 2, 0.45);
                const midIn = nAng + side * spread;
                ctx.fillStyle = '#facc15';
                ctx.fillText('入射角', cx + Math.cos(midIn) * 115, cy + Math.sin(midIn) * 115 - 16);
                ctx.fillText(display, cx + Math.cos(midIn) * 115, cy + Math.sin(midIn) * 115 + 10);

                // 標註「反射角」與度數
                const midRef = nAng - side * spread; // [修改]
                ctx.fillStyle = '#ef4444';
                ctx.fillText('反射角', cx + Math.cos(midRef) * 115, cy + Math.sin(midRef) * 115 - 16);
                ctx.fillText(display, cx + Math.cos(midRef) * 115, cy + Math.sin(midRef) * 115 + 10);
                ctx.restore();
            }

            // 6. 核心文字標籤 (入射點、反射面、法線)
			if (exploring && simParams.value.showLabels) { // [修改]
                ctx.save();
                ctx.font = 'bold 22px Arial';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillStyle = 'white';
                // 增加文字陰影，確保在黃色光線上也清晰可見
                ctx.shadowBlur = 4;
                ctx.shadowColor = 'black';

                // 【標籤：光源】 - 置於黃色圓球上方
                ctx.fillText('光源', simParams.value.sourceX, 80 - 30);

                // 【標籤：入射線】 - 置於入射光線路徑的中點
                const midInX = (ray.start.x + ray.hit.x) / 2;
                const midInY = (ray.start.y + ray.hit.y) / 2;
                ctx.fillStyle = '#facc15'; // 入射線文字設為黃色
                ctx.fillText('入射線', midInX - 45, midInY - 40);

                // 【標籤：反射線】 - 置於反射光線固定距離的位置
                const refDist = 150; // 標籤距離入射點的長度
                const refAng = Math.atan2(ray.end.y - ray.hit.y, ray.end.x - ray.hit.x);
                const midRefX = ray.hit.x + Math.cos(refAng) * refDist;
                const midRefY = ray.hit.y + Math.sin(refAng) * refDist;
                ctx.fillStyle = '#ef4444'; // 反射線文字設為紅色
                ctx.fillText('反射線', midRefX + 45, midInY - 40);

                // 【標籤：法線】 - 置於虛線的最頂端
                ctx.fillStyle = 'white';
                const normalLen = 250;
                ctx.fillText('法線', cx + Math.cos(ray.normalAngle) * (normalLen + 20), cy + Math.sin(ray.normalAngle) * (normalLen + 20));

                // 【標籤：入射點】 - 置於碰撞點下方
                ctx.fillText('入射點', cx, cy + 40);

                // 【標籤：反射面】 - 置於鏡子邊緣
                ctx.textAlign = 'left';
                ctx.fillText('反射面', mc.x2 + 15, mc.y2);

                ctx.restore();
            }
            // 7. 畫光源球體
            ctx.beginPath(); ctx.arc(simParams.value.sourceX, 80, 14, 0, Math.PI * 2);
            ctx.fillStyle = '#facc15'; ctx.fill(); ctx.strokeStyle = 'white'; ctx.lineWidth = 3; ctx.stroke();

            // [增加] 8. 命中爆炸：衝擊波、碎片飛散，最後留下 💥
            if (g.mode === 'target' && g.answered && g.target) {
                const { x, y } = g.target;
                const t = Math.min(1, (performance.now() - boomStart) / 900);
                const ease = 1 - (1 - t) ** 3;
                ctx.save();
                ctx.globalAlpha = 1 - t;
                ctx.strokeStyle = '#facc15'; ctx.lineWidth = 6;
                ctx.beginPath(); ctx.arc(x, y, 20 + 110 * ease, 0, Math.PI * 2); ctx.stroke();
                for (let i = 0; i < 24; i++) {
                    const a = i * Math.PI / 12, d = (i % 2 ? 90 : 140) * ease;
                    ctx.fillStyle = ['#ef4444', '#facc15', '#f8fafc'][i % 3];
                    ctx.beginPath(); ctx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d + 40 * t * t, 7, 0, Math.PI * 2); ctx.fill();
                }
                ctx.globalAlpha = 1;
                ctx.font = `${50 + 30 * Math.sin(t * Math.PI)}px sans-serif`;
                ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                ctx.fillText('💥', x, y);
                ctx.restore();
            }
        };

        // [增加] 爆炸期間逐格重畫
        const animateBoom = () => {
            draw();
            if (performance.now() - boomStart < 900) requestAnimationFrame(animateBoom);
        };

        const resizeCanvas = () => {
            if (!containerRef.value) return;
            width = containerRef.value.clientWidth;
            height = containerRef.value.clientHeight;
            canvasRef.value.width = width;
            canvasRef.value.height = height;
            ctx = canvasRef.value.getContext('2d');
            draw();
        };

        const handleStart = (e) => {
            const r = canvasRef.value.getBoundingClientRect();
            const px = e.clientX - r.left, py = e.clientY - r.top;
            const cx = width / 2, cy = getInterfaceY();
            const mc = getMirrorCoords(cx, cy, simParams.value.mirrorAngle);

            const g = game.value;
            if (g.mode === 'guess' || g.answered) return; // [增加] 猜角度、已作答時不可拖曳

            if (g.mode === 'explore' && Math.hypot(px - simParams.value.sourceX, py - 80) < 40) { // [修改]
                isDragging.value = true; dragTarget.value = 'source';
            } else if (Math.hypot(px - mc.x2, py - mc.y2) < 50) {
                isDragging.value = true; dragTarget.value = 'mirror';
            }
        };

        const handleMove = (e) => {
            if (!isDragging.value) return;
            const r = canvasRef.value.getBoundingClientRect();
            const px = e.clientX - r.left, py = e.clientY - r.top;

            if (dragTarget.value === 'source') {
                simParams.value.sourceX = Math.max(20, Math.min(width - 20, px));
            } else if (dragTarget.value === 'mirror') {
                const cx = width / 2, cy = getInterfaceY();
                let ang = deg(Math.atan2(py - cy, px - cx));
                if (ang > 180) ang -= 360;
                simParams.value.mirrorAngle = Math.max(-45, Math.min(45, ang));
                // [增加] 一移動鏡子就收起上次的反射線
                if (game.value.shot) { game.value.shot = false; game.value.message = ''; }
            }
            draw();
        };

        const handleEnd = () => { isDragging.value = false; dragTarget.value = null; };

        onMounted(() => {
            resizeCanvas();
            // [修改] 改為監看畫布區域大小（取代 window resize）
            new ResizeObserver(() => {
                const el = containerRef.value;
                if (el.clientWidth === width && el.clientHeight === height) return;
                resizeCanvas();
                if (game.value.mode !== 'explore' && !game.value.answered) newRound();
            }).observe(containerRef.value);
        });

        watch([simParams, game], draw, { deep: true }); // [修改]

        return { containerRef, canvasRef, simParams, handleStart, handleMove, handleEnd,
                 game, setMode, submit, nextRound }; // [修改]
    }
}).mount('#app');