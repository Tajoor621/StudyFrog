import {generationPrompt, paintDiagram, studyPath, validateCatalog} from './science.mjs';

export function initExplorer($, status, show, {isDirty, drawPhoto}) {
  const scienceKey = 'studyfrog.science.v1';
  const pathNames = {'human-body': 'Body organization', prophase: 'Mitosis sequence'};
  let catalog = null;
  let selectedScience = 'human-body';
  let showLabels = true;
  try { selectedScience = sessionStorage.getItem(scienceKey) || selectedScience; } catch { /* private mode */ }

  function rememberScience(id) {
    selectedScience = id;
    try { sessionStorage.setItem(scienceKey, id); } catch { /* ignore quota */ }
  }

  function button(label, click, aria) {
    const element = document.createElement('button');
    element.type = 'button';
    element.textContent = label;
    if (aria) element.setAttribute('aria-label', aria);
    element.onclick = click;
    return element;
  }

  function renderBasicScience() {
    $('scienceDetail').hidden = true;
    $('sciencePaths').replaceChildren();
    $('scienceList').replaceChildren();
    const topics = [
      ['Cell structure', 'Cells contain membranes, cytoplasm and genetic material.'],
      ['Mitosis', 'Mitosis divides replicated chromosomes between daughter nuclei.'],
      ['Human body systems', 'Organs cooperate in circulatory, respiratory, nervous and other systems.'],
      ['Bacteria', 'Bacteria are prokaryotic organisms with diverse shapes and functions.'],
      ['Fungi', 'Fungi include yeasts and filamentous species with varied life cycles.']
    ];
    const note = document.createElement('p');
    note.textContent = 'The full offline catalog did not load. These short summaries remain available.';
    $('scienceList').append(note);
    for (const [title, desc] of topics) {
      const card = document.createElement('article');
      card.className = 'card';
      const heading = document.createElement('h2');
      heading.textContent = title;
      const paragraph = document.createElement('p');
      paragraph.textContent = desc;
      const use = button('Use in studio', () => {
        $('prompt').value = `Educational ${($('style').value || 'illustration').toLowerCase()} of ${title}. ${desc} Include accurate, clearly separated labels.`;
        window.dispatchEvent(new Event('studyforge-prompt-changed'));
        show('studio', {focus: false});
        $('prompt').focus();
        status('Topic transferred to prompt editor.');
      });
      card.append(heading, paragraph, use);
      $('scienceList').append(card);
    }
  }

  function studyPrompt(id) {
    const extra = ($('scienceNotes')?.value || '').trim().slice(0, 500);
    let text = generationPrompt(catalog, id);
    if (extra) text += ` Additional instructions: ${extra}`;
    return text;
  }

  function applyStudyPrompt(id) {
    const text = studyPrompt(id);
    if (text.length > 1900) {
      status('Shorten additional instructions so the prompt stays within 2000 characters.');
      return false;
    }
    $('prompt').value = text;
    window.dispatchEvent(new Event('studyforge-prompt-changed'));
    return true;
  }

  function paintScience(node) {
    const preview = $('scienceCanvas');
    if (!preview) return;
    preview.width = 1200;
    preview.height = 900;
    paintDiagram(preview.getContext('2d'), node, showLabels);
  }

  function openDiagram(node) {
    if (isDirty() && !confirm('Replace the canvas with this schematic? Undo restores the previous canvas.')) return;
    if (!applyStudyPrompt(node.id)) return;
    const diagram = document.createElement('canvas');
    diagram.width = 1200;
    diagram.height = 900;
    paintDiagram(diagram.getContext('2d'), node, showLabels);
    drawPhoto(diagram);
    show('studio', {focus: false});
    status('Schematic opened on the canvas. It is a simplified teaching diagram, not a medical image.');
  }

  function renderScience(focusHeading) {
    const byId = new Map(catalog.nodes.map(node => [node.id, node]));
    if (!byId.has(selectedScience)) selectedScience = catalog.roots[0];
    const node = byId.get(selectedScience);
    const root = catalog.roots.find(id => studyPathIncludes(id, node.id)) || catalog.roots[0];
    $('scienceDetail').hidden = false;
    $('sciencePaths').replaceChildren();
    for (const id of catalog.roots) {
      const pathButton = button(pathNames[id] || byId.get(id).title, () => {
        rememberScience(id);
        renderScience(true);
      });
      pathButton.setAttribute('aria-pressed', id === root ? 'true' : 'false');
      $('sciencePaths').append(pathButton);
    }
    $('scienceList').replaceChildren();
    for (const item of nodesInPath(root, byId)) {
      const card = document.createElement('article');
      card.className = 'card';
      const select = button(item.title, () => {
        rememberScience(item.id);
        renderScience(true);
      }, `${item.title}, ${item.level}`);
      select.className = 'text-button';
      select.setAttribute('aria-pressed', item.id === node.id ? 'true' : 'false');
      const level = document.createElement('p');
      level.textContent = `${item.level}. ${item.summary}`;
      card.append(select, level);
      $('scienceList').append(card);
    }
    const notes = $('scienceNotes')?.value || '';
    const detail = $('scienceDetail');
    detail.replaceChildren();
    const crumbs = document.createElement('div');
    crumbs.className = 'path';
    crumbs.setAttribute('role', 'navigation');
    crumbs.setAttribute('aria-label', 'Study path');
    studyPath(catalog.nodes, node.id).forEach((item, index, path) => {
      if (index) {
        const separator = document.createElement('span');
        separator.setAttribute('aria-hidden', 'true');
        separator.textContent = '›';
        crumbs.append(separator);
      }
      crumbs.append(button(item.title, () => {
        rememberScience(item.id);
        renderScience(true);
      }, `Open ${item.title}`));
      if (index === path.length - 1) crumbs.lastElementChild.setAttribute('aria-current', 'page');
    });
    const heading = document.createElement('h2');
    heading.tabIndex = -1;
    heading.textContent = node.title;
    const summary = document.createElement('p');
    summary.textContent = `${node.level}. ${node.summary}`;
    const preview = document.createElement('canvas');
    preview.id = 'scienceCanvas';
    preview.width = 1200;
    preview.height = 900;
    preview.setAttribute('role', 'img');
    preview.setAttribute('aria-labelledby', 'scienceAlt');
    const labelToggle = document.createElement('label');
    labelToggle.className = 'check';
    const labelInput = document.createElement('input');
    labelInput.id = 'scienceLabels';
    labelInput.type = 'checkbox';
    labelInput.checked = showLabels;
    labelInput.addEventListener('change', () => {
      showLabels = labelInput.checked;
      paintScience(node);
    });
    labelToggle.append(labelInput, document.createTextNode('Show diagram labels'));
    const descriptionHeading = document.createElement('h3');
    descriptionHeading.textContent = 'Diagram description';
    const description = document.createElement('p');
    description.id = 'scienceAlt';
    description.textContent = node.alt;
    const notesLabel = document.createElement('label');
    notesLabel.htmlFor = 'scienceNotes';
    notesLabel.textContent = 'Additional instructions for the prompt';
    const notesField = document.createElement('textarea');
    notesField.id = 'scienceNotes';
    notesField.maxLength = 500;
    notesField.rows = 3;
    notesField.placeholder = 'Optional. 500 characters. These notes are not checked for accuracy.';
    notesField.value = notes;
    const actions = document.createElement('div');
    actions.className = 'actions';
    actions.append(
      button('Use in studio', () => {
        if (!applyStudyPrompt(node.id)) return;
        show('studio', {focus: false});
        $('prompt').focus();
        status('Topic transferred to prompt editor.');
      }),
      button('Open diagram in studio', () => openDiagram(node))
    );
    for (const id of node.children || []) actions.append(button(`Explore deeper: ${byId.get(id).title}`, () => {
      rememberScience(id);
      renderScience(true);
    }));
    if (node.next) actions.append(button(`Next phase: ${byId.get(node.next).title}`, () => {
      rememberScience(node.next);
      renderScience(true);
    }));
    const previous = node.parent || catalog.nodes.find(item => item.next === node.id)?.id;
    if (previous) actions.append(button(`Previous view: ${byId.get(previous).title}`, () => {
      rememberScience(previous);
      renderScience(true);
    }));
    const notice = document.createElement('p');
    notice.className = 'hint';
    notice.textContent = catalog.notice;
    const sourceHeading = document.createElement('h3');
    sourceHeading.textContent = 'Sources';
    const sourceList = document.createElement('ul');
    for (const source of catalog.sources.filter(item => node.sourceIds.includes(item.id))) {
      const item = document.createElement('li');
      const link = document.createElement('a');
      link.href = source.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = source.title;
      const hint = document.createElement('span');
      hint.className = 'sr-only';
      hint.textContent = ' (opens in a new tab)';
      link.append(hint);
      item.append(link);
      sourceList.append(item);
    }
    detail.append(crumbs, heading, summary, preview, labelToggle, descriptionHeading, description, notesLabel, notesField, actions, notice, sourceHeading, sourceList);
    paintScience(node);
    if (focusHeading) heading.focus();
  }

  function studyPathIncludes(rootId, id) {
    const seen = new Set();
    const visit = current => {
      if (!current || seen.has(current)) return false;
      seen.add(current);
      if (current === id) return true;
      const node = catalog.nodes.find(item => item.id === current);
      return (node.children || []).some(visit) || visit(node.next);
    };
    return visit(rootId);
  }

  function nodesInPath(rootId, byId) {
    const ordered = [];
    const seen = new Set();
    const visit = id => {
      if (!id || seen.has(id) || !byId.has(id)) return;
      seen.add(id);
      const node = byId.get(id);
      ordered.push(node);
      for (const child of node.children || []) visit(child);
      visit(node.next);
    };
    visit(rootId);
    return ordered;
  }

  async function loadCatalog() {
    try {
      const response = await fetch('./content/study-catalog.json');
      if (!response.ok) throw new Error('missing');
      catalog = validateCatalog(await response.json());
      renderScience(false);
    } catch {
      catalog = null;
      renderBasicScience();
    }
  }
  loadCatalog();
}
