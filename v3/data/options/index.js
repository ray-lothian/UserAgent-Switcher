'use strict';

// localization
document.querySelectorAll('[data-localize]').forEach(e => {
  const ref = e.dataset.localize;
  const translated = uiLanguage.getMessage(ref);
  if (translated) {
    e.textContent = translated;
  }
});
document.querySelectorAll('[data-localized-title]').forEach(e => {
  const ref = e.dataset.localizedTitle;
  const translated = uiLanguage.getMessage(ref);
  if (translated) {
    e.title = translated;
  }
});

function notify(msg, period = 750, c = () => {}) {
  // Update status to let user know options were saved.
  const status = document.getElementById('status');
  status.textContent = msg;
  clearTimeout(notify.id);
  notify.id = setTimeout(() => {
    status.textContent = '';
    c();
  }, period);
}

function prepare(str) {
  return str.split(/\s*,\s*/)
    .map(s => s.replace('http://', '')
      .replace('https://', '').split('/')[0].trim())
    .filter((h, i, l) => h && l.indexOf(h) === i);
}

function save() {
  let custom = {};
  const c = document.getElementById('custom').value;
  try {
    custom = JSON.parse(c);
  }
  catch (e) {
    window.setTimeout(() => {
      notify('Custom JSON error: ' + e.message, 5000);
      alert('Custom JSON error: ' + e.message);
      document.getElementById('custom').value = c;
    }, 1000);
  }

  let parser = {};
  const p = document.getElementById('parser').value;
  try {
    parser = JSON.parse(p);
  }
  catch (e) {
    window.setTimeout(() => {
      notify('Parser JSON error: ' + e.message, 5000);
      alert('Parser JSON error: ' + e.message);
      document.getElementById('parser').value = p;
    }, 1000);
  }

  const oss = document.getElementById('popular-oss').value.split(/\s*,\s*/).filter((s, i, l) => {
    return s && l.indexOf(s) === i;
  });
  if (oss.length === 0) {
    oss.push('Windows');
  }
  const browsers = document.getElementById('popular-browsers').value.split(/\s*,\s*/).filter((s, i, l) => {
    return s && l.indexOf(s) === i;
  });
  if (browsers.length === 0) {
    browsers.push('Chrome');
  }

  chrome.storage.local.set({
    'userAgentData': document.getElementById('userAgentData').checked,
    'pageContextMenus': document.getElementById('pageContextMenus').checked,
    'blacklist': prepare(document.getElementById('blacklist').value),
    'whitelist': prepare(document.getElementById('whitelist').value),
    custom,
    parser,
    'mode': document.querySelector('[name="mode"]:checked').value,
    'protected': document.getElementById('protected').value.split(/\s*,\s*/).filter(s => s.length > 4),
    'exempt': document.getElementById('exempt').value.split(/\s*,\s*/).filter(s => s.length > 4),
    'real-navigator': prepare(document.getElementById('real-navigator').value).map(h => h.toLowerCase()),
    'remote-address': document.getElementById('remote-address').value,
    'user-styling': document.getElementById('user-styling').value,
    'popular-oss': oss,
    'popular-browsers': browsers
  }, () => {
    restore();
    notify(uiLanguage.getMessage('optionsSaved'));

    chrome.contextMenus.update(document.querySelector('[name="mode"]:checked').value, {
      checked: true
    });
  });
}

