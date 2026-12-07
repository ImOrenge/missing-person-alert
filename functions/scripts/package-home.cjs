// The deployed Functions archive already includes this file when Cloud Build runs.
const fs = require('node:fs');
const path = require('node:path');
const source = path.join(__dirname, '../../frontend/public/index.html');
const target = path.join(__dirname, '../lib/home-template.html');
if (fs.existsSync(source)) {
  fs.writeFileSync(target, fs.readFileSync(source, 'utf8').replaceAll('%PUBLIC_URL%', '')
    .replace('</head>', '<script defer src="/portal-entry.js"></script></head>'));
} else if (!fs.existsSync(target)) {
  throw new Error('Build Functions from the repository before packaging the home page.');
}
