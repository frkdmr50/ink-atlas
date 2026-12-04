export function bindPlacement(canvas, options) {
  const pointers = new Map();
  let pair = null;
  let start = null;
  let dragging = false;
  let frame = 0;

  const point = event => ({x: event.clientX, y: event.clientY});
  const distance = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
  const angle = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
  const pairPoints = () => [...pointers.values()];
  function cancelFrame() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
  }

  function applyPair() {
    const [a, b] = pairPoints();
    const change = angle(a, b) - pair.angle;
    const degrees = Math.atan2(Math.sin(change), Math.cos(change)) * 180 / Math.PI;
    options.transform(pair.size * distance(a, b) / pair.distance, pair.rotation - degrees);
  }

  function beginPair() {
    const [a, b] = pairPoints();
    const current = options.getTransform();
    pair = {distance: Math.max(1, distance(a, b)), angle: angle(a, b), ...current};
  }

  canvas.addEventListener('pointerdown', event => {
    if (!options.isActive() || event.button !== 0 || pointers.size === 2) return;
    const p = point(event);
    pointers.set(event.pointerId, p);
    canvas.setPointerCapture(event.pointerId);
    if (pointers.size === 1) {
      options.onGestureStart?.();
      start = p;
      dragging = false;
      pair = null;
    } else {
      cancelFrame();
      beginPair();
    }
  });

  canvas.addEventListener('pointermove', event => {
    if (!options.isActive() || !pointers.has(event.pointerId)) return;
    const p = point(event);
    pointers.set(event.pointerId, p);
    if (pointers.size === 1 && !pair && !dragging && distance(start, p) >= 5) {
      dragging = true;
      options.onDragStart?.();
    }
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (!options.isActive()) return;
      if (pointers.size === 2 && pair) applyPair();
      else if (pointers.size === 1 && !pair && dragging) options.move(pointers.values().next().value, false);
    });
  });

  function end(event, apply) {
    if (!pointers.has(event.pointerId)) return;
    cancelFrame();
    if (apply && options.isActive()) {
      const p = point(event);
      pointers.set(event.pointerId, p);
      if (pointers.size === 2 && pair) applyPair();
      else if (!pair) options.move(p, !dragging);
    }
    pointers.delete(event.pointerId);
    if (!pointers.size) {
      if (dragging) options.onDragEnd?.();
      options.onGestureEnd?.();
      pair = null;
      start = null;
    }
  }

  canvas.addEventListener('pointerup', event => end(event, true));
  canvas.addEventListener('pointercancel', event => end(event, false));
  canvas.addEventListener('lostpointercapture', event => end(event, false));
}
