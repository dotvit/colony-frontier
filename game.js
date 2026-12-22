const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

// Конфигурация сетки и секторов
const GRID_SIZE = 32;
const SECTOR_SIZE = 8; // 4x4 сектора по 8x8 клеток
const TILE_SIZE = 56;
const MAX_BUILDING_LEVEL = 15;

// Конфиг построек
const BUILDING_TYPES = {
    hq: {
        name: 'Командный центр',
        desc: 'Сердце колонии. Повышает макс. уровень всех построек и авто-ремонт.',
        size: 2,
        baseHp: 1200,
        baseCost: { metal: 250, crystal: 100, bio: 20 },
        color: '#38bdf8'
    },
    wall: {
        name: 'Энерго-стена',
        desc: 'Сдерживает волны ксеноморфов. На высоких уровнях возвращает урон.',
        size: 1,
        baseHp: 350,
        baseCost: { metal: 20, crystal: 0, bio: 0 },
        color: '#64748b'
    },
    turret_mg: {
        name: 'Турель «Вулкан»',
        desc: 'Быстро стреляет по ближайшим целям.',
        size: 1,
        baseHp: 220,
        baseCost: { metal: 60, crystal: 0, bio: 0 },
        range: 4.5,
        damage: 14,
        fireRate: 0.35,
        color: '#f59e0b'
    },
    turret_laser: {
        name: 'Лазерная башня',
        desc: 'Мощный луч с высокой дальностью и уроном по броне.',
        size: 1,
        baseHp: 250,
        baseCost: { metal: 100, crystal: 30, bio: 0 },
        range: 6.2,
        damage: 48,
        fireRate: 1.1,
        color: '#a855f7'
    },
    hangar: {
        name: 'Ангар дронов',
        desc: 'Выпускает дрона-сборщика. Апгрейд ускоряет добычу и вместимость.',
        size: 1,
        baseHp: 260,
        baseCost: { metal: 120, crystal: 40, bio: 0 },
        color: '#10b981'
    }
};

// Состояние игры
let state = {
    resources: { metal: 300, crystal: 100, bio: 0 },
    sectors: [],
    nodes: [],
    buildings: [],
    drones: [],
    enemies: [],
    projectiles: [],
    particles: [],
    wave: 1,
    waveTimer: 0,
    waveInterval: 35,
    enemiesToSpawn: 0,
    spawnTimer: 0,
    selectedBuildType: null,
    selectedEntity: null,
    boostTimer: 0,
    cooldowns: { drop: 0, strike: 0 },
    gameOver: false
};

// Камера
let camera = {
    x: (GRID_SIZE * TILE_SIZE) / 2,
    y: (GRID_SIZE * TILE_SIZE) / 2,
    zoom: 0.85,
    isDragging: false,
    lastX: 0,
    lastY: 0,
    dragMoved: false
};

// Инициализация мира
function initGame() {
    state = {
        resources: { metal: 320, crystal: 100, bio: 0 },
        sectors: [],
        nodes: [],
        buildings: [],
        drones: [],
        enemies: [],
        projectiles: [],
        particles: [],
        wave: 1,
        waveTimer: 10,
        waveInterval: 35,
        enemiesToSpawn: 0,
        spawnTimer: 0,
        selectedBuildType: null,
        selectedEntity: null,
        boostTimer: 0,
        cooldowns: { drop: 0, strike: 0 },
        gameOver: false
    };

    for (let sy = 0; sy < 4; sy++) {
        state.sectors[sy] = [];
        for (let sx = 0; sx < 4; sx++) {
            const isCenter = (sx === 1 || sx === 2) && (sy === 1 || sy === 2);
            const distFromCenter = Math.abs(sx - 1.5) + Math.abs(sy - 1.5);
            state.sectors[sy][sx] = {
                sx,
                sy,
                unlocked: isCenter,
                minHqLevel: distFromCenter > 2 ? 3 : 2,
                cost: {
                    metal: Math.round(250 * distFromCenter),
                    crystal: Math.round(80 * distFromCenter)
                }
            };
        }
    }

    addBuilding('hq', 15, 15);
    addBuilding('hangar', 14, 15);
    generateResourceNodes();

    startWave(1);
    fitCameraToScreen();
    updateUI();
    document.getElementById('game-over-modal').classList.add('hidden');
}
function generateResourceNodes() {
    for (let sy = 0; sy < 4; sy++) {
        for (let sx = 0; sx < 4; sx++) {
            const isCenter = (sx === 1 || sx === 2) && (sy === 1 || sy === 2);
            const count = isCenter ? 3 : 5;
            for (let i = 0; i < count; i++) {
                const gx = sx * SECTOR_SIZE + 1 + Math.floor(Math.random() * (SECTOR_SIZE - 2));
                const gy = sy * SECTOR_SIZE + 1 + Math.floor(Math.random() * (SECTOR_SIZE - 2));
                if (gx >= 13 && gx <= 18 && gy >= 13 && gy <= 18) continue;
                if (isTileOccupied(gx, gy)) continue;

                const isCrystal = isCenter ? (Math.random() < 0.3) : (Math.random() < 0.55);
                state.nodes.push({
                    x: gx,
                    y: gy,
                    type: isCrystal ? 'crystal' : 'metal',
                    amount: isCenter ? 1500 : 4000
                });
            }
        }
    }
}

