// WebGL2를 짧게 쓰기 위한 도우미.

export function context(canvas) {
  return canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
}

export function program(gl, vs, fs, name = '') {
  const p = gl.createProgram();
  const parts = [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].map(([type, src]) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s);
    return s;
  });
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) {
    const log = parts.map((s) => gl.getShaderInfoLog(s)).join('\n') + gl.getProgramInfoLog(p);
    throw new Error(`shader ${name}: ${log}`);
  }
  parts.forEach((s) => gl.deleteShader(s));
  const loc = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0;
  for (let i = 0; i < n; i++) { const u = gl.getActiveUniform(p, i); loc[u.name.replace('[0]', '')] = gl.getUniformLocation(p, u.name); }
  return { p, u: loc };
}

export function texture(gl, { target = gl.TEXTURE_2D, format, internal, type = gl.UNSIGNED_BYTE, w, h, d = 0, data = null, min = gl.LINEAR, mag = gl.LINEAR, wrap = gl.CLAMP_TO_EDGE, mips = false }) {
  const t = gl.createTexture();
  gl.bindTexture(target, t);
  if (d) gl.texImage3D(target, 0, internal, w, h, d, 0, format, type, data);
  else gl.texImage2D(target, 0, internal, w, h, 0, format, type, data);
  gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, min);
  gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, mag);
  gl.texParameteri(target, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(target, gl.TEXTURE_WRAP_T, wrap);
  if (mips) gl.generateMipmap(target);
  return t;
}

export function target(gl, tex, depth = null) {
  const f = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, f);
  if (tex) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  if (depth) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
  return f;
}

export function bind(gl, unit, tex, target_ = gl.TEXTURE_2D) {
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(target_, tex);
}
