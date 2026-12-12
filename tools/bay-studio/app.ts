import * as THREE from 'three';
import { BayFireworks } from '../../lib/city/bay-fireworks';
import {
  EventSchedule,
  BURSTS,
  PROGRAMME_BYTES,
  parseProgramme,
  type Show,
  type Burst,
  type Programme,
} from '../../lib/city/city-events-state';
import { scoreFor } from '../../lib/city/bay-score';
import { BARGE_YAW } from '../../lib/city/bay-stage';
import { coast } from './coast';
import { createStudioStage } from './stage';
import { labels, illustration, icon } from './art';

const byId = (id: string) => document.getElementById(id)!;
const button = (id: string) => byId(id) as HTMLButtonElement;
const stage = byId('stage'),
  screen = byId('screen') as HTMLCanvasElement;
const control = byId('scrub') as HTMLInputElement,
  input = byId('upload') as HTMLInputElement;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(43, 16 / 9, 0.5, 4000);
const bg = document.createElement('canvas');
let plate: THREE.CanvasTexture | undefined;
const titles: Record<Programme, string> = {
  bay: '海灣協奏',
  phoenix: '鳳凰天幕',
  gold: '金色潮汐',
  random: '隨機組合',
};
const list = Array.from(
  document.querySelectorAll<HTMLButtonElement>('#programmes button'),
);
const keys = list.map((x) => x.dataset.key as Programme);
const schedule = new EventSchedule();
let renderer: THREE.WebGLRenderer;
let displayStage: ReturnType<typeof createStudioStage>;
let show: Show,
  fx: BayFireworks | undefined,
  active: Burst[] = [];
let playing = !matchMedia('(prefers-reduced-motion: reduce)').matches,
  editing = false,
  loop = true,
  visible = true;
let stamp = 0,
  frame = 0,
  dragging = false,
  dirty = true;
const order: Burst[] = [];
let starts: number[] = [];
let phase = -1;
const max = 14;
const pad = (n: number) => String(n).padStart(2, '0');
const fmt = (n: number) =>
  pad(Math.floor(n / 60)) + ':' + pad(Math.floor(n % 60));
const state = (control: HTMLElement, on: boolean) =>
  control.setAttribute('aria-pressed', String(on));

