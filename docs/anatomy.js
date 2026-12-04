const opener = document.querySelector('#openAnatomy');
const dialog = document.querySelector('#anatomy');
const image = dialog.querySelector('img');
const error = dialog.querySelector('#anatomyError');
const caption = dialog.querySelector('#anatomyCaption');
const models = dialog.querySelectorAll('[data-anatomy-model]');
const angles = dialog.querySelectorAll('[data-angle]');
const angleNames = {front: 'ön', quarter: 'çapraz', back: 'arka'};
let model;
let angle;

function updatePreview() {
  for (const button of models) {
    button.setAttribute('aria-pressed', String(button.dataset.anatomyModel === model));
  }
  for (const button of angles) {
    button.setAttribute('aria-pressed', String(button.dataset.angle === angle));
  }
  const modelName = model === 'female' ? 'Kadın' : 'Erkek';
  caption.textContent = `${modelName} modeli · ${angleNames[angle]} görünüm`;
  image.alt = caption.textContent;

  const source = `anatomy/${model}-${angle}.webp`;
  if (source !== image.getAttribute('src') || !error.hidden) {
    error.hidden = true;
    image.hidden = false;
    image.src = source;
  }
}

image.addEventListener('error', () => {
  image.hidden = true;
  error.hidden = false;
});

opener.addEventListener('click', () => {
  model = document.querySelector('[data-model].selected')?.dataset.model ?? 'female';
  angle = 'front';
  updatePreview();
  dialog.showModal();
});

for (const button of models) {
  button.addEventListener('click', () => {
    model = button.dataset.anatomyModel;
    updatePreview();
  });
}
for (const button of angles) {
  button.addEventListener('click', () => {
    angle = button.dataset.angle;
    updatePreview();
  });
}
