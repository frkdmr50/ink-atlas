import * as THREE from 'three';

export const SKIN = 0;
const MATERIAL_COUNT = 5;
const HEADER_SIZE = (MATERIAL_COUNT + 1) * Uint32Array.BYTES_PER_ELEMENT;

export function readBody(buffer) {
  const header = new DataView(buffer, 0, HEADER_SIZE);
  const vertexCount = header.getUint32(0, true);
  const counts = Array.from({length: MATERIAL_COUNT}, (_, i) => header.getUint32(4 * (i + 1), true));
  const indexOffset = HEADER_SIZE + vertexCount * 6 * Float32Array.BYTES_PER_ELEMENT;
  const indexCount = counts.reduce((sum, count) => sum + count, 0);
  if (vertexCount === 0 || counts[SKIN] === 0 || indexOffset + indexCount * 2 !== buffer.byteLength) {
    throw new Error('Invalid anatomy mesh');
  }

  const vertices = new THREE.InterleavedBuffer(new Float32Array(buffer, HEADER_SIZE, vertexCount * 6), 6);
  const positions = new THREE.InterleavedBufferAttribute(vertices, 3, 0);
  const normals = new THREE.InterleavedBufferAttribute(vertices, 3, 3);
  const indices = new Uint16Array(buffer, indexOffset, indexCount);
  const body = new THREE.BufferGeometry();
  body.setAttribute('position', positions);
  body.setAttribute('normal', normals);
  body.setIndex(new THREE.BufferAttribute(indices, 1));
  let start = 0;
  for (const [material, count] of counts.entries()) {
    if (count) body.addGroup(start, count, material);
    start += count;
  }

  // Decals use only skin triangles, so the projection cannot print on clothing, hair or eyes.
  const skin = new THREE.BufferGeometry();
  skin.setAttribute('position', positions);
  skin.setAttribute('normal', normals);
  skin.setIndex(new THREE.BufferAttribute(indices.subarray(0, counts[SKIN]), 1));
  return {body, skin};
}

async function getAsset(filename) {
  const response = await fetch(new URL('models/' + filename + (filename === 'regions.json' ? '?v=6' : '?v=3'), import.meta.url));
  if (!response.ok) throw new Error('Anatomy asset unavailable: ' + filename);
  return response;
}

export async function loadBodies() {
  const [female, male, regions] = await Promise.all([
    getAsset('female.bin').then(response => response.arrayBuffer()).then(readBody),
    getAsset('male.bin').then(response => response.arrayBuffer()).then(readBody),
    getAsset('regions.json').then(response => response.json()),
  ]);
  return {female, male, regions};
}
