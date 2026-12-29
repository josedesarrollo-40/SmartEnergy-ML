// Instancia única del cliente del backend (transporte + monitor de disponibilidad).
import { createBackend } from "./core";

const API_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") ?? "http://127.0.0.1:8000";

export const backend = createBackend({ baseUrl: API_URL });
export { API_URL };