function fitCameraToScreen() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    const minDim = Math.min(canvas.width, canvas.height);
    camera.zoom = Math.max(0.55, Math.min(1.1, minDim / (16 * TILE_SIZE)));
    camera.x = (GRID_SIZE * TILE_SIZE) / 2;
    camera.y = (GRID_SIZE * TILE_SIZE) / 2;
}

function isSectorUnlocked(gx, gy) {
    if (gx < 0 || gy < 0 || gx >= GRID_SIZE || gy >= GRID_SIZE) return false;
    const sx = Math.floor(gx / SECTOR_SIZE);
    const sy = Math.floor(gy / SECTOR_SIZE);
    return state.sectors[sy][sx].unlocked;
}

function isTileOccupied(gx, gy) {
    for (const b of state.buildings) {
        if (gx >= b.x && gx < b.x + b.size && gy >= b.y && gy < b.y + b.size) return true;
    }
    for (const n of state.nodes) {
        if (n.x === gx && n.y === gy) return true;
    }
    return false;
}

function getHQ() {
    return state.buildings.find(b => b.type === 'hq');
}

function addBuilding(type, gx, gy) {
    const cfg = BUILDING_TYPES[type];
    const b = {
        id: Math.random().toString(36).slice(2),
        type,
        x: gx,
        y: gy,
        size: cfg.size,
        level: 1,
        hp: cfg.baseHp,
        maxHp: cfg.baseHp,
        cooldown: 0,
        angle: 0
    };
    state.buildings.push(b);

    if (type === 'hangar') {
        spawnDrone(b);
    }
    return b;
}

function spawnDrone(hangar) {
    state.drones.push({
        hangarId: hangar.id,
        x: hangar.x + 0.5,
        y: hangar.y + 0.5,
        state: 'to_node',
        targetNode: null,
        mineTimer: 0,
        cargoType: null,
        cargoAmount: 0
    });
}

function getUpgradeCost(b) {
    const cfg = BUILDING_TYPES[b.type];
    const mult = Math.pow(1.45, b.level);
    return {
        metal: Math.round(cfg.baseCost.metal * mult),
        crystal: Math.round(cfg.baseCost.crystal * mult),
        bio: b.level >= 3 ? Math.round((cfg.baseCost.bio || 5) * Math.pow(1.35, b.level - 2)) : 0
    };
}

function canAfford(cost) {
    return state.resources.metal >= (cost.metal || 0) &&
           state.resources.crystal >= (cost.crystal || 0) &&
           state.resources.bio >= (cost.bio || 0);
}

function spendResources(cost) {
    state.resources.metal -= (cost.metal || 0);
    state.resources.crystal -= (cost.crystal || 0);
    state.resources.bio -= (cost.bio || 0);
}

function startWave(num) {
    state.wave = num;
    state.enemiesToSpawn = 5 + Math.floor(num * 3.2);
    state.spawnTimer = 0;
    showToast(`⚠️ Волна ${num}: ксеноморфы атакуют!`);
}

