'use strict';
(() => {
  const $ = id => document.getElementById(id),
    { pick, range: R, clamp, dist } = V;
  const svg = (path, view = '0 0 24 24') => '<svg viewBox="' + view + '" fill="currentColor" aria-hidden="true">' + path + '</svg>';
  const path = d => '<path d="' + d + '"/>';
  const icons = [
    'M3 28V16H13L17 12H37V14H59V18H38V22H33V31H21V24H18L16 30H11L12 23H10ZM22 9H32V11H22Z',
    'M2 28V16H13L17 13H37V16H51V17H62V20H50V22H32L34 30H27L24 22H19L16 29H11L13 22ZM21 9H32V12H21ZM23 10V15H25V10Z',
    'M3 27L15 20L11 14L15 12L19 16L23 13L25 15L30 11L32 13L37 9L39 11L44 7L46 9L51 5L59 7L56 15L52 15L50 18L45 17L43 20L38 19L36 22L31 21L29 24L24 23L26 28L22 30L18 24L6 32Z',
    'M17 21V9H23V16H25V6H31V16H33V6H39V16H41V9H47V21L42 27H24ZM13 15H16V22L21 26H17L13 22ZM24 29H42V33H24Z',
    'M4 13H10V15H19V13H46V15H52V12H59V26H52V23H35V30H29V23H24L21 30H16L18 23H10V25H4ZM24 9H39V12H24Z',
  ];
  const sound = new V.Sound(),
    key = new Set(),
    hands = new Map();
  let mode = 'menu',
    g = null,
    renderer,
    last = 0,
    fpsTime = 0,
    frames = 0,
    scale = 1.4,
    stable = 0,
    redraw = true;
  let queuedShot = 0,
    stats = false,
    manualFrom = 'menu';
  let reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pause = $('pause'),
    title = $('title'),
    overlay = $('overlay'),
    hud = $('hud'),
    panel = $('panel'),
    speaker = $('audio');
  const labels = ['up', 'right', 'down', 'left'];
  const showError = msg => {
    $('error').textContent = msg;
    $('error').hidden = false;
  };
  function set(id, html) {
    const el = $(id);
    if (el.saved !== html) {
      el.innerHTML = html;
      el.saved = html;
    }
  }
  function audioUI() {
    speaker.innerHTML = svg(
      path('M3 9H7L13 4V20L7 15H3Z') +
        '<path fill="none" stroke="currentColor" stroke-width="1.8" d="' +
        (sound.on ? 'M16 8Q20 12 16 16M19 5Q26 12 19 19' : 'M16 9L22 15M22 9L16 15') +
        '"/>'
    );
    speaker.ariaLabel = sound.on ? 'Mute sound' : 'Enable sound';
  }
  speaker.onclick = () => {
    sound.on = !sound.on;
    sound.unlock();
    sound.setActive(mode === 'run', g?.level);
    sound.play('click');
    audioUI();
  };
  audioUI();
  $('phones').insertAdjacentHTML(
    'afterbegin',
    svg(
      '<path fill="none" stroke="currentColor" stroke-width="1.8" d="M3 16V12A9 9 0 0 1 21 12V16M3 13H7V21H5Q3 21 3 19ZM21 13H17V21H19Q21 21 21 19Z"/>'
    )
  );
  for (let i = 0; i < 31; i++) {
    const a = document.createElement('i');
    a.style.cssText = 'left:' + R(0, 90) + '%;animation-delay:-' + R(0, 11) + 's;animation-duration:' + R(5, 13) + 's';
    $('embers').append(a);
  }
  for (const id of ['move', 'look'])
    for (let i = 0; i < 4; i++) {
      const b = document.createElement('button');
      b.className = labels[i];
      b.ariaLabel = id + ' ' + labels[i];
      b.innerHTML = svg(path('M2 16L12 5L22 16L20 19L12 13L4 19Z'));
      $(id).append(b);
    }
  $('fire').innerHTML = svg(
    path('M3 9L5 4L7 9V18H3ZM10 7L12 2L14 7V18H10ZM17 9L19 4L21 9V18H17ZM3 19H7V21H3ZM10 19H14V21H10ZM17 19H21V21H17Z')
  );
  V.guns.forEach((w, i) => {
    const b = document.createElement('button');
    b.title = b.ariaLabel = w.name;
    b.innerHTML = svg(path(icons[i]), '0 0 64 38');
    b.onpointerdown = e => {
      e.preventDefault();
      if (mode === 'run') {
        g.arms.select(i);
        readout();
      }
    };
    b.onclick = e => {
      if (mode === 'run' && e.detail === 0 && g.arms.slot !== i) g.arms.select(i);
    };
    $('weapons').append(b);
  });
  function clear() {
    queuedShot = 0;
    hands.clear();
    key.clear();
    document.querySelectorAll('.held').forEach(b => b.classList.remove('held'));
  }
  function aimDrag(h, e) {
    const speed = 2.42 / Math.max(350, Math.min(innerHeight, innerWidth));
    g.p.yaw += (e.clientX - h.x) * speed;
    g.p.pitch = clamp(g.p.pitch - (e.clientY - h.y) * speed * 0.8, -1.11, 1.12);
    h.x = e.clientX;
    h.y = e.clientY;
  }
  function axes(h, e) {
    const el = $(h.id),
      r = el.getBoundingClientRect(),
      x = (e.clientX - r.left) / r.width - 0.5,
      y = (e.clientY - r.top) / r.height - 0.5;
    const n = Math.hypot(x, y),
      k = n > 0.077 ? 1 / Math.max(0.23, n) : 0;
    h.ax = x * k;
    h.ay = y * k;
    el.querySelectorAll('button:not(#fire)').forEach((b, i) => b.classList.toggle('held', [-h.ay, h.ax, h.ay, -h.ax][i] > 0.41));
  }
  for (const id of ['move', 'look', 'view']) {
    const el = $(id);
    el.onpointerdown = e => {
      if (mode !== 'run') return;
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      const h = { id, x: e.clientX, y: e.clientY, drag: id === 'view' || e.target.closest('#fire') !== null };
      h.fire = h.drag && (id === 'look' || (e.pointerType === 'mouse' && e.button === 0));
      if (h.fire) {
        queuedShot = 0.14;
        $('fire').classList.add('held');
      }
      if (!h.drag) axes(h, e);
      hands.set(e.pointerId, h);
    };
    el.onpointermove = e => {
      const h = hands.get(e.pointerId);
      if (!h || mode !== 'run') return;
      if (h.drag) aimDrag(h, e);
      else axes(h, e);
    };
    el.onlostpointercapture =
      el.onpointercancel =
      el.onpointerup =
        e => {
          const h = hands.get(e.pointerId);
          if (!h) return;
          if (h.fire) $('fire').classList.remove('held');
          if (!h.drag) el.querySelectorAll('.held:not(#fire)').forEach(b => b.classList.remove('held'));
          hands.delete(e.pointerId);
        };
  }
  addEventListener('keydown', e => {
    const k = e.code;
    if (k === 'Escape' && !e.repeat) {
      if (mode === 'run') pauseGame();
      else if (mode === 'pause') resume();
      else if (mode === 'manual') manualBack();
      return;
    }
    if (mode !== 'run') return;
    if (k === 'Space' || k.startsWith('Arrow')) e.preventDefault();
    if (k === 'KeyE' && !e.repeat) {
      interact();
      return;
    }
    if (/^Digit[1-5]$/.test(k) && !e.repeat) g.arms.select(+k.slice(-1) - 1);
    if (k === 'Space' && !e.repeat) queuedShot = 0.14;
    key.add(k);
  });
  addEventListener('keyup', e => key.delete(e.code));
  for (const ev of ['gesturestart', 'gesturechange', 'gestureend', 'contextmenu', 'touchmove'])
    document.addEventListener(ev, e => e.preventDefault(), { passive: false });
  function input(dt) {
    const p = g.p;
    let mx = +key.has('KeyD') - key.has('KeyA'),
      my = +key.has('KeyS') - key.has('KeyW');
    let ax = +key.has('ArrowRight') - key.has('ArrowLeft'),
      ay = +key.has('ArrowDown') - key.has('ArrowUp'),
      fire = key.has('Space');
    for (const h of hands.values()) {
      if (h.drag) fire = fire || h.fire;
      else if (h.id === 'move') {
        mx += h.ax;
        my += h.ay;
      } else {
        ax += h.ax;
        ay += h.ay;
      }
    }
    p.yaw += ax * dt * 2.42;
    p.pitch = clamp(p.pitch - ay * dt * 1.46, -1.11, 1.12);
    const s = Math.sin(p.yaw),
      c = Math.cos(p.yaw),
      k = (V.speed * dt) / Math.max(1, Math.hypot(mx, my));
    const x = p.x,
      z = p.z;
    g.world.move(p, (mx * c - my * s) * k, (my * c + mx * s) * k);
    const moving = Math.hypot(p.x - x, p.z - z) > 0.001;
    if (moving && (g.foot -= dt) <= 0) {
      sound.play('step', 0.47, R(0.87, 1));
      g.foot = 0.325;
    }
    // A tap may begin and end between two animation frames on a busy phone.
    const before = g.arms.delay;
    g.arms.update(dt, fire || queuedShot > 0, moving);
    queuedShot = before <= dt ? 0 : Math.max(0, queuedShot - dt);
  }
  function screen(state, top, head, body, actions) {
    mode = state;
    clear();
    hud.hidden = true;
    overlay.hidden = false;
    speaker.hidden = false;
    sound.setActive(false, g?.level);
    panel.innerHTML = '<div class="kicker">' + top + '</div><h2>' + head + '</h2>' + body + '<div class="actions"></div>';
    for (const [text, fn] of actions) {
      const b = document.createElement('button');
      b.className = panel.lastChild.childElementCount ? 'secondary' : 'crimson';
      b.textContent = text;
      b.onclick = () => {
        sound.unlock();
        sound.play('click', 0.38);
        fn();
      };
      panel.lastChild.append(b);
    }
  }
  function menu() {
    clear();
    mode = 'menu';
    title.hidden = false;
    overlay.hidden = hud.hidden = true;
    speaker.hidden = false;
    $('wound').style.opacity = 0;
    sound.setActive(false);
    if (g) {
      g.ai.rigs.dispose();
      g.post.dispose();
      dispose(g.scene);
      dispose(g.arms.view);
      g = null;
      V.session = null;
    }
  }
  function manualBack() {
    if (manualFrom === 'log') briefing(g.task ? g.d.reveal : null);
    else if (g) pauseGame();
    else menu();
  }
  function manual() {
    if (mode !== 'manual') manualFrom = mode;
    screen(
      'manual',
      'Nighthawk squadron',
      'Field manual',
      '<div class="guide"><p><strong>Move</strong> with the left pad. Aim with the right arrows or drag the view. Hold the red trigger and slide to aim while firing.</p>' +
        '<p><strong>Tap a weapon</strong> to switch. The breacher shreds at close range. The fist cracks armor. Melee never runs dry.</p>' +
        '<p><strong>Collect</strong> cyan ammo, gold armor and red rockets. Avoid green acid. Follow the gold diamond and tap the action to advance. Waves continue until you do.</p>' +
        '<p><strong>Keyboard</strong> WASD moves, arrows aim, Space fires, 1–5 switch, E interacts and Esc pauses.</p></div>',
      [
        ['Back', manualBack],
        [
          reduced ? 'FX reduced' : 'Reduce FX',
          () => {
            reduced = !reduced;
            if (g) g.reduced = reduced;
            manual();
          },
        ],
        [
          stats ? 'Hide FPS' : 'Show FPS',
          () => {
            stats = !stats;
            manual();
          },
        ],
      ]
    );
  }
  $('manual').onclick = manual;
  function resume() {
    clear();
    sound.unlock();
    sound.setActive(true, g.level);
    overlay.hidden = speaker.hidden = true;
    hud.hidden = false;
    mode = 'run';
    last = performance.now();
    fpsTime = frames = 0;
    redraw = true;
  }
  function briefing(extra) {
    const d = g.d,
      body =
        '<p>' +
        (extra || d.log) +
        '</p><p class="orders">' +
        (g.queen ? 'Slay the Choir Queen' : d.tasks[g.task][2]) +
        '</p>' +
        g.mods.map(m => '<div class="mods"><strong>' + V.mods[m][0] + '</strong> · ' + V.mods[m][1] + '</div>').join('');
    screen('log', 'Vox 0' + (g.level + 1) + ' / ' + (extra ? 'Recovered manifest' : d.voice), d.name, body, [
      ['Deploy', resume],
      ['Field manual', manual],
    ]);
    sound.play('chime', 0.5, 0.81);
  }
  function pauseGame() {
    if (!g) return;
    screen(
      'pause',
      'Paused  /  Deck 0' + (g.level + 1) + '  •  Wave ' + g.wave,
      g.d.name,
      '<p>' +
        ((g.task && (g.d.reveal || g.d.checkpoints?.[g.task - 1])) || g.d.log) +
        '</p><p class="orders">' +
        (g.queen ? 'Slay the Choir Queen' : g.d.tasks[g.task][2]) +
        '</p>' +
        '<div class="mods">' +
        g.mods.map(m => V.mods[m][0]).join('  ·  ') +
        '</div>',
      [
        ['Resume', resume],
        ['Manual', manual],
        [
          'Exit run',
          () =>
            screen('exit', 'End mission', 'Leave the Axiom?', '<p>This ends the current run.</p>', [
              ['Stay', pauseGame],
              ['Exit', menu],
            ]),
        ],
      ]
    );
  }
  pause.innerHTML = svg(path('M5 3H10V21H5ZM14 3H19V21H14Z'));
  pause.onclick = pauseGame;
  function blur() {
    clear();
    if (mode === 'run') pauseGame();
  }
  addEventListener('blur', blur);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) blur();
  });
  function dispose(scene) {
    const items = new Set();
    scene.traverse(o => {
      if (o.geometry) items.add(o.geometry);
      if (o.material) {
        items.add(o.material);
        if (o.material.map) items.add(o.material.map);
      }
      if (o.isInstancedMesh) o.dispose?.();
    });
    for (const o of items) o.dispose();
  }
  function resize() {
    if (!renderer) return;
    const w = innerWidth,
      h = innerHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, scale, Math.sqrt(V.post.maxPixels / (w * h))));
    renderer.setSize(w, h, false);
    if (g) {
      g.camera.aspect = w / h;
      g.camera.fov = w < h ? 87 : 69;
      g.camera.updateProjectionMatrix();
      g.post.resize();
    }
    redraw = true;
  }
  addEventListener('resize', resize);
  function start() {
    if (!window.THREE || THREE.REVISION !== '128') {
      showError('Place Three.js r128 in three.min.js beside index.html.');
      return;
    }
    sound.unlock();
    try {
      if (!renderer) {
        renderer = new THREE.WebGLRenderer({
          canvas: $('view'),
          antialias: false,
          alpha: false,
          powerPreference: 'high-performance',
        });
        renderer.autoClear = false;
        renderer.info.autoReset = false;
      }
      load(0);
    } catch (e) {
      console.error(e);
      showError('Could not start the 3D scene. ' + e.message);
    }
  }
  $('begin').onclick = start;
  function load(level) {
    const kills = g?.kills || 0,
      total = g?.total || 0;
    if (g) {
      g.ai.rigs.dispose();
      g.post.dispose();
      dispose(g.scene);
      dispose(g.arms.view);
    }
    const d = V.decks[level],
      mods = [d.forced || pick(Object.keys(V.mods))];
    if (Math.random() < 0.55) mods.push(pick(Object.keys(V.mods).filter(m => m !== mods[0])));
    g = V.session = {
      level,
      d,
      mods,
      kills,
      total,
      reduced,
      renderer,
      sound,
      scene: new THREE.Scene(),
      camera: new THREE.PerspectiveCamera(69, 1, 0.06, 125),
      p: { x: 0, y: 0, z: d.len - 4.8, r: 0.45, h: 1.91, hp: 100, armor: 100, hurtCD: 0, yaw: 0, pitch: 0 },
      checkpoint: { x: 0, z: d.len - 4.8 },
      wave: 0,
      time: 0,
      foot: 0,
      flash: 0,
      shake: 0,
      hitTime: 0,
      hurtTime: 0,
      task: 0,
      dropCD: 7,
      queen: null,
      queenDead: false,
      nextWave: 4.8,
      royalCD: 3.8,
      chime: 7,
      drops: [],
      notice(text, vox = false) {
        if (this.time < this.voxUntil && !vox) return;
        set('notice', vox ? '<small>VOX</small> &nbsp; ' + text : text);
        this.until = this.time + (vox ? 4.2 : 1.85);
        if (vox) this.voxUntil = this.until;
      },
      hurt(n) {
        const p = this.p;
        if (p.hurtCD > 0 || p.hp <= 0) return;
        p.hurtCD = 0.41;
        const absorbed = Math.min(p.armor, n);
        p.armor -= absorbed;
        p.hp -= n - absorbed;
        this.hurtTime = 0.49;
        this.shake = 0.088;
        this.lastHurt = this.time;
        sound.play('hit', 0.8);
      },
      drop(x, z, kind = pick(['ammo', 'armor', 'rockets', 'ammo'])) {
        if (this.drops.length >= 18) return;
        if (!this.world.free(x, z, 0.22)) ({ x, z } = this.world.spot(0.55, z));
        this.drops.push({ x, z, kind });
      },
      bossDown() {
        this.queen = null;
        this.queenDead = true;
        this.notice('Choir silenced • sever the link');
        sound.play('boom', 1, 0.67);
        this.shake = 0.25;
      },
    };
    g.models = new V.Pool(
      g.scene,
      { box: 1760, orb: 1250, thorn: 440, gem: 24 },
      new THREE.MeshPhongMaterial({ specular: 0x383842, shininess: 19 })
    );
    g.fx = new V.Pool(g.scene, { box: 610, orb: 520, gem: 24, thorn: 16 }, new THREE.MeshBasicMaterial());
    g.world = new V.World(g);
    g.arms = new V.Arsenal(g);
    g.ai = new V.Entities(g);
    g.post = new V.PostFX(g);
    for (let i = 0; i < 10; i++) {
      const a = g.world.spot(0.71);
      g.drop(a.x, a.z, ['ammo', 'armor', 'rockets'][i % 3]);
    }
    if (level === 4) g.ai.spawn('queen', 0, 19);
    wave(true);
    resize();
    title.hidden = true;
    set('notice', '');
    $('wound').style.opacity = 0;
    briefing();
    redraw = true;
  }
  function wave(initial = false) {
    if (g.queenDead) return;
    const { ai, p, d, world: w, mods, level } = g;
    const cap = Math.min(V.maxXenos, 20 + level * 3 + (g.wave + 1) * 2),
      room = cap - ai.foes.length;
    if (room <= 0) {
      g.nextWave = 1;
      return;
    }
    g.wave++;
    const count = Math.min(room, Math.min(21, 10 + level + Math.floor(g.wave * 1.15)));
    for (let i = 0; i < count; i++) {
      let type = pick(d.waves),
        a;
      if (level === 4 && i % 3 === 0) type = 'drone';
      if (i === 0 && mods.includes('patrol')) type = 'guard';
      if (initial && i < 3) {
        a = { x: [0, -1.7, 1.7][i], z: p.z - 11 - i * 2 };
        if (i === 0 && !mods.includes('patrol')) type = 'drone';
      } else {
        const dir = p.z < 15 ? 1 : p.z > d.len - 15 ? -1 : pick([-1, -1, 1]);
        a = w.spot(V.species[type].r, p.z + dir * R(13, 24), 4);
      }
      ai.spawn(type, a.x, a.z);
    }
    if (mods.includes('vents') && room > count) {
      const near = w.vents.filter(a => dist(a, p) < 23 && dist(a, p) > 4);
      for (let i = 0; i < Math.min(4, room - count); i++) {
        const a = pick(near.length ? near : w.vents);
        ai.spawn('skitter', a.x + R(-0.4, 0.4), a.z, 10);
      }
    }
    if (!initial && count > 0) {
      g.notice('Wave ' + g.wave + ' • ' + ai.foes.length + ' contacts');
      sound.play('scream', 0.38, 0.72);
    }
    g.nextWave = Math.max(3.35, 7.1 - g.wave * 0.32 - level * 0.26);
  }
  function queen(dt) {
    const q = g.queen;
    if (!q) return;
    const phase = q.hp < q.max * 0.33 ? 3 : q.hp < q.max * 0.68 ? 2 : 1;
    if (q.phase !== phase) {
      q.phase = phase;
      g.notice(phase === 2 ? 'The Queen calls her brood' : 'The Queen is enraged');
      sound.play('scream', 0.82, 0.44);
      g.nextWave = 0.6;
      g.royalCD = 0.62;
    }
    if ((g.royalCD -= dt) > 0) return;
    g.royalCD = [0, 4.8, 3.6, 2.35][phase];
    q.slash = 0.44;
    const n = phase === 1 ? 1 : phase === 2 ? 3 : 5;
    for (let i = 0; i < n; i++) g.arms.launchAcid(q, g.p, (i - (n - 1) / 2) * 0.13);
    if (phase > 1 && dist(g.p, q) < 13 && g.world.clear(q, g.p)) {
      const a = Math.atan2(g.p.x - q.x, g.p.z - q.z);
      q.vx = 16 * Math.sin(a);
      q.vz = 16 * Math.cos(a);
    }
  }
  function supplies(dt) {
    const { world: w, p, models: A, fx: F, arms } = g;
    if ((g.dropCD -= dt) <= 0) {
      const a = w.spot(0.65, p.z, 13);
      g.drop(a.x, a.z);
      g.dropCD = 6;
      if (g.drops.length >= 18) g.drops.shift();
    }
    for (let i = g.drops.length - 1; i >= 0; i--) {
      const item = g.drops[i],
        { x, z, kind } = item,
        armor = kind === 'armor',
        ammo = kind === 'ammo';
      const color = armor ? 0xffbd52 : ammo ? 0x57e2ff : 0xff503b,
        y = w.floor(z) + 0.35 + 0.06 * Math.sin(3 * g.time + x);
      A.box(x, y, z, 0.92, 0.56, 0.62, 0x37444c);
      F.box(x, y + 0.11, z, 0.96, 0.098, 0.66, color);
      F.add('gem', x, y + 0.65, z, 0.32, 0.44, 0.32, color, 0, g.time);
      if (dist(item, p) > 1.65) continue;
      if (armor) {
        if (p.armor === 100) continue;
        p.armor = 100;
      } else if (ammo) {
        if (arms.ammo[0] === V.guns[0].max && arms.ammo[1] === V.guns[1].max) continue;
        for (let k of [0, 1]) arms.ammo[k] = Math.min(V.guns[k].max, arms.ammo[k] + (k ? 120 : 72));
      } else {
        if (arms.ammo[4] === V.guns[4].max) continue;
        arms.ammo[4] = Math.min(V.guns[4].max, arms.ammo[4] + 4);
      }
      g.notice(armor ? 'Armor restored to 100%' : ammo ? 'Shells and bolts replenished' : 'Rockets replenished');
      g.drops.splice(i, 1);
      sound.play('click', 0.7, 1.5);
    }
  }
  function interact() {
    if (mode !== 'run' || g.queen) return;
    const [x, z] = g.d.tasks[g.task];
    if (Math.hypot(x - g.p.x, z - g.p.z) > V.reach) return;
    sound.play('chime', 0.68);
    if (g.task + 1 < g.d.tasks.length) {
      g.task++;
      g.checkpoint = { x, z };
      g.ai.reinforce();
      g.p.hp = 100;
      if (g.d.checkpoints) g.notice(g.d.checkpoints[g.task - 1], true);
      else g.notice('Checkpoint • squad reinforced');
      $('use').hidden = true;
      if (g.d.reveal) briefing(g.d.reveal);
      if (g.level === 2)
        g.world.pools.forEach(a => {
          if (a.time === Infinity) a.time = 4;
        });
    } else if (g.level < 4) load(g.level + 1);
    else
      screen(
        'win',
        'All five decks secured',
        'The last transmission',
        '<p>' + V.ending + '</p><p class="orders">' + g.kills + ' personal kills · ' + g.total + ' squad kills</p>',
        [['Return to title', menu]]
      );
  }
  $('use').onclick = interact;
  function death() {
    screen('dead', 'Signal lost  /  Wave ' + g.wave, 'Knight fallen', '<p>' + g.d.name + ' · ' + g.kills + ' kills this run</p>', [
      [
        'Reinforce',
        () => {
          const p = g.p;
          Object.assign(p, g.checkpoint, { yaw: 0, pitch: 0, armor: 100, hp: 100, hurtCD: 2.6 });
          p.y = g.world.floor(p.z);
          g.hurtTime = 0;
          for (const a of g.ai.foes)
            if (dist(a, p) < 9) {
              const spot = g.world.spot(a.r, p.z < 18 ? p.z + 16 : p.z - 16, 3);
              Object.assign(a, spot);
              a.y = g.world.floor(a.z);
            }
          g.ai.reinforce();
          g.arms.ammo = V.guns.map(w => w.ammo ?? Infinity);
          g.arms.projectiles.length = 0;
          g.notice('Reinforcements deployed');
          resume();
        },
      ],
      ['End run', menu],
    ]);
  }
  function readout() {
    const a = g.arms,
      n = a.ammo[a.slot];
    set('readout', a.weapon.name + ' &nbsp; <strong>' + (n === Infinity ? '∞' : n) + '</strong>');
    const buttons = $('weapons').children;
    for (let i = 0; i < buttons.length; i++) buttons[i].classList.toggle('selected', a.slot === i);
  }
  function updateHUD() {
    const { p, queen: q, d, level } = g;
    for (const id of ['health', 'armor']) {
      const hp = id === 'health',
        v = Math.ceil(Math.max(0, hp ? p.hp : p.armor));
      set(
        id,
        svg(path(hp ? 'M8 2H16V8H22V16H16V22H8V16H2V8H8Z' : 'M12 1L22 5V11Q22 18 12 23Q2 18 2 11V5Z')) +
          '<i><b style="width:' +
          v +
          '%"></b></i>' +
          String(v).padStart(3, '0')
      );
    }
    set('team', g.ai.friends.filter(a => a.hp > 0).length + ' / ' + V.soldiers + ' Nighthawks');
    set(
      'score',
      '<small>Wave ' +
        String(g.wave).padStart(2, '0') +
        '</small>' +
        g.kills +
        ' kills' +
        (stats ? '<small>' + (g.fps || '–') + ' FPS</small>' : '')
    );
    set('deck', '0' + (level + 1) + ' &nbsp; / &nbsp; ' + d.name);
    const [x, z, text, action] = d.tasks[g.task],
      goal = q || { x, z },
      n = dist(p, goal);
    set('objective', q ? 'Slay the Choir Queen' : text);
    $('boss').hidden = !q;
    if (q) {
      $('boss').firstChild.style.width = Math.ceil((100 * q.hp) / q.max) + '%';
      $('boss').lastChild.textContent = 'Phase ' + q.phase + ' · ' + Math.ceil((100 * q.hp) / q.max) + '%';
    }
    const near = !q && n <= V.reach;
    $('use').hidden = !near;
    if (near) set('use', action);
    const marker = $('marker'),
      angle = Math.atan2(goal.x - p.x, p.z - goal.z) - p.yaw;
    const a = Math.atan2(Math.sin(angle), Math.cos(angle)),
      edge = clamp(a / Math.atan(Math.tan((g.camera.fov * Math.PI) / 360) * g.camera.aspect), -1, 1);
    marker.hidden = near;
    marker.style.left = 50 + edge * 40 + '%';
    marker.style.top = innerHeight > innerWidth ? '26%' : q ? '29%' : '24%';
    set(
      'marker',
      svg(
        Math.abs(edge) > 0.9
          ? path(edge > 0 ? 'M6 2L19 12L6 22L8 12Z' : 'M18 2L5 12L18 22L16 12Z')
          : '<path d="M12 2L21 12L12 22L3 12Z" stroke="currentColor" fill="#070910a0" stroke-width="2"/>' +
              path('M12 8L16 12L12 16L8 12Z')
      ) +
        Math.ceil(n) +
        ' m'
    );
    if (g.until && g.time > g.until) {
      set('notice', '');
      g.until = 0;
    }
    $('reticle').firstChild.style.transform =
      'translate(-50%,-50%) scale(' + ((g.arms.slot === 0 ? 1 : 0.55) + g.arms.recoil * 0.42) + ')';
    $('reticle').lastChild.style.opacity = g.hitTime > 0 ? 1 : 0;
    $('wound').style.opacity = Math.max(0, g.hurtTime * 1.9, p.hp < 28 ? 0.24 : 0);
    readout();
  }
  function play(dt) {
    const p = g.p;
    g.time += dt;
    p.hurtCD -= dt;
    g.hitTime -= dt;
    g.hurtTime -= dt;
    g.flash *= Math.exp(-23 * dt);
    g.shake *= Math.exp(-13 * dt);
    if (g.time - g.lastHurt > 6 && p.hp > 0 && p.hp < 100) p.hp = Math.min(100, p.hp + 6 * dt);
    if ((g.chime -= dt) < 0) {
      sound.play('chime', 0.29, R(0.56, 0.95), R(-0.7, 0.7));
      g.chime = R(12, 26);
    }
    if ((g.nextWave -= dt) <= 0 && !g.queenDead) wave();
    g.models.reset();
    g.fx.reset();
    input(dt);
    queen(dt);
    g.world.update(dt);
    g.ai.update(dt);
    supplies(dt);
    g.ai.render(dt);
    g.models.flush();
    g.fx.flush();
    updateHUD();
    if (p.hp <= 0) death();
  }
  function draw() {
    const { p, camera: c, arms } = g,
      shake = reduced ? 0 : g.shake;
    c.position.set(p.x, p.y + V.eye + 0.021 * Math.sin(arms.bob * 2), p.z);
    c.rotation.set(p.pitch + R(-0.18, 0.27) * shake, -p.yaw + R(-0.16, 0.16) * shake, R(-0.1, 0.1) * shake, 'YXZ');
    renderer.info.reset();
    g.post.draw();
  }
  V.bank?.ready.then(() => {
    redraw = true;
  });
  function frame(now) {
    requestAnimationFrame(frame);
    if (g) g.world.syncTextures();
    if (!g || (mode !== 'run' && !redraw)) return;
    const elapsed = (now - last) / 1000;
    last = now;
    if (mode === 'run') {
      play(clamp(elapsed, 0.001, 0.065));
      if (elapsed < 0.5) {
        fpsTime += elapsed;
        frames++;
      }
      if (fpsTime >= 1.8) {
        const fps = frames / fpsTime;
        g.fps = Math.round(fps);
        if (fps < 53 && scale > 0.86) {
          scale = Math.max(0.85, scale - 0.15);
          stable = 0;
          resize();
        } else if (fps > 57 && scale < 1.6 && ++stable > 3) {
          scale = Math.min(1.6, scale + 0.1);
          stable = 0;
          resize();
        } else if (fps <= 57) stable = 0;
        frames = fpsTime = 0;
      }
    } else {
      g.models.reset();
      g.fx.reset();
      g.ai.render();
      g.models.flush();
      g.fx.flush();
    }
    draw();
    redraw = false;
  }
  $('view').addEventListener('webglcontextlost', e => {
    e.preventDefault();
    blur();
  });
  $('view').addEventListener('webglcontextrestored', () => {
    redraw = true;
  });
  requestAnimationFrame(frame);
})();
