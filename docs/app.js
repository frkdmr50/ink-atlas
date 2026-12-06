import {createPhotoTattooPicker} from './tattoo-photo.js?v=18';
import {addAnatomyLighting, createSkinMaterial} from './anatomy-light.js';
import {buildArtistPreview} from './artist-preview.js?v=11';
import { beginMobilePlacement, endMobilePlacement } from './mobile-editor.js?v=9';
import * as THREE from 'three';
import {OrbitControls} from './vendor/OrbitControls.js?v=4';
import {DecalGeometry} from './vendor/DecalGeometry.js';
import {loadBodies, SKIN} from './body-mesh.js?v=16';
import {bindPlacement} from './placement.js?v=8';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const state={model:'female',region:'arm',side:'left',design:'botanical',size:100,width:100,rotation:0,opacity:90,ink:'original',strongLines:false,tone:'#dac3ad',mode:'orbit'};
let scene,camera,renderer,controls,body,decal,texture,anchor,rawImage=null,toastTimer;
const viewport=$('#viewport');
let sceneFrame = 0;

function requestSceneRender() {
  if (sceneFrame) return;
  sceneFrame = requestAnimationFrame(() => {
    sceneFrame = 0;
    if (!body) return;
    controls.update();
    renderer.render(scene, camera);
    if (controls.autoRotate) requestSceneRender();
  });
}
let anatomy, bodyMaterials, tattooSurface;
function toast(msg){$('#toast').textContent=msg;$('#toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),3500)}
function sampleArt(name){const c=document.createElement('canvas');c.width=c.height=1024;const ctx=c.getContext('2d');ctx.strokeStyle='#18231d';ctx.fillStyle='#18231d';ctx.lineWidth=7;ctx.lineCap='round';ctx.lineJoin='round';
 if(name==='botanical'){ctx.beginPath();ctx.moveTo(470,900);ctx.bezierCurveTo(610,680,360,420,560,120);ctx.stroke();for(let i=0;i<8;i++){const y=230+i*75,x=485+25*Math.sin(i),s=i%2?-1:1;ctx.beginPath();ctx.moveTo(x,y+60);ctx.bezierCurveTo(x+s*160,y+35,x+s*175,y-80,x+s*100,y-70);ctx.bezierCurveTo(x+s*35,y-30,x+s*30,y+30,x,y+60);ctx.stroke();ctx.beginPath();ctx.moveTo(x,y+60);ctx.lineTo(x+s*105,y-45);ctx.stroke();}ctx.lineWidth=3;ctx.beginPath();ctx.arc(510,470,310,0,Math.PI*2);ctx.stroke();}
 if(name==='orbit'){ctx.lineWidth=4;for(let i=0;i<3;i++){ctx.save();ctx.translate(512,512);ctx.rotate(i*Math.PI/3);ctx.beginPath();ctx.ellipse(0,0,290,120,0,0,Math.PI*2);ctx.stroke();ctx.restore();}ctx.beginPath();ctx.arc(512,512,60,0,Math.PI*2);ctx.fill();for(const y of [140,884]){ctx.beginPath();ctx.moveTo(512,y-45);ctx.lineTo(535,y);ctx.lineTo(512,y+45);ctx.lineTo(489,y);ctx.closePath();ctx.stroke();}ctx.setLineDash([5,16]);ctx.beginPath();ctx.arc(512,512,340,0,Math.PI*2);ctx.stroke();}
 if(name==='serpent'){for(let i=0;i<6;i++){ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(330+i*35,150);ctx.bezierCurveTo(850+i*10,330,150+i*20,600,580+i*17,870);ctx.stroke();}ctx.lineWidth=3;for(let i=0;i<7;i++){ctx.beginPath();ctx.arc(240+i*85,500,7,0,Math.PI*2);ctx.fill();}}
 return c;
}
const inkNames = {original: 'Orijinal', deeper: 'Koyu ton', black: 'Siyah'};

function prepareInk(pixels, removeWhite, ink) {
  for (let i = 0; i < pixels.length; i += 4) {
    if (!pixels[i + 3]) continue;
    const paper = Math.min(pixels[i], pixels[i + 1], pixels[i + 2]);
    if (removeWhite && paper > 215) {
      pixels[i + 3] *= (255 - paper) / 40;
    }
    if (ink === 'original') continue;

    // Use the lightest areas as paper and change the ink progressively toward the stroke.
    const strength = Math.min(1, (255 - paper) / 65);
    for (let channel = i; channel < i + 3; channel++) {
      const original = pixels[channel];
      const color = ink === 'black' ? 23 : original * .49;
      pixels[channel] = original + (color - original) * strength;
    }
  }
}

function strengthenLines(source) {
  const canvas = document.createElement('canvas');
  canvas.width = source.width;
  canvas.height = source.height;
  const context = canvas.getContext('2d');
  const offset = Math.max(1, Math.round(Math.max(source.width, source.height) / 520));
  for (const [x, y] of [[-offset, 0], [offset, 0], [0, -offset], [0, offset]]) {
    context.drawImage(source, x, y);
  }
  context.drawImage(source, 0, 0);
  return canvas;
}

function useArt(source) {
  const canvas = document.createElement('canvas');
  const width = source.naturalWidth || source.width;
  const height = source.naturalHeight || source.height;
  const longest = Math.max(width, height);
  const dimension = Math.min(1536, longest);
  canvas.width = Math.max(1, Math.round(dimension * width / longest));
  canvas.height = Math.max(1, Math.round(dimension * height / longest));
  const context = canvas.getContext('2d');
  context.drawImage(source, 0, 0, canvas.width, canvas.height);

  const removeWhite = $('#removeWhite').checked;
  if (removeWhite || state.ink !== 'original') {
    const image = context.getImageData(0, 0, canvas.width, canvas.height);
    prepareInk(image.data, removeWhite, state.ink);
    context.putImageData(image, 0, 0);
  }

  const inkCanvas = state.strongLines && removeWhite ? strengthenLines(canvas) : canvas;
  if (texture) texture.dispose();
  texture = new THREE.CanvasTexture(inkCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy();

  const preview = $('#artPreview').getContext('2d');
  preview.clearRect(0, 0, 400, 400);
  const scale = 340 / Math.max(canvas.width, canvas.height);
  const previewWidth = canvas.width * scale;
  const previewHeight = canvas.height * scale;
  preview.drawImage(inkCanvas, (400 - previewWidth) / 2, (400 - previewHeight) / 2, previewWidth, previewHeight);
  updateDecal();
}
function clearDecal() {
  if (!decal) return;
  scene.remove(decal);
  decal.geometry.dispose();
  decal.material.dispose();
  decal = null;
}
function updateDecal(){if(!anchor||!texture)return;clearDecal();const n=anchor.normal;const helper=new THREE.Object3D();helper.position.copy(anchor.point);helper.lookAt(anchor.point.clone().add(n));helper.rotateZ(THREE.MathUtils.degToRad(state.rotation));const w=.31*state.size/100,ratio=texture.image.height/texture.image.width;const g=new DecalGeometry(tattooSurface,anchor.point,helper.rotation,new THREE.Vector3(w*state.width/100,w*ratio,.16));
 // Exclude inward-facing surfaces from projection to avoid ink leaking through thin limbs.
 const p=g.attributes.position,ns=g.attributes.normal,uv=g.attributes.uv,pp=[],nn=[],uu=[];
 for(let i=0;i<p.count;i+=3){const dot=(ns.getX(i)+ns.getX(i+1)+ns.getX(i+2))*n.x+(ns.getY(i)+ns.getY(i+1)+ns.getY(i+2))*n.y+(ns.getZ(i)+ns.getZ(i+1)+ns.getZ(i+2))*n.z;if(dot<=.35)continue;for(let j=0;j<3;j++){const k=i+j;pp.push(p.getX(k),p.getY(k),p.getZ(k));nn.push(ns.getX(k),ns.getY(k),ns.getZ(k));uu.push(uv.getX(k),uv.getY(k));}}
 g.dispose();const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(pp,3));geo.setAttribute('normal',new THREE.Float32BufferAttribute(nn,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(uu,2));const mat=new THREE.MeshStandardMaterial({map:texture,transparent:true,opacity:state.opacity/100,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-4,roughness:1,metalness:0});decal=new THREE.Mesh(geo,mat);decal.receiveShadow = true;decal.renderOrder=2;scene.add(decal);requestSceneRender();
}
const ray = new THREE.Raycaster();
const fullViewTarget = new THREE.Vector3(0, 1.8, 0);

function moveCamera(position, target) {
  controls.autoRotate = false;
  $('#auto').setAttribute('aria-pressed', 'false');
  // Finish any residual drag before applying an exact camera pose.
  controls.enableDamping = false;
  controls.update();
  camera.position.copy(position);
  controls.target.copy(target);
  controls.update();
  controls.enableDamping = true;
  requestSceneRender();
}

function showFullView(x, y, z) {
  moveCamera(new THREE.Vector3(x, y, z), fullViewTarget);
}

function focusTattoo() {
  if (!anchor || !texture) return;
  setMode('orbit');
  const width = .31 * state.size / 100;
  const height = width * texture.image.height / texture.image.width;
  const longestSide = Math.min(1.2, Math.hypot(width * state.width / 100, height));
  const visibleWidth = Math.min(1, camera.aspect);
  const halfAngle = THREE.MathUtils.degToRad(camera.fov / 2);
  const distance = THREE.MathUtils.clamp(
    longestSide * .68 / (Math.tan(halfAngle) * visibleWidth), .86, 2.1
  );
  const position = anchor.point.clone().addScaledVector(anchor.normal, distance);
  moveCamera(position, anchor.point);
}
const regionNames = {"shoulder":"Omuz","upper":"Üst kol","arm":"Ön kol","wrist":"El bileği","chest":"Üst göğüs","ribs":"Kaburga yanı","back":"Sırt","lowerBack":"Bel","thigh":"Üst bacak","calf":"Baldır","ankle":"Ayak bileği"};

const sidedRegions = new Set(['shoulder', 'upper', 'arm', 'wrist', 'ribs', 'thigh', 'calf', 'ankle']);
const sideNames = {left: 'Sol', right: 'Sağ'};

function applyPlacement(hit, region) {
  anchor = {point: hit.point.clone(), normal: (hit.normal || hit.face.normal).clone().normalize()};
  showSelectedRegion(region);
  updateDecal();
}

function showSelectedRegion(region) {
  state.region = region;
  $$('[data-region]').forEach(button => button.classList.toggle('selected', button.dataset.region === region));
  const hasSide = sidedRegions.has(region);
  const label = regionNames[region] ?? 'Özel yerleşim';
  const sideGroup = $('#regionSide');
  if (!hasSide && sideGroup.contains(document.activeElement)) {
    const nextFocus = $('[data-region].selected') || $('#placeMode');
    nextFocus.focus({preventScroll: true});
  }
  sideGroup.hidden = !hasSide;
  $$('[data-side]').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.side === state.side));
  });
  $('#regionLabel').textContent = hasSide
    ? sideNames[state.side] + ' ' + label.toLocaleLowerCase('tr')
    : label;
}

