'use strict';

// fixture tests for v3/agent.js; run with: node node/test-agent.js

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const load = name => fs.readFileSync(path.join(__dirname, '..', 'v3', name), 'utf8');

// agent.js is a classic script that expects UAParser and chrome.storage
const context = vm.createContext({
  URL,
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
  const defaults = await agent.prefs();

  let failed = 0;
  if (!defaults.protected.includes('youtube.com')) {
    failed += 1;
    console.log('FAIL default protected missing youtube.com');
  }
  if (defaults.exempt.length !== 0) {
    failed += 1;
    console.log('FAIL default exempt should be empty', JSON.stringify(defaults.exempt));
  }
  if (defaults['real-navigator'].length !== 0) {
    failed += 1;
    console.log('FAIL default real-navigator should be empty', JSON.stringify(defaults['real-navigator']));
  }
  for (const [ua, platform, vendor, oscpu] of fixtures) {
    const o = agent.parse(ua);
    for (const [key, expected] of Object.entries({platform, vendor, oscpu})) {
      if (o[key] !== expected) {
        failed += 1;
        console.log('FAIL', key, JSON.stringify(o[key]), 'expected', JSON.stringify(expected), '::', ua);
      }
    }
  }

  // custom parser results must still carry the extension metadata
  context.chrome.storage.local.get = async () => ({
    'parser': {
      'CustomTestAgent/1.0': {
        platform: 'CustomPlatform',
        vendor: '[delete]'
      }
    },
    'protected': ['example.com/recaptcha'],
    'real-navigator': ['youtube.com']
  });
  const custom = new context.Agent();
  await custom.prefs();
  const o = custom.parse('CustomTestAgent/1.0');
  if (o.platform !== 'CustomPlatform') {
    failed += 1;
    console.log('FAIL custom parser platform', JSON.stringify(o.platform));
  }
  if (JSON.stringify(o.protected) !== JSON.stringify(['example.com/recaptcha'])) {
    failed += 1;
    console.log('FAIL custom parser protected', JSON.stringify(o.protected));
  }
  if (JSON.stringify(o.real) !== JSON.stringify({hosts: ['youtube.com']})) {
    failed += 1;
    console.log('FAIL custom parser real', JSON.stringify(o.real));
  }

  // protected host entries match hosts/subdomains; path entries stay URL keywords
  context.chrome.storage.local.get = async () => ({
    mode: 'blacklist',
    ua: 'SpoofedAgent/1.0',
    'protected': ['accounts.google.com', 'example.com/path'],
    'real-navigator': []
  });
  const resolver = new context.Agent();
  await resolver.prefs();
  const resolutions = [
    ['https://accounts.google.com/signin', ''],
    ['https://login.accounts.google.com/oauth', ''],
    ['https://notaccounts.google.com/', 'SpoofedAgent/1.0'],
    ['https://other.example/example.com/path', ''],
    ['https://example.com/', 'SpoofedAgent/1.0']
  ];
  for (const [url, expected] of resolutions) {
    const actual = await resolver.resolveFor(url);
    if (actual !== expected) {
      failed += 1;
      console.log('FAIL protected resolveFor', url, JSON.stringify(actual), 'expected', JSON.stringify(expected));
    }
  }

  // protected hosts also win in whitelist and custom modes
  context.chrome.storage.local.get = async () => ({
    mode: 'whitelist',
    ua: 'SpoofedAgent/1.0',
    whitelist: ['accounts.google.com'],
    'protected': ['accounts.google.com'],
    'real-navigator': []
  });
  const whitelistResolver = new context.Agent();
  await whitelistResolver.prefs();
  if (await whitelistResolver.resolveFor('https://accounts.google.com/signin') !== '') {
    failed += 1;
    console.log('FAIL protected host in whitelist mode');
  }

  console.log(failed ? failed + ' checks failed' : 'all checks passed');
  process.exit(failed ? 1 : 0);
})();
