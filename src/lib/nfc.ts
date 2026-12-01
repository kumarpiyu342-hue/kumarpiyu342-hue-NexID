interface NDEFRecordInit {
  recordType: string;
  data?: string | BufferSource;
}

interface NDEFMessageInit {
  records: NDEFRecordInit[];
}

interface NDEFWriteOptions {
  overwrite?: boolean;
  signal?: AbortSignal;
}

interface NDEFReaderInstance {
  write: (message: NDEFMessageInit, options?: NDEFWriteOptions) => Promise<void>;
}

declare global {
  interface Window {
    NDEFReader?: new () => NDEFReaderInstance;
  }
}

export function isWebNfcSupported(): boolean {
  return typeof window !== 'undefined' && typeof window.NDEFReader === 'function';
}

export type NfcShareOutcome =
  | { status: 'written' }
  | { status: 'unsupported'; reason: string }
  | { status: 'cancelled' }
  | { status: 'error'; reason: string };

export async function writeProfileUrlToNfc(
  url: string,
  signal?: AbortSignal
): Promise<NfcShareOutcome> {
  if (!isWebNfcSupported() || !window.NDEFReader) {
    return {
      status: 'unsupported',
      reason: 'Web NFC is only available on supported Android Chrome devices over HTTPS.',
    };
  }

  try {
    const ndef = new window.NDEFReader();
    await ndef.write(
      {
        records: [{ recordType: 'url', data: url }],
      },
      { overwrite: true, signal }
    );
    return { status: 'written' };
  } catch (err) {
    if (err instanceof DOMException) {
      if (err.name === 'AbortError') {
        return { status: 'cancelled' };
      }
      if (err.name === 'NotSupportedError' || err.name === 'SecurityError') {
        return {
          status: 'unsupported',
          reason:
            err.message ||
            'NFC hardware or permission is unavailable in this browser context.',
        };
      }
      if (err.name === 'NotAllowedError') {
        return {
          status: 'error',
          reason: 'NFC permission was denied. Allow NFC access or share using the QR code below.',
        };
      }
    }
    return {
      status: 'error',
      reason:
        err instanceof Error
          ? err.message
          : 'Could not complete NFC tap. You can share via QR code or link.',
    };
  }
}
