'use strict';

// regression tests for protected host/keyword handling in override.js; run with:
// node node/test-override.js

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'v3', 'data', 'inject', 'override.js'), 'utf8');

let handler = null;
const port = {
  dataset: {
    id: 'test',
    ready: 'true'
  },
  prefs: {
    'protected': []
  },
  ogs: new Map(),
  addEventListener(type, fn) {
    if (type === 'override') {
      handler = fn;
    }
  }
};
const context = vm.createContext({
  console: {
    info() {},
    error() {},
    log() {}
  },
  document: {
    getElementById: id => id === 'uas-port' ? port : null
  },
  location: {
    href: 'https://accounts.google.com/signin'
  },
  navigator: {}
});
vm.runInContext(source, context);

let failed = 0;
const check = (name, condition) => {
  if (!condition) {
    failed += 1;
    console.log('FAIL', name);
  }
};
const runOverride = (host, href, protectedList) => {
  port.dataset.disabled = '';
  port.prefs.protected = protectedList;
  context.location.href = href;
  handler({
    detail: {
      id: 'test',
      reason: 'normal',
      host
    }
  });
};

// bare host and its subdomains are protected
runOverride('accounts.google.com', 'https://accounts.google.com/signin', ['accounts.google.com']);
check('protected host skipped', port.dataset.disabled === 'true');

runOverride('login.accounts.google.com', 'https://login.accounts.google.com/', ['accounts.google.com']);
check('protected subdomain skipped', port.dataset.disabled === 'true');

runOverride('notaccounts.google.com', 'https://notaccounts.google.com/', ['accounts.google.com']);
check('lookalike host not skipped', port.dataset.disabled !== 'true');

// path entries remain URL keyword matches
runOverride('other.example', 'https://other.example/example.com/path', ['example.com/path']);
check('protected URL keyword skipped', port.dataset.disabled === 'true');

console.log(failed ? failed + ' checks failed' : 'all checks passed');
process.exit(failed ? 1 : 0);
