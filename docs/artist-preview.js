import * as THREE from 'three';

const WIDTH = 1120;
const HEIGHT = 1400;
const MARGIN = 56;
const GAP = 48;
const TOP = 220;
const SECOND_ROW = TOP + HEIGHT + 125;

function surfaceView(normal) {
  const direction = normal.clone();
  if (Math.hypot(direction.x, direction.z) < .25) direction.z = normal.z < 0 ? -.45 : .45;
  return direction.normalize();
}

function shotCamera(target, direction, extent) {
  const halfHeight = extent / 2;
  const halfWidth = halfHeight * WIDTH / HEIGHT;
  const camera = new THREE.OrthographicCamera(-halfWidth, halfWidth, halfHeight, -halfHeight, .05, 20);
  camera.position.copy(target).addScaledVector(direction, 5);
  camera.lookAt(target);
  return camera;
}

function placementCamera(anchor, direction, extent) {
  const target = anchor.point.clone();
  target.y = THREE.MathUtils.clamp(target.y, .78, 2.76);
  return shotCamera(target, direction, extent);
}

function bodyCamera(body, direction) {
  const bounds = new THREE.Box3().setFromObject(body);
  const center = bounds.getCenter(new THREE.Vector3());
  const size = bounds.getSize(new THREE.Vector3());
  const levelDirection = new THREE.Vector3(direction.x, 0, direction.z).normalize();
  const extent = Math.max(size.y, Math.hypot(size.x, size.z) * HEIGHT / WIDTH) * 1.12;
  return shotCamera(center, levelDirection, extent);
}

function panelLabel(ctx, title, x, y) {
  ctx.fillStyle = '#4d5e55';
  ctx.font = '600 31px system-ui, sans-serif';
  ctx.fillText(title, x, y - 21);
}

function drawScenePanel(ctx, renderer, scene, camera, title, x, y) {
  panelLabel(ctx, title, x, y);
  const background = ctx.createLinearGradient(0, y, 0, y + HEIGHT);
  background.addColorStop(0, '#e9ece3');
  background.addColorStop(1, '#d9dfd0');
  ctx.fillStyle = background;
  ctx.fillRect(x, y, WIDTH, HEIGHT);
  renderer.render(scene, camera);
  ctx.drawImage(renderer.domElement, x, y, WIDTH, HEIGHT);
}

function drawArtworkPanel(ctx, artwork, x, y, width) {
  panelLabel(ctx, 'Tam desen', x, y);
  ctx.fillStyle = '#fff';
  ctx.fillRect(x, y, width, HEIGHT);
  const scale = Math.min((width - 110) / artwork.width, (HEIGHT - 100) / artwork.height);
  const w = artwork.width * scale;
  const h = artwork.height * scale;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(artwork, x + (width - w) / 2, y + (HEIGHT - h) / 2, w, h);
}

export function buildArtistPreview({renderer, scene, camera, body, anchor, decal, artwork, region, label, ink}) {
  const direction = surfaceView(anchor.normal);
  const oblique = region === 'ribs' || Math.abs(direction.x) > .62;

  decal.geometry.computeBoundingSphere();
  const extent = Math.max(1.68, decal.geometry.boundingSphere.radius * 3.1);
  const canvas = document.createElement('canvas');
  canvas.width = MARGIN * 2 + WIDTH * 2 + GAP;
  canvas.height = SECOND_ROW + HEIGHT + 122;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#f5f4ef';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = '#253e34';
  ctx.font = '600 28px system-ui, sans-serif';
  ctx.fillText('INK ATLAS · DÖVME YERLEŞİMİ', MARGIN, 58);
  ctx.fillStyle = '#222b29';
  ctx.font = '600 58px system-ui, sans-serif';
  ctx.fillText(label, MARGIN, 136);
  if (ink) {
    ctx.fillStyle = '#4d5e55';
    ctx.textAlign = 'right';
    ctx.font = '500 34px system-ui, sans-serif';
    ctx.fillText('Mürekkep · ' + ink, canvas.width - MARGIN, 129);
    ctx.textAlign = 'left';
  }

  const size = renderer.getSize(new THREE.Vector2());
  const pixelRatio = renderer.getPixelRatio();
  const right = MARGIN + WIDTH + GAP;
  try {
    renderer.setPixelRatio(1);
    renderer.setSize(WIDTH, HEIGHT, false);
    drawScenePanel(ctx, renderer, scene, placementCamera(anchor, direction, extent), 'Yerleşim · yakın plan', MARGIN, TOP);
    drawScenePanel(ctx, renderer, scene, bodyCamera(body, direction), 'Tam vücut', right, TOP);

    if (oblique) {
      const nearFront = direction.z < -.18 ? -1 : 1;
      const turn = direction.x * nearFront < 0 ? 1 : -1;
      const secondDirection = direction.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), turn * Math.PI / 6);
      drawScenePanel(ctx, renderer, scene, placementCamera(anchor, secondDirection, extent * 1.13),
        'Çapraz açı', right, SECOND_ROW);
    }
    drawArtworkPanel(ctx, artwork, MARGIN, SECOND_ROW, oblique ? WIDTH : WIDTH * 2 + GAP);
  } finally {
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(size.x, size.y, false);
    renderer.render(scene, camera);
  }

  ctx.fillStyle = '#4d5e55';
  ctx.font = '500 30px system-ui, sans-serif';
  ctx.fillText('Son konum ve ölçü, cilt üzerinde şablonla belirlenir.', MARGIN, canvas.height - 51);
  return canvas;
}