function restore() {
  chrome.storage.local.get({
    'userAgentData': true,
    'pageContextMenus': false,
    'mode': 'blacklist',
    'whitelist': [],
    'blacklist': [],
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
    'remote-address': '',
    'user-styling': '',
    'popular-oss': ['Windows', 'Mac OS', 'Linux', 'Chromium OS', 'Android'],
    'popular-browsers': ['Internet Explorer', 'Safari', 'Chrome', 'Firefox', 'Opera', 'Edge', 'Vivaldi']
  }, prefs => {
    document.getElementById('userAgentData').checked = prefs.userAgentData;
    document.getElementById('pageContextMenus').checked = prefs.pageContextMenus;
    document.querySelector(`[name="mode"][value="${prefs.mode}"`).checked = true;
    document.getElementById('blacklist').value = prefs.blacklist.join(', ');
    document.getElementById('whitelist').value = prefs.whitelist.join(', ');
    document.getElementById('custom').value = JSON.stringify(prefs.custom, null, 2);
    document.getElementById('parser').value = JSON.stringify(prefs.parser, null, 2);
    document.getElementById('protected').value = prefs.protected.join(', ');
    document.getElementById('exempt').value = prefs.exempt.join(', ');
    document.getElementById('real-navigator').value = prefs['real-navigator'].join(', ');
    document.getElementById('remote-address').value = prefs['remote-address'];
    document.getElementById('remote-address').dispatchEvent(new Event('input'));
    document.getElementById('user-styling').value = prefs['user-styling'];
    document.getElementById('popular-oss').value = prefs['popular-oss'].join(', ');
    document.getElementById('popular-browsers').value = prefs['popular-browsers'].join(', ');
  });
}
document.addEventListener('DOMContentLoaded', restore);
document.getElementById('save').addEventListener('click', save);

document.getElementById('sample').addEventListener('click', e => {
  e.preventDefault();

  document.getElementById('custom').value = JSON.stringify({
    'www.google.com': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_13_1) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/63.0.3239.84 Safari/537.36',
    'www.bing.com, www.yahoo.com, www.wikipedia.org': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:57.0) Gecko/20100101 Firefox/57.0',
    'example.com': ['random-useragent-1', 'random-user-agent-2'],
    '*': 'useragent-for-all-hostnames'
  }, null, 2);
});

document.getElementById('sample-2').addEventListener('click', e => {
  e.preventDefault();

  document.getElementById('parser').value = JSON.stringify({
    'my-custom-useragent': {
      'appVersion': 'custom app version',
      'platform': 'custom platform',
      'vendor': '[delete]',
      'product': 'custom product',
      'oscpu': 'custom oscpu',
      'custom-variable': 'this is a custom variable'
    }
  }, null, 2);
});

document.getElementById('donate').addEventListener('click', () => {
  chrome.tabs.create({
    url: chrome.runtime.getManifest().homepage_url + '?rd=donate'
  });
});

document.getElementById('reset').addEventListener('click', e => {
  if (e.detail === 1) {
    notify(uiLanguage.getMessage('dbReset'));
  }
  else {
    localStorage.clear();
    chrome.storage.local.clear(() => {
      chrome.runtime.reload();
      window.close();
    });
  }
});

document.getElementById('help').addEventListener('click', () => {
  chrome.tabs.create({
    url: chrome.runtime.getManifest().homepage_url
  });
});

// export
document.getElementById('export').addEventListener('click', e => {
  const guid = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = Math.random() * 16 | 0;
    const v = c == 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });

  chrome.storage.local.get(null, prefs => {
    for (const key of Object.keys(prefs)) {
      if (key && key.startsWith('cache.')) {
        delete prefs[key];
      }
    }
    const text = JSON.stringify(Object.assign({}, prefs, {
      'json-guid': guid,
      'json-forced': false
    }), null, e.shiftKey ? '' : '  ');
    const blob = new Blob([text], {type: 'application/json'});
    const objectURL = URL.createObjectURL(blob);
    Object.assign(document.createElement('a'), {
      href: objectURL,
      type: 'application/json',
      download: 'useragent-switcher-preferences.json'
    }).dispatchEvent(new MouseEvent('click'));
    setTimeout(() => URL.revokeObjectURL(objectURL));
  });
});
// import
document.getElementById('import').addEventListener('click', () => {
  const input = document.createElement('input');
  input.style.display = 'none';
  input.type = 'file';
  input.accept = '.json';
  input.acceptCharset = 'utf-8';

  document.body.appendChild(input);
  input.initialValue = input.value;
  input.onchange = readFile;
  input.click();

  function readFile() {
    if (input.value !== input.initialValue) {
      const file = input.files[0];
      if (file.size > 100e6) {
        console.warn('100MB backup? I don\'t believe you.');
        return;
      }
      const reader = new FileReader();
      reader.onloadend = event => {
        input.remove();
        let json;
        try {
          json = JSON.parse(event.target.result);
        }
        catch (e) {
          notify('Import JSON error: ' + e.message, 5000);
          return;
        }
        if (json === null || typeof json !== 'object' || Array.isArray(json)) {
          notify('Import JSON error: expected a preference object', 5000);
          return;
        }
        const {prefs} = sanitizePrefs(json, 'import');
        if (prefs['remote-address']) {
          const proceed = window.confirm(
            'The imported file sets the remote configuration server to:\n\n' +
            prefs['remote-address'] +
            '\n\nAllow this extension to fetch preferences from it on every startup?'
          );
          if (!proceed) {
            delete prefs['remote-address'];
          }
        }
        chrome.storage.local.clear(() => {
          chrome.storage.local.set(prefs, () => {
            window.close();
            chrome.runtime.reload();
          });
        });
      };
      reader.readAsText(file, 'utf-8');
    }
  }
});

