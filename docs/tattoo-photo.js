import {analyzeTattooPhoto, extractTattooPixels} from './tattoo-extraction.js';

export function createPhotoTattooPicker(applyArtwork) {
  const dialog = document.querySelector('#tattooPhoto');
  const photo = dialog.querySelector('#tattooPhotoSource');
  const preview = dialog.querySelector('#tattooPhotoPreview');
  const cleanup = dialog.querySelector('#tattooPhotoCleanup');
  const status = dialog.querySelector('#tattooPhotoStatus');
  const apply = dialog.querySelector('#applyTattooPhoto');
  const sourceContext = photo.getContext('2d');
  const previewContext = preview.getContext('2d');
  const cropCanvas = document.createElement('canvas');
  const cropContext = cropCanvas.getContext('2d', {willReadFrequently: true});
  let source, filename, region, start, pointerId, crop, analysis, extracted, frame = 0;

  function fullRegion() {
    return {x: 0, y: 0, width: photo.width, height: photo.height};
  }

  function drawPhoto(selection = region) {
    sourceContext.drawImage(source, 0, 0, photo.width, photo.height);
    const {x, y, width, height} = selection;
    sourceContext.fillStyle = '#1728209c';
    sourceContext.fillRect(0, 0, photo.width, y);
    sourceContext.fillRect(0, y + height, photo.width, photo.height - y - height);
    sourceContext.fillRect(0, y, x, height);
    sourceContext.fillRect(x + width, y, photo.width - x - width, height);
    sourceContext.strokeStyle = '#fff';
    sourceContext.lineWidth = Math.max(2, photo.width / 240);
    sourceContext.strokeRect(x, y, width, height);
  }

  function updateCrop() {
    const scale = source.naturalWidth / photo.width;
    const originalWidth = Math.max(1, region.width * scale);
    const originalHeight = Math.max(1, region.height * source.naturalHeight / photo.height);
    const quality = Math.min(1, 960 / Math.max(originalWidth, originalHeight));
    cropCanvas.width = Math.max(1, Math.round(originalWidth * quality));
    cropCanvas.height = Math.max(1, Math.round(originalHeight * quality));
    cropContext.drawImage(source, region.x * scale, region.y * source.naturalHeight / photo.height,
      originalWidth, originalHeight, 0, 0, cropCanvas.width, cropCanvas.height);
    crop = cropContext.getImageData(0, 0, cropCanvas.width, cropCanvas.height);
    analysis = analyzeTattooPhoto(crop);
  }

  function renderExtraction() {
    frame = 0;
    const {pixels, bounds} = extractTattooPixels(crop, analysis, Number(cleanup.value));
    apply.disabled = !bounds;
    status.textContent = bounds ? '' : 'Dövme belirginleşmedi. Alanı daralt veya cilt temizliğini azalt.';
    if (!bounds) {
      previewContext.clearRect(0, 0, preview.width, preview.height);
      extracted = null;
      return;
    }

    const {left, right, top, bottom} = bounds;
    cropContext.putImageData(new ImageData(pixels, crop.width, crop.height), 0, 0);
    extracted = document.createElement('canvas');
    extracted.width = right - left + 1;
    extracted.height = bottom - top + 1;
    extracted.getContext('2d').drawImage(cropCanvas, left, top, extracted.width, extracted.height,
      0, 0, extracted.width, extracted.height);
    const scale = Math.min(1, 540 / Math.max(extracted.width, extracted.height));
    preview.width = Math.max(1, Math.round(extracted.width * scale));
    preview.height = Math.max(1, Math.round(extracted.height * scale));
    previewContext.drawImage(extracted, 0, 0, preview.width, preview.height);
  }

  function scheduleExtraction(refreshCrop) {
    if (frame) cancelAnimationFrame(frame);
    apply.disabled = true;
    if (refreshCrop) updateCrop();
    frame = requestAnimationFrame(renderExtraction);
  }

  function position(event) {
    const rect = photo.getBoundingClientRect();
    return {
      x: Math.min(photo.width, Math.max(0, (event.clientX - rect.left) * photo.width / rect.width)),
      y: Math.min(photo.height, Math.max(0, (event.clientY - rect.top) * photo.height / rect.height)),
    };
  }

  function dragRegion(end) {
    return {
      x: Math.min(start.x, end.x), y: Math.min(start.y, end.y),
      width: Math.abs(end.x - start.x), height: Math.abs(end.y - start.y),
    };
  }

  photo.addEventListener('pointerdown', event => {
    if (pointerId !== undefined || event.button !== 0) return;
    pointerId = event.pointerId;
    start = position(event);
    photo.setPointerCapture(pointerId);
  });
  photo.addEventListener('pointermove', event => {
    if (event.pointerId === pointerId) drawPhoto(dragRegion(position(event)));
  });
  photo.addEventListener('pointerup', event => {
    if (event.pointerId !== pointerId) return;
    const selection = dragRegion(position(event));
    pointerId = undefined;
    if (selection.width >= 6 && selection.height >= 6) {
      region = selection;
      scheduleExtraction(true);
    }
    drawPhoto();
  });
  for (const type of ['pointercancel', 'lostpointercapture']) {
    photo.addEventListener(type, event => {
      if (event.pointerId !== pointerId) return;
      pointerId = undefined;
      drawPhoto();
    });
  }

  photo.addEventListener('keydown', event => {
    const movement = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]};
    const offset = movement[event.key];
    const sizeChange = event.key === '+' || event.key === '=' ? 1 : event.key === '-' ? -1 : 0;
    if (!offset && !sizeChange) return;
    event.preventDefault();
    const step = Math.max(6, Math.round(Math.min(photo.width, photo.height) / 24));
    if (offset) {
      region.x = Math.min(photo.width - region.width, Math.max(0, region.x + offset[0] * step));
      region.y = Math.min(photo.height - region.height, Math.max(0, region.y + offset[1] * step));
    } else {
      const width = Math.min(photo.width, Math.max(Math.min(photo.width, 8), region.width + sizeChange * step * 2));
      const height = Math.min(photo.height, Math.max(Math.min(photo.height, 8), region.height + sizeChange * step * 2));
      region.x = Math.min(photo.width - width, Math.max(0, region.x + (region.width - width) / 2));
      region.y = Math.min(photo.height - height, Math.max(0, region.y + (region.height - height) / 2));
      region.width = width;
      region.height = height;
    }
    drawPhoto();
    scheduleExtraction(true);
  });

  dialog.querySelector('#resetTattooCrop').onclick = () => {
    region = fullRegion();
    drawPhoto();
    scheduleExtraction(true);
  };
  cleanup.addEventListener('input', () => scheduleExtraction(false));
  dialog.querySelector('#useOriginalTattoo').onclick = () => {
    applyArtwork(source, filename, false);
    dialog.close();
  };
  apply.onclick = () => {
    if (!extracted || apply.disabled) return;
    applyArtwork(extracted, filename, true);
    dialog.close();
  };
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    source = extracted = crop = analysis = null;
    pointerId = undefined;
    cropCanvas.width = photo.width = preview.width = 1;
  });

  return (image, name) => {
    source = image;
    filename = name;
    const ratio = Math.min(1, 760 / source.naturalWidth, 520 / source.naturalHeight);
    photo.width = Math.max(1, Math.round(source.naturalWidth * ratio));
    photo.height = Math.max(1, Math.round(source.naturalHeight * ratio));
    region = fullRegion();
    cleanup.value = '36';
    status.textContent = '';
    previewContext.clearRect(0, 0, preview.width, preview.height);
    drawPhoto();
    if (!dialog.open) dialog.showModal();
    scheduleExtraction(true);
  };
}
