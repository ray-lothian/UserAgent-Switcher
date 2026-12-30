'use strict';

// regression tests for protected host/keyword DNR rules in network.js; run with:
// node node/test-network.js

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'v3', 'network.js'), 'utf8');

let rules = [];
const context = vm.createContext({
  console: {
    info() {},
    error() {},
    log() {}
  },
  location: {
    protocol: 'chrome-extension:'
  },
  URL,
  chrome: {
    declarativeNetRequest: {
      isRegexSupported: async () => ({isSupported: true}),
      getDynamicRules: async () => [],
      updateDynamicRules: async ({addRules}) => {
        rules = addRules;
      }
    }
  }
});
context.self = context;
vm.runInContext(source + ';self.Network = Network;', context);

let failed = 0;
const check = (name, condition) => {
  if (!condition) {
    failed += 1;
    console.log('FAIL', name);
  }
};

(async () => {
  const network = new context.Network();
  const prefs = {
    mode: 'blacklist',
    ua: 'SpoofedAgent/1.0',
    blacklist: [],
    whitelist: [],
    custom: {},
    protected: [
      'accounts.google.com',
      'example.com/path'
    ],
    exempt: []
  };
  const agent = {
    parse: () => ({
      userAgent: 'SpoofedAgent/1.0'
    })
  };
  await network.dnet(agent, prefs);

  const protectedRules = rules.filter(rule =>
    rule.action.type === 'allowAllRequests');
  const hostRule = protectedRules.find(rule =>
    Array.isArray(rule.condition.requestDomains));
  const keywordRule = protectedRules.find(rule =>
    typeof rule.condition.regexFilter === 'string');

  check('protected host rule exists', hostRule &&
    JSON.stringify(hostRule.condition.requestDomains) === JSON.stringify(['accounts.google.com']));
  check('protected keyword rule exists', keywordRule &&
    keywordRule.condition.regexFilter === 'example\\.com\\/path');
  check('host entry not in keyword regex', keywordRule &&
    !keywordRule.condition.regexFilter.includes('accounts'));
  check('host rule does not use regexFilter', hostRule && !hostRule.condition.regexFilter);

  console.log(failed ? failed + ' checks failed' : 'all checks passed');
  process.exit(failed ? 1 : 0);
})();
