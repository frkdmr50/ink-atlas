const opener = document.querySelector('#openAnatomy');
const dialog = document.querySelector('#anatomy');
const image = dialog.querySelector('img');
const video = dialog.querySelector('video');
const error = dialog.querySelector('#anatomyError');
const caption = dialog.querySelector('#anatomyCaption');
const models = dialog.querySelectorAll('[data-anatomy-model]');
const view = dialog.querySelector('#anatomyView');
const toggle = dialog.querySelector('#anatomyVideoToggle');
let model = 'female';
let showVideo = false;

function stopVideo() {
  if (!video.hasAttribute('src')) return;
  video.pause();
  video.removeAttribute('src');
  video.load();
}

function updatePreview() {
  for (const button of models) {
    button.setAttribute('aria-pressed', String(button.dataset.anatomyModel === model));
  }
  const modelName = model === 'female' ? 'Kadın' : 'Erkek';
  const source = 'anatomy/' + model + '-reference-';
  error.hidden = true;
  toggle.setAttribute('aria-pressed', String(showVideo));
  toggle.textContent = showVideo ? 'Görsellere dön' : '360° videoyu aç';
  view.disabled = showVideo;
  image.hidden = showVideo;
  video.hidden = !showVideo;

  if (showVideo) {
    caption.textContent = modelName + ' modeli · 360° video referansı';
    video.setAttribute('aria-label', caption.textContent);
    video.poster = source + 'front.webp';
    const videoSource = source + '360.mp4';
    if (video.getAttribute('src') !== videoSource) video.src = videoSource;
    return;
  }

  stopVideo();
  caption.textContent = modelName + ' modeli · ' + view.selectedOptions[0].textContent;
  image.alt = caption.textContent;
  const imageSource = source + view.value + '.webp';
  if (image.getAttribute('src') === imageSource && !image.complete) return;
  if (image.getAttribute('src') === imageSource && image.naturalWidth) return;
  image.src = imageSource;
}

function showImageError() {
  if (showVideo || !image.getAttribute('src')) return;
  image.hidden = true;
  error.textContent = 'Görsel yüklenemedi. Başka bir açı seçip tekrar dene.';
  error.hidden = false;
}

image.addEventListener('error', showImageError);
video.addEventListener('error', () => {
  if (!showVideo || !video.hasAttribute('src')) return;
  video.hidden = true;
  error.textContent = 'Video yüklenemedi. Görselleri incelemeye devam edebilirsin.';
  error.hidden = false;
});
dialog.addEventListener('close', stopVideo);

opener.addEventListener('click', () => {
  model = document.querySelector('[data-model].selected')?.dataset.model ?? 'female';
  showVideo = false;
  view.value = 'front';
  updatePreview();
  dialog.showModal();
});

for (const button of models) {
  button.addEventListener('click', () => {
    model = button.dataset.anatomyModel;
    updatePreview();
  });
}
view.addEventListener('change', updatePreview);
toggle.addEventListener('click', () => {
  showVideo = !showVideo;
  updatePreview();
  if (showVideo) video.play().catch(() => {});
});
