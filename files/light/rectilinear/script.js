const { createApp, ref, onMounted } = Vue;

// 整合 RectilinearGame 邏輯物件
const RectilinearGame = {
    setup(width, height) {
        return {
            level: 1,
            score: 0,
            state: 'playing',
            source: { x: 50, y: height / 2, angle: 0 },
            target: { x: width - 80, y: height / 2, emoji: '🐱', size: 50 },
            walls: [],
            raySegments: [],
            isHit: false,
            showRay: false, // 【新增】按發射才顯示光線
            shots: 0        // 【新增】本關發射次數
        };
    },
    // 【修改】先決定一條「正確光線」，再依它擺放目標
    generateLevel(game, width, height) {
        game.state = 'playing';
        game.isHit = false;
        game.showRay = false;
        game.shots = 0;
        game.target.emoji = ['🐱', '🐰', '🦊', '🐸', '🐼', '🦄', '🦖', '🐥', '🐯', '🦁'][Math.floor(Math.random() * 10)];
        const margin = Math.min(100, height * 0.2);
        const range = height - margin * 2;
        const randomY = () => margin + Math.random() * range;
        const dx = game.target.x - game.source.x;
        let targetY;
        do {
            game.source.y = randomY();
            const deg = Math.round(Math.atan2(randomY() - game.source.y, dx) * 360 / Math.PI) / 2; // 0.5 度為單位
            game.solution = deg * Math.PI / 180;
            targetY = game.source.y + dx * Math.tan(game.solution);
        } while (targetY < margin || targetY > height - margin || Math.abs(targetY - game.source.y) < range * 0.25);
        game.target.y = targetY;
        game.source.angle = 0;

        // 【修改】三個孔都隨機位置，全部可拖曳
        const holeSize = Math.max(30, 80 - game.level * 10);
        game.walls = [0.25, 0.5, 0.75].map((ratio, id) => (
            { x: width * ratio, id, holeSize, holeY: randomY() }
        ));
    },
    updateRay(game, width) {
        let currX = game.source.x, currY = game.source.y;
        let angle = game.source.angle;
        let stopX = width;
        let stopY = currY + (width - currX) * Math.tan(angle);

        for (let wall of game.walls) {
            let intersectY = currY + (wall.x - currX) * Math.tan(angle);
            const holeTop = wall.holeY - wall.holeSize / 2;
            const holeBottom = wall.holeY + wall.holeSize / 2;
            if (intersectY < holeTop || intersectY > holeBottom) {
                stopX = wall.x;
                stopY = intersectY;
                break;
            }
        }
        let hitTarget = false;
        if (stopX === width) {
            const targetYAtTargetX = currY + (game.target.x - currX) * Math.tan(angle);
            if (Math.abs(targetYAtTargetX - game.target.y) < game.target.size / 1.5) {
                hitTarget = true;
                stopX = game.target.x;
                stopY = targetYAtTargetX;
            }
        }
        game.raySegments = [{ x1: currX, y1: currY, x2: stopX, y2: stopY }];
        game.isHit = hitTarget;
    },
    draw(ctx, game, width, height) {
        ctx.clearRect(0, 0, width, height);
        game.walls.forEach(wall => {
            ctx.strokeStyle = '#334155'; ctx.lineWidth = 10; ctx.lineCap = 'round';
            ctx.beginPath(); ctx.moveTo(wall.x, 0); ctx.lineTo(wall.x, wall.holeY - wall.holeSize / 2); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(wall.x, wall.holeY + wall.holeSize / 2); ctx.lineTo(wall.x, height); ctx.stroke();
            ctx.fillStyle = '#64748b'; ctx.beginPath(); ctx.arc(wall.x, wall.holeY, 15, 0, Math.PI * 2); ctx.fill();
            ctx.strokeStyle = 'white'; ctx.lineWidth = 2; ctx.stroke();
        });
        ctx.save();
        ctx.font = `${game.target.size}px serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        if (game.isHit) { ctx.shadowBlur = 30; ctx.shadowColor = '#fbbf24'; }
        ctx.fillText(game.target.emoji, game.target.x, game.target.y); ctx.restore();
        const seg = game.raySegments[0];
        if (seg && game.showRay) { // 【修改】
            ctx.save(); ctx.lineWidth = 4; ctx.strokeStyle = game.isHit ? '#fbbf24' : '#fef08a';
            ctx.shadowBlur = game.isHit ? 20 : 5; ctx.shadowColor = '#facc15';
            ctx.beginPath(); ctx.moveTo(seg.x1, seg.y1); ctx.lineTo(seg.x2, seg.y2); ctx.stroke();
            ctx.beginPath(); ctx.arc(seg.x2, seg.y2, 5, 0, Math.PI * 2); ctx.fillStyle = 'white'; ctx.fill(); ctx.restore();
        }
        ctx.save();
        ctx.translate(game.source.x, game.source.y); ctx.rotate(game.source.angle);
        ctx.strokeStyle = '#fef08a'; ctx.lineWidth = 3; // 【新增】短短的瞄準線
        ctx.beginPath(); ctx.moveTo(18, 0); ctx.lineTo(55, 0); ctx.stroke();
        ctx.fillStyle = '#facc15'; ctx.beginPath(); ctx.arc(0, 0, 18, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#475569'; ctx.fillRect(-25, -10, 25, 20); ctx.restore();
    }
};

createApp({
    setup() {
        const containerRef = ref(null);
        const canvasRef = ref(null);
        let ctx = null, width = 0, height = 0;
        const rectGame = ref(null);
        const isDragging = ref(false);
        const dragTarget = ref(null);
        // 【修改】重畫集中在同一個函式
        const redraw = () => {
            RectilinearGame.updateRay(rectGame.value, width);
            RectilinearGame.draw(ctx, rectGame.value, width, height);
        };

        const resizeCanvas = () => {
            if (!containerRef.value) return;
            width = containerRef.value.clientWidth;
            height = containerRef.value.clientHeight;
            canvasRef.value.width = width;
            canvasRef.value.height = height;
            ctx = canvasRef.value.getContext('2d');
            const old = rectGame.value;
            const game = RectilinearGame.setup(width, height);
            if (old) { game.level = old.level; game.score = old.score; } // 【修改】縮放視窗時保留進度並重出題
            rectGame.value = game;
            RectilinearGame.generateLevel(rectGame.value, width, height);
            redraw();
        };

        const getPoint = (e) => {
            const r = canvasRef.value.getBoundingClientRect();
            return { x: e.clientX - r.left, y: e.clientY - r.top };
        };

        // 【修改】只能拖曳孔洞，不能再拖光源
        const handleStart = (e) => {
            const g = rectGame.value;
            if (g.state !== 'playing') return;
            const p = getPoint(e);
            const wall = g.walls.find(w => Math.hypot(p.x - w.x, p.y - w.holeY) < 35);
            if (wall) { isDragging.value = true; dragTarget.value = wall.id; }
        };

        const handleMove = (e) => {
            const g = rectGame.value;
            if (!isDragging.value || g.state !== 'playing') return;
            const wall = g.walls.find(w => w.id === dragTarget.value);
            wall.holeY = Math.max(50, Math.min(height - 50, getPoint(e).y));
            g.showRay = false;
            redraw();
        };

        const handleEnd = () => { isDragging.value = false; dragTarget.value = null; };

        // 【新增】按鈕調整角度（負數向上，正數向下）
        const adjustAngle = (deg) => {
            const g = rectGame.value;
            if (g.state !== 'playing') return;
            const next = Math.max(-60, Math.min(60, g.source.angle * 180 / Math.PI + deg));
            g.source.angle = next * Math.PI / 180;
            g.showRay = false;
            redraw();
        };

        // 【新增】發射：這時才判定是否命中
        const fire = () => {
            const g = rectGame.value;
            if (g.state !== 'playing') return;
            g.shots++;
            g.showRay = true;
            redraw();
            if (!g.isHit) return;
            g.state = 'win';
            g.score += g.shots === 1 ? 30 : g.shots === 2 ? 20 : 10;
            setTimeout(() => {
                if (rectGame.value !== g) return;
                g.level++;
                RectilinearGame.generateLevel(g, width, height);
                redraw();
            }, 1200);
        };

        // 【新增】鍵盤操作
        const handleKey = (e) => {
            const step = e.shiftKey ? 2 : 0.5;
            if (e.key === 'ArrowUp') adjustAngle(-step);
            else if (e.key === 'ArrowDown') adjustAngle(step);
            else if (e.code === 'Space') fire();
            else return;
            e.preventDefault();
        };

        onMounted(() => {
            resizeCanvas();
            window.addEventListener('resize', resizeCanvas);
            window.addEventListener('keydown', handleKey); // 【新增】
        });

        return { containerRef, canvasRef, rectGame, handleStart, handleMove, handleEnd, adjustAngle, fire };
    }
}).mount('#app');