/* toggle */
document.getElementById('toggle-blacklist-desc').addEventListener('click', () => {
  document.querySelector('[for="toggle-blacklist-desc"]').classList.toggle('hidden');
});
document.getElementById('toggle-whitelist-desc').addEventListener('click', () => {
  document.querySelector('[for="toggle-whitelist-desc"]').classList.toggle('hidden');
});
document.getElementById('toggle-custom-desc').addEventListener('click', () => {
  document.querySelector('[for="toggle-custom-desc"]').classList.toggle('hidden');
});
document.getElementById('toggle-protected-desc').addEventListener('click', () => {
  document.querySelector('[for="toggle-protected-desc"]').classList.toggle('hidden');
});
document.getElementById('toggle-exempt-desc').addEventListener('click', () => {
  document.querySelector('[for="toggle-exempt-desc"]').classList.toggle('hidden');
});
document.getElementById('toggle-real-navigator-desc').addEventListener('click', () => {
  document.querySelector('[for="toggle-real-navigator-desc"]').classList.toggle('hidden');
});
document.getElementById('toggle-parser-desc').addEventListener('click', () => {
  document.querySelector('[for="toggle-parser-desc"]').classList.toggle('hidden');
});

// links
for (const a of [...document.querySelectorAll('[data-href]')]) {
  if (a.hasAttribute('href') === false) {
    a.href = chrome.runtime.getManifest().homepage_url + '#' + a.dataset.href;
  }
}

// Remote update
document.getElementById('remote-address').oninput = e => {
  try {
    new URL(e.target.value);
    document.getElementById('update').disabled = false;
  }
  catch (e) {
    document.getElementById('update').disabled = true;
  }
};
document.getElementById('update').onclick = () => chrome.runtime.sendMessage({
  method: 'update-from-remote',
  href: document.getElementById('remote-address').value
}, resp => {
  if (resp === true) {
    notify('Updated, refreshing options page...', 1200, () => {
      location.reload();
    });
  }
  else {
    alert(resp);
  }
});

fetch('/data/popup/map.json').then(r => r.json()).then(o => {
  for (const browser of o.browser) {
    const option = document.createElement('option');
    option.value = option.textContent = browser;
    document.getElementById('popular-browsers-selector').append(option);
  }
  for (const os of o.os) {
    const option = document.createElement('option');
    option.value = option.textContent = os;
    document.getElementById('popular-oss-selector').append(option);
  }
});
document.getElementById('popular-browsers-selector').onchange = e => {
  const editor = document.getElementById('popular-browsers');
  if (e.target.value) {
    const v = editor.value;
    editor.value += (v ? ', ' : '') + e.target.value;
  }
  e.target.value = '';
};
document.getElementById('popular-oss-selector').onchange = e => {
  const editor = document.getElementById('popular-oss');
  if (e.target.value) {
    const v = editor.value;
    editor.value += (v ? ', ' : '') + e.target.value;
  }
  e.target.value = '';
};
