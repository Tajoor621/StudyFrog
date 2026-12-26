import {read, message, update, prepend, checkCapacity} from './storage.mjs';

export function initProjects($, status, show, {canvas, restore}) {
  const styles = ['', 'Scientific diagram', 'Realistic', 'Sketch', 'Minimal'];
  function changeProjects(change, success) {
    try {
      change();
      renderProjects();
      status(success);
    } catch (error) { status(message(error)); }
  }

  function renderProjects() {
    const root = $('projectList');
    root.replaceChildren();
    const query = ($('projectSearch')?.value || '').trim().toLowerCase();
    let saved;
    try { saved = read(); } catch { root.textContent = 'Cannot read saved projects.'; return; }
    const projects = saved.filter(project => !query || `${project.title} ${project.prompt || ''}`.toLowerCase().includes(query));
    if (!saved.length) {
      root.textContent = 'No saved projects yet.';
      return;
    }
    if (!projects.length) {
      root.textContent = 'No projects match that search.';
      return;
    }
    for (const project of projects) {
      const card = document.createElement('article');
      card.className = 'card';
      const title = document.createElement('h2');
      title.textContent = project.title;
      const meta = document.createElement('p');
      meta.textContent = project.style ? `Visual direction: ${project.style}` : 'Prompt only';
      const load = document.createElement('button');
      load.type = 'button';
      load.textContent = 'Open';
      load.setAttribute('aria-label', `Open ${project.title}`);
      load.onclick = () => {
        const img = new Image();
        img.onload = () => {
          restore(img);
          $('prompt').value = project.prompt || '';
          $('negative').value = project.negative || '';
          $('style').value = styles.includes(project.style) ? project.style : '';
          window.dispatchEvent(new Event('studyforge-prompt-changed'));
          show('studio');
          status('Project loaded.');
        };
        img.src = project.image;
      };
      const rename = document.createElement('button');
      rename.type = 'button';
      rename.textContent = 'Rename';
      rename.setAttribute('aria-label', `Rename ${project.title}`);
      rename.onclick = () => {
        const titleText = prompt('Rename project?', project.title)?.trim();
        if (!titleText) return;
        changeProjects(() => update(items => items.map(item => item.id === project.id ? {...item, title: titleText.slice(0, 80)} : item)), 'Project renamed.');
      };
      const duplicate = document.createElement('button');
      duplicate.type = 'button';
      duplicate.textContent = 'Duplicate';
      duplicate.setAttribute('aria-label', `Duplicate ${project.title}`);
      duplicate.onclick = () => {
        changeProjects(() => prepend([{...project, id: Date.now(), title: `${project.title} copy`.slice(0, 80)}]), 'Project duplicated.');
      };
      const del = document.createElement('button');
      del.type = 'button';
      del.textContent = 'Delete';
      del.setAttribute('aria-label', `Delete ${project.title}`);
      del.onclick = () => {
        if (!confirm('Delete this local project?')) return;
        changeProjects(() => update(items => items.filter(item => item.id !== project.id)), 'Project deleted.');
      };
      const actions = document.createElement('div');
      actions.className = 'actions';
      actions.append(load, rename, duplicate, del);
      card.append(title, meta, actions);
      root.append(card);
    }
  }

  $('projectSearch').addEventListener('input', renderProjects);

  $('save').onclick = () => {
    try { checkCapacity(1); } catch (error) { return status(message(error)); }
    const title = prompt('Project name?', 'Untitled study')?.trim();
    if (!title) return;
    changeProjects(() => prepend([{
        id: Date.now(),
        title: title.slice(0, 80),
        prompt: $('prompt').value,
        negative: $('negative').value,
        style: $('style').value,
        image: canvas.toDataURL('image/png')
      }]), 'Saved locally.');
  };

  function download(filename, href) {
    const anchor = document.createElement('a');
    anchor.href = href;
    anchor.download = filename;
    anchor.click();
  }

  $('exportProjects').onclick = () => {
    let projects;
    try { projects = read(); } catch { return status('Cannot read saved projects.'); }
    if (!projects.length) return status('No saved projects to export.');
    const url = URL.createObjectURL(new Blob([JSON.stringify(projects)], {type: 'application/json'}));
    download('study-frog-projects.json', url);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status('Project backup downloaded.');
  };

  function validProject(project) {
    return project && typeof project.title === 'string' && project.title.trim()
      && typeof project.image === 'string' && project.image.startsWith('data:image/png;base64,')
      && project.image.length < 2_500_000;
  }

  $('importProjects').addEventListener('change', async event => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > 8_000_000) return status('Backup file is too large.');
    try {
      const data = JSON.parse(await file.text());
      if (!Array.isArray(data)) throw new Error('invalid');
      const incoming = data.filter(validProject).map(project => ({
        id: Number.isFinite(project.id) ? project.id : Date.now() + Math.floor(Math.random() * 1000),
        title: String(project.title).trim().slice(0, 80),
        prompt: String(project.prompt || '').slice(0, 4000),
        negative: String(project.negative || '').slice(0, 2000),
        style: styles.includes(project.style) ? project.style : '',
        image: project.image
      }));
      if (!incoming.length) return status('No PNG projects found in that backup.');
      try { checkCapacity(incoming.length); } catch (error) { return status(message(error)); }
      if (!confirm(`Import ${incoming.length} project(s)? No saved projects will be removed.`)) return;
      changeProjects(() => prepend(incoming), 'Backup imported.');
    } catch {
      status('That file is not a Study Frog project backup.');
    }
  });

  return renderProjects;
}
