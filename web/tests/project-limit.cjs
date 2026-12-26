const assert = require('node:assert/strict');

module.exports = async function projectLimit(page) {
  const key = 'studyfrog.projects.v1';
  const read = () => page.evaluate(key => localStorage.getItem(key), key);
  const status = () => page.textContent('#status');
  const data = Array.from({length:11}, (_,id) => ({
    id, title:'Project '+id, image:'data:image/png;base64,AAAA'
  }));
  await page.evaluate(([key, data]) => localStorage.setItem(key, JSON.stringify(data)), [key,data]);
  await page.click('[data-view="studio"]');
  page.once('dialog', dialog => dialog.accept('Twelfth'));
  await page.click('#save');
  const full = await read();
  assert.equal(JSON.parse(full).length,12);
  await page.click('#save');
  assert.match(await status(), /Limit of 12/);
  assert.equal(await read(),full);
  await page.click('[data-view="projects"]');
  await page.click('[aria-label="Duplicate Twelfth"]');
  assert.match(await status(), /Limit of 12/);
  assert.equal(await read(),full);
  await page.evaluate(() => document.getElementById('status').textContent='');
  await page.setInputFiles('#importProjects', {
    name:'backup.json', mimeType:'application/json', buffer:Buffer.from(JSON.stringify(data))
  });
  await page.waitForFunction(() => document.getElementById('status').textContent.includes('Limit of 12'));
  assert.equal(await read(),full);
  await page.evaluate(([key,data]) => {
    localStorage.setItem(key,JSON.stringify(data));
    Storage.prototype.setItem = () => { throw new DOMException('Quota', 'QuotaExceededError'); };
  },[key,data]);
  await page.click('[aria-label="Duplicate Project 0"]');
  assert.match(await status(), /quota exceeded/);
  assert.equal(await read(),JSON.stringify(data));
  await page.evaluate(key=>localStorage.removeItem(key),key);
  await page.reload();
};
