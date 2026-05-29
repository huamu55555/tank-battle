// ============ 坦克大战游戏 ============
// 使用 HTML5 Canvas 实现

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

// 游戏常量
const TILE_SIZE = 40;
const COLS = 20;
const ROWS = 15;
const TANK_SIZE = 34;
const BULLET_SIZE = 6;
const BULLET_SPEED = 6;
const PLAYER_SPEED = 2.5;
const ENEMY_SPEED = 1.8;

// 方向常量
const DIR = { UP: 0, RIGHT: 1, DOWN: 2, LEFT: 3 };
const DIR_VEC = [
    { x: 0, y: -1 },   // UP
    { x: 1, y: 0 },    // RIGHT
    { x: 0, y: 1 },    // DOWN
    { x: -1, y: 0 }    // LEFT
];

// 地图元素
const TILE = {
    EMPTY: 0,
    BRICK: 1,
    STEEL: 2,
    BASE: 3,
    WATER: 4,
    GRASS: 5
};

// 游戏状态
let gameState = 'start'; // start, playing, paused, gameover, levelComplete
let score = 0;
let lives = 3;
let currentLevel = 1;
let maxLevels = 5;

// 游戏对象
let player = null;
let enemies = [];
let bullets = [];
let particles = [];
let explosions = [];
let map = [];
let enemySpawnTimer = 0;
let enemiesToSpawn = 0;
let spawnPoints = [];
let gameLoopId = null;

// 按键状态
const keys = {};

// 音效（Web Audio API）
const AudioCtx = window.AudioContext || window.webkitAudioContext;
let audioCtx = null;

function initAudio() {
    if (!audioCtx) audioCtx = new AudioCtx();
}

function playSound(type) {
    if (!audioCtx) return;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain);
    gain.connect(audioCtx.destination);

    switch(type) {
        case 'shoot':
            osc.frequency.setValueAtTime(600, audioCtx.currentTime);
            osc.frequency.exponentialRampToValueAtTime(200, audioCtx.currentTime + 0.1);
            gain.gain.setValueAtTime(0.15, audioCtx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.1);
            osc.start(); osc.stop(audioCtx.currentTime + 0.1);
            break;
        case 'hit':
            osc.type = 'square';
            osc.frequency.setValueAtTime(150, audioCtx.currentTime);
            osc.frequency.exponentialRampToValueAtTime(50, audioCtx.currentTime + 0.15);
            gain.gain.setValueAtTime(0.2, audioCtx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.15);
            osc.start(); osc.stop(audioCtx.currentTime + 0.15);
            break;
        case 'explode':
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(100, audioCtx.currentTime);
            osc.frequency.exponentialRampToValueAtTime(20, audioCtx.currentTime + 0.3);
            gain.gain.setValueAtTime(0.25, audioCtx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.3);
            osc.start(); osc.stop(audioCtx.currentTime + 0.3);
            break;
        case 'playerHit':
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(300, audioCtx.currentTime);
            osc.frequency.exponentialRampToValueAtTime(30, audioCtx.currentTime + 0.5);
            gain.gain.setValueAtTime(0.3, audioCtx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.5);
            osc.start(); osc.stop(audioCtx.currentTime + 0.5);
            break;
        case 'brickHit':
            osc.type = 'square';
            osc.frequency.setValueAtTime(800, audioCtx.currentTime);
            osc.frequency.exponentialRampToValueAtTime(400, audioCtx.currentTime + 0.05);
            gain.gain.setValueAtTime(0.1, audioCtx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.05);
            osc.start(); osc.stop(audioCtx.currentTime + 0.05);
            break;
        case 'steelHit':
            osc.type = 'square';
            osc.frequency.setValueAtTime(1000, audioCtx.currentTime);
            gain.gain.setValueAtTime(0.08, audioCtx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.03);
            osc.start(); osc.stop(audioCtx.currentTime + 0.03);
            break;
        case 'levelComplete':
            osc.type = 'sine';
            [523, 659, 784, 1047].forEach((freq, i) => {
                const o = audioCtx.createOscillator();
                const g = audioCtx.createGain();
                o.connect(g); g.connect(audioCtx.destination);
                o.frequency.setValueAtTime(freq, audioCtx.currentTime + i * 0.15);
                g.gain.setValueAtTime(0.15, audioCtx.currentTime + i * 0.15);
                g.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + i * 0.15 + 0.3);
                o.start(audioCtx.currentTime + i * 0.15);
                o.stop(audioCtx.currentTime + i * 0.15 + 0.3);
            });
            return;
        case 'gameOver':
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(400, audioCtx.currentTime);
            osc.frequency.exponentialRampToValueAtTime(50, audioCtx.currentTime + 1);
            gain.gain.setValueAtTime(0.2, audioCtx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 1);
            osc.start(); osc.stop(audioCtx.currentTime + 1);
            break;
    }
}

