'use strict';

// fixture tests for the black-list rules of v3/network.js; run with: node node/test-blacklist.js

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const load = name => fs.readFileSync(path.join(__dirname, '..', 'v3', name), 'utf8');

const prefs = {
  mode: 'blacklist',
  ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/155.0.0.0 Safari/537.36',
  blacklist: ['example.com']
};

// network.js is a classic script that expects the extension APIs
let rules = [];
const context = vm.createContext({
  console: {...console, info() {}},
  location: {protocol: 'chrome-extension:'},
  navigator: {},
  chrome: {
    storage: {
      local: {get: async defaults => ({...defaults, ...prefs})},
      session: {get: async () => ({})}
    },
    scripting: {
      registerContentScripts: async () => {},
      unregisterContentScripts: async () => {}
    },
    declarativeNetRequest: {
      isRegexSupported: async () => ({isSupported: true}),
      getDynamicRules: async () => [],
      updateDynamicRules: async o => rules = o.addRules,
      getSessionRules: async () => [],
      updateSessionRules: async () => {}
    }
  }
});
context.window = context.self = context;
vm.runInContext(load('external/ua-parser.min.js'), context);
vm.runInContext(load('agent.js') + load('network.js') + ';self.Network = Network;', context);

const under = (host, domains = []) => domains.some(d => host === d || host.endsWith('.' + d));
const spoofed = (type, host, tab) => {
  // an exception on the tab's page discards the rules that do not have a higher priority
  const exceptions = rules.filter(({action, condition: c}) => action.type === 'allowAllRequests' &&
    under(tab, c.requestDomains));
  return rules.some(({action, priority, condition: c}) => action.requestHeaders &&
    c.resourceTypes.includes(type) && !under(host, c.excludedRequestDomains) &&
    exceptions.every(e => e.priority < priority));
};

// [resource type, request host, host of the page in the tab, is the user-agent header spoofed?]
const fixtures = [
  ['main_frame', 'example.com', '', false],
  ['main_frame', 'www.example.com', '', false],
  ['main_frame', 'other.com', '', true],
  // a black-listed tab
  ['script', 'example.com', 'example.com', false],
  ['script', 'cdn.com', 'example.com', false],
  ['xmlhttprequest', 'cdn.com', 'www.example.com', false],
  ['sub_frame', 'other.com', 'example.com', false],
  // any other tab
  ['script', 'cdn.com', 'other.com', true],
  ['sub_frame', 'cdn.com', 'other.com', true],
  ['image', 'example.com', 'other.com', false],
  // Firefox matches the next page of the tab against the current one
  ['main_frame', 'other.com', 'example.com', true]
];

(async () => {
  await new context.Network().configure();

  let failed = 0;
  for (const [type, host, tab, expected] of fixtures) {
    if (spoofed(type, host, tab) !== expected) {
      failed += 1;
      console.log('FAIL', type, 'to', host, 'in the tab of', tab || '-', 'expected', expected ? 'spoofed' : 'real');
    }
  }

  console.log(failed ? failed + ' checks failed' : 'all checks passed');
  process.exit(failed ? 1 : 0);
})();
