import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isRichTextEmpty,
  parseRichTextNodes,
  sanitizeRichTextHtml,
  stripRichTextToPlain,
} from './richText';

test('sanitizeRichTextHtml preserves safe formatting tags and alignment while stripping XSS payloads', () => {
  const dirty =
    '<p style="text-align: center; color: red" onclick="alert(1)">Hitung <b>2<sup>3</sup></b> + H<sub>2</sub>O</p>' +
    '<script>alert("xss")</script>' +
    '<img src="x" onerror="steal()" />' +
    '<ul><li>Opsi <i>pertama</i></li><li><u>Kedua</u></li></ul>';

  const clean = sanitizeRichTextHtml(dirty);
  assert.match(clean, /<p style="text-align: center">Hitung <b>2<sup>3<\/sup><\/b> \+ H<sub>2<\/sub>O<\/p>/);
  assert.match(clean, /<ul><li>Opsi <i>pertama<\/i><\/li><li><u>Kedua<\/u><\/li><\/ul>/);
  assert.equal(clean.includes('script'), false);
  assert.equal(clean.includes('alert'), false);
  assert.equal(clean.includes('onerror'), false);
  assert.equal(clean.includes('onclick'), false);
  assert.equal(clean.includes('<img'), false);
});

test('stripRichTextToPlain extracts readable plain text and detects empty editor markup', () => {
  assert.equal(isRichTextEmpty(''), true);
  assert.equal(isRichTextEmpty('<p><br></p>'), true);
  assert.equal(isRichTextEmpty('<div>&nbsp;  </div>'), true);
  assert.equal(isRichTextEmpty('<p>Sel tumbuhan memiliki <strong>dinding sel</strong>.</p>'), false);

  assert.equal(
    stripRichTextToPlain('<p>Sel tumbuhan</p><p>memiliki <b>dinding sel</b> dan <i>kloroplas</i>.</p>'),
    'Sel tumbuhan memiliki dinding sel dan kloroplas.',
  );
});

test('parseRichTextNodes preserves line breaks on legacy plain text prompts', () => {
  const nodes = parseRichTextNodes('Baris pertama\nBaris kedua');
  assert.equal(nodes.length, 3);
  assert.deepEqual(nodes[0], { type: 'text', text: 'Baris pertama' });
  assert.deepEqual(nodes[1], { type: 'element', tag: 'br', children: [] });
  assert.deepEqual(nodes[2], { type: 'text', text: 'Baris kedua' });
});