function spawnEnemy() {
    const side = Math.floor(Math.random() * 4);
    let ex, ey;
    if (side === 0) { ex = Math.random() * GRID_SIZE; ey = 0.5; }
    else if (side === 1) { ex = GRID_SIZE - 0.5; ey = Math.random() * GRID_SIZE; }
    else if (side === 2) { ex = Math.random() * GRID_SIZE; ey = GRID_SIZE - 0.5; }
    else { ex = 0.5; ey = Math.random() * GRID_SIZE; }

    const isTank = state.wave >= 3 && Math.random() < 0.22;
    const hpMult = Math.pow(1.18, state.wave - 1);

    state.enemies.push({
        x: ex,
        y: ey,
        hp: Math.round((isTank ? 180 : 45) * hpMult),
        maxHp: Math.round((isTank ? 180 : 45) * hpMult),
        speed: isTank ? 0.85 : 1.55,
        damage: Math.round((isTank ? 28 : 10) * Math.pow(1.12, state.wave - 1)),
        radius: isTank ? 0.42 : 0.26,
        color: isTank ? '#f97316' : '#22c55e',
        attackCooldown: 0,
        bioReward: isTank ? 5 : 1
    });
}

let lastTime = performance.now();
function gameLoop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;

    if (!state.gameOver) {
        update(dt);
    }
    render();
    requestAnimationFrame(gameLoop);
}

function update(dt) {
    if (state.boostTimer > 0) state.boostTimer -= dt;
    if (state.cooldowns.drop > 0) state.cooldowns.drop = Math.max(0, state.cooldowns.drop - dt);
    if (state.cooldowns.strike > 0) state.cooldowns.strike = Math.max(0, state.cooldowns.strike - dt);

    const hq = getHQ();
    if (!hq) {
        state.gameOver = true;
        document.getElementById('final-wave').textContent = state.wave;
        document.getElementById('game-over-modal').classList.remove('hidden');
        return;
    }
    const regenPerSec = 2 + hq.level * 1.5;
    for (const b of state.buildings) {
        if (b.hp < b.maxHp) {
            b.hp = Math.min(b.maxHp, b.hp + regenPerSec * dt);
        }
    }

    state.waveTimer += dt;
    if (state.waveTimer >= state.waveInterval) {
        state.waveTimer = 0;
        startWave(state.wave + 1);
    }

    if (state.enemiesToSpawn > 0) {
        state.spawnTimer -= dt;
        if (state.spawnTimer <= 0) {
            spawnEnemy();
            state.enemiesToSpawn--;
            state.spawnTimer = Math.max(0.25, 0.9 - state.wave * 0.03);
        }
    }

    updateDrones(dt);
    updateTurrets(dt);
    updateEnemies(dt);
    updateProjectiles(dt);
    updateParticles(dt);
    updateUI();
}
function updateDrones(dt) {
    for (const d of state.drones) {
        const hangar = state.buildings.find(b => b.id === d.hangarId);
        if (!hangar) continue;

        const speed = 2.6 + hangar.level * 0.35;
        const capacity = 12 + hangar.level * 6;

        if (d.state === 'to_node') {
            if (!d.targetNode || d.targetNode.amount <= 0) {
                let best = null, bestDist = Infinity;
                for (const n of state.nodes) {
                    if (n.amount > 0 && isSectorUnlocked(n.x, n.y)) {
                        const dist = Math.hypot(n.x + 0.5 - d.x, n.y + 0.5 - d.y);
                        if (dist < bestDist) { bestDist = dist; best = n; }
                    }
                }
                d.targetNode = best;
            }
            if (d.targetNode) {
                const tx = d.targetNode.x + 0.5;
                const ty = d.targetNode.y + 0.5;
                const dist = Math.hypot(tx - d.x, ty - d.y);
                if (dist < 0.25) {
                    d.state = 'mining';
                    d.mineTimer = 1.2;
                } else {
                    d.x += ((tx - d.x) / dist) * speed * dt;
                    d.y += ((ty - d.y) / dist) * speed * dt;
                }
            }
        } else if (d.state === 'mining') {
            d.mineTimer -= dt;
            if (d.mineTimer <= 0 && d.targetNode) {
                const mined = Math.min(capacity, d.targetNode.amount);
                d.targetNode.amount -= mined;
                d.cargoType = d.targetNode.type;
                d.cargoAmount = mined;
                d.state = 'to_base';
            }
        } else if (d.state === 'to_base') {
            const bx = hangar.x + 0.5;
            const by = hangar.y + 0.5;
            const dist = Math.hypot(bx - d.x, by - d.y);
            if (dist < 0.25) {
                if (d.cargoType) {
                    state.resources[d.cargoType] += d.cargoAmount;
                    spawnFloatingText(`+${d.cargoAmount}`, bx, by, d.cargoType === 'crystal' ? '#38bdf8' : '#cbd5e1');
                }
                d.cargoAmount = 0;
                d.state = 'to_node';
            } else {
                d.x += ((bx - d.x) / dist) * speed * dt;
                d.y += ((by - d.y) / dist) * speed * dt;
            }
        }
    }
}