function play(on: boolean) {
  playing = on;
  stamp = 0;
  if (on && show.elapsed >= show.duration) show.elapsed = 0;
  button('play').innerHTML = icon(on ? 'pause' : 'play');
  button('play').title = on ? '暫停' : '播放';
  button('play').setAttribute('aria-label', button('play').title);
  if (on) request();
}
function request() {
  if (!frame && visible && !document.hidden)
    frame = requestAnimationFrame(render);
}
function repaint() {
  dirty = true;
  request();
}
function render(now: number) {
  frame = 0;
  if (document.hidden || !visible || !fx) return;
  if (playing && !dragging) {
    if (stamp) {
      show.elapsed += Math.max(0, (now - stamp) * 0.001);
      if (show.elapsed >= show.duration) {
        if (loop) show.elapsed %= show.duration;
        else {
          show.elapsed = show.duration;
          play(false);
        }
      }
    }
    stamp = now;
    dirty = true;
  }
  if (dirty) {
    fx.update(renderer.getPixelRatio());
    displayStage.update(fx);
    renderer.render(scene, camera);
    control.value = String(show.elapsed);
    control.style.setProperty(
      '--pos',
      (100 * show.elapsed) / show.duration + '%',
    );
    byId('now').textContent = fmt(show.elapsed);
    const current = starts.length
      ? starts.findLastIndex((t) => t <= show.elapsed)
      : -1;
    if (current !== phase) {
      phase = current;
      if (current >= 0)
        byId('title').textContent =
          pad((current % active.length) + 1) +
          ' ／ ' +
          labels[active[current % active.length]][0];
      highlight();
    }
    dirty = false;
  }
  if (playing && !dragging) request();
}
function resize() {
  const width = stage.clientWidth,
    height = stage.clientHeight;
  if (!width || !height) return;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  const d = Math.max(552, 854 / camera.aspect);
  camera.position.set(
    Math.sin(BARGE_YAW) * d,
    128 + d * 0.05,
    Math.cos(BARGE_YAW) * d,
  );
  camera.lookAt(0, 128, 0);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2, 2350 / width));
  renderer.setSize(width, height, false);
  plate?.dispose();
  coast(bg, width, height);
  plate = new THREE.CanvasTexture(bg);
  plate.colorSpace = THREE.SRGBColorSpace;
  plate.generateMipmaps = false;
  plate.minFilter = THREE.LinearFilter;
  scene.background = plate;
  repaint();
}
function seek(t: number) {
  show.elapsed = THREE.MathUtils.clamp(t, 0, show.duration);
  stamp = 0;
  repaint();
}
function display(next: Show, types: Burst[] = [], initial = false) {
  const p = next.programme;
  fx?.dispose();
  active = types.slice();
  show = { ...next, elapsed: 0, effects: active };
  fx = new BayFireworks(show);
  fx.dots.position.set(0, 0, 0);
  scene.add(fx.dots);
  starts = [];
  if (active.length > 1)
    for (const cue of scoreFor(show)) {
      if (!starts.length || cue.time - starts[starts.length - 1] > 1)
        starts.push(cue.time);
    }
  phase = -1;
  highlight();
  const single = active.length === 1;
  byId('edition').textContent = single
    ? 'SINGLE EFFECT'
    : active.length
      ? 'CUSTOM MIX'
      : p === 'random'
        ? 'RANDOM MIX'
        : 'PROGRAMME ' + pad(1 + keys.indexOf(p));
  byId('title').textContent = single
    ? labels[active[0]][0]
    : active.length
      ? '我的編排 · ' + active.length + ' 段'
      : titles[p];
  list.forEach((b) => state(b, !active.length && p === b.dataset.key));
  byId('end').textContent = fmt(Math.ceil(show.duration));
  control.max = String(show.duration);
  byId('message').textContent = '';
  reflect();
  play(initial ? playing : true);
  seek(initial ? 6.15 : 0);
}
function start(p: Programme, types: Burst[] = [], initial = false) {
  schedule.replay(0, 22, p);
  display(schedule.show!, types, initial);
}
function toggle() {
  play(!playing);
}
function reflect() {
  for (const b of byId('types').querySelectorAll('button')) {
    const x = b.dataset.kind as Burst;
    state(
      b,
      editing ? order.includes(x) : active.length === 1 && active[0] === x,
    );
    b.title = (editing ? '加入編排 · ' : '單獨預覽 · ') + labels[x][0];
  }
}
function move(i: number, j: number) {
  if (i < 0 || j < 0 || j >= order.length || i >= order.length || i === j)
    return;
  order.splice(j, 0, order.splice(i, 1)[0]);
  queue();
  (byId('queue').children[j] as HTMLButtonElement).focus();
}
function highlight() {
  const same =
    active.length === order.length && order.every((k, i) => active[i] === k);
  Array.from(byId('queue').children).forEach((b, i) =>
    b.toggleAttribute(
      'data-playing',
      same && phase >= 0 && i === phase % active.length,
    ),
  );
}
function queue() {
  byId('queue').replaceChildren();
  if (!order.length)
    byId('queue').textContent = '從煙火圖鑑加入喜歡的花式，可重複選取。';
  byId('qty').textContent = order.length + ' / ' + max;
  button('clear').disabled = button('apply').disabled = order.length === 0;
  button('shuffle').disabled = order.length < 2;
  order.forEach((kind, i) => {
    const b = document.createElement('button');
    b.innerHTML = '<b>' + pad(i + 1) + '</b>' + labels[kind][0] + '<i>×</i>';
    b.draggable = true;
    b.title = '點一下移除，拖曳或按方向鍵調整順序';
    b.setAttribute(
      'aria-label',
      pad(i + 1) + ' ' + labels[kind][0] + '，點選移除，方向鍵排序',
    );
    b.onclick = () => {
      order.splice(i, 1);
      queue();
    };
    b.ondragstart = (e) => {
      e.dataTransfer?.setData('text/plain', String(i));
    };
    b.ondragover = (e) => e.preventDefault();
    b.ondrop = (e) => {
      e.preventDefault();
      const v = e.dataTransfer?.getData('text/plain');
      if (v && /^\d+$/.test(v)) move(Number(v), i);
    };
    b.onkeydown = (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        e.stopPropagation();
        move(i, i + (e.key === 'ArrowLeft' ? -1 : 1));
      }
    };
    byId('queue').appendChild(b);
  });
  highlight();
  byId('tip').textContent = !editing
    ? '點選花式可單獨觀看。切換至「自訂順序」後，每輪會依選取順序播放。'
    : order.length === max
      ? '已選滿 14 段，移除一段後可加入新花式。'
      : '依次點選花式後按「播放組合」。拖曳項目調整順序，點一下即可移除。';
  reflect();
}
function mode(edit: boolean) {
  editing = edit;
  byId('composition').hidden = !edit;
  state(button('mix'), edit);
  state(button('single'), !edit);
  queue();
}
function save() {
  const text = JSON.stringify(
    {
      version: 1,
      programme: show.programme,
      duration: show.duration,
      order: show.order,
      palette: show.palette,
      seed: show.seed,
      effects: active,
    },
    null,
    2,
  );
  const url = URL.createObjectURL(
    new Blob([text], { type: 'application/json' }),
  );
  const a = document.createElement('a');
  a.href = url;
  a.download =
    'English-Bay-' +
    (active.length ? 'Custom' : show.programme) +
    '-' +
    show.seed +
    '.json';
  a.click();
  byId('message').textContent =
    '已匯出播放中的節目與種子。使用「載入編排」即可重播。';
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function read() {
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  try {
    if (file.size > PROGRAMME_BYTES) throw Error();
    const v = parseProgramme(await file.text());
    if (!v) throw Error();
    order.splice(0, order.length, ...(v.effects ?? []));
    mode(order.length > 1);
    display(v, v.effects);
    byId('message').textContent = '已載入本機編排。';
  } catch {
    byId('message').textContent = '無法讀取。請選用本頁儲存的節目 JSON 檔。';
  }
}
function setup() {
  byId('mark').innerHTML = illustration('chrysanthemum', true);
  for (const id of ['restart', 'loop', 'fullscreen'] as const)
    byId(id).innerHTML = icon(id);
  byId('random').insertAdjacentHTML('afterbegin', icon('shuffle', 16));
  for (const id of ['save', 'restore'] as const)
    byId(id).insertAdjacentHTML('afterbegin', icon(id, 15));
  for (const k of BURSTS) {
    const b = document.createElement('button');
    b.innerHTML = illustration(k) + labels[k][0];
    b.dataset.kind = k;
    b.onclick = () => {
      if (!editing) start('bay', [k]);
      else if (order.length < max) {
        order.push(k);
        queue();
      }
    };
    byId('types').appendChild(b);
  }
  button('mix').onclick = () => mode(true);
  button('single').onclick = () => mode(false);
  button('clear').onclick = () => {
    order.length = 0;
    queue();
  };
  button('shuffle').onclick = () => {
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    queue();
  };
  button('apply').onclick = () => {
    if (order.length) start('bay', order);
  };
  button('save').onclick = save;
  button('restore').onclick = () => input.click();
  input.onchange = read;
  list.forEach(
    (b) =>
      (b.onclick = () => {
        mode(false);
        start(b.dataset.key as Programme);
      }),
  );
  mode(false);
  screen.onclick = button('play').onclick = toggle;
  button('loop').onclick = () => {
    loop = !loop;
    state(button('loop'), loop);
  };
  button('restart').onclick = () => {
    seek(0);
    play(true);
  };
  if (!document.fullscreenEnabled) button('fullscreen').style.display = 'none';
  button('fullscreen').onclick = async () => {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await byId('theatre').requestFullscreen();
  };
  document.addEventListener('fullscreenchange', () => {
    button('fullscreen').innerHTML = icon(
      document.fullscreenElement ? 'normal' : 'fullscreen',
    );
    resize();
  });
  control.oninput = () => seek(Number(control.value));
  control.onpointerdown = (e) => {
    dragging = true;
    control.setPointerCapture(e.pointerId);
  };
  control.onlostpointercapture = () => {
    dragging = false;
    stamp = 0;
    repaint();
  };
  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (
      e.code === 'Space' &&
      !e.repeat &&
      !(e.target instanceof HTMLButtonElement) &&
      !(e.target instanceof HTMLInputElement)
    ) {
      e.preventDefault();
      toggle();
    }
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      seek(show.elapsed + (e.key === 'ArrowRight' ? 2 : -2));
    }
  });
  document.addEventListener('visibilitychange', () => {
    stamp = 0;
    if (!document.hidden) repaint();
  });
  new ResizeObserver(resize).observe(stage);
  new IntersectionObserver((entries) => {
    visible = entries[0].isIntersecting;
    stamp = 0;
    if (visible) repaint();
  }).observe(stage);
  resize();
  start('bay', [], true);
}
try {
  renderer = new THREE.WebGLRenderer({
    canvas: screen,
    antialias: true,
    alpha: false,
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.13;
  displayStage = createStudioStage(scene);
  window.addEventListener('pagehide', (event) => {
    if (event.persisted) return;
    cancelAnimationFrame(frame);
    fx?.dispose();
    displayStage.dispose();
    plate?.dispose();
    renderer.dispose();
  });
  setup();
} catch (error) {
  byId('fallback').style.display = 'grid';
  console.error(error);
}
