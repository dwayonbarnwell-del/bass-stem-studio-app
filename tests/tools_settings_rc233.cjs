const {execFileSync} = require('node:child_process');
const path = require('node:path');

execFileSync(process.env.PYTHON || 'python3', [
  path.join(__dirname, 'browser_library_settings.py'), 'settings'
], {stdio: 'inherit'});