function updateTurrets(dt) {
    const fireBoost = state.boostTimer > 0 ? 1.75 : 1.0;

    for (const b of state.buildings) {
        if (b.type !== 'turret_mg' && b.type !== 'turret_laser') continue;
        const cfg = BUILDING_TYPES[b.type];
        const range = cfg.range + (b.level - 1) * 0.15;
        const damage = Math.round(cfg.damage * Math.pow(1.26, b.level - 1));
        const fireRate = cfg.fireRate / (1 + (b.level - 1) * 0.06) / fireBoost;

        b.cooldown -= dt;
        const cx = b.x + 0.5;
        const cy = b.y + 0.5;

        let target = null, minDist = range;
        for (const e of state.enemies) {
            const dist = Math.hypot(e.x - cx, e.y - cy);
            if (dist <= minDist) {
                minDist = dist;
                target = e;
            }
        }

        if (target) {
            b.angle = Math.atan2(target.y - cy, target.x - cx);
            if (b.cooldown <= 0) {
                b.cooldown = fireRate;
                if (b.type === 'turret_mg') {
                    state.projectiles.push({
                        x: cx, y: cy,
                        tx: target.x, ty: target.y,
                        target,
                        speed: 14,
                        damage,
                        color: '#fbbf24'
                    });
                } else {
                    target.hp -= damage;
                    state.particles.push({
                        type: 'beam',
                        x1: cx, y1: cy,
                        x2: target.x, y2: target.y,
                        color: b.level >= 5 ? '#38bdf8' : '#c084fc',
                        life: 0.14
                    });
                }
            }
        }
    }
}

function updateEnemies(dt) {
    const hq = getHQ();
    if (!hq) return;
    const hqCenter = { x: hq.x + 1, y: hq.y + 1 };

    for (let i = state.enemies.length - 1; i >= 0; i--) {
        const e = state.enemies[i];
        if (e.hp <= 0) {
            state.resources.bio += e.bioReward;
            spawnExplosion(e.x, e.y, e.color);
            state.enemies.splice(i, 1);
            continue;
        }

        let blockedBy = null;
        for (const b of state.buildings) {
            const closestX = Math.max(b.x, Math.min(e.x, b.x + b.size));
            const closestY = Math.max(b.y, Math.min(e.y, b.y + b.size));
            const dist = Math.hypot(e.x - closestX, e.y - closestY);
            if (dist < e.radius + 0.08) {
                blockedBy = b;
                break;
            }
        }

        if (blockedBy) {
            e.attackCooldown -= dt;
            if (e.attackCooldown <= 0) {
                e.attackCooldown = 0.8;
                blockedBy.hp -= e.damage;
                if (blockedBy.type === 'wall' && blockedBy.level >= 3) {
                    e.hp -= blockedBy.level * 4;
                }
                if (blockedBy.hp <= 0) {
                    const idx = state.buildings.indexOf(blockedBy);
                    if (idx !== -1) state.buildings.splice(idx, 1);
                    if (state.selectedEntity === blockedBy) closeContextCard();
                }
            }
        } else {
            const dx = hqCenter.x - e.x;
            const dy = hqCenter.y - e.y;
            const dist = Math.hypot(dx, dy);
            if (dist > 0.1) {
                e.x += (dx / dist) * e.speed * dt;
                e.y += (dy / dist) * e.speed * dt;
            }
        }
    }
}

function updateProjectiles(dt) {
    for (let i = state.projectiles.length - 1; i >= 0; i--) {
        const p = state.projectiles[i];
        const tx = p.target && p.target.hp > 0 ? p.target.x : p.tx;
        const ty = p.target && p.target.hp > 0 ? p.target.y : p.ty;
        const dx = tx - p.x;
        const dy = ty - p.y;
        const dist = Math.hypot(dx, dy);

        if (dist < 0.25) {
            if (p.target && p.target.hp > 0) {
                p.target.hp -= p.damage;
            }
            state.projectiles.splice(i, 1);
        } else {
            p.x += (dx / dist) * p.speed * dt;
            p.y += (dy / dist) * p.speed * dt;
        }
    }
}

