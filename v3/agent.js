/* global UAParser */
class Agent {
  #prefs = {}; // userAgentData, parser

  async prefs(ps) {
    const dps = await chrome.storage.local.get(ps || {
      'mode': 'blacklist',
      'ua': '',
      'blacklist': [],
      'whitelist': [],
      'custom': {},
      'parser': {},
      'protected': [
        'google.com/recaptcha',
        'gstatic.com/recaptcha',
        'accounts.google.com',
        'accounts.youtube.com',
        'youtube.com',
        'gitlab.com/users/sign_in'
      ],
      'exempt': [],
      'real-navigator': [],
      'userAgentData': true
    });
    this.#prefs = dps;
    return dps;
  }

  // bare hostname entries in the protected list match the host and its
  // subdomains; entries containing a path/query remain URL keyword matches
  #protectedHost(entry) {
    if (typeof entry !== 'string') {
      return '';
    }
    let h = entry.trim().toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/^\*\./, '');
    if (!h || /[/?#@\s]/.test(h)) {
      return '';
    }
    h = h.split(':')[0].replace(/\.$/, '');
    return /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/.test(h) ? h : '';
  }

  // JS-side mirror of the network layer's scope decision (network.js); the
  // async fallback must not spoof pages the DNR rules leave alone, or we
  // reintroduce the header/JS mismatch that Cloudflare flags. Keep the
  // host normalization in lockstep with Network#normalizeHost
  async resolveFor(url) {
    const dps = await this.prefs();

    let host = '';
    try {
      host = new URL(url).hostname;
    }
    catch (e) {
      return '';
    }

    const matches = list => (list || []).some(d => {
      const h = String(d).trim().toLowerCase()
        .replace(/^https?:\/\//, '')
        .replace(/^\*\./, '')
        .split('/')[0]
        .split(':')[0]
        .replace(/\.$/, '');
      return h && (host === h || host.endsWith('.' + h));
    });
    const pick = v => Array.isArray(v) ? v[Math.floor(Math.random() * v.length)] : v;

    // protected host keywords apply in every mode, matching the DNR
    // allowAllRequests rules in network.js
    const protectedHosts = [];
    const protectedKeywords = [];
    for (const entry of dps.protected || []) {
      if (typeof entry !== 'string' || entry === '') {
        continue;
      }
      const h = this.#protectedHost(entry);
      if (h) {
        protectedHosts.push(h);
      }
      else {
        protectedKeywords.push(entry);
      }
    }
    if (host && protectedHosts.some(h => host === h || host.endsWith('.' + h))) {
      return '';
    }
    const regex = protectedKeywords
      .map(c => c.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&'))
      .join('|');
    if (regex && new RegExp(regex).test(url)) {
      return '';
    }

    if (dps.mode === 'whitelist') {
      return dps.ua && matches(dps.whitelist) ? dps.ua : '';
    }
    if (dps.mode === 'custom') {
      // per-host entries override the global ua with their own value
      // (network.js registers them at a higher priority)
      for (const [hosts, value] of Object.entries(dps.custom || {})) {
        if (hosts === '*' || hosts === '_') {
          continue;
        }
        if (matches(hosts.split(/\s*,\s*/))) {
          return pick(value);
        }
      }
      // wildcard entry is the global override
      if (dps.custom && dps.custom['*']) {
        return pick(dps.custom['*']) || dps.ua || '';
      }
      // a global ua spoofs everything in this mode
      return dps.ua || '';
    }
    // blacklist: nothing set -> no spoof
    if (!dps.ua) {
      return '';
    }
    return dps.ua;
  }

  parse(s = '') {
    // log('ua.parse is called', s);

    const finalize = o => {
      // The injected scripts must evaluate the same protected URLs as the
      // network layer (network.js), so a protected page never ends up with a
      // spoofed navigator on top of its real request headers
      o.protected = this.#prefs.protected || [];
      // Pages on these hosts keep the spoofed request headers but skip the JS
      // navigator override
      o.real = {
        hosts: this.#prefs['real-navigator'] || []
      };
      return o;
    };

    const parser = this.#prefs.parser || {};
    if (parser[s]) {
      // log('ua.parse is resolved using parser');
      return finalize(Object.assign({
        userAgent: s
      }, parser[s]));
    }

    // build ua string from the navigator object or from a custom UAParser;
    // examples: ${platform}, ${browser.version|ua-parser}
    s = s.replace(/\${([^}]+)}/g, (a, b) => {
      const key = (parent, keys) => {
        for (const key of keys) {
          parent = parent[key] || {};
        }

        return parent;
      };

      let [childs, object] = b.split('|');
      object = object || 'navigator';

      let v;
      if (object.startsWith('ua-parser')) {
        const [a, b] = object.split('@');
        object = a;

        v = key((new UAParser(b || navigator.userAgent)).getResult(), childs.split('.'));
      }
      v = v || key(navigator, childs.split('.'));
      return typeof v === 'string' ? v : 'cannot parse your ${...} replacements.';
    });
    const o = {};
    o.userAgent = s;
    o.appVersion = s
      .replace(/^Mozilla\//, '')
      .replace(/^Opera\//, '');

    const isFF = /Firefox/.test(s);
    const isCH = /Chrome/.test(s);
    const isSF = /Safari/.test(s) && isCH === false;

    if (isFF) {
      o.appVersion = '5.0 ' + o.appVersion.replace('5.0 ', '').split(/[\s;]/)[0] + ')';
    }
    const p = (new UAParser(s)).getResult();

    // platform
    if (p.os.name === 'Mac OS' || p.os.name === 'macOS') {
      o.platform = 'MacIntel';
    }
    else if (p.os.name === 'Windows') {
      o.platform = 'Win32';
    }
    else if (p.os.name === 'Android') {
      if (p.cpu.architecture) {
        o.platform = 'Linux ' + p.cpu.architecture;
      }
      else {
        o.platform = 'Linux armv81';
      }
    }
    else if (p.os.name === 'iOS') {
      o.platform = p.device.model;
    }
    else {
      // browsers on Linux, Chrome OS, and BSD report the "system machine" pair
      // of their user agent string (e.g. "Linux x86_64"), not the normalized
      // architecture of the parser ("amd64"); Chrome OS identifies as Linux
      const m = s.match(/\b(Linux|CrOS|SunOS|\w+BSD) ([A-Za-z0-9][\w.-]*)/);
      if (m) {
        o.platform = (m[1] === 'CrOS' ? 'Linux' : m[1]) + ' ' + m[2];
      }
    }
    // backup plan
    o.platform = o.platform ||
      (p.cpu.architecture ? ('Linux ' + p.cpu.architecture) : (p.os.name || ''));


    // always empty on Firefox
    o.vendor = '';
    if (isSF) {
      o.vendor = 'Apple Computer, Inc.';
    }
    else if (isFF === false) {
      o.vendor = 'Google Inc.';
    }
    o.product = p.engine.name || '';
    if (s.indexOf('Gecko') !== -1) {
      o.product = 'Gecko';
    }
    o.userAgentData = '[delete]';
    if (isFF) {
      // Firefox repeats the os part of its user agent string on Windows and
      // macOS, and returns the same value as "navigator.platform" elsewhere;
      // legacy Windows agents wrap the oscpu token in "Windows; U; ..."
      const m = s.match(/Windows NT [^;)]+(?:; (?:Win64|WOW64|x64))*|Windows; U; [^;)]+|Windows [^;)]+|(?:Intel|PPC) Mac OS X[^;)]*/);
      o.oscpu = m ? m[0].replace(/^Windows; U; /, '') : o.platform;
      o.productSub = '20100101';
      o.buildID = '20181001000000';
    }
    else {
      o.oscpu = '[delete]';
      o.buildID = '[delete]';
      o.productSub = '20030107';

      // navigator.userAgentData only exists on Chromium-based browsers
      // (Chrome >= 90); unbranded Chromium reports a two-brand list and
      // Android Chrome parses as "Mobile Chrome"
      if (this.#prefs.userAgentData && p.browser && p.browser.major) {
        if (['Opera', 'Chrome', 'Edge', 'Chromium', 'Mobile Chrome'].includes(p.browser.name) &&
            /Chrome\/\d+/.test(s)) {
          o.userAgentDataBuilder = {p, ua: s};
          delete o.userAgentData;
        }
      }
    }

    if (o.userAgent === 'empty') {
      Object.keys(o).forEach(key => {
        if (key !== 'userAgent') {
          o[key] = '';
        }
      });
    }

    return finalize(o);
  }
}

