'use strict';

// regression tests for the isolated-world real-navigator check; run with:
// node node/test-inject.js

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'v3', 'data', 'inject', 'isolated.js'), 'utf8');

const locationOf = href => {
  const u = new URL(href);
  return {
    href,
    protocol: u.protocol,
    hostname: u.hostname,
    origin: u.origin
  };
};

const makeWindow = href => {
  const win = {
    location: locationOf(href)
  };
  win.parent = win;
  win.top = win;
  return win;
};

const run = ({href, parent, hosts, type = 'user', baseURI}) => {
  const win = makeWindow(href);
  win.document = {
    baseURI: baseURI || href
  };
  if (parent) {
    win.parent = parent;
    win.top = parent.top || parent;
  }

  const port = {
    dataset: {},
    events: [],
    removed: false,
    remove() {
      this.removed = true;
    },
    dispatchEvent(event) {
      this.events.push(event);
      return true;
    }
  };
  port.dataset.str = encodeURIComponent(JSON.stringify({
    type,
    real: {hosts}
  }));

  const messages = [];
  const context = vm.createContext({
    console,
    URL,
    CustomEvent: class CustomEvent {
      constructor(type, init = {}) {
        this.type = type;
        this.detail = init.detail;
      }
    },
    document: {
      baseURI: baseURI || href,
      getElementById: id => id === 'uas-port' ? port : null
    },
    chrome: {
      runtime: {
        sendMessage: message => messages.push(message)
      }
    },
    location: win.location,
    parent: win.parent,
    self: win,
    window: win
  });
  vm.runInContext(source, context);
  return {port, messages};
};

let failed = 0;
const check = (name, condition) => {
  if (!condition) {
    failed += 1;
    console.log('FAIL', name);
  }
};

const overrideCount = result => result.port.events.filter(e => e.type === 'override').length;

// matching host skips the MAIN-world override but still updates the tab action
{
  const r = run({
    href: 'https://www.youtube.com/watch?v=test',
    hosts: ['youtube.com']
  });
  check('youtube skips override', overrideCount(r) === 0);
  check('youtube tab-spoofing message', r.messages.length === 1 &&
    r.messages[0].method === 'tab-spoofing' && r.messages[0].type === 'user');
}

// non-matching host still dispatches the override
{
  const r = run({
    href: 'https://example.com/',
    hosts: ['youtube.com']
  });
  check('example dispatches override', overrideCount(r) === 1);
  check('example override reason', r.port.events[0].detail.reason === 'normal');
}

// document.baseURI cannot opt a page into the real navigator
{
  const r = run({
    href: 'https://attacker.example/',
    baseURI: 'https://www.youtube.com/',
    hosts: ['youtube.com']
  });
  check('baseURI spoof ignored', overrideCount(r) === 1);
}

// subdomains match, lookalike suffixes do not
{
  const sub = run({
    href: 'https://music.youtube.com/',
    hosts: ['youtube.com']
  });
  check('subdomain matches', overrideCount(sub) === 0);

  const lookalike = run({
    href: 'https://notyoutube.com/',
    hosts: ['youtube.com']
  });
  check('lookalike does not match', overrideCount(lookalike) === 1);
}

// host entries are normalized like other host lists
{
  const r = run({
    href: 'https://www.youtube.com/',
    hosts: [' HTTPS://*.YouTube.com/watch ']
  });
  check('host list normalization', overrideCount(r) === 0);
}

// same-origin about:blank/srcdoc frames inherit the parent host
{
  const parent = makeWindow('https://www.youtube.com/');
  const r = run({
    href: 'about:blank',
    parent,
    hosts: ['youtube.com']
  });
  check('about:blank inherits parent host', overrideCount(r) === 0);
}

// cross-origin/opaque ancestors fail closed instead of climbing to a matching host
{
  const parent = {
    get location() {
      throw new Error('SecurityError');
    }
  };
  parent.parent = parent;
  parent.top = parent;
  const r = run({
    href: 'about:srcdoc',
    parent,
    hosts: ['youtube.com']
  });
  check('opaque ancestor fails closed', overrideCount(r) === 1);
}

// blob documents use their embedded origin
{
  const yt = run({
    href: 'blob:https://www.youtube.com/1234',
    hosts: ['youtube.com']
  });
  check('youtube blob matches', overrideCount(yt) === 0);

  const other = run({
    href: 'blob:https://attacker.example/1234',
    hosts: ['youtube.com']
  });
  check('foreign blob does not match', overrideCount(other) === 1);
}

console.log(failed ? failed + ' checks failed' : 'all checks passed');
process.exit(failed ? 1 : 0);