function updateParticles(dt) {
    for (let i = state.particles.length - 1; i >= 0; i--) {
        const pt = state.particles[i];
        pt.life -= dt;
        if (pt.type === 'text') pt.y -= 0.6 * dt;
        if (pt.type === 'spark') {
            pt.x += pt.vx * dt;
            pt.y += pt.vy * dt;
        }
        if (pt.life <= 0) state.particles.splice(i, 1);
    }
}

function spawnExplosion(x, y, color) {
    for (let i = 0; i < 6; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 1 + Math.random() * 2.5;
        state.particles.push({
            type: 'spark',
            x, y,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            color,
            life: 0.35
        });
    }
}

function spawnFloatingText(text, x, y, color) {
    state.particles.push({ type: 'text', text, x, y, color, life: 0.9 });
}
function render() {
    ctx.fillStyle = '#0b0e14';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.save();
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.x, -camera.y);

    // 1. Фон планеты и сетка
    ctx.fillStyle = '#131926';
    ctx.fillRect(0, 0, GRID_SIZE * TILE_SIZE, GRID_SIZE * TILE_SIZE);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= GRID_SIZE; i++) {
        ctx.beginPath();
        ctx.moveTo(i * TILE_SIZE, 0);
        ctx.lineTo(i * TILE_SIZE, GRID_SIZE * TILE_SIZE);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(0, i * TILE_SIZE);
        ctx.lineTo(GRID_SIZE * TILE_SIZE, i * TILE_SIZE);
        ctx.stroke();
    }

    // 2. Ресурсные жилы
    for (const n of state.nodes) {
        if (n.amount <= 0) continue;
        const px = n.x * TILE_SIZE + TILE_SIZE / 2;
        const py = n.y * TILE_SIZE + TILE_SIZE / 2;
        ctx.fillStyle = n.type === 'crystal' ? '#0ea5e9' : '#64748b';
        ctx.beginPath();
        ctx.arc(px, py, TILE_SIZE * 0.34, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = n.type === 'crystal' ? '#bae6fd' : '#cbd5e1';
        ctx.beginPath();
        ctx.arc(px - 4, py - 4, TILE_SIZE * 0.14, 0, Math.PI * 2);
        ctx.fill();
    }

    // 3. Постройки
    for (const b of state.buildings) {
        const cfg = BUILDING_TYPES[b.type];
        const px = b.x * TILE_SIZE;
        const py = b.y * TILE_SIZE;
        const sizePx = b.size * TILE_SIZE;

        if (state.selectedEntity === b && cfg.range) {
            const rangePx = (cfg.range + (b.level - 1) * 0.15) * TILE_SIZE;
            ctx.fillStyle = 'rgba(56, 189, 248, 0.1)';
            ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
            ctx.beginPath();
            ctx.arc(px + sizePx / 2, py + sizePx / 2, rangePx, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
        }

        ctx.fillStyle = '#1e293b';
        ctx.strokeStyle = state.selectedEntity === b ? '#38bdf8' : cfg.color;
        ctx.lineWidth = state.selectedEntity === b ? 3 : 2;
        ctx.fillRect(px + 3, py + 3, sizePx - 6, sizePx - 6);
        ctx.strokeRect(px + 3, py + 3, sizePx - 6, sizePx - 6);

        ctx.fillStyle = cfg.color;
        if (b.type === 'turret_mg' || b.type === 'turret_laser') {
            ctx.save();
            ctx.translate(px + sizePx / 2, py + sizePx / 2);
            ctx.rotate(b.angle);
            ctx.fillRect(0, -4, sizePx * 0.42, 8);
            ctx.beginPath();
            ctx.arc(0, 0, sizePx * 0.24, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        } else {
            ctx.fillRect(px + 10, py + 10, sizePx - 20, sizePx - 20);
        }

        ctx.fillStyle = '#fff';
        ctx.font = 'bold 11px sans-serif';
        ctx.fillText(`L${b.level}`, px + 6, py + 15);

        if (b.hp < b.maxHp) {
            const ratio = Math.max(0, b.hp / b.maxHp);
            ctx.fillStyle = '#0f172a';
            ctx.fillRect(px + 4, py + sizePx - 9, sizePx - 8, 5);
            ctx.fillStyle = ratio > 0.4 ? '#22c55e' : '#ef4444';
            ctx.fillRect(px + 4, py + sizePx - 9, (sizePx - 8) * ratio, 5);
        }
    }

    // 4. Закрытые сектора
    for (let sy = 0; sy < 4; sy++) {
        for (let sx = 0; sx < 4; sx++) {
            const sec = state.sectors[sy][sx];
            if (!sec.unlocked) {
                const px = sx * SECTOR_SIZE * TILE_SIZE;
                const py = sy * SECTOR_SIZE * TILE_SIZE;
                const sw = SECTOR_SIZE * TILE_SIZE;

                ctx.fillStyle = 'rgba(9, 13, 22, 0.78)';
                ctx.fillRect(px, py, sw, sw);

                ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
                ctx.lineWidth = 2;
                ctx.strokeRect(px + 2, py + 2, sw - 4, sw - 4);

                ctx.fillStyle = '#94a3b8';
                ctx.font = 'bold 14px sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText(`СЕКТОР ${sx + 1}-${sy + 1}`, px + sw / 2, py + sw / 2 - 8);
                ctx.fillStyle = '#38bdf8';
                ctx.font = '12px sans-serif';
                ctx.fillText(`⚙ ${sec.cost.metal}  💎 ${sec.cost.crystal}`, px + sw / 2, py + sw / 2 + 12);
                ctx.textAlign = 'left';
            }
        }
    }

    // 5. Дроны
    for (const d of state.drones) {
        const px = d.x * TILE_SIZE;
        const py = d.y * TILE_SIZE;
        ctx.fillStyle = '#34d399';
        ctx.beginPath();
        ctx.arc(px, py, 6, 0, Math.PI * 2);
        ctx.fill();

        if (d.state === 'mining' && d.targetNode) {
            ctx.strokeStyle = '#34d399';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(px, py);
            ctx.lineTo((d.targetNode.x + 0.5) * TILE_SIZE, (d.targetNode.y + 0.5) * TILE_SIZE);
            ctx.stroke();
        }
    }

    // 6. Жуки
    for (const e of state.enemies) {
        const px = e.x * TILE_SIZE;
        const py = e.y * TILE_SIZE;
        ctx.fillStyle = e.color;
        ctx.beginPath();
        ctx.arc(px, py, e.radius * TILE_SIZE, 0, Math.PI * 2);
        ctx.fill();

        if (e.hp < e.maxHp) {
            const w = 24;
            ctx.fillStyle = '#000';
            ctx.fillRect(px - w / 2, py - e.radius * TILE_SIZE - 8, w, 4);
            ctx.fillStyle = '#ef4444';
            ctx.fillRect(px - w / 2, py - e.radius * TILE_SIZE - 8, w * (e.hp / e.maxHp), 4);
        }
    }

    // 7. Снаряды и эффекты
    for (const p of state.projectiles) {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x * TILE_SIZE, p.y * TILE_SIZE, 3.5, 0, Math.PI * 2);
        ctx.fill();
    }

    for (const pt of state.particles) {
        if (pt.type === 'beam') {
            ctx.strokeStyle = pt.color;
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(pt.x1 * TILE_SIZE, pt.y1 * TILE_SIZE);
            ctx.lineTo(pt.x2 * TILE_SIZE, pt.y2 * TILE_SIZE);
            ctx.stroke();
        } else if (pt.type === 'spark') {
            ctx.fillStyle = pt.color;
            ctx.fillRect(pt.x * TILE_SIZE, pt.y * TILE_SIZE, 4, 4);
        } else if (pt.type === 'text') {
            ctx.fillStyle = pt.color;
            ctx.font = 'bold 13px sans-serif';
            ctx.fillText(pt.text, pt.x * TILE_SIZE, pt.y * TILE_SIZE);
        }
    }

    ctx.restore();
}
function screenToGrid(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const wx = (clientX - rect.left - canvas.width / 2) / camera.zoom + camera.x;
    const wy = (clientY - rect.top - canvas.height / 2) / camera.zoom + camera.y;
    return {
        gx: Math.floor(wx / TILE_SIZE),
        gy: Math.floor(wy / TILE_SIZE)
    };
}

canvas.addEventListener('pointerdown', e => {
    camera.isDragging = true;
    camera.dragMoved = false;
    camera.lastX = e.clientX;
    camera.lastY = e.clientY;
});

canvas.addEventListener('pointermove', e => {
    if (!camera.isDragging) return;
    const dx = e.clientX - camera.lastX;
    const dy = e.clientY - camera.lastY;
    if (Math.hypot(dx, dy) > 4) camera.dragMoved = true;
    camera.x -= dx / camera.zoom;
    camera.y -= dy / camera.zoom;
    camera.lastX = e.clientX;
    camera.lastY = e.clientY;
});

canvas.addEventListener('pointerup', e => {
    camera.isDragging = false;
    if (camera.dragMoved) return;

    const { gx, gy } = screenToGrid(e.clientX, e.clientY);
    if (gx < 0 || gy < 0 || gx >= GRID_SIZE || gy >= GRID_SIZE) return;

    const sx = Math.floor(gx / SECTOR_SIZE);
    const sy = Math.floor(gy / SECTOR_SIZE);
    const sector = state.sectors[sy][sx];

    if (!sector.unlocked) {
        selectSector(sector);
        return;
    }

    if (state.selectedBuildType) {
        const cfg = BUILDING_TYPES[state.selectedBuildType];
        if (isTileOccupied(gx, gy)) {
            showToast('❌ Клетка занята');
            return;
        }
        if (!canAfford(cfg.baseCost)) {
            showToast('❌ Недостаточно ресурсов');
            return;
        }
        spendResources(cfg.baseCost);
        const created = addBuilding(state.selectedBuildType, gx, gy);
        selectBuilding(created);
        return;
    }

    const clickedB = state.buildings.find(b => gx >= b.x && gx < b.x + b.size && gy >= b.y && gy < b.y + b.size);
    if (clickedB) {
        selectBuilding(clickedB);
    } else {
        closeContextCard();
    }
});

canvas.addEventListener('wheel', e => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.1 : 0.9;
    camera.zoom = Math.max(0.45, Math.min(1.6, camera.zoom * factor));
}, { passive: false });

