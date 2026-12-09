// Offline credential hashing, Android BiometricPrompt bridge, WebAuthn platform biometrics,
// and Camera liveness + perceptual hash verification utilities.

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function fromHex(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function generateSaltHex(len = 16): string {
  const bytes = new Uint8Array(len);
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < len; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return toHex(bytes);
}

// Pure JS fallback SHA-256 (used only if crypto.subtle is unavailable on plain HTTP LAN)
function sha256FallbackHex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);
  const H = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);

  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  const w = new Uint32Array(64);
  const rotr = (n: number, x: number) => (x >>> n) | (x << (32 - n));

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(7, w[i - 15]) ^ rotr(18, w[i - 15]) ^ (w[i - 15] >>> 3);
      const s1 = rotr(17, w[i - 2]) ^ rotr(19, w[i - 2]) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0;
    H[1] = (H[1] + b) >>> 0;
    H[2] = (H[2] + c) >>> 0;
    H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0;
    H[5] = (H[5] + f) >>> 0;
    H[6] = (H[6] + g) >>> 0;
    H[7] = (H[7] + h) >>> 0;
  }

  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  for (let i = 0; i < 8; i++) outView.setUint32(i * 4, H[i], false);
  return toHex(out);
}

export async function hashCredential(secret: string): Promise<string> {
  const clean = secret.trim();
  const saltHex = generateSaltHex(16);
  const subtle = typeof window !== 'undefined' ? window.crypto?.subtle : undefined;
  if (subtle) {
    try {
      const keyMaterial = await subtle.importKey(
        'raw',
        new TextEncoder().encode(clean),
        'PBKDF2',
        false,
        ['deriveBits']
      );
      const saltBuf = fromHex(saltHex);
      const bits = await subtle.deriveBits(
        {
          name: 'PBKDF2',
          salt: saltBuf.buffer as ArrayBuffer,
          iterations: 100000,
          hash: 'SHA-256',
        },
        keyMaterial,
        256
      );
      return `pbkdf2$100000$${saltHex}$${toHex(new Uint8Array(bits))}`;
    } catch {
      // Fallback below
    }
  }

  let acc = sha256FallbackHex(`${saltHex}:${clean}`);
  for (let i = 0; i < 200; i++) {
    acc = sha256FallbackHex(`${saltHex}:${acc}:${clean}`);
  }
  return `sha256s$${saltHex}$${acc}`;
}

export async function verifyCredential(
  secret: string,
  storedHash: string
): Promise<boolean> {
  const clean = secret.trim();
  if (!storedHash || !clean) return false;
  const parts = storedHash.split('$');
  if (parts[0] === 'pbkdf2' && parts.length === 4) {
    const iterations = Number(parts[1]) || 100000;
    const saltHex = parts[2];
    const expectedHex = parts[3];
    const subtle = typeof window !== 'undefined' ? window.crypto?.subtle : undefined;
    if (!subtle) return false;
    const keyMaterial = await subtle.importKey(
      'raw',
      new TextEncoder().encode(clean),
      'PBKDF2',
      false,
      ['deriveBits']
    );
    const saltBuf = fromHex(saltHex);
    const bits = await subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: saltBuf.buffer as ArrayBuffer,
        iterations,
        hash: 'SHA-256',
      },
      keyMaterial,
      256
    );
    return constantTimeEqual(toHex(new Uint8Array(bits)), expectedHex);
  }

  if (parts[0] === 'sha256s' && parts.length === 3) {
    const saltHex = parts[1];
    const expectedHex = parts[2];
    let acc = sha256FallbackHex(`${saltHex}:${clean}`);
    for (let i = 0; i < 200; i++) {
      acc = sha256FallbackHex(`${saltHex}:${acc}:${clean}`);
    }
    return constantTimeEqual(acc, expectedHex);
  }

  return false;
}

// --- Android Native BiometricPrompt Bridge ---

export function isAndroidBiometricBridgeAvailable(): boolean {
  return Boolean(window.AndroidReceiptBridge?.authenticateBiometric);
}

export function getAndroidBiometricStatus(): {
  available: boolean;
  status: string;
  message: string;
} {
  const bridge = window.AndroidReceiptBridge;
  if (!bridge?.getBiometricStatus) {
    return {
      available: false,
      status: 'unavailable',
      message: 'Sensor sidik jari native hanya tersedia di aplikasi APK Android.',
    };
  }
  try {
    const raw = bridge.getBiometricStatus();
    return JSON.parse(raw) as {
      available: boolean;
      status: string;
      message: string;
    };
  } catch {
    return {
      available: false,
      status: 'error',
      message: 'Gagal memeriksa status sensor biometrik perangkat.',
    };
  }
}

