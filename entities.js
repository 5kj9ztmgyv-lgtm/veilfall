'use strict';
(() => {
  const { range: R, pick, dist, clamp } = V,
    PI = Math.PI;
  const armor = 0x576372,
    steel = 0x85919e,
    trim = 0xc99953,
    dark = 0x1b222c,
    bone = 0xe9bb88;
  function body(x, z, y, r, h, hp) {
    return {
      x,
      z,
      y,
      r,
      h,
      hp,
      max: hp,
      angle: PI,
      air: 0,
      vy: 0,
      vx: 0,
      vz: 0,
      step: R(0, 6),
      cool: R(0.2, 1.1),
      think: 0,
      flash: 0,
      hit: 0,
      slash: 0,
      side: pick([-1, 1]),
      avoid: 0,
    };
  }
  V.Entities = class {
    constructor(g) {
      this.g = g;
      this.friends = [];
      this.foes = [];
      this.all = [];
      for (let i = 0; i < V.soldiers; i++) {
        const s = i % 2 ? 1 : -1,
          lane = s * (2.6 + ((i >> 1) % 4) * 2.05),
          ahead = (i % 8 < 4 ? 4 : 0) + R(-1, 2) - (i >= 8 ? 4 : 0);
        const f = { ...body(0, 0, 0, 0.47, 2.13, 155), lane, ahead, ally: true, blade: i % 4 === 1 || i % 4 === 2, slot: i };
        this.revive(f, true);
        this.friends.push(f);
        this.all.push(f);
      }
    }
    revive(f, first = false) {
      const { world: w, p, checkpoint } = this.g;
      let x = f.lane,
        z = clamp((first ? p : checkpoint).z - f.ahead, 2, w.d.len - 2);
      if (!first) x = checkpoint.x + R(-4.5, 4.5);
      if (!w.free(x, z, 0.64)) ({ x, z } = w.spot(0.65, z, 4));
      Object.assign(f, { x, z, y: w.floor(z), hp: f.max, spawn: 0, think: 0, target: null });
    }
    reinforce() {
      for (const f of this.friends)
        if (f.hp <= 0) this.revive(f);
        else f.hp = f.max;
    }
    spawn(type, x, z, air = 0) {
      const st = V.species[type],
        w = this.g.world;
      if (!w.free(x, z, st.r)) ({ x, z } = w.spot(st.r, z, 5));
      const a = { ...body(x, z, w.floor(z) + air, st.r, st.h, st.hp), type, st, air, angle: 0, phase: 1 };
      this.foes.push(a);
      this.all.push(a);
      if (type === 'queen') this.g.queen = a;
      return a;
    }
    damage(a, n, dx = 0, dz = 0, push = 0, byPlayer = false, pierce = false) {
      const g = this.g;
      if (a.hp <= 0) return;
      if (a === g.p) {
        g.hurt(n);
        return;
      }
      const plate = (!a.cracked && !pierce && a.st?.plate) || 0;
      a.hp -= n * (1 - plate);
      a.hit = 0.086;
      if (pierce && a.st?.plate && a !== g.queen) a.cracked = true;
      if (push) {
        const force = push * (a === g.queen ? 0.07 : a.type === 'guard' ? 0.57 : 1);
        a.vx = clamp(a.vx + dx * force, -27, 27);
        a.vz = clamp(a.vz + dz * force, -27, 27);
        if (force > 10) a.vy = Math.max(a.vy, force * 0.26);
      }
      if (byPlayer) g.hitTime = 0.12;
      if (a.hp > 0) return;
      if (a.ally) {
        a.spawn = R(10, 16);
        g.sound.play('hit', 0.19, 0.68, 0, 0.3);
      } else {
        g.total++;
        if (byPlayer) g.kills++;
        if (a !== g.queen && Math.random() < 0.12) g.drop(a.x, a.z);
        if (a === g.queen) {
          g.bossDown();
        } else g.sound.play('scream', 0.22 * clamp(13 / dist(a, g.p), 0.18, 1), R(0.68, 1.3), 0, 0.35);
      }
      g.arms.burst(a.x, a.y + a.h * 0.52, a.z, a.ally ? 0x8b1427 : 0xbf0e35, a === g.queen ? 72 : 14, 6);
    }
    choose(a) {
      const g = this.g,
        p = g.p;
      let target = null,
        best = a.ally ? 47 : 200;
      if (!a.ally) {
        target = p;
        best = dist(a, p) * (a.type === 'drone' ? 0.56 : 0.87);
      }
      if (a !== g.queen)
        for (const b of a.ally ? this.foes : this.friends) {
          if (b.hp <= 0) continue;
          const n = dist(a, b);
          if (n < best && (!a.ally || g.world.clear(a, b, 1.38, b.h * 0.58))) {
            best = n;
            target = b;
          }
        }
      a.target = target;
      a.think = R(0.17, 0.35);
    }
    walk(a, x, z, speed, dt, stop) {
      const w = this.g.world;
      let dx = x - a.x,
        dz = z - a.z,
        n = Math.hypot(dx, dz);
      if (n > stop) {
        const u = Math.min(1, 1.2 / n);
        if (!w.free(a.x + dx * u, a.z + dz * u, a.r) || a.avoid > 0) {
          const goal = w.route(a, x, z);
          dx = goal.x - a.x;
          dz = goal.z - a.z;
          n = Math.hypot(dx, dz);
        }
        const amount = (speed * dt) / Math.max(0.05, n),
          ox = a.x,
          oz = a.z;
        w.move(a, dx * amount, dz * amount);
        if (Math.hypot(a.x - ox, a.z - oz) < speed * dt * 0.18) {
          a.avoid = 0.55;
          a.side *= -1;
          w.move(a, -dz * amount * a.side, dx * amount * a.side);
        }
        a.step += dt * speed * 2.48;
      }
    }
    knight(a, dt) {
      const g = this.g,
        p = g.p,
        b = a.target,
        w = g.world;
      let x = a.lane,
        z = clamp(p.z - a.ahead - (a.slot < 8 ? 5 : 1), 2, g.d.len - 2);
      if (Math.abs(p.x) > 7) x = clamp(x + p.x * 0.52, -g.d.w + 1, g.d.w - 1);
      if (!w.free(x, z, 0.55)) x *= 0.62;
      let stop = 0.84;
      if (b && b.hp > 0) {
        const n = dist(a, b);
        a.angle = Math.atan2(b.x - a.x, b.z - a.z);
        if (n < 3.1 || (a.blade && n < 9 && dist(a, p) < 16)) {
          x = b.x;
          z = b.z;
          stop = 1.54;
          if (n < 2.34 && a.cool <= 0 && w.clear(a, b)) {
            a.slash = 0.38;
            a.cool = 1.04;
            this.damage(b, 27, Math.sin(a.angle), Math.cos(a.angle), 2);
            g.sound.play('saw', 0.12, 0.83, 0, 0.26);
          }
        } else if (a.cool <= 0 && w.clear(a, b, 1.38, b.h * 0.58)) {
          const dx = Math.sin(a.angle),
            dz = Math.cos(a.angle);
          a.flash = 0.07;
          a.cool = R(0.6, 1.04);
          g.arms.tracer(a.x + dx * 0.95, a.y + 1.38, a.z + dz * 0.95, b.x, b.y + b.h * 0.58, b.z, 0xffab46, 0.026);
          g.sound.play('rifle', clamp(1 / (dist(a, p) + 1), 0.025, 0.17), 0.86, (a.x - p.x) * 0.095, 0.089);
          if (Math.random() < 0.59) this.damage(b, 9, dx, dz, 0.26);
          if (n < 18 && dist(a, p) < 11) return;
        }
      } else a.angle = Math.atan2(x - a.x, z - a.z);
      if (Math.hypot(a.x - p.x, a.z - p.z) < 1.8) {
        x = p.x + Math.sign(a.lane) * 2.8;
        z = p.z;
        stop = 0.2;
      }
      this.walk(a, x, z, dist(a, p) > 15 ? 7.4 : 4.05, dt, stop);
    }
    bug(a, dt) {
      const g = this.g,
        w = g.world,
        b = a.target;
      if (!b || b.hp <= 0 || a.air > 0.7) return;
      const st = a.st,
        n = dist(a, b),
        d = Math.max(0.01, n),
        dx = (b.x - a.x) / d,
        dz = (b.z - a.z) / d;
      a.angle = Math.atan2(dx, dz);
      let x = b.x,
        z = b.z,
        speed = st.speed * (g.mods.includes('blood') ? 1.28 : 1);
      const sp = a.type === 'spitter',
        q = a === g.queen;
      if (q) speed *= 1 + (a.phase - 1) * 0.22;
      if (a.type === 'drone' && n > 4.5) {
        const offset = a.side * Math.min(n * 0.55, 5);
        x += dz * offset;
        z -= dx * offset;
        if (!w.free(x, z, a.r)) {
          x = b.x;
          z = b.z;
        }
      }
      if (n < st.reach && w.clear(a, b, sp ? a.h * 0.75 : a.h * 0.51, b.h * 0.54)) {
        if (a.cool <= 0) {
          a.cool = st.pace * R(0.89, 1.13);
          a.slash = 0.44;
          if (sp) {
            g.arms.launchAcid(a, b, 0);
          } else {
            this.damage(b, st.attack, dx, dz);
            if (q) g.shake = 0.17;
            if (b === g.p && a.type === 'skitter') g.sound.play('scream', 0.34, 1.3, 0, 0.5);
          }
        }
        if (sp && n < 6) this.walk(a, a.x - dx * 3, a.z - dz * 3, speed * 0.65, dt, 0.4);
      } else this.walk(a, x, z, speed, dt, Math.min(1.1, st.reach * 0.7));
    }
    update(dt) {
      const w = this.g.world;
      for (const a of this.all) {
        if (a.hp <= 0) {
          if (a.ally && (a.spawn -= dt) <= 0) this.revive(a);
          continue;
        }
        a.flash -= dt;
        a.hit -= dt;
        a.cool -= dt;
        a.slash -= dt;
        a.avoid -= dt;
        a.think -= dt;
        if (a.think <= 0 || !a.target || a.target.hp <= 0) this.choose(a);
        if (a.air > 0 || a.vy > 0) {
          a.vy -= 21 * dt;
          a.air = Math.max(0, a.air + a.vy * dt);
        }
        w.move(a, a.vx * dt, a.vz * dt);
        const decay = Math.exp(-5.6 * dt);
        a.vx *= decay;
        a.vz *= decay;
        if (a.ally) this.knight(a, dt);
        else this.bug(a, dt);
      }
      // Short-range separation prevents a whole wave occupying one hitbox.
      for (let i = 0; i < this.all.length; i++) {
        const a = this.all[i];
        if (a.hp <= 0) continue;
        let sx = 0,
          sz = 0;
        for (const b of this.all) {
          if (a === b || b.hp <= 0) continue;
          const x = a.x - b.x,
            z = a.z - b.z,
            l = x * x + z * z,
            r = a.r + b.r + 0.19;
          if (l < r * r && l > 0.0001) {
            const n = Math.sqrt(l),
              k = (r - n) / n;
            sx += x * k;
            sz += z * k;
          }
        }
        if (sx || sz) w.move(a, sx * dt * 4, sz * dt * 4);
      }
      for (let i = this.foes.length - 1; i >= 0; i--)
        if (this.foes[i].hp <= 0) {
          const a = this.foes[i];
          this.all.splice(this.all.indexOf(a), 1);
          this.foes.splice(i, 1);
        }
    }
    render() {
      const g = this.g,
        p = g.p,
        A = g.models,
        F = g.fx,
        fx = Math.sin(p.yaw),
        fz = -Math.cos(p.yaw);
      for (const a of this.all) {
        if (a.hp <= 0) continue;
        const dx = a.x - p.x,
          dz = a.z - p.z,
          n = dx * dx + dz * dz;
        if (dx * fx + dz * fz < Math.sqrt(n) * 0.14 - 3 || (a.ally && n < 1.6)) continue;
        const turn = a.angle,
          si = Math.sin(turn),
          co = Math.cos(turn),
          h = a.h,
          step = Math.sin(a.step),
          swing = Math.max(0, a.slash) * 2.27;
        const y = a.y + h * 0.018 * Math.cos(a.step * 2),
          hit = a.hit > 0;
        const px = (x, z) => a.x + (x * co + z * si) * h,
          pz = (x, z) => a.z + (z * co - x * si) * h;
        const part = (k, x, b, z, w, l, d, c, rx = 0, rz = 0, lit = false) =>
          (lit ? F : A).add(k, px(x, z), y + b * h, pz(x, z), w * h, l * h, d * h, c, rx, turn, rz);
        const line = (x, b, z, x1, b1, z1, w, c, k = 'box') =>
          A.line(px(x, z), y + b * h, pz(x, z), px(x1, z1), y + b1 * h, pz(x1, z1), w * h, c, k);
        A.orb(a.x, g.world.floor(a.z) + 0.075, a.z, a.r * 2.93, 0.055, a.r * 2.95, 0x101016);
        if (a.ally) {
          const c = hit ? 0xad5952 : armor;
          part('box', 0, 0.6, 0, 0.42, 0.36, 0.27, dark);
          part('orb', 0, 0.66, 0.057, 0.55, 0.41, 0.32, c);
          part('box', 0, 0.68, -0.18, 0.295, 0.318, 0.136, dark);
          part('box', 0, 0.643, -0.25, 0.22, 0.241, 0.05, c);
          part('box', 0, 0.698, -0.283, 0.113, 0.021, 0.022, 0x9ac7ed, 0, 0, true);
          part('box', 0, 0.42, 0, 0.42, 0.073, 0.31, 0x261e1c);
          part('box', 0, 0.367, -0.182, 0.19, 0.316, 0.06, 0x5b101c, -0.26);
          part('box', 0, 0.318, -0.228, 0.183, 0.027, 0.02, trim, -0.26);
          part('box', 0, 0.824, 0, 0.322, 0.082, 0.284, dark);
          part('box', 0, 0.866, 0.105, 0.134, 0.086, 0.091, dark, 0.31);
          part('orb', 0, 0.907, 0.015, 0.263, 0.26, 0.279, steel);
          part('box', 0, 0.994, 0, 0.04, 0.069, 0.197, trim, -0.092);
          part('box', 0, 0.883, -0.088, 0.194, 0.084, 0.137, 0x414957);
          part('box', 0, 0.863, 0.171, 0.083, 0.117, 0.071, c, 0.31);
          part('box', 0, 0.904, 0.134, 0.19, 0.041, 0.038, 0xff3726, 0, 0, true);
          part('box', 0, 0.963, 0.11, 0.227, 0.044, 0.136, dark, -0.18);
          for (let s of [-1, 1]) {
            const leg = s * step * 0.13;
            part('box', s * 0.112, 0.251, leg * 0.45, 0.154, 0.41, 0.173, dark, leg * 1.8);
            part('orb', s * 0.129, 0.201, leg * 0.72, 0.222, 0.263, 0.273, c);
            part('orb', s * 0.126, 0.354, leg * 0.31, 0.206, 0.19, 0.235, 0x3c4759);
            part('box', s * 0.112, 0.079, leg, 0.179, 0.144, 0.265, dark);
            part('orb', s * 0.264, 0.736, 0, 0.291, 0.276, 0.34, c);
            part('box', s * 0.254, 0.69, 0, 0.239, 0.031, 0.296, trim);
            part('orb', s * 0.244, 0.708, 0, 0.328, 0.186, 0.351, 0x343a47);
            part('orb', s * 0.254, 0.738, 0, 0.346, 0.18, 0.364, c);
            line(s * 0.107, 0.663, -0.281, 0, 0.602, -0.281, 0.015, trim);
            line(s * 0.171, 0.758, -0.125, s * 0.171, 0.569, -0.199, 0.08, 0x323d48, 'rod');
            part('box', s * 0.151, 0.678, -0.261, 0.042, 0.146, 0.041, trim);
            part('orb', s * 0.124, 0.278, leg * 0.68, 0.202, 0.05, 0.239, trim);
            line(s * 0.262, 0.665, 0.03, s * 0.147, 0.55, 0.24, 0.12, steel);
            if (n < 400) {
              part('box', s * 0.105, 0.25, leg + 0.074, 0.147, 0.162, 0.104, 0x424e5d);
              part('box', s * 0.105, 0.658, 0.206, 0.21, 0.044, 0.037, trim, 0, s * 0.24);
            }
          }
          part('box', 0, 0.423, 0.14, 0.144, 0.27, 0.039, 0x820f21, 0.13);
          if (a.slash > 0 || (a.blade && !a.target)) {
            line(0.16, 0.59, 0.22, 0.38 - swing * 0.57, 0.9 - swing * 0.35, 0.6, 0.105, steel);
            line(0.18, 0.576, 0.225, 0.4 - swing * 0.57, 0.884 - swing * 0.35, 0.62, 0.039, trim);
          } else {
            part('box', -0.068, 0.62, 0.32, 0.15, 0.15, 0.48, dark);
            part('box', -0.068, 0.645, 0.4, 0.153, 0.073, 0.26, armor);
            if (a.flash > 0) part('orb', -0.068, 0.635, 0.6, 0.12, 0.14, 0.34, 0xffc456, 0, 0, true);
          }
          continue;
        }
        const q = a.type === 'queen',
          heavy = q || a.type === 'warrior' || a.type === 'guard',
          sp = a.type === 'spitter';
        const carapace = hit ? 0xa52637 : a.cracked ? 0x752839 : q ? 0x321331 : heavy ? 0x392433 : 0x1c1829;
        const ridge = hit ? 0xff5640 : q ? 0xc38372 : heavy ? 0x865664 : 0x584965,
          light = sp ? 0xb3ff24 : q ? 0xff5928 : 0xff3038;
        if (a.type === 'skitter') {
          part('orb', 0, 0.54, 0, 1.3, 0.82, 1.59, carapace);
          part('orb', 0, 0.68, 0.45, 0.84, 0.52, 0.69, light, 0, 0, true);
          for (let s of [-1, 1])
            for (let i = -1; i <= 1; i++) {
              const x = s * (0.99 + 0.16 * step * i);
              line(0.32 * s, 0.45, i * 0.34, x, 0.87, i * 0.66, 0.16, ridge);
              line(x, 0.87, i * 0.66, x * 1.38, 0, i * 0.89, 0.2, bone, 'thorn');
            }
          continue;
        }
        // Forked masks, ribbed chests and scythe limbs. Boss wears a radial crown.
        const bulk = heavy ? 0.56 : 0.39;
        part('orb', 0, 0.574, -0.06, bulk, 0.57, 0.38, carapace, 0.29);
        part('orb', 0, 0.806, 0.105, 0.343, 0.36, 0.334, ridge, -0.28);
        part('orb', 0, 0.776, 0.212, 0.276, 0.276, 0.2, carapace);
        part('orb', 0, 0.72, 0.293, 0.061, 0.17, 0.043, light, 0, 0, true);
        if (sp) part('orb', 0, 0.62, -0.21, 0.43, 0.4, 0.47, light, 0, 0, true);
        if (n < 630 || q) for (let j = 0; j < 4; j++) part('orb', 0, 0.48 + j * 0.058, 0.06, 0.32 + j * 0.035, 0.039, 0.225, ridge);
        for (let s of [-1, 1]) {
          const foot = step * 0.18 * s;
          part('orb', s * 0.079, 0.824, 0.28, 0.067, 0.044, 0.071, light, 0, s * 0.41, true);
          line(s * 0.11, 0.85, 0.13, s * 0.22, 1.05, -0.09, 0.1, bone, 'thorn');
          line(s * 0.105, 0.43, -0.07, s * 0.174, 0.226, -0.137 + foot * 0.4, 0.128, carapace);
          line(s * 0.174, 0.226, -0.137 + foot * 0.4, s * 0.195, 0.036, 0.09 + foot, 0.086, ridge);
          part('orb', s * 0.18, 0.049, 0.129 + foot, 0.111, 0.084, 0.231, carapace);
          const ax = s * (bulk * 0.68 + 0.064),
            az = 0.21 + s * 0.071 * step + swing * 0.26;
          line(s * 0.139, 0.663, 0.01, ax, 0.486 + swing * 0.27, az, 0.102, carapace);
          line(ax, 0.486 + swing * 0.27, az, ax * 0.68, 0.144 + swing * 0.28, az + 0.206, 0.122, bone, 'thorn');
          if (heavy) {
            part('orb', s * 0.24, 0.697, 0, 0.32, 0.29, 0.37, ridge);
            line(s * 0.22, 0.71, -0.08, s * 0.42, 0.88, -0.26, 0.14, bone, 'thorn');
          }
          if (q || a.type === 'guard') {
            line(0.19 * s, 0.57, 0, 0.49 * s, 0.81, 0.23, 0.105, carapace);
            line(0.49 * s, 0.81, 0.23, 0.41 * s, 0.37, 0.5, 0.12, ridge, 'thorn');
          }
        }
        if (q)
          for (let i = -6; i <= 6; i++) {
            const x = Math.sin(i * 0.281),
              v = Math.cos(i * 0.281);
            line(x * 0.18, 0.79 + v * 0.1, 0, x * 0.59, 0.76 + v * 0.49, -0.14, 0.128, ridge, 'thorn');
            part('orb', x * 0.37, 0.77 + v * 0.29, 0.032, 0.061, 0.074, 0.07, light, 0, 0, true);
          }
      }
    }
  };
})();
