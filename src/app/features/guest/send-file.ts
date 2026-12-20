import { InjectionToken } from '@angular/core';

/** A weak connection may be slow, but one that sends nothing for this long is treated as lost. */
const STALL_LIMIT_MS = 30_000;

/**
 * Sends a file to a signed upload link. Returns false when it did not arrive, or might not have.
 * XMLHttpRequest is used because `fetch` cannot report upload progress.
 */
export function sendFile(
  url: string,
  file: Blob,
  onProgress: (fraction: number) => void = () => undefined,
): Promise<boolean> {
  return new Promise((resolve) => {
    const request = new XMLHttpRequest();
    let stallTimer: ReturnType<typeof setTimeout>;
    const restartStallTimer = () => {
      clearTimeout(stallTimer);
      stallTimer = setTimeout(() => request.abort(), STALL_LIMIT_MS);
    };
    request.upload.onprogress = ({ loaded, total }) => {
      restartStallTimer();
      onProgress(total ? loaded / total : 0);
    };
    // Runs after success, failure and abort.
    request.onloadend = () => {
      clearTimeout(stallTimer);
      resolve(request.status >= 200 && request.status < 300);
    };
    request.open('PUT', url);
    request.setRequestHeader('Content-Type', file.type);
    restartStallTimer();
    request.send(file);
  });
}

export const SEND_FILE = new InjectionToken<typeof sendFile>('Send file', {
  providedIn: 'root',
  factory: () => sendFile,
});
