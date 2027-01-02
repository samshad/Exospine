/**
 * The two requests of an Attachment that may take long: they end when no byte has moved for a
 * while, not after a time for the whole file.
 */
import {
  ANSWER_WAIT_MS,
  driveAddress,
  type DriveExchange,
  type DriveReply,
  type DriveRequestDeps,
  requestInit,
} from './drive-request';

interface Running<T> {
  readonly done: Promise<T>;
  /** Aborts the request. */
  readonly stop: () => void;
}

/**
 * The answer of the request `start` sends, or null when `signal` aborts or no `beat` comes in
 * time. `start` runs at once, and not at all when `signal` has aborted already.
 */
function whileMoving<T>(
  signal: AbortSignal,
  start: (beat: () => void) => Running<T>,
): Promise<T | null> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      resolve(null);
      return;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    let over = false;
    const sent: { stop?: () => void } = {};
    const close = () => {
      over = true;
      clearTimeout(timer);
      signal.removeEventListener('abort', giveUp);
    };
    const giveUp = () => {
      close();
      resolve(null);
      sent.stop?.();
    };
    const beat = () => {
      if (over) return;
      clearTimeout(timer);
      timer = setTimeout(giveUp, ANSWER_WAIT_MS);
    };
    signal.addEventListener('abort', giveUp);
    beat();
    let running: Running<T>;
    try {
      running = start(beat);
    } catch (reason) {
      // Nothing runs, so no timer and no listener may stay.
      close();
      throw reason;
    }
    sent.stop = running.stop;
    running.done.then(
      (value) => {
        close();
        resolve(value);
      },
      (reason: unknown) => {
        close();
        reject(reason instanceof Error ? reason : new Error('request failed'));
      },
    );
  });
}

/** The whole file in one `PUT`. `XMLHttpRequest`, because `fetch` tells no upload progress. */
export function putFile(
  xhr: () => XMLHttpRequest,
  url: string,
  file: Blob,
  report: (sent: number) => void,
  signal: AbortSignal,
): DriveExchange<DriveReply> {
  return async (bearer, mayStart) => {
    if (!mayStart()) return 'refused';
    return whileMoving<DriveReply | null>(signal, (beat) => {
      const request = xhr();
      let sent = 0;
      const done = new Promise<DriveReply | null>((resolve, reject) => {
        request.upload.onprogress = ({ loaded }) => {
          if (loaded <= sent) return;
          sent = loaded;
          beat();
          report(loaded);
        };
        // The last byte is out: the wait for the answer starts here.
        request.upload.onload = beat;
        request.onload = () => {
          // `XMLHttpRequest` follows a redirect, so the answer's address is checked here.
          if (driveAddress(request.responseURL) === null) {
            reject(new Error('answer from another host'));
            return;
          }
          const { status, responseText } = request;
          const headers = new Headers();
          // Read for a refusal only: the browser may complain about asking for it.
          const wait = status < 300 ? null : request.getResponseHeader('Retry-After');
          if (wait !== null) headers.set('Retry-After', wait);
          resolve({ status, headers, text: responseText });
        };
        request.onerror = () => {
          resolve(null);
        };
        request.open('PUT', url);
        request.setRequestHeader('Authorization', `Bearer ${bearer}`);
        request.send(file);
      });
      return {
        done,
        stop: () => {
          request.abort();
        },
      };
    });
  };
}

export interface FileReply extends DriveReply {
  /** The content. `text` holds it only for an answer that is not a success. */
  readonly blob: Blob;
}

async function readFileReply(response: Response, beat: () => void): Promise<FileReply> {
  beat();
  const parts: BlobPart[] = [];
  const reader = response.body?.getReader();
  if (reader) {
    for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
      if (chunk.value.byteLength === 0) continue;
      parts.push(chunk.value);
      beat();
    }
  }
  const { ok, status, headers } = response;
  const blob = new Blob(parts, { type: headers.get('Content-Type') ?? '' });
  return { status, headers, blob, text: ok ? '' : await blob.text() };
}

/** A file's content, read from the body's stream. */
export function getFile(
  fetchFrom: DriveRequestDeps['fetch'],
  url: string,
  signal: AbortSignal,
): DriveExchange<FileReply> {
  return async (bearer, mayStart) => {
    if (!mayStart()) return 'refused';
    return whileMoving<FileReply | null>(signal, (beat) => {
      const abort = new AbortController();
      const done = fetchFrom(url, requestInit({ method: 'GET', url }, bearer, abort.signal))
        .then((response) => readFileReply(response, beat))
        // As for every other request: a connection that fails is no answer.
        .catch(() => null);
      return {
        done,
        stop: () => {
          abort.abort();
        },
      };
    });
  };
}