// ============ 关卡地图 ============
function generateLevel(level) {
    // 基础地图：边界墙 + 基地
    let m = [];
    for (let r = 0; r < ROWS; r++) {
        let row = [];
        for (let c = 0; c < COLS; c++) {
            if (r === 0 || r === ROWS - 1 || c === 0 || c === COLS - 1) {
                row.push(TILE.STEEL);
            } else {
                row.push(TILE.EMPTY);
            }
        }
        m.push(row);
    }

    // 基地位置（底部中央）
    const baseC = 9, baseR = 13;
    m[baseR][baseC] = TILE.BASE;
    // 基地保护墙
    m[baseR][baseC - 1] = TILE.BRICK;
    m[baseR][baseC + 1] = TILE.BRICK;
    m[baseR - 1][baseC] = TILE.BRICK;
    m[baseR - 1][baseC - 1] = TILE.BRICK;
    m[baseR - 1][baseC + 1] = TILE.BRICK;

    // 根据关卡生成不同的墙壁布局
    const layouts = [
        // 关卡1：简单分散的砖墙
        (m) => {
            for (let r = 3; r < 12; r += 2) {
                for (let c = 3; c < 17; c += 4) {
                    if (m[r][c] === TILE.EMPTY) m[r][c] = TILE.BRICK;
                    if (m[r][c+1] === TILE.EMPTY) m[r][c+1] = TILE.BRICK;
                }
            }
        },
        // 关卡2：更多砖墙 + 少量钢墙
        (m) => {
            for (let r = 2; r < 13; r++) {
                for (let c = 2; c < 18; c++) {
                    if ((r + c) % 3 === 0 && m[r][c] === TILE.EMPTY) {
                        m[r][c] = Math.random() < 0.85 ? TILE.BRICK : TILE.STEEL;
                    }
                }
            }
            // 十字形钢墙
            for (let i = 5; i < 15; i++) {
                if (m[7][i] === TILE.EMPTY) m[7][i] = TILE.STEEL;
                if (m[8][i] === TILE.EMPTY) m[8][i] = TILE.STEEL;
            }
        },
        // 关卡3：迷宫式
        (m) => {
            for (let r = 2; r < 13; r += 2) {
                for (let c = 2; c < 18; c++) {
                    if (m[r][c] === TILE.EMPTY && c % 3 !== 0) m[r][c] = TILE.BRICK;
                }
            }
            for (let c = 3; c < 17; c += 3) {
                for (let r = 3; r < 12; r++) {
                    if (m[r][c] === TILE.EMPTY && r % 2 !== 0) m[r][c] = TILE.BRICK;
                }
            }
            // 一些钢墙
            [[4,4],[4,15],[10,4],[10,15],[7,9]].forEach(([r,c]) => {
                if (m[r][c] === TILE.EMPTY) m[r][c] = TILE.STEEL;
            });
        },
        // 关卡4：密集
        (m) => {
            for (let r = 2; r < 13; r++) {
                for (let c = 2; c < 18; c++) {
                    if (m[r][c] === TILE.EMPTY && Math.random() < 0.35) {
                        m[r][c] = Math.random() < 0.7 ? TILE.BRICK : TILE.STEEL;
                    }
                }
            }
        },
        // 关卡5：终极挑战
        (m) => {
            for (let r = 2; r < 13; r++) {
                for (let c = 2; c < 18; c++) {
                    if (m[r][c] === TILE.EMPTY) {
                        const dist = Math.abs(r - 7) + Math.abs(c - 10);
                        if (dist < 5) {
                            m[r][c] = TILE.STEEL;
                        } else if (Math.random() < 0.4) {
                            m[r][c] = TILE.BRICK;
                        }
                    }
                }
            }
        }
    ];

    const layoutIdx = Math.min(level - 1, layouts.length - 1);
    layouts[layoutIdx](m);

    // 确保玩家出生区域清空
    for (let r = 11; r < 14; r++) {
        for (let c = 1; c < 5; c++) {
            if (m[r][c] !== TILE.BASE) m[r][c] = TILE.EMPTY;
        }
    }

    return m;
}

