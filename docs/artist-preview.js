import * as THREE from 'three';

const WIDTH = 720;
const HEIGHT = 800;
const MARGIN = 28;
const TOP = 100;

function surfaceView(normal) {
  const direction = normal.clone();
  const horizontal = Math.hypot(direction.x, direction.z);
  if (horizontal < .25) direction.z = normal.z < 0 ? -.45 : .45;
  return direction.normalize();
}

function previewCamera(anchor, direction, extent) {
  const halfHeight = extent / 2;
  const halfWidth = halfHeight * WIDTH / HEIGHT;
  const camera = new THREE.OrthographicCamera(-halfWidth, halfWidth, halfHeight, -halfHeight, .05, 20);
  const target = anchor.point.clone();
  target.y = THREE.MathUtils.clamp(target.y, .78, 2.76);
  camera.position.copy(target).addScaledVector(direction, 5);
  camera.lookAt(target);
  return camera;
}

export function buildArtistPreview({renderer, scene, camera, anchor, decal, region, label, ink}) {
  const direction = surfaceView(anchor.normal);
  const views = [direction];
  // Show depth when a single surface-facing image gives little context about the side of the body.
  if (region === 'ribs' || Math.abs(direction.x) > .62) {
    const towardFront = direction.z < -.18 ? -1 : 1;
    const turn = direction.x * towardFront < 0 ? 1 : -1;
    views.push(direction.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), turn * Math.PI / 6));
  }

  decal.geometry.computeBoundingSphere();
  const diameter = decal.geometry.boundingSphere.radius * 2;
  const extent = Math.max(1.68, diameter * 1.55);
  const canvas = document.createElement('canvas');
  canvas.width = MARGIN * 2 + WIDTH * views.length + (views.length - 1) * 12;
  canvas.height = TOP + HEIGHT + 65;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#f5f4ef';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = '#253e34';
  ctx.font = '600 16px system-ui, sans-serif';
  ctx.fillText('INK ATLAS · DÖVME YERLEŞİMİ', MARGIN, 33);
  ctx.fillStyle = '#222b29';
  ctx.font = '600 32px system-ui, sans-serif';
  ctx.fillText(label, MARGIN, 75);
  if (ink) {
    ctx.fillStyle = '#4d5e55';
    ctx.textAlign = 'right';
    ctx.font = '500 20px system-ui, sans-serif';
    ctx.fillText('Mürekkep · ' + ink, canvas.width - MARGIN, 72);
    ctx.textAlign = 'left';
  }

  const size = renderer.getSize(new THREE.Vector2());
  try {
    renderer.setSize(WIDTH, HEIGHT, false);
    views.forEach((view, index) => {
      const shot = previewCamera(anchor, view, index === 0 ? extent : extent * 1.13);
      renderer.render(scene, shot);
      const x = MARGIN + index * (WIDTH + 12);
      const background = ctx.createLinearGradient(0, TOP, 0, TOP + HEIGHT);
      background.addColorStop(0, '#e9ece3');
      background.addColorStop(1, '#d9dfd0');
      ctx.fillStyle = background;
      ctx.fillRect(x, TOP, WIDTH, HEIGHT);
      ctx.drawImage(renderer.domElement, x, TOP, WIDTH, HEIGHT);
    });
  } finally {
    renderer.setSize(size.x, size.y, false);
    renderer.render(scene, camera);
  }

  ctx.fillStyle = '#4d5e55';
  ctx.font = '500 18px system-ui, sans-serif';
  ctx.fillText('Son konum ve ölçü, cilt üzerinde şablonla belirlenir.', MARGIN, TOP + HEIGHT + 39);
  return canvas;
}
