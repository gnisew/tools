const { createApp, ref, onMounted } = Vue;

createApp({
    setup() {
        const containerRef = ref(null);
        const canvasRef = ref(null);
        let ctx = null, width = 0, height = 0;
        let animationFrameId = null;

        const hunter = ref({
            sourceX: 100, mirrorX: 0, score: 0,
            monster: { x: 0, y: 0, emoji: '👾', dead: false },
            isFiring: false, rayProgress: 0, fullPath: null, hitMonster: false,
            walls: [], stopAt: Infinity // 【新增】
        });

        const isDragging = ref(false);
        const dragTarget = ref(null);

        const monsterEmojis = ['👾', '👽', '👻', '🦇', '🕷️', '🦂', '🛸', '😈', '💀', '☠️', '🤡', '👹', '👺', '🚀', '⭐', '🐙', '🦖'];

        // --- 數學工具 ---
        const rad = (deg) => deg * Math.PI / 180;
        const deg = (r) => r * 180 / Math.PI;
        
        const getMirrorCoords = (cx, cy, angleDeg) => {
            const r = rad(angleDeg || 0);
            const dx = 160 * Math.cos(r), dy = 160 * Math.sin(r);
            return { x1: cx - dx, y1: cy - dy, x2: cx + dx, y2: cy + dy };
        };

        // 【新增】鏡子與獵物的最小水平距離
        const getGap = () => Math.min(150, width * 0.15);

        // 【新增】限制鏡子位置：不超出邊界，也不進入獵物下方的禁區
        const clampMirrorX = (x) => {
            const min = width * 0.1, max = width * 0.9;
            const mx = hunter.value.monster.x, gap = getGap();
            x = Math.max(min, Math.min(max, x));
            if (Math.abs(x - mx) >= gap) return x;
            const left = mx - gap, right = mx + gap;
            if (left < min) return right;
            if (right > max) return left;
            return x < mx ? left : right;
        };

        // 【新增】結束本次射擊，1.5 秒後清除光線
        const endShot = () => {
            draw();
            hunter.value.isFiring = false;
            setTimeout(() => {
                if (!hunter.value.isFiring) { hunter.value.rayProgress = 0; draw(); }
            }, 1500);
        };

        // 【新增】線段 a→b 碰到水平牆時，回傳比例 t (0~1)；沒碰到回傳 Infinity
        const wallHit = (a, b, w) => {
            const t = (w.y - a.y) / (b.y - a.y);
            if (t < 0 || t > 1) return Infinity;
            const x = a.x + (b.x - a.x) * t;
            return (x >= w.x1 - 6 && x <= w.x2 + 6) ? t : Infinity;
        };

        // 【修改】隨機產生指定數量的牆 (避開獵物)
        const randomWalls = (count) => {
            const mn = hunter.value.monster, cy = height * 0.8;
            const top = 120, bottom = cy - 60;
            const walls = [];
            for (let i = 0; i < 50 && walls.length < count; i++) {
                const len = Math.max(60, Math.min(180, width * (0.08 + Math.random() * 0.08)));
                const x1 = Math.random() * (width - len), x2 = x1 + len;
                const y = top + Math.random() * (bottom - top);
                const nearX = Math.max(x1, Math.min(x2, mn.x));
                const apart = walls.every(w => Math.abs(w.y - y) >= 80); // 【新增】兩道牆上下錯開
                if (apart && Math.hypot(nearX - mn.x, y - mn.y) > 60) walls.push({ x1, x2, y });
            }
            return walls;
        };

        // 【新增】檢查題目：open = 打得到的鏡子位置數，blocked = 被牆擋掉的數量
        const checkLevel = (walls) => {
            const mn = hunter.value.monster, cy = height * 0.8, gap = getGap();
            const k = (cy - 60) / (cy - mn.y);
            let open = 0, blocked = 0;
            for (let mx = width * 0.1; mx <= width * 0.9; mx += 5) {
                if (Math.abs(mx - mn.x) < gap) continue;
                const sx = mx - (mn.x - mx) * k; // 反推能命中的光源位置
                if (sx < 30 || sx > width - 30) continue;
                const src = { x: sx, y: 60 }, hit = { x: mx, y: cy };
                const isBlocked = walls.some(w => wallHit(src, hit, w) <= 1 || wallHit(hit, mn, w) <= 1);
                isBlocked ? blocked++ : open++;
            }
            return { open, blocked };
        };

        const generateMonster = () => {
            const margin = 50;
            const myLimit = height * 0.8;
            // 【新增】獵物離鏡面要夠高，避免窄螢幕出現打不到的位置
            const gap = getGap();
            const minH = Math.max(130, (myLimit - 60) * gap / (width / 2 - 30 - gap));
            // 【修改】依分數決定牆數：0~2 分沒有牆、3~5 分 1 道、6 分起 1~2 道
            const score = hunter.value.score;
            let count = score < 3 ? 0 : score < 6 ? 1 : (Math.random() < 0.5 ? 1 : 2);
            let walls = [];
            for (let i = 0; i < 300; i++) {
                // 兩道牆一直抽不到合格題目時，退回一道牆
                if (i === 200) count = Math.min(count, 1);
                hunter.value.monster = {
                    x: margin + Math.random() * (width - 2 * margin),
                    y: margin + Math.random() * Math.max(0, myLimit - minH - margin), // 【修改】
                    emoji: monsterEmojis[Math.floor(Math.random() * monsterEmojis.length)],
                    dead: false
                };
                if (!count) { if (checkLevel([]).open >= 6) break; continue; } // 【修改】沒有牆也要確認打得到
                const candidate = randomWalls(count);
                const { open, blocked } = checkLevel(candidate);
                // 【修改】保留足夠的解法，兩道牆時要求更寬鬆 (至少保留一半)
                const keep = candidate.length === 2 ? 0.5 : 0.4;
                if (candidate.length === count && blocked > 0 && open >= Math.max(6, (open + blocked) * keep)) {
                    walls = candidate; break;
                }
            }
            hunter.value.walls = walls;
            hunter.value.hitMonster = false;
            hunter.value.rayProgress = 0;
            hunter.value.mirrorX = clampMirrorX(hunter.value.mirrorX); // 【新增】
            draw();
        };

        const calculateHunterPath = () => {
            const sx = hunter.value.sourceX, sy = 60;
            const cx = hunter.value.mirrorX, cy = height * 0.8;
            const dx1 = cx - sx, dy1 = cy - sy, len1 = Math.sqrt(dx1*dx1 + dy1*dy1);
            
            // 法線向量 (垂直向上)
            const nx = 0, ny = -1; 
            const ix = dx1/len1, iy = dy1/len1, dot = ix*nx + iy*ny;
            // 反射向量計算
            const rx = ix - 2*dot*nx, ry = iy - 2*dot*ny;
            const len2 = Math.max(width, height) * 1.5;
            
            return {
                start: {x: sx, y: sy}, 
                hit: {x: cx, y: cy},
                end: {x: cx + rx*len2, y: cy + ry*len2},
                len1: len1, len2: len2
            };
        };

        const hunterLoop = () => {
            if (!hunter.value.isFiring) return;
            hunter.value.rayProgress += 25; // 調整飛行速度
            const path = hunter.value.fullPath;
            const totalLen = path.len1 + path.len2;
            // 【新增】光線最遠只能走到牆面
            hunter.value.rayProgress = Math.min(hunter.value.rayProgress, hunter.value.stopAt);

            // 【新增】入射光直接打到獵物：擋住光線，不算分
            const m = hunter.value.monster;
            if (!m.dead && hunter.value.rayProgress <= path.len1) {
                const r = hunter.value.rayProgress / path.len1;
                const x = path.start.x + (path.hit.x - path.start.x) * r;
                const y = path.start.y + (path.hit.y - path.start.y) * r;
                if (Math.hypot(x - m.x, y - m.y) < 35) { endShot(); return; }
            }

            // 碰撞偵測 (擊中怪物判定)
            if (!hunter.value.hitMonster && hunter.value.rayProgress > path.len1) {
                const rLen = hunter.value.rayProgress - path.len1;
                const rx = path.end.x - path.hit.x, ry = path.end.y - path.hit.y;
                const tx = path.hit.x + (rx/path.len2) * rLen;
                const ty = path.hit.y + (ry/path.len2) * rLen;
                const mn = hunter.value.monster;
                
                if (Math.hypot(tx - mn.x, ty - mn.y) < 35) {
                    hunter.value.hitMonster = true;
                    hunter.value.monster.dead = true;
                    hunter.value.score++;
                    hunter.value.isFiring = false;
                    draw();
                    setTimeout(generateMonster, 1200);
                    return;
                }
            }

            draw();
            if (hunter.value.rayProgress < Math.min(totalLen, hunter.value.stopAt) && !hunter.value.hitMonster) { // 【修改】
                animationFrameId = requestAnimationFrame(hunterLoop);
            } else {
                endShot(); // 【修改】改用共用函式
            }
        };

        const fireHunterRay = () => {
            if (hunter.value.isFiring) return;
            hunter.value.isFiring = true;
            hunter.value.fullPath = calculateHunterPath();
            // 【新增】發射時先算出第一個撞牆的距離
            const { start, hit, end, len1, len2 } = hunter.value.fullPath;
            hunter.value.stopAt = Math.min(Infinity, ...hunter.value.walls.map(w => {
                const t1 = wallHit(start, hit, w);
                return t1 <= 1 ? t1 * len1 : len1 + wallHit(hit, end, w) * len2;
            }));
            hunter.value.rayProgress = 0;
            hunterLoop();
        };

        const drawArrowHead = (x, y, angle, color) => {
            ctx.save(); ctx.fillStyle = color; ctx.translate(x, y); ctx.rotate(angle);
            ctx.beginPath(); ctx.moveTo(12, 0); ctx.lineTo(-8, 8); ctx.lineTo(-8, -8); ctx.fill(); ctx.restore();
        };

        const draw = () => {
            if (!ctx) return;
            ctx.clearRect(0, 0, width, height);
            const cx = hunter.value.mirrorX, cy = height * 0.8;
            const mc = getMirrorCoords(cx, cy, 0);

            // 1. 繪製鏡面 (反射面)
            ctx.save(); 
            ctx.lineWidth = 10; ctx.strokeStyle = '#94a3b8';
            ctx.beginPath(); ctx.moveTo(mc.x1, mc.y1); ctx.lineTo(mc.x2, mc.y2); ctx.stroke();
            ctx.lineWidth = 3; ctx.strokeStyle = '#f8fafc';
            ctx.beginPath(); ctx.moveTo(mc.x1, mc.y1); ctx.lineTo(mc.x2, mc.y2); ctx.stroke();
            ctx.restore();

            // 2. 繪製法線 (Normal Line)
            ctx.save();
            ctx.setLineDash([6, 6]); ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)'; ctx.lineWidth = 2;
            ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx, cy - 200); ctx.stroke();
            ctx.restore();

            // 3. 繪製入射點 (入射點/中間點)
            ctx.beginPath(); ctx.arc(cx, cy, 6, 0, Math.PI * 2);
            ctx.fillStyle = '#64748b'; ctx.fill(); ctx.strokeStyle = 'white'; ctx.lineWidth = 2; ctx.stroke();

            // 【新增】繪製牆
            ctx.save();
            ctx.lineWidth = 12; ctx.lineCap = 'round'; ctx.strokeStyle = '#b45309';
            hunter.value.walls.forEach(w => {
                ctx.beginPath(); ctx.moveTo(w.x1, w.y); ctx.lineTo(w.x2, w.y); ctx.stroke();
            });
            ctx.restore();

            // 4. 繪製怪物
            const mn = hunter.value.monster;
            if (!mn.dead) {
                ctx.font = '48px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                ctx.fillText(mn.emoji, mn.x, mn.y);
            } else if (hunter.value.hitMonster) {
                ctx.font = '60px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                ctx.fillText('💥', mn.x, mn.y);
            }

            // 5. 繪製光源
            const sx = hunter.value.sourceX, sy = 60;
            ctx.beginPath(); ctx.arc(sx, sy, 22, 0, Math.PI*2);
            ctx.fillStyle = '#ef4444'; ctx.fill(); ctx.strokeStyle = 'white'; ctx.lineWidth = 3; ctx.stroke();

            // 6. 繪製光線與角度弧線
            if (hunter.value.isFiring || hunter.value.rayProgress > 0) {
                const path = hunter.value.fullPath, prog = hunter.value.rayProgress;
                ctx.save(); 
                ctx.lineWidth = 4; ctx.shadowBlur = 10; ctx.shadowColor = '#facc15'; ctx.strokeStyle = '#facc15';
                ctx.lineCap = 'round'; ctx.setLineDash([15, 8]);
                
                ctx.beginPath(); ctx.moveTo(sx, sy);
                let tipX = sx, tipY = sy, tipAngle = 0;
                
                if (prog <= path.len1) {
                    const r = prog/path.len1; 
                    tipX = sx + (cx-sx)*r; tipY = sy + (cy-sy)*r;
                    tipAngle = Math.atan2(cy-sy, cx-sx); 
                    ctx.lineTo(tipX, tipY);
                } else {
                    ctx.lineTo(cx, cy);
                    const rLen = Math.min(prog - path.len1, path.len2);
                    const rx = path.end.x - cx, ry = path.end.y - cy;
                    tipX = cx + (rx/path.len2)*rLen; tipY = cy + (ry/path.len2)*rLen;
                    tipAngle = Math.atan2(ry, rx); 
                    ctx.lineTo(tipX, tipY);
                }
                ctx.stroke(); ctx.restore(); 
                drawArrowHead(tipX, tipY, tipAngle, '#facc15');

                // --- 補足：繪製角度標示 (當光線碰到鏡子後顯示) ---
                if (prog > path.len1) {
                    const normalAng = -Math.PI/2, arcRadius = 50;
                    const incidentVecAng = Math.atan2(sy - cy, sx - cx);
                    const reflectedVecAng = Math.atan2(path.end.y - cy, path.end.x - cx);
                    
                    let degValue = Math.abs(deg(incidentVecAng - normalAng));
                    if (degValue > 180) degValue = 360 - degValue;

                    ctx.save();
                    ctx.lineWidth = 2; ctx.setLineDash([]);
                    ctx.font = 'bold 15px Arial'; ctx.textAlign = 'center';

                    // 入射角弧線與數值 (黃色)
                    ctx.strokeStyle = '#facc15'; ctx.fillStyle = '#facc15';
                    ctx.beginPath();
                    ctx.arc(cx, cy, arcRadius, normalAng, incidentVecAng, (sx < cx));
                    ctx.stroke();
                    const textAngleI = normalAng + (incidentVecAng - normalAng) / 2;
                    ctx.fillText(degValue.toFixed(1) + '°', cx + Math.cos(textAngleI) * 80, cy + Math.sin(textAngleI) * 80);

                    // 反射角弧線與數值 (紅色)
                    ctx.strokeStyle = '#ef4444'; ctx.fillStyle = '#ef4444';
                    ctx.beginPath();
                    ctx.arc(cx, cy, arcRadius, normalAng, reflectedVecAng, (path.end.x < cx));
                    ctx.stroke();
                    const textAngleR = normalAng + (reflectedVecAng - normalAng) / 2;
                    ctx.fillText(degValue.toFixed(1) + '°', cx + Math.cos(textAngleR) * 80, cy + Math.sin(textAngleR) * 80);
                    
                    ctx.restore();
                }
            }
        };

        const handleStart = (e) => {
            if (hunter.value.isFiring) return; // 【新增】飛行中不可移動
            const r = canvasRef.value.getBoundingClientRect();
            const px = e.clientX - r.left, py = e.clientY - r.top;
            if (Math.hypot(px - hunter.value.sourceX, py - 60) < 40) {
                isDragging.value = true; dragTarget.value = 'source';
            } else if (Math.hypot(px - hunter.value.mirrorX, py - height*0.8) < 60) {
                isDragging.value = true; dragTarget.value = 'mirror';
            }
        };

        const handleMove = (e) => {
            if (!isDragging.value) return;
            const r = canvasRef.value.getBoundingClientRect();
            const px = e.clientX - r.left;
            
            if (dragTarget.value === 'source') {
                hunter.value.sourceX = Math.max(30, Math.min(width - 30, px));
            } else if (dragTarget.value === 'mirror') {
                hunter.value.mirrorX = clampMirrorX(px); // 【修改】
            }
            
            // 如果不在發射中，重置光線進度
            if (!hunter.value.isFiring) hunter.value.rayProgress = 0;
            draw();
        };

        onMounted(() => {
            width = containerRef.value.clientWidth; height = containerRef.value.clientHeight;
            canvasRef.value.width = width; canvasRef.value.height = height;
            ctx = canvasRef.value.getContext('2d');
            hunter.value.mirrorX = width / 2;
            generateMonster();
            window.addEventListener('resize', () => {
                width = containerRef.value.clientWidth; height = containerRef.value.clientHeight;
                canvasRef.value.width = width; canvasRef.value.height = height;
                // 【修改】畫面尺寸改變就重新出題，避免牆跑位或無解
                cancelAnimationFrame(animationFrameId);
                hunter.value.isFiring = false;
                generateMonster();
            });
        });

        return { containerRef, canvasRef, hunter, fireHunterRay, handleStart, handleMove, handleEnd: () => { isDragging.value = false; } };
    }
}).mount('#app');