// ============ 坦克类 ============
class Tank {
    constructor(x, y, dir, speed, isPlayer = false) {
        this.x = x;
        this.y = y;
        this.dir = dir;
        this.speed = speed;
        this.isPlayer = isPlayer;
        this.width = TANK_SIZE;
        this.height = TANK_SIZE;
        this.alive = true;
        this.shootCooldown = 0;
        this.shootInterval = isPlayer ? 25 : 40 + Math.random() * 30;
        this.color = isPlayer ? '#4ade80' : '#f87171';
        this.trackOffset = 0;
    }

    getRect() {
        return { x: this.x, y: this.y, w: this.width, h: this.height };
    }

    move() {
        const vec = DIR_VEC[this.dir];
        const newX = this.x + vec.x * this.speed;
        const newY = this.y + vec.y * this.speed;

        // 边界检测
        if (newX < TILE_SIZE || newX + this.width > (COLS - 1) * TILE_SIZE ||
            newY < TILE_SIZE || newY + this.height > (ROWS - 1) * TILE_SIZE) {
            return false;
        }

        // 墙壁碰撞检测
        const corners = [
            { x: newX, y: newY },
            { x: newX + this.width - 1, y: newY },
            { x: newX, y: newY + this.height - 1 },
            { x: newX + this.width - 1, y: newY + this.height - 1 }
        ];

        for (let p of corners) {
            const c = Math.floor(p.x / TILE_SIZE);
            const r = Math.floor(p.y / TILE_SIZE);
            if (r >= 0 && r < ROWS && c >= 0 && c < COLS) {
                const tile = map[r][c];
                if (tile === TILE.BRICK || tile === TILE.STEEL || tile === TILE.BASE) {
                    return false;
                }
            }
        }

        // 坦克间碰撞
        const newRect = { x: newX, y: newY, w: this.width, h: this.height };
        const allTanks = [player, ...enemies].filter(t => t && t !== this && t.alive);
        for (let t of allTanks) {
            if (rectIntersect(newRect, t.getRect())) {
                return false;
            }
        }

        this.x = newX;
        this.y = newY;
        this.trackOffset += this.speed;
        return true;
    }

    shoot() {
        if (this.shootCooldown > 0) return;
        this.shootCooldown = this.shootInterval;

        const vec = DIR_VEC[this.dir];
        const bulletX = this.x + this.width / 2 - BULLET_SIZE / 2 + vec.x * (this.width / 2 + 5);
        const bulletY = this.y + this.height / 2 - BULLET_SIZE / 2 + vec.y * (this.height / 2 + 5);

        bullets.push(new Bullet(bulletX, bulletY, this.dir, this.isPlayer));
        playSound('shoot');
    }

    update() {
        if (this.shootCooldown > 0) this.shootCooldown--;
    }

    draw() {
        if (!this.alive) return;

        ctx.save();
        ctx.translate(this.x + this.width / 2, this.y + this.height / 2);

        // 根据方向旋转
        let angle = this.dir * Math.PI / 2;
        ctx.rotate(angle);

        // 坦克主体
        ctx.fillStyle = this.color;
        ctx.fillRect(-this.width / 2, -this.height / 2, this.width, this.height);

        // 坦克边框
        ctx.strokeStyle = this.isPlayer ? '#22c55e' : '#dc2626';
        ctx.lineWidth = 2;
        ctx.strokeRect(-this.width / 2, -this.height / 2, this.width, this.height);

        // 履带纹理
        ctx.fillStyle = this.isPlayer ? '#166534' : '#991b1b';
        const trackW = 6;
        const trackH = this.height - 4;
        ctx.fillRect(-this.width / 2 + 2, -trackH / 2, trackW, trackH);
        ctx.fillRect(this.width / 2 - 2 - trackW, -trackH / 2, trackW, trackH);

        // 履带线条动画
        ctx.strokeStyle = 'rgba(0,0,0,0.3)';
        ctx.lineWidth = 1;
        const offset = (this.trackOffset % 8) - 4;
        for (let i = -trackH / 2 + offset; i < trackH / 2; i += 8) {
            ctx.beginPath();
            ctx.moveTo(-this.width / 2 + 2, i);
            ctx.lineTo(-this.width / 2 + 2 + trackW, i);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(this.width / 2 - 2 - trackW, i);
            ctx.lineTo(this.width / 2 - 2, i);
            ctx.stroke();
        }

        // 炮塔（圆形）
        ctx.fillStyle = this.isPlayer ? '#86efac' : '#fca5a5';
        ctx.beginPath();
        ctx.arc(0, 0, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = this.isPlayer ? '#15803d' : '#b91c1c';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        // 炮管
        ctx.fillStyle = this.isPlayer ? '#4ade80' : '#f87171';
        const barrelW = 6;
        const barrelH = 20;
        ctx.fillRect(-barrelW / 2, -this.height / 2 - barrelH + 5, barrelW, barrelH);

        // 炮管口
        ctx.fillStyle = '#333';
        ctx.fillRect(-barrelW / 2 - 1, -this.height / 2 - barrelH + 3, barrelW + 2, 3);

        // 玩家标识
        if (this.isPlayer) {
            ctx.fillStyle = '#fff';
            ctx.font = '10px sans-serif';
            ctx.textAlign = 'center';
            ctx.rotate(-angle);
            ctx.fillText('P1', 0, -this.height / 2 - 8);
        }

        ctx.restore();
    }
}

// ============ 子弹类 ============
class Bullet {
    constructor(x, y, dir, isPlayer) {
        this.x = x;
        this.y = y;
        this.dir = dir;
        this.speed = BULLET_SPEED;
        this.isPlayer = isPlayer;
        this.alive = true;
        this.width = BULLET_SIZE;
        this.height = BULLET_SIZE;
    }

