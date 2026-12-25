(() => {
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const levelEl = document.getElementById("level");
  const scoreEl = document.getElementById("score");
  const bestEl = document.getElementById("best");
  const heatFillEl = document.getElementById("heat-fill");
  const kilnTempEl = document.getElementById("kiln-temp");
  const kilnFillEl = document.getElementById("kiln-fill");
  const tempDownBtn = document.getElementById("temp-down");
  const tempUpBtn = document.getElementById("temp-up");
  const restartBtn = document.getElementById("restart-btn");
  const overlayEl = document.getElementById("overlay");
  const overlayTitleEl = document.getElementById("overlay-title");
  const overlaySubEl = document.getElementById("overlay-sub");
  const howToPlayEl = document.getElementById("how-to-play");
  const startBtn = document.getElementById("start-btn");

  const W = canvas.width;
  const H = canvas.height;
  const FLOOR_Y = 472;

  // Game state
  let mode = "title"; // "title" | "playing" | "levelclear" | "gameover"
  let currentLevel = 1;
  let score = 0;
  let best = Number(localStorage.getItem("frost_vault_best") || 0);
  let heat = 100;
  let elapsed = 0;
  let shake = 0;
  let lastTime = performance.now();

  // Pyrometer / Kiln temperature (400°C - 1200°C, optimal 650°C - 900°C)
  let kilnTemp = 750;
  let targetKilnTemp = 750;

  function updateKilnHud() {
    const roundedTemp = Math.round(kilnTemp);
    kilnTempEl.textContent = `${roundedTemp}°C`;
    const kilnPct = Math.max(0, Math.min(100, ((kilnTemp - 400) / 800) * 100));
    kilnFillEl.style.width = `${kilnPct}%`;
    if (kilnTemp < 650) {
      kilnTempEl.style.color = "#7fd8ff";
      kilnFillEl.style.background = "linear-gradient(90deg, #3da9fc, #7fd8ff)";
      kilnFillEl.style.boxShadow = "0 0 10px rgba(92, 200, 255, 0.65)";
    } else if (kilnTemp <= 900) {
      kilnTempEl.style.color = "#ffd166";
      kilnFillEl.style.background = "linear-gradient(90deg, #ff9f1c, #ffd166)";
      kilnFillEl.style.boxShadow = "0 0 10px rgba(255, 183, 3, 0.65)";
    } else {
      kilnTempEl.style.color = "#ff6b4a";
      kilnFillEl.style.background = "linear-gradient(90deg, #ff5a36, #ff8566)";
      kilnFillEl.style.boxShadow = "0 0 10px rgba(255, 90, 54, 0.7)";
    }
  }

  function adjustKilnTemp(delta) {
    targetKilnTemp = Math.max(400, Math.min(1200, targetKilnTemp + delta));
    if (mode !== "playing") {
      kilnTemp = targetKilnTemp;
      updateKilnHud();
    }
  }

  tempDownBtn.addEventListener("click", () => adjustKilnTemp(-50));
  tempUpBtn.addEventListener("click", () => adjustKilnTemp(50));

  bestEl.textContent = best;

  // Input
  const keys = new Set();
  let jumpBuffer = 0;

  window.addEventListener("keydown", (e) => {
    const code = e.code;
    const key = e.key;
    if (
      ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(code) ||
      ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "].includes(key)
    ) {
      e.preventDefault();
    }

    if (mode === "title" && (code === "ArrowLeft" || code === "ArrowRight" || key === "ArrowLeft" || key === "ArrowRight")) {
      startGame();
    }

    if (!keys.has(code) && (code === "Space" || code === "ArrowUp" || code === "KeyW" || key === "ArrowUp" || key === " ")) {
      jumpBuffer = 0.14;
    }
    if (!keys.has(code) && (code === "KeyC" || code === "ShiftLeft" || code === "ShiftRight")) {
      cyclePlayerColor();
    }

    if (code >= "Digit1" && code <= "Digit6") {
      setPlayerColor(Number(code.replace("Digit", "")) - 1);
    }

    if (code === "KeyQ") adjustKilnTemp(-50);
    if (code === "KeyE") adjustKilnTemp(50);

    keys.add(code);
    if (key.startsWith("Arrow")) keys.add(key);

    if (code === "KeyR" && mode === "gameover") {
      startGame();
    }
  });

  window.addEventListener("keyup", (e) => {
    keys.delete(e.code);
    if (e.key.startsWith("Arrow")) keys.delete(e.key);
  });

  startBtn.addEventListener("click", () => {
    if (mode === "levelclear") startGame(2);
    else startGame(1);
  });

  restartBtn.addEventListener("click", () => startGame(1));

  // World platforms
  const platforms = [
    { x: 0, y: FLOOR_Y, w: W, h: H - FLOOR_Y, isFloor: true },
    { x: 96, y: 368, w: 190, h: 22 },
    { x: 674, y: 368, w: 190, h: 22 },
    { x: 360, y: 298, w: 240, h: 22 },
    { x: 160, y: 212, w: 150, h: 20 },
    { x: 650, y: 212, w: 150, h: 20 },
  ];

  // Background snow particles
  const snowflakes = Array.from({ length: 85 }, () => ({
    x: Math.random() * W,
    y: Math.random() * H,
    r: 1 + Math.random() * 2.4,
    vy: 18 + Math.random() * 34,
    vx: -12 + Math.random() * 24,
    a: 0.25 + Math.random() * 0.55,
  }));

  // Decorative ceiling icicles
  const ceilingIcicles = [];
  for (let x = 22; x < W - 20; x += 26 + Math.random() * 22) {
    ceilingIcicles.push({
      x,
      w: 8 + Math.random() * 14,
      h: 22 + Math.random() * 48,
    });
  }

  // Colorful frost valves for Level 1 (easy 3-valve color puzzle)
  const frostValves = [
    { x: 96, y: 422, r: 22, color: "#ff5c8a", glow: "rgba(255, 92, 138, 0.45)", speed: 0.9, phase: 0.2, open: false, openAnim: 0, shake: 0 },
    { x: 192, y: 318, r: 22, color: "#2de2e6", glow: "rgba(45, 226, 230, 0.45)", speed: -1.1, phase: 1.4, open: false, openAnim: 0, shake: 0 },
    { x: 856, y: 422, r: 22, color: "#ffbe0b", glow: "rgba(255, 190, 11, 0.45)", speed: 1.3, phase: 2.1, open: false, openAnim: 0, shake: 0 },
  ];

  // Moving ice cracks gliding across the vault floor
  const iceCracks = [
    { x: 340, minX: 290, maxX: 460, w: 56, vx: 85, phase: 0 },
    { x: 600, minX: 500, maxX: 650, w: 56, vx: -95, phase: Math.PI },
  ];

  // Basic ice spike obstacles for Level 1 (wide spacing, easy jumps)
  const iceObstacles = [
    { x: 255, y: FLOOR_Y, w: 48, h: 24 },
    { x: 660, y: FLOOR_Y, w: 48, h: 24 },
  ];

  // Angled bumper walls that bounce falling icicle projectiles
  const bumpers = [
    { x1: 230, y1: 120, x2: 330, y2: 175, hit: 0 },
    { x1: 730, y1: 120, x2: 630, y2: 175, hit: 0 },
    { x1: 390, y1: 245, x2: 470, y2: 205, hit: 0 },
    { x1: 570, y1: 245, x2: 490, y2: 205, hit: 0 },
  ];

  // Fragile cores that must be protected from overheating
  const fragileCores = [
    { x: 132, y: 342, r: 16, stability: 100, phase: 0, shielded: false },
    { x: 828, y: 342, r: 16, stability: 100, phase: Math.PI, shielded: false },
  ];

  // Player
  const player = {
    x: W / 2 - 17,
    y: FLOOR_Y - 46,
    w: 34,
    h: 46,
    vx: 0,
    vy: 0,
    onGround: false,
    coyote: 0,
    facing: 1,
    anim: 0,
    squashX: 1,
    squashY: 1,
    hurtTimer: 0,
    colorIndex: 0,
    scarf: Array.from({ length: 6 }, () => ({ x: W / 2, y: FLOOR_Y - 30 })),
  };

  function cyclePlayerColor() {
    player.colorIndex = (player.colorIndex + 1) % frostValves.length;
    const active = frostValves[player.colorIndex];
    sfx.switchColor();
    emitBurst(player.x + player.w / 2, player.y + player.h / 2, active.color, 8, 95);
  }

  function setPlayerColor(index) {
    if (index >= 0 && index < frostValves.length) {
      player.colorIndex = index;
      const active = frostValves[player.colorIndex];
      sfx.switchColor();
      emitBurst(player.x + player.w / 2, player.y + player.h / 2, active.color, 8, 95);
    }
  }

  // Entities
  let cores = [];
  let shards = [];
  let particles = [];
  let popups = [];
  let coreSpawnTimer = 0;
  let shardSpawnTimer = 0;

  // Simple Web Audio API synthesizer for sound effects
  let audioCtx = null;
  function ensureAudio() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
  }

  function playTone(freq, endFreq, dur, type = "sine", vol = 0.09, delay = 0) {
    ensureAudio();
    if (!audioCtx) return;
    const now = audioCtx.currentTime + delay;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== freq) osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + dur);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  const sfx = {
    jump: () => playTone(220, 440, 0.12, "triangle", 0.08),
    switchColor: () => playTone(520, 620, 0.06, "sine", 0.06),
    collect: () => playTone(660, 990, 0.14, "sine", 0.08),
    valveOpen: () => {
      playTone(440, 660, 0.12, "triangle", 0.09);
      playTone(660, 880, 0.16, "sine", 0.08, 0.08);
    },
    hurt: () => playTone(160, 75, 0.18, "sawtooth", 0.07),
    levelClear: () => {
      playTone(523.25, 523.25, 0.14, "triangle", 0.09, 0);
      playTone(659.25, 659.25, 0.14, "triangle", 0.09, 0.12);
      playTone(783.99, 783.99, 0.14, "triangle", 0.09, 0.24);
      playTone(1046.5, 1046.5, 0.35, "sine", 0.1, 0.36);
    },
  };

  function addPopup(x, y, text, color = "#fff1b8") {
    popups.push({ x, y, text, color, life: 0.9, maxLife: 0.9 });
  }

  function loadLevel(lvl) {
    currentLevel = lvl;
    levelEl.textContent = String(lvl);

    frostValves.length = 0;
    iceObstacles.length = 0;
    iceCracks.length = 0;

    if (lvl === 1) {
      frostValves.push(
        { x: 96, y: 422, r: 22, color: "#ff5c8a", glow: "rgba(255, 92, 138, 0.45)", speed: 0.9, phase: 0.2, open: false, openAnim: 0, shake: 0 },
        { x: 192, y: 318, r: 22, color: "#2de2e6", glow: "rgba(45, 226, 230, 0.45)", speed: -1.1, phase: 1.4, open: false, openAnim: 0, shake: 0 },
        { x: 856, y: 422, r: 22, color: "#ffbe0b", glow: "rgba(255, 190, 11, 0.45)", speed: 1.3, phase: 2.1, open: false, openAnim: 0, shake: 0 }
      );
      iceObstacles.push(
        { x: 255, y: FLOOR_Y, w: 48, h: 24 },
        { x: 660, y: FLOOR_Y, w: 48, h: 24 }
      );
      iceCracks.push(
        { x: 340, minX: 290, maxX: 460, w: 56, vx: 85, phase: 0 },
        { x: 600, minX: 500, maxX: 650, w: 56, vx: -95, phase: Math.PI }
      );
    } else {
      // Level 2: harder 5-valve puzzle & faster moving ice obstacles
      frostValves.push(
        { x: 60, y: 422, r: 21, color: "#ff5c8a", glow: "rgba(255, 92, 138, 0.45)", speed: 1.1, phase: 0.2, open: false, openAnim: 0, shake: 0 },
        { x: 192, y: 318, r: 21, color: "#2de2e6", glow: "rgba(45, 226, 230, 0.45)", speed: -1.3, phase: 1.4, open: false, openAnim: 0, shake: 0 },
        { x: 236, y: 162, r: 19, color: "#ffbe0b", glow: "rgba(255, 190, 11, 0.45)", speed: 1.4, phase: 2.1, open: false, openAnim: 0, shake: 0 },
        { x: 724, y: 162, r: 19, color: "#9b5de5", glow: "rgba(155, 93, 229, 0.45)", speed: 1.2, phase: 0.8, open: false, openAnim: 0, shake: 0 },
        { x: 768, y: 318, r: 21, color: "#00f5a0", glow: "rgba(0, 245, 160, 0.45)", speed: -1.4, phase: 3.0, open: false, openAnim: 0, shake: 0 }
      );
      iceObstacles.push(
        { x: 165, y: FLOOR_Y, w: 48, h: 28 },
        { x: 325, y: FLOOR_Y, w: 48, h: 28 },
        { x: 590, y: FLOOR_Y, w: 48, h: 28 },
        { x: 750, y: FLOOR_Y, w: 48, h: 28 },
        { x: 458, y: 298, w: 44, h: 24 }
      );
      iceCracks.push(
        { x: 240, minX: 215, maxX: 430, w: 56, vx: 135, phase: 0 },
        { x: 540, minX: 490, maxX: 720, w: 56, vx: -145, phase: 1.5 },
        { x: 390, minX: 365, maxX: 595, w: 44, vx: 115, phase: 3.1, y: 298 }
      );
    }
  }

  function startGame(lvl = 1) {
    mode = "playing";
    if (lvl === 1) score = 0;
    heat = 100;
    kilnTemp = 750;
    targetKilnTemp = 750;
    updateKilnHud();
    elapsed = 0;
    shake = 0;

    loadLevel(lvl);

    player.x = W / 2 - player.w / 2;
    player.y = FLOOR_Y - player.h;
    player.vx = 0;
    player.vy = 0;
    player.onGround = true;
    player.coyote = 0;
    player.facing = 1;
    player.hurtTimer = 0;
    player.scarf.forEach((p) => {
      p.x = player.x + player.w / 2;
      p.y = player.y + 18;
    });

    cores = [];
    shards = [];
    particles = [];
    popups = [];
    coreSpawnTimer = 0.2;
    shardSpawnTimer = 1.1;

    frostValves.forEach((v) => {
      v.open = false;
      v.openAnim = 0;
      v.shake = 0;
    });
    fragileCores.forEach((fc) => {
      fc.stability = 100;
      fc.shielded = false;
    });
    player.colorIndex = 0;

    spawnCore();
    spawnCore();

    scoreEl.textContent = "0";
    heatFillEl.style.width = "100%";
    overlayEl.classList.remove("victory");
    overlayEl.classList.add("hidden");
  }

  function endGame(reason) {
    mode = "gameover";
    if (score > best) {
      best = score;
      localStorage.setItem("frost_vault_best", String(best));
      bestEl.textContent = best;
    }
    overlayEl.classList.remove("victory");
    if (howToPlayEl) howToPlayEl.style.display = "none";
    overlayTitleEl.textContent = "GAME OVER";
    overlaySubEl.textContent = `${reason} — Score: ${score}  •  Best: ${best}`;
    startBtn.textContent = "PLAY AGAIN";
    overlayEl.classList.remove("hidden");
  }

  function spawnCore() {
    const plat = platforms[Math.floor(Math.random() * platforms.length)];
    const x = plat.x + 34 + Math.random() * Math.max(20, plat.w - 68);
    const y = plat.y - 30;
    cores.push({
      x,
      y,
      baseY: y,
      r: 12,
      phase: Math.random() * Math.PI * 2,
    });
  }

  function spawnShard() {
    const x = 36 + Math.random() * (W - 72);
    const speed = 220 + Math.min(220, elapsed * 5) + Math.random() * 80;
    shards.push({
      x,
      y: -36,
      w: 16,
      h: 34,
      vx: 0,
      vy: speed,
      warning: 0.45,
      bounces: 0,
    });
  }

  function emitBurst(x, y, color, count = 14, speed = 170) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 40 + Math.random() * speed;
      particles.push({
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s - 40,
        life: 0.35 + Math.random() * 0.35,
        maxLife: 0.7,
        r: 2 + Math.random() * 3.5,
        color,
      });
    }
  }

  function update(dt) {
    // Always animate ambient snow
    for (const f of snowflakes) {
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      if (f.y > H + 10) {
        f.y = -10;
        f.x = Math.random() * W;
      }
      if (f.x < -10) f.x = W + 10;
      if (f.x > W + 10) f.x = -10;
    }

    if (mode !== "playing") {
      // Gentle idle animation on title screen
      player.anim += dt * 3;
      updateScarf(dt);
      return;
    }

    elapsed += dt;
    if (shake > 0) shake = Math.max(0, shake - dt * 24);
    if (player.hurtTimer > 0) player.hurtTimer -= dt;
    if (jumpBuffer > 0) jumpBuffer -= dt;

    // Smoothly approach pyrometer setpoint
    kilnTemp += (targetKilnTemp - kilnTemp) * Math.min(1, dt * 4);
    updateKilnHud();

    // Heat drains gradually, faster over time (optimal kiln slows drain)
    const kilnFactor = kilnTemp >= 650 && kilnTemp <= 900 ? 0.65 : kilnTemp < 650 ? 1.25 : 1.15;
    const drain = (3.2 + Math.min(3.5, elapsed * 0.05)) * kilnFactor;
    heat = Math.max(0, heat - drain * dt);
    if (heat <= 0) {
      endGame("Your core heat reached zero");
      return;
    }

    // Horizontal movement
    const left = keys.has("ArrowLeft") || keys.has("KeyA");
    const right = keys.has("ArrowRight") || keys.has("KeyD");
    const moveDir = (right ? 1 : 0) - (left ? 1 : 0);

    const accel = player.onGround ? 2200 : 1500;
    const maxSpeed = 310;
    if (moveDir !== 0) {
      player.vx += moveDir * accel * dt;
      player.facing = moveDir;
      player.anim += dt * 11;
    } else {
      const friction = player.onGround ? 1900 : 600;
      if (Math.abs(player.vx) <= friction * dt) player.vx = 0;
      else player.vx -= Math.sign(player.vx) * friction * dt;
      player.anim += dt * 2.5;
    }
    player.vx = Math.max(-maxSpeed, Math.min(maxSpeed, player.vx));

    // Coyote time & Jump buffer
    if (player.onGround) player.coyote = 0.12;
    else player.coyote = Math.max(0, player.coyote - dt);

    if (jumpBuffer > 0 && player.coyote > 0) {
      player.vy = -575;
      player.onGround = false;
      player.coyote = 0;
      jumpBuffer = 0;
      player.squashX = 0.8;
      player.squashY = 1.24;
      sfx.jump();
      emitBurst(player.x + player.w / 2, player.y + player.h, "#bde8ff", 6, 90);
    }

    // Gravity
    const prevBottom = player.y + player.h;
    player.vy += 1420 * dt;
    player.vy = Math.min(820, player.vy);

    // Move & collide
    player.x += player.vx * dt;
    if (player.x < 12) {
      player.x = 12;
      player.vx = 0;
    } else if (player.x + player.w > W - 12) {
      player.x = W - 12 - player.w;
      player.vx = 0;
    }

    const wasGround = player.onGround;
    player.onGround = false;
    player.y += player.vy * dt;

    for (const p of platforms) {
      const overlapsX = player.x + player.w > p.x && player.x < p.x + p.w;
      if (p.isFloor) {
        if (player.y + player.h >= p.y) {
          player.y = p.y - player.h;
          player.vy = 0;
          player.onGround = true;
        }
      } else if (
        overlapsX &&
        player.vy >= 0 &&
        prevBottom <= p.y + 8 &&
        player.y + player.h >= p.y
      ) {
        player.y = p.y - player.h;
        player.vy = 0;
        player.onGround = true;
      }
    }

    if (!wasGround && player.onGround) {
      player.squashX = 1.22;
      player.squashY = 0.82;
    }

    player.squashX += (1 - player.squashX) * Math.min(1, dt * 12);
    player.squashY += (1 - player.squashY) * Math.min(1, dt * 12);

    updateScarf(dt);

    // Spawners
    coreSpawnTimer -= dt;
    if (coreSpawnTimer <= 0 && cores.length < 4) {
      spawnCore();
      coreSpawnTimer = 2.0 + Math.random() * 1.4;
    }

    shardSpawnTimer -= dt;
    if (shardSpawnTimer <= 0) {
      spawnShard();
      const base = Math.max(0.55, 1.5 - elapsed * 0.02);
      shardSpawnTimer = base + Math.random() * 0.5;
    }

    // Update cores
    const px = player.x + player.w / 2;
    const py = player.y + player.h / 2;
    for (let i = cores.length - 1; i >= 0; i--) {
      const c = cores[i];
      c.phase += dt * 4;
      c.y = c.baseY + Math.sin(c.phase) * 5;
      const dist = Math.hypot(px - c.x, py - c.y);
      if (dist < c.r + 24) {
        score += 10;
        heat = Math.min(100, heat + 18);
        scoreEl.textContent = String(score);
        sfx.collect();
        addPopup(c.x, c.y - 12, "+10", "#ffd166");
        emitBurst(c.x, c.y, "#ffcb57", 16, 190);
        cores.splice(i, 1);
      }
    }

    // Update frost valves (match player color to open)
    const activeColor = frostValves[player.colorIndex].color;
    let allOpen = true;
    for (const v of frostValves) {
      if (v.shake > 0) v.shake = Math.max(0, v.shake - dt * 6);
      if (v.open) {
        v.openAnim = Math.min(1, v.openAnim + dt * 3);
        continue;
      }
      allOpen = false;
      const dist = Math.hypot(px - v.x, py - v.y);
      if (dist < v.r + 30) {
        if (activeColor === v.color) {
          v.open = true;
          score += 25;
          heat = Math.min(100, heat + 15);
          scoreEl.textContent = String(score);
          sfx.valveOpen();
          addPopup(v.x, v.y - 26, "+25", v.color);
          emitBurst(v.x, v.y, v.color, 20, 210);
        } else if (v.shake <= 0.05) {
          v.shake = 0.45;
        }
      }
    }
    if (allOpen) {
      score += 50;
      heat = 100;
      scoreEl.textContent = String(score);
      if (score > best) {
        best = score;
        localStorage.setItem("frost_vault_best", String(best));
        bestEl.textContent = best;
      }
      emitBurst(W / 2, H / 2 - 40, "#fff1b8", 28, 250);
      sfx.levelClear();
      if (currentLevel === 1) {
        mode = "levelclear";
        overlayEl.classList.remove("victory");
        if (howToPlayEl) howToPlayEl.style.display = "none";
        overlayTitleEl.textContent = "LEVEL 1 CLEAR!";
        overlaySubEl.textContent = `Ready for Level 2: Harder 5-valve puzzle & faster ice cracks`;
        startBtn.textContent = "NEXT LEVEL";
      } else {
        mode = "gameover";
        overlayEl.classList.add("victory");
        if (howToPlayEl) howToPlayEl.style.display = "none";
        overlayTitleEl.textContent = "VICTORY!";
        overlaySubEl.textContent = `Both levels complete! Final Score: ${score}  •  Best: ${best}`;
        startBtn.textContent = "PLAY AGAIN";
        emitBurst(W * 0.25, H * 0.35, "#ff5c8a", 22, 260);
        emitBurst(W * 0.5, H * 0.28, "#ffd166", 26, 280);
        emitBurst(W * 0.75, H * 0.35, "#2de2e6", 22, 260);
      }
      overlayEl.classList.remove("hidden");
      return;
    }

    // Update fragile cores (overheat if kiln > 900°C; player proximity cools & shields them)
    for (const fc of fragileCores) {
      fc.phase += dt * 3.5;
      const dist = Math.hypot(px - fc.x, py - fc.y);
      fc.shielded = dist < fc.r + 38;

      if (kilnTemp > 900 && !fc.shielded) {
        const overheatRate = 10 + ((kilnTemp - 900) / 300) * 18;
        fc.stability = Math.max(0, fc.stability - overheatRate * dt);
        if (fc.stability <= 0) {
          emitBurst(fc.x, fc.y, "#ff5a36", 26, 240);
          shake = 12;
          endGame("A fragile core overheated");
          return;
        }
      } else {
        const recoverRate = fc.shielded ? 22 : 8;
        fc.stability = Math.min(100, fc.stability + recoverRate * dt);
      }
    }

    // Update moving ice cracks and check player collision
    for (const c of iceCracks) {
      c.phase += dt * 5;
      c.x += c.vx * dt;
      if (c.x < c.minX) {
        c.x = c.minX;
        c.vx = Math.abs(c.vx);
      } else if (c.x + c.w > c.maxX) {
        c.x = c.maxX - c.w;
        c.vx = -Math.abs(c.vx);
      }

      if (
        player.hurtTimer <= 0 &&
        player.onGround &&
        player.y + player.h >= (c.y || FLOOR_Y) - 4 &&
        player.y + player.h <= (c.y || FLOOR_Y) + 12 &&
        player.x + player.w - 6 > c.x &&
        player.x + 6 < c.x + c.w
      ) {
        heat = Math.max(0, heat - 15);
        player.hurtTimer = 0.7;
        player.vy = -340;
        shake = 8;
        sfx.hurt();
        emitBurst(c.x + c.w / 2, FLOOR_Y, "#6ce5ff", 14, 175);
        if (heat <= 0) {
          endGame("Fell into a moving ice crack");
          return;
        }
      }
    }

    // Check collision with angled bumper walls (solid bounce)
    const pCx = player.x + player.w / 2;
    const pCy = player.y + player.h / 2;
    const pRadius = 18;
    for (const b of bumpers) {
      const abx = b.x2 - b.x1;
      const aby = b.y2 - b.y1;
      const abLenSq = abx * abx + aby * aby;
      const t = Math.max(0, Math.min(1, ((pCx - b.x1) * abx + (pCy - b.y1) * aby) / abLenSq));
      const cx = b.x1 + abx * t;
      const cy = b.y1 + aby * t;
      const dx = pCx - cx;
      const dy = pCy - cy;
      const dist = Math.hypot(dx, dy);
      if (dist < pRadius && dist > 0.001) {
        const nx = dx / dist;
        const ny = dy / dist;
        const overlap = pRadius - dist;
        player.x += nx * overlap;
        player.y += ny * overlap;
        const dot = player.vx * nx + player.vy * ny;
        if (dot < 0) {
          player.vx = (player.vx - 1.6 * dot * nx);
          player.vy = (player.vy - 1.6 * dot * ny);
          b.hit = 0.85;
          emitBurst(cx, cy, "#7ff7ff", 6, 110);
        }
      }
    }

    // Check collision with jagged ice obstacles
    if (player.hurtTimer <= 0) {
      for (const ob of iceObstacles) {
        if (
          player.x + player.w - 4 > ob.x + 6 &&
          player.x + 4 < ob.x + ob.w - 6 &&
          player.y + player.h > ob.y - ob.h + 8 &&
          player.y < ob.y
        ) {
          heat = Math.max(0, heat - 18);
          player.hurtTimer = 0.75;
          player.vy = -380;
          player.vx = player.x + player.w / 2 < ob.x + ob.w / 2 ? -220 : 220;
          shake = 9;
          sfx.hurt();
          emitBurst(ob.x + ob.w / 2, ob.y - ob.h * 0.5, "#8ce9ff", 16, 190);
          if (heat <= 0) {
            endGame("Hit an ice spike obstacle");
            return;
          }
          break;
        }
      }
    }

    // Decay bumper flash timers
    for (const b of bumpers) {
      if (b.hit > 0) b.hit = Math.max(0, b.hit - dt * 4);
    }

    // Update falling icicle shards
    for (let i = shards.length - 1; i >= 0; i--) {
      const s = shards[i];
      if (s.warning > 0) {
        s.warning -= dt;
        continue;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;

      // Bounce off side vault walls
      if (s.x < 24) {
        s.x = 24;
        s.vx = Math.abs(s.vx);
      } else if (s.x > W - 24) {
        s.x = W - 24;
        s.vx = -Math.abs(s.vx);
      }

      // Bounce off angled bumper walls
      for (const b of bumpers) {
        const abx = b.x2 - b.x1;
        const aby = b.y2 - b.y1;
        const abLenSq = abx * abx + aby * aby;
        const t = Math.max(0, Math.min(1, ((s.x - b.x1) * abx + (s.y + s.h * 0.5 - b.y1) * aby) / abLenSq));
        const cx = b.x1 + abx * t;
        const cy = b.y1 + aby * t;
        const dx = s.x - cx;
        const dy = s.y + s.h * 0.5 - cy;
        const dist = Math.hypot(dx, dy);
        if (dist < 16) {
          const len = Math.hypot(abx, aby);
          let nx = -aby / len;
          let ny = abx / len;
          if (s.vx * nx + s.vy * ny > 0) {
            nx = -nx;
            ny = -ny;
          }
          const dot = s.vx * nx + s.vy * ny;
          s.vx = (s.vx - 2 * dot * nx) * 0.95;
          s.vy = (s.vy - 2 * dot * ny) * 0.95;
          // Push out slightly so it doesn't re-collide on the next frame
          s.x = cx + nx * 18;
          s.y = cy + ny * 18 - s.h * 0.5;
          s.bounces += 1;
          b.hit = 1;
          emitBurst(cx, cy, "#7ff7ff", 8, 130);
          break;
        }
      }

      if (s.y + s.h >= FLOOR_Y) {
        emitBurst(s.x, FLOOR_Y, "#a9e4ff", 10, 130);
        shards.splice(i, 1);
        continue;
      }

      if (
        player.hurtTimer <= 0 &&
        s.x + s.w * 0.35 > player.x + 4 &&
        s.x - s.w * 0.35 < player.x + player.w - 4 &&
        s.y + s.h > player.y + 6 &&
        s.y < player.y + player.h
      ) {
        heat = Math.max(0, heat - 22);
        player.hurtTimer = 0.7;
        shake = 9;
        sfx.hurt();
        emitBurst(s.x, s.y + s.h * 0.6, "#7fd8ff", 18, 220);
        shards.splice(i, 1);
        if (heat <= 0) {
          endGame("Struck by a falling icicle");
          return;
        }
      }
    }

    // Update particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const pt = particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 320 * dt;
      pt.life -= dt;
      if (pt.life <= 0) particles.splice(i, 1);
    }

    // Update floating score popups
    for (let i = popups.length - 1; i >= 0; i--) {
      const pp = popups[i];
      pp.y -= 42 * dt;
      pp.life -= dt;
      if (pp.life <= 0) popups.splice(i, 1);
    }

    // Update HUD
    heatFillEl.style.width = `${heat}%`;
  }

  function updateScarf(dt) {
    const anchorX = player.x + player.w / 2 - player.facing * 6;
    const anchorY = player.y + 19;
    player.scarf[0].x = anchorX;
    player.scarf[0].y = anchorY;
    for (let i = 1; i < player.scarf.length; i++) {
      const prev = player.scarf[i - 1];
      const cur = player.scarf[i];
      cur.x += (prev.x - player.facing * 7 - cur.x) * Math.min(1, dt * 16);
      cur.y += (prev.y + Math.sin(player.anim * 1.4 + i) * 1.8 - cur.y) * Math.min(1, dt * 16);
    }
  }

  // Drawing helpers
  function drawVaultBackground() {
    // Deep glacial gradient sky/wall
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#0b1e30");
    bg.addColorStop(0.55, "#12344d");
    bg.addColorStop(1, "#184661");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Subtle vaulted radial glow in center
    const glow = ctx.createRadialGradient(W / 2, 210, 20, W / 2, 210, 380);
    glow.addColorStop(0, "rgba(130, 224, 255, 0.24)");
    glow.addColorStop(0.5, "rgba(62, 165, 222, 0.08)");
    glow.addColorStop(1, "rgba(10, 25, 42, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    // Distant stone vault arches
    ctx.save();
    for (let i = 0; i < 3; i++) {
      const cx = 160 + i * 320;
      ctx.fillStyle = "rgba(9, 24, 38, 0.55)";
      ctx.beginPath();
      ctx.moveTo(cx - 110, FLOOR_Y);
      ctx.lineTo(cx - 110, 210);
      ctx.arc(cx, 210, 110, Math.PI, 0, false);
      ctx.lineTo(cx + 110, FLOOR_Y);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = "rgba(128, 212, 255, 0.14)";
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    ctx.restore();

    // Central cryo rosette window
    ctx.save();
    ctx.translate(W / 2, 185);
    ctx.strokeStyle = "rgba(170, 232, 255, 0.28)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 74, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 44, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * 74, Math.sin(a) * 74);
      ctx.stroke();
    }
    ctx.restore();

    // Frosted pillars framing the vault
    const pillarXs = [0, 300, 628, 928];
    for (const px of pillarXs) {
      const pw = px === 0 || px === 928 ? 32 : 32;
      const pg = ctx.createLinearGradient(px, 0, px + pw, 0);
      pg.addColorStop(0, "#10283c");
      pg.addColorStop(0.5, "#1f4966");
      pg.addColorStop(1, "#0d2233");
      ctx.fillStyle = pg;
      ctx.fillRect(px, 0, pw, FLOOR_Y);

      // Ice highlight edge
      ctx.fillStyle = "rgba(182, 238, 255, 0.22)";
      ctx.fillRect(px + 2, 0, 3, FLOOR_Y);
    }

    drawFrostValves();
    drawKiln();

    // Hanging vault lanterns
    const lanterns = [160, 480, 800];
    for (const lx of lanterns) {
      const ly = 96;
      ctx.strokeStyle = "rgba(150, 200, 228, 0.35)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(lx, 0);
      ctx.lineTo(lx, ly);
      ctx.stroke();

      const lg = ctx.createRadialGradient(lx, ly + 8, 2, lx, ly + 8, 52);
      lg.addColorStop(0, "rgba(255, 206, 115, 0.55)");
      lg.addColorStop(0.45, "rgba(255, 168, 76, 0.16)");
      lg.addColorStop(1, "rgba(255, 168, 76, 0)");
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.arc(lx, ly + 8, 52, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#ffe39f";
      ctx.fillRect(lx - 5, ly, 10, 14);
      ctx.strokeStyle = "#3a5a73";
      ctx.strokeRect(lx - 5, ly, 10, 14);
    }

    // Ceiling icicles
    ctx.fillStyle = "rgba(195, 240, 255, 0.65)";
    for (const ic of ceilingIcicles) {
      ctx.beginPath();
      ctx.moveTo(ic.x - ic.w / 2, 0);
      ctx.lineTo(ic.x + ic.w / 2, 0);
      ctx.lineTo(ic.x, ic.h);
      ctx.closePath();
      ctx.fill();
    }

    // Ambient falling snow behind foreground
    for (const f of snowflakes) {
      ctx.fillStyle = `rgba(226, 247, 255, ${f.a})`;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawFrostValves() {
    const t = performance.now() * 0.001;
    for (const v of frostValves) {
      const spinSpeed = v.open ? v.speed * 4.5 : v.speed;
      const angle = t * spinSpeed + v.phase;
      const jitterX = v.shake > 0 ? Math.sin(t * 60) * 4 * v.shake : 0;
      const vx = v.x + jitterX;

      // Subtle glowing halo behind each valve
      const haloR = v.open ? v.r * 2.5 : v.r * 1.9;
      const g = ctx.createRadialGradient(vx, v.y, 4, vx, v.y, haloR);
      g.addColorStop(0, v.glow);
      g.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(vx, v.y, haloR, 0, Math.PI * 2);
      ctx.fill();

      // Open indicator ring
      if (v.open) {
        ctx.strokeStyle = v.color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(vx, v.y, v.r + 7 + Math.sin(t * 6) * 2, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Frosted mounting plate
      ctx.fillStyle = "#163852";
      ctx.beginPath();
      ctx.arc(vx, v.y, v.r * 0.62, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = v.open ? v.color : "rgba(195, 240, 255, 0.4)";
      ctx.lineWidth = 2;
      ctx.stroke();

      // Rotating colorful valve wheel
      ctx.save();
      ctx.translate(vx, v.y);
      ctx.rotate(angle);

      // 4 spokes
      ctx.strokeStyle = v.color;
      ctx.lineWidth = 5;
      ctx.lineCap = "round";
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * v.r, Math.sin(a) * v.r);
        ctx.stroke();
      }

      // Outer rim
      ctx.strokeStyle = v.color;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(0, 0, v.r, 0, Math.PI * 2);
      ctx.stroke();

      // Glossy frost highlight on rim
      ctx.strokeStyle = "rgba(255, 255, 255, 0.5)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, v.r - 1.5, -Math.PI * 0.85, -Math.PI * 0.25);
      ctx.stroke();

      // Center bolt cap
      ctx.fillStyle = "#eaf9ff";
      ctx.beginPath();
      ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = v.color;
      ctx.beginPath();
      ctx.arc(0, 0, 2.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();

      // Gentle pulsing frost mist puff
      const puff = (t * 0.65 + v.phase) % 1;
      ctx.fillStyle = `rgba(218, 246, 255, ${(1 - puff) * 0.24})`;
      ctx.beginPath();
      ctx.arc(v.x + Math.sin(t + v.phase) * 6, v.y - v.r - puff * 28, 5 + puff * 9, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawKiln() {
    const cx = W / 2;
    const cy = FLOOR_Y - 46;
    const norm = (kilnTemp - 400) / 800; // 0 (cold) -> 1 (hot)
    const color =
      kilnTemp < 650 ? "#5cc8ff" : kilnTemp <= 900 ? "#ffb703" : "#ff5a36";
    const glowColor =
      kilnTemp < 650
        ? "rgba(92, 200, 255, 0.35)"
        : kilnTemp <= 900
          ? "rgba(255, 183, 3, 0.45)"
          : "rgba(255, 90, 54, 0.55)";

    // Kiln ambient heat glow
    const pulse = 1 + Math.sin(performance.now() * 0.006) * 0.08;
    const g = ctx.createRadialGradient(cx, cy, 10, cx, cy, 85 * pulse);
    g.addColorStop(0, glowColor);
    g.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, 85 * pulse, 0, Math.PI * 2);
    ctx.fill();

    // Stone kiln chamber arch
    ctx.fillStyle = "#162d42";
    ctx.beginPath();
    ctx.moveTo(cx - 48, FLOOR_Y);
    ctx.lineTo(cx - 48, cy);
    ctx.arc(cx, cy, 48, Math.PI, 0, false);
    ctx.lineTo(cx + 48, FLOOR_Y);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(175, 224, 248, 0.28)";
    ctx.lineWidth = 2;
    ctx.stroke();

    // Glowing kiln doorway
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(cx - 26, FLOOR_Y);
    ctx.lineTo(cx - 26, cy + 4);
    ctx.arc(cx, cy + 4, 26, Math.PI, 0, false);
    ctx.lineTo(cx + 26, FLOOR_Y);
    ctx.closePath();
    ctx.fill();

    // Inner bright core
    ctx.fillStyle = "rgba(255, 250, 225, 0.65)";
    ctx.beginPath();
    ctx.arc(cx, cy + 18, 12 + norm * 6, 0, Math.PI * 2);
    ctx.fill();

    // Analog pyrometer dial mounted above kiln arch
    const dx = cx;
    const dy = cy - 62;
    ctx.fillStyle = "#0e2234";
    ctx.beginPath();
    ctx.arc(dx, dy, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(180, 232, 255, 0.55)";
    ctx.lineWidth = 2;
    ctx.stroke();

    // Needle angle (-135deg to +135deg)
    const needleAngle = -Math.PI * 0.75 + norm * Math.PI * 1.5 - Math.PI / 2;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(dx, dy);
    ctx.lineTo(dx + Math.cos(needleAngle) * 11, dy + Math.sin(needleAngle) * 11);
    ctx.stroke();

    ctx.fillStyle = "#eaf8ff";
    ctx.beginPath();
    ctx.arc(dx, dy, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawPlatforms() {
    for (const p of platforms) {
      if (p.isFloor) {
        const fg = ctx.createLinearGradient(0, p.y, 0, H);
        fg.addColorStop(0, "#7ecce8");
        fg.addColorStop(0.18, "#295a7a");
        fg.addColorStop(1, "#0d2233");
        ctx.fillStyle = fg;
        ctx.fillRect(p.x, p.y, p.w, p.h);

        // Ice top gloss line
        ctx.fillStyle = "rgba(230, 250, 255, 0.78)";
        ctx.fillRect(p.x, p.y, p.w, 4);
      } else {
        // Frosted stone ledge
        ctx.fillStyle = "#173c57";
        ctx.beginPath();
        ctx.roundRect(p.x, p.y, p.w, p.h, 7);
        ctx.fill();

        // Frost cap
        ctx.fillStyle = "#c9efff";
        ctx.beginPath();
        ctx.roundRect(p.x, p.y, p.w, 7, [7, 7, 2, 2]);
        ctx.fill();

        ctx.strokeStyle = "rgba(180, 232, 255, 0.35)";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
  }

  function drawIceCracks() {
    for (const c of iceCracks) {
      const cy = c.y || FLOOR_Y;
      const glow = 0.55 + Math.sin(c.phase) * 0.25;
      const cx = c.x + c.w / 2;

      // Glowing fissure aura on floor
      const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, c.w * 0.65);
      g.addColorStop(0, `rgba(92, 224, 255, ${glow * 0.55})`);
      g.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, c.w * 0.65, Math.PI, 0, false);
      ctx.fill();

      // Deep dark jagged crack
      ctx.strokeStyle = "#04101c";
      ctx.lineWidth = 6;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(c.x, cy + 1);
      ctx.lineTo(c.x + c.w * 0.24, cy + 9);
      ctx.lineTo(c.x + c.w * 0.48, cy + 3);
      ctx.lineTo(c.x + c.w * 0.72, cy + 11);
      ctx.lineTo(c.x + c.w, cy + 2);
      ctx.stroke();

      // Bright icy inner edge
      ctx.strokeStyle = `rgba(170, 240, 255, ${glow})`;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  function drawIceObstacles() {
    for (const ob of iceObstacles) {
      const spikes = 3;
      const sw = ob.w / spikes;
      for (let i = 0; i < spikes; i++) {
        const sx = ob.x + i * sw;
        const sh = i === 1 ? ob.h : ob.h * 0.76;

        // Glacial spike body
        const g = ctx.createLinearGradient(sx, ob.y - sh, sx, ob.y);
        g.addColorStop(0, "#e9fbff");
        g.addColorStop(0.45, "#74d8ff");
        g.addColorStop(1, "#1e6e94");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(sx, ob.y);
        ctx.lineTo(sx + sw / 2, ob.y - sh);
        ctx.lineTo(sx + sw, ob.y);
        ctx.closePath();
        ctx.fill();

        // Crisp facet highlight
        ctx.fillStyle = "rgba(255, 255, 255, 0.55)";
        ctx.beginPath();
        ctx.moveTo(sx + sw * 0.25, ob.y);
        ctx.lineTo(sx + sw / 2, ob.y - sh);
        ctx.lineTo(sx + sw * 0.52, ob.y);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = "rgba(210, 248, 255, 0.75)";
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
  }

  function drawBumpers() {
    for (const b of bumpers) {
      const glow = b.hit > 0 ? "#ffffff" : "#56f0ff";
      ctx.save();
      ctx.lineCap = "round";

      // Outer neon bumper glow
      ctx.strokeStyle = b.hit > 0 ? "rgba(180, 255, 255, 0.85)" : "rgba(86, 240, 255, 0.28)";
      ctx.lineWidth = b.hit > 0 ? 18 : 14;
      ctx.beginPath();
      ctx.moveTo(b.x1, b.y1);
      ctx.lineTo(b.x2, b.y2);
      ctx.stroke();

      // Solid metallic rail
      ctx.strokeStyle = "#194362";
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(b.x1, b.y1);
      ctx.lineTo(b.x2, b.y2);
      ctx.stroke();

      // Highlight edge
      ctx.strokeStyle = glow;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(b.x1, b.y1);
      ctx.lineTo(b.x2, b.y2);
      ctx.stroke();

      // End caps
      ctx.fillStyle = glow;
      for (const [ex, ey] of [
        [b.x1, b.y1],
        [b.x2, b.y2],
      ]) {
        ctx.beginPath();
        ctx.arc(ex, ey, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawFragileCores() {
    for (const fc of fragileCores) {
      const ratio = fc.stability / 100;
      const danger = ratio < 0.45;
      const pulse = 1 + Math.sin(fc.phase * (danger ? 3.5 : 1.2)) * (danger ? 0.14 : 0.06);
      const color = ratio > 0.6 ? "#6ce5ff" : ratio > 0.3 ? "#ffd166" : "#ff4d4f";

      // Ambient glow
      const g = ctx.createRadialGradient(fc.x, fc.y, 2, fc.x, fc.y, 34 * pulse);
      g.addColorStop(0, fc.shielded ? "rgba(120, 232, 255, 0.55)" : `${color}66`);
      g.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(fc.x, fc.y, 34 * pulse, 0, Math.PI * 2);
      ctx.fill();

      // Player frost shield ring when protecting core
      if (fc.shielded) {
        ctx.strokeStyle = "rgba(148, 238, 255, 0.85)";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(fc.x, fc.y, fc.r + 12, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Glass containment orb
      ctx.fillStyle = "rgba(16, 42, 66, 0.72)";
      ctx.beginPath();
      ctx.arc(fc.x, fc.y, fc.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.stroke();

      // Inner crystal core
      ctx.save();
      ctx.translate(fc.x, fc.y);
      ctx.scale(pulse, pulse);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, -8);
      ctx.lineTo(7, 0);
      ctx.lineTo(0, 8);
      ctx.lineTo(-7, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Tiny stability bar above fragile core
      const bw = 34;
      const bx = fc.x - bw / 2;
      const by = fc.y - fc.r - 12;
      ctx.fillStyle = "rgba(6, 17, 29, 0.85)";
      ctx.fillRect(bx, by, bw, 5);
      ctx.fillStyle = color;
      ctx.fillRect(bx, by, bw * ratio, 5);
    }
  }

  function drawCores() {
    for (const c of cores) {
      const pulse = 1 + Math.sin(c.phase * 1.5) * 0.12;
      const g = ctx.createRadialGradient(c.x, c.y, 2, c.x, c.y, 34 * pulse);
      g.addColorStop(0, "rgba(255, 224, 130, 0.9)");
      g.addColorStop(0.45, "rgba(255, 146, 43, 0.35)");
      g.addColorStop(1, "rgba(255, 146, 43, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(c.x, c.y, 34 * pulse, 0, Math.PI * 2);
      ctx.fill();

      // Diamond thermal crystal
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.scale(pulse, pulse);
      ctx.fillStyle = "#ffb703";
      ctx.beginPath();
      ctx.moveTo(0, -13);
      ctx.lineTo(10, 0);
      ctx.lineTo(0, 13);
      ctx.lineTo(-10, 0);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "#fff1b8";
      ctx.beginPath();
      ctx.moveTo(0, -7);
      ctx.lineTo(5, 0);
      ctx.lineTo(0, 7);
      ctx.lineTo(-5, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  function drawShards() {
    for (const s of shards) {
      if (s.warning > 0) {
        // Subtle telegraph indicator at the ceiling
        const alpha = 0.45 + Math.sin(performance.now() * 0.03) * 0.35;
        ctx.fillStyle = `rgba(145, 225, 255, ${alpha})`;
        ctx.beginPath();
        ctx.moveTo(s.x - 8, 6);
        ctx.lineTo(s.x + 8, 6);
        ctx.lineTo(s.x, 22);
        ctx.closePath();
        ctx.fill();
        continue;
      }

      ctx.save();
      ctx.fillStyle = "#b5eeff";
      ctx.beginPath();
      ctx.moveTo(s.x - s.w / 2, s.y);
      ctx.lineTo(s.x + s.w / 2, s.y);
      ctx.lineTo(s.x, s.y + s.h);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "#e9fbff";
      ctx.beginPath();
      ctx.moveTo(s.x - s.w / 4, s.y);
      ctx.lineTo(s.x + 2, s.y);
      ctx.lineTo(s.x, s.y + s.h - 4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  function drawPlayer() {
    const blink = player.hurtTimer > 0 && Math.floor(player.hurtTimer * 18) % 2 === 0;
    if (blink) return;

    const activeColor = frostValves[player.colorIndex].color;

    // Flowing scarf behind player (matches active valve color)
    ctx.strokeStyle = activeColor;
    ctx.lineWidth = 7;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(player.scarf[0].x, player.scarf[0].y);
    for (let i = 1; i < player.scarf.length; i++) {
      ctx.lineTo(player.scarf[i].x, player.scarf[i].y);
    }
    ctx.stroke();

    const cx = player.x + player.w / 2;
    const bottom = player.y + player.h;

    ctx.save();
    ctx.translate(cx, bottom);
    ctx.scale(player.squashX, player.squashY);

    // Legs (simple run swing)
    const stride = player.onGround && Math.abs(player.vx) > 20 ? Math.sin(player.anim * 1.6) * 5 : 0;
    ctx.fillStyle = "#203647";
    ctx.fillRect(-10 + stride * 0.6, -12, 8, 12);
    ctx.fillRect(2 - stride * 0.6, -12, 8, 12);

    // Coat / torso
    ctx.fillStyle = "#e6f4fb";
    ctx.beginPath();
    ctx.roundRect(-14, -34, 28, 24, 8);
    ctx.fill();

    // Accent belt
    ctx.fillStyle = "#2c536e";
    ctx.fillRect(-14, -18, 28, 4);

    // Helmet / hood
    ctx.fillStyle = "#f2fbff";
    ctx.beginPath();
    ctx.roundRect(-13, -48, 26, 20, 10);
    ctx.fill();

    // Glowing visor facing movement direction (matches active valve color)
    const vx = player.facing === 1 ? -1 : -11;
    ctx.fillStyle = activeColor;
    ctx.beginPath();
    ctx.roundRect(vx, -43, 12, 9, 4);
    ctx.fill();

    ctx.fillStyle = "rgba(255, 255, 255, 0.7)";
    ctx.fillRect(vx + 2, -41, 4, 3);

    ctx.restore();
  }

  function drawParticles() {
    for (const pt of particles) {
      const alpha = Math.max(0, pt.life / pt.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function render() {
    ctx.save();
    if (shake > 0) {
      const dx = (Math.random() - 0.5) * shake * 2;
      const dy = (Math.random() - 0.5) * shake * 2;
      ctx.translate(dx, dy);
    }

    drawVaultBackground();
    drawPlatforms();
    drawIceCracks();
    drawIceObstacles();
    drawBumpers();
    drawFragileCores();
    drawCores();
    drawShards();
    drawPlayer();
    drawParticles();
    drawPopups();

    ctx.restore();
  }

  function drawPopups() {
    ctx.save();
    ctx.font = "800 18px 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = "center";
    for (const pp of popups) {
      const alpha = Math.max(0, pp.life / pp.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = "#06111d";
      ctx.fillText(pp.text, pp.x + 1, pp.y + 1);
      ctx.fillStyle = pp.color;
      ctx.fillText(pp.text, pp.x, pp.y);
    }
    ctx.restore();
  }

  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  requestAnimationFrame(loop);
})();
