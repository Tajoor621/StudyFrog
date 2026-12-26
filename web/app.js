import {initCanvas} from './canvas.mjs';
import {initProjects} from './projects.mjs';
import {initExplorer} from './explorer.mjs';
import {initTheme} from './theme.mjs';

const $ = id => document.getElementById(id);
let installPrompt = null;
const views = ['studio', 'projects', 'science', 'learning', 'help'];
const titles = {
  studio: 'Study Frog — offline creative study workspace',
  projects: 'Saved projects — Study Frog',
  science: 'Science Explorer — Study Frog',
  learning: 'Media Learning | Study Frog',
  help: 'Help and tool guide — Study Frog'
};
const status = text => { $('status').textContent = text; };

const editor = initCanvas($, status);
const renderProjects = initProjects($, status, show, editor);

function show(id, options = {}) {
  const updateHash = options.hash !== false;
  const focus = options.focus !== false;
  document.querySelectorAll('.view').forEach(el => { el.hidden = el.id !== id; });
  document.querySelectorAll('#mainNav button').forEach(button => {
    if (button.dataset.view === id) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  if (id === 'projects') renderProjects();
  document.title = titles[id] || titles.studio;
  if (updateHash && location.hash !== `#${id}`) history.pushState({view: id}, '', `#${id}`);
  if (focus) document.querySelector(`#${id} h1`)?.focus();
}

document.querySelectorAll('#mainNav button').forEach(button => {
  button.onclick = () => show(button.dataset.view);
});
window.addEventListener('hashchange', () => {
  const id = location.hash.slice(1);
  show(views.includes(id) ? id : 'studio', {hash: false});
});
const opening = location.hash.slice(1);
if (views.includes(opening) && opening !== 'studio') show(opening, {hash: false, focus: false});

initExplorer($, status, show, editor);
initTheme($);

const help = [
  ['Video background remix', 'Import or generate a background on the canvas. Under Free local generation, open Video remix, choose a video, confirm editing permission, choose a Mobile, Laptop, or Desktop budget, and send it to your own computer. Person mode needs a trusted local PPHumanSeg ONNX model. Green screen needs no model. Original faces, performance, and the first audio track are retained. This web workflow processes on your computer. The native Android and iOS apps can also remix video offline on the phone. Inspect edges and audio sync before you share the result.'],
  ['Studio / prompt', 'Write the diagram or illustration you want. The prompt is saved with the project. This browser does not run a generative image model. A visual direction is added only when you generate on your own computer.'],
  ['Negative prompt', 'List unwanted elements. StudyForge SD and LTX jobs receive this text. The Ollama image bridge rejects negative conditioning because that bridge cannot apply it.'],
  ['Visual direction', 'Choose Prompt only to leave your wording unchanged, or choose a direction to append it when a computer job is sent. Read Prompt sent to computer before generating.'],
  ['Import photo', 'Choose a PNG, JPEG, or WebP file up to 12 MB. It is scaled to fit the private 960×540 canvas.'],
  ['Add label', 'Type a label. By default it is drawn at the center in blue with a white outline. Turn on placement at the last canvas click to use a point you marked with the None tool. Undo reverses the last canvas change.'],
  ['Canvas marks', 'Choose None, Pen, Line, Rectangle, Ellipse, or Eraser. Marks are drawn into the canvas and included in PNG export. The eraser paints white; it does not recover older pixels. Use Undo for that. The alignment grid is visual only and is not exported.'],
  ['Export PNG', 'Download the current canvas as a PNG of the pixels you see, not a description of them.'],
  ['Save / Projects', 'Save up to 12 projects in this browser. Search, rename, duplicate, open, or delete them. Download a JSON backup or import one made by this web edition. Storage can fill up; keep exported PNGs of work you need.'],
  ['Science Explorer', 'Open a body-organization or mitosis view from the bundled catalog. Read the description, follow OpenStax sources when you are online, send the view to the prompt, or place its schematic on the canvas. These drawings are simplified and not to scale. They are not medical advice. If the catalog file cannot be read, a short topic list remains.'],
  ['AI media generation', 'Optional image, video, refinement, and OCR tools run on your computer, not on GitHub Pages and not inside this browser. Install Ollama and a supported image model, or run the StudyForge engine, then start python3 web/local-engine/bridge.py and open http://127.0.0.1:8766/ on that computer. Use Check local engine, then Generate image. Configure STUDYFORGE_TOKEN on the computer for the StudyForge engine. Download original results to keep full resolution. The editor preview is 960×540. Missing models disable only the features that need them.'],
  ['Appearance', 'Theme follows the system, or you can choose light or dark. The choice is stored in this browser.'],
  ['Keyboard', 'Ctrl+Z or Command+Z undoes the last canvas change when focus is not in a text field, menu, or checkbox. Tab moves through controls. The main navigation and science paths are buttons.'],
  ['Install / offline', 'Use Install when the browser offers it. After the first successful load, the studio, science catalog, and icons are cached for offline use. Prompts sent to your computer, job history, and generated images or videos are not cached.']
];
for (const [title, body] of help) {
  const article = document.createElement('article');
  article.className = 'card';
  const heading = document.createElement('h2');
  heading.textContent = title;
  const paragraph = document.createElement('p');
  paragraph.textContent = body;
  article.append(heading, paragraph);
  $('helpContent').append(article);
}

window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  installPrompt = event;
  $('install').hidden = false;
});
$('install').onclick = async () => {
  if (!installPrompt) return;
  await installPrompt.prompt();
  installPrompt = null;
  $('install').hidden = true;
};
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
