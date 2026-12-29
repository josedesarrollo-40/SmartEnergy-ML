// Subida de archivos con progreso REAL. fetch() no expone el progreso de envío,
// por eso se usa XMLHttpRequest (dentro de lib/backend/core.ts). Es genérico: no
// está atado a ningún endpoint.
//
// Una subida es una escritura: se envía UNA sola vez y nunca se reintenta sola.
// Si el backend no está disponible no se envía; si falla a mitad se informa que
// no se pudo confirmar y el usuario decide.
import { UploadError, type UploadOptions } from "@/lib/backend/core";
import { backend } from "@/lib/backend/instance";

export { UploadError };
export type { UploadOptions };

export function uploadFile(url: string, file: File, opts: UploadOptions = {}): Promise<unknown> {
  return backend.upload(url, file, opts);
}
