// home3d.js — Global Water Fountains Enterprises, dark 3D home page.
// One WebGL point cloud (60,000 particles on desktop) morphs between three
// fountain shapes as the visitor scrolls. Libraries come from the import
// map in index.html: three.js 0.160.0 and GSAP 3.13.0.

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { ScrollSmoother } from 'gsap/ScrollSmoother';
import { SplitText } from 'gsap/SplitText';

gsap.registerPlugin(ScrollTrigger, ScrollSmoother, SplitText);

/* ------------------------------------------------------------------ */
/* Device tiers                                                        */
/* ------------------------------------------------------------------ */

var isPhone = window.innerWidth <= 768;
var finePointer = window.matchMedia('(pointer: fine)').matches;
var lowEnd = (navigator.hardwareConcurrency || 8) <= 4 ||
             (navigator.deviceMemory || 8) <= 4;
var COUNT = lowEnd ? 12000 : (isPhone ? 25000 : 60000);
var DPR_CAP = lowEnd ? 1.5 : 2;

var PALETTE = ['#7fd0e0', '#e3b05b', '#bfeaf2', '#b8863a', '#f4f1ea', '#3a8fa3'];
var SHAPE_FILES = [
  'assets/shapes/fountain-tiered.png',
  'assets/shapes/fountain-musical.png',
  'assets/shapes/fountain-home.png'
];
// How big each shape is in world units: tiered 11 tall, musical 13 wide,
// tabletop 10 tall.
var SHAPE_SIZE = [
  { mode: 'height', size: 11 },
  { mode: 'width', size: 13 },
  { mode: 'height', size: 10 }
];

/* ------------------------------------------------------------------ */
/* DOM                                                                 */
/* ------------------------------------------------------------------ */

var loaderEl = document.getElementById('loader');
var counterEl = document.getElementById('counter');
var headerEl = document.getElementById('main-header');
var contentEl = document.getElementById('content');
var titleEl = document.getElementById('main-title');
var descEl = document.getElementById('main-description');
var cursorEl = document.getElementById('cursor');
var menuBtn = document.getElementById('menu-btn');
var menuEl = document.getElementById('menu');
var menuCloseBtn = document.getElementById('menu-close-btn');

/* Hero title: fit one line across the viewport. */
function fitTitle() {
  titleEl.style.fontSize = '100px';
  var avail = titleEl.parentElement.clientWidth;
  var measured = titleEl.scrollWidth;
  var fit = Math.min(100 * avail / measured, window.innerHeight * 0.26);
  document.documentElement.style.setProperty('--fit', fit + 'px');
}

/* ------------------------------------------------------------------ */
/* WebGL setup                                                         */
/* ------------------------------------------------------------------ */

var renderer = new THREE.WebGLRenderer({
  antialias: window.devicePixelRatio < 2,
  powerPreference: 'high-performance'
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, DPR_CAP));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setClearColor(0x0a1a1f, 1);
renderer.domElement.className = 'webgl';
renderer.domElement.setAttribute('aria-hidden', 'true');
document.body.appendChild(renderer.domElement);

var scene = new THREE.Scene();
var camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 200);
camera.position.set(0, 0, 60);

var uniforms = {
  uOpacity: { value: isPhone ? 0.5 : 1 },
  uProgress: { value: 0 },
  uIntro: { value: 0 },
  uTime: { value: 0 },
  uCursor: { value: new THREE.Vector2(0, 0) },
  uColorA: { value: new THREE.Color('#7fd0e0') },
  uColorD: { value: new THREE.Color('#e3b05b') }
};

