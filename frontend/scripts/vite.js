const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const frontendRoot = path.resolve(__dirname, '..');
const projectEnvPath = path.resolve(__dirname, '../../.env');
const viteEntry = path.resolve(frontendRoot, 'node_modules/vite/bin/vite.js');

if (fs.existsSync(projectEnvPath)) {
  for (const line of fs.readFileSync(projectEnvPath, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*(VITE_[A-Za-z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!match || process.env[match[1]] !== undefined) continue;
    let value = match[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    process.env[match[1]] = value;
  }
}

if (process.argv[2] === 'build') {
  const pages = ['index', 'explore', 'creator', 'login', 'register', 'photographer', 'enthusiast', 'buyer'];
  import('vite').then(({ build }) => build({
    configFile: false,
    root: frontendRoot,
    build: {
      rollupOptions: {
        input: Object.fromEntries(pages.map((page) => [page, path.join(frontendRoot, `${page}.html`)])),
      },
    },
  })).catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
} else {
  const child = spawn(process.execPath, [viteEntry, ...process.argv.slice(2)], {
    cwd: frontendRoot,
    env: process.env,
    stdio: 'inherit',
  });
  child.on('error', (error) => {
    console.error('Could not start Vite:', error.message);
    process.exitCode = 1;
  });
  child.on('exit', (code, signal) => {
    if (signal) process.kill(process.pid, signal);
    else process.exitCode = code ?? 1;
  });
}