    getRect() {
        return { x: this.x, y: this.y, w: this.width, h: this.height };
    }

    update() {
        const vec = DIR_VEC[this.dir];
        this.x += vec.x * this.speed;
        this.y += vec.y * this.speed;

        // 边界检测
        if (this.x < TILE_SIZE || this.x > (COLS - 1) * TILE_SIZE - this.width ||
            this.y < TILE_SIZE || this.y > (ROWS - 1) * TILE_SIZE - this.height) {
            this.alive = false;
            return;
        }

        // 地图碰撞
        const corners = [
            { x: this.x, y: this.y },
            { x: this.x + this.width - 1, y: this.y },
            { x: this.x, y: this.y + this.height - 1 },
            { x: this.x + this.width - 1, y: this.y + this.height - 1 }
        ];

        for (let p of corners) {
            const c = Math.floor(p.x / TILE_SIZE);
            const r = Math.floor(p.y / TILE_SIZE);
            if (r >= 0 && r < ROWS && c >= 0 && c < COLS) {
                const tile = map[r][c];

                if (tile === TILE.BRICK) {
                    map[r][c] = TILE.EMPTY;
                    this.alive = false;
                    addParticles(p.x, p.y, '#d4a574', 5);
                    playSound('brickHit');
                    return;
                }

                if (tile === TILE.STEEL) {
                    this.alive = false;
                    addParticles(p.x, p.y, '#888', 3);
                    playSound('steelHit');
                    return;
                }

                if (tile === TILE.BASE) {
                    map[r][c] = TILE.EMPTY;
                    this.alive = false;
                    addExplosion(c * TILE_SIZE + TILE_SIZE / 2, r * TILE_SIZE + TILE_SIZE / 2, 60);
                    playSound('explode');
                    gameOver(false);
                    return;
                }
            }
        }

        // 坦克碰撞
        const bulletRect = this.getRect();

        // 玩家子弹打敌人
        if (this.isPlayer) {
            for (let e of enemies) {
                if (e.alive && rectIntersect(bulletRect, e.getRect())) {
                    e.alive = false;
                    this.alive = false;
                    addExplosion(e.x + e.width / 2, e.y + e.height / 2, 50);
                    score += 100;
                    updateUI();
                    playSound('explode');
                    return;
                }
            }
        } else {
            // 敌人子弹打玩家
            if (player && player.alive && rectIntersect(bulletRect, player.getRect())) {
                this.alive = false;
                addExplosion(player.x + player.width / 2, player.y + player.height / 2, 55);
                playSound('playerHit');
                lives--;
                updateUI();

                if (lives <= 0) {
                    player.alive = false;
                    gameOver(false);
                } else {
                    // 重置玩家位置
                    setTimeout(() => {
                        if (gameState === 'playing') {
                            player.x = TILE_SIZE + 2;
                            player.y = (ROWS - 2) * TILE_SIZE + 2;
                            player.dir = DIR.UP;
                            player.alive = true;
                        }
                    }, 1000);
                }
                return;
            }
        }

        // 子弹互撞
        for (let b of bullets) {
            if (b !== this && b.alive && b.isPlayer !== this.isPlayer && rectIntersect(bulletRect, b.getRect())) {
                this.alive = false;
                b.alive = false;
                addParticles((this.x + b.x) / 2, (this.y + b.y) / 2, '#ffd700', 8);
                playSound('hit');
                return;
            }
        }
    }

