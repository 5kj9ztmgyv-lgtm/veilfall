'use strict';
(() => {
  if (!window.THREE) return;
  const T = THREE,
    { range: R, pick, clamp } = V,
    PI = Math.PI;
  const shapes = {
    box: new T.BoxGeometry(),
    orb: new T.IcosahedronGeometry(0.5, 0),
    rod: new T.CylinderGeometry(0.5, 0.5, 1, 7),
    thorn: new T.ConeGeometry(0.5, 1, 5),
    gem: new T.OctahedronGeometry(0.5),
  };
  const mat = new T.Matrix4(),
    normal = new T.Matrix3(),
    pos = new T.Vector3(),
    size = new T.Vector3(),
    q = new T.Quaternion(),
    euler = new T.Euler(),
    rgb = new T.Color(),
    up = new T.Vector3(0, 1, 0);
  function transform(x, y, z, w, h, d, rx, ry, rz) {
    if (rx?.isQuaternion) q.copy(rx);
    else q.setFromEuler(euler.set(rx || 0, ry || 0, rz || 0, 'YXZ'));
    return mat.compose(pos.set(x, y, z), q, size.set(w, h, d));
  }
  // Shared primitive interface. Static detail is baked once, moving parts use instancing.
  class Parts {
    box(...a) {
      this.add('box', ...a);
    }
    orb(...a) {
      this.add('orb', ...a);
    }
    spike(...a) {
      this.add('thorn', ...a);
    }
    line(ax, ay, az, bx, by, bz, w, c, kind = 'box') {
      pos.set(bx - ax, by - ay, bz - az);
      const len = pos.length();
      if (len < 0.0001) return;
      q.setFromUnitVectors(up, pos.multiplyScalar(1 / len));
      this.add(kind, (ax + bx) / 2, (ay + by) / 2, (az + bz) / 2, w, len, w, c, q);
    }
  }
  V.Batch = class extends Parts {
    constructor() {
      super();
      this.p = [];
      this.n = [];
      this.c = [];
      this.ix = [];
    }
    add(key, x, y, z, w, h, d, c, rx, ry, rz) {
      const g = shapes[key],
        a = g.attributes,
        start = this.p.length / 3;
      transform(x, y, z, w, h, d, rx, ry, rz);
      normal.getNormalMatrix(mat);
      rgb.set(c);
      for (let i = 0; i < a.position.count; i++) {
        pos.fromBufferAttribute(a.position, i).applyMatrix4(mat);
        this.p.push(pos.x, pos.y, pos.z);
        pos.fromBufferAttribute(a.normal, i).applyNormalMatrix(normal);
        this.n.push(pos.x, pos.y, pos.z);
        this.c.push(rgb.r, rgb.g, rgb.b);
      }
      if (g.index) for (const i of g.index.array) this.ix.push(start + i);
      else for (let i = 0; i < a.position.count; i++) this.ix.push(start + i);
    }
    mesh(scene, material = new T.MeshPhongMaterial({ vertexColors: true, shininess: 18, specular: 0x242223 })) {
      const g = new T.BufferGeometry();
      for (const [id, a] of [
        ['position', this.p],
        ['normal', this.n],
        ['color', this.c],
      ])
        g.setAttribute(id, new T.Float32BufferAttribute(a, 3));
      g.setIndex(this.ix);
      const m = new T.Mesh(g, material);
      scene.add(m);
      return m;
    }
  };
  V.Pool = class extends Parts {
    constructor(scene, caps, material) {
      super();
      this.m = {};
      for (const [key, cap] of Object.entries(caps)) {
        const o = (this.m[key] = new T.InstancedMesh(shapes[key].clone(), material, cap));
        o.instanceMatrix.setUsage(T.DynamicDrawUsage);
        o.frustumCulled = false;
        o.setColorAt(0, rgb);
        o.instanceColor.setUsage(T.DynamicDrawUsage);
        o.count = 0;
        scene.add(o);
      }
    }
    add(key, x, y, z, w, h, d, c, rx, ry, rz) {
      const o = this.m[key];
      if (!o || o.count >= o.instanceMatrix.count) return;
      o.setMatrixAt(o.count, transform(x, y, z, w, h, d, rx, ry, rz));
      o.setColorAt(o.count++, rgb.set(c));
    }
    reset() {
      for (const o of Object.values(this.m)) o.count = 0;
    }
    flush() {
      for (const o of Object.values(this.m)) {
        o.instanceMatrix.needsUpdate = true;
        o.instanceColor.needsUpdate = true;
      }
    }
  };
  function texture(w, h, paint) {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    paint(canvas.getContext('2d'), w, h);
    const t = new T.CanvasTexture(canvas);
    t.anisotropy = 4;
    return t;
  }
  function glow(b, x, y, r, c) {
    const g = b.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, c);
    g.addColorStop(1, 'transparent');
    b.fillStyle = g;
    b.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  function panel(s, t, x, y, z, w, h, ry = 0, lit = false) {
    const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: t, fog: !lit }));
    m.position.set(x, y, z);
    m.rotation.y = ry;
    s.add(m);
    return m;
  }
  // One transparent point batch for candles, stray sparks, throbbing buds and low fog.
  function atmosphere(g, lights) {
    const data = [],
      c = new T.Color();
    function dot(x, y, z, size, color, alpha, kind) {
      c.set(color);
      data.push(x, y, z, size, c.r, c.g, c.b, alpha, kind);
    }
    for (const a of lights) dot(...a);
    for (let i = 0; i < 220; i++)
      dot(R(-g.d.w, g.d.w), R(0.2, 12), R(0, g.d.len), R(0.02, 0.081), pick([0xff942f, 0xffc376, 0xf43d15]), R(0.45, 1), 1);
    if (g.mods.includes('mist'))
      for (let j = 0; j < 62; j++) dot(R(-g.d.w, g.d.w), R(0.16, 0.88), R(0, g.d.len), R(4, 9), 0x7dad42, 0.125, 2);
    const geo = new T.BufferGeometry(),
      a = new T.InterleavedBuffer(new Float32Array(data), 9);
    geo.setAttribute('position', new T.InterleavedBufferAttribute(a, 3, 0));
    geo.setAttribute('tone', new T.InterleavedBufferAttribute(a, 4, 4));
    geo.setAttribute('diameter', new T.InterleavedBufferAttribute(a, 1, 3));
    geo.setAttribute('kind', new T.InterleavedBufferAttribute(a, 1, 8));
    const m = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      uniforms: { clock: { value: 0 }, pixels: { value: 400 }, power: { value: 1 } },
      vertexShader: `
    attribute vec4 tone;
    attribute float diameter,kind;
    uniform float clock,pixels,power;
    varying vec4 tint;
    void main(){
      vec3 p=position;
      float flicker=1.0;
      if(kind>0.5){
        p.x+=sin(clock*0.43+p.z)*0.73;
        if(kind<1.5)p.y=mod(p.y+clock*0.56,12.0);
      }else flicker=power;
      vec4 v=modelViewMatrix*vec4(p,1.0);
      float d=max(-v.z,0.01);
      gl_Position=projectionMatrix*v;
      gl_PointSize=clamp(pixels*diameter/d,1.0,320.0);
      tint=vec4(tone.rgb,tone.a*flicker*smoothstep(0.4,2.2,d)*(1.0-smoothstep(23.0,67.0,d)));
    }`,
      fragmentShader: `
    varying vec4 tint;
    void main(){
      vec2 uv=gl_PointCoord*2.0-1.0;
      float a=max(0.,1.-length(uv));
      gl_FragColor=vec4(tint.rgb,tint.a*a*a);
    }`,
    });
    const points = new T.Points(geo, m);
    points.frustumCulled = false;
    g.scene.add(points);
    return m.uniforms;
  }
  function windowArt(id) {
    return texture(768, 768, (b, w, h) => {
      b.fillStyle = '#0a101b';
      b.fillRect(0, 0, w, h);
      if (id === 2) {
        for (let i = 0; i < 120; i++) {
          const x = R(-80, 830);
          glow(b, x, 580 - 0.6 * x + R(-100, 100), R(50, 230), pick(['#fd82ff32', '#65ffef55', '#4a49fd51']));
        }
        for (let i = 0; i < 1150; i++) {
          b.fillStyle = pick(['#bbfaff', '#ffe9ab', '#fff9']);
          b.fillRect(R(0, w), R(0, h), R(1, 3), 1.6);
        }
        glow(b, 375, 260, 208, '#c5fffd');
        b.fillStyle = '#192335';
        b.beginPath();
        b.arc(435, 300, 136, 0, PI * 2);
        b.fill();
        for (let i = 0; i < 12; i++) {
          b.beginPath();
          b.moveTo(179, 456);
          for (let j = 1; j <= 6; j++)
            b.lineTo(179 + Math.cos(i * 3) * j * 48 + R(-13, 13), 456 + Math.sin(i * 3) * j * 48 + R(-13, 13));
          b.strokeStyle = '#dbffff93';
          b.lineWidth = 1.7;
          b.stroke();
        }
        return;
      }
      glow(b, w / 2, h * 0.52, w * 0.65, ['#84cbff', '#ffcd77', '', '#af6046', '#c9163a'][id]);
      b.lineWidth = 9;
      for (let i = 0; i < 6; i++) {
        const x = 64 + 128 * i;
        b.beginPath();
        b.moveTo(x - 62, h);
        b.lineTo(x - 62, 208);
        b.quadraticCurveTo(x - 62, 127, x, 34);
        b.quadraticCurveTo(x + 62, 127, x + 62, 208);
        b.lineTo(x + 62, h);
        b.strokeStyle = '#060914';
        b.stroke();
        for (let j = 0; j < 8; j++) {
          const y = j * 88 + 163;
          b.beginPath();
          b.moveTo(x, y - 42);
          b.lineTo(x + 50, y);
          b.lineTo(x, y + 42);
          b.lineTo(x - 50, y);
          b.closePath();
          b.fillStyle = pick(['#12273959', '#00000022', '#ebb96638', '#fffad935']);
          b.fill();
          b.lineWidth = 4;
          b.strokeStyle = '#1c2025';
          b.stroke();
        }
      }
      for (let j = 0; j < 110; j++) {
        const x = R(0, w),
          y = R(150, h);
        b.fillStyle = '#070b11de';
        b.beginPath();
        b.moveTo(x, y);
        b.lineTo(x + R(-55, 55), y - 68);
        b.lineTo(x + R(-23, 75), y + 32);
        b.fill();
      }
      if (id === 0 || id === 1) {
        b.fillStyle = '#0c0d12';
        b.fillRect(0, 156, w, 96);
        b.textAlign = 'center';
        b.fillStyle = '#dab27c';
        b.font = '54px Georgia';
        b.fillText(id ? 'C A S I N O' : 'A U R E L I A', 384, 225);
      }
    });
  }
  function deckSurface(d, id, blocks, bays) {
    const w = 1024,
      h = 2048;
    return texture(w, h, b => {
      const sx = w / (2 * d.w),
        sz = h / d.len;
      b.scale(sx, sz);
      b.translate(d.w, 0);
      const fill = (c, x, z, a, l) => {
        b.fillStyle = c;
        b.fillRect(x, z, a, l);
      };
      fill('#181b22', -d.w, 0, 2 * d.w, d.len);
      for (let x = -d.w; x < d.w; x += 2)
        for (let z = 0; z < d.len; z += 2) {
          const n = Math.floor(R(60, 87));
          fill(id === 3 ? '#343840' : 'rgb(' + n + ',' + (n + 6) + ',' + (n + 11) + ')', x + 0.018, z + 0.018, 1.966, 1.966);
          fill('#c3d2da57', x, z, 2, 0.036);
          b.strokeStyle = '#bec6cf38';
          b.lineWidth = 0.022;
          b.beginPath();
          b.moveTo(x, z + R(0, 2));
          for (let j = 1; j <= 9; j++) b.lineTo(x + j * 0.215, z + 1 + 0.73 * Math.sin(x + z + j * 0.43) + R(-0.19, 0.19));
          b.stroke();
        }
      if (id !== 3) {
        fill(id === 2 ? '#134b52' : '#671625', -2.9, 0, 5.8, d.len);
        for (let side of [-1, 1]) for (let f of [2.4, 2.7, 2.76, d.w * 0.57]) fill('#bd9658', side * f, 0, 0.045, d.len);
        for (let i = 0; i < d.len; i += 3) {
          b.save();
          b.translate(0, i);
          b.rotate(PI / 4);
          b.strokeStyle = '#c7944755';
          b.lineWidth = 0.039;
          b.strokeRect(-1, -1, 2, 2);
          b.strokeRect(-0.89, -0.89, 1.78, 1.78);
          b.restore();
        }
      } else for (let i = 0; i < d.len; i += 1.7) for (let s of [-1, 1]) fill('#e1a74d', s * 4, i, 0.28, 1);
      for (let z of bays) {
        glow(b, 0, z, 6, '#ffd6964a');
        for (let s of [-1, 1]) glow(b, s * d.w * 0.81, z, 7, id === 4 ? '#ed001490' : '#94cbef98');
      }
      for (const o of blocks) glow(b, (o.l + o.r) / 2, (o.a + o.b) / 2, Math.max(3.4, o.r - o.l), '#040408fd');
      for (let i = 0; i < 64; i++) {
        const x = R(-d.w, d.w),
          z = R(1, d.len);
        for (let j = 0; j < 24; j++) {
          b.fillStyle = pick(['#310511a6', '#490008be', '#270513d0']);
          b.beginPath();
          const r = R(0.03, 0.39) / (1 + j * 0.085);
          b.ellipse(x + R(-1, 1) * j * 0.05, z + R(-0.9, 0.9) * j * 0.08, r, r * 1.5, 0, 0, PI * 2);
          b.fill();
        }
      }
    });
  }
  // First intersection distance for a normalized ray and an axis-aligned solid.
  V.rayBox = function (x, y, z, dx, dy, dz, o, max) {
    const ix = 1 / (dx || 1e-9),
      iy = 1 / (dy || 1e-9),
      iz = 1 / (dz || 1e-9);
    const x0 = (o.l - x) * ix,
      x1 = (o.r - x) * ix,
      z0 = (o.a - z) * iz,
      z1 = (o.b - z) * iz;
    const lo = Math.max(0, Math.min(x0, x1), Math.min(z0, z1)),
      hi = Math.min(max, Math.max(x0, x1), Math.max(z0, z1));
    if (lo > hi) return max;
    const y0 = (o.y - y) * iy,
      y1 = (o.t - y) * iy,
      near = Math.max(lo, Math.min(y0, y1));
    return near <= Math.min(hi, Math.max(y0, y1)) ? near : max;
  };
  V.World = class {
    constructor(g) {
      this.g = g;
      this.d = g.d;
      this.solids = [];
      this.vents = [];
      this.buds = [];
      this.pools = [];
      this.drips = [];
      this.maps = new Map();
      this.stair = 15;
      this.run = 10;
      this.ceil = 15;
      this.build();
      this.grid();
    }
    floor(z) {
      return this.d.rise * clamp((this.stair + this.run - z) / this.run, 0, 1);
    }
    solid(x, z, w, l, h) {
      this.solids.push({
        l: x - w / 2,
        r: x + w / 2,
        a: z - l / 2,
        b: z + l / 2,
        y: this.floor(z + l / 2) - 0.1,
        t: this.floor(z) + h,
      });
    }
    free(x, z, r = 0.7) {
      if (Math.abs(x) > this.d.w - r - 0.55 || z < r + 0.65 || z > this.d.len - r - 0.65) return false;
      for (const o of this.solids) if (x > o.l - r && x < o.r + r && z > o.a - r && z < o.b + r) return false;
      return true;
    }
    spot(r = 0.7, nearZ = null, span = 6) {
      for (let i = 0; i < 60; i++) {
        const x = R(-this.d.w + 1, this.d.w - 1),
          z = nearZ === null ? R(3, this.d.len - 4) : clamp(nearZ + R(-span, span), r + 1, this.d.len - 1 - r);
        if (this.free(x, z, r)) return { x, z };
      }
      return { x: 0, z: clamp(nearZ || 7, 3, this.d.len - 3) };
    }
    move(a, dx, dz) {
      const r = a.r,
        steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) / 0.46));
      dx /= steps;
      dz /= steps;
      for (let i = 0; i < steps; i++) {
        let x = clamp(a.x + dx, -this.d.w + r + 0.5, this.d.w - r - 0.5),
          z = clamp(a.z + dz, 0.55 + r, this.d.len - r - 0.55);
        for (const o of this.solids) {
          if (x > o.l - r && x < o.r + r && a.z > o.a - r && a.z < o.b + r) x = dx > 0 ? o.l - r : o.r + r;
          if (z > o.a - r && z < o.b + r && x > o.l - r && x < o.r + r) z = dz > 0 ? o.a - r : o.b + r;
        }
        a.x = x;
        a.z = z;
      }
      a.y = this.floor(a.z) + (a.air || 0);
    }
    ray(x, y, z, dx, dy, dz, limit = 100) {
      const d = this.d;
      if (dx) limit = Math.min(limit, ((dx > 0 ? d.w : -d.w) - x) / dx);
      if (dz) limit = Math.min(limit, ((dz > 0 ? d.len : 0) - z) / dz);
      if (dy > 0) limit = Math.min(limit, (this.ceil - y) / dy);
      for (const o of this.solids) limit = V.rayBox(x, y, z, dx, dy, dz, o, limit);
      // Intersect the two landings and the stair incline separately.
      if (dy < 0) {
        const a = -y / dy,
          b = (d.rise - y) / dy;
        if (a >= 0 && z + dz * a >= 25) limit = Math.min(limit, a);
        if (b >= 0 && z + dz * b <= 15) limit = Math.min(limit, b);
      }
      const slope = d.rise / 10,
        k = dy + slope * dz;
      if (k < 0) {
        const t = (slope * (25 - z) - y) / k;
        if (t >= 0 && z + dz * t >= 15 && z + dz * t <= 25) limit = Math.min(limit, t);
      }
      return Math.max(0, limit);
    }
    clear(a, b, ah = a.h * 0.6, bh = b.h * 0.56) {
      const dx = b.x - a.x,
        dz = b.z - a.z,
        dy = b.y + bh - a.y - ah;
      return this.ray(a.x, a.y + ah, a.z, dx, dy, dz, 1) > 0.994;
    }
    // Cache short-lived reverse distance fields. A whole squad can share one route.
    syncTextures() {
      const bank = V.bank,
        wall = this.bulkhead;
      if (!wall || this.textureRevision === bank.revision) return;
      this.textureRevision = bank.revision;
      Object.assign(wall, bank.maps);
      if (wall.map) wall.color.setHex(0xffffff);
      if (wall.roughnessMap) wall.roughness = 1;
      wall.needsUpdate = true;
    }
    grid() {
      this.cols = this.d.w * 2;
      this.count = this.cols * this.d.len;
      this.open = new Uint8Array(this.count);
      this.queue = new Int16Array(this.count);
      for (let i = 0; i < this.count; i++) {
        const x = (i % this.cols) - this.d.w + 0.5,
          z = Math.floor(i / this.cols) + 0.5;
        this.open[i] = this.free(x, z, 0.54) ? 1 : 0;
      }
      this.dirs = [1, -1, this.cols, -this.cols];
    }
    cell(x, z) {
      return Math.floor(z) * this.cols + Math.floor(x + this.d.w);
    }
    route(a, x, z) {
      const from = this.cell(a.x, a.z),
        end = this.cell(x, z);
      let costs = this.maps.get(end);
      if (!costs) {
        if (this.maps.size >= 16) this.maps.delete(this.maps.keys().next().value);
        costs = new Uint16Array(this.count);
        this.maps.set(end, costs);
        costs[end] = 1;
        let lo = 0,
          hi = 1;
        this.queue[0] = end;
        while (lo < hi) {
          const cell = this.queue[lo++];
          for (const n of this.dirs) {
            const k = cell + n;
            if (this.open[k] && !costs[k]) {
              costs[k] = costs[cell] + 1;
              this.queue[hi++] = k;
            }
          }
        }
      }
      let best = from;
      for (const n of this.dirs) {
        const k = from + n;
        if (costs[k] && (!costs[best] || costs[k] < costs[best])) best = k;
      }
      return { x: (best % this.cols) - this.d.w + 0.5, z: Math.floor(best / this.cols) + 0.5 };
    }
    build() {
      const { g, d } = this,
        s = g.scene,
        id = g.level,
        W = d.w,
        L = d.len,
        H = this.ceil;
      const B = new V.Batch(),
        E = new V.Batch(),
        box = B.box.bind(B),
        orb = B.orb.bind(B),
        bar = B.line.bind(B);
      const gold = 0xb3884b,
        black = 0x10141c,
        iron = 0x353a42,
        red = 0x740e21,
        slime = 0x160f1a,
        pale = 0xc1ae8b;
      const lights = [],
        wall = windowArt(id),
        bays = [],
        sides = [-1, 1],
        X = W * 0.57,
        N = 6,
        step = L / N;
      s.background = new T.Color(d.fog);
      s.fog = new T.FogExp2(d.fog, id === 2 ? 0.026 : 0.019);
      this.sky = new T.HemisphereLight(id === 4 ? 0xffc9da : 0xb8d3ff, 0x684144, 0.58);
      s.add(this.sky);
      const rim = new T.DirectionalLight(0xb1d4ff, 0.74);
      rim.position.set(-6, 9, -10);
      s.add(rim);
      this.lamp = new T.PointLight(d.light, 1.55, 16, 1.65);
      s.add(this.lamp);
      box(0, H + 0.2, L / 2, W * 2, 0.4, L, black);
      for (let i = 0; i < N; i++) {
        const z = step * (i + 0.5),
          y = this.floor(z);
        bays.push(z);
        for (const side of sides) {
          const x = side * X,
            wx = side * W;
          panel(s, wall, wx, 7.5, z, step + 0.04, 15, (-side * PI) / 2);
          for (const yy of [y + 0.45, 5.6 + y, 13.8]) {
            box(wx - side * 0.16, yy, z, 0.38, 0.56, step, iron);
            box(wx - side * 0.39, yy + 0.19, z, 0.1, 0.084, step, gold);
          }
          box(wx - side * 0.13, 7.5, z + step * 0.49, 0.51, 15, 0.53, black);
          // Fluted buttresses, gold collars, pointed vault and gallery.
          this.solid(x, z, 1.58, 1.58, H);
          box(x, 7.35, z, 1.19, H, 1.19, id === 4 ? slime : iron);
          for (const j of sides) {
            box(x + j * 0.57, 7, z, 0.23, 14, 1.28, black);
            box(x + j * 0.48, 6.8, z + 0.62, 0.065, 13, 0.085, gold);
            box(x - side * 0.7, 6.7, z + j * 0.51, 0.12, 12, 0.12, gold);
          }
          for (const yy of [y + 0.35, y + 1, 6.3 + y, 10.2, 13.9]) {
            box(x, yy, z, 1.56, 0.48, 1.56, black);
            box(x, yy + 0.18, z, 1.66, 0.093, 1.66, gold);
          }
          E.box(x - side * 0.76, y + 3.4, z, 0.045, 2.8, 0.12, 0xffc574);
          lights.push([x - side * 0.92, y + 3.39, z, 5, 0xff8532, 0.38, 0]);
          lights.push([wx - side * 1.2, y + 4, z, 10, id === 4 ? 0xca1033 : id === 1 ? 0xf48d35 : 0x63bcff, 0.31, 0]);
          for (let j of sides) {
            box(x + j * 0.46, 7, z + 0.67, 0.036, 13, 0.048, gold);
            box(x + j * 0.46, 7, z - 0.67, 0.036, 13, 0.048, gold);
          }
          for (let j = 0; j < 2; j++) {
            const r = j ? 0.14 : 0.74,
              c = j ? gold : iron,
              oz = z + (j ? 0.4 : 0);
            bar(x, 7.4, oz, x * 0.78, 11.3, oz, r, c);
            bar(x * 0.78, 11.3, oz, 0, 14.7, oz, r, c);
            bar(x, 7.4, oz, wx, 12.6, oz, r, c);
          }
          if (id === 1 || id === 0) {
            box((x + wx) / 2, 7.1 + y, z, W - X, 0.58, step, black);
            box(x, 7.2 + y, z, 0.24, 0.16, step, gold);
            box(x, 8.3 + y, z, 0.14, 0.1, step, gold);
            for (let j = -5; j <= 5; j++) box(x, 7.79 + y, z + (j * step) / 11, 0.07, 1.1, 0.07, iron);
            if (i % 2 === 0) {
              box(x - side * 1.52, 6.2 + y, z, 1.67, 4.5, 0.1, red);
              for (const j of sides) box(x - side * 1.52 + j * 0.73, 6.2 + y, z, 0.046, 4.46, 0.13, gold);
              box(x - side * 1.52, 6.3 + y, z, 0.68, 0.68, 0.16, gold, 0, 0, PI / 4);
              box(x - side * 1.52, 6.3 + y, z, 0.21, 2.2, 0.17, gold);
            }
          }
          const vx = side * (X - 2.35),
            vz = z + 1;
          this.vents.push({ x: vx, z: vz });
          box(vx, H - 0.25, vz, 2.9, 0.35, 2.8, iron);
          for (let j = -3; j <= 3; j++) box(vx + j * 0.34, H - 0.48, vz, 0.18, 0.12, 2.5, black);
          // Pods, cocooned passengers or foliage in each window recess.
          const px = wx - side * 1.24;
          if (id === 3) {
            // Cargo racks above the vacant stasis chambers.
            for (let j = -1; j <= 1; j++)
              for (let k = 0; k < 3; k++) {
                const h = 5.1 + k * 3;
                box(px, h, z + j * 3.5, 2.25, 2.94, 3.28, pick([0x442e29, 0x222630, 0x504230]));
                for (let m of sides)
                  bar(
                    px - side * 1.19,
                    h - 1.36,
                    z + j * 3.5 - m * 1.58,
                    px - side * 1.19,
                    h + 1.36,
                    z + j * 3.5 + m * 1.58,
                    0.14,
                    iron
                  );
                E.box(px - side * 1.26, h + 1.15, z + j * 3.5, 0.09, 0.072, 0.94, 0xfe6e2b);
              }
            for (let j of [-2, 2]) {
              box(px, y + 1.6, z + j, 1.45, 3.2, 2.18, iron);
              box(px - side * 0.74, y + 1.6, z + j, 0.11, 2.76, 1.73, black);
              E.box(px - side * 0.85, y + 2.96, z + j, 0.14, 0.07, 1.64, 0x7ae7ff);
              for (let k of sides) box(px - side * 0.87, y + 1.61, z + j + k * 0.93, 0.23, 3, 0.14, gold);
              this.solid(px, z + j, 1.9, 2.18, 3.2);
            }
          } else if (id === 2) {
            for (let j = 0; j < 19; j++)
              bar(
                px,
                y,
                z,
                px + R(-1.7, 1.7),
                y + R(2, 6),
                z + R(-3, 3),
                R(0.27, 0.8),
                pick([0x16403e, 0x31694d, 0x3a1c35]),
                'thorn'
              );
          } else {
            if (id === 0) {
              for (const dir of sides) {
                const ax = px - side * 0.4,
                  bz = z + dir * 2.86;
                box(ax, y + 0.55, bz, 1.75, 1.11, 2.5, black);
                box(ax, y + 1.16, bz, 1.8, 0.14, 2.58, gold);
                box(ax, y + 1.22, bz, 1.58, 0.066, 2.42, iron);
                for (let k = -2; k <= 2; k++) {
                  B.add('gem', ax, y + 1.42, bz + k * 0.39, 0.28, R(0.36, 0.75), 0.32, pick([0x59a9cb, 0xa82044, gold]));
                  B.spike(ax - side * 0.77, y + 1.4, bz + k * 0.47, 0.1, R(0.16, 0.8), 0.12, 0x8baaba, 0.28);
                }
                this.solid(ax, bz, 1.75, 2.5, 1.19);
              }
            }
            if (id === 1) {
              // Roulette wheels, brass spindle and a ring of alternating pockets.
              const ax = px - side * 2,
                bz = z + 2.8;
              B.add('rod', ax, y + 0.52, bz, 2.5, 1.03, 2.5, black);
              B.add('rod', ax, y + 1.06, bz, 2.7, 0.12, 2.7, gold);
              B.add('rod', ax, y + 1.15, bz, 2.42, 0.15, 2.42, 0x194039);
              for (let k = 0; k < 18; k++) {
                const a = (k * PI) / 9;
                box(ax + Math.sin(a) * 0.85, y + 1.24, bz + Math.cos(a) * 0.85, 0.26, 0.04, 0.39, k % 2 ? red : black, 0, a);
              }
              B.add('rod', ax, y + 1.33, bz, 0.15, 0.51, 0.15, gold);
              orb(ax, y + 1.59, bz, 0.35, 0.24, 0.35, gold);
              this.solid(ax, bz, 2.44, 2.44, 1.27);
            }
            orb(px, y + 1.96, z, 1.5, 3.85, 1.58, slime);
            orb(px - side * 0.41, y + 2.85, z, 0.57, 0.76, 0.61, pale);
            orb(px - side * 0.38, y + 1.95, z, 0.84, 1.38, 0.78, 0x796858);
            for (let j = 0; j < 7; j++) orb(px - side * 0.33, y + 0.84 + j * 0.27, z, 1.34, 0.36, 1.38, j % 2 ? black : 0x2f2229);
          }
          if (id === 4) {
            // Vault ribs grow down from the roof as the player approaches the reactor.
            for (let j = -2; j <= 2; j++) {
              const dz = j * 1.58,
                tx = side * (5.9 - Math.cos(j * 0.78) * 1.68);
              bar(wx, 1, z + dz, x, 7, z + dz, 0.85, slime, 'rod');
              bar(x, 7, z + dz, tx, 10.4, z + dz + 1.2, 0.68, slime, 'rod');
              bar(tx, 10.4, z + dz + 1.2, side * 0.28, 13.6, z + dz + 2, 0.43, 0x5a2f3d, 'rod');
              bar(x, 7.1, z + dz, tx, 4.71, z + dz, 0.75, 0x39222b, 'thorn');
              E.orb(x - side * 0.71, 6.85, z + dz, 0.45, 0.89, 0.43, 0xef1732);
            }
          }
          // Resin stalks and red sacs climb the nave.
          if (Math.random() < 0.71 || id === 4) {
            let xx = x,
              zz = z,
              yy = y;
            for (let j = 0; j < 8; j++) {
              const a = x + R(-1.45, 1.45),
                b = z + R(-1.1, 1.1);
              bar(xx, yy, zz, a, yy + 1.5, b, 0.84 - j * 0.055, slime, 'rod');
              for (let k of sides) bar(xx, yy, zz, xx + k * R(0.7, 1.9), yy + R(0.3, 1.9), zz + R(-1.4, 1.4), 0.39, black, 'thorn');
              xx = a;
              zz = b;
              yy += 1.5;
            }
            this.buds.push([x - side * 0.81, y + 2.95, z + 0.75]);
            this.drips.push([x - side, 9, z]);
          }
        }
        // Hanging chandelier, candle crown and faceted pendants.
        const cy = 5.4 + y + Math.random();
        lights.push([0, cy, z, 9, id === 4 ? 0xff1538 : 0xffaa45, 0.51, 0]);
        lights.push([0, cy - 0.34, z, 3, 0xffeb92, 0.49, 0]);
        bar(0, H, z, 0, cy, z, 0.095, gold);
        orb(0, cy, z, 1.14, 1.37, 1.14, gold);
        for (let j = 0; j < 12; j++) {
          const a = (j * PI) / 6,
            x = Math.sin(a) * 1.82,
            k = Math.cos(a) * 1.82;
          bar(0, cy, z, x, cy - 0.33, z + k, 0.09, gold);
          bar(x, cy - 0.33, z + k, Math.sin(a + PI / 6) * 1.82, cy - 0.33, z + Math.cos(a + PI / 6) * 1.82, 0.16, gold);
          if (j % 2 === 0) bar(0, cy + 2.41, z, x, cy - 0.33, z + k, 0.047, gold);
          lights.push([x, cy + 0.28, z + k, 2, id === 4 ? 0xff173b : 0xff952b, 0.86, 0]);
          E.orb(x, cy, z + k, 0.24, 0.71, 0.24, id === 4 ? 0xff334a : 0xffde96);
          B.spike(x, cy - 0.75, z + k, 0.19, 0.81, 0.19, pale, PI);
        }
      }
      for (const z of [0, L]) {
        // Keep the steel fallback and swap in each PBR channel as soon as it loads.
        if (!this.bulkhead) {
          this.bulkhead = new T.MeshStandardMaterial({ color: iron, metalness: 0.32, roughness: 0.71 });
          this.bulkhead.normalScale.set(0.65, 0.65);
          this.syncTextures();
        }
        const wallMesh = new T.Mesh(new T.BoxGeometry(2 * W, 15, 0.28), this.bulkhead);
        wallMesh.position.set(0, 7.5, z);
        s.add(wallMesh);
        for (let j = -4; j <= 4; j++) {
          box(j * 4, 7.5, z, 0.72, 15, 0.85, black);
          box(j * 4, 7.5, z, 0.83, 15, 0.38, gold);
        }
        const door = texture(512, 640, (b, w, h) => {
          b.fillStyle = '#11171e';
          b.fillRect(0, 0, w, h);
          for (let j = 0; j < 6; j++) {
            b.strokeStyle = j % 2 ? '#866c42' : '#34383b';
            b.lineWidth = 8;
            b.strokeRect(10 + j * 9, 12 + j * 9, w - 20 - j * 18, h - 24 - j * 18);
          }
          b.textAlign = 'center';
          b.font = '36px Georgia';
          b.fillStyle = '#d6b474';
          b.fillText('A X I O M', 256, 160);
          b.font = '178px Georgia';
          b.fillText('0' + (id + 1), 256, 363);
          b.fillRect(101, 417, 310, 4);
          b.font = '24px monospace';
          b.fillText(z ? 'BOARDING LOCK' : 'ACCESS SEALED', 256, 491);
        });
        panel(s, door, 0, this.floor(z) + 4, z ? z - 0.55 : 0.55, 6.4, 8, z ? PI : 0);
        for (const j of sides) E.box(j * 3.38, this.floor(z) + 4, z ? z - 0.5 : 0.5, 0.085, 8, 0.2, 0xff7c3f);
      }
      for (let i = 0; i < Math.ceil(L * 0.43); i++) {
        const p = this.spot(2),
          x = p.x,
          z = p.z,
          y = this.floor(z);
        if (Math.abs(x) < 3.9 || z > L - 8 || d.tasks.some(t => Math.hypot(t[0] - x, t[1] - z) < 3.8) || (z > 14 && z < 26))
          continue;
        const w = R(1.6, 3.1),
          l = R(1.4, 2.7),
          h = pick([1.1, 1.44, 2.32, 2.8]);
        this.solid(x, z, w, l, h);
        box(x, y + h / 2, z, w, h, l, id === 1 ? 0x56242b : iron);
        for (let t of [-1, 1]) {
          box(x + t * (w / 2 - 0.14), y + h / 2, z, 0.15, h, l + 0.035, black);
          box(x, y + h / 2, z + t * l * 0.51, w * 0.65, 0.08, 0.07, gold);
          box(x, y + h / 2 + t * (h / 2 - 0.11), z, w + 0.04, 0.16, l + 0.04, black);
        }
        if (id === 1) box(x, y + h, z, w + 0.1, 0.08, l + 0.12, 0x235548);
      }
      // Marble with a continuous runner laid over individual brass stair nosings.
      const surface = deckSurface(d, id, this.solids, bays);
      const pos = [],
        uv = [],
        indices = [];
      function tread(z1, z2, h1, h2) {
        const i = pos.length / 3;
        pos.push(-W, h1, z1, W, h1, z1, -W, h2, z2, W, h2, z2);
        uv.push(0, 1 - z1 / L, 1, 1 - z1 / L, 0, 1 - z2 / L, 1, 1 - z2 / L);
        indices.push(i, i + 2, i + 1, i + 1, i + 2, i + 3);
      }
      tread(0, 15, d.rise, d.rise);
      tread(25, L, 0, 0);
      for (let j = 0; j < 20; j++) {
        const z = 15 + j * 0.5,
          y = this.floor(z);
        tread(z, z + 0.5, y, y);
        tread(z + 0.5, z + 0.5, y, this.floor(z + 0.5));
        box(0, y - 0.013, z + 0.48, 2 * W, 0.035, 0.05, gold);
      }
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      this.floorMesh = new T.Mesh(geo, new T.MeshPhongMaterial({ map: surface, specular: 0x352f27, shininess: 22 }));
      s.add(this.floorMesh);
      for (let j = 0; j < 300; j++) {
        const x = R(-W, W),
          z = R(1, L - 1);
        if (Math.abs(x) < 2 && Math.random() < 0.7) continue;
        B.add(
          'gem',
          x,
          this.floor(z) + 0.07,
          z,
          R(0.12, 0.55),
          R(0.05, 0.34),
          R(0.18, 0.79),
          pick([iron, black, 0x9cb8c3, pale]),
          0,
          R(0, 6),
          0.19
        );
      }
      for (let i = 0; i < 14; i++) {
        const x = pick(sides) * R(3.6, W - 1),
          z = R(4, L - 4),
          y = this.floor(z) + 0.13;
        orb(x, y, z, 0.76, 0.41, 1.26, pick([red, 0x232230, 0x624631]));
        orb(x, y + 0.04, z - 0.75, 0.39, 0.35, 0.5, pale);
        for (const j of sides) {
          bar(x, y, z, x + j * 0.59, y, z - 0.4, 0.17, red);
          bar(x, y, z + 0.34, x + j * 0.24, y, z + 1.13, 0.23, black);
        }
      }
      if (id === 4) {
        for (let i = 0; i < 55; i++) {
          const x = R(-W, W),
            z = R(1, L);
          bar(x, H, z, x + R(-3, 3), R(5, 13), z + R(-3, 3), R(0.6, 2.6), slime, 'thorn');
        }
        for (let i = 0; i < 22; i++) {
          const a = (PI * i) / 11;
          bar(Math.cos(a) * 8, 8 + Math.sin(a) * 7, 1, Math.cos(a) * 5, 8 + Math.sin(a) * 4, 2.9, 0.86, slime, 'thorn');
          this.buds.push([Math.cos(a) * 6, 8 + Math.sin(a) * 5, 1.1]);
        }
      }
      for (const [x, y, z] of this.buds) lights.push([x, y, z, 3, 0xdb082d, 0.47, 0]);
      this.halo = atmosphere(g, lights);
      B.mesh(s);
      this.lights = E.mesh(s, new T.MeshBasicMaterial({ vertexColors: true }));
      if (g.mods.includes('mist'))
        for (let j = 0; j < 11; j++) {
          const p = this.spot(1.3);
          this.pools.push({ ...p, r: R(1.3, 2.45), time: Infinity });
        }
    }
    update(dt) {
      const g = this.g,
        t = g.time,
        p = g.p,
        F = g.fx,
        A = g.models;
      const dip = !g.reduced && g.mods.includes('blackout') && t % 13 > 10;
      this.sky.intensity = dip ? 0.21 : 0.54;
      this.lights.material.color.setScalar(dip ? 0.15 : g.reduced ? 1 : 0.9 + 0.1 * Math.sin(9 * t) + 0.06 * Math.sin(t * 23));
      this.lamp.position.set(p.x + Math.sin(p.yaw) * 0.4, p.y + 2.6, p.z - Math.cos(p.yaw) * 0.4);
      this.lamp.intensity = (dip ? 0.54 : 0.85) + g.flash * 1.9;
      this.halo.clock.value = t;
      this.halo.power.value = this.lights.material.color.r;
      this.halo.pixels.value = g.renderer.domElement.height * 0.72;
      let i = 0;
      for (const [x, y, z] of this.buds) {
        const w = 0.72 + 0.16 * Math.sin(t * 3 + i++);
        A.orb(x, y, z, w, 1.45, w, 0x710826);
        F.orb(x, y, z, w * 0.57, 1.54, w * 0.57, 0xcd1436);
      }
      for (const [x, y, z] of this.drips) {
        const h = this.floor(z),
          a = (t * 0.6 + Math.abs(x + z)) % 1;
        A.orb(x, y - (y - h) * a * a, z, 0.068, 0.3, 0.068, 0x970322);
      }
      for (let j = this.pools.length - 1; j >= 0; j--) {
        const a = this.pools[j];
        a.time -= dt;
        if (a.time < 0) {
          this.pools.splice(j, 1);
          continue;
        }
        const y = this.floor(a.z) + 0.07;
        F.orb(a.x, y, a.z, a.r * 2.15, 0.12, a.r * 2.15, 0x659e23);
        for (let k = 0; k < 4; k++)
          F.orb(
            a.x + Math.sin(k * 4) * a.r * 0.63,
            y + 0.44 * ((t * 0.96 + k * 0.23) % 1),
            a.z + Math.cos(k * 4) * a.r * 0.61,
            0.1,
            0.14,
            0.1,
            0xd0fc35
          );
        if (Math.hypot(a.x - p.x, a.z - p.z) < a.r && p.hurtCD <= 0) {
          g.hurt(6);
          g.sound.play('acid', 0.45);
        }
      }
      for (let j = g.task; j < this.d.tasks.length; j++) {
        const [x, z] = this.d.tasks[j],
          y = this.floor(z);
        if (g.level === 1 && j < 3) {
          A.orb(x, y + 1.23, z, 2.36, 2.9, 2.36, 0x460d20);
          for (let k = 0; k < 9; k++)
            F.orb(
              x + Math.sin(k * 3) * 0.88,
              y + 1.3 + Math.sin(t + k) * 0.59,
              z + Math.cos(k * 3) * 0.88,
              0.45,
              0.78,
              0.45,
              0xdd1b46
            );
        } else {
          A.box(x, y + 0.68, z, 1.09, 1.4, 0.72, 0x293541);
          F.box(x, y + 1.28, z, 0.83, 0.21, 0.78, j === g.task ? 0xffd574 : 0x898680);
        }
        if (j === g.task && !g.queen) F.add('gem', x, y + 2.68 + Math.sin(t * 3) * 0.15, z, 0.54, 0.85, 0.54, 0xffde89, 0, t);
      }
    }
  };
})();
