// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Preload: refuse outbound fetch and HTTP. Local 127.0.0.1 stays allowed for tests that bind a server.
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';

const local = (host) => !host || host === '127.0.0.1' || host === 'localhost' || host === '::1';

const origFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = String(input?.url || input);
  if (!/^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])/i.test(url)) {
    throw new Error(`offline-suite blocked fetch ${url}`);
  }
  return origFetch(input, init);
};

function wrap(mod) {
  const orig = mod.request;
  mod.request = function request(options, ...rest) {
    const host = typeof options === 'string' ? new URL(options).hostname : (options?.hostname || options?.host || '');
    if (!local(String(host).replace(/:\d+$/, ''))) {
      throw new Error(`offline-suite blocked request ${host}`);
    }
    return orig.call(this, options, ...rest);
  };
}
wrap(http);
wrap(https);

const origConnect = net.connect;
net.connect = function connect(...args) {
  const opt = args[0];
  const host = typeof opt === 'object' ? (opt.host || opt.hostname) : (typeof args[1] === 'string' ? args[1] : '');
  if (host && !local(String(host))) throw new Error(`offline-suite blocked connect ${host}`);
  return origConnect.apply(this, args);
};
