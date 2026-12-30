/**
 * Sync's one way to the files in the hidden app folder of a person's Drive. The real client and
 * the fake of the tests both follow it. No call throws: each answers with a result.
 */
import type { Result } from '@/domain/result';

export interface DriveFile {
  readonly id: string;
  readonly name: string;
  /** Changes with the content only. Empty for a file that is not ours and has none. */
  readonly revision: string;
  readonly createdTime: string;
  /** The content's length in bytes. */
  readonly size: number;
  readonly properties: DriveProperties;
}

export type DriveProperties = Readonly<Record<string, string>>;

export type DriveFault = 'offline' | 'signed-out' | 'busy' | 'full' | 'gone' | 'failed';

export interface DriveError {
  readonly fault: DriveFault;
  /** How long Drive asks to wait, when it says so. */
  readonly retryAfterMs?: number;
}

export type DriveResult<T> = Result<T, DriveError>;

/** The token for one request, or null. `fresh` drops the one Drive has just refused. */
export type DriveToken = (options?: { readonly fresh: true }) => Promise<string | null>;

/** The session's account at this moment, as `signedInAccount` says it. */
export type DriveAccount = () => string | null | undefined;

export interface DrivePort {
  /** Every file, from every page. */
  list(): Promise<DriveResult<DriveFile[]>>;
  download(id: string): Promise<DriveResult<string>>;
  /** Always a new file, even when the name is taken. */
  create(name: string, properties: DriveProperties, text: string): Promise<DriveResult<DriveFile>>;
  /** Replaces the content. Properties that are not named stay as they are. */
  update(id: string, properties: DriveProperties, text: string): Promise<DriveResult<DriveFile>>;
  /** A file that is already gone counts as removed. */
  remove(id: string): Promise<DriveResult<void>>;
}
