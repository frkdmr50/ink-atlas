import {analyzeTattooPhoto, extractTattooPixels} from './tattoo-extraction.js?v=19';

let crop, analysis;

self.addEventListener('message', event => {
  const {id, source, cleanup, freehand} = event.data;
  try {
    if (source) {
      crop = source;
      analysis = analyzeTattooPhoto(crop);
    }
    const result = extractTattooPixels(crop, analysis, cleanup, freehand);
    self.postMessage({id, ...result}, [result.pixels.buffer]);
  } catch {
    self.postMessage({id, error: true});
  }
});
