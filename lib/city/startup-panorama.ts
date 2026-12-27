import * as T from 'three';

// Preserve the already shaded pixels AND the real depth buffer. Water, holiday
// lights and snow can keep animating and testing against the original skyline.
// This is only for the single-sample, direct-to-canvas opening map.
function allocate(gl: WebGL2RenderingContext, width: number, height: number) {
  const attrs = gl.getContextAttributes();
  if (!attrs?.depth || attrs.antialias || attrs.stencil) return;
  const bits = gl.getParameter(gl.DEPTH_BITS);
  if (bits !== 24 && bits !== 16) return;
  const frame = gl.createFramebuffer();
  const color = gl.createRenderbuffer();
  const depth = gl.createRenderbuffer();
  const dispose = () => {
    gl.deleteRenderbuffer(color);
    gl.deleteRenderbuffer(depth);
    gl.deleteFramebuffer(frame);
  };
  if (!frame || !color || !depth) {
    dispose();
    return;
  }
  const old = gl.getParameter(gl.RENDERBUFFER_BINDING);
  const attach = (buffer: WebGLRenderbuffer, format: number, point: number) => {
    gl.bindRenderbuffer(gl.RENDERBUFFER, buffer);
    gl.renderbufferStorage(gl.RENDERBUFFER, format, width, height);
    gl.framebufferRenderbuffer(
      gl.DRAW_FRAMEBUFFER,
      point,
      gl.RENDERBUFFER,
      buffer,
    );
  };
  try {
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, frame);
    attach(color, gl.RGBA8, gl.COLOR_ATTACHMENT0);
    attach(
      depth,
      bits === 24 ? gl.DEPTH24_STENCIL8 : gl.DEPTH_COMPONENT16,
      bits === 24 ? gl.DEPTH_STENCIL_ATTACHMENT : gl.DEPTH_ATTACHMENT,
    );
    if (
      gl.checkFramebufferStatus(gl.DRAW_FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE
    ) {
      dispose();
      return;
    }
  } finally {
    gl.bindRenderbuffer(gl.RENDERBUFFER, old);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
  }
  const copy = (target: number) => {
    // Three owns the default framebuffer on both sides of this synchronous
    // operation. Never leave a foreign binding in its state cache.
    gl.bindFramebuffer(target, frame);
    try {
      gl.blitFramebuffer(
        0,
        0,
        width,
        height,
        0,
        0,
        width,
        height,
        gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT,
        gl.NEAREST,
      );
    } finally {
      gl.bindFramebuffer(target, null);
    }
  };
  return {
    width,
    height,
    dispose,
    save: () => copy(gl.DRAW_FRAMEBUFFER),
    restore: () => copy(gl.READ_FRAMEBUFFER),
  };
}

export class StartupPanorama {
  private buffer?: ReturnType<typeof allocate>;
  private valid = false;
  private disabled = false;

  invalidate() {
    this.valid = false;
  }

  draw(
    renderer: T.WebGLRenderer,
    scene: T.Scene,
    camera: T.Camera,
    base: T.Group,
    sea: T.MeshBasicMaterial,
  ) {
    if (
      this.disabled ||
      renderer.getRenderTarget() ||
      renderer.getScissorTest()
    )
      return false;
    const gl = renderer.getContext() as WebGL2RenderingContext;
    const { drawingBufferWidth: width, drawingBufferHeight: height } = gl;
    if (
      this.buffer &&
      (this.buffer.width !== width || this.buffer.height !== height)
    )
      this.dispose();
    // Bound the disposable cache to 32 MiB. Larger displays use the original draw.
    if (!width || !height || width * height > 4 * 1024 * 1024) return false;
    const fresh = !this.buffer;
    if (fresh) this.buffer = allocate(gl, width, height);
    if (!this.buffer) {
      this.disabled = true;
      return false;
    }
    if (!this.valid) {
      const live = scene.children.filter((o) => o !== base && o.visible);
      try {
        for (const o of live) o.visible = false;
        renderer.render(scene, camera);
        this.buffer.save();
      } finally {
        for (const o of live) o.visible = true;
      }
      // Browsers generally use packed depth/stencil even without stencil.
      // Test both directions once before relying on the exact depth copy.
      if (fresh) {
        if (gl.getError() === gl.NO_ERROR) {
          this.buffer.restore();
          if (gl.getError() === gl.NO_ERROR) this.valid = true;
        }
        if (!this.valid) {
          this.dispose();
          this.disabled = true;
          return false;
        }
        performance.mark('atlas.panorama-cached');
      }
      this.valid = true;
    } else {
      // A non-preserved canvas is discarded after presentation. Explicitly
      // start the new frame first, or the browser can clear the restored
      // depth on the first draw and paint the ocean over the entire city.
      renderer.clear();
      this.buffer.restore();
    }
    const clear = renderer.autoClear;
    const background = scene.background;
    const depthFunc = sea.depthFunc;
    try {
      // The direct pass draws the sea first with LEQUAL, so the ground
      // wins depth ties at the shoreline. Draw it last with LESS here.
      sea.depthFunc = T.LessDepth;
      base.visible = false;
      renderer.autoClear = false;
      scene.background = null;
      renderer.render(scene, camera);
    } finally {
      sea.depthFunc = depthFunc;
      base.visible = true;
      scene.background = background;
      renderer.autoClear = clear;
    }
    return true;
  }

  dispose() {
    this.buffer?.dispose();
    this.buffer = undefined;
    this.invalidate();
  }
}