function selectBuilding(b) {
    state.selectedEntity = b;
    state.selectedBuildType = null;
    document.querySelectorAll('.build-btn').forEach(btn => btn.classList.remove('active'));

    const cfg = BUILDING_TYPES[b.type];
    const hq = getHQ();
    const cost = getUpgradeCost(b);
    const isMax = b.level >= MAX_BUILDING_LEVEL;
    const lockedByHq = b.type !== 'hq' && hq && b.level >= hq.level;

    document.getElementById('ctx-title').textContent = cfg.name;
    document.getElementById('ctx-level').textContent = `Ур. ${b.level}/${MAX_BUILDING_LEVEL}`;
    document.getElementById('ctx-desc').textContent = cfg.desc;
    document.getElementById('ctx-stats').innerHTML =
        `Прочность: <b>${Math.round(b.hp)} / ${b.maxHp}</b><br>` +
        (lockedByHq ? `<span style="color:#f59e0b">Требуется Командный центр Ур. ${b.level + 1}</span>` : '');

    const actBtn = document.getElementById('ctx-action-btn');
    if (isMax) {
        actBtn.textContent = 'Макс. уровень';
        actBtn.disabled = true;
    } else {
        actBtn.textContent = `Улучшить (⚙${cost.metal} 💎${cost.crystal}${cost.bio ? ' 🧬' + cost.bio : ''})`;
        actBtn.disabled = lockedByHq || !canAfford(cost);
        actBtn.onclick = () => {
            if (!canAfford(cost) || lockedByHq) return;
            spendResources(cost);
            b.level++;
            b.maxHp = Math.round(b.maxHp * 1.32);
            b.hp = b.maxHp;
            showToast(`⬆️ ${cfg.name} улучшен до Ур. ${b.level}!`);
            selectBuilding(b);
        };
    }

    const sellBtn = document.getElementById('ctx-sell-btn');
    sellBtn.style.display = b.type === 'hq' ? 'none' : 'block';
    sellBtn.onclick = () => {
        state.resources.metal += Math.round(cfg.baseCost.metal * 0.5);
        state.buildings = state.buildings.filter(item => item !== b);
        closeContextCard();
    };

    document.getElementById('context-card').classList.remove('hidden');
}