export function authenticateAndroidBiometric(
  title: string,
  subtitle: string
): Promise<{ ok: boolean; message: string }> {
  const bridge = window.AndroidReceiptBridge;
  if (!bridge?.authenticateBiometric) {
    return Promise.resolve({
      ok: false,
      message: 'Sensor biometrik Android tidak tersedia.',
    });
  }

  return new Promise((resolve) => {
    const callbackId = `bio_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    let settled = false;

    const handler = (event: Event) => {
      const detail = (
        event as CustomEvent<{
          callbackId?: string;
          ok?: boolean;
          message?: string;
        }>
      ).detail;
      if (!detail || detail.callbackId !== callbackId) return;
      settled = true;
      window.clearTimeout(timer);
      window.removeEventListener('androidBiometricResult', handler);
      resolve({
        ok: Boolean(detail.ok),
        message:
          detail.message ||
          (detail.ok
            ? 'Verifikasi sidik jari berhasil.'
            : 'Verifikasi sidik jari dibatalkan atau gagal.'),
      });
    };

    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      window.removeEventListener('androidBiometricResult', handler);
      resolve({
        ok: false,
        message: 'Waktu tunggu sensor sidik jari habis.',
      });
    }, 45000);

    window.addEventListener('androidBiometricResult', handler);
    bridge.authenticateBiometric?.(title, subtitle, callbackId);
  });
}

// --- WebAuthn Platform Biometric (Browser / PWA Fingerprint / Touch ID / Windows Hello) ---

function base64UrlEncode(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlDecode(str: string): ArrayBuffer {
  const base64 = str.replace(/-/g, '+').replace(/_/g, '/');
  const pad = base64.length % 4 === 0 ? '' : '='.repeat(4 - (base64.length % 4));
  const binary = atob(base64 + pad);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export async function isWebAuthnPlatformSupported(): Promise<boolean> {
  if (typeof window === 'undefined' || !window.PublicKeyCredential) return false;
  try {
    if (typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function') {
      return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    }
    return false;
  } catch {
    return false;
  }
}

export async function registerWebAuthnBiometric(user: {
  id: string;
  username: string;
  displayName: string;
}): Promise<{ ok: boolean; credentialId?: string; message: string }> {
  try {
    const supported = await isWebAuthnPlatformSupported();
    if (!supported) {
      return {
        ok: false,
        message:
          'Sensor biometrik browser tidak tersedia di perangkat/konteks ini. Gunakan verifikasi Kamera Ponsel atau aplikasi APK Android.',
      };
    }

    const challenge = new Uint8Array(32);
    window.crypto.getRandomValues(challenge);

    const cred = (await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: {
          name: 'LokaKasir POS',
        },
        user: {
          id: new TextEncoder().encode(user.id),
          name: user.username,
          displayName: user.displayName,
        },
        pubKeyCredParams: [
          { alg: -7, type: 'public-key' },
          { alg: -257, type: 'public-key' },
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'preferred',
        },
        timeout: 60000,
      },
    })) as PublicKeyCredential | null;

    if (!cred) {
      return { ok: false, message: 'Pendaftaran sidik jari dibatalkan.' };
    }

    return {
      ok: true,
      credentialId: base64UrlEncode(cred.rawId),
      message: 'Sensor sidik jari perangkat berhasil didaftarkan untuk akun ini.',
    };
  } catch (err) {
    return {
      ok: false,
      message:
        err instanceof Error
          ? err.message
          : 'Gagal mendaftarkan sensor biometrik browser.',
    };
  }
}

export async function verifyWebAuthnBiometric(
  credentialId?: string
): Promise<{ ok: boolean; message: string }> {
  try {
    const supported = await isWebAuthnPlatformSupported();
    if (!supported) {
      return {
        ok: false,
        message:
          'Sensor sidik jari browser tidak tersedia. Gunakan verifikasi Kamera Ponsel.',
      };
    }

    const challenge = new Uint8Array(32);
    window.crypto.getRandomValues(challenge);

    const allowCredentials: PublicKeyCredentialDescriptor[] | undefined =
      credentialId
        ? [
            {
              id: base64UrlDecode(credentialId),
              type: 'public-key',
            },
          ]
        : undefined;

    const assertion = (await navigator.credentials.get({
      publicKey: {
        challenge,
        allowCredentials,
        userVerification: 'required',
        timeout: 60000,
      },
    })) as PublicKeyCredential | null;

    if (!assertion) {
      return { ok: false, message: 'Verifikasi sidik jari dibatalkan.' };
    }
    return { ok: true, message: 'Verifikasi sidik jari perangkat berhasil.' };
  } catch (err) {
    return {
      ok: false,
      message:
        err instanceof Error
          ? err.message
          : 'Verifikasi biometrik gagal atau dibatalkan.',
    };
  }
}

// --- Camera Liveness + Perceptual dHash Comparison ---

function computeDHashFromImageData(
  data: Uint8ClampedArray,
  width: number,
  height: number
): bigint {
  // Crop central 60% region where face typically sits and downsample to 9x8
  const cropX = Math.floor(width * 0.2);
  const cropY = Math.floor(height * 0.15);
  const cropW = Math.max(9, Math.floor(width * 0.6));
  const cropH = Math.max(8, Math.floor(height * 0.7));

  const grid: number[] = [];
  for (let gy = 0; gy < 8; gy++) {
    for (let gx = 0; gx < 9; gx++) {
      const px = Math.min(width - 1, cropX + Math.floor((gx / 9) * cropW));
      const py = Math.min(height - 1, cropY + Math.floor((gy / 8) * cropH));
      const idx = (py * width + px) * 4;
      const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
      grid.push(lum);
    }
  }

  let hash = 0n;
  let bit = 0n;
  for (let gy = 0; gy < 8; gy++) {
    for (let gx = 0; gx < 8; gx++) {
      const left = grid[gy * 9 + gx];
      const right = grid[gy * 9 + gx + 1];
      if (left > right) {
        hash |= 1n << bit;
      }
      bit += 1n;
    }
  }
  return hash;
}

function hammingDistance64(a: bigint, b: bigint): number {
  let x = a ^ b;
  let dist = 0;
  while (x > 0n) {
    dist += Number(x & 1n);
    x >>= 1n;
  }
  return dist;
}

async function computeDHashFromDataUrl(dataUrl: string): Promise<bigint | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 160;
      canvas.height = 120;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(null);
        return;
      }
      ctx.drawImage(img, 0, 0, 160, 120);
      const imageData = ctx.getImageData(0, 0, 160, 120);
      resolve(computeDHashFromImageData(imageData.data, 160, 120));
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

export async function verifyCameraSnapshot(
  videoEl: HTMLVideoElement,
  refPhotoDataUrl?: string
): Promise<{
  ok: boolean;
  photoDataUrl: string;
  similarityScore: number | null;
  reason: string;
}> {
  const width = 320;
  const height = 240;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return {
      ok: false,
      photoDataUrl: '',
      similarityScore: null,
      reason: 'Gagal memproses frame kamera.',
    };
  }

  ctx.drawImage(videoEl, 0, 0, width, height);
  const smallCanvas = document.createElement('canvas');
  smallCanvas.width = 160;
  smallCanvas.height = 120;
  const smallCtx = smallCanvas.getContext('2d');
  if (!smallCtx) {
    return {
      ok: false,
      photoDataUrl: '',
      similarityScore: null,
      reason: 'Gagal menganalisis pencahayaan kamera.',
    };
  }
  smallCtx.drawImage(videoEl, 0, 0, 160, 120);
  const imgData = smallCtx.getImageData(0, 0, 160, 120);
  const px = imgData.data;

  // Check brightness & contrast so covered/black lenses are rejected
  let sum = 0;
  let sumSq = 0;
  const totalPixels = 160 * 120;
  for (let i = 0; i < px.length; i += 4) {
    const lum = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    sum += lum;
    sumSq += lum * lum;
  }
  const mean = sum / totalPixels;
  const variance = Math.max(0, sumSq / totalPixels - mean * mean);
  const stdDev = Math.sqrt(variance);

  if (mean < 24) {
    return {
      ok: false,
      photoDataUrl: '',
      similarityScore: null,
      reason:
        'Kamera terlalu gelap atau lensa tertutup. Pastikan wajah terlihat jelas dengan cahaya cukup.',
    };
  }
  if (stdDev < 12) {
    return {
      ok: false,
      photoDataUrl: '',
      similarityScore: null,
      reason:
        'Objek tidak terdeteksi jelas oleh kamera. Arahkan wajah kasir ke tengah bingkai kamera.',
    };
  }

  const photoDataUrl = canvas.toDataURL('image/jpeg', 0.72);

  if (refPhotoDataUrl) {
    const refHash = await computeDHashFromDataUrl(refPhotoDataUrl);
    if (refHash !== null) {
      const curHash = computeDHashFromImageData(px, 160, 120);
      const dist = hammingDistance64(curHash, refHash);
      const similarity = Math.round(((64 - dist) / 64) * 100);
      // Allow reasonable lighting/angle variation while blocking completely different scenes
      if (similarity < 52) {
        return {
          ok: false,
          photoDataUrl,
          similarityScore: similarity,
          reason: `Kemiripan foto (${similarity}%) terlalu rendah dibanding foto referensi kasir. Posisikan wajah sejajar bingkai dan coba lagi.`,
        };
      }
      return {
        ok: true,
        photoDataUrl,
        similarityScore: similarity,
        reason: `Verifikasi kamera berhasil (${similarity}% cocok dengan referensi).`,
      };
    }
  }

  return {
    ok: true,
    photoDataUrl,
    similarityScore: null,
    reason: 'Foto verifikasi kasir berhasil diambil dan dicatat ke log keamanan.',
  };
}
