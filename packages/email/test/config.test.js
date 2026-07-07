import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig, ConfigError } from '../dist/index.js';

const good = {
  host: 'imap.gmail.com',
  user: 'adil@adilzuberi.com',
  mailbox: 'Clip to Vault',
  pollSeconds: 60,
};

test('loads config, pulling the password from the environment', () => {
  const cfg = loadConfig(good, { COMMONPLACE_EMAIL_PASSWORD: 'app-pw-here' });
  assert.equal(cfg.host, 'imap.gmail.com');
  assert.equal(cfg.password, 'app-pw-here');
  assert.equal(cfg.port, 993, 'default port');
  assert.equal(cfg.secure, true);
});

test('honours a custom password env var name', () => {
  const cfg = loadConfig({ ...good, passwordEnv: 'MY_PW' }, { MY_PW: 'secret' });
  assert.equal(cfg.password, 'secret');
});

test('rejects a missing password with a helpful message', () => {
  assert.throws(() => loadConfig(good, {}), (e) => {
    assert.ok(e instanceof ConfigError);
    assert.match(e.message, /COMMONPLACE_EMAIL_PASSWORD/);
    return true;
  });
});

test('rejects missing host or user, and a too-fast poll', () => {
  const env = { COMMONPLACE_EMAIL_PASSWORD: 'x' };
  assert.throws(() => loadConfig({ ...good, host: '' }, env), ConfigError);
  assert.throws(() => loadConfig({ ...good, user: '' }, env), ConfigError);
  assert.throws(() => loadConfig({ ...good, pollSeconds: 1 }, env), ConfigError);
});
