'use strict';

// fixture tests for v3/agent.js; run with: node node/test-agent.js

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const load = name => fs.readFileSync(path.join(__dirname, '..', 'v3', name), 'utf8');

// agent.js is a classic script that expects UAParser and chrome.storage
const context = vm.createContext({
  navigator: {},
  chrome: {
    storage: {
      local: {
        get: async defaults => defaults
      }
    }
  }
});
context.window = context.self = context;
vm.runInContext(load('external/ua-parser.min.js'), context);
vm.runInContext(load('agent.js') + ';self.Agent = Agent;', context);

const chrome = os => `Mozilla/5.0 (${os}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/155.0.0.0 Safari/537.36`;
const firefox = os => `Mozilla/5.0 (${os}; rv:159.0) Gecko/20100101 Firefox/159.0`;

const GOOGLE = 'Google Inc.';
const APPLE = 'Apple Computer, Inc.';

// [user agent, platform, vendor, oscpu]; oscpu only exists on Firefox
const fixtures = [
  // the platform carries the architecture as it is written in the user agent
  [chrome('X11; Linux x86_64'), 'Linux x86_64', GOOGLE, '[delete]'],
  [chrome('X11; Linux aarch64'), 'Linux aarch64', GOOGLE, '[delete]'],
  [chrome('X11; Linux armv7l'), 'Linux armv7l', GOOGLE, '[delete]'],
  [chrome('X11; Linux i686'), 'Linux i686', GOOGLE, '[delete]'],
  [chrome('X11; Linux x86-64'), 'Linux x86-64', GOOGLE, '[delete]'],
  [chrome('X11; Ubuntu; Linux x86_64'), 'Linux x86_64', GOOGLE, '[delete]'],
  [chrome('X11; FreeBSD amd64'), 'FreeBSD amd64', GOOGLE, '[delete]'],
  [chrome('X11; OpenBSD amd64'), 'OpenBSD amd64', GOOGLE, '[delete]'],
  [chrome('X11; NetBSD amd64'), 'NetBSD amd64', GOOGLE, '[delete]'],
  [chrome('X11; SunOS sun4u'), 'SunOS sun4u', GOOGLE, '[delete]'],
  // Chrome OS identifies as Linux
  [chrome('X11; CrOS x86_64 14541.0.0'), 'Linux x86_64', GOOGLE, '[delete]'],
  [chrome('X11; CrOS aarch64 14541.0.0'), 'Linux aarch64', GOOGLE, '[delete]'],
  // no architecture in the user agent
  [chrome('X11; Linux'), 'Linux', GOOGLE, '[delete]'],

  // Firefox has an empty vendor and exposes oscpu
  [firefox('X11; Linux x86_64'), 'Linux x86_64', '', 'Linux x86_64'],
  [firefox('X11; Ubuntu; Linux x86_64'), 'Linux x86_64', '', 'Linux x86_64'],
  [firefox('Macintosh; Intel Mac OS X 10.15'), 'MacIntel', '', 'Intel Mac OS X 10.15'],
  [firefox('Windows NT 10.0; Win64; x64'), 'Win32', '', 'Windows NT 10.0; Win64; x64'],
  [firefox('Windows NT 6.1; WOW64'), 'Win32', '', 'Windows NT 6.1; WOW64'],
  [firefox('Windows NT 6.1'), 'Win32', '', 'Windows NT 6.1'],
  [firefox('Windows; U; Win98'), 'Win32', '', 'Win98'],
  [firefox('Windows; U; WinNT4.0'), 'Win32', '', 'WinNT4.0'],
  [firefox('Windows; U; Win 9x 4.90'), 'Win32', '', 'Win 9x 4.90'],
  [firefox('Windows; U; Windows NT 5.1'), 'Win32', '', 'Windows NT 5.1'],
  [firefox('Android 16; Mobile'), 'Linux armv81', '', 'Linux armv81'],
  ['Mozilla/5.0 (Linux; Android 16; Mobile; rv:159.0) Gecko/159.0 Firefox/159.0', 'Linux armv81', '', 'Linux armv81'],

  // other platforms
  [chrome('Windows NT 10.0; Win64; x64'), 'Win32', GOOGLE, '[delete]'],
  [chrome('Macintosh; Intel Mac OS X 10_15_7'), 'MacIntel', GOOGLE, '[delete]'],
  [chrome('Linux; Android 10; K'), 'Linux armv81', GOOGLE, '[delete]'],
  ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Safari/605.1.15', 'MacIntel', APPLE, '[delete]'],
  ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1', 'iPhone', APPLE, '[delete]']
];

(async () => {
  const agent = new context.Agent();
  await agent.prefs();

  let failed = 0;
  for (const [ua, platform, vendor, oscpu] of fixtures) {
    const o = agent.parse(ua);
    for (const [key, expected] of Object.entries({platform, vendor, oscpu})) {
      if (o[key] !== expected) {
        failed += 1;
        console.log('FAIL', key, JSON.stringify(o[key]), 'expected', JSON.stringify(expected), '::', ua);
      }
    }
  }

  console.log(failed ? failed + ' checks failed' : 'all checks passed');
  process.exit(failed ? 1 : 0);
})();
