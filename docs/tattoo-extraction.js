const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const brightness = (r, g, b) => .2126 * r + .7152 * g + .0722 * b;

function percentile(histogram, count, fraction) {
  let remaining = count * fraction;
  for (let level = 0; level < 255; level++) {
    remaining -= histogram[level];
    if (remaining <= 0 && histogram[level]) return level;
  }
  return 255;
}

export function analyzeTattooPhoto({data, width, height}) {
  const perimeter = new Uint32Array(256);
  let count = 0, red = 0, green = 0, blue = 0;
  const border = Math.max(2, Math.round(Math.min(width, height) * .08));
  function nearEdge(x, y) {
    if (x < border || x >= width - border || y < border || y >= height - border) return true;
    return data[((y - border) * width + x) * 4 + 3] < 192
      || data[((y + border) * width + x) * 4 + 3] < 192
      || data[(y * width + x - border) * 4 + 3] < 192
      || data[(y * width + x + border) * 4 + 3] < 192;
  }

  for (let y = 0; y < height; y += 3) {
    for (let x = 0; x < width; x += 3) {
      if (!nearEdge(x, y)) continue;
      const i = (y * width + x) * 4;
      if (data[i + 3] < 192) continue;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      perimeter[Math.round(brightness(r, g, b))]++;
      count++;
    }
  }

  const reference = count ? percentile(perimeter, count, .72) : 245;
  let skinCount = 0;
  for (let y = 0; y < height; y += 3) {
    for (let x = 0; x < width; x += 3) {
      if (!nearEdge(x, y)) continue;
      const i = (y * width + x) * 4;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      if (data[i + 3] < 192 || Math.abs(brightness(r, g, b) - reference) > 19) continue;
      red += r;
      green += g;
      blue += b;
      skinCount++;
    }
  }
  const skin = skinCount ? [red / skinCount, green / skinCount, blue / skinCount] : [245, 245, 245];
  const skinLight = brightness(...skin);
  const step = Math.max(8, Math.ceil(Math.max(width, height) / 15));
  const columns = Math.ceil(width / step) + 1, rows = Math.ceil(height / step) + 1;
  const illumination = new Float32Array(columns * rows);
  const histogram = new Uint32Array(256);

  // A local upper percentile follows soft skin shadows and skips darker ink strokes.
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      histogram.fill(0);
      let samples = 0;
      const y0 = Math.max(0, row * step - 2 * step), y1 = Math.min(height, row * step + 2 * step);
      const x0 = Math.max(0, column * step - 2 * step), x1 = Math.min(width, column * step + 2 * step);
      for (let y = y0; y < y1; y += 4) {
        for (let x = x0; x < x1; x += 4) {
          const i = (y * width + x) * 4;
          if (data[i + 3] < 192) continue;
          histogram[Math.round(brightness(data[i], data[i + 1], data[i + 2]))]++;
          samples++;
        }
      }
      illumination[row * columns + column] = samples
        ? Math.max(reference * .69, percentile(histogram, samples, .79))
        : reference;
    }
  }
  return {step, columns, illumination, skin, skinLight};
}

function discardBackgroundComponents(pixels, width, height, freehand) {
  const visited = new Uint8Array(width * height);
  const queue = new Int32Array(visited.length);
  const minimum = Math.max(3, Math.round(visited.length * .000015));

  function visit(index, tail) {
    if (visited[index] || pixels[index * 4 + 3] < 12) return tail;
    visited[index] = 1;
    queue[tail] = index;
    return tail + 1;
  }

  for (let start = 0; start < visited.length; start++) {
    let tail = visit(start, 0);
    let top = 0, bottom = 0, left = 0, right = 0;
    for (let head = 0; head < tail; head++) {
      const i = queue[head], x = i % width, y = Math.floor(i / width);
      if (x === 0) left++;
      if (x === width - 1) right++;
      if (y === 0) top++;
      if (y === height - 1) bottom++;
      if (x > 0) tail = visit(i - 1, tail);
      if (x < width - 1) tail = visit(i + 1, tail);
      if (y > 0) tail = visit(i - width, tail);
      if (y < height - 1) tail = visit(i + width, tail);
    }
    // Only discard regions that substantially span an edge and a perpendicular edge.
    // A tattoo that simply touches the selection boundary should remain intact.
    const spansCorner = Math.max(left, right) > height * .24 && Math.max(top, bottom) > width * .24;
    const runsAlongEdge = (Math.max(left, right) > height * .6 && top && bottom)
      || (Math.max(top, bottom) > width * .6 && left && right);
    if (tail < minimum || (!freehand && (spansCorner || runsAlongEdge))) {
      for (let j = 0; j < tail; j++) pixels[queue[j] * 4 + 3] = 0;
    }
  }
}

export function extractTattooPixels({data, width, height}, analysis, cleanup, freehand = false) {
  const {step, columns, illumination, skin, skinLight} = analysis;
  const pixels = new Uint8ClampedArray(data.length);
  const threshold = .045 + cleanup / 100 * .22;
  for (let y = 0; y < height; y++) {
    const row = Math.floor(y / step), fy = y / step - row;
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (!data[i + 3]) continue;
      const column = Math.floor(x / step), fx = x / step - column;
      const j = row * columns + column;
      const upper = illumination[j] + fx * (illumination[j + 1] - illumination[j]);
      const lower = illumination[j + columns] + fx * (illumination[j + columns + 1] - illumination[j + columns]);
      const background = upper + fy * (lower - upper);
      const r = data[i], g = data[i + 1], b = data[i + 2];
      const light = brightness(r, g, b);
      const darkInk = Math.max(0, (background - light) / Math.max(55, background));
      const localSkinScale = light / Math.max(1, skinLight);
      const pigment = Math.hypot(
        (r - g) - (skin[0] - skin[1]) * localSkinScale,
        (b - g) - (skin[2] - skin[1]) * localSkinScale,
      ) / Math.max(105, background);
      const signal = Math.max(darkInk, pigment * .85);
      const t = clamp((signal - threshold) / .36, 0, 1);
      const opacity = t * (2 - t);
      if (opacity * data[i + 3] < 12) continue;

      const skinScale = background / Math.max(1, skinLight);
      const coverage = Math.max(.35, opacity);
      for (let c = 0; c < 3; c++) {
        const backdrop = skin[c] * skinScale;
        pixels[i + c] = (data[i + c] - backdrop * (1 - coverage)) / coverage;
      }
      pixels[i + 3] = opacity * data[i + 3];
    }
  }
  discardBackgroundComponents(pixels, width, height, freehand);

  return {pixels, bounds: tattooBounds(pixels, width, height)};
}

export function tattooBounds(pixels, width, height) {

  let left = width, right = -1, top = height, bottom = -1;
  for (let y = 0, i = 3; y < height; y++) {
    for (let x = 0; x < width; x++, i += 4) {
      if (!pixels[i]) continue;
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
  }
  if (right < left) return null;
  const padding = Math.max(3, Math.round(Math.max(right - left, bottom - top) * .04));
  return {
    left: Math.max(0, left - padding), top: Math.max(0, top - padding),
    right: Math.min(width - 1, right + padding), bottom: Math.min(height - 1, bottom + padding),
  };
}