var VERT = [
  'uniform float uProgress;',
  'uniform float uIntro;',
  'uniform float uTime;',
  'uniform vec2 uCursor;',
  'uniform float uOpacity;',
  'attribute vec3 position2;',
  'attribute vec3 position3;',
  'attribute float opacity;',
  'attribute float scale;',
  'varying vec3 vPos;',
  'varying vec3 vColor;',
  'varying float vOpacity;',
  'varying float vScale;',
  'varying float vVawe;',
  'void main() {',
  '  float progress = uProgress * 1.999;',
  '  float f = fract(progress);',
  '  vec3 mixed = mix(mix(position, position2, step(1.0, progress)),',
  '                   mix(position2, position3, step(1.0, progress)),',
  '                   smoothstep(0.01, 0.99, f));',
  '  float vawe = pow(sin(smoothstep(0.1, 0.95, f) * 3.14159), 3.0);',
  '  vec3 pos = mixed * (1.0 + vawe * 5.0);',
  '  vec4 world = modelMatrix * vec4(pos, 1.0);',
  '  world.xyz += normalize(normal) * vawe * 6.0 * scale;',
  '  float sf = scale * 2.0 - 1.0;',
  '  float off = scale * 10.0;',
  '  float intensity = (0.05 + vawe * 0.2) * sf;',
  '  world.x += sin(uTime * scale + off) * intensity;',
  '  world.y += cos(uTime * scale + off) * intensity;',
  '  world.y += sin(uTime * 0.8 + position.x * 0.5) * 0.03;',
  '  vec2 diff = world.xy - uCursor;',
  '  float near = 1.0 - smoothstep(0.0, 4.0, length(diff));',
  '  world.xyz += normalize(vec3(diff, 1.0)) * near * (0.5 + vawe);',
  '  vec4 mv = viewMatrix * world;',
  '  gl_Position = projectionMatrix * mv;',
  '  float size = clamp(6.0 * scale, 2.0, 6.0);',
  '  gl_PointSize = 1.45 * (size + (sin(uTime * 5.0 + off) * 0.5 + 0.5) * 1.9 * sf - 1.5 * vawe * sf) + near * 12.0;',
  '  vPos = world.xyz;',
  '  vColor = color;',
  '  vOpacity = opacity;',
  '  vScale = scale;',
  '  vVawe = vawe;',
  '}'
].join('\n');

var NOISE_GLSL = [
  'float hash13(vec3 p) {',
  '  p = fract(p * 0.3183099 + 0.1);',
  '  p *= 17.0;',
  '  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));',
  '}',
  'float noise3D(vec3 x) {',
  '  vec3 i = floor(x);',
  '  vec3 f = fract(x);',
  '  f = f * f * (3.0 - 2.0 * f);',
  '  return mix(mix(mix(hash13(i + vec3(0.0, 0.0, 0.0)), hash13(i + vec3(1.0, 0.0, 0.0)), f.x),',
  '                 mix(hash13(i + vec3(0.0, 1.0, 0.0)), hash13(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),',
  '             mix(mix(hash13(i + vec3(0.0, 0.0, 1.0)), hash13(i + vec3(1.0, 0.0, 1.0)), f.x),',
  '                 mix(hash13(i + vec3(0.0, 1.0, 1.0)), hash13(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);',
  '}'
].join('\n');

var FRAG = [
  'uniform vec3 uColorA;',
  'uniform vec3 uColorD;',
  'uniform float uIntro;',
  'uniform float uTime;',
  'uniform float uOpacity;',
  'varying vec3 vPos;',
  'varying vec3 vColor;',
  'varying float vOpacity;',
  'varying float vScale;',
  'varying float vVawe;',
  NOISE_GLSL,
  'void main() {',
  '  float strength = smoothstep(0.7, 0.8, 1.0 - 2.0 * distance(gl_PointCoord, vec2(0.5)));',
  '  float pct = noise3D((vPos + uTime * 0.5) * 0.5) * 2.0 - 0.5;',
  '  vec3 colour = mix(uColorD, uColorA, pct);',
  '  float alpha = vScale * vOpacity * uIntro',
  '    * (1.0 - smoothstep(1.0, -3.0, vPos.z) * 0.8)',
  '    * (1.0 - vVawe * 0.3) * uOpacity;',
  '  gl_FragColor = vec4(colour, alpha * strength);',
  '}'
].join('\n');

var cloud = new THREE.Group();
scene.add(cloud);
var dust = null;

function cloudScale() {
  var s = Math.min(1, camera.aspect / 1.25, window.innerHeight / 720);
  cloud.scale.setScalar(s);
}

/* ------------------------------------------------------------------ */
/* Post-processing: dot grain in the dark areas                        */
/* ------------------------------------------------------------------ */

function grainSize() {
  var w = window.innerWidth;
  if (w < 540) { return 40; }
  if (w < 768) { return 80; }
  if (w < 1020) { return 120; }
  if (w < 1400) { return 200; }
  return 300;
}

var GrainShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uSize: { value: grainSize() },
    uIntro: { value: 0 }
  },
  vertexShader: [
    'varying vec2 vUv;',
    'void main() {',
    '  vUv = uv;',
    '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
    '}'
  ].join('\n'),
  fragmentShader: [
    'uniform sampler2D tDiffuse;',
    'uniform float uTime;',
    'uniform float uSize;',
    'uniform float uIntro;',
    'varying vec2 vUv;',
    'float hash21(vec2 p) {',
    '  p = fract(p * vec2(123.34, 456.21));',
    '  p += dot(p, p + 45.32);',
    '  return fract(p.x * p.y);',
    '}',
    'void main() {',
    '  vec4 col = texture2D(tDiffuse, vUv);',
    '  vec2 st = gl_FragCoord.xy / uSize;',
    '  vec2 cell = floor(st);',
    '  float d = distance(fract(st), vec2(0.5));',
    '  float dot = smoothstep(0.45, 0.15, d);',
    '  float tw = hash21(cell + floor(uTime * 6.0) * 0.37);',
    '  float dark = 1.0 - smoothstep(0.0, 0.2, max(col.r, col.g));',
    '  float edgeFade = 1.0 - smoothstep(0.35, 0.75, length(vUv - 0.5));',
    '  vec3 grainCol = vec3(0.039, 0.102, 0.122);',
    '  vec3 grain = grainCol + vec3(0.35) * dot * (0.35 + 0.65 * tw);',
    '  vec3 outCol = mix(col.rgb, grain, dark * edgeFade * uIntro);',
    '  gl_FragColor = vec4(outCol, 1.0);',
    '}'
  ].join('\n')
};

var composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
var grainPass = new ShaderPass(GrainShader);
composer.addPass(grainPass);
if (lowEnd) { grainPass.enabled = false; }

/* ------------------------------------------------------------------ */
/* Shape images to particle positions                                  */
/* ------------------------------------------------------------------ */

function loadShape(src, index) {
  return new Promise(function (resolve) {
    var img = new Image();
    img.onload = function () { resolve(img); };
    img.onerror = function () { resolve(placeholderShape(index)); };
    img.src = src;
  });
}

/* Fallback if a shape PNG is missing: a simple silhouette on the same
   grey background, drawn procedurally, so the preview still works. */
