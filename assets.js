'use strict';
(() => {
  if (!window.THREE) return;
  const T = THREE,
    bank = (V.bank = { models: {}, maps: {}, revision: 0 });
  const channels = { albedo: 'map', normal: 'normalMap', rough: 'roughnessMap' };
  const states = {
    idle: /idle|stand|breath/,
    walk: /walk|march/,
    run: /run|sprint|jog/,
    fire: /fire|shoot|attack|firing|slash/,
    die: /die|death|dying|dead/,
  };

  // Keep resources shared across decks. Each actor owns only its pose and mixer.
  // Estimate stride once for common in-place rigs. Sample grounded foot travel
  // rather than guessing from clip duration or the exporter's unit system.
  function footStride(scene, clip, height) {
    const feet = [];
    scene.traverse(b => {
      if (b.isBone && /foot|ankle/i.test(b.name) && !/end|twist|ik/i.test(b.name)) feet.push(b);
    });
    if (!feet.length) return 0;
    const mixer = new T.AnimationMixer(scene),
      samples = 24,
      velocities = [];
    const tracks = feet.slice(0, 2).map(() => []);
    mixer.clipAction(clip).play();
    try {
      for (let i = 0; i <= samples; i++) {
        mixer.setTime((i * clip.duration) / samples);
        tracks.forEach((pts, j) => pts.push(feet[j].getWorldPosition(new T.Vector3())));
      }
      for (const pts of tracks) {
        const floor = Math.min(...pts.map(p => p.y));
        for (let i = 1; i < pts.length; i++) {
          const a = pts[i - 1],
            b = pts[i];
          if (Math.max(a.y, b.y) - floor > height * 0.046) continue;
          velocities.push((Math.hypot(a.x - b.x, a.z - b.z) * samples) / height);
        }
      }
    } finally {
      mixer.stopAllAction();
      mixer.uncacheRoot(scene);
    }
    velocities.sort((a, b) => a - b);
    const median = velocities[Math.floor(velocities.length * 0.5)];
    return median > 0.16 && median < 5 ? median : 0;
  }

  async function fetchAsset(key, url) {
    const response = await fetch(url);
    if (!response.ok) return;
    if (channels[key]) {
      const uri = URL.createObjectURL(await response.blob());
      try {
        const texture = await new Promise((ok, fail) => new T.TextureLoader().load(uri, ok, undefined, fail));
        texture.encoding = key === 'albedo' ? T.sRGBEncoding : T.LinearEncoding;
        texture.wrapS = texture.wrapT = T.RepeatWrapping;
        texture.repeat.set(6, 3);
        texture.anisotropy = 2;
        bank.maps[channels[key]] = texture;
        bank.revision++;
      } finally {
        URL.revokeObjectURL(uri);
      }
      return;
    }
    const bytes = await response.arrayBuffer();
    if (bytes.byteLength < 20 || new DataView(bytes).getUint32(0, true) !== 0x46546c67) return;
    const gltf = await new Promise((ok, fail) => new T.GLTFLoader().parse(bytes, new URL('.', response.url).href, ok, fail));
    const scene = gltf.scene;
    scene.updateMatrixWorld(true);
    const bounds = new T.Box3().setFromObject(scene),
      height = bounds.max.y - bounds.min.y;
    if (!Number.isFinite(height) || height <= 0.0001) return;
    const center = bounds.getCenter(new T.Vector3());
    center.y = bounds.min.y;
    const clips = {},
      strides = {};
    for (const [state, pattern] of Object.entries(states)) {
      const original =
        gltf.animations.find(c => c.name.toLowerCase() === state) || gltf.animations.find(c => pattern.test(c.name.toLowerCase()));
      if (!original || original.duration <= 0) continue;
      const clip = original.clone();
      // Remove horizontal travel baked into the armature. Keep vertical bob and lateral sway.
      if (state === 'walk' || state === 'run') {
        for (const track of clip.tracks) {
          if (!track.name.endsWith('.position') || track.getValueSize() !== 3) continue;
          const name = track.name.slice(0, -9),
            node = scene.getObjectByName(name);
          if (!node || !(node.parent === scene || /root|hips|pelvis|armature/i.test(name))) continue;
          const v = track.values,
            t = track.times,
            last = v.length - 3,
            dx = v[last] - v[0],
            dz = v[last + 2] - v[2];
          const unit = node.parent?.getWorldScale(new T.Vector3()).x || 1;
          const distance = (Math.hypot(dx, dz) * Math.abs(unit)) / height;
          if (distance < 0.06 || t.length < 2) continue;
          strides[state] = Math.max(strides[state] || 0, distance);
          for (let j = 0; j < t.length; j++) {
            const fraction = (t[j] - t[0]) / Math.max(0.00001, t[t.length - 1] - t[0]);
            v[j * 3] -= dx * fraction;
            v[j * 3 + 2] -= dz * fraction;
          }
        }
      }
      if ((state === 'walk' || state === 'run') && !strides[state]) strides[state] = footStride(scene, clip, height);
      clips[state] = clip;
    }
    bank.models[key] = { scene, center, height, clips, strides };
  }
  bank.clone = template => THREE.SkeletonUtils.clone(template.scene);
  bank.ready = Promise.all(
    Object.entries(V.assets).map(([key, url]) => {
      if (!channels[key] && (!T.GLTFLoader || !T.SkeletonUtils?.clone)) return;
      return fetchAsset(key, url).catch(() => undefined);
    })
  );
})();
