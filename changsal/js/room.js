/**
 * 불 꺼진 한옥 방. WebGL2로 그린다.
 *
 *   const room = await openRoom(canvas);        그릴 수 없는 화면이면 null
 *   room.resize({ width, height, view });       view: 창이 열린 뒤 풍경이 놓일 자리
 *   await room.hang('kkot', 'morning');         오늘의 창살과 볕
 *   room.draw(pose(t), { lamp: [x, y] });       한 장면
 */
import { covered, LEAF, mix, onWall, outlook, rect, shots, WINDOW } from './camera.js';
import { W, H, paint } from './lattice.js';
import { LIGHT } from './light.js';
import { picture, roomPhotos } from './photos.js';
import { VERTEX, BEAMS, SOFTEN, ROOM } from './room-shader.js';

const EYE = { x: 365, y: 641, z: 1300 };                           // 사진을 찍은 자리
const FINEST = 2;                                                  // 화면 1px에 그리는 점의 수. 이보다 촘촘해도 눈에 띄지 않는다
const channels = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const linear = hex => channels(hex).map(v => (v / 255) ** 2);
const dot = hex => new ImageData(Uint8ClampedArray.of(...channels(hex), 255), 1, 1);     // 한 가지 색뿐인 그림

export async function openRoom(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, failIfMajorPerformanceCaveat: true });
  if (!gl) return null;

  let passes, textures = {}, photo, frame, camera, detail = FINEST, lost = false;
  let kind, light, viewed, outdoors;                              // 걸린 창살과 볕, 창밖에 놓인 풍경의 볕, 그 풍경을 읽는 약속

  /* 셰이더: 셋을 한꺼번에 맡기고, 준비되는 동안 화면을 붙들지 않는다 */
  const parallel = gl.getExtension('KHR_parallel_shader_compile');
  async function prepare(sources) {
    const made = Object.entries(sources).map(([name, source]) => {
      const program = gl.createProgram(), shaders = [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, source]].map(([type, text]) => {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, text); gl.compileShader(shader); gl.attachShader(program, shader);
        return shader;
      });
      gl.linkProgram(program);
      return { name, program, shaders };
    });
    if (parallel) while (!gl.isContextLost() && made.some(({ program }) => !gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR))) await new Promise(done => setTimeout(done, 15));
    return Object.fromEntries(made.map(({ name, program, shaders }) => {
      if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(shaders.map(shader => gl.getShaderInfoLog(shader)).join(' ') || gl.getProgramInfoLog(program));
      const at = {};
      for (let i = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i-- > 0;) { const { name } = gl.getActiveUniform(program, i); at[name] = gl.getUniformLocation(program, name); }
      return [name, { program, at }];
    }));
  }

  /* 텍스처 */
  function upload(name, source, { mips = true, inner = gl.RGBA8, format = gl.RGBA, wrap = gl.CLAMP_TO_EDGE } = {}) {
    if (gl.isContextLost()) return;                                // 되살아나면 처음부터 다시 올린다
    gl.deleteTexture(textures[name]);
    gl.bindTexture(gl.TEXTURE_2D, textures[name] = gl.createTexture());
    if (source.data === null) gl.texImage2D(gl.TEXTURE_2D, 0, inner, source.width, source.height, 0, format, gl.UNSIGNED_BYTE, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, inner, format, gl.UNSIGNED_BYTE, source);
    if (mips) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    Object.assign(textures[name], { width: source.width, height: source.height });
    source.close?.();
  }
  /* 그려 넣을 수 있는 빈 화면 */
  function board(name, width, height, format = [gl.RGBA8, gl.RGBA]) {
    if (textures[name]?.width === width && textures[name].height === height) return textures[name].board;
    gl.deleteFramebuffer(textures[name]?.board ?? null);
    upload(name, { data: null, width, height }, { mips: false, inner: format[0], format: format[1] });
    const made = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, made);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, textures[name], 0);
    return textures[name].board = made;
  }
  async function boot() {
    textures = {};
    gl.bindVertexArray(gl.createVertexArray());
    passes = await prepare({ beams: BEAMS, soften: SOFTEN, room: ROOM });
  }
  async function photograph(shape) {
    const { at, on, off } = await roomPhotos(shape);
    upload('on', on); upload('off', off); photo = { shape, at };
  }
  function weave() {
    const c = document.createElement('canvas'), g = c.getContext('2d');
    c.width = W * 3; c.height = H * 3; g.scale(3, 3); g.fillStyle = '#fff';
    paint(g, kind);
    upload('lattice', c, { inner: gl.R8, format: gl.RED });
  }

  /* 한 장면. size는 그리는 화면(px), ratio는 화면 1px에 그리는 점의 수 */
  function render(target, size, ratio, { first, last, seen }, now, { lamp = [WINDOW.x, 640], sway = [0, 0], time = 0, fireAt = lamp }) {
    const { paper, bright, grade, sun } = LIGHT[light], between = key => mix(first[key], last[key], now.dolly);

    // 다가선다는 것은 초점은 그대로 두고 벽까지의 거리를 줄이는 것이다. 그래서 창이 커지며 원근도 함께 짙어진다
    const focal = first.scale * EYE.z, away = mix(EYE.z, focal / last.scale, now.dolly), scale = focal / away;
    const eye = [mix(EYE.x, WINDOW.x, now.dolly) + sway[0], EYE.y + sway[1], away], x = between('x'), y = between('y');
    const lens = [x + (eye[0] - WINDOW.x - sway[0]) * scale, y + (eye[1] - WINDOW.y - sway[1]) * scale, focal].map(v => v * ratio);

    // 풍경은 아주 멀리 있다. 창 앞으로 다가가도 커지지 않고, 창이 커지면서 더 많이 보인다
    const far = outlook(seen, LIGHT[light], textures.view);
    const outside = [(far.left - last.x + x + sway[0]) * ratio, (far.top - last.y + y + sway[1]) * ratio, 1 / far.width / ratio, 1 / far.height / ratio];

    const [left, top, width, height] = photo.at;
    const values = {
      uEye: eye, uOutside: outside, uGrade: grade, uSun: sun, uTime: [time],
      uPhoto: [left, top, 1 / width, 1 / height],
      uDay: linear(paper).map(v => v * bright),
      uDoor: now.doors.flatMap(angle => [Math.cos(angle), Math.sin(angle)]),
      uCovered: now.doors.flatMap((angle, i) => covered(eye, i ? -1 : 1, angle)),
      uLeaf: [LEAF.w, LEAF.thick],
      uFire: [...fireAt, now.fire, now.day],
      uLamp: [...lamp, now.lamp],
      uAir: [now.beams, now.flare, now.motes, now.vignette]
    };
    // 한 번 칠하기. shrink는 화면보다 몇 배 작게 그리는지, maps는 쓰는 텍스처
    const run = ({ program, at }, to, [width, height], shrink, maps) => {
      gl.useProgram(program); gl.bindFramebuffer(gl.FRAMEBUFFER, to); gl.viewport(0, 0, width, height);
      const all = { ...values, uSize: [width, height], uLens: lens.map(v => v / shrink) };
      for (const [name, v] of Object.entries(all)) if (at[name]) gl[`uniform${v.length}fv`](at[name], v);
      maps.forEach((map, i) => {
        gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, textures[map]);
        gl.uniform1i(at[`u${map[0].toUpperCase()}${map.slice(1)}`], i);
      });
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const small = size.map(n => Math.ceil(n / 4)), beams = board('beams', ...small, [gl.R8, gl.RED]), haze = board('haze', ...small, [gl.R8, gl.RED]);
    if (now.beams + now.motes > 0) {
      run(passes.beams, beams, small, 4, ['lattice']);
      run(passes.soften, haze, small, 4, ['beams']);
    }
    run(passes.room, target, size, 1, ['lattice', 'on', 'off', 'view', 'haze']);
  }

  const room = {
    /** 창살을 걸고 창밖을 바꾼다. 창살은 곧바로 걸리고, 풍경은 돌려주는 약속이 끝나면 준비된다 */
    async hang(nextKind, nextLight) {
      [kind, light] = [nextKind, nextLight];
      weave();
      if (viewed === light) return outdoors;
      viewed = nextLight;
      upload('view', dot(LIGHT[light].sky));
      outdoors = picture(`view-${nextLight}`).then(view => {
        if (viewed === nextLight) upload('view', view, { wrap: gl.MIRRORED_REPEAT }); else view.close();
      });
      outdoors.catch(() => { if (viewed === nextLight) viewed = null; });          // 다음에 걸 때 다시 읽는다
      return outdoors;
    },
    async resize(next) {
      frame = next; camera = shots(frame);
      const ratio = room.detail;
      canvas.width = Math.round(frame.width * ratio); canvas.height = Math.round((frame.tall ?? frame.height) * ratio);
      if (!photo || camera.wide && photo.shape === 'tall') await photograph(camera.wide ? 'wide' : 'tall');
    },
    draw(now, options = {}) {
      if (!lost && photo && light) render(null, [canvas.width, canvas.height], canvas.width / frame.width, camera, now, options);
    },
    /** 화면의 점이 닿는 벽 위의 자리 (창이 닫혀 있을 때) */
    wall: (x, y) => onWall(camera.first, x, y),
    /** 창이 화면에 놓이는 자리. 닫혀 있을 때(shut)와 다 열렸을 때(open) */
    get window() { return { shut: rect(camera.first), open: rect(camera.last) }; },
    /** 화면 1px에 그리는 점의 수. 버거운 기기에서는 줄여서 가볍게 그린다 */
    get detail() { return Math.min(devicePixelRatio || 1, detail); },
    set detail(n) { detail = n; room.resize(frame); },
    /** 한 장면을 따로 그려 캔버스로 돌려준다. shot은 shots()나 closeup()의 결과 */
    picture(width, height, shot, now, options = {}) {
      const c = document.createElement('canvas'), upright = new ImageData(width, height), row = width * 4;
      c.width = width; c.height = height;
      if (lost) return c;
      const data = new Uint8ClampedArray(row * height);
      render(board('print', width, height), [width, height], 1, shot, now, options);
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, data);
      for (let y = 0; y < height; y++) upright.data.set(data.subarray(y * row, (y + 1) * row), (height - 1 - y) * row);
      c.getContext('2d').putImageData(upright, 0, 0);
      return c;
    }
  };

  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; });
  canvas.addEventListener('webglcontextrestored', async () => {
    await boot();
    if (photo) await photograph(photo.shape);
    viewed = null;
    if (light) await room.hang(kind, light).catch(console.error);
    lost = false;
  });
  await boot();
  return room;
}