function placeholderShape(index) {
  var w = index === 2 ? 700 : 900;
  var h = index === 2 ? 1000 : 900;
  var cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  var ctx = cv.getContext('2d');
  ctx.fillStyle = '#d9d9d9';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#9a9a9a';
  var cx = w / 2;
  function bowl(bx, by, rx, ry) {
    ctx.beginPath();
    ctx.ellipse(bx, by, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  if (index === 0) {
    ctx.fillRect(cx - 22, h * 0.33, 44, h * 0.3);
    bowl(cx, h * 0.63, w * 0.29, 52);
    bowl(cx, h * 0.47, w * 0.2, 42);
    bowl(cx, h * 0.32, w * 0.13, 32);
  } else if (index === 1) {
    ctx.beginPath();
    ctx.ellipse(cx, h * 0.66, w * 0.42, 110, 0, 0, Math.PI * 2);
    ctx.fill();
    for (var k = 0; k < 20; k++) {
      var th = k * Math.PI / 10;
      ctx.beginPath();
      ctx.moveTo(cx + 60 * Math.cos(th), h * 0.66 + 25 * Math.sin(th));
      ctx.quadraticCurveTo(
        cx + 180 * Math.cos(th), h * 0.66 - 190,
        cx + 300 * Math.cos(th), h * 0.66 + 90 * Math.sin(th));
      ctx.strokeStyle = '#8ec9d8';
      ctx.lineWidth = 7;
      ctx.stroke();
    }
  } else {
    ctx.fillRect(cx - 18, h * 0.35, 36, h * 0.42);
    bowl(cx, h * 0.78, w * 0.3, 45);
    bowl(cx, h * 0.58, w * 0.23, 38);
    bowl(cx, h * 0.42, w * 0.16, 30);
  }
  return cv;
}

/* Box blur (separable, sliding window) of a float array. */
function boxBlur(src, w, h, r) {
  var tmp = new Float32Array(w * h);
  var out = new Float32Array(w * h);
  var x, y, i, acc;
  for (y = 0; y < h; y++) {
    acc = 0;
    for (x = -r; x <= r; x++) { acc += src[y * w + Math.min(w - 1, Math.max(0, x))]; }
    for (x = 0; x < w; x++) {
      tmp[y * w + x] = acc / (2 * r + 1);
      acc += src[y * w + Math.min(w - 1, x + r + 1)] - src[y * w + Math.max(0, x - r)];
    }
  }
  for (x = 0; x < w; x++) {
    acc = 0;
    for (y = -r; y <= r; y++) { acc += tmp[Math.min(h - 1, Math.max(0, y)) * w + x]; }
    for (y = 0; y < h; y++) {
      out[y * w + x] = acc / (2 * r + 1);
      acc += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
    }
  }
  return out;
}

/* Sample a shape image into COUNT particle positions. */
function imagePositions(img, count, spec) {
  var w = img.naturalWidth || img.width;
  var h = img.naturalHeight || img.height;
  var cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  var ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  var data = ctx.getImageData(0, 0, w, h).data;

  // Background from the four corners.
  function corner(x, y) {
    var i = (y * w + x) * 4;
    return [data[i], data[i + 1], data[i + 2]];
  }
  var bg = [0, 0, 0];
  [corner(0, 0), corner(w - 1, 0), corner(0, h - 1), corner(w - 1, h - 1)]
    .forEach(function (c) { bg[0] += c[0] / 4; bg[1] += c[1] / 4; bg[2] += c[2] / 4; });

  var n = w * h;
  var isObj = new Uint8Array(n);
  var lum = new Float32Array(n);
  var minX = w, maxX = 0, minY = h, maxY = 0;
  var x, y, i, r, g, b, a;
  for (y = 0; y < h; y++) {
    for (x = 0; x < w; x++) {
      i = y * w + x;
      r = data[i * 4]; g = data[i * 4 + 1]; b = data[i * 4 + 2]; a = data[i * 4 + 3];
      var diff = Math.max(Math.abs(r - bg[0]), Math.abs(g - bg[1]), Math.abs(b - bg[2]));
      if (diff > 28 || a > 128) {
        isObj[i] = 1;
        if (x < minX) { minX = x; }
        if (x > maxX) { maxX = x; }
        if (y < minY) { minY = y; }
        if (y > maxY) { maxY = y; }
      }
      lum[i] = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    }
  }

  var radius = Math.max(2, Math.round(w / 400));
  var blurred = boxBlur(lum, w, h, radius);

  // Edge: blurred gradient magnitude, blurred again.
  var edge = new Float32Array(n);
  for (y = 1; y < h - 1; y++) {
    for (x = 1; x < w - 1; x++) {
      i = y * w + x;
      var gx = blurred[i + 1] - blurred[i - 1];
      var gy = blurred[i + w] - blurred[i - w];
      edge[i] = Math.sqrt(gx * gx + gy * gy);
    }
  }
  edge = boxBlur(edge, w, h, radius);

  // Weights and cumulative distribution over object pixels.
  var weights = new Float32Array(n);
  var cum = new Float32Array(n + 1);
  var total = 0;
  for (y = 0; y < h; y++) {
    for (x = 0; x < w; x++) {
      i = y * w + x;
      if (!isObj[i]) { cum[i + 1] = total; continue; }
      var rim = 0;
      if (x === 0 || !isObj[i - 1] || x === w - 1 || !isObj[i + 1] ||
          y === 0 || !isObj[i - w] || y === h - 1 || !isObj[i + w]) { rim = 1; }
      var l = blurred[i];
      weights[i] = 0.06 + Math.pow(l, 3) * 0.5 + Math.min(edge[i] * 30, 4) + rim * 3.5;
      total += weights[i];
      cum[i + 1] = total;
    }
  }

  var bboxW = Math.max(1, maxX - minX + 1);
  var bboxH = Math.max(1, maxY - minY + 1);
  var s = spec.mode === 'width' ? spec.size / bboxW : spec.size / bboxH;
  var cx = (minX + maxX) / 2;
  var cy = (minY + maxY) / 2;

  var out = new Float32Array(count * 3);
  for (var p = 0; p < count; p++) {
    var target = Math.random() * total;
    // Binary search the cumulative distribution.
    var lo = 0, hi = n;
    while (lo < hi) {
      var mid = (lo + hi) >> 1;
      if (cum[mid + 1] < target) { lo = mid + 1; } else { hi = mid; }
    }
    var pi = lo;
    var px = (pi % w) + Math.random();
    var py = Math.floor(pi / w) + Math.random();
    out[p * 3] = (px - cx) * s;
    out[p * 3 + 1] = -(py - cy) * s;
    out[p * 3 + 2] = (blurred[pi] - 0.55) * 0.5 + (Math.random() - 0.5) * 0.18;
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Build the cloud                                                     */
/* ------------------------------------------------------------------ */

var cloudBuilt = false;

function buildCloud(images) {
  var pos1 = imagePositions(images[0], COUNT, SHAPE_SIZE[0]);
  var pos2 = imagePositions(images[1], COUNT, SHAPE_SIZE[1]);
  var pos3 = imagePositions(images[2], COUNT, SHAPE_SIZE[2]);

  // Shuffle ONLY the first shape's positions so points pair randomly
  // between shapes.
  for (var i = COUNT - 1; i > 0; i--) {
    var j = Math.floor(Math.random() * (i + 1));
    var k;
    for (k = 0; k < 3; k++) {
      var tmp = pos1[i * 3 + k];
      pos1[i * 3 + k] = pos1[j * 3 + k];
      pos1[j * 3 + k] = tmp;
    }
  }

  var geo = new THREE.BufferGeometry();
  var normals = new Float32Array(COUNT * 3);
  var opacities = new Float32Array(COUNT);
  var colors = new Float32Array(COUNT * 3);
  var scales = new Float32Array(COUNT);
  var tmpColor = new THREE.Color();
  for (var p = 0; p < COUNT; p++) {
    var v = new THREE.Vector3(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1);
    if (v.lengthSq() === 0) { v.set(0, 1, 0); }
    v.normalize();
    normals[p * 3] = v.x;
    normals[p * 3 + 1] = v.y;
    normals[p * 3 + 2] = v.z;
    opacities[p] = 1;
    tmpColor.set(PALETTE[p % PALETTE.length]);
    colors[p * 3] = tmpColor.r;
    colors[p * 3 + 1] = tmpColor.g;
    colors[p * 3 + 2] = tmpColor.b;
    scales[p] = Math.random();
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos1, 3));
  geo.setAttribute('position2', new THREE.BufferAttribute(pos2, 3));
  geo.setAttribute('position3', new THREE.BufferAttribute(pos3, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('opacity', new THREE.BufferAttribute(opacities, 1));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('scale', new THREE.BufferAttribute(scales, 1));

  var mat = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: uniforms,
    vertexColors: true,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  cloud.add(new THREE.Points(geo, mat));

  // Background dust: 700 points in a 20-unit cube, same shader with
  // uProgress fixed at 0.
  var dustCount = 700;
  var dPos = new Float32Array(dustCount * 3);
  var dNorm = new Float32Array(dustCount * 3);
  var dOp = new Float32Array(dustCount);
  var dCol = new Float32Array(dustCount * 3);
  var dScale = new Float32Array(dustCount);
  for (var d = 0; d < dustCount; d++) {
    dPos[d * 3] = (Math.random() - 0.5) * 20;
    dPos[d * 3 + 1] = (Math.random() - 0.5) * 20;
    dPos[d * 3 + 2] = (Math.random() - 0.5) * 20;
    dNorm[d * 3] = 0; dNorm[d * 3 + 1] = 1; dNorm[d * 3 + 2] = 0;
    dOp[d] = 1;
    tmpColor.set(PALETTE[d % PALETTE.length]);
    dCol[d * 3] = tmpColor.r;
    dCol[d * 3 + 1] = tmpColor.g;
    dCol[d * 3 + 2] = tmpColor.b;
    dScale[d] = Math.random();
  }
  var dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
  dustGeo.setAttribute('position2', new THREE.BufferAttribute(dPos.slice(), 3));
  dustGeo.setAttribute('position3', new THREE.BufferAttribute(dPos.slice(), 3));
  dustGeo.setAttribute('normal', new THREE.BufferAttribute(dNorm, 3));
  dustGeo.setAttribute('opacity', new THREE.BufferAttribute(dOp, 1));
  dustGeo.setAttribute('color', new THREE.BufferAttribute(dCol, 3));
  dustGeo.setAttribute('scale', new THREE.BufferAttribute(dScale, 1));
  var dustUniforms = {
    uOpacity: uniforms.uOpacity,
    uProgress: { value: 0 },
    uIntro: uniforms.uIntro,
    uTime: uniforms.uTime,
    uCursor: uniforms.uCursor,
    uColorA: uniforms.uColorA,
    uColorD: uniforms.uColorD
  };
  var dustMat = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: dustUniforms,
    vertexColors: true,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  dust = new THREE.Points(dustGeo, dustMat);
  scene.add(dust);

  cloudBuilt = true;
  cloudScale();
}

/* ------------------------------------------------------------------ */
/* Mouse, cursor dot, glow sprite                                      */
/* ------------------------------------------------------------------ */

var mouse = { x: -0.85, y: -0.45 };
var mouseNDC = new THREE.Vector2(mouse.x, mouse.y);
var raycaster = new THREE.Raycaster();
var planeZ1 = new THREE.Plane(new THREE.Vector3(0, 0, 1), -1);
var hitPoint = new THREE.Vector3();
var glowSprite = null;

if (finePointer) {
  var glowCanvas = document.createElement('canvas');
  glowCanvas.width = 128;
  glowCanvas.height = 128;
  var gctx = glowCanvas.getContext('2d');
  var grad = gctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,0.9)');
  grad.addColorStop(0.4, 'rgba(255,255,255,0.35)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  gctx.fillStyle = grad;
  gctx.fillRect(0, 0, 128, 128);
  glowSprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: new THREE.CanvasTexture(glowCanvas),
    transparent: true,
    opacity: 0.15,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  }));
  glowSprite.scale.set(3, 3, 1);
  scene.add(glowSprite);
}

if (finePointer && window.innerWidth >= 1024) {
  gsap.set(cursorEl, { xPercent: -50, yPercent: -50 });
}
var cursorSize = 16;
function setCursorSize(size) {
  if (size === cursorSize) { return; }
  cursorSize = size;
  gsap.to(cursorEl, { width: size, height: size, duration: 0.4, ease: 'power3.out' });
}

window.addEventListener('pointermove', function (e) {
  mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
  mouse.y = -((e.clientY / window.innerHeight) * 2 - 1);
  mouseNDC.set(mouse.x, mouse.y);
  if (finePointer && window.innerWidth >= 1024) {
    gsap.to(cursorEl, { x: e.clientX, y: e.clientY, duration: 0.3, ease: 'power3.out' });
  }
});

document.addEventListener('mouseover', function (e) {
  var t = e.target.closest ? e.target.closest('[data-cursor]') : null;
  if (!t) { return; }
  var size = parseInt(t.getAttribute('data-cursor'), 10);
  if (finePointer && window.innerWidth >= 1024 && size) { setCursorSize(size); }
  if (glowSprite) {
    gsap.to(glowSprite.scale, { x: 0, y: 0, duration: 0.4, ease: 'power3.out' });
    gsap.to(glowSprite.material, { opacity: 0, duration: 0.4 });
  }
});
document.addEventListener('mouseout', function (e) {
  var t = e.target.closest ? e.target.closest('[data-cursor]') : null;
  if (!t) { return; }
  if (finePointer && window.innerWidth >= 1024) { setCursorSize(16); }
  if (glowSprite) {
    gsap.to(glowSprite.scale, { x: 3, y: 3, duration: 0.4, ease: 'power3.out' });
    gsap.to(glowSprite.material, { opacity: 0.15, duration: 0.4 });
  }
});

/* ------------------------------------------------------------------ */
/* Scroll system                                                       */
/* ------------------------------------------------------------------ */

var sectionH = window.innerHeight * (isPhone ? 1.3 : 1.5);
var smoother = ScrollSmoother.create({
  smooth: 1.5,
  speed: 1,
  smoothTouch: 0.2,
  effects: true
});

// Morph: tiered -> musical -> tabletop across the first two sections.
gsap.to(uniforms.uProgress, {
  value: 1,
  ease: 'linear',
  scrollTrigger: {
    trigger: '#content',
    start: 'top top',
    end: function () { return '+=' + sectionH * 2; },
    scrub: 1
  }
});

// Cloud path: three stops, halved on phones.
var stops = isPhone
  ? [[0, 1.225, 0], [0, -0.55, 0], [2.65, -0.2, 0]]
  : [[0, 2.45, 0], [0, -1.1, 0], [5.3, -0.4, 0]];
cloud.position.set(stops[0][0], stops[0][1], stops[0][2]);
var cloudTl = gsap.timeline({
  scrollTrigger: {
    trigger: '#content',
    start: 'top top',
    end: function () { return '+=' + sectionH * 2 * 7 / 6; },
    scrub: 1
  }
});
cloudTl.to(cloud.position, { x: stops[1][0], y: stops[1][1], z: stops[1][2], duration: 1, ease: 'power3.inOut' });
cloudTl.to(cloud.position, { x: stops[2][0], y: stops[2][1], z: stops[2][2], duration: 1, ease: 'power3.inOut' });

// Dust turns a full 2 pi on x and y across the whole page.
gsap.to({}, {
  duration: 1,
  ease: 'none',
  scrollTrigger: {
    trigger: document.body,
    start: 'top top',
    end: 'bottom bottom',
    scrub: 1,
    onUpdate: function (self) {
      if (dust) {
        dust.rotation.x = self.progress * Math.PI * 2;
        dust.rotation.y = self.progress * Math.PI * 2;
      }
    }
  }
});

// Letter-by-letter reveals on scroll.
document.querySelectorAll('.words-splitted').forEach(function (el) {
  var split = new SplitText(el, { type: 'chars, words' });
  gsap.fromTo(split.chars,
    { autoAlpha: 0, y: 100 },
    {
      autoAlpha: 1,
      y: 0,
      duration: 1,
      ease: 'power3.out',
      stagger: { amount: parseFloat(el.dataset.amount || '1') / 2 },
      scrollTrigger: {
        trigger: el,
        start: isPhone ? 'top 60%' : 'top 90%',
        once: true
      }
    });
});

// Anchor links scroll through the smoother.
document.querySelectorAll('a[href^="#"]').forEach(function (a) {
  a.addEventListener('click', function (e) {
    var target = document.querySelector(a.getAttribute('href'));
    if (target) {
      e.preventDefault();
      smoother.scrollTo(target);
    }
  });
});

/* ------------------------------------------------------------------ */
/* Marquees                                                            */
/* ------------------------------------------------------------------ */

document.querySelectorAll('.marquee, .strip-row').forEach(function (m) {
  m.innerHTML = m.innerHTML.repeat(4);
  var dur = parseFloat(m.dataset.duration || '30');
  var reverse = m.classList.contains('reverse');
  var tween = gsap.fromTo(m,
    { xPercent: reverse ? -25 : 0 },
    { xPercent: reverse ? 0 : -25, duration: dur, ease: 'none', repeat: -1 });
  m.addEventListener('mouseenter', function () {
    gsap.to(tween, { timeScale: 0.15, duration: 0.5 });
  });
  m.addEventListener('mouseleave', function () {
    gsap.to(tween, { timeScale: 1, duration: 0.5 });
  });
});
// The services marquee is a real heading: keep only its first group
// readable by assistive tech.
var marqueeEl = document.querySelector('.marquee');
if (marqueeEl) {
  marqueeEl.querySelectorAll('span').forEach(function (s, i) {
    if (i >= 2) { s.setAttribute('aria-hidden', 'true'); }
  });
}

/* ------------------------------------------------------------------ */
/* Menu                                                                */
/* ------------------------------------------------------------------ */

var menuOpen = false;
var menuTl = gsap.timeline({ paused: true });
menuTl.to(menuEl, { autoAlpha: 1, duration: 0.35, ease: 'power2.out' });
menuTl.fromTo(menuEl.querySelectorAll('li'),
  { y: 24, autoAlpha: 0 },
  { y: 0, autoAlpha: 1, duration: 0.5, ease: 'back.out(1.7)', stagger: 0.06 }, '<0.05');

function openMenu() {
  if (menuOpen) { return; }
  menuOpen = true;
  menuBtn.setAttribute('aria-expanded', 'true');
  menuTl.play();
}
function closeMenu() {
  if (!menuOpen) { return; }
  menuOpen = false;
  menuBtn.setAttribute('aria-expanded', 'false');
  menuTl.reverse();
}
menuBtn.addEventListener('click', function () {
  if (menuOpen) { closeMenu(); } else { openMenu(); }
});
if (menuCloseBtn) { menuCloseBtn.addEventListener('click', closeMenu); }
if (window.matchMedia('(hover: hover) and (min-width: 768px)').matches) {
  headerEl.addEventListener('mouseenter', openMenu);
  headerEl.addEventListener('mouseleave', closeMenu);
}
menuEl.querySelectorAll('a').forEach(function (a) {
  a.addEventListener('click', closeMenu);
});

/* ------------------------------------------------------------------ */
/* Loader and intro                                                    */
/* ------------------------------------------------------------------ */

var camZ = { value: 60 };
var loaderSplit = new SplitText('#loader-word', { type: 'chars' });
var titleSplit = new SplitText('#main-title', { type: 'words' });
var descSplit = new SplitText('#main-description', { type: 'chars' });

var intro = gsap.timeline({ paused: true });
intro
  .to(loaderSplit.chars, { y: 200, autoAlpha: 0, duration: 0.8, ease: 'back.in', stagger: { amount: 0.5 } }, 0)
  .set(loaderEl, { display: 'none' }, 1.3)
  .to(contentEl, { autoAlpha: 1, duration: 0.5 }, 0.5)
  .to(camZ, { value: 12, duration: 3, ease: 'power4.out' }, 0.5)
  .to(uniforms.uIntro, { value: 1, duration: 3, ease: 'power4.out' }, 1.3)
  .fromTo(titleSplit.words,
    { y: 200, rotation: 15 },
    { y: 0, rotation: 0, duration: 1, stagger: 0.1, ease: 'power3.out' }, 1.75)
  .fromTo(descSplit.chars,
    { y: 50, rotation: 15, opacity: 0 },
    { y: 0, rotation: 0, opacity: 1, duration: 1, stagger: { amount: 0.5 }, ease: 'power3.out' }, 2)
  .fromTo(headerEl,
    { opacity: 0, y: -50 },
    { opacity: 1, y: 0, duration: 1, ease: 'power3.out' }, 2);

var counter = { v: 0 };
function setCounter(target, onDone) {
  gsap.to(counter, {
    v: target,
    duration: 1,
    ease: 'power1.inOut',
    overwrite: 'auto',
    snap: { v: 1 },
    onUpdate: function () { counterEl.textContent = Math.round(counter.v); },
    onComplete: onDone || null
  });
}

var introStarted = false;
function startIntro() {
  if (introStarted) { return; }
  introStarted = true;
  intro.play();
}

function delay(ms) {
  return new Promise(function (resolve) { setTimeout(resolve, ms); });
}

async function boot() {
  await Promise.race([document.fonts.ready, delay(3000)]);
  fitTitle();
  setCounter(25);
  var images = [];
  for (var i = 0; i < 3; i++) {
    images[i] = await loadShape(SHAPE_FILES[i], i);
    setCounter(50 + i * 25);
  }
  buildCloud(images);
  setCounter(100, startIntro);
}
boot();

// Failsafe: if anything is still hidden 9 seconds after load, force it visible.
window.addEventListener('load', function () {
  setTimeout(function () {
    loaderEl.style.display = 'none';
    gsap.set([headerEl, contentEl, titleEl, descEl], { autoAlpha: 1, clearProps: 'transform' });
    camZ.value = 12;
    uniforms.uIntro.value = 1;
    if (!cloudBuilt) { buildCloud([placeholderShape(0), placeholderShape(1), placeholderShape(2)]); }
    startIntro();
  }, 9000);
});

/* ------------------------------------------------------------------ */
/* Resize and render loop                                              */
/* ------------------------------------------------------------------ */

window.addEventListener('resize', function () {
  isPhone = window.innerWidth <= 768;
  sectionH = window.innerHeight * (isPhone ? 1.3 : 1.5);
  ScrollTrigger.refresh();
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, DPR_CAP));
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setPixelRatio(Math.min(window.devicePixelRatio, DPR_CAP));
  composer.setSize(window.innerWidth, window.innerHeight);
  grainPass.uniforms.uSize.value = grainSize();
  cloudScale();
  fitTitle();
});

