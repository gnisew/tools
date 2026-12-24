const { createApp, ref, computed, onMounted } = Vue;

createApp({
    setup() {
        const containerRef = ref(null);
        const canvasRef = ref(null);
        let ctx = null, width = 0, height = 0;

        const sandbox = ref({
            source: { x: 100, y: 300, angle: 0, isOn: true },
            mirrors: [ { x: 400, y: 300, angle: 90, length: 200 } ]
        });

        // 依關卡編號隨機產生關卡（座標用 0~1 比例）
        const rand = (min, max) => min + Math.random() * (max - min);
        const randInt = (min, max) => Math.floor(rand(min, max + 1));
        // 獵物造型：想增減怪獸，改這個陣列就好
        const MONSTERS = ['👾', '👽', '👹', '👺', '👻', '🤖', '🐙', '🦑', '🐲', '🦖', '🧟', '🛸'];
        const makeLevel = (n) => {
            let preyNum = 1, extraNum = 0;              // 1~5 關
            if (n >= 6) preyNum = 2;                    // 6~8 關：兩個目標
            if (n >= 9) extraNum = 1;                   // 9~12 關：多一個隨機障礙物
            if (n >= 13) { preyNum = randInt(1, 4); extraNum = randInt(0, 2); }

            const source = [0.12, rand(0.45, 0.7)];
            // 額外障礙物（放在右半部，長度短，可繞過）
            const extras = [0.65, 0.8].sort(() => Math.random() - 0.5).slice(0, extraNum).map(x => {
                const len = rand(0.2, 0.35), y = rand(0.1, 0.9 - len);
                return [x, y, x, y + len];
            });
            const prey = [];
            while (prey.length < preyNum) {
                const x = rand(0.55, 0.92), y = rand(0.25, 0.85);
                const nearWall = extras.some(w => Math.abs(w[0] - x) < 0.06);
                const nearPrey = prey.some(p => Math.hypot(p[0] - x, p[1] - y) < 0.17);
                if (!nearWall && !nearPrey) prey.push([x, y]);
            }
            // 阻擋牆：蓋住光源到每個獵物的直線，一定要反射才照得到
            const WX = 0.4;
            const cross = prey.map(([x, y]) => source[1] + (y - source[1]) * (WX - source[0]) / (x - source[0]));
            const blocker = [WX, Math.min(...cross) - 0.08, WX, Math.max(...cross) + 0.08];
            const walls = [blocker, ...extras];
            // 同一關的怪獸不重複
            const icons = [...MONSTERS].sort(() => Math.random() - 0.5).slice(0, preyNum);
            return { mirrors: Math.min(6, preyNum + walls.length), source, prey, walls, icons };
        };
        const PREY_R = 18;
        const mode = ref('sandbox');
        const levelNo = ref(1);
        const level = ref(makeLevel(1));
        const game = ref({ source: { x: 0, y: 0, angle: 0, isOn: true }, mirrors: [], prey: [], walls: [] });
        const won = ref(false);
        const BEAM_MS = 1200;      // 光線顯示時間（毫秒）
        const shots = ref(0);         // 本關已發射次數
        const firing = ref(false);
        let fireTimer = null;
        const stopBeam = () => { clearTimeout(fireTimer); firing.value = false; };
        const scene = computed(() => mode.value === 'game' ? game.value : sandbox.value);
        const maxMirrors = computed(() => mode.value === 'game' ? level.value.mirrors : 6);
        const hitCount = computed(() => game.value.prey.filter(p => p.hit).length);
        const preyCount = computed(() => game.value.prey.length);
        // 遊戲區扣掉下方控制面板的高度，避免獵物被擋住
        const playH = () => height - 80;

        // 依目前畫面大小擺放光源、獵物、牆
        const layoutLevel = () => {
            const lv = level.value, g = game.value, h = playH();
            g.source.x = lv.source[0] * width; g.source.y = lv.source[1] * h;
            g.prey = lv.prey.map(([x, y], i) => ({ x: x * width, y: y * h, hit: false, icon: lv.icons[i] }));
            g.walls = lv.walls.map(([a, b, c, d]) => ({ x1: a * width, y1: b * h, x2: c * width, y2: d * h }));
        };
        const loadLevel = () => {
            game.value = { source: { x: 0, y: 0, angle: 0, isOn: true }, mirrors: [], prey: [], walls: [] };
            won.value = false;
            stopBeam(); shots.value = 0;
            layoutLevel(); draw();
        };
        const nextLevel = () => { level.value = makeLevel(++levelNo.value); loadLevel(); };
        const setMode = (m) => {
            if (mode.value === m) return;
            mode.value = m;
            handleEnd();
            stopBeam();
            if (m === 'game') loadLevel(); else { won.value = false; draw(); }
        };

        // 點到線段的距離（判斷光線是否照到獵物）
        const distToSegment = (p, s) => {
            const dx = s.x2 - s.x1, dy = s.y2 - s.y1;
            const t = Math.max(0, Math.min(1, ((p.x - s.x1) * dx + (p.y - s.y1) * dy) / (dx * dx + dy * dy || 1)));
            return Math.hypot(p.x - s.x1 - t * dx, p.y - s.y1 - t * dy);
        };

        const isDragging = ref(false);
        const dragTarget = ref(null);

        const rad = (deg) => deg * Math.PI / 180;
        const deg = (r) => r * 180 / Math.PI;

        const getMirrorCoords = (cx, cy, angleDeg, len = 200) => {
            const r = rad(angleDeg || 0);
            const dx = (len/2) * Math.cos(r), dy = (len/2) * Math.sin(r);
            return { x1: cx - dx, y1: cy - dy, x2: cx + dx, y2: cy + dy };
        };

        const calculateMultiBounce = () => {
            if (!scene.value.source.isOn) return [];
            const surfaces = [
                ...scene.value.mirrors.map(m => ({ ...getMirrorCoords(m.x, m.y, m.angle, m.length), isWall: false })),
                ...(scene.value.walls || []).map(w => ({ ...w, isWall: true }))
            ];
            const maxBounces = 50, segments = [];
            let currX = scene.value.source.x, currY = scene.value.source.y;
            let currAngle = rad(scene.value.source.angle);
            const epsilon = 0.01;

            for (let i = 0; i < maxBounces; i++) {
                let closestDist = Infinity, hitRecord = null;
                const dx = Math.cos(currAngle), dy = Math.sin(currAngle);

                surfaces.forEach(mc => {
                    const x1 = currX, y1 = currY, x2 = currX + dx*10000, y2 = currY + dy*10000;
                    const x3 = mc.x1, y3 = mc.y1, x4 = mc.x2, y4 = mc.y2;
                    const den = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4);
                    if (den === 0) return;
                    const t = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / den;
                    const u = -((x1 - x2) * (y1 - y3) - (y1 - y2) * (x1 - x3)) / den;
                    if (t > epsilon && u >= 0 && u <= 1) {
                        const px = x1 + t * (x2 - x1), py = y1 + t * (y2 - y1);
                        const dist = Math.sqrt((px-x1)**2 + (py-y1)**2);
                        if (dist < closestDist) {
                            closestDist = dist;
                            const mx = x4 - x3, my = y4 - y3;
                            let nx = -my, ny = mx;
                            if (dx*nx + dy*ny > 0) { nx = -nx; ny = -ny; }
                            const nLen = Math.sqrt(nx*nx + ny*ny);
                            nx /= nLen; ny /= nLen;
                            const dot = dx*nx + dy*ny;
                            const rx = dx - 2*dot*nx, ry = dy - 2*dot*ny;
                            hitRecord = { x: px, y: py, isWall: mc.isWall, nextAngle: Math.atan2(ry, rx) };
                        }
                    }
                });

                if (!hitRecord) {
                    segments.push({ x1: currX, y1: currY, x2: currX + dx*2000, y2: currY + dy*2000 });
                    break;
                } else {
                    segments.push({ x1: currX, y1: currY, x2: hitRecord.x, y2: hitRecord.y });
                    if (hitRecord.isWall) break; // 牆會擋住光線
                    currX = hitRecord.x; currY = hitRecord.y; currAngle = hitRecord.nextAngle;
                }
            }
            return segments;
        };

        const draw = () => {
            if (!ctx) return;
            ctx.clearRect(0, 0, width, height);

            // 畫鏡子
            // 光線路徑與獵物命中
            // 遊戲模式只有發射時才有光線
            const segments = mode.value === 'sandbox' || firing.value ? calculateMultiBounce() : [];
            if (mode.value === 'game') {
                game.value.prey.forEach(p => { p.hit = segments.some(s => distToSegment(p, s) < PREY_R); });
                // 畫牆
                ctx.save(); ctx.lineWidth = 10; ctx.lineCap = 'round'; ctx.strokeStyle = '#b45309';
                game.value.walls.forEach(w => { ctx.beginPath(); ctx.moveTo(w.x1, w.y1); ctx.lineTo(w.x2, w.y2); ctx.stroke(); });
                ctx.restore();
                // 畫獵物
                ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '24px sans-serif';
                game.value.prey.forEach(p => {
                    ctx.beginPath(); ctx.arc(p.x, p.y, PREY_R, 0, Math.PI*2);
                    ctx.fillStyle = p.hit ? '#facc15' : '#334155'; ctx.fill();
                    ctx.fillStyle = 'white'; ctx.fillText(p.hit ? '💥' : p.icon, p.x, p.y);
                });
                ctx.restore();
            }

            // 畫鏡子
            scene.value.mirrors.forEach(m => {
                const mc = getMirrorCoords(m.x, m.y, m.angle, m.length);
                ctx.save(); ctx.lineWidth = 6; ctx.strokeStyle = '#94a3b8';
                ctx.beginPath(); ctx.moveTo(mc.x1, mc.y1); ctx.lineTo(mc.x2, mc.y2); ctx.stroke();
                ctx.lineWidth = 2; ctx.strokeStyle = 'white';
                ctx.beginPath(); ctx.moveTo(mc.x1, mc.y1); ctx.lineTo(mc.x2, mc.y2); ctx.stroke();
                const drawKnob = (kx, ky) => { ctx.beginPath(); ctx.arc(kx, ky, 6, 0, Math.PI*2); ctx.fillStyle = 'white'; ctx.fill(); };
                drawKnob(m.x, m.y); drawKnob(mc.x1, mc.y1); drawKnob(mc.x2, mc.y2);
                ctx.restore();
            });

            // 畫光源
            const src = scene.value.source;
            ctx.save(); ctx.translate(src.x, src.y); ctx.rotate(rad(src.angle));
            ctx.beginPath(); ctx.arc(0, 0, 15, 0, Math.PI*2);
            ctx.fillStyle = src.isOn ? '#facc15' : '#475569'; ctx.fill();
            ctx.strokeStyle = 'white'; ctx.lineWidth = 2; ctx.stroke();
            ctx.beginPath(); ctx.moveTo(15, 0); ctx.lineTo(35, 0);
            ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.stroke();
            ctx.beginPath(); ctx.arc(35, 0, 5, 0, Math.PI*2); ctx.fillStyle='white'; ctx.fill();
            ctx.restore();

            // 畫光線
            if (src.isOn) {
                ctx.save(); ctx.strokeStyle = '#facc15'; ctx.lineWidth = 3;
                ctx.setLineDash([5, 5]); ctx.beginPath();
                segments.forEach(seg => { ctx.moveTo(seg.x1, seg.y1); ctx.lineTo(seg.x2, seg.y2); });
                ctx.stroke(); ctx.restore();
            }
        };

        const handleStart = (e) => {
            if (mode.value === 'game' && (firing.value || won.value)) return;
            const r = canvasRef.value.getBoundingClientRect();
            const px = e.clientX - r.left, py = e.clientY - r.top;
            const src = scene.value.source;
            
            if (mode.value === 'sandbox' && Math.hypot(px - src.x, py - src.y) < 30) {
                isDragging.value = true; dragTarget.value = { type: 'source', part: 'center' };
            } else if (Math.hypot(px - (src.x + 35*Math.cos(rad(src.angle))), py - (src.y + 35*Math.sin(rad(src.angle)))) < 25) {
                isDragging.value = true; dragTarget.value = { type: 'source', part: 'handle' };
            } else {
                for (let i = 0; i < scene.value.mirrors.length; i++) {
                    const m = scene.value.mirrors[i];
                    const mc = getMirrorCoords(m.x, m.y, m.angle, m.length);
                    if (Math.hypot(px - m.x, py - m.y) < 30) {
                        isDragging.value = true; dragTarget.value = { type: 'mirror', id: i, part: 'center' }; break;
                    }
                    if (Math.hypot(px - mc.x1, py - mc.y1) < 30 || Math.hypot(px - mc.x2, py - mc.y2) < 30) {
                        isDragging.value = true; dragTarget.value = { type: 'mirror', id: i, part: 'end' }; break;
                    }
                }
            }
        };

        const handleMove = (e) => {
            if (!isDragging.value) return;
            const r = canvasRef.value.getBoundingClientRect();
            const px = e.clientX - r.left, py = e.clientY - r.top;
            const dt = dragTarget.value;

            if (dt.type === 'source') {
                if (dt.part === 'center') { scene.value.source.x = px; scene.value.source.y = py; }
                else { scene.value.source.angle = deg(Math.atan2(py - scene.value.source.y, px - scene.value.source.x)); }
            } else if (dt.type === 'mirror') {
                const m = scene.value.mirrors[dt.id];
                if (dt.part === 'center') { m.x = px; m.y = py; }
                else { m.angle = deg(Math.atan2(py - m.y, px - m.x)); }
            }
            draw();
        };

        const handleEnd = () => { isDragging.value = false; dragTarget.value = null; };
        const fire = () => {
            if (firing.value || won.value) return;
            handleEnd();
            shots.value++;
            firing.value = true;
            draw(); // 畫出光線並判定命中
            const allHit = hitCount.value === preyCount.value;
            fireTimer = setTimeout(() => {
                if (allHit) won.value = true; // 過關時保留光線
                else { firing.value = false; draw(); }
            }, BEAM_MS);
        };
        const toggleSandboxLight = () => { scene.value.source.isOn = !scene.value.source.isOn; draw(); };
        const addMirror = () => {
            const list = scene.value.mirrors, n = list.length;
            if (n >= maxMirrors.value || firing.value) return;
            if (mode.value === 'game') list.push({ x: width * (0.2 + 0.12 * n), y: playH() * 0.45, angle: 90, length: 200 });
            else list.push({ x: width/2, y: height/2, angle: 90, length: 200 });
            draw();
        };
        const removeMirror = () => { if (firing.value) return; scene.value.mirrors.pop(); draw(); };

        onMounted(() => {
            width = containerRef.value.clientWidth; height = containerRef.value.clientHeight;
            canvasRef.value.width = width; canvasRef.value.height = height;
            ctx = canvasRef.value.getContext('2d');
            draw();
            window.addEventListener('resize', () => {
                const oldW = width, oldH = playH();
                width = containerRef.value.clientWidth; height = containerRef.value.clientHeight;
                canvasRef.value.width = width; canvasRef.value.height = height;
                // 遊戲模式：畫面縮放時，鏡子跟著等比例移動
                game.value.mirrors.forEach(m => { m.x *= width / oldW; m.y *= playH() / oldH; });
                if (mode.value === 'game') layoutLevel();
                draw();
            });
        });

        return { containerRef, canvasRef, scene, mode, setMode, maxMirrors, levelNo, hitCount, preyCount, won, shots, firing, fire, nextLevel, loadLevel, handleStart, handleMove, handleEnd, toggleSandboxLight, addMirror, removeMirror };
    }
}).mount('#app');