export const MAX_QUESTION_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
  'image/bmp',
  'image/svg+xml',
] as const;

export const ALLOWED_IMAGE_EXTENSIONS = [
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.bmp',
  '.svg',
] as const;

export interface ImageFileMeta {
  name: string;
  type: string;
  size: number;
}

export interface ImageValidationResult {
  valid: boolean;
  error?: string;
}

function getLowerExtension(fileName: string): string {
  const dotIdx = fileName.lastIndexOf('.');
  if (dotIdx < 0) return '';
  return fileName.slice(dotIdx).toLowerCase();
}

export function validateQuestionImageMeta(file: ImageFileMeta): ImageValidationResult {
  const mime = (file.type || '').trim().toLowerCase();
  const ext = getLowerExtension(file.name || '');

  const hasValidMime = mime !== '' && (ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(mime);
  const hasValidExt = ext !== '' && (ALLOWED_IMAGE_EXTENSIONS as readonly string[]).includes(ext);

  if (mime && !mime.startsWith('image/')) {
    return {
      valid: false,
      error: 'File yang diunggah bukan gambar. Gunakan format PNG, JPG, JPEG, WEBP, GIF, BMP, atau SVG.',
    };
  }

  if (mime && !hasValidMime) {
    return {
      valid: false,
      error: 'Format gambar tidak didukung. Gunakan PNG, JPG, JPEG, WEBP, GIF, BMP, atau SVG.',
    };
  }

  if (!mime && !hasValidExt) {
    return {
      valid: false,
      error: 'File yang diunggah bukan jenis gambar yang valid.',
    };
  }

  if (ext && !hasValidExt) {
    return {
      valid: false,
      error: 'Ekstensi file bukan gambar yang didukung (PNG, JPG, JPEG, WEBP, GIF, BMP, SVG).',
    };
  }

  if (!Number.isFinite(file.size) || file.size <= 0) {
    return {
      valid: false,
      error: 'File gambar kosong atau tidak dapat dibaca.',
    };
  }

  if (file.size > MAX_QUESTION_IMAGE_BYTES) {
    return {
      valid: false,
      error: 'Ukuran gambar melebihi batas maksimal 5 MB.',
    };
  }

  return { valid: true };
}

/**
 * Verifies the raw binary signature (magic bytes) so non-image files renamed to .png/.jpg are rejected.
 */
export function hasValidImageMagicBytes(bytes: Uint8Array, mimeOrExt: string): boolean {
  if (bytes.length < 4) return false;

  const isSvg = mimeOrExt.toLowerCase().includes('svg');
  if (isSvg) {
    const head = new TextDecoder('utf-8', { fatal: false }).decode(bytes.slice(0, 512)).toLowerCase();
    return head.includes('<svg');
  }

  // PNG: 89 50 4E 47
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return true;
  }
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return true;
  }
  // GIF: GIF8
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) {
    return true;
  }
  // BMP: BM
  if (bytes[0] === 0x42 && bytes[1] === 0x4d) {
    return true;
  }
  // WEBP: RIFF....WEBP
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return true;
  }

  return false;
}

export async function readValidatedQuestionImage(
  file: File,
): Promise<{ ok: true; dataUrl: string } | { ok: false; error: string }> {
  const metaCheck = validateQuestionImageMeta({
    name: file.name,
    type: file.type,
    size: file.size,
  });
  if (!metaCheck.valid) {
    return { ok: false, error: metaCheck.error || 'File gambar tidak valid.' };
  }

  try {
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    if (!hasValidImageMagicBytes(bytes, file.type || file.name)) {
      return {
        ok: false,
        error: 'Isi file bukan gambar asli yang valid. Pastikan file benar-benar berformat gambar.',
      };
    }

    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string' && reader.result.startsWith('data:image/')) {
          resolve(reader.result);
        } else {
          reject(new Error('Format data URL gambar tidak valid'));
        }
      };
      reader.onerror = () => reject(new Error('Gagal membaca file gambar'));
      reader.readAsDataURL(file);
    });

    return { ok: true, dataUrl };
  } catch {
    return { ok: false, error: 'Gagal memproses file gambar.' };
  }
}
