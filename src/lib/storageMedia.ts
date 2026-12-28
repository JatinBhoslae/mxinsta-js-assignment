import { api } from '@/integrations/api/client';

const getStoragePath = (url: string, bucket: string) => {
  if (!url || url.startsWith('data:') || url.startsWith('blob:')) return null;

  try {
    const path = decodeURIComponent(new URL(url).pathname);
    const publicPrefix = `/storage/v1/object/public/${bucket}/`;
    const signedPrefix = `/storage/v1/object/sign/${bucket}/`;

    if (path.includes(publicPrefix)) return path.split(publicPrefix)[1];
    if (path.includes(signedPrefix)) return path.split(signedPrefix)[1];
  } catch {
    if (url.startsWith(`${bucket}/`)) return url.slice(bucket.length + 1);
  }

  return null;
};

export const createSignedStorageUrl = async (bucket: string, url: string | null | undefined) => {
  if (!url) return url ?? null;

  const path = getStoragePath(url, bucket);
  if (!path) return url;

  try {
    const { data, error } = await api.storage.from(bucket).createSignedUrl(path, 60 * 60);
    if (error || !data?.signedUrl) return url;
    return data.signedUrl;
  } catch {
    return url;
  }
};

export const signStorageUrls = async <T extends Record<string, any>>(
  bucket: string,
  items: T[],
  key: keyof T
) => {
  return Promise.all(
    items.map(async item => ({
      ...item,
      [key]: await createSignedStorageUrl(bucket, item[key]),
    }))
  );
};