function selectSector(sec) {
    state.selectedEntity = sec;
    state.selectedBuildType = null;
    document.querySelectorAll('.build-btn').forEach(btn => btn.classList.remove('active'));

    const hq = getHQ();
    const hqOk = hq && hq.level >= sec.minHqLevel;

    document.getElementById('ctx-title').textContent = `Сектор ${sec.sx + 1}-${sec.sy + 1}`;
    document.getElementById('ctx-level').textContent = 'Закрыт';
    document.getElementById('ctx-desc').textContent = 'Разблокируйте сектор для расширения периметра и доступа к богатым жилам.';
    document.getElementById('ctx-stats').innerHTML =
        `Требуется Командный центр: <b>Ур. ${sec.minHqLevel}</b>`;

    const actBtn = document.getElementById('ctx-action-btn');
    actBtn.textContent = `Колонизировать (⚙${sec.cost.metal} 💎${sec.cost.crystal})`;
    actBtn.disabled = !hqOk || !canAfford(sec.cost);
    actBtn.onclick = () => {
        if (!hqOk || !canAfford(sec.cost)) return;
        spendResources(sec.cost);
        sec.unlocked = true;
        showToast(`🚀 Сектор ${sec.sx + 1}-${sec.sy + 1} колонизирован!`);
        closeContextCard();
    };

    document.getElementById('ctx-sell-btn').style.display = 'none';
    document.getElementById('context-card').classList.remove('hidden');
}

