export const key = 'studyfrog.projects.v1';
const limit = 12;
const full = 'Limit of 12 projects reached. Back up your projects and delete one first.';
export function read(storage = localStorage) {
  const projects = JSON.parse(storage.getItem(key) ?? '[]');
  if (!Array.isArray(projects)) throw new Error('Invalid project store');
  return projects;
}

export function message(error) {
  if (error instanceof RangeError && error.message === full) return full;
  if (['QuotaExceededError', 'NS_ERROR_DOM_QUOTA_REACHED'].includes(error.name))
    return 'Browser storage quota exceeded. Export a backup and free space.';
  return 'Could not update local projects. Check browser storage access.';
}

export function update(change, storage = localStorage) {
  const saved = read(storage);
  const projects = change(saved);
  if (projects.length > limit) throw new RangeError(full);
  storage.setItem(key, JSON.stringify(projects));
}

export function prepend(incoming, storage = localStorage) {
  update(saved => {
    if (incoming.length + saved.length > limit) throw new RangeError(full);
    const ids = new Set(saved.map(p => p.id));
    const unique = incoming.map(project => {
      let id = project.id;
      if (ids.has(id)) id = Date.now();
      while (ids.has(id)) id++;
      ids.add(id);
      return {...project, id};
    });
    return [...unique, ...saved];
  }, storage);
}

export function checkCapacity(count, storage = localStorage) {
  if (read(storage).length + count > limit) throw new RangeError(full);
}
