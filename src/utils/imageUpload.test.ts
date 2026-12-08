import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hasValidImageMagicBytes,
  MAX_QUESTION_IMAGE_BYTES,
  validateQuestionImageMeta,
} from './imageUpload';

test('validateQuestionImageMeta accepts valid image types up to 5 MB', () => {
  assert.deepEqual(
    validateQuestionImageMeta({ name: 'diagram.png', type: 'image/png', size: 1024 * 500 }),
    { valid: true },
  );
  assert.deepEqual(
    validateQuestionImageMeta({ name: 'photo.JPG', type: 'image/jpeg', size: MAX_QUESTION_IMAGE_BYTES }),
    { valid: true },
  );
  assert.deepEqual(
    validateQuestionImageMeta({ name: 'grafik.webp', type: 'image/webp', size: 2048 }),
    { valid: true },
  );
  assert.deepEqual(
    validateQuestionImageMeta({ name: 'vector.svg', type: 'image/svg+xml', size: 1500 }),
    { valid: true },
  );
});

test('validateQuestionImageMeta rejects files over 5 MB and non-image files', () => {
  const tooLarge = validateQuestionImageMeta({
    name: 'huge.png',
    type: 'image/png',
    size: MAX_QUESTION_IMAGE_BYTES + 1,
  });
  assert.equal(tooLarge.valid, false);
  assert.match(tooLarge.error || '', /5 MB/);

  const pdfFile = validateQuestionImageMeta({
    name: 'soal.pdf',
    type: 'application/pdf',
    size: 50000,
  });
  assert.equal(pdfFile.valid, false);
  assert.match(pdfFile.error || '', /bukan gambar/i);

  const renamedExe = validateQuestionImageMeta({
    name: 'malware.exe',
    type: 'image/png',
    size: 2000,
  });
  assert.equal(renamedExe.valid, false);

  const excelFile = validateQuestionImageMeta({
    name: 'template.xlsx',
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    size: 5000,
  });
  assert.equal(excelFile.valid, false);
});

test('hasValidImageMagicBytes verifies authentic image headers and rejects spoofed text files', () => {
  const pngHeader = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.equal(hasValidImageMagicBytes(pngHeader, 'image/png'), true);

  const jpegHeader = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
  assert.equal(hasValidImageMagicBytes(jpegHeader, 'image/jpeg'), true);

  const spoofedPng = new TextEncoder().encode('%PDF-1.7 fake image content');
  assert.equal(hasValidImageMagicBytes(spoofedPng, 'image/png'), false);

  const svgContent = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
  assert.equal(hasValidImageMagicBytes(svgContent, 'image/svg+xml'), true);
});