    draw() {
        ctx.fillStyle = this.isPlayer ? '#fbbf24' : '#f87171';
        ctx.shadowColor = this.isPlayer ? '#fbbf24' : '#f87171';
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(this.x + this.width / 2, this.y + this.height / 2, this.width / 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;

        // 子弹尾迹
        const vec = DIR_VEC[this.dir];
        ctx.fillStyle = this.isPlayer ? 'rgba(251, 191, 36, 0.4)' : 'rgba(248, 113, 113, 0.4)';
        ctx.beginPath();
        ctx.arc(this.x + this.width / 2 - vec.x * 4, this.y + this.height / 2 - vec.y * 4, this.width / 3, 0, Math.PI * 2);
        ctx.fill();
    }
}

// ============ 粒子效果 ============
function addParticles(x, y, color, count) {
    for (let i = 0; i < count; i++) {
        particles.push({
            x: x,
            y: y,
            vx: (Math.random() - 0.5) * 6,
            vy: (Math.random() - 0.5) * 6,
            life: 20 + Math.random() * 15,
            maxLife: 20 + Math.random() * 15,
            color: color,
            size: 2 + Math.random() * 3
        });
    }
}

function updateParticles() {
    for (let i = particles.length - 1; i >= 0; i--) {
        let p = particles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.life--;
        p.vx *= 0.95;
        p.vy *= 0.95;
        if (p.life <= 0) {
            particles.splice(i, 1);
        }
    }
}

function drawParticles() {
    for (let p of particles) {
        const alpha = p.life / p.maxLife;
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * alpha, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.globalAlpha = 1;
}

// ============ 爆炸效果 ============
function addExplosion(x, y, maxRadius) {
    explosions.push({
        x: x,
        y: y,
        radius: 5,
        maxRadius: maxRadius,
        life: 30,
        maxLife: 30
    });
}

function updateExplosions() {
    for (let i = explosions.length - 1; i >= 0; i--) {
        let e = explosions[i];
        e.radius += (e.maxRadius - e.radius) * 0.15;
        e.life--;
        if (e.life <= 0) {
            explosions.splice(i, 1);
        }
    }
}

function drawExplosions() {
    for (let e of explosions) {
        const alpha = e.life / e.maxLife;
        ctx.globalAlpha = alpha;

        // 外圈
        ctx.fillStyle = `rgba(255, 150, 50, ${alpha})`;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.radius, 0, Math.PI * 2);
        ctx.fill();

        // 中圈
        ctx.fillStyle = `rgba(255, 255, 100, ${alpha * 0.7})`;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.radius * 0.6, 0, Math.PI * 2);
        ctx.fill();

        // 内圈
        ctx.fillStyle = `rgba(255, 255, 255, ${alpha * 0.5})`;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.radius * 0.3, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.globalAlpha = 1;
}

// ============ 敌人AI ============
class EnemyAI {
    constructor(tank) {
        this.tank = tank;
        this.changeDirTimer = 30 + Math.random() * 60;
        this.shootTimer = 20 + Math.random() * 40;
        this.stuckTimer = 0;
        this.lastPos = { x: tank.x, y: tank.y };
    }

    update() {
        if (!this.tank.alive) return;

        this.changeDirTimer--;
        this.shootTimer--;

        // 检测是否卡住
        const dist = Math.abs(this.tank.x - this.lastPos.x) + Math.abs(this.tank.y - this.lastPos.y);
        if (dist < 1) {
            this.stuckTimer++;
        } else {
            this.stuckTimer = 0;
            this.lastPos = { x: this.tank.x, y: this.tank.y };
        }

        // 如果卡住或计时器到，换方向
        if (this.stuckTimer > 20 || this.changeDirTimer <= 0) {
            this.pickDirection();
            this.changeDirTimer = 40 + Math.random() * 80;
            this.stuckTimer = 0;
        }

        // 尝试移动
        const moved = this.tank.move();
        if (!moved) {
            this.stuckTimer += 5;
        }

        // 射击
        if (this.shootTimer <= 0) {
            this.tank.shoot();
            this.shootTimer = 30 + Math.random() * 50;
        }

        // 随机额外射击（如果面对玩家方向）
        if (player && player.alive && Math.random() < 0.02) {
            const dx = player.x - this.tank.x;
            const dy = player.y - this.tank.y;
            if (Math.abs(dx) < 100 || Math.abs(dy) < 100) {
                // 朝向玩家
                if (Math.abs(dx) > Math.abs(dy)) {
                    this.tank.dir = dx > 0 ? DIR.RIGHT : DIR.LEFT;
                } else {
                    this.tank.dir = dy > 0 ? DIR.DOWN : DIR.UP;
                }
                this.tank.shoot();
            }
        }
    }