function showRegionView(region) {
  const fromBack = region === 'back' || region === 'lowerBack';
  const oblique = region === 'ribs' || region === 'ankle';
  const sign = sidedRegions.has(region) && state.side === 'right' ? -1 : 1;
  showFullView(fromBack ? -.45 : sign * (oblique ? 2.35 : .45), 2.2,
    fromBack ? -5.3 : oblique ? 4.75 : 5.3);
}

function setRegion(region, move = true, side = state.side) {
  const target = new THREE.Vector3(...anatomy.regions[state.model][region]);
  // In the front view, positive X is the model's anatomical left.
  if (sidedRegions.has(region) && side === 'right') target.x *= -1;
  const fromBack = region === 'back' || region === 'lowerBack';
  const direction = new THREE.Vector3(0, 0, fromBack ? 1 : -1);
  ray.set(target.clone().addScaledVector(direction, -2), direction);
  const [hit] = ray.intersectObject(body);
  if (hit?.face.materialIndex !== SKIN) return false;

  state.side = side;
  applyPlacement(hit, region);
  if (move) showRegionView(region);
  return true;
}

function setModel(name) {
  if (body && name === state.model) return;
  const region = state.region === 'custom' ? 'arm' : state.region;
  state.model = name;
  if (body) scene.remove(body);
  clearDecal();
  anchor = null;
  const {body: geometry, skin} = anatomy[name];
  body = new THREE.Mesh(geometry, bodyMaterials);
  tattooSurface = new THREE.Mesh(skin, bodyMaterials[SKIN]);
  body.castShadow = true;
  body.receiveShadow = true;
  scene.add(body);
  body.updateMatrixWorld(true);
  renderer.shadowMap.needsUpdate = true;
  requestSceneRender();

  $$('[data-model]').forEach(button => button.classList.toggle('selected', button.dataset.model === name));
  $('#modelLabel').textContent = name === 'female' ? 'KADIN' : 'ERKEK';
  if (!setRegion(region, false)) setRegion('arm', false);
  if (controls.getDistance() < 3) focusTattoo();
}

