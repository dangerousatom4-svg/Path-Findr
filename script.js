(() => {
  'use strict';

  const COLS = 30;
  const ROWS = 20;
  const TILE_SIZE = 32;
  const TOTAL_CELLS = COLS * ROWS;
  const SQRT2_COST = 1.414;
  const ENEMY_SPEED = 2.8; // tiles per second
  const SLOTS_PER_TILE = 9;
  const SLOT_ORDER = [4, 0, 2, 6, 8, 1, 3, 5, 7];

  const ORTHO_DIRS = [
    { dx: 1, dy: 0, cost: 1 },
    { dx: -1, dy: 0, cost: 1 },
    { dx: 0, dy: 1, cost: 1 },
    { dx: 0, dy: -1, cost: 1 }
  ];

  const DIAG_DIRS = [
    { dx: 1, dy: 1, cost: SQRT2_COST },
    { dx: 1, dy: -1, cost: SQRT2_COST },
    { dx: -1, dy: 1, cost: SQRT2_COST },
    { dx: -1, dy: -1, cost: SQRT2_COST }
  ];

  const ALL_DIRS = ORTHO_DIRS.concat(DIAG_DIRS);

  const TURRET_ARCHETYPES = {
    close: {
      key: 'close',
      label: 'Close Turret',
      shortLabel: 'CLOSE',
      radius: 2.5,
      dps: 95,
      maxHp: 280,
      color: '#f97316',
      ringStroke: 'rgba(249, 115, 22, 0.55)',
      ringFill: 'rgba(249, 115, 22, 0.08)'
    },
    medium: {
      key: 'medium',
      label: 'Medium Turret',
      shortLabel: 'MED',
      radius: 5.0,
      dps: 45,
      maxHp: 350,
      color: '#f59e0b',
      ringStroke: 'rgba(245, 158, 11, 0.48)',
      ringFill: 'rgba(245, 158, 11, 0.06)'
    },
    long: {
      key: 'long',
      label: 'Long Turret',
      shortLabel: 'LONG',
      radius: 9.0,
      dps: 20,
      maxHp: 180,
      color: '#a855f7',
      ringStroke: 'rgba(168, 85, 247, 0.45)',
      ringFill: 'rgba(168, 85, 247, 0.05)'
    }
  };

  /**
   * Custom Binary Min-Heap Priority Queue for Dijkstra's algorithm.
   */
  class MinHeap {
    constructor() {
      this.heap = [];
    }

    get size() {
      return this.heap.length;
    }

    push(node) {
      this.heap.push(node);
      this._bubbleUp(this.heap.length - 1);
    }

    pop() {
      if (this.heap.length === 0) return null;
      const min = this.heap[0];
      const last = this.heap.pop();
      if (this.heap.length > 0) {
        this.heap[0] = last;
        this._sinkDown(0);
      }
      return min;
    }

    _bubbleUp(index) {
      const node = this.heap[index];
      while (index > 0) {
        const parentIdx = (index - 1) >> 1;
        const parent = this.heap[parentIdx];
        if (node.cost >= parent.cost) break;
        this.heap[index] = parent;
        index = parentIdx;
      }
      this.heap[index] = node;
    }

    _sinkDown(index) {
      const length = this.heap.length;
      const node = this.heap[index];
      while (true) {
        const leftIdx = (index << 1) + 1;
        const rightIdx = leftIdx + 1;
        let smallestIdx = index;

        if (leftIdx < length && this.heap[leftIdx].cost < this.heap[smallestIdx].cost) {
          smallestIdx = leftIdx;
        }
        if (rightIdx < length && this.heap[rightIdx].cost < this.heap[smallestIdx].cost) {
          smallestIdx = rightIdx;
        }
        if (smallestIdx === index) break;

        this.heap[index] = this.heap[smallestIdx];
        this.heap[smallestIdx] = node;
        index = smallestIdx;
      }
    }
  }

  // DOM References
  const canvas = document.getElementById('grid-canvas');
  const ctx = canvas.getContext('2d');

  const pathWarningEl = document.getElementById('path-warning');
  const statPathCost = document.getElementById('stat-path-cost');
  const statPathDmg = document.getElementById('stat-path-dmg');
  const statEnemies = document.getElementById('stat-enemies');
  const statStaging = document.getElementById('stat-staging');
  const statKilled = document.getElementById('stat-killed');
  const statReached = document.getElementById('stat-reached');

  const inspCoords = document.getElementById('insp-coords');
  const inspType = document.getElementById('insp-type');
  const inspStruct = document.getElementById('insp-struct');
  const inspTtd = document.getElementById('insp-ttd');
  const inspTurret = document.getElementById('insp-turret');
  const inspStall = document.getElementById('insp-stall');
  const inspTotal = document.getElementById('insp-total');
  const inspDist = document.getElementById('insp-dist');

  const toolButtons = Array.from(document.querySelectorAll('.tool-btn'));
  const sliderWallHp = document.getElementById('slider-wall-hp');
  const sliderKTurret = document.getElementById('slider-k-turret');
  const sliderKWall = document.getElementById('slider-k-wall');
  const sliderEnemyHp = document.getElementById('slider-enemy-hp');
  const sliderEnemyDps = document.getElementById('slider-enemy-dps');
  const sliderEnemyRange = document.getElementById('slider-enemy-range');
  const sliderSquadSize = document.getElementById('slider-squad-size');
  const sliderKInfra = document.getElementById('slider-k-infra');

  const valWallHp = document.getElementById('val-wall-hp');
  const valKTurret = document.getElementById('val-k-turret');
  const valKWall = document.getElementById('val-k-wall');
  const valEnemyHp = document.getElementById('val-enemy-hp');
  const valEnemyDps = document.getElementById('val-enemy-dps');
  const valEnemyRange = document.getElementById('val-enemy-range');
  const valSquadSize = document.getElementById('val-squad-size');
  const valKInfra = document.getElementById('val-k-infra');

  const chkHeatmap = document.getElementById('chk-heatmap');
  const chkPath = document.getElementById('chk-path');
  const chkTurretRanges = document.getElementById('chk-turret-ranges');
  const chkEnemyRanges = document.getElementById('chk-enemy-ranges');
  const chkStateLabels = document.getElementById('chk-state-labels');
  const chkHpBars = document.getElementById('chk-hp-bars');
  const chkFlow = document.getElementById('chk-flow');

  const btnSpawnEnemy = document.getElementById('btn-spawn-enemy');
  const btnWaveToggle = document.getElementById('btn-wave-toggle');
  const btnInfraToggle = document.getElementById('btn-infra-toggle');
  const btnPauseToggle = document.getElementById('btn-pause-toggle');
  const btnClearEnemies = document.getElementById('btn-clear-enemies');
  const btnClearGrid = document.getElementById('btn-clear-grid');
  const btnPresetOutrange = document.getElementById('btn-preset-outrange');
  const btnPresetKillbox = document.getElementById('btn-preset-killbox');
  const btnPresetMixed = document.getElementById('btn-preset-mixed');

  const state = {
    tool: 'wall',
    spawn: { x: 2, y: 10 },
    core: { x: 27, y: 10 },
    grid: [],
    tileSlots: [], // 3x3 slot occupancy per tile (max 9 enemies/tile)
    turrets: [],
    cellCosts: new Array(TOTAL_CELLS),
    distToCore: new Float64Array(TOTAL_CELLS),
    nextHop: new Int32Array(TOTAL_CELLS),
    rawGridPath: [],
    smoothPath: [],
    pathIncomingDamage: 0,
    maxExtraCost: 50,
    params: {
      wallHp: 500,
      kTurret: 0.8,
      kWall: 25,
      enemyHp: 350,
      enemyDps: 120,
      enemyRange: 3.5,
      squadRushSize: 3,
      kInfra: 1.0
    },
    overlays: {
      heatmap: true,
      path: true,
      turretRanges: true,
      enemyRanges: true,
      stateLabels: true,
      hpBars: true,
      flow: false
    },
    sim: {
      paused: false,
      waveActive: false,
      infraDisabling: false,
      waveTimer: 0,
      waveInterval: 1.15,
      enemies: [],
      turretBeams: [],
      enemyBeams: [],
      particles: [],
      killed: 0,
      reached: 0,
      corePulse: 0,
      nextEnemyId: 1
    },
    pointer: {
      isDown: false,
      button: 0,
      hoverX: -1,
      hoverY: -1,
      lastPaintedIdx: -1
    }
  };

  function toIdx(x, y) {
    return y * COLS + x;
  }

  function inBounds(x, y) {
    return x >= 0 && x < COLS && y >= 0 && y < ROWS;
  }

  function isSpecialTile(x, y) {
    return (x === state.spawn.x && y === state.spawn.y) ||
           (x === state.core.x && y === state.core.y);
  }

  function getSlotOffsets(slotIdx) {
    const col = slotIdx % 3;
    const row = Math.floor(slotIdx / 3);
    return {
      ox: (col + 0.5) / 3,
      oy: (row + 0.5) / 3
    };
  }

  function initTileSlots() {
    state.tileSlots = new Array(TOTAL_CELLS);
    for (let i = 0; i < TOTAL_CELLS; i++) {
      state.tileSlots[i] = new Array(SLOTS_PER_TILE).fill(null);
    }
  }

  function getTileOccupancy(tileIdx) {
    const slots = state.tileSlots[tileIdx];
    let count = 0;
    for (let s = 0; s < SLOTS_PER_TILE; s++) {
      if (slots[s] !== null) count++;
    }
    return count;
  }

  function claimSlotInTile(tileIdx, enemyId, preferredSlot = 4) {
    const slots = state.tileSlots[tileIdx];
    if (preferredSlot >= 0 && preferredSlot < SLOTS_PER_TILE && slots[preferredSlot] === null) {
      slots[preferredSlot] = enemyId;
      return preferredSlot;
    }
    for (let k = 0; k < SLOT_ORDER.length; k++) {
      const s = SLOT_ORDER[k];
      if (slots[s] === null) {
        slots[s] = enemyId;
        return s;
      }
    }
    return -1;
  }

  function releaseEnemySlot(enemy) {
    if (enemy.tileIdx >= 0 && enemy.tileIdx < TOTAL_CELLS && enemy.slotIdx >= 0 && enemy.slotIdx < SLOTS_PER_TILE) {
      if (state.tileSlots[enemy.tileIdx][enemy.slotIdx] === enemy.id) {
        state.tileSlots[enemy.tileIdx][enemy.slotIdx] = null;
      }
    }
    enemy.tileIdx = -1;
    enemy.slotIdx = -1;
  }

  function createEmptyCell() {
    return {
      type: 'empty', // 'empty' | 'wall' | 'turret' | 'void'
      hp: 0,
      maxHp: 0,
      hitFlash: 0,
      turret: null
    };
  }

  function initGrid() {
    state.grid = new Array(TOTAL_CELLS);
    for (let i = 0; i < TOTAL_CELLS; i++) {
      state.grid[i] = createEmptyCell();
    }
    initTileSlots();
    state.turrets = [];
  }

  function rebuildTurretCache() {
    state.turrets = [];
    for (let i = 0; i < TOTAL_CELLS; i++) {
      const cell = state.grid[i];
      if (cell.type === 'turret' && cell.turret) {
        state.turrets.push(cell.turret);
      }
    }
  }

  function getTurretDpsAtPoint(px, py) {
    let totalDps = 0;
    for (let t = 0; t < state.turrets.length; t++) {
      const turret = state.turrets[t];
      const d = Math.hypot(px - (turret.x + 0.5), py - (turret.y + 0.5));
      if (d <= turret.radius) {
        totalDps += turret.dps;
      }
    }
    return totalDps;
  }

  /**
   * Computes per-cell traversal cost rules:
   * - Void = Infinity
   * - Wall / Turret = (hp / k_wall) + time_to_destroy + turretDanger * max(1, time_to_destroy)
   * - Open floor = turretDanger
   */
  function computeCellCosts() {
    const { kWall, kTurret, enemyDps } = state.params;
    let maxExtra = 25;

    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const idx = toIdx(x, y);
        const cell = state.grid[idx];

        if (cell.type === 'void') {
          state.cellCosts[idx] = {
            impassable: true,
            isObstacle: false,
            structCost: 0,
            timeToDestroy: 0,
            turretDanger: 0,
            stallMultiplier: 1,
            enterPenalty: Infinity,
            enterTotal: Infinity
          };
          continue;
        }

        const isWall = cell.type === 'wall';
        const isTurret = cell.type === 'turret';
        const isObstacle = isWall || isTurret;
        const hp = isWall ? cell.hp : (isTurret ? cell.turret.hp : 0);

        const structCost = isObstacle ? (hp / kWall) : 0;
        const timeToDestroy = isObstacle ? (hp / enemyDps) : 0;

        let turretDanger = 0;
        for (let t = 0; t < state.turrets.length; t++) {
          const turret = state.turrets[t];
          const dist = Math.hypot(x - turret.x, y - turret.y);
          if (dist <= turret.radius) {
            turretDanger += turret.dps * kTurret;
          }
        }

        const stallMultiplier = isObstacle ? Math.max(1, timeToDestroy) : 1;
        const enterPenalty = structCost + timeToDestroy + turretDanger * stallMultiplier;
        const enterTotal = 1 + enterPenalty;

        if (enterPenalty > maxExtra) {
          maxExtra = enterPenalty;
        }

        state.cellCosts[idx] = {
          impassable: false,
          isObstacle,
          structCost,
          timeToDestroy,
          turretDanger,
          stallMultiplier,
          enterPenalty,
          enterTotal
        };
      }
    }

    state.maxExtraCost = maxExtra;
  }

  /**
   * 8-directional Min-Heap Dijkstra backward from goalIdx.
   */
  function runDijkstraField(goalIdx, avoidDangerPenalty = 0) {
    const dist = new Float64Array(TOTAL_CELLS);
    const next = new Int32Array(TOTAL_CELLS);
    dist.fill(Infinity);
    next.fill(-1);

    const heap = new MinHeap();
    dist[goalIdx] = 0;
    heap.push({ idx: goalIdx, cost: 0 });

    while (heap.size > 0) {
      const curr = heap.pop();
      const toIdxCell = curr.idx;
      const distTo = curr.cost;

      if (distTo > dist[toIdxCell]) continue;

      const toX = toIdxCell % COLS;
      const toY = (toIdxCell / COLS) | 0;
      const toInfo = state.cellCosts[toIdxCell];
      if (toInfo.impassable) continue;

      const extraAvoid = (avoidDangerPenalty > 0 && toInfo.turretDanger > 0)
        ? avoidDangerPenalty * toInfo.turretDanger
        : 0;
      const enterPenalty = toInfo.enterPenalty + extraAvoid;

      for (let d = 0; d < ALL_DIRS.length; d++) {
        const dir = ALL_DIRS[d];
        const fromX = toX - dir.dx;
        const fromY = toY - dir.dy;
        if (!inBounds(fromX, fromY)) continue;

        const fromIdx = toIdx(fromX, fromY);
        if (state.cellCosts[fromIdx].impassable) continue;

        if (dir.dx !== 0 && dir.dy !== 0) {
          const adj1 = state.cellCosts[toIdx(fromX + dir.dx, fromY)];
          const adj2 = state.cellCosts[toIdx(fromX, fromY + dir.dy)];
          if (adj1.impassable || adj2.impassable) continue;
        }

        const newDist = distTo + dir.cost + enterPenalty;
        if (newDist < dist[fromIdx] - 1e-9) {
          dist[fromIdx] = newDist;
          next[fromIdx] = toIdxCell;
          heap.push({ idx: fromIdx, cost: newDist });
        }
      }
    }

    return { dist, next };
  }

  function extractGridPath(startIdx, goalIdx, nextArr) {
    const path = [];
    let curr = startIdx;
    const seen = new Set();
    while (curr !== -1 && !seen.has(curr)) {
      seen.add(curr);
      path.push({ x: curr % COLS, y: (curr / COLS) | 0, idx: curr });
      if (curr === goalIdx) break;
      curr = nextArr[curr];
    }
    return path;
  }

  /**
   * Cost-aware Theta*-style Line-of-Sight check between two grid cells.
   */
  function hasCostSafeLOS(pA, pB, maxSubpathDanger) {
    const x1 = pA.x + 0.5;
    const y1 = pA.y + 0.5;
    const x2 = pB.x + 0.5;
    const y2 = pB.y + 0.5;
    const dist = Math.hypot(x2 - x1, y2 - y1);
    if (dist < 0.01) return true;

    const steps = Math.ceil(dist / 0.14);
    const offsets = [
      [0, 0],
      [0.18, 0],
      [-0.18, 0],
      [0, 0.18],
      [0, -0.18]
    ];

    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      const sx = x1 + (x2 - x1) * t;
      const sy = y1 + (y2 - y1) * t;

      for (let k = 0; k < offsets.length; k++) {
        const cx = Math.floor(sx + offsets[k][0]);
        const cy = Math.floor(sy + offsets[k][1]);
        if (!inBounds(cx, cy)) return false;

        if ((cx === pA.x && cy === pA.y) || (cx === pB.x && cy === pB.y)) continue;

        const info = state.cellCosts[toIdx(cx, cy)];
        if (info.impassable || info.isObstacle) return false;
        if (k === 0 && info.turretDanger > maxSubpathDanger + 1e-6) return false;
      }
    }
    return true;
  }

  /**
   * Theta*-style any-angle smoothing over a Dijkstra grid path.
   */
  function smoothPathTheta(gridPath) {
    if (gridPath.length <= 2) {
      return gridPath.map((p) => ({ x: p.x + 0.5, y: p.y + 0.5, cellIdx: p.idx }));
    }

    const smoothed = [{ x: gridPath[0].x + 0.5, y: gridPath[0].y + 0.5, cellIdx: gridPath[0].idx }];
    let anchor = 0;

    while (anchor < gridPath.length - 1) {
      const anchorCell = gridPath[anchor];
      const anchorInfo = state.cellCosts[anchorCell.idx];
      let chosen = anchor + 1;

      if (!anchorInfo.isObstacle) {
        let maxDanger = anchorInfo.turretDanger;
        for (let j = anchor + 2; j < gridPath.length; j++) {
          const cand = gridPath[j];
          const candInfo = state.cellCosts[cand.idx];
          if (candInfo.turretDanger > maxDanger) {
            maxDanger = candInfo.turretDanger;
          }
          if (hasCostSafeLOS(anchorCell, cand, maxDanger)) {
            chosen = j;
          }
          if (candInfo.isObstacle) break;
        }
      }

      const nextNode = gridPath[chosen];
      smoothed.push({ x: nextNode.x + 0.5, y: nextNode.y + 0.5, cellIdx: nextNode.idx });
      anchor = chosen;
    }

    return smoothed;
  }

  function estimatePathIncomingDamage(smoothPath, enemyDps) {
    if (smoothPath.length === 0) return Infinity;
    let totalDamage = 0;

    for (let i = 0; i < smoothPath.length - 1; i++) {
      const a = smoothPath[i];
      const b = smoothPath[i + 1];
      const segLen = Math.hypot(b.x - a.x, b.y - a.y);
      const samples = Math.max(1, Math.ceil(segLen / 0.25));
      const stepLen = segLen / samples;
      const stepTime = stepLen / ENEMY_SPEED;

      for (let s = 0; s < samples; s++) {
        const t = (s + 0.5) / samples;
        const px = a.x + (b.x - a.x) * t;
        const py = a.y + (b.y - a.y) * t;
        totalDamage += getTurretDpsAtPoint(px, py) * stepTime;
      }
    }

    for (let i = 0; i < smoothPath.length; i++) {
      const wp = smoothPath[i];
      const cell = state.grid[wp.cellIdx];
      if (cell.type !== 'wall' && cell.type !== 'turret') continue;

      const hp = cell.type === 'wall' ? cell.hp : cell.turret.hp;
      const ttd = hp / enemyDps;

      let fx = wp.x;
      let fy = wp.y;
      if (i > 0) {
        const prev = smoothPath[i - 1];
        const dx = prev.x - wp.x;
        const dy = prev.y - wp.y;
        const segD = Math.hypot(dx, dy);
        if (segD > 0.01) {
          const standOff = Math.min(segD, Math.max(0.6, state.params.enemyRange - 0.15));
          fx = wp.x + (dx / segD) * standOff;
          fy = wp.y + (dy / segD) * standOff;
        }
      }

      totalDamage += getTurretDpsAtPoint(fx, fy) * ttd;
    }

    return totalDamage;
  }

  function recomputeDijkstra() {
    computeCellCosts();

    const coreIdx = toIdx(state.core.x, state.core.y);
    const spawnIdx = toIdx(state.spawn.x, state.spawn.y);

    const result = runDijkstraField(coreIdx, 0);
    state.distToCore = result.dist;
    state.nextHop = result.next;

    if (Number.isFinite(state.distToCore[spawnIdx])) {
      state.rawGridPath = extractGridPath(spawnIdx, coreIdx, state.nextHop);
      state.smoothPath = smoothPathTheta(state.rawGridPath);
      state.pathIncomingDamage = estimatePathIncomingDamage(state.smoothPath, state.params.enemyDps);

      // If Infrastructure Disabling is ON and k_infra favors hunting a turret over Core, preview that route
      if (state.sim.infraDisabling && state.params.kInfra > 0) {
        const previewInfra = findInfraPlan(state.spawn.x + 0.5, state.spawn.y + 0.5, state.distToCore[spawnIdx]);
        if (previewInfra && previewInfra.smoothPath.length > 1) {
          state.smoothPath = previewInfra.smoothPath;
        }
      }
    } else {
      state.rawGridPath = [];
      state.smoothPath = [];
      state.pathIncomingDamage = Infinity;
    }

    for (let i = 0; i < state.sim.enemies.length; i++) {
      state.sim.enemies[i].needsPlan = true;
    }

    updateTelemetry();
    updateInspector();
  }

  function updateTelemetry() {
    const spawnIdx = toIdx(state.spawn.x, state.spawn.y);
    const totalCost = state.distToCore[spawnIdx];

    if (!Number.isFinite(totalCost) || state.smoothPath.length === 0) {
      statPathCost.textContent = 'Blocked';
      statPathDmg.textContent = '∞';
      pathWarningEl.classList.remove('hidden');
    } else {
      statPathCost.textContent = totalCost.toFixed(1);
      statPathDmg.textContent = `${Math.round(state.pathIncomingDamage)} / ${state.params.enemyHp}`;
      pathWarningEl.classList.add('hidden');
    }

    let stagingCount = 0;
    for (let i = 0; i < state.sim.enemies.length; i++) {
      if (state.sim.enemies[i].aiState === 'STAGING') stagingCount++;
    }

    statEnemies.textContent = String(state.sim.enemies.length);
    statStaging.textContent = String(stagingCount);
    statKilled.textContent = String(state.sim.killed);
    statReached.textContent = String(state.sim.reached);
  }

  function updateInspector() {
    const { hoverX, hoverY } = state.pointer;
    if (!inBounds(hoverX, hoverY)) {
      inspCoords.textContent = '(—, —)';
      inspType.textContent = 'Hover grid to inspect';
      inspStruct.textContent = '—';
      inspTtd.textContent = '—';
      inspTurret.textContent = '—';
      inspStall.textContent = '—';
      inspTotal.textContent = '—';
      inspDist.textContent = '—';
      return;
    }

    const idx = toIdx(hoverX, hoverY);
    const cell = state.grid[idx];
    const info = state.cellCosts[idx];
    const dist = state.distToCore[idx];
    const occ = getTileOccupancy(idx);

    inspCoords.textContent = `(${hoverX}, ${hoverY})`;

    let label = 'Empty Floor';
    if (hoverX === state.spawn.x && hoverY === state.spawn.y) label = 'Spawn';
    else if (hoverX === state.core.x && hoverY === state.core.y) label = 'Target Core';
    else if (cell.type === 'wall') label = `Wall (${Math.ceil(cell.hp)}/${cell.maxHp} HP)`;
    else if (cell.type === 'turret') {
      const t = cell.turret;
      label = `${t.label} (${Math.ceil(t.hp)}/${t.maxHp} HP, R=${t.radius})`;
    } else if (cell.type === 'void') label = 'Void (Impassable)';

    if (occ > 0) label += ` · ${occ}/9 units`;
    inspType.textContent = label;

    if (info.impassable) {
      inspStruct.textContent = '∞';
      inspTtd.textContent = '—';
      inspTurret.textContent = '—';
      inspStall.textContent = '—';
      inspTotal.textContent = '∞';
      inspDist.textContent = '∞';
    } else {
      inspStruct.textContent = info.structCost.toFixed(1);
      inspTtd.textContent = info.timeToDestroy > 0 ? `${info.timeToDestroy.toFixed(2)}s` : '0s';
      inspTurret.textContent = info.turretDanger.toFixed(1);
      inspStall.textContent = `${info.stallMultiplier.toFixed(2)}x`;
      inspTotal.textContent = info.enterTotal.toFixed(1);
      inspDist.textContent = Number.isFinite(dist) ? dist.toFixed(1) : 'Blocked';
    }
  }

  function applyToolAt(x, y, overrideTool = null) {
    if (!inBounds(x, y)) return false;
    const tool = overrideTool || state.tool;
    const idx = toIdx(x, y);
    const cell = state.grid[idx];

    if (tool === 'spawn') {
      if ((x === state.spawn.x && y === state.spawn.y) || (x === state.core.x && y === state.core.y)) {
        return false;
      }
      state.grid[idx] = createEmptyCell();
      state.spawn = { x, y };
      rebuildTurretCache();
      return true;
    }

    if (tool === 'core') {
      if ((x === state.core.x && y === state.core.y) || (x === state.spawn.x && y === state.spawn.y)) {
        return false;
      }
      state.grid[idx] = createEmptyCell();
      state.core = { x, y };
      rebuildTurretCache();
      return true;
    }

    if (isSpecialTile(x, y)) return false;

    if (tool === 'erase') {
      if (cell.type === 'empty') return false;
      state.grid[idx] = createEmptyCell();
      rebuildTurretCache();
      return true;
    }

    if (tool === 'void') {
      if (cell.type === 'void') return false;
      state.grid[idx] = { type: 'void', hp: 0, maxHp: 0, hitFlash: 0, turret: null };
      rebuildTurretCache();
      return true;
    }

    if (tool === 'wall') {
      const hp = state.params.wallHp;
      if (cell.type === 'wall' && cell.maxHp === hp && cell.hp === hp) return false;
      state.grid[idx] = { type: 'wall', hp, maxHp: hp, hitFlash: 0, turret: null };
      rebuildTurretCache();
      return true;
    }

    if (tool.startsWith('turret-')) {
      const archKey = tool.slice(7);
      const arch = TURRET_ARCHETYPES[archKey];
      if (!arch) return false;
      if (cell.type === 'turret' && cell.turret.key === archKey && cell.turret.hp === arch.maxHp) {
        return false;
      }
      state.grid[idx] = {
        type: 'turret',
        hp: 0,
        maxHp: 0,
        hitFlash: 0,
        turret: {
          x,
          y,
          key: arch.key,
          label: arch.label,
          shortLabel: arch.shortLabel,
          radius: arch.radius,
          dps: arch.dps,
          hp: arch.maxHp,
          maxHp: arch.maxHp,
          color: arch.color,
          ringStroke: arch.ringStroke,
          ringFill: arch.ringFill,
          angle: 0,
          cooldownFlash: 0,
          hitFlash: 0
        }
      };
      rebuildTurretCache();
      return true;
    }

    return false;
  }

  /**
   * Finds the best safe vantage tile to outrange a Close Turret (or exposed structure)
   * without standing inside any turret's firing radius.
   */
  function findOutrangePlan(enemyX, enemyY, mainRawPath, preferredTargetIdx = -1) {
    const enemyRange = state.params.enemyRange;
    const startX = Math.max(0, Math.min(COLS - 1, Math.floor(enemyX)));
    const startY = Math.max(0, Math.min(ROWS - 1, Math.floor(enemyY)));
    const startIdx = toIdx(startX, startY);

    const candidates = [];
    const seenIdx = new Set();

    if (preferredTargetIdx !== -1 && isAliveObstacle(preferredTargetIdx)) {
      seenIdx.add(preferredTargetIdx);
      candidates.push({
        idx: preferredTargetIdx,
        x: preferredTargetIdx % COLS,
        y: (preferredTargetIdx / COLS) | 0,
        priority: 0
      });
    }

    for (let t = 0; t < state.turrets.length; t++) {
      const turret = state.turrets[t];
      if (turret.radius < enemyRange - 0.15) {
        const tIdx = toIdx(turret.x, turret.y);
        if (!seenIdx.has(tIdx)) {
          seenIdx.add(tIdx);
          candidates.push({ idx: tIdx, x: turret.x, y: turret.y, priority: 0 });
        }
      }
    }

    for (let i = 0; i < mainRawPath.length; i++) {
      const p = mainRawPath[i];
      const cell = state.grid[p.idx];
      if ((cell.type === 'wall' || cell.type === 'turret') && !seenIdx.has(p.idx)) {
        seenIdx.add(p.idx);
        candidates.push({ idx: p.idx, x: p.x, y: p.y, priority: cell.type === 'turret' ? 1 : 2 });
      }
    }

    if (candidates.length === 0) return null;

    const safeField = runDijkstraField(startIdx, 8);

    let bestPlan = null;
    let bestScore = Infinity;

    for (let c = 0; c < candidates.length; c++) {
      const target = candidates[c];
      const tx = target.x + 0.5;
      const ty = target.y + 0.5;

      const rCeil = Math.ceil(enemyRange);
      for (let vy = Math.max(0, target.y - rCeil); vy <= Math.min(ROWS - 1, target.y + rCeil); vy++) {
        for (let vx = Math.max(0, target.x - rCeil); vx <= Math.min(COLS - 1, target.x + rCeil); vx++) {
          const vIdx = toIdx(vx, vy);
          const vCell = state.grid[vIdx];
          if (vCell.type !== 'empty' && !isSpecialTile(vx, vy)) continue;

          const vxCenter = vx + 0.5;
          const vyCenter = vy + 0.5;
          const distToTarget = Math.hypot(vxCenter - tx, vyCenter - ty);
          if (distToTarget > enemyRange - 0.15 || distToTarget < 0.7) continue;

          if (getTurretDpsAtPoint(vxCenter, vyCenter) > 0) continue;

          const travelCost = safeField.dist[vIdx];
          if (!Number.isFinite(travelCost)) continue;

          const rawToVantage = extractGridPath(vIdx, startIdx, safeField.next).reverse();
          if (rawToVantage.length === 0) continue;
          const smoothToVantage = smoothPathTheta(rawToVantage);
          const dmgToVantage = estimatePathIncomingDamage(smoothToVantage, state.params.enemyDps);
          if (dmgToVantage >= state.params.enemyHp * 0.4) continue;

          const score = target.priority * 100 + travelCost + dmgToVantage;
          if (score < bestScore) {
            bestScore = score;
            bestPlan = {
              targetIdx: target.idx,
              vantageIdx: vIdx,
              smoothPath: smoothToVantage
            };
          }
        }
      }
    }

    return bestPlan;
  }

  /**
   * Infrastructure Disabling Planner:
   * Evaluates destroying live Turrets (and Walls if k_infra >= 1.2) vs rushing Core,
   * weighted by k_infra.
   */
  function findInfraPlan(enemyX, enemyY, distToCore) {
    const kInfra = state.params.kInfra;
    if (kInfra <= 0.001) return null;

    const startX = Math.max(0, Math.min(COLS - 1, Math.floor(enemyX)));
    const startY = Math.max(0, Math.min(ROWS - 1, Math.floor(enemyY)));
    const startIdx = toIdx(startX, startY);

    // Collect infrastructure targets: prioritize Turrets, then Walls when k_infra is high or no turrets exist
    const targets = [];
    for (let t = 0; t < state.turrets.length; t++) {
      const turret = state.turrets[t];
      targets.push({ idx: toIdx(turret.x, turret.y), x: turret.x, y: turret.y, isTurret: true, dps: turret.dps });
    }

    if (targets.length === 0 && kInfra >= 1.0) {
      for (let i = 0; i < TOTAL_CELLS; i++) {
        if (state.grid[i].type === 'wall') {
          targets.push({ idx: i, x: i % COLS, y: (i / COLS) | 0, isTurret: false, dps: 0 });
        }
      }
    }

    if (targets.length === 0) return null;

    const fieldFromStart = runDijkstraField(startIdx, 2);
    const coreAppealBudget = (Number.isFinite(distToCore) ? distToCore : 40) * (0.4 + kInfra * 1.6);

    let best = null;
    let bestScore = Infinity;

    for (let i = 0; i < targets.length; i++) {
      const target = targets[i];
      const tx = target.x + 0.5;
      const ty = target.y + 0.5;
      const rCeil = Math.ceil(state.params.enemyRange);

      // Find best firing vantage cell within enemy_range of this infrastructure target
      let bestVantageIdx = -1;
      let bestVantageScore = Infinity;

      for (let vy = Math.max(0, target.y - rCeil); vy <= Math.min(ROWS - 1, target.y + rCeil); vy++) {
        for (let vx = Math.max(0, target.x - rCeil); vx <= Math.min(COLS - 1, target.x + rCeil); vx++) {
          const vIdx = toIdx(vx, vy);
          const vInfo = state.cellCosts[vIdx];
          if (vInfo.impassable || vInfo.isObstacle) continue;

          const d = Math.hypot((vx + 0.5) - tx, (vy + 0.5) - ty);
          if (d > state.params.enemyRange - 0.15 || d < 0.7) continue;

          const travel = fieldFromStart.dist[vIdx];
          if (!Number.isFinite(travel)) continue;

          const dpsAtV = getTurretDpsAtPoint(vx + 0.5, vy + 0.5);
          const vScore = travel + dpsAtV * 2.5;
          if (vScore < bestVantageScore) {
            bestVantageScore = vScore;
            bestVantageIdx = vIdx;
          }
        }
      }

      if (bestVantageIdx === -1) continue;

      const raw = extractGridPath(bestVantageIdx, startIdx, fieldFromStart.next).reverse();
      if (raw.length === 0) continue;
      const smooth = smoothPathTheta(raw);
      const travelCost = fieldFromStart.dist[bestVantageIdx];

      // Compare travel cost against k_infra-weighted Core appeal
      if (travelCost > coreAppealBudget) continue;

      const priorityBonus = target.isTurret ? target.dps * kInfra * 0.2 : 0;
      const score = travelCost - priorityBonus;
      if (score < bestScore) {
        bestScore = score;
        best = {
          targetIdx: target.idx,
          vantageIdx: bestVantageIdx,
          smoothPath: smooth,
          isOutrange: getTurretDpsAtPoint((bestVantageIdx % COLS) + 0.5, ((bestVantageIdx / COLS) | 0) + 0.5) === 0,
          incomingDamage: estimatePathIncomingDamage(smooth, state.params.enemyDps)
        };
      }
    }

    return best;
  }

  /**
   * Relocates STAGING enemies to the safest reachable zone on the map
   * (especially if Spawn itself is covered by turret fire!), spreading across tiles at <= 9 per tile.
   */
  function findStagingPlan(enemyId, enemyX, enemyY, mainRawPath) {
    const startX = Math.max(0, Math.min(COLS - 1, Math.floor(enemyX)));
    const startY = Math.max(0, Math.min(ROWS - 1, Math.floor(enemyY)));
    const startIdx = toIdx(startX, startY);

    // Determine killbox danger boundary along mainRawPath
    let anchorIdx = mainRawPath.length > 0 ? mainRawPath[0].idx : startIdx;
    for (let i = 0; i < mainRawPath.length; i++) {
      const info = state.cellCosts[mainRawPath[i].idx];
      if (info.turretDanger > 0 || info.isObstacle) {
        anchorIdx = mainRawPath[Math.max(0, i - 1)].idx;
        break;
      }
    }
    const anchorX = anchorIdx % COLS;
    const anchorY = (anchorIdx / COLS) | 0;

    // Count how many other STAGING enemies are already assigned to each tile so we respect 9/tile
    const stagingAssignedCounts = new Int32Array(TOTAL_CELLS);
    for (let i = 0; i < state.sim.enemies.length; i++) {
      const other = state.sim.enemies[i];
      if (other.id !== enemyId && other.aiState === 'STAGING' && other.stagingIdx >= 0) {
        stagingAssignedCounts[other.stagingIdx]++;
      }
    }

    const safeField = runDijkstraField(startIdx, 12);

    let bestIdx = startIdx;
    let bestScore = Infinity;

    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const cIdx = toIdx(x, y);
        const info = state.cellCosts[cIdx];
        if (info.impassable || info.isObstacle) continue;

        const travel = safeField.dist[cIdx];
        if (!Number.isFinite(travel)) continue;

        // Enforce max 9 enemies per staging tile
        if (stagingAssignedCounts[cIdx] >= SLOTS_PER_TILE) continue;

        const dps = getTurretDpsAtPoint(x + 0.5, y + 0.5);
        const distToAnchor = Math.hypot(x - anchorX, y - anchorY);

        // Heavily prioritize zero-danger tiles (10000 penalty per DPS) so endangered Spawn is evacuated
        const score = dps * 10000 + distToAnchor * 2.5 + travel * 0.4 + stagingAssignedCounts[cIdx] * 0.6;
        if (score < bestScore) {
          bestScore = score;
          bestIdx = cIdx;
        }
      }
    }

    const raw = extractGridPath(bestIdx, startIdx, safeField.next).reverse();
    const smooth = raw.length > 0
      ? smoothPathTheta(raw)
      : [{ x: (bestIdx % COLS) + 0.5, y: ((bestIdx / COLS) | 0) + 0.5, cellIdx: bestIdx }];

    return {
      anchorIdx,
      stagingIdx: bestIdx,
      smoothPath: smooth
    };
  }

  function findFirstObstacleOnPath(gridPath) {
    for (let i = 0; i < gridPath.length; i++) {
      const cell = state.grid[gridPath[i].idx];
      if (cell.type === 'wall' || cell.type === 'turret') {
        return gridPath[i].idx;
      }
    }
    return -1;
  }

  function isAliveObstacle(idx) {
    if (idx < 0 || idx >= TOTAL_CELLS) return false;
    const c = state.grid[idx];
    return c.type === 'wall' || c.type === 'turret';
  }

  function assignEnemyPlan(enemy) {
    enemy.needsPlan = false;

    const ex = Math.max(0, Math.min(COLS - 1, Math.floor(enemy.x)));
    const ey = Math.max(0, Math.min(ROWS - 1, Math.floor(enemy.y)));
    const currIdx = toIdx(ex, ey);
    const coreIdx = toIdx(state.core.x, state.core.y);

    if (!Number.isFinite(state.distToCore[currIdx])) {
      const stagePlan = findStagingPlan(enemy.id, enemy.x, enemy.y, []);
      enemy.aiState = 'STAGING';
      enemy.activePath = stagePlan.smoothPath;
      enemy.waypointIdx = stagePlan.smoothPath.length > 1 ? 1 : 0;
      enemy.stagingIdx = stagePlan.stagingIdx;
      return;
    }

    const rawToCore = extractGridPath(currIdx, coreIdx, state.nextHop);
    const smoothToCore = smoothPathTheta(rawToCore);
    const incomingToCore = estimatePathIncomingDamage(smoothToCore, state.params.enemyDps);

    // 1. Committed squad push continues focusing the shared target/breach
    if (enemy.squadCommitted) {
      enemy.aiState = 'RUSH';
      if (state.sim.infraDisabling && state.params.kInfra > 0) {
        const infraPlan = findInfraPlan(enemy.x, enemy.y, state.distToCore[currIdx]);
        if (infraPlan) {
          enemy.activePath = infraPlan.smoothPath;
          enemy.waypointIdx = infraPlan.smoothPath.length > 1 ? 1 : 0;
          enemy.focusTargetIdx = infraPlan.targetIdx;
          return;
        }
      }
      enemy.activePath = smoothToCore;
      enemy.waypointIdx = smoothToCore.length > 1 ? 1 : 0;
      if (enemy.focusTargetIdx === -1 || !isAliveObstacle(enemy.focusTargetIdx)) {
        enemy.focusTargetIdx = findFirstObstacleOnPath(rawToCore);
      }
      return;
    }

    // 2. Infrastructure Disabling Mode (weighted by k_infra)
    if (state.sim.infraDisabling && state.params.kInfra > 0) {
      const infraPlan = findInfraPlan(enemy.x, enemy.y, state.distToCore[currIdx]);
      if (infraPlan) {
        if (infraPlan.isOutrange && infraPlan.incomingDamage < enemy.hp) {
          enemy.aiState = 'OUTRANGE';
          enemy.activePath = infraPlan.smoothPath;
          enemy.waypointIdx = infraPlan.smoothPath.length > 1 ? 1 : 0;
          enemy.focusTargetIdx = infraPlan.targetIdx;
          enemy.vantageIdx = infraPlan.vantageIdx;
          return;
        }
        if (infraPlan.incomingDamage < enemy.hp) {
          enemy.aiState = 'INFRA';
          enemy.activePath = infraPlan.smoothPath;
          enemy.waypointIdx = infraPlan.smoothPath.length > 1 ? 1 : 0;
          enemy.focusTargetIdx = infraPlan.targetIdx;
          return;
        }
        // Infra target is guarded by lethal killbox -> check outrange or stage
        const outrangePlan = findOutrangePlan(enemy.x, enemy.y, rawToCore, infraPlan.targetIdx);
        if (outrangePlan) {
          enemy.aiState = 'OUTRANGE';
          enemy.activePath = outrangePlan.smoothPath;
          enemy.waypointIdx = outrangePlan.smoothPath.length > 1 ? 1 : 0;
          enemy.focusTargetIdx = outrangePlan.targetIdx;
          enemy.vantageIdx = outrangePlan.vantageIdx;
          return;
        }

        const stagePlan = findStagingPlan(enemy.id, enemy.x, enemy.y, rawToCore);
        enemy.aiState = 'STAGING';
        enemy.activePath = stagePlan.smoothPath;
        enemy.waypointIdx = stagePlan.smoothPath.length > 1 ? 1 : 0;
        enemy.stagingIdx = stagePlan.stagingIdx;
        enemy.focusTargetIdx = infraPlan.targetIdx;
        return;
      }
    }

    // 3. Mode A — Survivable Core Rush
    if (incomingToCore < enemy.hp) {
      enemy.aiState = 'RUSH';
      enemy.activePath = smoothToCore;
      enemy.waypointIdx = smoothToCore.length > 1 ? 1 : 0;
      enemy.focusTargetIdx = findFirstObstacleOnPath(rawToCore);
      return;
    }

    // 4. Mode B.1 — Lethal Killbox: Outrange Close Turrets / exposed structures
    const outrangePlan = findOutrangePlan(enemy.x, enemy.y, rawToCore);
    if (outrangePlan) {
      enemy.aiState = 'OUTRANGE';
      enemy.activePath = outrangePlan.smoothPath;
      enemy.waypointIdx = outrangePlan.smoothPath.length > 1 ? 1 : 0;
      enemy.focusTargetIdx = outrangePlan.targetIdx;
      enemy.vantageIdx = outrangePlan.vantageIdx;
      return;
    }

    // 5. Mode B.2 — Lethal Killbox: Move to safest staging zone outside turret range & wait for squad
    const stagePlan = findStagingPlan(enemy.id, enemy.x, enemy.y, rawToCore);
    enemy.aiState = 'STAGING';
    enemy.activePath = stagePlan.smoothPath;
    enemy.waypointIdx = stagePlan.smoothPath.length > 1 ? 1 : 0;
    enemy.stagingIdx = stagePlan.stagingIdx;
    enemy.focusTargetIdx = findFirstObstacleOnPath(rawToCore);
  }

  function spawnEnemy() {
    const id = state.sim.nextEnemyId;
    const spawnIdx = toIdx(state.spawn.x, state.spawn.y);

    // Enforce 9-per-tile limit at Spawn (spill into adjacent open passable tiles if spawn already has 9)
    let chosenTile = -1;
    let chosenSlot = -1;

    chosenSlot = claimSlotInTile(spawnIdx, id, 4);
    if (chosenSlot !== -1) {
      chosenTile = spawnIdx;
    } else {
      for (let d = 0; d < ALL_DIRS.length; d++) {
        const nx = state.spawn.x + ALL_DIRS[d].dx;
        const ny = state.spawn.y + ALL_DIRS[d].dy;
        if (!inBounds(nx, ny)) continue;
        const nIdx = toIdx(nx, ny);
        const info = state.cellCosts[nIdx];
        if (info.impassable || info.isObstacle) continue;
        const s = claimSlotInTile(nIdx, id, 4);
        if (s !== -1) {
          chosenTile = nIdx;
          chosenSlot = s;
          break;
        }
      }
    }

    if (chosenTile === -1) return; // Spawn area saturated (all nearby tiles at 9/9 capacity)

    state.sim.nextEnemyId++;
    const tx = chosenTile % COLS;
    const ty = (chosenTile / COLS) | 0;
    const { ox, oy } = getSlotOffsets(chosenSlot);

    const maxHp = state.params.enemyHp;
    const enemy = {
      id,
      tileIdx: chosenTile,
      slotIdx: chosenSlot,
      x: tx + ox,
      y: ty + oy,
      hp: maxHp,
      maxHp,
      aiState: 'RUSH', // 'RUSH' | 'OUTRANGE' | 'STAGING' | 'INFRA'
      squadCommitted: false,
      activePath: [],
      waypointIdx: 0,
      focusTargetIdx: -1,
      vantageIdx: -1,
      stagingIdx: -1,
      attackingIdx: -1,
      hitFlash: 0,
      needsPlan: true
    };
    assignEnemyPlan(enemy);
    state.sim.enemies.push(enemy);
    updateTelemetry();
  }

  function spawnParticles(gx, gy, color, count = 8) {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.5;
      const speed = 1.2 + Math.random() * 2.5;
      state.sim.particles.push({
        x: gx,
        y: gy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0.35 + Math.random() * 0.25,
        maxLife: 0.6,
        color
      });
    }
  }

  /**
   * Moves an enemy smoothly along its any-angle path while enforcing:
   * - 3x3 sub-slot offsets inside tiles (no stacking)
   * - Maximum of 9 enemies per tile
   */
  function moveEnemyWithSlots(enemy, dt, holdInCurrentTile = false) {
    if (enemy.tileIdx === -1 || enemy.slotIdx === -1) {
      const gx = Math.max(0, Math.min(COLS - 1, Math.floor(enemy.x)));
      const gy = Math.max(0, Math.min(ROWS - 1, Math.floor(enemy.y)));
      const fallbackIdx = toIdx(gx, gy);
      const s = claimSlotInTile(fallbackIdx, enemy.id, 4);
      if (s !== -1) {
        enemy.tileIdx = fallbackIdx;
        enemy.slotIdx = s;
      }
    }

    const { ox, oy } = getSlotOffsets(Math.max(0, enemy.slotIdx));
    const curTileX = enemy.tileIdx % COLS;
    const curTileY = (enemy.tileIdx / COLS) | 0;

    if (holdInCurrentTile || !enemy.activePath || enemy.activePath.length === 0 || enemy.waypointIdx >= enemy.activePath.length) {
      // Settle cleanly onto assigned 3x3 slot center inside current tile
      const targetX = curTileX + ox;
      const targetY = curTileY + oy;
      const dx = targetX - enemy.x;
      const dy = targetY - enemy.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.005) {
        const step = Math.min(d, ENEMY_SPEED * dt);
        enemy.x += (dx / d) * step;
        enemy.y += (dy / d) * step;
      }
      return true;
    }

    let remaining = ENEMY_SPEED * dt;
    while (remaining > 0 && enemy.waypointIdx < enemy.activePath.length) {
      const wp = enemy.activePath[enemy.waypointIdx];
      const wpTileX = Math.floor(wp.x);
      const wpTileY = Math.floor(wp.y);
      const laneTargetX = wpTileX + ox;
      const laneTargetY = wpTileY + oy;

      const dx = laneTargetX - enemy.x;
      const dy = laneTargetY - enemy.y;
      const dist = Math.hypot(dx, dy);

      if (dist <= 0.04) {
        enemy.waypointIdx++;
        continue;
      }

      const step = Math.min(dist, remaining);
      const nx = enemy.x + (dx / dist) * step;
      const ny = enemy.y + (dy / dist) * step;

      const nextGx = Math.max(0, Math.min(COLS - 1, Math.floor(nx)));
      const nextGy = Math.max(0, Math.min(ROWS - 1, Math.floor(ny)));
      const nextTileIdx = toIdx(nextGx, nextGy);

      if (nextTileIdx !== enemy.tileIdx) {
        // Do not step into an uncrossable Void or intact obstacle tile
        const nextCell = state.grid[nextTileIdx];
        if (nextCell.type === 'void' || nextCell.type === 'wall' || nextCell.type === 'turret') {
          break;
        }

        // Enforce max 9 enemies per tile before crossing boundary
        const newSlot = claimSlotInTile(nextTileIdx, enemy.id, enemy.slotIdx);
        if (newSlot === -1) {
          // Next tile is full (9/9) -> settle into own slot in current tile and wait
          const holdX = curTileX + ox;
          const holdY = curTileY + oy;
          const hdx = holdX - enemy.x;
          const hdy = holdY - enemy.y;
          const hd = Math.hypot(hdx, hdy);
          if (hd > 0.005) {
            const hStep = Math.min(hd, remaining);
            enemy.x += (hdx / hd) * hStep;
            enemy.y += (hdy / hd) * hStep;
          }
          break;
        }

        releaseEnemySlot(enemy);
        enemy.tileIdx = nextTileIdx;
        enemy.slotIdx = newSlot;
      }

      enemy.x = nx;
      enemy.y = ny;
      remaining -= step;
    }

    return enemy.waypointIdx >= enemy.activePath.length;
  }

  /**
   * Selects a hostile structure within enemy_range to shoot (even while moving!).
   */
  function selectTargetToShootWhileMoving(enemy) {
    const range = state.params.enemyRange;
    const kInfra = state.params.kInfra;
    const infraOn = state.sim.infraDisabling;

    // 1. Focus target if alive & in range
    if (isAliveObstacle(enemy.focusTargetIdx)) {
      const tx = (enemy.focusTargetIdx % COLS) + 0.5;
      const ty = ((enemy.focusTargetIdx / COLS) | 0) + 0.5;
      if (Math.hypot(enemy.x - tx, enemy.y - ty) <= range) {
        return enemy.focusTargetIdx;
      }
    }

    // 2. Blocking obstacle directly on active path within range
    if (enemy.activePath && enemy.waypointIdx < enemy.activePath.length) {
      for (let w = enemy.waypointIdx; w < enemy.activePath.length; w++) {
        const wp = enemy.activePath[w];
        if (isAliveObstacle(wp.cellIdx)) {
          if (Math.hypot(enemy.x - wp.x, enemy.y - wp.y) <= range) {
            return wp.cellIdx;
          }
          break;
        }
      }
    }

    // 3. Opportunistic shoot-while-moving at nearby Turrets/Walls in range (scaled by k_infra / Infra Disabling)
    if (!infraOn && kInfra <= 0.001) return -1;

    let bestIdx = -1;
    let bestScore = -Infinity;

    const ex = Math.floor(enemy.x);
    const ey = Math.floor(enemy.y);
    const rCeil = Math.ceil(range);

    for (let y = Math.max(0, ey - rCeil); y <= Math.min(ROWS - 1, ey + rCeil); y++) {
      for (let x = Math.max(0, ex - rCeil); x <= Math.min(COLS - 1, ex + rCeil); x++) {
        const idx = toIdx(x, y);
        const cell = state.grid[idx];
        if (cell.type !== 'turret' && cell.type !== 'wall') continue;

        const d = Math.hypot(enemy.x - (x + 0.5), enemy.y - (y + 0.5));
        if (d > range) continue;

        // Prioritize Turrets over Walls according to k_infra
        const score = cell.type === 'turret'
          ? (100 + cell.turret.dps * kInfra - d)
          : (10 * kInfra - d);
        if (score > bestScore) {
          bestScore = score;
          bestIdx = idx;
        }
      }
    }

    return bestIdx;
  }

  function damageObstacle(targetIdx, damage, attacker) {
    const cell = state.grid[targetIdx];
    const tx = (targetIdx % COLS) + 0.5;
    const ty = ((targetIdx / COLS) | 0) + 0.5;

    state.sim.enemyBeams.push({
      x1: attacker.x,
      y1: attacker.y,
      x2: tx,
      y2: ty,
      color: attacker.aiState === 'OUTRANGE'
        ? '#34d399'
        : attacker.aiState === 'INFRA'
          ? '#c084fc'
          : '#22d3ee',
      life: 0.07
    });

    if (cell.type === 'wall') {
      cell.hp -= damage;
      cell.hitFlash = 0.4;
      if (cell.hp <= 0) {
        spawnParticles(tx, ty, '#94a3b8', 12);
        state.grid[targetIdx] = createEmptyCell();
        return true;
      }
    } else if (cell.type === 'turret') {
      cell.turret.hp -= damage;
      cell.turret.hitFlash = 0.4;
      if (cell.turret.hp <= 0) {
        spawnParticles(tx, ty, cell.turret.color, 16);
        state.grid[targetIdx] = createEmptyCell();
        rebuildTurretCache();
        return true;
      }
    }
    return false;
  }

  function updateSimulation(dt) {
    if (state.sim.corePulse > 0) {
      state.sim.corePulse = Math.max(0, state.sim.corePulse - dt * 2.5);
    }

    for (let i = 0; i < TOTAL_CELLS; i++) {
      const cell = state.grid[i];
      if (cell.hitFlash > 0) cell.hitFlash = Math.max(0, cell.hitFlash - dt * 5);
      if (cell.turret && cell.turret.hitFlash > 0) {
        cell.turret.hitFlash = Math.max(0, cell.turret.hitFlash - dt * 5);
      }
    }

    for (let i = state.sim.turretBeams.length - 1; i >= 0; i--) {
      state.sim.turretBeams[i].life -= dt;
      if (state.sim.turretBeams[i].life <= 0) state.sim.turretBeams.splice(i, 1);
    }

    for (let i = state.sim.enemyBeams.length - 1; i >= 0; i--) {
      state.sim.enemyBeams[i].life -= dt;
      if (state.sim.enemyBeams[i].life <= 0) state.sim.enemyBeams.splice(i, 1);
    }

    for (let i = state.sim.particles.length - 1; i >= 0; i--) {
      const p = state.sim.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) state.sim.particles.splice(i, 1);
    }

    if (state.sim.paused) return;

    if (state.sim.waveActive) {
      state.sim.waveTimer -= dt;
      if (state.sim.waveTimer <= 0) {
        spawnEnemy();
        state.sim.waveTimer = state.sim.waveInterval;
      }
    }

    const coreIdx = toIdx(state.core.x, state.core.y);
    const coreCenterX = state.core.x + 0.5;
    const coreCenterY = state.core.y + 0.5;
    let structureDestroyed = false;

    // 1. Re-plan enemies needing update
    for (let i = 0; i < state.sim.enemies.length; i++) {
      if (state.sim.enemies[i].needsPlan) {
        assignEnemyPlan(state.sim.enemies[i]);
      }
    }

    // 2. Check Coordinated Squad Push trigger for STAGING enemies
    const readyStagers = [];
    for (let i = 0; i < state.sim.enemies.length; i++) {
      const enemy = state.sim.enemies[i];
      if (enemy.aiState === 'STAGING' && enemy.stagingIdx !== -1) {
        const sx = (enemy.stagingIdx % COLS) + 0.5;
        const sy = ((enemy.stagingIdx / COLS) | 0) + 0.5;
        if (Math.hypot(enemy.x - sx, enemy.y - sy) <= 1.25) {
          readyStagers.push(enemy);
        }
      }
    }

    if (readyStagers.length >= state.params.squadRushSize) {
      const sharedTarget = findFirstObstacleOnPath(state.rawGridPath);
      for (let i = 0; i < readyStagers.length; i++) {
        const e = readyStagers[i];
        e.squadCommitted = true;
        e.focusTargetIdx = sharedTarget;
        e.aiState = 'RUSH';
        assignEnemyPlan(e);
        if (sharedTarget !== -1 && isAliveObstacle(sharedTarget)) {
          e.focusTargetIdx = sharedTarget;
        }
      }
    }

    // 3. Update every enemy: move (with 3x3 slot occupancy) AND shoot while moving
    for (let i = state.sim.enemies.length - 1; i >= 0; i--) {
      const enemy = state.sim.enemies[i];
      enemy.hitFlash = Math.max(0, enemy.hitFlash - dt * 5);
      enemy.attackingIdx = -1;

      const gx = Math.max(0, Math.min(COLS - 1, Math.floor(enemy.x)));
      const gy = Math.max(0, Math.min(ROWS - 1, Math.floor(enemy.y)));
      const currIdx = toIdx(gx, gy);

      // Core arrival check (when not prioritizing infrastructure disabling over Core)
      const distCore = Math.hypot(enemy.x - coreCenterX, enemy.y - coreCenterY);
      if (currIdx === coreIdx && enemy.aiState !== 'INFRA' && enemy.aiState !== 'OUTRANGE') {
        if (distCore < 0.28) {
          state.sim.reached++;
          state.sim.corePulse = 1;
          spawnParticles(enemy.x, enemy.y, '#60a5fa', 10);
          releaseEnemySlot(enemy);
          state.sim.enemies.splice(i, 1);
          continue;
        }
        const step = Math.min(distCore, ENEMY_SPEED * dt);
        enemy.x += ((coreCenterX - enemy.x) / distCore) * step;
        enemy.y += ((coreCenterY - enemy.y) / distCore) * step;
        continue;
      }

      // Shoot while moving (works in RUSH, INFRA, OUTRANGE, and STAGING!)
      const shootIdx = selectTargetToShootWhileMoving(enemy);
      if (shootIdx !== -1) {
        enemy.attackingIdx = shootIdx;
        if (damageObstacle(shootIdx, state.params.enemyDps * dt, enemy)) {
          structureDestroyed = true;
        }
      }

      // Movement logic by AI state
      if (enemy.aiState === 'OUTRANGE') {
        if (!isAliveObstacle(enemy.focusTargetIdx)) {
          enemy.needsPlan = true;
          continue;
        }
        moveEnemyWithSlots(enemy, dt, false);
      } else if (enemy.aiState === 'STAGING') {
        moveEnemyWithSlots(enemy, dt, false);
      } else if (enemy.aiState === 'INFRA') {
        if (!isAliveObstacle(enemy.focusTargetIdx)) {
          enemy.needsPlan = true;
          continue;
        }
        const tx = (enemy.focusTargetIdx % COLS) + 0.5;
        const ty = ((enemy.focusTargetIdx / COLS) | 0) + 0.5;
        const holdInRange = Math.hypot(enemy.x - tx, enemy.y - ty) <= state.params.enemyRange - 0.35;
        moveEnemyWithSlots(enemy, dt, holdInRange);
      } else {
        // RUSH: keep moving along path (even while shooting!) until right before an intact blocking obstacle
        const arrived = moveEnemyWithSlots(enemy, dt, false);
        if (arrived && currIdx !== coreIdx && shootIdx === -1) {
          enemy.needsPlan = true;
        }
      }
    }

    if (structureDestroyed) {
      recomputeDijkstra();
    }

    // 4. Turrets fire at enemies within turret.radius
    for (let t = 0; t < state.turrets.length; t++) {
      const turret = state.turrets[t];
      turret.cooldownFlash = Math.max(0, turret.cooldownFlash - dt * 6);

      const tx = turret.x + 0.5;
      const ty = turret.y + 0.5;
      let bestEnemy = null;
      let bestDistCore = Infinity;

      for (let e = 0; e < state.sim.enemies.length; e++) {
        const enemy = state.sim.enemies[e];
        const d = Math.hypot(enemy.x - tx, enemy.y - ty);
        if (d <= turret.radius) {
          const ex = Math.max(0, Math.min(COLS - 1, Math.floor(enemy.x)));
          const ey = Math.max(0, Math.min(ROWS - 1, Math.floor(enemy.y)));
          const dCore = state.distToCore[toIdx(ex, ey)];
          if (dCore < bestDistCore) {
            bestDistCore = dCore;
            bestEnemy = enemy;
          }
        }
      }

      if (bestEnemy) {
        turret.angle = Math.atan2(bestEnemy.y - ty, bestEnemy.x - tx);
        bestEnemy.hp -= turret.dps * dt;
        bestEnemy.hitFlash = 0.4;
        turret.cooldownFlash = 1;

        state.sim.turretBeams.push({
          x1: tx,
          y1: ty,
          x2: bestEnemy.x,
          y2: bestEnemy.y,
          color: turret.color,
          life: 0.06
        });

        if (bestEnemy.hp <= 0) {
          const idx = state.sim.enemies.indexOf(bestEnemy);
          if (idx !== -1) {
            spawnParticles(bestEnemy.x, bestEnemy.y, turret.color, 12);
            releaseEnemySlot(bestEnemy);
            state.sim.enemies.splice(idx, 1);
            state.sim.killed++;
          }
        }
      }
    }

    updateTelemetry();
  }

  function getHeatmapColor(enterPenalty) {
    if (enterPenalty <= 0.001) {
      return 'rgba(16, 185, 129, 0.07)';
    }
    const norm = Math.min(1, Math.log1p(enterPenalty) / Math.log1p(Math.max(40, state.maxExtraCost)));

    let r, g, b, a;
    if (norm < 0.35) {
      const t = norm / 0.35;
      r = Math.round(16 + t * (245 - 16));
      g = Math.round(185 + t * (158 - 185));
      b = Math.round(129 + t * (11 - 129));
      a = 0.14 + t * 0.22;
    } else if (norm < 0.7) {
      const t = (norm - 0.35) / 0.35;
      r = Math.round(245 + t * (239 - 245));
      g = Math.round(158 + t * (68 - 158));
      b = Math.round(11 + t * (68 - 11));
      a = 0.36 + t * 0.22;
    } else {
      const t = (norm - 0.7) / 0.3;
      r = Math.round(239 + t * (217 - 239));
      g = Math.round(68 + t * (70 - 68));
      b = Math.round(68 + t * (239 - 68));
      a = 0.58 + t * 0.2;
    }
    return `rgba(${r}, ${g}, ${b}, ${a.toFixed(3)})`;
  }

  function renderHpBar(cx, topY, width, ratio, height = 4) {
    const clamped = Math.max(0, Math.min(1, ratio));
    ctx.fillStyle = 'rgba(2, 6, 23, 0.88)';
    ctx.fillRect(cx - width / 2, topY, width, height);
    ctx.fillStyle = clamped > 0.5 ? '#22c55e' : clamped > 0.25 ? '#f59e0b' : '#ef4444';
    ctx.fillRect(cx - width / 2, topY, width * clamped, height);
  }

  function render(nowMs) {
    const W = COLS * TILE_SIZE;
    const H = ROWS * TILE_SIZE;

    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#080c13';
    ctx.fillRect(0, 0, W, H);

    // 1. Heatmap, Void, Walls
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const idx = toIdx(x, y);
        const cell = state.grid[idx];
        const info = state.cellCosts[idx];
        const px = x * TILE_SIZE;
        const py = y * TILE_SIZE;

        if (state.overlays.heatmap && !info.impassable) {
          ctx.fillStyle = getHeatmapColor(info.enterPenalty);
          ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
        }

        if (cell.type === 'void') {
          ctx.fillStyle = '#030508';
          ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
          ctx.strokeStyle = 'rgba(71, 85, 105, 0.35)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(px + 4, py + 4);
          ctx.lineTo(px + TILE_SIZE - 4, py + TILE_SIZE - 4);
          ctx.moveTo(px + TILE_SIZE - 4, py + 4);
          ctx.lineTo(px + 4, py + TILE_SIZE - 4);
          ctx.stroke();
        }

        if (cell.type === 'wall') {
          const pad = 2;
          ctx.fillStyle = cell.hitFlash > 0 ? '#cbd5e1' : '#475569';
          ctx.fillRect(px + pad, py + pad, TILE_SIZE - pad * 2, TILE_SIZE - pad * 2);

          ctx.strokeStyle = info.turretDanger > 0 ? '#f87171' : '#94a3b8';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(px + pad + 0.5, py + pad + 0.5, TILE_SIZE - pad * 2 - 1, TILE_SIZE - pad * 2 - 1);

          if (state.overlays.hpBars) {
            renderHpBar(px + TILE_SIZE / 2, py + TILE_SIZE - 8, TILE_SIZE - 8, cell.hp / cell.maxHp);
          }
        }
      }
    }

    // 2. Grid lines
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.1)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= COLS; x++) {
      const px = x * TILE_SIZE + 0.5;
      ctx.moveTo(px, 0);
      ctx.lineTo(px, H);
    }
    for (let y = 0; y <= ROWS; y++) {
      const py = y * TILE_SIZE + 0.5;
      ctx.moveTo(0, py);
      ctx.lineTo(W, py);
    }
    ctx.stroke();

    // 3. Flow field vectors
    if (state.overlays.flow) {
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.42)';
      ctx.lineWidth = 1.1;
      for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < COLS; x++) {
          const next = state.nextHop[toIdx(x, y)];
          if (next === -1) continue;
          const nx = next % COLS;
          const ny = (next / COLS) | 0;
          const cx = (x + 0.5) * TILE_SIZE;
          const cy = (y + 0.5) * TILE_SIZE;
          const ang = Math.atan2(ny - y, nx - x);
          const len = 7;
          ctx.beginPath();
          ctx.moveTo(cx - Math.cos(ang) * 4, cy - Math.sin(ang) * 4);
          ctx.lineTo(cx + Math.cos(ang) * len, cy + Math.sin(ang) * len);
          ctx.lineTo(cx + Math.cos(ang - 2.4) * 3.5, cy + Math.sin(ang - 2.4) * 3.5);
          ctx.moveTo(cx + Math.cos(ang) * len, cy + Math.sin(ang) * len);
          ctx.lineTo(cx + Math.cos(ang + 2.4) * 3.5, cy + Math.sin(ang + 2.4) * 3.5);
          ctx.stroke();
        }
      }
    }

    // 4. Turret range circles
    if (state.overlays.turretRanges) {
      for (let t = 0; t < state.turrets.length; t++) {
        const turret = state.turrets[t];
        const cx = (turret.x + 0.5) * TILE_SIZE;
        const cy = (turret.y + 0.5) * TILE_SIZE;
        const rPx = turret.radius * TILE_SIZE;

        ctx.beginPath();
        ctx.arc(cx, cy, rPx, 0, Math.PI * 2);
        ctx.fillStyle = turret.ringFill;
        ctx.fill();
        ctx.strokeStyle = turret.ringStroke;
        ctx.lineWidth = 1.25;
        ctx.setLineDash([5, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // 5. Spawn & Core tiles
    drawEndpointTile(state.spawn.x, state.spawn.y, '#ef4444', 'SPAWN', 0);
    drawEndpointTile(state.core.x, state.core.y, '#3b82f6', 'CORE', state.sim.corePulse);

    // 6. Any-Angle Smoothed Path Line (Theta* LOS)
    if (state.overlays.path && state.smoothPath.length > 1) {
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i < state.smoothPath.length; i++) {
        const pt = state.smoothPath[i];
        const px = pt.x * TILE_SIZE;
        const py = pt.y * TILE_SIZE;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.strokeStyle = state.sim.infraDisabling ? 'rgba(192, 132, 252, 0.28)' : 'rgba(34, 211, 238, 0.26)';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();

      ctx.strokeStyle = state.sim.infraDisabling ? '#c084fc' : '#22d3ee';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([10, 6]);
      ctx.lineDashOffset = -(nowMs * 0.03);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = '#cffafe';
      for (let i = 1; i < state.smoothPath.length - 1; i++) {
        const pt = state.smoothPath[i];
        ctx.beginPath();
        ctx.arc(pt.x * TILE_SIZE, pt.y * TILE_SIZE, 3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 7. Turrets
    for (let t = 0; t < state.turrets.length; t++) {
      const turret = state.turrets[t];
      const cx = (turret.x + 0.5) * TILE_SIZE;
      const cy = (turret.y + 0.5) * TILE_SIZE;

      ctx.fillStyle = turret.hitFlash > 0 ? '#e2e8f0' : '#1e293b';
      ctx.strokeStyle = turret.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, TILE_SIZE * 0.36, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(turret.angle);
      ctx.fillStyle = turret.cooldownFlash > 0.3 ? '#fef08a' : turret.color;
      if (turret.key === 'close') {
        ctx.fillRect(0, -4.5, TILE_SIZE * 0.34, 3);
        ctx.fillRect(0, 1.5, TILE_SIZE * 0.34, 3);
      } else if (turret.key === 'long') {
        ctx.fillRect(0, -2, TILE_SIZE * 0.48, 4);
      } else {
        ctx.fillRect(0, -3, TILE_SIZE * 0.4, 6);
      }
      ctx.beginPath();
      ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      if (state.overlays.hpBars) {
        renderHpBar(cx, (turret.y + 1) * TILE_SIZE - 6, TILE_SIZE - 8, turret.hp / turret.maxHp);
      }
    }

    // 8. Beams
    for (let i = 0; i < state.sim.turretBeams.length; i++) {
      const b = state.sim.turretBeams[i];
      ctx.strokeStyle = b.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(b.x1 * TILE_SIZE, b.y1 * TILE_SIZE);
      ctx.lineTo(b.x2 * TILE_SIZE, b.y2 * TILE_SIZE);
      ctx.stroke();
    }

    for (let i = 0; i < state.sim.enemyBeams.length; i++) {
      const b = state.sim.enemyBeams[i];
      ctx.strokeStyle = b.color;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(b.x1 * TILE_SIZE, b.y1 * TILE_SIZE);
      ctx.lineTo(b.x2 * TILE_SIZE, b.y2 * TILE_SIZE);
      ctx.stroke();
    }

    // 9. Enemies (sized cleanly for 3x3 sub-slots per tile)
    for (let i = 0; i < state.sim.enemies.length; i++) {
      const e = state.sim.enemies[i];
      const px = e.x * TILE_SIZE;
      const py = e.y * TILE_SIZE;
      const radius = TILE_SIZE * 0.135; // ~4.3px -> 9 fit in 3x3 inside 32x32 tile

      if (state.overlays.enemyRanges) {
        ctx.beginPath();
        ctx.arc(px, py, state.params.enemyRange * TILE_SIZE, 0, Math.PI * 2);
        ctx.strokeStyle = e.aiState === 'OUTRANGE'
          ? 'rgba(52, 211, 153, 0.32)'
          : e.aiState === 'STAGING'
            ? 'rgba(56, 189, 248, 0.22)'
            : e.aiState === 'INFRA'
              ? 'rgba(192, 132, 252, 0.28)'
              : 'rgba(251, 113, 133, 0.18)';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      if (state.overlays.path && (e.aiState === 'OUTRANGE' || e.aiState === 'STAGING' || e.aiState === 'INFRA') && e.activePath.length > 1) {
        ctx.beginPath();
        ctx.moveTo(px, py);
        for (let w = e.waypointIdx; w < e.activePath.length; w++) {
          ctx.lineTo(e.activePath[w].x * TILE_SIZE, e.activePath[w].y * TILE_SIZE);
        }
        ctx.strokeStyle = e.aiState === 'OUTRANGE'
          ? 'rgba(52, 211, 153, 0.36)'
          : e.aiState === 'INFRA'
            ? 'rgba(192, 132, 252, 0.36)'
            : 'rgba(56, 189, 248, 0.32)';
        ctx.lineWidth = 1.25;
        ctx.setLineDash([4, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      const bodyColor = e.hitFlash > 0
        ? '#ffffff'
        : e.aiState === 'OUTRANGE'
          ? '#34d399'
          : e.aiState === 'STAGING'
            ? '#38bdf8'
            : e.aiState === 'INFRA'
              ? '#c084fc'
              : '#fb7185';

      ctx.fillStyle = bodyColor;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(px, py, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (state.overlays.hpBars) {
        renderHpBar(px, py - radius - 4.5, 10, e.hp / e.maxHp, 2.5);
      }

      if (state.overlays.stateLabels) {
        const label = e.aiState;
        ctx.font = 'bold 6.5px ui-monospace, Consolas, monospace';
        const textW = ctx.measureText(label).width + 4;
        const labelY = py + radius + 1.5;
        ctx.fillStyle = 'rgba(2, 6, 23, 0.85)';
        ctx.fillRect(px - textW / 2, labelY, textW, 8.5);
        ctx.fillStyle = bodyColor;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, px, labelY + 4.5);
      }
    }

    // 10. Particles
    for (let i = 0; i < state.sim.particles.length; i++) {
      const p = state.sim.particles[i];
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x * TILE_SIZE, p.y * TILE_SIZE, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 11. Hover highlight & turret placement preview
    if (inBounds(state.pointer.hoverX, state.pointer.hoverY)) {
      const hx = state.pointer.hoverX;
      const hy = state.pointer.hoverY;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(hx * TILE_SIZE + 1, hy * TILE_SIZE + 1, TILE_SIZE - 2, TILE_SIZE - 2);

      if (state.tool.startsWith('turret-') && !isSpecialTile(hx, hy)) {
        const arch = TURRET_ARCHETYPES[state.tool.slice(7)];
        if (arch) {
          ctx.beginPath();
          ctx.arc((hx + 0.5) * TILE_SIZE, (hy + 0.5) * TILE_SIZE, arch.radius * TILE_SIZE, 0, Math.PI * 2);
          ctx.strokeStyle = arch.ringStroke;
          ctx.setLineDash([4, 4]);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }
    }
  }

  function drawEndpointTile(gx, gy, color, label, pulse) {
    const px = gx * TILE_SIZE;
    const py = gy * TILE_SIZE;
    ctx.fillStyle = color;
    ctx.fillRect(px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 4);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(px + 2.5, py + 2.5, TILE_SIZE - 5, TILE_SIZE - 5);

    if (pulse > 0) {
      ctx.strokeStyle = `rgba(96, 165, 250, ${pulse.toFixed(2)})`;
      ctx.lineWidth = 3;
      ctx.strokeRect(px - 3 * (1 - pulse), py - 3 * (1 - pulse), TILE_SIZE + 6 * (1 - pulse), TILE_SIZE + 6 * (1 - pulse));
    }

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 7px ui-monospace, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, px + TILE_SIZE / 2, py + TILE_SIZE / 2 + 0.5);
  }

  // Presets
  function resetSimCounters() {
    state.sim.enemies = [];
    state.sim.turretBeams = [];
    state.sim.enemyBeams = [];
    state.sim.particles = [];
    state.sim.killed = 0;
    state.sim.reached = 0;
    initTileSlots();
  }

  function loadOutrangePreset() {
    initGrid();
    resetSimCounters();
    state.spawn = { x: 2, y: 10 };
    state.core = { x: 27, y: 10 };

    for (let y = 0; y < ROWS; y++) {
      if (y < 8 || y > 12) {
        applyToolAt(15, y, 'void');
      } else {
        applyToolAt(15, y, 'wall');
      }
    }
    applyToolAt(15, 10, 'turret-close');
    applyToolAt(16, 8, 'turret-close');
    applyToolAt(16, 12, 'turret-close');

    recomputeDijkstra();
  }

  function loadKillboxPreset() {
    initGrid();
    resetSimCounters();
    state.spawn = { x: 2, y: 10 };
    state.core = { x: 27, y: 10 };

    for (let y = 0; y < ROWS; y++) {
      if (y < 7 || y > 13) {
        applyToolAt(15, y, 'void');
      } else {
        applyToolAt(15, y, 'wall');
      }
    }
    applyToolAt(17, 8, 'turret-medium');
    applyToolAt(17, 12, 'turret-medium');
    applyToolAt(20, 10, 'turret-long');

    recomputeDijkstra();
  }

  function loadMixedPreset() {
    initGrid();
    resetSimCounters();
    state.spawn = { x: 2, y: 10 };
    state.core = { x: 27, y: 10 };

    for (let y = 0; y < 14; y++) applyToolAt(10, y, 'void');
    for (let y = 6; y < ROWS; y++) applyToolAt(20, y, 'void');

    applyToolAt(12, 16, 'turret-close');
    applyToolAt(15, 10, 'turret-medium');
    applyToolAt(15, 11, 'wall');
    applyToolAt(15, 9, 'wall');
    applyToolAt(22, 4, 'turret-long');
    applyToolAt(20, 3, 'wall');
    applyToolAt(20, 4, 'wall');

    recomputeDijkstra();
  }

  // Pointer Events
  function getGridCoordsFromEvent(ev) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: Math.floor(((ev.clientX - rect.left) * scaleX) / TILE_SIZE),
      y: Math.floor(((ev.clientY - rect.top) * scaleY) / TILE_SIZE)
    };
  }

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    state.pointer.isDown = true;
    state.pointer.button = e.button;
    state.pointer.lastPaintedIdx = -1;

    const { x, y } = getGridCoordsFromEvent(e);
    state.pointer.hoverX = x;
    state.pointer.hoverY = y;

    const override = e.button === 2 ? 'erase' : null;
    if (inBounds(x, y)) {
      state.pointer.lastPaintedIdx = toIdx(x, y);
      if (applyToolAt(x, y, override)) {
        recomputeDijkstra();
      } else {
        updateInspector();
      }
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    const { x, y } = getGridCoordsFromEvent(e);
    state.pointer.hoverX = x;
    state.pointer.hoverY = y;

    if (state.pointer.isDown && inBounds(x, y)) {
      const idx = toIdx(x, y);
      if (idx !== state.pointer.lastPaintedIdx) {
        state.pointer.lastPaintedIdx = idx;
        const override = state.pointer.button === 2 ? 'erase' : null;
        if (applyToolAt(x, y, override)) {
          recomputeDijkstra();
          return;
        }
      }
    }
    updateInspector();
  });

  canvas.addEventListener('pointerup', () => {
    state.pointer.isDown = false;
    state.pointer.lastPaintedIdx = -1;
  });

  canvas.addEventListener('pointerleave', () => {
    state.pointer.hoverX = -1;
    state.pointer.hoverY = -1;
    updateInspector();
  });

  // UI Event Bindings
  toolButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.tool = btn.dataset.tool;
      toolButtons.forEach((b) => {
        const active = b === btn;
        b.classList.toggle('active', active);
        b.setAttribute('aria-pressed', String(active));
      });
    });
  });

  function bindSlider(slider, outputEl, parser, formatter, onChange) {
    const update = (fromInput) => {
      const val = parser(slider.value);
      outputEl.textContent = formatter(val);
      onChange(val, fromInput);
    };
    slider.addEventListener('input', () => update(true));
    update(false);
  }

  bindSlider(sliderWallHp, valWallHp, Number, (v) => String(v), (v) => {
    state.params.wallHp = v;
  });

  bindSlider(sliderKTurret, valKTurret, parseFloat, (v) => v.toFixed(2), (v, fromInput) => {
    state.params.kTurret = v;
    if (fromInput) recomputeDijkstra();
  });

  bindSlider(sliderKWall, valKWall, Number, (v) => String(v), (v, fromInput) => {
    state.params.kWall = v;
    if (fromInput) recomputeDijkstra();
  });

  bindSlider(sliderEnemyHp, valEnemyHp, Number, (v) => String(v), (v, fromInput) => {
    state.params.enemyHp = v;
    if (fromInput) {
      updateTelemetry();
      for (let i = 0; i < state.sim.enemies.length; i++) {
        state.sim.enemies[i].needsPlan = true;
      }
    }
  });

  bindSlider(sliderEnemyDps, valEnemyDps, Number, (v) => String(v), (v, fromInput) => {
    state.params.enemyDps = v;
    if (fromInput) recomputeDijkstra();
  });

  bindSlider(sliderEnemyRange, valEnemyRange, parseFloat, (v) => v.toFixed(2), (v, fromInput) => {
    state.params.enemyRange = v;
    if (fromInput) recomputeDijkstra();
  });

  bindSlider(sliderSquadSize, valSquadSize, Number, (v) => String(v), (v) => {
    state.params.squadRushSize = v;
  });

  bindSlider(sliderKInfra, valKInfra, parseFloat, (v) => v.toFixed(2), (v, fromInput) => {
    state.params.kInfra = v;
    if (fromInput) recomputeDijkstra();
  });

  chkHeatmap.addEventListener('change', () => { state.overlays.heatmap = chkHeatmap.checked; });
  chkPath.addEventListener('change', () => { state.overlays.path = chkPath.checked; });
  chkTurretRanges.addEventListener('change', () => { state.overlays.turretRanges = chkTurretRanges.checked; });
  chkEnemyRanges.addEventListener('change', () => { state.overlays.enemyRanges = chkEnemyRanges.checked; });
  chkStateLabels.addEventListener('change', () => { state.overlays.stateLabels = chkStateLabels.checked; });
  chkHpBars.addEventListener('change', () => { state.overlays.hpBars = chkHpBars.checked; });
  chkFlow.addEventListener('change', () => { state.overlays.flow = chkFlow.checked; });

  btnSpawnEnemy.addEventListener('click', spawnEnemy);

  btnWaveToggle.addEventListener('click', () => {
    state.sim.waveActive = !state.sim.waveActive;
    if (state.sim.waveActive) state.sim.waveTimer = 0.05;
    btnWaveToggle.classList.toggle('active', state.sim.waveActive);
    btnWaveToggle.setAttribute('aria-pressed', String(state.sim.waveActive));
    btnWaveToggle.textContent = state.sim.waveActive ? 'Wave: On' : 'Wave: Off';
  });

  btnInfraToggle.addEventListener('click', () => {
    state.sim.infraDisabling = !state.sim.infraDisabling;
    btnInfraToggle.classList.toggle('active', state.sim.infraDisabling);
    btnInfraToggle.setAttribute('aria-pressed', String(state.sim.infraDisabling));
    btnInfraToggle.textContent = state.sim.infraDisabling ? 'Infra Disabling: On' : 'Infra Disabling: Off';
    recomputeDijkstra();
  });

  btnPauseToggle.addEventListener('click', () => {
    state.sim.paused = !state.sim.paused;
    btnPauseToggle.classList.toggle('paused', state.sim.paused);
    btnPauseToggle.setAttribute('aria-pressed', String(state.sim.paused));
    btnPauseToggle.textContent = state.sim.paused ? 'Resume Sim' : 'Pause Sim';
  });

  btnClearEnemies.addEventListener('click', () => {
    resetSimCounters();
    updateTelemetry();
  });

  btnClearGrid.addEventListener('click', () => {
    initGrid();
    recomputeDijkstra();
  });

  btnPresetOutrange.addEventListener('click', loadOutrangePreset);
  btnPresetKillbox.addEventListener('click', loadKillboxPreset);
  btnPresetMixed.addEventListener('click', loadMixedPreset);

  // Initialize & Loop
  initGrid();
  loadOutrangePreset();

  let lastTime = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;

    updateSimulation(dt);
    render(now);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