    pickDirection() {
        const dirs = [DIR.UP, DIR.RIGHT, DIR.DOWN, DIR.LEFT];
        // 尝试朝向玩家
        if (player && player.alive && Math.random() < 0.4) {
            const dx = player.x - this.tank.x;
            const dy = player.y - this.tank.y;
            if (Math.abs(dx) > Math.abs(dy)) {
                this.tank.dir = dx > 0 ? DIR.RIGHT : DIR.LEFT;
            } else {
                this.tank.dir = dy > 0 ? DIR.DOWN : DIR.UP;
            }
        } else {
            this.tank.dir = dirs[Math.floor(Math.random() * 4)];
        }
    }
}

// ============ 辅助函数 ============
function rectIntersect(r1, r2) {
    return r1.x < r2.x + r2.w && r1.x + r1.w > r2.x &&
           r1.y < r2.y + r2.h && r1.y + r1.h > r2.y;
}

function spawnEnemy() {
    // 在顶部随机位置生成敌人
    const spawnXs = [2, 9, 16].map(c => c * TILE_SIZE + (TILE_SIZE - TANK_SIZE) / 2);
    let spawnX = spawnXs[Math.floor(Math.random() * spawnXs.length)];
    let spawnY = TILE_SIZE + 2;

    // 检查是否与其他物体重叠
    const spawnRect = { x: spawnX, y: spawnY, w: TANK_SIZE, h: TANK_SIZE };
    for (let e of enemies) {
        if (e.alive && rectIntersect(spawnRect, e.getRect())) {
            return false; // 位置被占用
        }
    }
    if (player && player.alive && rectIntersect(spawnRect, player.getRect())) {
        return false;
    }

    const enemy = new Tank(spawnX, spawnY, DIR.DOWN, ENEMY_SPEED + currentLevel * 0.15, false);
    enemy.ai = new EnemyAI(enemy);
    enemies.push(enemy);
    return true;
}

// ============ 绘制地图 ============
function drawMap() {
    for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
            const tile = map[r][c];
            const x = c * TILE_SIZE;
            const y = r * TILE_SIZE;

            switch (tile) {
                case TILE.BRICK:
                    drawBrick(x, y);
                    break;
                case TILE.STEEL:
                    drawSteel(x, y);
                    break;
                case TILE.BASE:
                    drawBase(x, y);
                    break;
                case TILE.WATER:
                    drawWater(x, y, r, c);
                    break;
            }
        }
    }
}

function drawBrick(x, y) {
    ctx.fillStyle = '#8B4513';
    ctx.fillRect(x + 1, y + 1, TILE_SIZE - 2, TILE_SIZE - 2);

    // 砖块纹理
    ctx.strokeStyle = '#A0522D';
    ctx.lineWidth = 1;

    // 横线
    ctx.beginPath();
    ctx.moveTo(x + 1, y + TILE_SIZE / 2);
    ctx.lineTo(x + TILE_SIZE - 1, y + TILE_SIZE / 2);
    ctx.stroke();

    // 竖线（错位）
    ctx.beginPath();
    ctx.moveTo(x + TILE_SIZE / 2, y + 1);
    ctx.lineTo(x + TILE_SIZE / 2, y + TILE_SIZE / 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(x + TILE_SIZE / 4, y + TILE_SIZE / 2);
    ctx.lineTo(x + TILE_SIZE / 4, y + TILE_SIZE - 1);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(x + TILE_SIZE * 0.75, y + TILE_SIZE / 2);
    ctx.lineTo(x + TILE_SIZE * 0.75, y + TILE_SIZE - 1);
    ctx.stroke();

    // 边框
    ctx.strokeStyle = '#5D3A1A';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x + 1, y + 1, TILE_SIZE - 2, TILE_SIZE - 2);
}