var clock = new THREE.Clock();
function tick() {
  requestAnimationFrame(tick);
  var dt = Math.min(clock.getDelta(), 0.05);
  var t = clock.elapsedTime;
  uniforms.uTime.value = t;

  // Camera drifts toward the pointer.
  var k = Math.min(1, dt * 4);
  camera.position.x += (mouse.x * 4 - camera.position.x) * k;
  camera.position.y += (mouse.y * 4 - camera.position.y) * k;
  camera.position.z += (camZ.value - camera.position.z) * k;
  camera.lookAt(0, 0, 0);

  // Idle sway of the cloud.
  cloud.rotation.y = Math.sin(t * 0.5) * 0.15;
  cloud.rotation.z = Math.sin(-t * 0.5) * 0.15;

  // Cursor push point: raycast an invisible plane at z = 1.
  raycaster.setFromCamera(mouseNDC, camera);
  if (raycaster.ray.intersectPlane(planeZ1, hitPoint)) {
    uniforms.uCursor.value.set(hitPoint.x, hitPoint.y);
    if (glowSprite) {
      glowSprite.position.set(hitPoint.x, hitPoint.y, 1);
    }
  }

  grainPass.uniforms.uTime.value = t;
  grainPass.uniforms.uIntro.value = uniforms.uIntro.value;
  composer.render();
}
tick();
