import {analyzeTattooPhoto, extractTattooPixels, tattooBounds} from './tattoo-extraction.js?v=19';

export function createPhotoTattooPicker(applyArtwork) {
  const dialog = document.querySelector('#tattooPhoto');
  const photo = dialog.querySelector('#tattooPhotoSource');
  const preview = dialog.querySelector('#tattooPhotoPreview');
  const cleanup = dialog.querySelector('#tattooPhotoCleanup');
  const status = dialog.querySelector('#tattooPhotoStatus');
  const apply = dialog.querySelector('#applyTattooPhoto');
  const eraser = dialog.querySelector('#tattooPhotoErase');
  const undoErase = dialog.querySelector('#tattooPhotoUndoErase');
  const sourceContext = photo.getContext('2d');
  const previewContext = preview.getContext('2d');
  const cropCanvas = document.createElement('canvas');
  const cropContext = cropCanvas.getContext('2d', {willReadFrequently: true});
  const shapeButtons = [...dialog.querySelectorAll('[data-photo-shape]')];
  let source, filename, region, start, path, pointerId, crop, analysis, extracted, frame = 0;
  let worker, workerCrop, workerUnavailable = false, revision = 0, result, visibleBounds, cropDirty = false;
  let strokes = [], activeStroke = null, erasePointer, erasing = false;
  let shape = 'rectangle';

  function setShape(next) {
    shape = next;
    for (const button of shapeButtons) {
      button.setAttribute('aria-pressed', String(button.dataset.photoShape === shape));
    }
  }

  for (const button of shapeButtons) button.onclick = () => setShape(button.dataset.photoShape);

  function trace(context, points, map = point => point) {
    const first = map(points[0]);
    context.moveTo(first.x, first.y);
    for (const point of points.slice(1)) {
      const at = map(point);
      context.lineTo(at.x, at.y);
    }
    context.closePath();
  }

  function fullRegion() {
    return {x: 0, y: 0, width: photo.width, height: photo.height};
  }

  function drawPhoto(selection = region) {
    sourceContext.drawImage(source, 0, 0, photo.width, photo.height);
    const {x, y, width, height, points} = selection;
    sourceContext.fillStyle = '#1728209c';
    sourceContext.beginPath();
    sourceContext.rect(0, 0, photo.width, photo.height);
    if (points) trace(sourceContext, points);
    else sourceContext.rect(x, y, width, height);
    sourceContext.fill('evenodd');

    sourceContext.strokeStyle = '#fff';
    sourceContext.lineWidth = Math.max(2, photo.width / 240);
    if (points) {
      sourceContext.beginPath();
      trace(sourceContext, points);
      sourceContext.stroke();
    } else {
      sourceContext.strokeRect(x, y, width, height);
    }
  }

  function updateCrop() {
    const scale = source.naturalWidth / photo.width;
    const originalWidth = Math.max(1, region.width * scale);
    const originalHeight = Math.max(1, region.height * source.naturalHeight / photo.height);
    const quality = Math.min(1, 960 / Math.max(originalWidth, originalHeight));
    cropCanvas.width = Math.max(1, Math.round(originalWidth * quality));
    cropCanvas.height = Math.max(1, Math.round(originalHeight * quality));
    cropContext.save();
    if (region.points) {
      cropContext.beginPath();
      trace(cropContext, region.points, point => ({
        x: (point.x - region.x) / region.width * cropCanvas.width,
        y: (point.y - region.y) / region.height * cropCanvas.height,
      }));
      cropContext.clip('evenodd');
    }
    cropContext.drawImage(source, region.x * scale, region.y * source.naturalHeight / photo.height,
      originalWidth, originalHeight, 0, 0, cropCanvas.width, cropCanvas.height);
    cropContext.restore();
    crop = cropContext.getImageData(0, 0, cropCanvas.width, cropCanvas.height);
    analysis = null;
  }

  function setEraser(active) {
    erasing = active;
    eraser.setAttribute('aria-pressed', String(erasing));
    preview.classList.toggle('is-erasing', erasing);
  }

  function paintStroke(context, stroke, map = point => point, scale = 1) {
    const first = map(stroke.points[0]);
    context.save();
    context.globalCompositeOperation = 'destination-out';
    context.lineWidth = stroke.radius * 2 * scale;
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.beginPath();
    context.moveTo(first.x, first.y);
    if (stroke.points.length === 1) context.lineTo(first.x + .01, first.y);
    for (const point of stroke.points.slice(1)) {
      const mapped = map(point);
      context.lineTo(mapped.x, mapped.y);
    }
    context.stroke();
    context.restore();
  }

  function drawResult() {
    let bounds = result.bounds;
    if (bounds) {
      cropContext.putImageData(new ImageData(result.pixels, crop.width, crop.height), 0, 0);
      if (strokes.length) {
        for (const stroke of strokes) paintStroke(cropContext, stroke);
        bounds = tattooBounds(cropContext.getImageData(0, 0, crop.width, crop.height).data, crop.width, crop.height);
      }
    }

    visibleBounds = bounds;
    apply.disabled = !bounds;
    eraser.disabled = !bounds;
    undoErase.disabled = !strokes.length;
    status.textContent = bounds ? '' : 'Dövme belirginleşmedi. Seçimi düzelt, temizliği azalt veya silmeyi geri al.';
    if (!bounds) {
      previewContext.clearRect(0, 0, preview.width, preview.height);
      extracted = null;
      if (erasing) setEraser(false);
      return;
    }

    const {left, right, top, bottom} = bounds;
    if (!extracted) extracted = document.createElement('canvas');
    extracted.width = right - left + 1;
    extracted.height = bottom - top + 1;
    extracted.getContext('2d').drawImage(cropCanvas, left, top, extracted.width, extracted.height,
      0, 0, extracted.width, extracted.height);
    const scale = Math.min(1, 540 / Math.max(extracted.width, extracted.height));
    preview.width = Math.max(1, Math.round(extracted.width * scale));
    preview.height = Math.max(1, Math.round(extracted.height * scale));
    previewContext.drawImage(extracted, 0, 0, preview.width, preview.height);
  }

  function extractLocally() {
    analysis ??= analyzeTattooPhoto(crop);
    result = extractTattooPixels(crop, analysis, Number(cleanup.value), Boolean(region.points));
    drawResult();
  }

  function fallBack() {
    worker?.terminate();
    worker = workerCrop = null;
    workerUnavailable = true;
    if (dialog.open && crop && !frame && !cropDirty) extractLocally();
  }

  function scheduleExtraction(refreshCrop) {
    if (frame) cancelAnimationFrame(frame);
    const id = ++revision;
    apply.disabled = true;
    eraser.disabled = true;
    undoErase.disabled = true;
    activeStroke = null;
    erasePointer = undefined;
    if (refreshCrop) {
      cropDirty = true;
      status.textContent = "Dövme ayıklanıyor…";
      strokes = [];
      setEraser(false);
    }
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (cropDirty) {
        updateCrop();
        cropDirty = false;
      }
      if (!workerUnavailable && !worker && typeof Worker === 'function') {
        try {
          worker = new Worker(new URL('./tattoo-photo-worker.js?v=19', import.meta.url), {type: 'module'});
          worker.onmessage = ({data}) => {
            if (!dialog.open || data.id !== revision) return;
            if (data.error) {
              fallBack();
              return;
            }
            result = data;
            drawResult();
          };
          worker.onerror = event => {
            event.preventDefault();
            fallBack();
          };
        } catch {
          workerUnavailable = true;
        }
      }
      if (!worker) {
        extractLocally();
        return;
      }
      try {
        worker.postMessage({
          id, source: workerCrop === crop ? null : crop,
          cleanup: Number(cleanup.value), freehand: Boolean(region.points),
        });
        workerCrop = crop;
      } catch {
        fallBack();
      }
    });
  }

  function erasePoint(event) {
    const rect = preview.getBoundingClientRect();
    const width = visibleBounds.right - visibleBounds.left + 1;
    const height = visibleBounds.bottom - visibleBounds.top + 1;
    return {
      x: visibleBounds.left + (event.clientX - rect.left) * width / rect.width,
      y: visibleBounds.top + (event.clientY - rect.top) * height / rect.height,
      radius: Math.max(2, 12 * width / rect.width),
    };
  }

  function previewStroke(points) {
    const scaleX = preview.width / extracted.width, scaleY = preview.height / extracted.height;
    paintStroke(previewContext, {points, radius: activeStroke.radius}, point => ({
      x: (point.x - visibleBounds.left) * scaleX,
      y: (point.y - visibleBounds.top) * scaleY,
    }), scaleX);
  }

  eraser.onclick = () => setEraser(!erasing);
  undoErase.onclick = () => {
    if (!result || !strokes.length) return;
    strokes.pop();
    drawResult();
  };
  preview.addEventListener('pointerdown', event => {
    if (!erasing || eraser.disabled || !visibleBounds || erasePointer !== undefined || event.button !== 0) return;
    const point = erasePoint(event);
    activeStroke = {points: [point], radius: point.radius};
    erasePointer = event.pointerId;
    apply.disabled = true;
    undoErase.disabled = true;
    preview.setPointerCapture(erasePointer);
    previewStroke([point]);
  });
  preview.addEventListener('pointermove', event => {
    if (event.pointerId !== erasePointer) return;
    const point = erasePoint(event);
    const previous = activeStroke.points.at(-1);
    if (Math.hypot(point.x - previous.x, point.y - previous.y) < 1) return;
    activeStroke.points.push(point);
    previewStroke([previous, point]);
  });
  function endErase(event, commit) {
    if (event.pointerId !== erasePointer) return;
    if (commit) {
      const point = erasePoint(event);
      const previous = activeStroke.points.at(-1);
      if (Math.hypot(point.x - previous.x, point.y - previous.y) >= 1) {
        activeStroke.points.push(point);
      }
      strokes.push(activeStroke);
    }
    erasePointer = undefined;
    activeStroke = null;
    drawResult();
  }
  preview.addEventListener('pointerup', event => endErase(event, true));
  preview.addEventListener('pointercancel', event => endErase(event, false));
  preview.addEventListener('lostpointercapture', event => endErase(event, false));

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

  function freehandRegion(points) {
    let left = photo.width, right = 0, top = photo.height, bottom = 0;
    for (const point of points) {
      left = Math.min(left, point.x);
      right = Math.max(right, point.x);
      top = Math.min(top, point.y);
      bottom = Math.max(bottom, point.y);
    }
    return {x: left, y: top, width: right - left, height: bottom - top, points};
  }

  photo.addEventListener('pointerdown', event => {
    if (pointerId !== undefined || event.button !== 0) return;
    pointerId = event.pointerId;
    start = position(event);
    path = shape === 'freehand' ? [start] : null;
    photo.setPointerCapture(pointerId);
  });
  photo.addEventListener('pointermove', event => {
    if (event.pointerId !== pointerId) return;
    const end = position(event);
    if (path) {
      const previous = path.at(-1);
      if (Math.hypot(end.x - previous.x, end.y - previous.y) < 2) return;
      path.push(end);
      drawPhoto(freehandRegion(path));
    } else {
      drawPhoto(dragRegion(end));
    }
  });
  photo.addEventListener('pointerup', event => {
    if (event.pointerId !== pointerId) return;
    const end = position(event);
    if (path) path.push(end);
    const selection = path ? freehandRegion(path) : dragRegion(end);
    pointerId = undefined;
    path = null;
    if (selection.width >= 6 && selection.height >= 6 && (!selection.points || selection.points.length >= 4)) {
      region = selection;
      scheduleExtraction(true);
    }
    drawPhoto();
  });
  for (const type of ['pointercancel', 'lostpointercapture']) {
    photo.addEventListener(type, event => {
      if (event.pointerId !== pointerId) return;
      pointerId = undefined;
      path = null;
      drawPhoto();
    });
  }

  photo.addEventListener('keydown', event => {
    const movement = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]};
    const offset = movement[event.key];
    const sizeChange = event.key === '+' || event.key === '=' ? 1 : event.key === '-' ? -1 : 0;
    if (!offset && !sizeChange) return;
    event.preventDefault();
    if (region.points) region = {x: region.x, y: region.y, width: region.width, height: region.height};
    setShape('rectangle');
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
    revision++;
    cropDirty = false;
    worker?.terminate();
    worker = workerCrop = result = visibleBounds = null;
    source = extracted = crop = analysis = null;
    activeStroke = null;
    erasePointer = undefined;
    strokes = [];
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
    setShape('rectangle');
    cleanup.value = '36';
    status.textContent = '';
    previewContext.clearRect(0, 0, preview.width, preview.height);
    drawPhoto();
    if (!dialog.open) dialog.showModal();
    scheduleExtraction(true);
  };
}
