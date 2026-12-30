/**
 * The HTTP face of one fake Drive, as far as the real client speaks it: list, download, multipart
 * and resumable uploads, delete. `src/` may not import the one in `e2e/drive/`.
 */
import type { DriveProperties } from '../../sync/drive-port';
import type { FakeDrive, FakeStoredFile } from '../../testing/fake-drive';

interface Metadata {
  name?: string;
  properties?: DriveProperties;
}

const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json' },
  });

const resource = (file: Omit<FakeStoredFile, 'text'>) => ({
  id: file.id,
  name: file.name,
  headRevisionId: file.revision,
  createdTime: file.createdTime,
  size: String(file.size),
  properties: file.properties,
});

/** The two parts of a `multipart/related` body: the metadata, then the content. */
function multipart(body: string, contentType: string) {
  const boundary = contentType.split('boundary=')[1]?.replaceAll('"', '') ?? '';
  const [metadata = '', text = ''] = body
    .split(`--${boundary}`)
    .slice(1, 3)
    .map((part) => part.slice(part.indexOf('\r\n\r\n') + 4, part.lastIndexOf('\r\n')));
  return { metadata: JSON.parse(metadata) as Metadata, text };
}

export function answerDrive(drive: FakeDrive) {
  /** Resumable uploads that are open: the file to replace, if any, and the metadata. */
  const uploads = new Map<string, { id: string | undefined; metadata: Metadata }>();

  async function write(id: string | undefined, metadata: Metadata, text: string) {
    const properties = metadata.properties ?? {};
    const result = id
      ? await drive.update(id, properties, text)
      : await drive.create(metadata.name ?? '', properties, text);
    return result.ok ? json(resource(result.value)) : json({}, 404);
  }

  return async (method: string, url: URL, contentType: string, body: string) => {
    const id = url.pathname.split('/files/')[1];
    const uploadType = url.searchParams.get('uploadType');
    if (method === 'PUT') {
      const upload = uploads.get(url.searchParams.get('upload_id') ?? '');
      return upload ? write(upload.id, upload.metadata, body) : json({}, 404);
    }
    if (uploadType === 'resumable') {
      const key = `up-${String(uploads.size + 1)}`;
      uploads.set(key, { id, metadata: JSON.parse(body) as Metadata });
      url.searchParams.set('upload_id', key);
      return new Response('', { status: 200, headers: { location: url.href } });
    }
    if (uploadType === 'multipart') {
      const { metadata, text } = multipart(body, contentType);
      return write(id, metadata, text);
    }
    if (method === 'DELETE') {
      await drive.remove(id ?? '');
      return new Response(null, { status: 204 });
    }
    if (method === 'GET' && !id) return json({ files: drive.files().map(resource) });
    const file = drive.files().find((one) => one.id === id);
    if (method === 'GET' && file) return new Response(file.text, { status: 200 });
    return json({}, 404);
  };
}