function drawSteel(x, y) {
    ctx.fillStyle = '#708090';
    ctx.fillRect(x + 1, y + 1, TILE_SIZE - 2, TILE_SIZE - 2);

    // 金属光泽
    ctx.fillStyle = '#A0A8B0';
    ctx.fillRect(x + 3, y + 3, TILE_SIZE / 2 - 2, TILE_SIZE / 2 - 2);

    // 边框
    ctx.strokeStyle = '#4A5560';
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y + 1, TILE_SIZE - 2, TILE_SIZE - 2);

    // 螺丝
    ctx.fillStyle = '#4A5560';
    const screwR = 2;
    [[4,4],[TILE_SIZE-4,4],[4,TILE_SIZE-4],[TILE_SIZE-4,TILE_SIZE-4]].forEach(([dx,dy]) => {
        ctx.beginPath();
        ctx.arc(x + dx, y + dy, screwR, 0, Math.PI * 2);
        ctx.fill();
    });
}

let baseFlashTimer = 0;
function drawBase(x, y) {
    baseFlashTimer++;
    const flash = Math.sin(baseFlashTimer * 0.1) * 0.3 + 0.7;

    // 底座
    ctx.fillStyle = `rgba(100, 80, 60, ${flash})`;
    ctx.fillRect(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4);

    // 旗帜
    ctx.fillStyle = '#e74c3c';
    ctx.fillRect(x + TILE_SIZE / 2 - 2, y + 5, 4, TILE_SIZE - 10);

    // 旗面
    ctx.fillStyle = '#c0392b';
    ctx.beginPath();
    ctx.moveTo(x + TILE_SIZE / 2, y + 5);
    ctx.lineTo(x + TILE_SIZE / 2 + 12, y + 10);
    ctx.lineTo(x + TILE_SIZE / 2, y + 15);
    ctx.fill();

    // 边框
    ctx.strokeStyle = `rgba(231, 76, 60, ${flash})`;
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4);

    // 发光效果
    ctx.shadowColor = '#e74c3c';
    ctx.shadowBlur = 10 * flash;
    ctx.strokeRect(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4);
    ctx.shadowBlur = 0;
}

function drawWater(x, y, r, c) {
    const offset = Math.sin(Date.now() * 0.003 + r * 0.5 + c * 0.3) * 3;
    ctx.fillStyle = '#1e3a5f';
    ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
    ctx.fillStyle = '#2e5a8f';
    ctx.fillRect(x + offset, y + 5, TILE_SIZE - 4, TILE_SIZE - 10);
}

// ============ 网格背景 ============
function drawGrid() {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.03)';
    ctx.lineWidth = 0.5;
    for (let i = 0; i <= COLS; i++) {
        ctx.beginPath();
        ctx.moveTo(i * TILE_SIZE, 0);
        ctx.lineTo(i * TILE_SIZE, canvas.height);
        ctx.stroke();
    }
    for (let i = 0; i <= ROWS; i++) {
        ctx.beginPath();
        ctx.moveTo(0, i * TILE_SIZE);
        ctx.lineTo(canvas.width, i * TILE_SIZE);
        ctx.stroke();
    }
}

// ============ UI更新 ============
function updateUI() {
    document.getElementById('score').textContent = score;
    document.getElementById('level').textContent = currentLevel;
    document.getElementById('lives').textContent = '❤'.repeat(Math.max(0, lives));
    document.getElementById('enemiesLeft').textContent = enemiesToSpawn + enemies.filter(e => e.alive).length;
}

// ============ 游戏初始化 ============
function initGame() {
    score = 0;
    lives = 3;
    currentLevel = 1;
    initLevel();
    updateUI();
}

function initLevel() {
    map = generateLevel(currentLevel);
    bullets = [];
    particles = [];
    explosions = [];

    // 玩家出生
    player = new Tank(TILE_SIZE + 2, (ROWS - 2) * TILE_SIZE + 2, DIR.UP, PLAYER_SPEED, true);

    // 敌人配置
    enemies = [];
    enemiesToSpawn = 5 + currentLevel * 2;
    enemySpawnTimer = 0;

    updateUI();
}