function setMode(mode){state.mode=mode;controls.enabled=mode==='orbit';$('#orbitMode').classList.toggle('selected',mode==='orbit');$('#placeMode').classList.toggle('selected',mode==='place');$('#orbitMode').setAttribute('aria-pressed',String(mode==='orbit'));$('#placeMode').setAttribute('aria-pressed',String(mode==='place'));$('#hint').textContent=mode==='place'?'Taşı: dokun veya sürükle · İki parmak: boyut ve açı':'Sürükle: döndür · İmleç veya iki parmakla noktaya yakınlaş';viewport.style.cursor=mode==='place'?'crosshair':'grab';if(mode==='place'){controls.autoRotate=false;$('#auto').setAttribute('aria-pressed','false');}}
function save(blob,name){const u=URL.createObjectURL(blob);const a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),10000)}
async function init(){try{scene=new THREE.Scene();renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.shadowMap.enabled=true;renderer.shadowMap.autoUpdate=false;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.setClearColor(0,0);renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=.98;viewport.appendChild(renderer.domElement);camera=new THREE.PerspectiveCamera(38,1,.05,50);camera.position.set(.45,2.15,5.6);controls=new OrbitControls(camera,renderer.domElement);controls.target.set(0,1.8,0);controls.enableDamping=true;controls.enablePan=false;controls.minDistance=.7;controls.zoomToCursor=true;controls.maxDistance=8;controls.maxPolarAngle=Math.PI*.88;controls.autoRotateSpeed=.8;addAnatomyLighting(scene);const floor=new THREE.Mesh(new THREE.CircleGeometry(1.25,80),new THREE.MeshStandardMaterial({color:'#d1d8c5',roughness:1,transparent:true,opacity:.65}));floor.rotation.x=-Math.PI/2;floor.position.y=.16;floor.receiveShadow=true;scene.add(floor);const ring=new THREE.Mesh(new THREE.RingGeometry(.95,.956,100),new THREE.MeshBasicMaterial({color:'#aab59d',transparent:true,opacity:.7,side:THREE.DoubleSide}));ring.rotation.x=-Math.PI/2;ring.position.y=.165;scene.add(ring);
 controls.addEventListener('change', requestSceneRender);
 renderer.domElement.addEventListener('webglcontextrestored', () => {
   renderer.shadowMap.needsUpdate = true;
   requestSceneRender();
 });
 new ResizeObserver(() => {
   const w = viewport.clientWidth, h = viewport.clientHeight;
   if (!w || !h) return;
   renderer.setSize(w, h);
   camera.aspect = w / h;
   camera.updateProjectionMatrix();
   requestSceneRender();
 }).observe(viewport);
 anatomy = await loadBodies();
 bodyMaterials = [
   createSkinMaterial(state.tone),
   new THREE.MeshStandardMaterial({color: '#424441', roughness: .92}),
   new THREE.MeshStandardMaterial({color: '#382b24', roughness: .72}),
   new THREE.MeshStandardMaterial({color: '#c8b8a7', roughness: .55}),
   new THREE.MeshStandardMaterial({color: '#42372e', roughness: .45}),
 ];
 setModel('female');
 useArt(sampleArt('botanical'));
 setMode('orbit');
 $('#loading').style.display = 'none';
 requestSceneRender();
 $$('[data-tone]').forEach(b=>b.onclick=()=>{state.tone=b.dataset.tone;bodyMaterials[SKIN].color.set(state.tone);requestSceneRender();$$('[data-tone]').forEach(x=>x.classList.toggle('selected',x===b))});
 $$('[data-design]').forEach(b=>b.onclick=()=>{rawImage=null;state.design=b.dataset.design;$('#upload').value='';$$('[data-design]').forEach(x=>x.classList.toggle('selected',x===b));useArt(sampleArt(state.design));$('#fileInfo').textContent='Özgün demo çizimi · '+b.textContent.replace(/[❧◎〰]/g,'').trim();$('#artLabel').textContent=b.textContent.replace(/[❧◎〰]/g,'').trim().toLocaleUpperCase('tr')+' / DEMO';});
 const transformFields = ['size', 'width', 'rotation'];
 const editFields = [...transformFields, 'opacity'];
 function setEditValue(key, value) {
   const slider = $('#' + key);
   const rounded = Math.round(value);
   state[key] = THREE.MathUtils.clamp(rounded, Number(slider.min), Number(slider.max));
   slider.value = state[key];
   $('#' + key + 'Value').textContent = state[key] + (key === 'rotation' ? '°' : '%');
 }

 const undoButton = $('#undoEdit');
 const redoButton = $('#redoEdit');
 const undoStack = [];
 const redoStack = [];
 let gestureActive = false;

 function capturePlacement() {
   return {
     region: state.region,
     side: state.side,
     anchor,
     values: transformFields.map(key => state[key]),
   };
 }

 let currentPlacement = capturePlacement();

 function syncHistoryButtons() {
   undoButton.disabled = gestureActive || !undoStack.length;
   redoButton.disabled = gestureActive || !redoStack.length;
 }

 function commitPlacement() {
   if (gestureActive) return;
   const next = capturePlacement();
   const previous = currentPlacement;
   if (next.region === previous.region && next.side === previous.side
       && next.values.every((value, index) => value === previous.values[index])
       && (next.anchor === previous.anchor || (next.anchor && previous.anchor
           && next.anchor.point.distanceToSquared(previous.anchor.point) < 1e-12
           && next.anchor.normal.distanceToSquared(previous.anchor.normal) < 1e-12))) return;

   undoStack.push(previous);
   if (undoStack.length > 50) undoStack.shift();
   redoStack.length = 0;
   currentPlacement = next;
   syncHistoryButtons();
 }

 function restorePlacement(from, to) {
   if (gestureActive) return;
   commitPlacement();
   if (!from.length) return;
   const previous = currentPlacement;
   to.push(previous);
   currentPlacement = from.pop();
   anchor = currentPlacement.anchor;
   state.side = currentPlacement.side;
   showSelectedRegion(currentPlacement.region);
   transformFields.forEach((key, index) => setEditValue(key, currentPlacement.values[index]));
   updateDecal();
   if (previous.region === currentPlacement.region && previous.side !== currentPlacement.side) {
     showRegionView(currentPlacement.region);
   }
   syncHistoryButtons();
 }

 undoButton.onclick = () => restorePlacement(undoStack, redoStack);
 redoButton.onclick = () => restorePlacement(redoStack, undoStack);

 $$('[data-model]').forEach(button => {
   button.onclick = () => {
     if (button.dataset.model === state.model || gestureActive) return;
     setModel(button.dataset.model);
     undoStack.length = redoStack.length = 0;
     currentPlacement = capturePlacement();
     syncHistoryButtons();
   };
 });
 $$('[data-region]').forEach(button => {
   button.onclick = () => {
     if (gestureActive) return;
     commitPlacement();
     if (setRegion(button.dataset.region)) commitPlacement();
   };
 });

 $$('[data-side]').forEach(button => {
   button.onclick = () => {
     const side = button.dataset.side;
     if (gestureActive || !sidedRegions.has(state.region) || side === state.side) return;
     commitPlacement();
     if (setRegion(state.region, true, side)) commitPlacement();
   };
 });

 for (const key of editFields) {
   $('#' + key).oninput = event => {
     setEditValue(key, Number(event.target.value));
     updateDecal();
   };
   if (transformFields.includes(key)) {
     $('#' + key).addEventListener('change', commitPlacement);
     $('#' + key).addEventListener('pointercancel', commitPlacement);
   }
 }
 $('#orbitMode').onclick = () => setMode('orbit');
 $('#placeMode').onclick = () => setMode('place');

 bindPlacement(renderer.domElement, {
   isActive: () => state.mode === 'place',
   onGestureStart: () => {
     commitPlacement();
     gestureActive = true;
     syncHistoryButtons();
   },
   onGestureEnd: () => {
     gestureActive = false;
     commitPlacement();
     syncHistoryButtons();
   },
   onDragStart: beginMobilePlacement,
   onDragEnd: endMobilePlacement,
   getTransform: () => ({size: state.size, rotation: state.rotation}),
   move: (point, notify) => {
     const bounds = renderer.domElement.getBoundingClientRect();
     ray.setFromCamera(new THREE.Vector2(
       (point.x - bounds.left) / bounds.width * 2 - 1,
       -(point.y - bounds.top) / bounds.height * 2 + 1
     ), camera);
     const [hit] = ray.intersectObject(body);
     if (hit?.face.materialIndex !== SKIN) {
       if (notify) toast('Dövmeyi yerleştirmek için açık ten bölgesine dokun.');
       return;
     }
     applyPlacement(hit, 'custom');
   },
   transform: (size, rotation) => {
     const angle = THREE.MathUtils.euclideanModulo(rotation + 180, 360) - 180;
     const previousSize = state.size;
     const previousAngle = state.rotation;
     setEditValue('size', size);
     setEditValue('rotation', angle);
     if (state.size !== previousSize || state.rotation !== previousAngle) updateDecal();
   },
 });
 $('#front').onclick = () => showFullView(0, 2, 5.6);
 $('#back').onclick = () => showFullView(0, 2, -5.6);
 $('#resetView').onclick = () => showFullView(.45, 2.15, 5.6);
 $('#focusTattoo').onclick = focusTattoo;
 $('#auto').onclick = () => {
   setMode('orbit');
   controls.autoRotate = !controls.autoRotate;
   requestSceneRender();
   $('#auto').setAttribute('aria-pressed', String(controls.autoRotate));
 };
 const pickPhotoTattoo = createPhotoTattooPicker((artwork, name, extracted) => {
   rawImage = artwork;
   state.design = name;
   useArt(artwork);
   $$('[data-design]').forEach(button => button.classList.remove('selected'));
   $('#fileInfo').textContent = name + (extracted ? ' · Dövme ayıklandı' : '');
   $('#artLabel').textContent = 'SENİN TASARIMIN';
   toast(extracted ? 'Ayıklanan dövme modele yerleştirildi.' : 'Tasarım modele yerleştirildi.');
 });
 let uploadRevision = 0;
 $('#upload').onchange = event => {
   const input = event.target;
   const file = input.files[0];
   input.value = '';
   if (!file) return;
   const revision = ++uploadRevision;
   if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
     toast('PNG, JPG veya WebP seç.');
     return;
   }
   if (file.size > 10 * 1024 * 1024) {
     toast('En fazla 10 MB boyutunda bir görsel seç.');
     return;
   }
   const url = URL.createObjectURL(file);
   const image = new Image();
   image.onload = () => {
     URL.revokeObjectURL(url);
     if (revision === uploadRevision) pickPhotoTattoo(image, file.name);
   };
   image.onerror = () => {
     URL.revokeObjectURL(url);
     if (revision === uploadRevision) toast('Görsel okunamadı. Başka bir dosya dene.');
   };
   image.src = url;
 };
 const refreshInk = () => useArt(rawImage || sampleArt(state.design));
 $('#removeWhite').onchange = () => {
   $('#strongLines').disabled = !$('#removeWhite').checked;
   refreshInk();
 };
 $('#strongLines').onchange = event => {
   state.strongLines = event.target.checked;
   refreshInk();
 };
 $('#inkStyle').addEventListener('change', event => {
   if (event.target.name !== 'ink') return;
   state.ink = event.target.value;
   refreshInk();
 });
 $('#export').onclick = () => {
   if (!anchor || !decal?.geometry.attributes.position.count) {
     toast('Görseli indirmek için dövmeyi görünür bir cilt bölgesine yerleştir.');
     return;
   }
   try {
     const preview = buildArtistPreview({
       renderer, scene, camera, body, anchor, decal, artwork: texture.image, region: state.region,
       label: $('#regionLabel').textContent,
       ink: state.ink === 'original' ? null : inkNames[state.ink],
     });
     preview.toBlob(blob => {
       if (blob) save(blob, 'ink-atlas-dovme-yerlesimi.png');
       else toast('Görsel kaydedilemedi.');
     }, 'image/png');
   } catch (error) {
     console.error(error);
     toast('Görsel kaydedilemedi.');
   }
 };
 $('#brief').onclick=()=>{const note=`INK ATLAS — TASARIM ÖN GÖRÜŞME NOTU\n\nModel: ${state.model==='female'?'Kadın':'Erkek'} (temsili yetişkin mankeni)\nTasarım: ${state.design}\nBölge: ${$('#regionLabel').textContent}\nGöreli boyut: %${state.size} (santimetre değildir)\nEk genişlik: %${state.width}\nAçı: ${state.rotation}°\nMürekkep rengi: ${inkNames[state.ink]}\nİnce çizgileri güçlendir: ${state.strongLines && $('#removeWhite').checked ? 'Açık' : 'Kapalı'}\nMürekkep yoğunluğu: %${state.opacity}\n\nBu bir fikir önizlemesidir. Gerçek ölçü, yerleşim ve uygulanabilirlik sanatçıyla belirlenir.\nBu prototip herhangi bir stüdyoya mesaj veya randevu göndermez.\n`;save(new Blob([note],{type:'text/plain;charset=utf-8'}),'ink-atlas-tasarim-notu.txt')};
 $('#help').onclick=()=>$('#guide').showModal();$('#closeHelp').onclick=()=>$('#guide').close();
 window.inkAtlasQA={getState:()=>({...state}),getMetrics:()=>({bodyVertices:body.geometry.attributes.position.count,decalVertices:decal?.geometry.attributes.position.count,anchor:anchor?.point.toArray(),normal:anchor?.normal.toArray(),model:state.model,webgl:renderer.capabilities.isWebGL2}),setModel,setRegion};
 }catch(err){console.error(err);$('#loading').textContent='3D önizleme açılamadı. WebGL destekleyen güncel bir tarayıcıyla tekrar dene.';}}
init();
