'use strict';

// regression tests for the worker install/update migration; run with:
// node node/test-worker.js

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'v3', 'worker.js'), 'utf8');

const createWorker = state => {
  const installed = [];
  const context = vm.createContext({
    console,
    Network: class Network {
      configure() {}
    },
    navigator: {
      webdriver: true
    },
    chrome: {
      storage: {
        local: {
          get: async () => JSON.parse(JSON.stringify(state)),
          set: async value => Object.assign(state, value),
          remove: async () => {}
        },
        onChanged: {
          addListener() {}
        }
      },
      runtime: {
        onStartup: {
          addListener() {}
        },
        onInstalled: {
          addListener(fn) {
            installed.push(fn);
          }
        },
        onMessage: {
          addListener() {}
        },
        getManifest: () => ({
          homepage_url: '',
          name: '',
          version: ''
        })
      },
      tabs: {
        onRemoved: {
          addListener() {}
        }
      },
      management: {}
    }
  });
  vm.runInContext(source, context);
  return {
    runInstalled: async reason => {
      for (const fn of installed) {
        await fn({reason});
      }
    }
  };
};

let failed = 0;
const check = (name, condition) => {
  if (!condition) {
    failed += 1;
    console.log('FAIL', name);
  }
};

(async () => {
  // old lists get youtube.com added to protected, and YouTube-specific
  // entries removed from the network/page-only lists
  {
    const state = {
      protected: [
        'google.com/recaptcha',
        'accounts.youtube.com'
      ],
      exempt: [
        'youtube.com/api/jnn/',
        'jnn-pa.googleapis.com/',
        'youtube.com/youtubei/v1/att/',
        'custom.example/endpoint'
      ],
      'real-navigator': [
        'youtube.com',
        'example.com'
      ]
    };
    const worker = createWorker(state);
    await worker.runInstalled('update');
    check('youtube added to protected', JSON.stringify(state.protected) === JSON.stringify([
      'google.com/recaptcha',
      'accounts.youtube.com',
      'youtube.com'
    ]));
    check('legacy youtube exemptions removed', JSON.stringify(state.exempt) === JSON.stringify([
      'custom.example/endpoint'
    ]));
    check('youtube removed from real-navigator', JSON.stringify(state['real-navigator']) === JSON.stringify([
      'example.com'
    ]));
  }

  // custom protected entries are preserved and youtube.com is not duplicated
  {
    const state = {
      protected: [
        'custom.example/path',
        'youtube.com'
      ]
    };
    const worker = createWorker(state);
    await worker.runInstalled('update');
    check('custom protected preserved', state.protected[0] === 'custom.example/path');
    check('youtube not duplicated', state.protected.filter(h => h === 'youtube.com').length === 1);
  }

  // subdomain entries in real-navigator are also removed
  {
    const state = {
      'real-navigator': ['music.youtube.com', 'example.com']
    };
    const worker = createWorker(state);
    await worker.runInstalled('update');
    check('youtube subdomain removed from real-navigator',
      JSON.stringify(state['real-navigator']) === JSON.stringify(['example.com']));
  }

  // no stored lists means defaults stay active, storage is not created
  {
    const state = {};
    const worker = createWorker(state);
    await worker.runInstalled('install');
    check('unset lists stay unset', Object.keys(state).length === 0);
  }

  console.log(failed ? failed + ' checks failed' : 'all checks passed');
  process.exit(failed ? 1 : 0);
})();