// ============ 游戏主循环 ============
function gameLoop() {
    if (gameState !== 'playing') return;

    // 清空画布
    ctx.fillStyle = '#0a0a15';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // 绘制网格
    drawGrid();

    // 绘制地图
    drawMap();

    // 生成敌人
    if (enemiesToSpawn > 0) {
        enemySpawnTimer--;
        if (enemySpawnTimer <= 0) {
            if (spawnEnemy()) {
                enemiesToSpawn--;
                enemySpawnTimer = 80 + Math.random() * 60;
            } else {
                enemySpawnTimer = 20; // 位置被占，稍后再试
            }
        }
    }

    // 更新和绘制坦克
    if (player && player.alive) {
        player.update();
        player.draw();
    }

    for (let e of enemies) {
        if (e.alive) {
            e.update();
            e.draw();
            if (e.ai) e.ai.update();
        }
    }

    // 清理死掉的敌人
    enemies = enemies.filter(e => e.alive);

    // 更新和绘制子弹
    for (let b of bullets) {
        if (b.alive) {
            b.update();
            b.draw();
        }
    }
    bullets = bullets.filter(b => b.alive);

    // 更新粒子
    updateParticles();
    drawParticles();

    // 更新爆炸
    updateExplosions();
    drawExplosions();

    // 检查关卡完成
    if (enemiesToSpawn === 0 && enemies.length === 0) {
        levelComplete();
        return;
    }

    updateUI();
    gameLoopId = requestAnimationFrame(gameLoop);
}

// ============ 玩家输入处理 ============
function handleInput() {
    if (gameState !== 'playing' || !player || !player.alive) return;

    let moved = false;

    if (keys['ArrowUp'] || keys['w'] || keys['W']) {
        player.dir = DIR.UP;
        moved = player.move();
    } else if (keys['ArrowDown'] || keys['s'] || keys['S']) {
        player.dir = DIR.DOWN;
        moved = player.move();
    } else if (keys['ArrowLeft'] || keys['a'] || keys['A']) {
        player.dir = DIR.LEFT;
        moved = player.move();
    } else if (keys['ArrowRight'] || keys['d'] || keys['D']) {
        player.dir = DIR.RIGHT;
        moved = player.move();
    }

    if (keys[' ']) {
        player.shoot();
    }
}

// 键盘事件
window.addEventListener('keydown', (e) => {
    keys[e.key] = true;

    if (e.key === 'p' || e.key === 'P') {
        if (gameState === 'playing') {
            pauseGame();
        } else if (gameState === 'paused') {
            resumeGame();
        }
    }

    // 防止方向键滚动页面
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) {
        e.preventDefault();
    }
});

window.addEventListener('keyup', (e) => {
    keys[e.key] = false;
});

// 持续处理输入（用于平滑移动）
setInterval(handleInput, 1000 / 60);

// ============ 游戏状态控制 ============
function startGame() {
    initAudio();
    document.getElementById('startScreen').classList.add('hidden');
    document.getElementById('gameOverScreen').classList.add('hidden');
    gameState = 'playing';
    initGame();
    gameLoop();
}

function pauseGame() {
    gameState = 'paused';
    cancelAnimationFrame(gameLoopId);
    document.getElementById('pauseScreen').classList.remove('hidden');
}

function resumeGame() {
    gameState = 'playing';
    document.getElementById('pauseScreen').classList.add('hidden');
    gameLoop();
}

function gameOver(win) {
    gameState = 'gameover';
    cancelAnimationFrame(gameLoopId);

    setTimeout(() => {
        playSound('gameOver');
        document.getElementById('gameOverTitle').textContent = win ? '🏆 胜利!' : '💥 游戏结束';
        document.getElementById('gameOverTitle').style.color = win ? '#00ff88' : '#ff4757';
        document.getElementById('finalScore').textContent = score;
        document.getElementById('finalLevel').textContent = currentLevel;
        document.getElementById('gameOverScreen').classList.remove('hidden');
    }, 500);
}

function levelComplete() {
    gameState = 'levelComplete';
    cancelAnimationFrame(gameLoopId);
    playSound('levelComplete');

    document.getElementById('levelCompleteScreen').classList.remove('hidden');

    setTimeout(() => {
        document.getElementById('levelCompleteScreen').classList.add('hidden');
        currentLevel++;
        if (currentLevel > maxLevels) {
            gameOver(true);
        } else {
            gameState = 'playing';
            initLevel();
            gameLoop();
        }
    }, 2000);
}

// ============ 按钮事件 ============
document.getElementById('startBtn').addEventListener('click', startGame);
document.getElementById('restartBtn').addEventListener('click', startGame);

// ============ 初始绘制 ============
function drawStartPreview() {
    ctx.fillStyle = '#0a0a15';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    drawGrid();

    // 绘制一些装饰性砖墙
    for (let r = 4; r < 11; r += 2) {
        for (let c = 4; c < 16; c += 3) {
            drawBrick(c * TILE_SIZE, r * TILE_SIZE);
        }
    }

    // 绘制示例坦克
    const demoTank = new Tank(9 * TILE_SIZE, 6 * TILE_SIZE, DIR.UP, 0, true);
    demoTank.draw();

    ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
}

drawStartPreview();
