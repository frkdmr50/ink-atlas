import * as THREE from 'three';

export function addAnatomyLighting(scene) {
  scene.add(new THREE.HemisphereLight(0xfff4e6, 0x9e9287, 1.18));

  const key = new THREE.DirectionalLight(0xffefe0, 2.35);
  key.position.set(-3.2, 5.2, 3.6);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -2.1;
  key.shadow.camera.right = 2.1;
  key.shadow.camera.top = 3.1;
  key.shadow.camera.bottom = -2.1;
  key.shadow.camera.far = 15;
  key.shadow.bias = -.00025;
  key.shadow.normalBias = .018;
  key.target.position.set(0, 1.65, 0);

  const fill = new THREE.DirectionalLight(0xe9f1ff, .82);
  fill.position.set(3.2, 2.6, 2.6);
  const rim = new THREE.DirectionalLight(0xffecd9, 1.66);
  rim.position.set(1.5, 3.7, -4);
  const rearFill = new THREE.DirectionalLight(0xe8edff, .52);
  rearFill.position.set(-3, 2.8, -3);
  scene.add(key, key.target, fill, rim, rearFill);
}

export function createSkinMaterial(tone) {
  const material = new THREE.MeshPhysicalMaterial({
    color: tone,
    roughness: .67,
    specularIntensity: .32,
    sheen: .14,
    sheenColor: new THREE.Color('#be8d78'),
    sheenRoughness: .84,
  });
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float anatomyShade;
        varying float vAnatomyShade;
        varying vec3 vSkinPosition;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vAnatomyShade = anatomyShade;
        vSkinPosition = position;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying float vAnatomyShade;
        varying vec3 vSkinPosition;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float toneVariation = sin(dot(vSkinPosition, vec3(13.0, 31.0, 24.0)))
                            * sin(dot(vSkinPosition, vec3(27.0, -16.0, 12.0)));
        float fineVariation = sin(dot(vSkinPosition, vec3(121.0, 94.0, -157.0)))
                            * sin(dot(vSkinPosition, vec3(164.0, -133.0, 111.0)));
        diffuseColor.rgb *= 1.0 - vAnatomyShade * 0.15 + toneVariation * 0.023 + fineVariation * 0.010;
        diffuseColor.rgb *= vec3(1.0 + vAnatomyShade * 0.043, 1.0, 1.0 - vAnatomyShade * 0.017);`);
  };
  return material;
}
