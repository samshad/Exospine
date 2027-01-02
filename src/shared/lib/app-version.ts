declare const __APP_VERSION__: string;
declare const __BUILD_CODE__: string;

/** The full version number, for Backup files; read from package.json at build time (ADR 0026). */
export const APP_VERSION: string = __APP_VERSION__;

/** The short commit hash of a deployed build; `dev` in every other build. */
export const BUILD_CODE: string = __BUILD_CODE__;

/** The version as people read it: a third part of `0` is left out (`1.5.0` is `1.5`). */
export function shownVersion(version: string): string {
  return version.replace(/^(\d+\.\d+)\.0$/, '$1');
}

/** Version and build code, for Settings and the error page. */
export const VERSION_AND_BUILD = `${shownVersion(APP_VERSION)} (build ${BUILD_CODE})`;
