'use strict';
const fs = require('fs');
const path = require('path');

const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.join(__dirname, '..', 'data');

fs.mkdirSync(DATA_DIR, { recursive: true });

const cache = {};
const timers = {};

const fileOf = (name) => path.join(DATA_DIR, name + '.json');

function load(name, fallback) {
  if (cache[name] !== undefined) return cache[name];
  try {
    cache[name] = JSON.parse(fs.readFileSync(fileOf(name), 'utf8'));
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
    cache[name] = structuredClone(fallback);
    save(name);
  }
  return cache[name];
}

function save(name) {
  if (timers[name]) {
    clearTimeout(timers[name]);
    delete timers[name];
  }
  const file = fileOf(name);
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(cache[name], null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

function saveSoon(name, ms = 2000) {
  if (timers[name]) return;
  timers[name] = setTimeout(() => {
    delete timers[name];
    save(name);
  }, ms);
}

function flushAll() {
  for (const name of Object.keys(timers)) save(name);
}

module.exports = { load, save, saveSoon, flushAll, DATA_DIR };
