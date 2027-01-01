/**
 * Websites that open as tabs inside FRIDAY's golden home.
 *
 * They are ordinary web pages in their own storage ("persist:friday-tabs"),
 * with no preload, no Node and no way to FRIDAY's local server. The page that
 * hosts them is only ever FRIDAY's own renderer.
 */
'use strict';

const PARTITION = 'persist:friday-tabs';
const isWeb = (url) => /^https?:\/\//i.test(String(url || ''));

/** This computer itself: FRIDAY's server and whatever else listens here is not for web pages. */
function isThisComputer(url) {
  try {
    const host = new URL(url).hostname.replace(/^\[|\]$/g, '').toLowerCase();
    return host === 'localhost' || host.endsWith('.localhost') || host === '0.0.0.0' || host === '::1' || host === '::' || /^127\./.test(host) || /^::ffff:(127\.|7f)/.test(host);
  } catch {
    return true;
  }
}

/** The checks for a new <webview>. Returns false when it must not be created. */
function guardWebview(webPreferences, params) {
  delete webPreferences.preload;
  delete webPreferences.preloadURL;
  Object.assign(webPreferences, { nodeIntegration: false, nodeIntegrationInSubFrames: false, contextIsolation: true, sandbox: true, webSecurity: true, webviewTag: false, allowRunningInsecureContent: false });
  return params.partition === PARTITION && isWeb(params.src) && !isThisComputer(params.src);
}

let prepared = false;
function prepareSession(session) {
  if (prepared) return;
  prepared = true;
  const ses = session.fromPartition(PARTITION);
  // Sites serve their normal pages to a normal Chrome name.
  ses.setUserAgent(ses.getUserAgent().replace(/\s(?:Electron|MYRAA|FRIDAY|myraa[\w-]*)\/\S+/gi, ''));
  ses.webRequest.onBeforeRequest((details, done) => done({ cancel: /^(?:https?|wss?):/i.test(details.url) && isThisComputer(details.url) }));
  const allowed = new Set(['fullscreen', 'clipboard-sanitized-write']);
  ses.setPermissionCheckHandler((_contents, permission) => allowed.has(permission));
  ses.setPermissionRequestHandler((_contents, permission, done) => done(allowed.has(permission)));
}

/** Lets `win` show web tabs. */
function installFridayTabs(win, session) {
  prepareSession(session);
  win.webContents.on('will-attach-webview', (event, webPreferences, params) => {
    if (!guardWebview(webPreferences, params)) event.preventDefault();
  });
  win.webContents.on('did-attach-webview', (_event, contents) => {
    // A link that wants a new window opens in the same tab.
    contents.setWindowOpenHandler(({ url }) => {
      if (isWeb(url) && !isThisComputer(url)) setImmediate(() => { if (!contents.isDestroyed()) contents.loadURL(url).catch(() => undefined); });
      return { action: 'deny' };
    });
    contents.on('will-navigate', (event, url) => { if (!isWeb(url || event.url)) event.preventDefault(); });
  });
}

module.exports = { PARTITION, guardWebview, isThisComputer, installFridayTabs };
