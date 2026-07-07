import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanEmailHtml, htmlToMarkdown } from '../dist/index.js';

test('strips 1x1 tracking pixels', () => {
  const html = `<p>Hi</p><img src="https://track.example/open?id=abc" width="1" height="1" alt="">`;
  const cleaned = cleanEmailHtml(html);
  assert.ok(!cleaned.includes('<img'), 'tracking pixel should be removed');
  assert.ok(cleaned.includes('Hi'));
});

test('strips zero-size and hidden tracking images', () => {
  const zero = cleanEmailHtml(`<img src="x" width="0" height="0">`);
  assert.equal(zero.trim(), '');
  const hidden = cleanEmailHtml(`<img src="x" style="display:none" width="600">`);
  assert.equal(hidden.trim(), '');
});

test('keeps real content images', () => {
  const html = `<img src="https://cdn.example/hero.png" width="600" height="300" alt="Hero">`;
  const cleaned = cleanEmailHtml(html);
  assert.ok(cleaned.includes('hero.png'), 'a real image survives');
});

test('strips inline styles, class attrs, script and style blocks', () => {
  const html = `
    <style>.x{color:red}</style>
    <script>track()</script>
    <p style="color:red" class="lead">Body</p>`;
  const cleaned = cleanEmailHtml(html);
  assert.ok(!/style=/.test(cleaned), 'inline style attr removed');
  assert.ok(!/class=/.test(cleaned), 'class attr removed');
  assert.ok(!/<style/.test(cleaned), 'style block removed');
  assert.ok(!/<script/.test(cleaned), 'script block removed');
  assert.ok(cleaned.includes('Body'));
});

test('converts cleaned HTML to tidy markdown', () => {
  const html = `<h1>Weekly</h1><p>Read <a href="https://ex.com">this</a>.</p>
    <img src="https://t.example/o.gif" width="1" height="1">`;
  const md = htmlToMarkdown(html);
  assert.match(md, /^# Weekly/m);
  assert.match(md, /\[this\]\(https:\/\/ex\.com\)/);
  assert.ok(!md.includes('o.gif'), 'no tracking pixel in markdown');
  assert.ok(!/\n{3,}/.test(md), 'no runs of blank lines');
});
