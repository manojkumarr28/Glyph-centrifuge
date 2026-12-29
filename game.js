/**
 * Obelisk-Etching Centrifuge
 * Core 2D HTML5 Canvas setup, responsive DPR scaling,
 * fixed-clamped requestAnimationFrame game loop, and rendering system.
 */
(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const BEST_KEY = 'obelisk_centrifuge_best';

  const ORE_TYPES = [
    { id: 'solarite', name: 'Solarite', color: '#f4b942', density: 1.0, charge: '+1', chargePolarity: 1, mixed: false },
    { id: 'azurite', name: 'Azurite', color: '#4fc3f7', density: 0.7, charge: '-1', chargePolarity: -1, mixed: false },
    { id: 'cinnabar', name: 'Cinnabar', color: '#ef5350', density: 1.4, charge: '+2', chargePolarity: 1, mixed: false },
    { id: 'verdite', name: 'Verdite', color: '#66bb6a', density: 0.85, charge: '-2', chargePolarity: -1, mixed: false },
    {
      id: 'electrum_quartz',
      name: 'Electrum-Quartz',
      color: '#f4b942',
      secondaryColor: '#4fc3f7',
      density: 1.2,
      charge: '+1/-1',
      chargePolarity: 1,
      mixed: true
    },
    {
      id: 'ember_jade',
      name: 'Ember-Jade',
      color: '#ef5350',
      secondaryColor: '#66bb6a',
      density: 1.3,
      charge: '-1/+2',
      chargePolarity: -1,
      mixed: true
    },
    {
      id: 'obsidian_gold',
      name: 'Obsidian-Gold',
      color: '#7e57c2',
      secondaryColor: '#f4b942',
      density: 1.55,
      charge: '+2/-1',
      chargePolarity: 1,
      mixed: true
    },
    {
      id: 'amber_cobalt',
      name: 'Amber-Cobalt',
      color: '#ff9800',
      secondaryColor: '#29b6f6',
      density: 0.9,
      charge: '-2/+1',
      chargePolarity: -1,
      mixed: true
    }
  ];

  class ObeliskCentrifugeGame {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');

      // DOM refs
      this.hudEl = document.getElementById('hud');
      this.levelEl = document.getElementById('hud-level');
      this.scoreEl = document.getElementById('hud-score');
      this.timerEl = document.getElementById('hud-timer');
      this.streakEl = document.getElementById('hud-streak');
      this.separationEl = document.getElementById('hud-separation');
      this.statusEl = document.getElementById('hud-status');
      this.windEl = document.getElementById('hud-wind');
      this.rpmEl = document.getElementById('hud-rpm');
      this.integrityEl = document.getElementById('hud-integrity');
      this.warningEl = document.getElementById('warning-banner');
      this.objectiveEl = document.getElementById('objective-indicator');
      this.menuEl = document.getElementById('overlay-menu');
      this.instructionsEl = document.getElementById('overlay-instructions');
      this.levelsEl = document.getElementById('overlay-levels');
      this.pauseEl = document.getElementById('overlay-pause');
      this.victoryEl = document.getElementById('overlay-victory');
      this.gameoverEl = document.getElementById('overlay-gameover');
      this.failureReasonEl = document.getElementById('failure-reason');
      this.victoryScoreEl = document.getElementById('victory-score');
      this.victoryTimeEl = document.getElementById('victory-time');
      this.victorySeparatedEl = document.getElementById('victory-separated');
      this.nextLevelBtn = document.getElementById('btn-next-level');
      this.selectedLevelLabel = document.getElementById('selected-level-label');
      this.finalScoreEl = document.getElementById('final-score');
      this.finalBestEl = document.getElementById('final-best');
      this.finalRunesEl = document.getElementById('final-runes');

      // Logical viewport metrics (CSS pixels)
      this.width = window.innerWidth;
      this.height = window.innerHeight;
      this.dpr = 1;
      this.centerX = this.width / 2;
      this.centerY = this.height / 2;
      this.baseRadius = 180;

      // Level definitions
      this.levels = [
        { name: 'I — Sandstone Dawn', slots: 8, baseSpeed: 0.72, windEnabled: false, windStrength: 0, simpleMixed: true, quadDrums: false },
        { name: 'II — Solar Court', slots: 12, baseSpeed: 0.98, windEnabled: true, windStrength: 0.48, simpleMixed: false, quadDrums: false },
        { name: 'III — Obsidian Vortex', slots: 16, baseSpeed: 1.24, windEnabled: true, windStrength: 0.78, simpleMixed: false, quadDrums: true }
      ];
      this.selectedLevelIndex = 0;

      // Game state
      this.state = 'menu'; // 'menu' | 'instructions' | 'levels' | 'playing' | 'paused' | 'gameover'
      this.score = 0;
      this.elapsedTime = 0;
      this.bestScore = this.loadBestScore();
      this.streak = 0;
      this.runesEtched = 0;
      this.maxIntegrity = 4;
      this.integrity = this.maxIntegrity;

      // Centrifuge physics
      this.angle = 0;
      this.angularVelocity = 0.85; // rad/s
      this.spinDir = 1;
      this.manualDir = 0; // -1 anticlockwise, +1 clockwise, 0 auto
      this.keysHeld = { ccw: false, cw: false };
      this.targetSlotCount = 12;
      this.slots = [];
      this.stylusAngle = -Math.PI / 2; // Top position

      // Juice & feedback
      this.pulseTimer = 0;
      this.shakeTime = 0;
      this.shakeIntensity = 0;
      this.windForce = 0; // Active rotational wind torque when windEnabled is true
      this.railWarning = '';
      this.conflictIndices = new Set();
      this.particles = [];
      this.floatingTexts = [];
      this.ambientStars = [];

      // Loop timing
      this.lastTime = 0;
      this.rafId = null;

      // Lightweight Web Audio API sound effects
      this.audioCtx = null;
      this.soundEnabled = true;

      this.initAmbientField();
      this.buildSlots();
      this.bindEvents();
      this.resize();
      this.syncHUD();
      this.startLoop();
    }

    playTone(freq, duration = 0.12, type = 'triangle', gainVal = 0.08, slideTo = null) {
      if (!this.soundEnabled) return;
      try {
        if (!this.audioCtx) {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return;
          this.audioCtx = new AC();
        }
        if (this.audioCtx.state === 'suspended') this.audioCtx.resume();
        const now = this.audioCtx.currentTime;
        const osc = this.audioCtx.createOscillator();
        const gain = this.audioCtx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now);
        if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
        gain.gain.setValueAtTime(gainVal, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
        osc.connect(gain);
        gain.connect(this.audioCtx.destination);
        osc.start(now);
        osc.stop(now + duration);
      } catch {
        // Ignore audio errors on restricted environments
      }
    }

    toggleSound() {
      this.soundEnabled = !this.soundEnabled;
      const btn = document.getElementById('btn-sound');
      if (btn) btn.textContent = this.soundEnabled ? '🔊' : '🔇';
    }

    loadBestScore() {
      try {
        return Number(localStorage.getItem(BEST_KEY)) || 0;
      } catch {
        return 0;
      }
    }

    saveBestScore(val) {
      try {
        localStorage.setItem(BEST_KEY, String(val));
      } catch {
        // Ignore storage restrictions
      }
    }

    initAmbientField() {
      this.ambientStars = [];
      for (let i = 0; i < 48; i++) {
        this.ambientStars.push({
          nx: Math.random(),
          ny: Math.random(),
          r: 0.8 + Math.random() * 1.6,
          alpha: 0.15 + Math.random() * 0.35,
          phase: Math.random() * TAU
        });
      }
    }

    buildSlots() {
      this.slots = [];
      // Assign distinct positive (+1) and negative (-1) charge polarities to the two rails/drums
      this.drumNodes = [
        { label: 'A', chargePolarity: 1, ore: { ...ORE_TYPES[0] } },
        { label: 'B', chargePolarity: -1, ore: { ...ORE_TYPES[1] } }
      ];
      // Track last occupied charge polarity per rail so identical charges never share the same rail
      const railLastPolarity = { A: null, B: null };

      const lvl = this.levels[this.selectedLevelIndex];
      const pool = lvl && lvl.simpleMixed
        ? [ORE_TYPES[0], ORE_TYPES[1], ORE_TYPES[4]] // Solarite, Azurite, simple Electrum-Quartz mix
        : ORE_TYPES;

      for (let i = 0; i < this.targetSlotCount; i++) {
        const ore = { ...pool[(i + this.selectedLevelIndex) % pool.length] };
        const rail = this.assignRailForCharge(ore.chargePolarity, i % 2 === 0 ? 'A' : 'B', railLastPolarity);
        railLastPolarity[rail] = ore.chargePolarity;

        this.slots.push({
          index: i,
          angleOffset: (i / this.targetSlotCount) * TAU,
          etched: false,
          collected: false,
          glyphSeed: (i * 37) % 12,
          flash: 0,
          radialOffset: 0,
          targetOffset: ore.density > 1.0 ? 59 : 39,
          rail,
          ore
        });
      }
      // Mark one initial target slot clearly
      this.selectNextTargets();
    }

    /**
     * Prevents two identically charged nodes from occupying the same rail.
     * Returns the preferred rail if safe, otherwise flips to the opposite rail.
     */
    assignRailForCharge(polarity, preferredRail, railLastPolarity) {
      const otherRail = preferredRail === 'A' ? 'B' : 'A';
      if (railLastPolarity[preferredRail] === polarity && railLastPolarity[otherRail] !== polarity) {
        return otherRail;
      }
      return preferredRail;
    }

    canPlaceOnRail(rail, polarity) {
      return !this.slots.some((s) => s.rail === rail && !s.etched && s.ore && s.ore.chargePolarity === polarity);
    }

    selectNextTargets() {
      const remaining = this.slots.filter((s) => !s.etched);
      if (remaining.length === 0) {
        // Ring completed! Reset ring, reward bonus, escalate speed
        this.score += 250 * Math.max(1, Math.min(5, Math.floor(this.streak / 3) + 1));
        this.spawnFloatingText('RING COMPLETE!', this.centerX, this.centerY - this.baseRadius * 0.2, '#e4bc6a');
        this.spinDir *= -1;
        this.angularVelocity = Math.min(2.8, Math.abs(this.angularVelocity) + 0.18);
        this.triggerShake(0.22, 6);
        for (const s of this.slots) {
          s.etched = false;
          s.flash = 1;
        }
      }
    }

    bindEvents() {
      window.addEventListener('resize', () => this.resize());

      window.addEventListener('keydown', (e) => {
        if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
          this.keysHeld.ccw = true;
          this.spinDir = -1;
          this.updateRotationButtons();
        } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
          this.keysHeld.cw = true;
          this.spinDir = 1;
          this.updateRotationButtons();
        } else if (e.code === 'Space' || e.code === 'Enter') {
          if (this.state === 'playing') {
            e.preventDefault();
            this.triggerEtch();
          } else if (this.state === 'menu' && e.code === 'Enter') {
            e.preventDefault();
            this.startGame();
          }
        } else if (e.code === 'KeyP' || e.code === 'Escape') {
          if (this.state === 'playing') this.pauseGame();
          else if (this.state === 'paused') this.resumeGame();
        } else if (e.code === 'KeyM') {
          this.toggleSound();
        } else if (e.code === 'KeyR') {
          // Immediate restart from gameplay, pause, victory, or failure
          if (this.state !== 'menu') {
            e.preventDefault();
            this.startGame();
          }
        } else if (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3') {
          const idx = Number(e.code.replace('Digit', '')) - 1;
          this.selectLevel(idx);
          if (this.state === 'playing' || this.state === 'paused' || this.state === 'victory' || this.state === 'gameover') {
            this.startGame();
          }
        } else if (e.code === 'BracketLeft' || e.code === 'BracketRight') {
          const delta = e.code === 'BracketRight' ? 1 : -1;
          const nextIdx = (this.selectedLevelIndex + delta + this.levels.length) % this.levels.length;
          this.selectLevel(nextIdx);
          if (this.state === 'playing' || this.state === 'paused') {
            this.startGame();
          }
        }
      });

      window.addEventListener('keyup', (e) => {
        if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
          this.keysHeld.ccw = false;
          this.updateRotationButtons();
        } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
          this.keysHeld.cw = false;
          this.updateRotationButtons();
        }
      });

      this.canvas.addEventListener(
        'wheel',
        (e) => {
          if (this.state !== 'playing') return;
          e.preventDefault();
          const dir = e.deltaY >= 0 ? 1 : -1;
          this.spinDir = dir;
          this.angle = (this.angle + dir * 0.14) % TAU;
        },
        { passive: false }
      );

      this.bindHoldButton('btn-rot-ccw', 'ccw', -1);
      this.bindHoldButton('btn-rot-cw', 'cw', 1);

      this.canvas.addEventListener('pointerdown', (e) => {
        if (this.state === 'playing' && e.button === 0) {
          this.triggerEtch();
        }
      });

      document.getElementById('btn-start').addEventListener('click', () => this.startGame());
      document.getElementById('btn-instructions').addEventListener('click', () => {
        this.state = 'instructions';
        this.updateOverlays();
      });
      document.getElementById('btn-instructions-back').addEventListener('click', () => this.goToMenu());
      document.getElementById('btn-levels').addEventListener('click', () => {
        this.state = 'levels';
        this.updateOverlays();
      });
      document.getElementById('btn-levels-back').addEventListener('click', () => this.goToMenu());
      document.getElementById('btn-levels-play').addEventListener('click', () => this.startGame());
      document.getElementById('btn-menu-restart').addEventListener('click', () => this.startGame());
      document.getElementById('btn-sound').addEventListener('click', () => this.toggleSound());
      document.getElementById('btn-pause').addEventListener('click', () => this.pauseGame());
      document.getElementById('btn-resume').addEventListener('click', () => this.resumeGame());
      document.getElementById('btn-restart-pause').addEventListener('click', () => this.startGame());
      document.getElementById('btn-pause-menu').addEventListener('click', () => this.goToMenu());
      document.getElementById('btn-restart').addEventListener('click', () => this.startGame());
      document.getElementById('btn-gameover-menu').addEventListener('click', () => this.goToMenu());
      document.getElementById('btn-victory-restart').addEventListener('click', () => this.startGame());
      document.getElementById('btn-victory-menu').addEventListener('click', () => this.goToMenu());
      document.getElementById('btn-next-level').addEventListener('click', () => {
        const nextIdx = (this.selectedLevelIndex + 1) % this.levels.length;
        this.selectLevel(nextIdx);
        this.startGame();
      });

      document.querySelectorAll('.level-card').forEach((card) => {
        card.addEventListener('click', () => {
          const idx = Number(card.dataset.level) || 0;
          this.selectLevel(idx);
        });
      });
    }

    bindHoldButton(id, key, dir) {
      const btn = document.getElementById(id);
      if (!btn) return;
      const start = (e) => {
        e.preventDefault();
        this.keysHeld[key] = true;
        this.spinDir = dir;
        this.updateRotationButtons();
      };
      const stop = () => {
        this.keysHeld[key] = false;
        this.updateRotationButtons();
      };
      btn.addEventListener('pointerdown', start);
      window.addEventListener('pointerup', stop);
      btn.addEventListener('pointercancel', stop);
      btn.addEventListener('pointerleave', stop);
    }

    updateRotationButtons() {
      const ccwBtn = document.getElementById('btn-rot-ccw');
      const cwBtn = document.getElementById('btn-rot-cw');
      if (ccwBtn) ccwBtn.classList.toggle('active', this.keysHeld.ccw);
      if (cwBtn) cwBtn.classList.toggle('active', this.keysHeld.cw);
    }

    resize() {
      const rect = this.canvas.getBoundingClientRect();
      this.width = Math.max(1, rect.width || window.innerWidth);
      this.height = Math.max(1, rect.height || window.innerHeight);
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);

      this.canvas.width = Math.floor(this.width * this.dpr);
      this.canvas.height = Math.floor(this.height * this.dpr);

      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

      this.centerX = this.width * 0.5;
      this.centerY = this.height * 0.52;
      this.baseRadius = Math.max(96, Math.min(this.width, this.height) * 0.31);
    }

    selectLevel(index) {
      this.selectedLevelIndex = Math.max(0, Math.min(this.levels.length - 1, index));
      const lvl = this.levels[this.selectedLevelIndex];
      this.targetSlotCount = lvl.slots;
      this.selectedLevelLabel.textContent = lvl.name;
      document.querySelectorAll('.level-card').forEach((card) => {
        card.classList.toggle('selected', Number(card.dataset.level) === this.selectedLevelIndex);
      });
      this.buildSlots();
    }

    goToMenu() {
      this.state = 'menu';
      this.keysHeld.ccw = false;
      this.keysHeld.cw = false;
      this.updateRotationButtons();
      if (this.warningEl) this.warningEl.classList.add('hidden');
      this.updateOverlays();
    }

    startGame() {
      const lvl = this.levels[this.selectedLevelIndex];
      this.state = 'playing';
      this.score = 0;
      this.elapsedTime = 0;
      this.streak = 0;
      this.runesEtched = 0;
      this.integrity = this.maxIntegrity;
      this.targetSlotCount = lvl.slots;
      this.angle = 0;
      this.spinDir = 1;
      this.angularVelocity = lvl.baseSpeed;
      this.keysHeld.ccw = false;
      this.keysHeld.cw = false;
      this.updateRotationButtons();
      this.windForce = 0;
      this.railWarning = '';
      this.conflictIndices.clear();
      if (this.warningEl) this.warningEl.classList.add('hidden');
      this.particles = [];
      this.floatingTexts = [];
      this.pulseTimer = 0;
      this.shakeTime = 0;

      this.buildSlots();
      this.updateOverlays();
      this.syncHUD();
    }

    pauseGame() {
      if (this.state !== 'playing') return;
      this.state = 'paused';
      this.updateOverlays();
    }

    resumeGame() {
      if (this.state !== 'paused') return;
      this.state = 'playing';
      this.lastTime = performance.now();
      this.updateOverlays();
    }

    winLevel() {
      this.state = 'victory';
      if (this.score > this.bestScore) {
        this.bestScore = this.score;
        this.saveBestScore(this.bestScore);
      }
      const collectedCount = this.slots.filter((s) => s.collected).length;
      if (this.victoryScoreEl) this.victoryScoreEl.textContent = String(this.score);
      if (this.victoryTimeEl) this.victoryTimeEl.textContent = this.formatTime(this.elapsedTime);
      if (this.victorySeparatedEl) this.victorySeparatedEl.textContent = `${collectedCount}/${this.slots.length}`;
      if (this.nextLevelBtn) {
        const isLast = this.selectedLevelIndex >= this.levels.length - 1;
        this.nextLevelBtn.textContent = isLast ? 'Play Level 1' : 'Next Level';
      }
      this.playTone(440, 0.14, 'triangle', 0.08, 660);
      setTimeout(() => this.playTone(660, 0.24, 'triangle', 0.08, 880), 110);
      this.updateOverlays();
    }

    endGame(reason = 'Integrity depleted due to missed or unstable etches.') {
      this.state = 'gameover';
      if (this.score > this.bestScore) {
        this.bestScore = this.score;
        this.saveBestScore(this.bestScore);
      }
      if (this.failureReasonEl) this.failureReasonEl.textContent = reason;
      this.finalScoreEl.textContent = String(this.score);
      this.finalBestEl.textContent = String(this.bestScore);
      this.finalRunesEl.textContent = String(this.runesEtched);
      this.playTone(210, 0.28, 'sawtooth', 0.06, 95);
      this.updateOverlays();
    }

    updateOverlays() {
      const showHud = this.state === 'playing' || this.state === 'paused';
      this.hudEl.classList.toggle('hidden', !showHud);
      if (this.objectiveEl) {
        this.objectiveEl.classList.toggle('hidden', this.state !== 'playing');
      }
      this.menuEl.classList.toggle('hidden', this.state !== 'menu');
      this.instructionsEl.classList.toggle('hidden', this.state !== 'instructions');
      this.levelsEl.classList.toggle('hidden', this.state !== 'levels');
      this.pauseEl.classList.toggle('hidden', this.state !== 'paused');
      if (this.victoryEl) this.victoryEl.classList.toggle('hidden', this.state !== 'victory');
      this.gameoverEl.classList.toggle('hidden', this.state !== 'gameover');
    }

    formatTime(sec) {
      const total = Math.max(0, Math.floor(sec));
      const m = String(Math.floor(total / 60)).padStart(2, '0');
      const s = String(total % 60).padStart(2, '0');
      return `${m}:${s}`;
    }

    syncHUD() {
      if (this.levelEl) this.levelEl.textContent = String(this.selectedLevelIndex + 1);
      this.scoreEl.textContent = String(this.score);
      if (this.timerEl) this.timerEl.textContent = this.formatTime(this.elapsedTime);
      const mult = Math.max(1, Math.min(5, Math.floor(this.streak / 3) + 1));
      this.streakEl.textContent = `x${mult}`;
      if (this.separationEl) {
        const collectedCount = this.slots.filter((s) => s.collected).length;
        this.separationEl.textContent = `${collectedCount}/${this.slots.length}`;
        if (this.objectiveEl) {
          this.objectiveEl.textContent =
            collectedCount < this.slots.length
              ? `Objective: Separate ores (${collectedCount}/${this.slots.length}) & etch aligned glyphs`
              : 'Objective: All ores separated — etch remaining glyphs!';
        }
      }
      if (this.statusEl) {
        const status =
          this.state === 'paused'
            ? 'PAUSED'
            : this.conflictIndices && this.conflictIndices.size > 0
              ? 'CONFLICT'
              : Math.abs(this.windForce) >= 0.45
                ? 'WIND GUST'
                : this.slots.some((s) => !s.collected)
                  ? 'SEPARATING'
                  : 'STABLE';
        this.statusEl.textContent = status;
        this.statusEl.style.color =
          status === 'CONFLICT'
            ? '#ff6b6b'
            : status === 'WIND GUST'
              ? '#ffb84d'
              : status === 'STABLE'
                ? '#5ce1e6'
                : '#f0c975';
      }
      if (this.windEl) {
        if (Math.abs(this.windForce) < 0.05) {
          this.windEl.textContent = 'CALM';
          this.windEl.style.color = '#f0c975';
        } else {
          const arrow = this.windForce > 0 ? '→' : '←';
          this.windEl.textContent = `${arrow} ${Math.abs(this.windForce).toFixed(1)}`;
          this.windEl.style.color = Math.abs(this.windForce) >= 0.45 ? '#ffb84d' : '#f0c975';
        }
      }
      const rpm = Math.round((Math.abs(this.angularVelocity) / TAU) * 60);
      this.rpmEl.textContent = String(rpm);

      this.integrityEl.innerHTML = '';
      for (let i = 0; i < this.maxIntegrity; i++) {
        const pip = document.createElement('span');
        pip.className = 'pip' + (i >= this.integrity ? ' lost' : '');
        this.integrityEl.appendChild(pip);
      }
    }

    normalizeAngleDiff(a, b) {
      let diff = (a - b) % TAU;
      if (diff > Math.PI) diff -= TAU;
      if (diff < -Math.PI) diff += TAU;
      return Math.abs(diff);
    }

    triggerEtch() {
      this.pulseTimer = 0.16;

      // Find nearest slot to the stylus at top (-PI/2)
      let bestSlot = null;
      let bestDiff = Infinity;
      for (const slot of this.slots) {
        const worldAngle = this.angle + slot.angleOffset;
        const diff = this.normalizeAngleDiff(worldAngle, this.stylusAngle);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestSlot = slot;
        }
      }

      const hitThreshold = (TAU / this.targetSlotCount) * 0.34;
      const slotRadius = this.baseRadius + (bestSlot ? bestSlot.radialOffset : 0);
      const sx = this.centerX + Math.cos(this.stylusAngle) * slotRadius;
      const sy = this.centerY + Math.sin(this.stylusAngle) * slotRadius;

      if (bestSlot && !bestSlot.etched && bestDiff <= hitThreshold) {
        bestSlot.etched = true;
        bestSlot.flash = 1;
        const isConflict = this.conflictIndices && this.conflictIndices.has(bestSlot.index);
        if (isConflict) {
          this.streak = 0;
        } else {
          this.streak += 1;
        }
        this.runesEtched += 1;
        const isPerfect = bestDiff <= hitThreshold * 0.42;
        const mult = Math.max(1, Math.min(5, Math.floor(this.streak / 3) + 1));
        let pts = (isPerfect ? 120 : 75) * mult;
        // Bonus when etching an ore that has already separated into its collector ring
        if (bestSlot.collected && !isConflict) {
          pts = Math.round(pts * 1.5);
        }
        this.score += pts;

        // Gently ramp up speed
        this.angularVelocity = Math.min(2.9, this.angularVelocity + 0.035);

        const label = isConflict
          ? `UNSTABLE +${pts}`
          : bestSlot.collected
            ? `SEPARATED +${pts}`
            : isPerfect
              ? `PERFECT +${pts}`
              : `+${pts}`;
        const color = isConflict ? '#ff6b6b' : isPerfect ? '#5ce1e6' : '#e4bc6a';
        this.spawnSparks(sx, sy, color, isPerfect ? 18 : 11);
        this.spawnFloatingText(label, sx, sy - 24, color);
        this.playTone(isConflict ? 160 : isPerfect ? 740 : 520, isConflict ? 0.18 : 0.11, isConflict ? 'sawtooth' : 'triangle', 0.07);
        this.triggerShake(isConflict ? 0.16 : 0.09, isConflict ? 6 : isPerfect ? 4.5 : 2.5);
        this.selectNextTargets();
      } else {
        // Missed or double-etched
        this.streak = 0;
        this.integrity = Math.max(0, this.integrity - 1);
        this.spawnSparks(sx, sy, '#e85d5d', 14);
        this.spawnFloatingText('MISS', sx, sy - 24, '#e85d5d');
        this.playTone(140, 0.2, 'sawtooth', 0.07, 90);
        this.triggerShake(0.18, 7);

        if (this.integrity <= 0) {
          this.syncHUD();
          this.endGame();
          return;
        }
      }

      this.syncHUD();
    }

    spawnSparks(x, y, color, count) {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * TAU;
        const speed = 60 + Math.random() * 190;
        this.particles.push({
          x,
          y,
          vx: Math.cos(a) * speed,
          vy: Math.sin(a) * speed,
          life: 0.35 + Math.random() * 0.35,
          maxLife: 0.7,
          size: 1.8 + Math.random() * 2.6,
          color
        });
      }
    }

    spawnFloatingText(text, x, y, color) {
      this.floatingTexts.push({
        text,
        x,
        y,
        vy: -48,
        life: 0.75,
        maxLife: 0.75,
        color
      });
    }

    triggerShake(duration, intensity) {
      this.shakeTime = Math.max(this.shakeTime, duration);
      this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    }

    startLoop() {
      this.lastTime = performance.now();
      const tick = (now) => {
        const rawDt = (now - this.lastTime) / 1000;
        this.lastTime = now;
        const dt = Math.min(rawDt, 0.05); // Clamp dt for tab switches

        this.update(dt);
        this.render(now * 0.001);

        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    }

    update(dt) {
      if (this.state === 'paused') return;

      // Menu idles slowly for a living background
      if (this.state === 'playing') {
        this.elapsedTime += dt;
        if (this.timerEl) this.timerEl.textContent = this.formatTime(this.elapsedTime);
      }
      const lvl = this.levels[this.selectedLevelIndex];
      const windEnabled = lvl ? lvl.windEnabled : false;
      const windStrength = lvl && lvl.windStrength ? lvl.windStrength : 0.48;
      // Tie wind oscillation to elapsedTime so it pauses cleanly
      this.windForce = this.state === 'playing' && windEnabled
        ? Math.sin(this.elapsedTime * 0.65) * windStrength
        : 0;

      let spinSpeed = this.state === 'playing' ? this.angularVelocity : 0.25;
      if (this.state === 'playing') {
        if (this.keysHeld.ccw && !this.keysHeld.cw) {
          this.spinDir = -1;
          spinSpeed = Math.max(this.angularVelocity, 1.45);
        } else if (this.keysHeld.cw && !this.keysHeld.ccw) {
          this.spinDir = 1;
          spinSpeed = Math.max(this.angularVelocity, 1.45);
        }
      }
      // Desert wind applies subtle rotational torque on Level 2+
      const effectiveOmega = spinSpeed * this.spinDir + this.windForce;
      this.angle = (this.angle + effectiveOmega * dt) % TAU;

      if (this.pulseTimer > 0) this.pulseTimer = Math.max(0, this.pulseTimer - dt);
      if (this.shakeTime > 0) {
        this.shakeTime = Math.max(0, this.shakeTime - dt);
        if (this.shakeTime === 0) this.shakeIntensity = 0;
      }

      // Density-based radial ore movement toward outer collector rings during rotation
      const baseRef = lvl ? Math.max(0.7, lvl.baseSpeed) : 1.0;
      const centrifugalFactor = Math.min(1, Math.abs(effectiveOmega) / (baseRef * 0.9));
      let newlyCollected = false;
      for (const slot of this.slots) {
        if (slot.flash > 0) slot.flash = Math.max(0, slot.flash - dt * 2.8);
        if (slot.ore) {
          // Lighter ores (density <= 1.0) settle on inner collector ring (+39);
          // Heavier ores (density > 1.0) fling outward to outer collector ring (+59).
          const targetOffset = slot.targetOffset || (slot.ore.density > 1.0 ? 59 : 39);
          const desired = this.state === 'playing' ? targetOffset * centrifugalFactor : 0;
          const moveRate = (0.9 + slot.ore.density * 1.1) * dt;
          slot.radialOffset += (desired - slot.radialOffset) * Math.min(1, moveRate);

          // Detect when an ore reaches its correct collector ring
          if (
            this.state === 'playing' &&
            !slot.collected &&
            centrifugalFactor >= 0.92 &&
            Math.abs(slot.radialOffset - targetOffset) <= 2.8
          ) {
            slot.collected = true;
            slot.flash = 1;
            newlyCollected = true;
            this.score += 25;
            const wa = this.angle + slot.angleOffset;
            const wx = this.centerX + Math.cos(wa) * (this.baseRadius + slot.radialOffset);
            const wy = this.centerY + Math.sin(wa) * (this.baseRadius + slot.radialOffset);
            this.spawnSparks(wx, wy, slot.ore.color, 6);
            this.playTone(620, 0.09, 'sine', 0.045, 780);
          }
        }
      }
      if (newlyCollected) {
        this.syncHUD();
        // Trigger Victory when all ores are correctly separated into their collector rings
        if (this.state === 'playing' && this.slots.every((s) => s.collected)) {
          this.winLevel();
        }
      }

      if (this.state === 'playing') {
        this.checkCollisions();
      } else {
        this.railWarning = '';
        this.conflictIndices.clear();
        if (this.warningEl) this.warningEl.classList.add('hidden');
      }

      // Update particles
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.94;
        p.vy *= 0.94;
        p.life -= dt;
        if (p.life <= 0) this.particles.splice(i, 1);
      }

      // Update floating texts
      for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
        const ft = this.floatingTexts[i];
        ft.y += ft.vy * dt;
        ft.life -= dt;
        if (ft.life <= 0) this.floatingTexts.splice(i, 1);
      }
    }

    checkCollisions() {
      this.conflictIndices.clear();
      this.railWarning = '';

      const nodeRadius = 12;
      const proximityLimit = nodeRadius * 4.2;
      const activeNodes = [];

      for (const slot of this.slots) {
        if (slot.etched || !slot.ore) continue;
        const wa = this.angle + slot.angleOffset;
        const wr = this.baseRadius + (slot.radialOffset || 0);
        activeNodes.push({
          slot,
          x: this.centerX + Math.cos(wa) * wr,
          y: this.centerY + Math.sin(wa) * wr
        });
      }

      // Check node-to-node / same-rail incompatibility collisions
      for (let i = 0; i < activeNodes.length; i++) {
        for (let j = i + 1; j < activeNodes.length; j++) {
          const a = activeNodes[i];
          const b = activeNodes[j];
          if (a.slot.rail !== b.slot.rail) continue;
          if (a.slot.ore.chargePolarity !== b.slot.ore.chargePolarity) continue;

          const dist = Math.hypot(a.x - b.x, a.y - b.y);
          if (dist <= proximityLimit) {
            this.conflictIndices.add(a.slot.index);
            this.conflictIndices.add(b.slot.index);
            const sign = a.slot.ore.chargePolarity > 0 ? '+' : '−';
            this.railWarning = `Warning: Incompatible ${sign} nodes approaching Rail ${a.slot.rail}`;
          }
        }
      }

      if (this.warningEl) {
        if (this.railWarning) {
          this.warningEl.textContent = this.railWarning;
          this.warningEl.classList.remove('hidden');
        } else {
          this.warningEl.classList.add('hidden');
        }
      }
    }

    render(timeSec) {
      const ctx = this.ctx;
      ctx.save();

      // Clear background
      ctx.clearRect(0, 0, this.width, this.height);

      // Subtle screen shake
      if (this.shakeTime > 0) {
        const ox = (Math.random() - 0.5) * 2 * this.shakeIntensity;
        const oy = (Math.random() - 0.5) * 2 * this.shakeIntensity;
        ctx.translate(ox, oy);
      }

      this.drawDesertBackground(ctx, timeSec);
      this.drawBackgroundDecorations(ctx, timeSec);
      this.drawAncientObelisks(ctx, timeSec);
      this.drawStonePlatforms(ctx);
      this.drawCollectorRings(ctx, timeSec);
      this.drawCentrifugeBase(ctx);
      this.drawRotatingObeliskRing(ctx);
      this.drawTwoNodeCentrifuge(ctx, timeSec);
      this.drawCoreObelisk(ctx, timeSec);
      this.drawStylus(ctx);
      this.drawAmbientField(ctx, timeSec);
      this.drawParticles(ctx);
      this.drawFloatingTexts(ctx);

      ctx.restore();
    }

    drawAmbientField(ctx, timeSec) {
      const lvl = this.levels[this.selectedLevelIndex];
      const windActive = lvl ? lvl.windEnabled : true;
      if (!windActive) return; // Desert winds disabled on introductory level

      const windDir = this.windForce >= 0 ? 1 : -1;
      const windMag = 0.6 + Math.abs(this.windForce) * 2.2;

      // Drifting golden desert sand particles
      for (const star of this.ambientStars) {
        const speed = (28 + star.r * 22) * windMag;
        let driftX = (star.nx * this.width + timeSec * speed * windDir) % this.width;
        if (driftX < 0) driftX += this.width;
        const driftY = star.ny * this.height + Math.sin(timeSec * 1.4 + star.phase) * 10;
        const twinkle = 0.5 + 0.5 * Math.sin(timeSec * 1.6 + star.phase);
        const alpha = star.alpha * 0.9 * twinkle;

        ctx.fillStyle = `rgba(246, 214, 148, ${alpha})`;
        ctx.beginPath();
        ctx.arc(driftX, driftY, star.r * 0.9, 0, TAU);
        ctx.fill();

        // Subtle animated sand streak behind fast-moving wind particles
        ctx.strokeStyle = `rgba(235, 194, 128, ${alpha * 0.5})`;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(driftX, driftY);
        ctx.lineTo(driftX - windDir * (12 + star.r * 10) * windMag, driftY);
        ctx.stroke();
      }
    }

    drawDesertBackground(ctx, timeSec) {
      const w = this.width;
      const h = this.height;
      const horizonY = h * 0.34;

      // Warm sunset desert sky
      const sky = ctx.createLinearGradient(0, 0, 0, horizonY);
      sky.addColorStop(0, '#1e1a24');
      sky.addColorStop(0.55, '#4b3123');
      sky.addColorStop(1, '#a96b3d');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, horizonY + 4);

      // Low desert sun halo
      const sunX = w * 0.5;
      const sunY = horizonY - h * 0.04;
      const sunGlow = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, Math.min(w, h) * 0.32);
      sunGlow.addColorStop(0, 'rgba(255, 224, 150, 0.55)');
      sunGlow.addColorStop(0.4, 'rgba(229, 154, 82, 0.22)');
      sunGlow.addColorStop(1, 'rgba(229, 154, 82, 0)');
      ctx.fillStyle = sunGlow;
      ctx.fillRect(0, 0, w, horizonY + 40);

      // Desert ground plane
      const ground = ctx.createLinearGradient(0, horizonY, 0, h);
      ground.addColorStop(0, '#9e6c40');
      ground.addColorStop(0.32, '#7d5230');
      ground.addColorStop(0.7, '#583721');
      ground.addColorStop(1, '#2c1c12');
      ctx.fillStyle = ground;
      ctx.fillRect(0, horizonY, w, h - horizonY);

      // Layered distant sand dunes
      ctx.fillStyle = '#8b5d36';
      ctx.beginPath();
      ctx.moveTo(0, horizonY + 24);
      ctx.quadraticCurveTo(w * 0.2, horizonY - 22, w * 0.42, horizonY + 12);
      ctx.quadraticCurveTo(w * 0.68, horizonY + 34, w * 0.85, horizonY - 8);
      ctx.lineTo(w, horizonY + 14);
      ctx.lineTo(w, horizonY + 80);
      ctx.lineTo(0, horizonY + 80);
      ctx.closePath();
      ctx.fill();

      // Subtle wind-swept sand ripples
      ctx.strokeStyle = 'rgba(240, 201, 130, 0.08)';
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 6; i++) {
        const y = horizonY + 46 + i * (h * 0.095);
        const shift = Math.sin(timeSec * 0.2 + i) * 12;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.bezierCurveTo(w * 0.3, y - 10 + shift * 0.3, w * 0.7, y + 12 - shift * 0.3, w, y - 4);
        ctx.stroke();
      }
    }

    drawBackgroundDecorations(ctx, timeSec) {
      const w = this.width;
      const horizonY = this.height * 0.34;

      // Distant weathered pyramids / monolith silhouettes
      const drawPyramid = (x, baseW, height, shadeLeft, shadeRight) => {
        ctx.fillStyle = shadeLeft;
        ctx.beginPath();
        ctx.moveTo(x, horizonY - height);
        ctx.lineTo(x - baseW * 0.5, horizonY + 6);
        ctx.lineTo(x + baseW * 0.06, horizonY + 6);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = shadeRight;
        ctx.beginPath();
        ctx.moveTo(x, horizonY - height);
        ctx.lineTo(x + baseW * 0.06, horizonY + 6);
        ctx.lineTo(x + baseW * 0.5, horizonY + 6);
        ctx.closePath();
        ctx.fill();
      };

      drawPyramid(w * 0.16, 150, 74, '#6d472c', '#4f331f');
      drawPyramid(w * 0.84, 180, 92, '#694329', '#472d1b');
      drawPyramid(w * 0.29, 86, 42, '#7d5334', '#5c3c24');

      // Sandstone court corner braziers with flickering fire
      const brazierOffset = Math.min(w * 0.41, this.baseRadius * 1.95);
      const brazierPositions = [
        { x: this.centerX - brazierOffset, y: this.centerY - this.baseRadius * 0.55 },
        { x: this.centerX + brazierOffset, y: this.centerY - this.baseRadius * 0.55 },
        { x: this.centerX - brazierOffset * 0.92, y: this.centerY + this.baseRadius * 0.72 },
        { x: this.centerX + brazierOffset * 0.92, y: this.centerY + this.baseRadius * 0.72 }
      ];

      for (let i = 0; i < brazierPositions.length; i++) {
        const b = brazierPositions[i];
        const flicker = 0.82 + 0.18 * Math.sin(timeSec * 8 + i * 2.1);

        // Ground shadow
        ctx.fillStyle = 'rgba(20, 11, 6, 0.42)';
        ctx.beginPath();
        ctx.ellipse(b.x, b.y + 18, 22, 8, 0, 0, TAU);
        ctx.fill();

        // Stone pedestal
        ctx.fillStyle = '#8e623a';
        ctx.strokeStyle = '#3a2414';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(b.x - 13, b.y - 4, 26, 22, 3);
        ctx.fill();
        ctx.stroke();

        // Bowl
        ctx.fillStyle = '#5a3a22';
        ctx.beginPath();
        ctx.ellipse(b.x, b.y - 4, 15, 6, 0, 0, TAU);
        ctx.fill();
        ctx.stroke();

        // Warm fire glow
        const fireGlow = ctx.createRadialGradient(b.x, b.y - 12, 2, b.x, b.y - 10, 44 * flicker);
        fireGlow.addColorStop(0, 'rgba(255, 200, 92, 0.55)');
        fireGlow.addColorStop(1, 'rgba(255, 130, 40, 0)');
        ctx.fillStyle = fireGlow;
        ctx.beginPath();
        ctx.arc(b.x, b.y - 10, 44 * flicker, 0, TAU);
        ctx.fill();

        // Flame core
        ctx.fillStyle = '#ffb84d';
        ctx.beginPath();
        ctx.moveTo(b.x, b.y - 26 * flicker);
        ctx.quadraticCurveTo(b.x + 10, b.y - 8, b.x, b.y - 2);
        ctx.quadraticCurveTo(b.x - 10, b.y - 8, b.x, b.y - 26 * flicker);
        ctx.fill();
      }
    }

    drawAncientObelisks(ctx, timeSec) {
      const cx = this.centerX;
      const cy = this.centerY;
      const r = this.baseRadius;
      const offsetX = Math.min(this.width * 0.44, r * 1.65);

      const drawObelisk = (x, baseY, height, width, side) => {
        // Long cast shadow across desert floor
        ctx.fillStyle = 'rgba(24, 13, 7, 0.34)';
        ctx.beginPath();
        ctx.moveTo(x - width * 0.5, baseY);
        ctx.lineTo(x + width * 0.5, baseY);
        ctx.lineTo(x + side * width * 2.2, baseY + height * 0.24);
        ctx.lineTo(x + side * width * 1.2, baseY + height * 0.28);
        ctx.closePath();
        ctx.fill();

        const topY = baseY - height;
        const capH = width * 0.9;
        const topW = width * 0.62;

        // Left sunlit sandstone face
        ctx.fillStyle = '#b98350';
        ctx.beginPath();
        ctx.moveTo(x - topW * 0.5, topY + capH);
        ctx.lineTo(x, topY + capH);
        ctx.lineTo(x, baseY);
        ctx.lineTo(x - width * 0.5, baseY);
        ctx.closePath();
        ctx.fill();

        // Right shaded sandstone face
        ctx.fillStyle = '#754b2c';
        ctx.beginPath();
        ctx.moveTo(x, topY + capH);
        ctx.lineTo(x + topW * 0.5, topY + capH);
        ctx.lineTo(x + width * 0.5, baseY);
        ctx.lineTo(x, baseY);
        ctx.closePath();
        ctx.fill();

        // Pyramidion cap (gold-tipped)
        ctx.fillStyle = '#e5be6a';
        ctx.beginPath();
        ctx.moveTo(x, topY);
        ctx.lineTo(x - topW * 0.5, topY + capH);
        ctx.lineTo(x, topY + capH);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#9c7233';
        ctx.beginPath();
        ctx.moveTo(x, topY);
        ctx.lineTo(x, topY + capH);
        ctx.lineTo(x + topW * 0.5, topY + capH);
        ctx.closePath();
        ctx.fill();

        // Carved glowing rune bands
        const glow = 0.45 + 0.35 * Math.sin(timeSec * 2 + x * 0.01);
        ctx.strokeStyle = `rgba(92, 225, 230, ${glow})`;
        ctx.lineWidth = 1.6;
        for (let i = 1; i <= 4; i++) {
          const bandY = topY + capH + (height - capH) * (i / 5.2);
          ctx.beginPath();
          ctx.moveTo(x - width * 0.28, bandY);
          ctx.lineTo(x + width * 0.28, bandY);
          ctx.stroke();
        }
      };

      // Flanking primary obelisks
      drawObelisk(cx - offsetX, cy + r * 0.14, r * 1.15, 36, -1);
      drawObelisk(cx + offsetX, cy + r * 0.14, r * 1.15, 36, 1);
    }

    drawStonePlatforms(ctx) {
      const cx = this.centerX;
      const cy = this.centerY;
      const r = this.baseRadius;

      // Stepped sandstone court dais (outer octagon + inner stone circle)
      const drawOctagon = (radius, fill, stroke, offsetY = 0) => {
        ctx.fillStyle = fill;
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * TAU + Math.PI / 8;
          const px = cx + Math.cos(a) * radius;
          const py = cy + offsetY + Math.sin(a) * radius;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      };

      // Lower terrace shadow
      drawOctagon(r + 74, 'rgba(24, 13, 7, 0.45)', 'transparent', 10);
      // Lower sandstone platform
      drawOctagon(r + 70, '#8a5d37', 'rgba(235, 194, 128, 0.3)', 0);
      // Upper stepped platform
      drawOctagon(r + 48, '#a37144', 'rgba(240, 205, 140, 0.42)', 0);

      // Radial flagstone joints
      ctx.strokeStyle = 'rgba(54, 33, 18, 0.42)';
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU + Math.PI / 8;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * (r + 22), cy + Math.sin(a) * (r + 22));
        ctx.lineTo(cx + Math.cos(a) * (r + 70), cy + Math.sin(a) * (r + 70));
        ctx.stroke();
      }
    }

    drawCollectorRings(ctx, timeSec) {
      const cx = this.centerX;
      const cy = this.centerY;
      const r = this.baseRadius;
      const pulse = 0.55 + 0.45 * Math.sin(timeSec * 2.2);

      // Outer inlaid collector ring
      ctx.strokeStyle = `rgba(228, 188, 106, ${0.28 + 0.16 * pulse})`;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, cy, r + 59, 0, TAU);
      ctx.stroke();

      // Segmented energy arc collectors
      ctx.strokeStyle = `rgba(92, 225, 230, ${0.22 + 0.25 * pulse})`;
      ctx.lineWidth = 2.5;
      for (let i = 0; i < 4; i++) {
        const start = i * (Math.PI / 2) + 0.28 + timeSec * 0.12;
        ctx.beginPath();
        ctx.arc(cx, cy, r + 39, start, start + 0.95);
        ctx.stroke();
      }
    }

    drawCentrifugeBase(ctx) {
      const cx = this.centerX;
      const cy = this.centerY;
      const r = this.baseRadius;

      // Crosshair axes inlaid in brass
      ctx.strokeStyle = 'rgba(92, 225, 230, 0.14)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx - r - 56, cy);
      ctx.lineTo(cx + r + 56, cy);
      ctx.moveTo(cx, cy - r - 56);
      ctx.lineTo(cx, cy + r + 56);
      ctx.stroke();

      // Recessed dark-basalt centrifuge basin
      const platterGrad = ctx.createRadialGradient(cx, cy, r * 0.25, cx, cy, r + 22);
      platterGrad.addColorStop(0, '#2a221c');
      platterGrad.addColorStop(1, '#120d0a');
      ctx.fillStyle = platterGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, r + 22, 0, TAU);
      ctx.fill();
    }

    drawRotatingObeliskRing(ctx) {
      const cx = this.centerX;
      const cy = this.centerY;
      const r = this.baseRadius;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(this.angle);

      // Stone ring body
      ctx.strokeStyle = '#2b3242';
      ctx.lineWidth = 34;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      ctx.stroke();

      // Brass rims
      ctx.strokeStyle = 'rgba(228, 188, 106, 0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, r + 17, 0, TAU);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, r - 17, 0, TAU);
      ctx.stroke();

      // Glyph / ore slots migrating outward by density
      for (const slot of this.slots) {
        const a = slot.angleOffset;
        const oreRadius = r + (slot.radialOffset || 0);
        const sx = Math.cos(a) * oreRadius;
        const sy = Math.sin(a) * oreRadius;

        // Subtle spoke connecting migrated ore back to the main ring
        if (slot.radialOffset > 2) {
          ctx.strokeStyle = slot.ore ? `${slot.ore.color}55` : 'rgba(228, 188, 106, 0.28)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          ctx.lineTo(sx, sy);
          ctx.stroke();
        }

        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(a + Math.PI / 2);

        // Slot housing tinted by ore type (or pulsing red on rail-charge conflict)
        const ore = slot.ore;
        const isConflict = this.conflictIndices && this.conflictIndices.has(slot.index);
        ctx.fillStyle = isConflict
          ? 'rgba(232, 93, 93, 0.35)'
          : slot.etched
            ? 'rgba(92, 225, 230, 0.22)'
            : 'rgba(10, 12, 18, 0.85)';
        ctx.strokeStyle = isConflict
          ? '#ff6b6b'
          : slot.etched
            ? '#5ce1e6'
            : slot.flash > 0
              ? '#e4bc6a'
              : ore
                ? ore.color
                : 'rgba(228, 188, 106, 0.55)';
        ctx.lineWidth = isConflict ? 2.8 : slot.etched ? 2.2 : 1.8;

        const w = 24;
        const h = 24;
        ctx.beginPath();
        ctx.roundRect(-w / 2, -h / 2, w, h, 4);
        ctx.fill();
        ctx.stroke();

        // Etched rune symbol or colored ore node core
        if (slot.etched || slot.flash > 0) {
          ctx.strokeStyle = slot.etched ? '#5ce1e6' : `rgba(228, 188, 106, ${slot.flash})`;
          ctx.lineWidth = 2;
          this.drawGlyph(ctx, slot.glyphSeed, 6.5);
        } else if (ore) {
          if (ore.mixed) {
            // Split dual-color core for mixed ores
            ctx.fillStyle = ore.color;
            ctx.beginPath();
            ctx.arc(0, 0, 5.5, Math.PI * 0.5, Math.PI * 1.5);
            ctx.fill();
            ctx.fillStyle = ore.secondaryColor;
            ctx.beginPath();
            ctx.arc(0, 0, 5.5, -Math.PI * 0.5, Math.PI * 0.5);
            ctx.fill();
          } else {
            ctx.fillStyle = ore.color;
            ctx.beginPath();
            ctx.arc(0, 0, 5, 0, TAU);
            ctx.fill();
          }
          // Subtle charge label inside un-etched ore node
          ctx.fillStyle = '#0d0906';
          ctx.font = '700 7px "Segoe UI", system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(ore.charge, 0, 0.5);
        } else {
          // Subtle un-etched guide notch
          ctx.fillStyle = 'rgba(228, 188, 106, 0.35)';
          ctx.beginPath();
          ctx.arc(0, 0, 2.5, 0, TAU);
          ctx.fill();
        }

        ctx.restore();
      }

      ctx.restore();
    }

    drawGlyph(ctx, seed, s) {
      ctx.beginPath();
      switch (seed % 4) {
        case 0: // Diamond
          ctx.moveTo(0, -s);
          ctx.lineTo(s * 0.8, 0);
          ctx.lineTo(0, s);
          ctx.lineTo(-s * 0.8, 0);
          ctx.closePath();
          break;
        case 1: // Hourglass
          ctx.moveTo(-s * 0.7, -s);
          ctx.lineTo(s * 0.7, -s);
          ctx.lineTo(-s * 0.7, s);
          ctx.lineTo(s * 0.7, s);
          ctx.closePath();
          break;
        case 2: // Obelisk spire
          ctx.moveTo(0, -s);
          ctx.lineTo(s * 0.55, s * 0.65);
          ctx.lineTo(0, s);
          ctx.lineTo(-s * 0.55, s * 0.65);
          ctx.closePath();
          ctx.moveTo(0, -s * 0.3);
          ctx.lineTo(0, s * 0.6);
          break;
        default: // Crossed rune
          ctx.moveTo(-s * 0.7, 0);
          ctx.lineTo(s * 0.7, 0);
          ctx.moveTo(0, -s);
          ctx.lineTo(0, s);
          ctx.moveTo(-s * 0.45, -s * 0.55);
          ctx.lineTo(s * 0.45, -s * 0.55);
          break;
      }
      ctx.stroke();
    }

    drawTwoNodeCentrifuge(ctx, timeSec) {
      const cx = this.centerX;
      const cy = this.centerY;
      const armLen = this.baseRadius * 0.72;
      const drumRadius = Math.max(18, this.baseRadius * 0.135);
      const etchedRatio = this.slots.length > 0
        ? this.slots.filter((s) => s.etched).length / this.slots.length
        : 0;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(this.angle);

      // Connecting twin truss rails linking central mechanism to density drums
      const lvl = this.levels[this.selectedLevelIndex];
      const isQuad = lvl && lvl.quadDrums;
      const railAxes = isQuad ? [0, Math.PI / 2] : [0];
      const railHalfGap = 9;

      for (const axis of railAxes) {
        ctx.save();
        ctx.rotate(axis);

        ctx.strokeStyle = '#c89b52';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-armLen, -railHalfGap);
        ctx.lineTo(armLen, -railHalfGap);
        ctx.moveTo(-armLen, railHalfGap);
        ctx.lineTo(armLen, railHalfGap);
        ctx.stroke();

        // Inner dark iron backing behind rails
        ctx.strokeStyle = 'rgba(20, 14, 10, 0.7)';
        ctx.lineWidth = 2;
        const rungs = 6;
        for (let i = -rungs; i <= rungs; i++) {
          const rx = (i / rungs) * (armLen - drumRadius * 0.6);
          if (Math.abs(rx) < this.baseRadius * 0.24) continue;
          ctx.beginPath();
          ctx.moveTo(rx, -railHalfGap);
          ctx.lineTo(rx, railHalfGap);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Two opposing density drums (Node A & Node B)
      const drumPositions = [-armLen, armLen];
      for (let i = 0; i < drumPositions.length; i++) {
        const dx = drumPositions[i];
        const pulse = 0.7 + 0.3 * Math.sin(timeSec * 3.2 + i * Math.PI);

        // Soft collector arc aura around each drum
        const aura = ctx.createRadialGradient(dx, 0, drumRadius * 0.3, dx, 0, drumRadius * 1.9);
        aura.addColorStop(0, `rgba(92, 225, 230, ${0.22 * pulse})`);
        aura.addColorStop(1, 'rgba(92, 225, 230, 0)');
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(dx, 0, drumRadius * 1.9, 0, TAU);
        ctx.fill();

        // Outer brass housing ring
        ctx.fillStyle = '#1f1914';
        ctx.strokeStyle = '#e4bc6a';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(dx, 0, drumRadius, 0, TAU);
        ctx.fill();
        ctx.stroke();

        // Density fluid / energy fill ring
        ctx.strokeStyle = `rgba(92, 225, 230, ${0.55 + 0.45 * pulse})`;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(dx, 0, drumRadius - 6, -Math.PI / 2, -Math.PI / 2 + TAU * Math.max(0.12, etchedRatio));
        ctx.stroke();

        // Drum end-cap hub colored by assigned drum ore
        const drumOre = this.drumNodes && this.drumNodes[i] ? this.drumNodes[i].ore : null;
        ctx.fillStyle = drumOre ? drumOre.color : '#a37144';
        ctx.beginPath();
        ctx.arc(dx, 0, drumRadius * 0.42, 0, TAU);
        ctx.fill();

        if (drumOre) {
          const sign = this.drumNodes[i].chargePolarity > 0 ? '+' : '−';
          ctx.fillStyle = '#140e0a';
          ctx.font = '700 9px "Segoe UI", system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(`${sign}${drumOre.density.toFixed(1)}`, dx, 0.5);
        }
      }

      // Central rotating gear ring around core obelisk
      const gearOuter = this.baseRadius * 0.36;
      const gearInner = this.baseRadius * 0.31;
      const teeth = 12;
      ctx.fillStyle = '#2d231b';
      ctx.strokeStyle = 'rgba(228, 188, 106, 0.72)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let i = 0; i < teeth * 2; i++) {
        const a = (i / (teeth * 2)) * TAU;
        const rad = i % 2 === 0 ? gearOuter : gearInner;
        const px = Math.cos(a) * rad;
        const py = Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.restore();
    }

    drawCoreObelisk(ctx, timeSec) {
      const cx = this.centerX;
      const cy = this.centerY;
      const s = this.baseRadius * 0.28;
      const glow = 0.65 + 0.35 * Math.sin(timeSec * 2.4);

      ctx.save();
      ctx.translate(cx, cy);

      // Soft energy halo
      const halo = ctx.createRadialGradient(0, 0, 4, 0, 0, s * 2.1);
      halo.addColorStop(0, `rgba(92, 225, 230, ${0.22 * glow})`);
      halo.addColorStop(1, 'rgba(92, 225, 230, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, s * 2.1, 0, TAU);
      ctx.fill();

      // Octagonal obsidian core
      ctx.fillStyle = '#141821';
      ctx.strokeStyle = 'rgba(228, 188, 106, 0.7)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU + Math.PI / 8;
        const px = Math.cos(a) * s;
        const py = Math.sin(a) * s;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Center diamond crystal
      ctx.fillStyle = `rgba(92, 225, 230, ${0.7 + 0.3 * glow})`;
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.42);
      ctx.lineTo(s * 0.28, 0);
      ctx.lineTo(0, s * 0.42);
      ctx.lineTo(-s * 0.28, 0);
      ctx.closePath();
      ctx.fill();

      ctx.restore();
    }

    drawStylus(ctx) {
      const cx = this.centerX;
      const cy = this.centerY;
      const r = this.baseRadius;
      const active = this.pulseTimer > 0;
      const tipY = cy - r - (active ? 6 : 16);
      const baseY = tipY - 34;

      // Vertical alignment beam during pulse
      if (active) {
        const alpha = this.pulseTimer / 0.16;
        ctx.strokeStyle = `rgba(92, 225, 230, ${alpha})`;
        ctx.lineWidth = 6 * alpha;
        ctx.beginPath();
        ctx.moveTo(cx, tipY);
        ctx.lineTo(cx, cy - r + 18);
        ctx.stroke();
      }

      // Stylus triangle pointer
      ctx.fillStyle = active ? '#5ce1e6' : '#e4bc6a';
      ctx.strokeStyle = '#0b0d12';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx, tipY + 14);
      ctx.lineTo(cx - 12, baseY + 10);
      ctx.lineTo(cx + 12, baseY + 10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    drawParticles(ctx) {
      for (const p of this.particles) {
        const alpha = Math.max(0, p.life / p.maxLife);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    drawFloatingTexts(ctx) {
      ctx.textAlign = 'center';
      ctx.font = '700 14px "Segoe UI", system-ui, sans-serif';
      for (const ft of this.floatingTexts) {
        const alpha = Math.max(0, ft.life / ft.maxLife);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, ft.x, ft.y);
      }
      ctx.globalAlpha = 1;
    }
  }

  const canvas = document.getElementById('game-canvas');
  if (canvas) {
    new ObeliskCentrifugeGame(canvas);
  }
})();
