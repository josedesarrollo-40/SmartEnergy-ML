// Subida de archivos con progreso REAL. fetch() no expone el progreso de envío,
// por eso se usa XMLHttpRequest. Es genérico: no está atado a ningún endpoint.
export interface UploadOptions {
  /** Campo del multipart. */
  field?: string;
  /** Campos de texto adicionales. */
  fields?: Record<string, string>;
  headers?: Record<string, string>;
  /** Fracción 0..1. Solo se invoca cuando el navegador conoce el tamaño total. */
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
}

export class UploadError extends Error {
  constructor(
    message: string,
    public status?: number,
  ) {
    super(message);
    this.name = "UploadError";
  }
}

export function uploadFile(url: string, file: File, opts: UploadOptions = {}): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const body = new FormData();
    for (const [k, v] of Object.entries(opts.fields ?? {})) body.append(k, v);
    body.append(opts.field ?? "file", file);

    xhr.open("POST", url);
    for (const [k, v] of Object.entries(opts.headers ?? {})) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) opts.onProgress?.(e.loaded / e.total);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(xhr.responseText ? JSON.parse(xhr.responseText) : null);
        } catch {
          resolve(null);
        }
      } else {
        let detail = `Error ${xhr.status}`;
        try {
          const d = JSON.parse(xhr.responseText)?.detail;
          if (typeof d === "string") detail = d;
        } catch {
          /* sin JSON */
        }
        reject(new UploadError(detail, xhr.status));
      }
    };
    xhr.onerror = () => reject(new UploadError("No se pudo conectar con el servidor."));
    xhr.onabort = () => reject(new UploadError("Subida cancelada."));
    opts.signal?.addEventListener("abort", () => xhr.abort());
    xhr.send(body);
  });
}
