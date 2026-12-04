'use strict';
const { spawn } = require('child_process');
const path = require('path');

const jobs = [
  ['الباك', path.join(__dirname, 'backend', 'server.js'), path.join(__dirname, 'backend')],
  ['الواجهة', path.join(__dirname, 'frontend', 'serve.js'), path.join(__dirname, 'frontend')],
];
const kids = jobs.map(([name, file, cwd]) => {
  const c = spawn(process.execPath, [file], { cwd, stdio: 'inherit' });
  c.on('exit', (code) => {
    if (code) console.error(`\n  ⚠ توقف ${name} (رمز ${code}). تأكد أن المنفذ غير مشغول.`);
    stop();
  });
  return c;
});
function stop() {
  kids.forEach((k) => k.exitCode === null && k.kill());
  setTimeout(() => process.exit(0), 300);
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
