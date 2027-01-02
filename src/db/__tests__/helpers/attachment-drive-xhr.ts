/** The stand-in for `XMLHttpRequest` of `attachment-drive-google.ts`. */
export interface Answer {
  readonly status: number;
  readonly body?: unknown;
  readonly headers?: Record<string, string>;
}

/** A real `XMLHttpRequest` calls both the `on…` property and the listeners. */
class Emitter extends EventTarget {
  emit(type: string, loaded = 0, total = 0) {
    const event = Object.assign(new Event(type), { loaded, total, lengthComputable: true });
    const own = (this as unknown as Record<string, ((e: Event) => void) | null>)[`on${type}`];
    own?.call(this, event);
    this.dispatchEvent(event);
  }
}

export class StandInXhr extends Emitter {
  readonly upload = new Emitter();
  readyState = 0;
  status = 0;
  responseText = '';
  response: unknown = '';
  responseType = '';
  /** The address that answered: a browser follows redirects by itself. */
  responseURL = '';
  withCredentials = false;
  aborted = false;
  done = false;
  method = '';
  url = '';
  size = 0;
  private headers = new Headers();
  private answered = new Headers();

  private readonly handle: (xhr: StandInXhr, body: Blob) => void;

  constructor(handle: (xhr: StandInXhr, body: Blob) => void) {
    super();
    this.handle = handle;
  }

  open(method: string, url: string) {
    this.method = method;
    this.url = url;
    this.readyState = 1;
  }
  setRequestHeader(name: string, value: string) {
    this.headers.set(name, value);
  }
  get authorization() {
    return this.headers.get('authorization');
  }
  getResponseHeader(name: string) {
    return this.answered.get(name);
  }
  getAllResponseHeaders() {
    return [...this.answered].map(([key, value]) => `${key}: ${value}`).join('\r\n');
  }
  send(body: Blob) {
    this.size = body.size;
    this.handle(this, body);
  }
  /** Bytes went out. */
  progress(loaded: number) {
    this.upload.emit('progress', loaded, this.size);
  }
  reply(answer: Answer) {
    if (this.done) return;
    this.upload.emit('load', this.size, this.size);
    this.upload.emit('loadend', this.size, this.size);
    this.status = answer.status;
    this.responseURL = this.url;
    this.responseText = answer.body === undefined ? '' : JSON.stringify(answer.body);
    this.response = this.responseType === 'json' ? (answer.body ?? null) : this.responseText;
    this.answered = new Headers(answer.headers);
    this.end('load');
  }
  drop() {
    this.upload.emit('error');
    this.end('error');
  }
  abort() {
    if (this.done || this.readyState === 0) return;
    this.aborted = true;
    this.upload.emit('abort');
    this.end('abort');
  }
  private end(type: string) {
    this.done = true;
    this.readyState = 4;
    this.emit('readystatechange');
    this.emit(type);
    this.emit('loadend');
  }
}
