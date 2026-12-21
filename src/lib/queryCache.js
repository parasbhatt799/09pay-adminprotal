// Shared in-memory Stale-While-Revalidate cache + in-flight request deduplication
// Eliminates "Loading..." flashes when switching tabs or reopening tables.

const cacheStore = new Map();
const inFlightStore = new Map();

export function makeCacheKey(namespace, params = null) {
  if (!params || typeof params !== 'object') {
    return String(namespace);
  }
  const sorted = Object.keys(params)
    .sort()
    .reduce((acc, k) => {
      const val = params[k];
      if (val !== undefined) acc[k] = val;
      return acc;
    }, {});
  return `${namespace}:${JSON.stringify(sorted)}`;
}

export function getCache(key) {
  const entry = cacheStore.get(key);
  return entry ? entry.data : undefined;
}

export function hasFreshCache(key, maxAgeMs = 15000) {
  const entry = cacheStore.get(key);
  if (!entry) return false;
  return Date.now() - entry.updatedAt < maxAgeMs;
}

export function setCache(key, data) {
  cacheStore.set(key, { data, updatedAt: Date.now() });
  return data;
}

export function invalidateCache(prefix) {
  if (!prefix) {
    cacheStore.clear();
    return;
  }
  for (const key of cacheStore.keys()) {
    if (key.startsWith(prefix)) {
      cacheStore.delete(key);
    }
  }
}

export function clearAllCache() {
  cacheStore.clear();
  inFlightStore.clear();
}

export function dedupeRequest(key, fetcher) {
  if (inFlightStore.has(key)) {
    return inFlightStore.get(key);
  }
  const promise = Promise.resolve()
    .then(() => fetcher())
    .finally(() => {
      inFlightStore.delete(key);
    });
  inFlightStore.set(key, promise);
  return promise;
}

export async function prefetchCached(key, fetcher, { maxAgeMs = 20000 } = {}) {
  if (hasFreshCache(key, maxAgeMs)) {
    return getCache(key);
  }
  return dedupeRequest(`prefetch:${key}`, async () => {
    const data = await fetcher();
    if (data !== undefined) {
      setCache(key, data);
    }
    return data;
  });
}

// Compress uploaded QR images on client canvas so QR list payloads stay tiny & fast
export function compressImageToDataUrl(file, { maxDimension = 640, quality = 0.82 } = {}) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.onload = () => {
      const rawDataUrl = reader.result;
      // Keep already-small images (< 120 KB) untouched for crispest QR rendering
      if (file.size <= 120 * 1024) {
        resolve(rawDataUrl);
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(rawDataUrl);
      img.onload = () => {
        try {
          let { width, height } = img;
          if (width > maxDimension || height > maxDimension) {
            const scale = Math.min(maxDimension / width, maxDimension / height);
            width = Math.max(1, Math.round(width * scale));
            height = Math.max(1, Math.round(height * scale));
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          const compressed = canvas.toDataURL('image/jpeg', quality);
          resolve(compressed.length < rawDataUrl.length ? compressed : rawDataUrl);
        } catch {
          resolve(rawDataUrl);
        }
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  });
}