function closeContextCard() {
    state.selectedEntity = null;
    document.getElementById('context-card').classList.add('hidden');
}

function updateUI() {
    document.getElementById('res-metal').textContent = Math.floor(state.resources.metal);
    document.getElementById('res-crystal').textContent = Math.floor(state.resources.crystal);
    document.getElementById('res-bio').textContent = Math.floor(state.resources.bio);
    document.getElementById('wave-num').textContent = state.wave;
    document.getElementById('wave-progress').style.width = `${(state.waveTimer / state.waveInterval) * 100}%`;

    const dropBtn = document.getElementById('btn-orb-drop');
    dropBtn.disabled = state.cooldowns.drop > 0;
    document.getElementById('cd-drop').textContent = state.cooldowns.drop > 0 ? `${Math.ceil(state.cooldowns.drop)}с` : 'Готов';

    const strikeBtn = document.getElementById('btn-orb-strike');
    strikeBtn.disabled = state.cooldowns.strike > 0;
    document.getElementById('cd-strike').textContent = state.cooldowns.strike > 0 ? `${Math.ceil(state.cooldowns.strike)}с` : 'Готов';
}

function showToast(msg) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    document.getElementById('toast-container').appendChild(el);
    setTimeout(() => el.remove(), 2500);
}

document.querySelectorAll('.build-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        const type = btn.dataset.type;
        if (state.selectedBuildType === type) {
            state.selectedBuildType = null;
            btn.classList.remove('active');
        } else {
            closeContextCard();
            state.selectedBuildType = type;
            document.querySelectorAll('.build-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
        }
    });
});

document.getElementById('ctx-close').addEventListener('click', closeContextCard);
document.getElementById('btn-zoom-in').addEventListener('click', () => camera.zoom = Math.min(1.6, camera.zoom * 1.15));
document.getElementById('btn-zoom-out').addEventListener('click', () => camera.zoom = Math.max(0.45, camera.zoom * 0.85));

document.getElementById('btn-next-wave').addEventListener('click', () => {
    state.resources.metal += 35;
    state.waveTimer = 0;
    startWave(state.wave + 1);
});

document.getElementById('btn-orb-drop').addEventListener('click', () => {
    if (state.cooldowns.drop > 0) return;
    state.cooldowns.drop = 40;
    state.resources.metal += 150;
    state.resources.crystal += 50;
    state.boostTimer = 12;
    showToast('📦 Орбитальный сброс: +150⚙ +50💎 и ускорение турелей на 12с!');
});

document.getElementById('btn-orb-strike').addEventListener('click', () => {
    if (state.cooldowns.strike > 0) return;
    state.cooldowns.strike = 55;
    for (const e of state.enemies) {
        e.hp -= 220;
        spawnExplosion(e.x, e.y, '#f97316');
    }
    showToast('☄ Орбитальный удар нанесен по всем врагам!');
});

document.getElementById('btn-restart').addEventListener('click', initGame);
window.addEventListener('resize', fitCameraToScreen);

initGame();
requestAnimationFrame(gameLoop);
