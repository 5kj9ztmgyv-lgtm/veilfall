'use strict';
(() => {
  const film = {
    uniforms: { tDiffuse: { value: null }, frame: { value: 0 }, grain: { value: V.post.grain }, edge: { value: V.post.vignette } },
    vertexShader: `
      varying vec2 coords;
      void main() {
        coords = uv;
        gl_Position = vec4(position.xy,0.,1.);
      }`,
    fragmentShader: `
      varying vec2 coords;
      uniform sampler2D tDiffuse;
      uniform float frame, grain, edge;
      void main() {
        vec3 color = texture2D(tDiffuse, coords).rgb;
        vec2 p = coords*2.0 - 1.0;
        float shade = smoothstep(.22,1.75,dot(p,p));
        vec2 seed = gl_FragCoord.xy + vec2(5.,13.)*frame;
        float noise = fract(52.982 * fract(dot(seed, vec2(.06711056,.00583715))))-.5;
        gl_FragColor = vec4(color*(1.-edge*shade) + noise*grain,1.);
      }`,
  };

  V.PostFX = class {
    constructor(g) {
      this.g = g;
      const T = THREE;
      if (
        ![T.EffectComposer, T.RenderPass, T.ShaderPass, T.UnrealBloomPass, T.CopyShader, T.LuminosityHighPassShader].every(Boolean)
      )
        return;
      try {
        const size = g.renderer.getDrawingBufferSize(new T.Vector2());
        // Use explicit pixel dimensions. Never multiply devicePixelRatio twice.
        const target = new T.WebGLRenderTarget(size.x, size.y, { stencilBuffer: false });
        const c = (this.composer = new T.EffectComposer(g.renderer, target));
        c.addPass(new T.RenderPass(g.scene, g.camera));
        const hands = new T.RenderPass(g.arms.view, g.arms.cam);
        hands.clear = false;
        hands.clearDepth = true;
        c.addPass(hands);
        const b = (this.bloom = new T.UnrealBloomPass(new T.Vector2(64, 64), V.post.bloom, V.post.radius, V.post.threshold));
        // Pure red visor slits have low luminance. Admit only saturated hot reds
        // alongside the bright neutral and amber highlights in the standard pass.
        const high = b.materialHighPassFilter;
        high.fragmentShader = high.fragmentShader.replace(
          'float v = dot( texel.xyz, luma );',
          'float v = max(dot(texel.xyz,luma), texel.r * (1.0 - smoothstep(0.16,0.42,texel.g)));'
        );
        b.highPassUniforms.smoothWidth.value = 0.12;
        const setBloomSize = b.setSize.bind(b);
        b.setSize = (w, h) => setBloomSize(Math.max(64, Math.round(w * 0.54)), Math.max(64, Math.round(h * 0.54)));
        for (const target of [b.renderTargetBright, ...b.renderTargetsHorizontal, ...b.renderTargetsVertical])
          target.depthBuffer = false;
        c.addPass(b);
        this.film = new T.ShaderPass(film);
        c.addPass(this.film);
      } catch {
        this.dispose();
      }
    }
    resize() {
      if (!this.composer) return;
      const { width, height } = this.g.renderer.domElement;
      this.composer.setSize(width, height);
    }
    draw() {
      const g = this.g,
        r = g.renderer;
      g.arms.pose(g.camera.aspect);
      if (this.composer && !g.reduced) {
        this.film.uniforms.frame.value = Math.floor(g.time * 30) % 128;
        try {
          this.composer.render();
          document.body.classList.add('composed');
          return;
        } catch {
          r.setRenderTarget(null);
          r.autoClear = false;
          this.dispose();
        }
      }
      document.body.classList.remove('composed');
      r.setRenderTarget(null);
      r.clear();
      r.render(g.scene, g.camera);
      r.clearDepth();
      r.render(g.arms.view, g.arms.cam);
    }
    dispose() {
      document.body.classList.remove('composed');
      const c = this.composer,
        b = this.bloom;
      if (!c) return;
      c.renderTarget1.dispose();
      c.renderTarget2.dispose();
      c.copyPass?.material.dispose();
      this.film?.material.dispose();
      if (b) {
        b.dispose();
        for (const m of [...b.separableBlurMaterials, b.materialHighPassFilter, b.materialCopy, b.compositeMaterial, b.basic])
          m.dispose();
      }
      this.composer = null;
    }
  };
})();
