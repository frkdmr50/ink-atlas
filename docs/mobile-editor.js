const mobile = matchMedia('(max-width: 620px)');
const editor = document.querySelector('.mobile-editor');
const studio = editor.closest('.studio');
const content = editor.querySelector('.mobile-edit-content');
const sections = [
  ['region', ['#regionSide', '.regions']],
  ['size', ['label[for="size"]', '#size', 'label[for="width"]', '#width',
    'label[for="rotation"]', '#rotation']],
  ['ink', ['#inkStyle', 'label[for="opacity"]', '#opacity']],
].map(([key, selectors]) => ({
  button: editor.querySelector(`[aria-controls="mobile-${key}"]`),
  panel: document.getElementById('mobile-' + key),
  controls: selectors.map(selector => {
    const control = document.querySelector(selector);
    const element = control.closest('.range-label') || control;
    const origin = document.createComment('Desktop editor control');
    element.before(origin);
    return {element, origin};
  }),
}));

function selectSection(selected) {
  const active = document.activeElement;
  for (const {button, panel} of sections) {
    if (button !== selected && panel.contains(active)) (selected || button).focus();
    button.setAttribute('aria-expanded', String(button === selected));
    panel.hidden = button !== selected;
  }
  editor.classList.toggle('is-expanded', Boolean(selected));
  content.scrollTop = 0;
}

function collapseMobileEditor() {
  if (mobile.matches && editor.classList.contains('is-expanded')) selectSection(null);
}

export function beginMobilePlacement() {
  if (!mobile.matches || !editor.classList.contains('is-expanded')) return;
  studio.classList.add('is-placing');
  collapseMobileEditor();
}

export function endMobilePlacement() {
  studio.classList.remove('is-placing');
}

function syncLayout() {
  if (!mobile.matches) {
    endMobilePlacement();
    selectSection(null);
  }
  for (const {panel, controls} of sections) {
    for (const {element, origin} of controls) {
      if (mobile.matches) panel.append(element);
      else origin.after(element);
    }
  }
}

for (const {button} of sections) {
  button.addEventListener('click', () => {
    selectSection(button.getAttribute('aria-expanded') === 'true' ? null : button);
  });
}
editor.addEventListener('keydown', event => {
  if (event.key === 'Escape') collapseMobileEditor();
});
mobile.addEventListener('change', syncLayout);
syncLayout();
