'use strict';
(() => {
  const { range: R, clamp, dist } = V;
  // Distance to an upright ellipsoid. All pellets stop at their first world or body hit.
  function strike(o, dx, dy, dz, a, max) {
    const r = a.r * 1.1,
      h = a.h * 0.55,
      x = (o.x - a.x) / r,
      y = (o.y - a.y - a.h * 0.5) / h,
      z = (o.z - a.z) / r;
    const u = dx / r,
      v = dy / h,
      w = dz / r,
      k = u * u + v * v + w * w,
      b = x * u + y * v + z * w,
      c = x * x + y * y + z * z - 1;
    if (c <= 0) return 0;
    if (b >= 0 || b * b < k * c) return max;
    return Math.min(max, (-b - Math.sqrt(b * b - k * c)) / k);
  }
  V.Arsenal = class {
    constructor(g) {
      this.g = g;
      this.slot = 0;
      this.delay = 0;
      this.recoil = 0;
      this.bob = 0;
      this.traces = [];
      this.bits = [];
      this.stains = [];
      this.projectiles = [];
      this.ammo = V.guns.map(w => w.ammo ?? Infinity);
      this.view = new THREE.Scene();
      this.cam = new THREE.PerspectiveCamera(59, 1, 0.015, 8);
      this.view.add(new THREE.HemisphereLight(0xe5e8ff, 0x765353, 0.92));
      const rim = new THREE.DirectionalLight(0xffdbab, 1.1);
      rim.position.set(-2, 4, -2);
      this.view.add(rim);
      this.spark = new THREE.PointLight(0xff9d44, 0, 1.7);
      this.view.add(this.spark);
      this.meshes = V.guns.map((w, i) => this.gunModel(i));
      this.select(0, true);
    }
    select(i, silent = false) {
      this.slot = i;
      this.weapon = V.guns[i];
      this.meshes.forEach((m, j) => (m.visible = i === j));
      if (!silent) {
        this.g.sound.play('click', 0.72);
        this.delay = Math.max(0.09, this.delay);
        this.recoil = 0.55;
      }
    }
    gunModel(i) {
      // Local coordinates. Muzzle looks along -Z. The weapon uses an independent near plane.
      const A = new V.Batch(),
        box = A.box.bind(A),
        orb = A.orb.bind(A);
      const gold = 0xbb9054,
        edge = 0x838c93,
        iron = 0x414857,
        black = 0x171822,
        red = 0x850e17,
        glow = 0xff4a16;
      const tube = (x, y, z, r, l, c) => A.add('rod', x, y, z, r, l, r, c, Math.PI / 2);
      tube(0.024, -0.089, 0.11, 0.212, 0.47, black);
      for (let j = 0; j < 4; j++) tube(0.024, -0.088, 0.065 + j * 0.072, 0.224 + j * 0.019, 0.056, j === 2 ? gold : iron);
      if (i < 2 || i === 4) {
        tube(-0.15, -0.1, -0.08, 0.156, 0.42, iron);
        orb(-0.107, -0.06, -0.25, 0.19, 0.171, 0.263, black);
        for (let j = 0; j < 4; j++) box(-0.114, -0.008, -0.21 - j * 0.043, 0.079, 0.081, 0.036, edge);
        if (i === 4) {
          tube(0, 0, -0.208, 0.308, 0.93, 0x3e453e);
          for (let j = 0; j < 6; j++) tube(0, 0, 0.15 - 0.15 * j, 0.34, 0.042, j % 3 === 2 ? gold : black);
          tube(-0.16, 0.089, -0.23, 0.105, 0.29, black);
          tube(-0.16, 0.089, -0.08, 0.081, 0.012, red);
        } else {
          const w = i ? 0.162 : 0.224;
          for (let s of i ? [0] : [-1, 1]) {
            tube(s * 0.05, 0.03, -0.426, 0.101, 0.57, iron);
            for (let k = 0; k < 6; k++) tube(s * 0.05, 0.03, -0.403 - 0.054 * k, 0.114, 0.025, k === 4 ? gold : black);
          }
          box(0, 0, -0.14, w, 0.21, 0.71, iron);
          box(0, 0.094, -0.138, w + 0.014, 0.046, 0.645, black);
          box(0, 0.123, -0.12, 0.088, 0.027, 0.611, edge);
          for (let j = 0; j < 12; j++) box(0, 0.141, 0.153 - 0.043 * j, 0.106, 0.017, 0.021, j === 1 ? gold : black);
          for (let s of [-1, 1]) {
            box(s * w * 0.472, 0.079, -0.087, 0.028, 0.053, 0.638, gold);
            box(s * w * 0.51, 0.004, -0.07, 0.025, 0.081, 0.57, i ? iron : red);
            box(s * 0.043, 0.174, 0.054, 0.024, 0.077, 0.063, black);
            box(s * 0.043, 0.207, 0.052, 0.018, 0.009, 0.025, gold);
            for (let j = 0; j < 6; j++) box(s * w * 0.538, 0.009, -0.24 + j * 0.061, 0.022, 0.053, 0.015, gold, -0.34);
          }
          box(0, 0.16, -0.45, 0.031, 0.111, 0.03, black);
          box(0, 0.208, -0.45, 0.016, 0.019, 0.035, glow);
          box(0, 0.026, 0.203, w + 0.02, 0.183, 0.1, black);
          box(0, 0.036, 0.26, w * 0.77, 0.104, 0.024, iron);
          box(0, 0.041, 0.277, 0.049, 0.049, 0.018, gold, 0, 0, 0.785);
          if (!i) {
            tube(-0.065, -0.125, -0.101, 0.304, 0.18, black);
            tube(-0.065, -0.125, -0.056, 0.313, 0.018, gold);
          }
        }
      } else if (i === 2) {
        box(0, 0, 0, 0.14, 0.22, 0.38, iron);
        box(0, 0.01, -0.19, 0.21, 0.32, 0.07, gold);
        box(0, 0, -0.68, 0.079, 0.227, 0.99, black);
        box(0, 0, -0.68, 0.09, 0.164, 0.94, red);
        box(0, 0, -0.69, 0.1, 0.056, 0.84, gold);
        for (let j = 0; j < 18; j++) for (let s of [-1, 1]) box(0, s * 0.129, -0.238 - 0.052 * j, 0.084, 0.068, 0.036, edge, 0.59);
      } else {
        orb(0, 0, -0.14, 0.48, 0.39, 0.47, iron);
        for (let j = 0; j < 4; j++) {
          const x = (j - 1.5) * 0.105;
          box(x, 0.055, -0.278, 0.094, 0.215, 0.19, black);
          box(x, 0.111, -0.29, 0.088, 0.123, 0.157, edge);
          box(x, 0.109, -0.377, 0.085, 0.071, 0.026, gold);
          box(x, 0.157, -0.304, 0.054, 0.045, 0.032, 0x66dffa);
        }
        box(-0.197, -0.044, -0.19, 0.147, 0.138, 0.181, gold, 0, 0.43);
        tube(0, 0, 0.018, 0.428, 0.126, black);
        tube(0, 0, 0.087, 0.43, 0.048, gold);
      }
      return A.mesh(this.view, new THREE.MeshPhongMaterial({ vertexColors: true, specular: 0x61554c, shininess: 23 }));
    }
    aim() {
      const { p, ai, world } = this.g,
        sp = Math.sin(p.pitch),
        cp = Math.cos(p.pitch);
      let x = Math.sin(p.yaw) * cp,
        y = sp,
        z = -Math.cos(p.yaw) * cp;
      const o = { x: p.x, y: p.y + V.eye, z: p.z };
      let best = 0.977,
        lock;
      // Gentle cone assistance, wider vertically for ankle-height rushers.
      for (const a of ai.foes) {
        if (a.hp <= 0) continue;
        const ax = a.x - o.x,
          ay = a.y + a.h * 0.54 - o.y,
          az = a.z - o.z,
          n = Math.hypot(ax, ay, az);
        const dot = (ax * x + ay * y + az * z) / n;
        const score = dot + (a.type === 'skitter' && n < 5 ? 0.12 : 0);
        if (score > best && world.clear(p, a, V.eye, a.h * 0.54)) {
          lock = [ax / n, ay / n, az / n];
          best = score;
        }
      }
      if (lock) {
        [x, y, z] = lock;
      }
      return { o, x, y, z };
    }
    fire() {
      const g = this.g,
        p = g.p,
        w = this.weapon;
      if (this.ammo[this.slot] <= 0) {
        g.notice('Empty • switch weapons or find ammo');
        this.delay = 0.35;
        g.sound.play('click', 0.5, 0.73);
        return;
      }
      this.ammo[this.slot]--;
      this.delay += w.interval;
      this.recoil = w.kick;
      g.shake = Math.max(g.shake, w.kick * 0.047);
      g.sound.play(w.id, w.id === 'saw' ? 0.58 : 0.84, w.id === 'saw' ? 1 + 0.11 * Math.sin(g.time * 17) : 1);
      const { x, y, z, o } = this.aim(),
        sy = Math.sin(p.yaw),
        cy = Math.cos(p.yaw);
      if (w.arc) {
        for (const a of g.ai.foes) {
          const d = dist(a, p),
            dx = (a.x - p.x) / Math.max(d, 0.01),
            dz = (a.z - p.z) / Math.max(d, 0.01);
          if (
            a.hp <= 0 ||
            d > w.range + a.r ||
            dx * sy - dz * cy < Math.cos(w.arc) ||
            !g.world.clear(p, a, V.eye - 0.31, a.h * 0.51)
          )
            continue;
          g.ai.damage(a, w.damage, dx, dz, w.push, true, w.id === 'fist');
          this.burst(a.x, a.y + a.h * 0.52, a.z, 0xa60823, 12, 5);
        }
        if (w.id === 'fist')
          for (let i = -12; i <= 12; i++) {
            const t = p.yaw + i * 0.112;
            this.tracer(p.x, o.y - 0.64, p.z, p.x + Math.sin(t) * 5, p.y + 0.33, p.z - Math.cos(t) * 5, 0x75eaff, 0.05);
          }
        return;
      }
      g.flash = g.reduced ? 0.31 : 0.97;
      if (w.id === 'rocket') {
        this.projectiles.push({ ...o, dx: x, dy: y, dz: z, acid: false, life: 2.5 });
        return;
      }
      const startX = p.x + x * 0.9 + cy * 0.22,
        startY = o.y - 0.21 + y * 0.9,
        startZ = p.z + z * 0.9 + sy * 0.22;
      for (let j = 0; j < w.pellets; j++) {
        const rad = j ? Math.sqrt((j + Math.random()) / w.pellets) : 0,
          angle = j * 2.4 + R(-0.4, 0.4);
        const off = rad * w.sx * Math.cos(angle);
        let dx = x + cy * off,
          dy = y + rad * w.sy * Math.sin(angle),
          dz = z + sy * off;
        const norm = Math.hypot(dx, dy, dz);
        dx /= norm;
        dy /= norm;
        dz /= norm;
        let hit = null,
          t = g.world.ray(o.x, o.y, o.z, dx, dy, dz, w.range);
        for (const a of g.ai.foes) {
          if (a.hp <= 0) continue;
          const k = strike(o, dx, dy, dz, a, t);
          if (k < t) {
            t = k;
            hit = a;
          }
        }
        const ex = o.x + dx * t,
          ey = o.y + dy * t,
          ez = o.z + dz * t;
        this.tracer(startX, startY, startZ, ex, ey, ez, j % 3 ? 0xffab46 : 0xffffbc, j ? 0.012 : 0.025);
        if (hit) {
          const n = w.damage * (w.pellets === 1 ? 1 : clamp(1.3 - t * 0.049, 0.3, 1));
          g.ai.damage(hit, n, dx, dz, w.push * (j ? 0.21 : 1), true);
          this.burst(ex, ey, ez, 0xc30b31, j ? 2 : 6, 4);
        } else if (t < w.range && j < 5) this.burst(ex, ey, ez, 0xffc268, 3, 3);
      }
    }
    launchAcid(a, b, offset) {
      const x = a.x,
        y = a.y + a.h * 0.72,
        z = a.z,
        theta = Math.atan2(b.x - x, b.z - z) + offset;
      const rise = b.y + b.h * 0.53 - y,
        n = Math.hypot(dist(a, b), rise),
        k = dist(a, b) / n;
      this.projectiles.push({ x, y, z, dx: Math.sin(theta) * k, dy: rise / n, dz: Math.cos(theta) * k, acid: true, life: 4 });
      this.g.sound.play('acid', 0.36, 0.92, 0, 0.21);
    }
    detonate(o) {
      const g = this.g,
        w = V.guns[4];
      g.sound.play('boom', 0.99);
      g.shake = 0.17;
      g.flash = g.reduced ? 0.28 : 1;
      this.burst(o.x, o.y, o.z, 0xff8227, 42, 12);
      this.burst(o.x, o.y, o.z, 0xffe984, 17, 8);
      for (const a of g.ai.foes) {
        const d = dist(o, a);
        if (d > w.blast + a.r || !g.world.clear(o, a, 0, a.h * 0.5)) continue;
        g.ai.damage(
          a,
          w.damage * clamp(1.2 - d / w.blast, 0.2, 1),
          (a.x - o.x) / Math.max(0.1, d),
          (a.z - o.z) / Math.max(0.1, d),
          w.push,
          true,
          true
        );
      }
    }
    tracer(x, y, z, ex, ey, ez, c, width) {
      if (this.traces.length < 90) this.traces.push({ x, y, z, ex, ey, ez, c, width, life: 0.065 });
    }
    burst(x, y, z, c, count, speed) {
      if ((c === 0xa60823 || c === 0xbf0e35 || c === 0x8b1427) && count > 7) {
        if (this.stains.length >= 36) this.stains.shift();
        this.stains.push({ x, z, size: R(0.74, 1.66), angle: R(0, 6.28), life: 30 });
      }
      for (let j = 0; j < count && this.bits.length < 250; j++)
        this.bits.push({
          x,
          y,
          z,
          c,
          dx: R(-1, 1) * speed,
          dy: R(-0.3, 1) * speed,
          dz: R(-1, 1) * speed,
          size: R(0.037, 0.155) * Math.min(1.7, speed / 5),
          life: R(0.18, 0.65),
        });
    }
    update(dt, trigger, moving) {
      const g = this.g;
      this.delay = Math.max(-dt, this.delay - dt);
      this.recoil *= Math.exp(-dt * 12);
      if (moving) this.bob += dt * 11;
      if (trigger && this.delay <= 0) this.fire();
      else if (!trigger) this.delay = Math.max(0, this.delay);
      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const o = this.projectiles[i],
          d = (o.acid ? 13 : 46) * dt;
        let t = g.world.ray(o.x, o.y, o.z, o.dx, o.dy, o.dz, d),
          target = null;
        const check = a => {
          if (a.hp <= 0) return;
          const k = strike(o, o.dx, o.dy, o.dz, a, t);
          if (k < t) {
            t = k;
            target = a;
          }
        };
        if (o.acid) {
          check(g.p);
          for (const a of g.ai.friends) check(a);
        } else for (const a of g.ai.foes) check(a);
        const step = t < d ? Math.max(0, t - 0.05) : t;
        o.x += o.dx * step;
        o.y += o.dy * step;
        o.z += o.dz * step;
        if (t < d || (o.life -= dt) <= 0) {
          if (o.acid) {
            if (target) g.ai.damage(target, 14);
            this.burst(o.x, o.y, o.z, 0xb6ff31, 9, 3);
            if (g.world.pools.length < 36) g.world.pools.push({ x: o.x, z: o.z, r: 1.26, time: 4.6 });
          } else this.detonate(o);
          this.projectiles.splice(i, 1);
        } else {
          g.fx.orb(o.x, o.y, o.z, 0.37, 0.37, 0.37, o.acid ? 0xbaff39 : 0xffda73);
          if (!o.acid) this.burst(o.x, o.y, o.z, 0xf77a26, 2, 2);
        }
      }
      for (let i = this.traces.length - 1; i >= 0; i--) {
        const a = this.traces[i];
        g.fx.line(a.x, a.y, a.z, a.ex, a.ey, a.ez, a.width, a.c);
        if ((a.life -= dt) <= 0) this.traces.splice(i, 1);
      }
      for (let i = this.bits.length - 1; i >= 0; i--) {
        const a = this.bits[i],
          r = a.size * Math.min(1, a.life * 5);
        a.x += a.dx * dt;
        a.y += a.dy * dt;
        a.z += a.dz * dt;
        a.dy -= 17 * dt;
        const pool = a.c === 0xa60823 || a.c === 0xc30b31 || a.c === 0xbf0e35 ? g.models : g.fx;
        pool.box(a.x, a.y, a.z, r, r * 1.47, r, a.c, a.life * 8, a.dy);
        if ((a.life -= dt) <= 0 || a.y < g.world.floor(a.z)) this.bits.splice(i, 1);
      }
      for (let i = this.stains.length - 1; i >= 0; i--) {
        const a = this.stains[i],
          r = a.size * Math.min(1, a.life * 0.5);
        g.models.orb(a.x, g.world.floor(a.z) + 0.05, a.z, r * 1.46, 0.045, r, 0x500719, 0, a.angle);
        if ((a.life -= dt) <= 0) this.stains.splice(i, 1);
      }
      if (g.flash > 0.23 && !g.reduced) {
        const p = g.p,
          y = p.y + V.eye + Math.sin(p.pitch) * 1.3;
        const co = Math.cos(p.yaw),
          si = Math.sin(p.yaw),
          mx = p.x + si * 1.3 + co * 0.19,
          mz = p.z - co * 1.3 + si * 0.19;
        g.fx.orb(mx, y - 0.19, mz, 0.21, 0.19, 0.23, 0xffffc2);
        for (let j = 0; j < 7; j++) {
          const t = j * 0.898 + g.time,
            len = R(0.13, 0.39) * g.flash,
            u = Math.cos(t) * len,
            v = Math.sin(t) * len;
          g.fx.line(mx, y - 0.19, mz, mx + co * u + si * 0.28, y - 0.19 + v, mz + si * u - co * 0.28, 0.052, 0xffad38, 'thorn');
        }
      }
    }
    render(renderer, aspect) {
      if (this.cam.aspect !== aspect) {
        this.cam.aspect = aspect;
        this.cam.updateProjectionMatrix();
      }
      const g = this.g,
        m = this.meshes[this.slot],
        k = this.recoil,
        side = Math.min(1, aspect * 0.92),
        bob = Math.sin(this.bob);
      m.position.set(0.295 * side + 0.012 * bob, -0.343 + Math.sin(this.bob * 2) * 0.009 - 0.016 * k, -0.68 + k * 0.071);
      m.rotation.set(0.073 + 0.123 * k, 0.18 * side, -0.046 - 0.086 * k);
      if (this.slot === 2) {
        m.rotation.set(0.71 - 0.85 * k, 0.32 + k, -0.38 + k);
        m.position.y += 0.03;
      }
      if (this.slot === 3) {
        m.position.z -= k * 0.41;
        m.position.y += k * 0.074;
        m.position.x -= k * 0.12;
      }
      this.spark.position.set(0.02, -0.06, -1.3);
      this.spark.intensity = g.flash * 4.2;
      renderer.clearDepth();
      renderer.render(this.view, this.cam);
    }
  };
})();
