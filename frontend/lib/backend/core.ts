// Capa de transporte hacia el backend (Render Free) y recuperación global.
//
// Este módulo NO importa nada del proyecto ni de React: así se puede probar con
// el runner nativo de Node (`npm test`) sin bundler ni navegador.
//
// Reglas:
//  - Solo las peticiones SEGURAS (GET) se reintentan automáticamente.
//  - POST/PUT/PATCH/DELETE y las subidas se envían UNA sola vez. Si el backend
//    no está disponible, la escritura ni se envía; si falla a mitad, se informa
//    que no se pudo confirmar y el usuario decide.
//  - Hay un único monitor compartido que sondea /health con backoff. Las
//    peticiones no se reintentan por su cuenta: esperan al monitor.
//  - No se usa ningún servicio externo para mantener el servicio despierto.

// ───────────────────────── Errores ─────────────────────────

export type ErrorKind =
  | "offline" // el dispositivo no tiene red
  | "unreachable" // no hay respuesta (backend dormido/iniciando, red, CORS)
  | "timeout" // sin respuesta dentro del plazo
  | "unavailable" // 502/503/504 (pasarela: backend arrancando o caído)
  | "client" // 4xx: petición/validación/permiso (error real, sin reintento)
  | "server" // 5xx distinto de pasarela (error real del servidor)
  | "invalid"; // respuesta que no se puede interpretar

const TEMPORARY: ReadonlySet<ErrorKind> = new Set([
  "offline",
  "unreachable",
  "timeout",
  "unavailable",
]);

export class ApiError extends Error {
  readonly kind: ErrorKind;
  /** Indisponibilidad temporal del backend o de la red (no un error real). */
  readonly temporary: boolean;
  /** Escritura que pudo o no llegar al servidor. false si seguro no se envió. */
  readonly unconfirmed: boolean;
  status?: number;
  constructor(
    message: string,
    status?: number,
    kind?: ErrorKind,
    opts: { unconfirmed?: boolean } = {},
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.kind = kind ?? (status != null ? classifyStatus(status) : "unreachable");
    this.temporary = TEMPORARY.has(this.kind);
    this.unconfirmed = opts.unconfirmed ?? false;
  }
}

export class UploadError extends ApiError {
  constructor(
    message: string,
    status?: number,
    kind?: ErrorKind,
    opts: { unconfirmed?: boolean } = {},
  ) {
    super(message, status, kind, opts);
    this.name = "UploadError";
  }
}

/** 502/503/504 y los 52x de Cloudflare: la pasarela no alcanza al backend. */
export function isGatewayStatus(status: number): boolean {
  return status === 502 || status === 503 || status === 504 || (status >= 520 && status <= 524);
}

export function classifyStatus(status: number): ErrorKind {
  if (isGatewayStatus(status)) return "unavailable";
  if (status >= 500) return "server";
  return "client";
}

const MSG = {
  offline: "Sin conexión a internet. Se reanudará automáticamente cuando vuelva la red.",
  unreachable:
    "No se pudo conectar con el servidor. Puede estar iniciándose o haber un problema de red.",
  timeout: "El servidor tardó demasiado en responder.",
  unavailable: (s: number) => `El servidor no está disponible temporalmente (HTTP ${s}).`,
  server: (s: number) =>
    `Error interno del servidor (HTTP ${s}). No es un problema de conexión; inténtalo de nuevo más tarde.`,
  invalid: "El servidor devolvió una respuesta que no se pudo interpretar.",
  gaveUp:
    "El servidor sigue sin responder. Comprueba tu conexión e inténtalo de nuevo en unos minutos.",
  blockedWrite:
    "El servidor no está disponible en este momento. No se envió nada: tus datos siguen en el formulario. Inténtalo de nuevo cuando termine la espera.",
  blockedUpload:
    "El servidor no está disponible en este momento. No se envió el archivo; inténtalo de nuevo cuando termine la espera.",
};

function unconfirmedWrite(cause: string): string {
  return `No se pudo confirmar la operación (${cause}). Tus datos siguen en el formulario y no se reenvían solos: revisa si se guardó antes de volver a intentarlo.`;
}

const FALLBACK_BY_STATUS: Record<number, string> = {
  401: "No autorizado (HTTP 401).",
  403: "Acceso denegado (HTTP 403).",
  404: "No se encontró el recurso solicitado (HTTP 404).",
};

/** Extrae `detail` de un cuerpo JSON de FastAPI (string o lista de 422). */
export function extractDetail(text: string): string | null {
  try {
    const d = JSON.parse(text)?.detail;
    if (typeof d === "string") return d;
    if (Array.isArray(d) && d.length > 0) {
      return d.map((e) => e?.msg ?? "Dato inválido").join("; ");
    }
  } catch {
    /* sin cuerpo JSON */
  }
  return null;
}

/** Mensaje y tipo para una respuesta HTTP no exitosa. */
export function errorFromResponse(status: number, text: string): ApiError {
  const kind = classifyStatus(status);
  const detail = extractDetail(text);
  if (kind === "unavailable") return new ApiError(MSG.unavailable(status), status, kind);
  if (kind === "server") {
    return new ApiError(
      detail ? `${MSG.server(status)} (${detail})` : MSG.server(status),
      status,
      kind,
    );
  }
  return new ApiError(detail ?? FALLBACK_BY_STATUS[status] ?? `Error ${status}`, status, kind);
}

// ───────────────────────── Utilidades ─────────────────────────

class TransportTimeout extends Error {}

interface RawResponse {
  status: number;
  text: string;
}

/** fetch + lectura del cuerpo bajo un mismo plazo. */
async function fetchText(
  f: typeof fetch,
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<RawResponse> {
  const ctrl = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    ctrl.abort();
  }, timeoutMs);
  try {
    const res = await f(url, { ...init, signal: ctrl.signal });
    const text = await res.text();
    return { status: res.status, text };
  } catch (e) {
    throw timedOut ? new TransportTimeout() : e;
  } finally {
    clearTimeout(timer);
  }
}

function defaultIsOnline(): boolean {
  return typeof navigator === "undefined" || navigator.onLine !== false;
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

// ───────────────────────── Monitor de disponibilidad ─────────────────────────

/**
 * online: operación normal.
 * waking: el backend no responde; se sondea /health (cold start de Render Free).
 * offline: el dispositivo no tiene red.
 * unreachable: se agotó la espera máxima; hace falta una acción del usuario.
 */
export type BackendStatus = "online" | "waking" | "offline" | "unreachable";

export interface BackendSnapshot {
  status: BackendStatus;
  /** Marca de tiempo (ms) en que dejó de estar online; null si está online. */
  since: number | null;
  /** Sondeos de /health realizados en la espera actual. */
  attempts: number;
  /** Se incrementa cada vez que el backend vuelve a estar disponible. */
  generation: number;
}

export interface BackendConfig {
  baseUrl: string;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  random?: () => number;
  isOnline?: () => boolean;
  /** Plazo de una petición GET. Cubre un arranque en frío si el servidor retiene la petición. */
  requestTimeoutMs?: number;
  /** Plazo de una escritura (se envía una sola vez; más amplio por si hay arranque en frío). */
  writeTimeoutMs?: number;
  /** Plazo de cada sondeo de /health. */
  probeTimeoutMs?: number;
  /** Plazo de una subida de archivo. */
  uploadTimeoutMs?: number;
  /** Veces que un GET se reintenta tras una recuperación confirmada. */
  maxRecoveryRetries?: number;
  /** Espera máxima de recuperación antes de pedir acción al usuario. */
  maxWaitMs?: number;
  /** Esperas entre sondeos; la última se repite. */
  backoffMs?: number[];
  /** Tiempo en segundo plano a partir del cual se revalida al volver. */
  staleAfterMs?: number;
}

type Listener = () => void;

interface Deferred {
  promise: Promise<void>;
  resolve: () => void;
  reject: (e: unknown) => void;
}

type MonitorCfg = Required<
  Pick<BackendConfig, "baseUrl" | "probeTimeoutMs" | "maxWaitMs" | "backoffMs" | "staleAfterMs">
> & {
  fetch: typeof fetch;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
  random: () => number;
  isOnline: () => boolean;
};

export class BackendMonitor {
  private snap: BackendSnapshot = { status: "online", since: null, attempts: 0, generation: 0 };
  private listeners = new Set<Listener>();
  private running = false;
  private waiter: Deferred | null = null;
  private kick: (() => void) | null = null;
  private checking: Promise<void> | null = null;
  /** Instante en que la espera actual se rinde ("unreachable"). */
  private deadline = 0;

  private readonly cfg: MonitorCfg;

  constructor(cfg: MonitorCfg) {
    this.cfg = cfg;
  }

  getSnapshot = (): BackendSnapshot => this.snap;

  subscribe = (l: Listener): (() => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };

  private set(patch: Partial<BackendSnapshot>) {
    const next = { ...this.snap, ...patch };
    if (
      next.status === this.snap.status &&
      next.since === this.snap.since &&
      next.attempts === this.snap.attempts &&
      next.generation === this.snap.generation
    ) {
      return;
    }
    this.snap = next;
    this.listeners.forEach((l) => l());
  }

  /** Una petición alcanzó al backend (cualquier respuesta que no sea de pasarela). */
  reportSuccess(): void {
    if (this.snap.status !== "online") this.markOnline();
  }

  /** Una petición falló por causa temporal. Inicia la espera compartida. */
  reportFailure(): void {
    if (this.snap.status !== "online") return;
    this.set({
      status: this.cfg.isOnline() ? "waking" : "offline",
      since: this.cfg.now(),
      attempts: 0,
    });
    this.startLoop();
  }

  /** Acción del usuario o del sistema (volver a primer plano, red recuperada). */
  retryNow(): void {
    if (this.snap.status === "online") return;
    if (this.running) {
      // Acción del usuario o regreso a primer plano: el plazo se reinicia, para que
      // el tiempo pasado en segundo plano no cuente como espera agotada.
      this.deadline = this.cfg.now() + this.cfg.maxWaitMs;
      this.kick?.();
      return;
    }
    this.set({
      status: this.cfg.isOnline() ? "waking" : "offline",
      since: this.cfg.now(),
      attempts: 0,
    });
    this.startLoop();
  }

  /** Se resuelve cuando el backend responde; se rechaza si se agota la espera. */
  waitUntilOnline(): Promise<void> {
    if (this.snap.status === "online") return Promise.resolve();
    if (!this.waiter) {
      let resolve!: () => void;
      let reject!: (e: unknown) => void;
      const promise = new Promise<void>((res, rej) => {
        resolve = res;
        reject = rej;
      });
      this.waiter = { promise, resolve, reject };
    }
    const p = this.waiter.promise;
    if (!this.running) this.retryNow();
    return p;
  }

  /** Comprobación puntual (p. ej. al volver a primer plano) si está online. */
  checkNow(): Promise<void> {
    if (this.snap.status !== "online") return Promise.resolve();
    if (!this.checking) {
      this.checking = this.probe()
        .then((ok) => {
          if (!ok) this.reportFailure();
        })
        .finally(() => {
          this.checking = null;
        });
    }
    return this.checking;
  }

  /** Lectura fresca (evita el estrechamiento de TS a través de awaits). */
  private status(): BackendStatus {
    return this.snap.status;
  }

  private markOnline() {
    this.set({
      status: "online",
      since: null,
      attempts: 0,
      generation: this.snap.generation + 1,
    });
    const w = this.waiter;
    this.waiter = null;
    w?.resolve();
    this.kick?.();
  }

  private startLoop() {
    if (this.running) return;
    this.running = true;
    void this.loop();
  }

  private delay(attempt: number): number {
    const { backoffMs, random } = this.cfg;
    const base = backoffMs[Math.min(attempt - 1, backoffMs.length - 1)];
    return Math.round(base * (0.8 + 0.4 * random())); // jitter ±20 %
  }

  private async probe(): Promise<boolean> {
    try {
      const { status } = await fetchText(
        this.cfg.fetch,
        `${this.cfg.baseUrl}/health`,
        { method: "GET", cache: "no-store" },
        this.cfg.probeTimeoutMs,
      );
      // Cualquier respuesta de la aplicación (incluso un error) significa que
      // el backend está vivo; el error real lo mostrará la petición funcional.
      return !isGatewayStatus(status);
    } catch {
      return false;
    }
  }

  private async loop() {
    try {
      this.deadline = this.cfg.now() + this.cfg.maxWaitMs;
      let attempt = 0;
      for (;;) {
        const ok = await this.probe();
        attempt++;
        if (ok) {
          if (this.snap.status !== "online") this.markOnline();
          return;
        }
        if (this.status() === "online") return; // otra vía ya lo recuperó
        const online = this.cfg.isOnline();
        // El tiempo sin red del dispositivo no cuenta para rendirse.
        if (!online) this.deadline = this.cfg.now() + this.cfg.maxWaitMs;
        if (this.cfg.now() >= this.deadline) {
          this.set({ status: "unreachable", attempts: attempt });
          const w = this.waiter;
          this.waiter = null;
          w?.reject(new ApiError(MSG.gaveUp, undefined, "unreachable"));
          return;
        }
        this.set({ status: online ? "waking" : "offline", attempts: attempt });
        await Promise.race([
          this.cfg.sleep(this.delay(attempt)),
          new Promise<void>((r) => {
            this.kick = r;
          }),
        ]);
        this.kick = null;
        if (this.status() === "online") return;
      }
    } finally {
      this.running = false;
      this.kick = null;
    }
  }
}

// ───────────────────────── Cliente ─────────────────────────

export interface RequestInitLite {
  method?: string;
  body?: string;
  headers?: Record<string, string>;
}

export interface XhrLike {
  open(method: string, url: string): void;
  setRequestHeader(k: string, v: string): void;
  send(body: unknown): void;
  abort(): void;
  upload: { onprogress: ((e: { lengthComputable: boolean; loaded: number; total: number }) => void) | null };
  onload: (() => void) | null;
  onerror: (() => void) | null;
  onabort: (() => void) | null;
  ontimeout: (() => void) | null;
  timeout: number;
  status: number;
  responseText: string;
}

export interface UploadOptions {
  field?: string;
  fields?: Record<string, string>;
  headers?: Record<string, string>;
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
}

export interface LifecycleEnv {
  document: {
    visibilityState: string;
    addEventListener: (t: string, l: (e?: unknown) => void) => void;
    removeEventListener: (t: string, l: (e?: unknown) => void) => void;
  };
  window: {
    addEventListener: (t: string, l: (e?: unknown) => void) => void;
    removeEventListener: (t: string, l: (e?: unknown) => void) => void;
  };
}

export function createBackend(config: BackendConfig & { createXhr?: () => XhrLike }) {
  const cfg = {
    baseUrl: config.baseUrl.replace(/\/$/, ""),
    fetch: config.fetch ?? ((...a: Parameters<typeof fetch>) => globalThis.fetch(...a)),
    sleep: config.sleep ?? defaultSleep,
    now: config.now ?? (() => Date.now()),
    random: config.random ?? Math.random,
    isOnline: config.isOnline ?? defaultIsOnline,
    requestTimeoutMs: config.requestTimeoutMs ?? 45_000,
    writeTimeoutMs: config.writeTimeoutMs ?? 90_000,
    probeTimeoutMs: config.probeTimeoutMs ?? 20_000,
    uploadTimeoutMs: config.uploadTimeoutMs ?? 120_000,
    maxRecoveryRetries: config.maxRecoveryRetries ?? 2,
    maxWaitMs: config.maxWaitMs ?? 180_000,
    backoffMs: config.backoffMs ?? [2_000, 4_000, 8_000, 15_000],
    staleAfterMs: config.staleAfterMs ?? 30_000,
  };
  const monitor = new BackendMonitor(cfg);
  const inflight = new Map<string, Promise<unknown>>();

  function transportError(e: unknown, write: boolean): ApiError {
    const timeout = e instanceof TransportTimeout;
    const kind: ErrorKind = timeout ? "timeout" : cfg.isOnline() ? "unreachable" : "offline";
    const cause = kind === "offline" ? MSG.offline : kind === "timeout" ? MSG.timeout : MSG.unreachable;
    return write
      ? new ApiError(unconfirmedWrite(cause.replace(/\.$/, "")), undefined, kind, { unconfirmed: true })
      : new ApiError(cause, undefined, kind);
  }

  function parseBody<T>(text: string): T {
    if (!text) return undefined as T;
    try {
      return JSON.parse(text) as T;
    } catch {
      throw new ApiError(MSG.invalid, undefined, "invalid");
    }
  }

  /** Un intento. Lanza ApiError; informa al monitor del resultado. */
  async function once<T>(path: string, init: RequestInitLite, write: boolean): Promise<T> {
    const method = (init.method ?? "GET").toUpperCase();
    // Content-Type solo con cuerpo: así los GET son peticiones "simples" y no
    // generan un preflight CORS (una petición menos durante un arranque en frío).
    const headers: Record<string, string> = { ...(init.headers ?? {}) };
    if (init.body !== undefined) headers["Content-Type"] = headers["Content-Type"] ?? "application/json";
    let raw: RawResponse;
    try {
      raw = await fetchText(
        cfg.fetch,
        `${cfg.baseUrl}${path}`,
        { method, headers, body: init.body, cache: "no-store" },
        write ? cfg.writeTimeoutMs : cfg.requestTimeoutMs,
      );
    } catch (e) {
      throw transportError(e, write);
    }
    if (raw.status >= 200 && raw.status < 300) {
      monitor.reportSuccess();
      return parseBody<T>(raw.text);
    }
    const err = errorFromResponse(raw.status, raw.text);
    if (err.temporary) {
      if (!write) throw err;
      throw new ApiError(
        unconfirmedWrite(`HTTP ${raw.status}, servidor no disponible`),
        raw.status,
        "unavailable",
        { unconfirmed: true },
      );
    }
    monitor.reportSuccess(); // el servidor respondió: es un error real, no indisponibilidad
    throw err;
  }

  async function safeRequest<T>(path: string, init: RequestInitLite): Promise<T> {
    // Si ya se sabe que no está disponible, no se lanza la petición: se espera.
    if (monitor.getSnapshot().status !== "online") await monitor.waitUntilOnline();
    let lastError: ApiError | null = null;
    for (let cycle = 0; cycle <= cfg.maxRecoveryRetries; cycle++) {
      try {
        return await once<T>(path, init, false);
      } catch (e) {
        if (!(e instanceof ApiError) || !e.temporary) throw e;
        lastError = e;
        monitor.reportFailure();
        if (cycle === cfg.maxRecoveryRetries) break;
        try {
          await monitor.waitUntilOnline();
        } catch {
          break;
        }
      }
    }
    throw lastError!;
  }

  async function writeRequest<T>(path: string, init: RequestInitLite): Promise<T> {
    if (monitor.getSnapshot().status !== "online") {
      monitor.retryNow();
      throw new ApiError(MSG.blockedWrite, undefined, monitor.getSnapshot().status === "offline" ? "offline" : "unreachable");
    }
    try {
      return await once<T>(path, init, true); // UN solo intento
    } catch (e) {
      if (e instanceof ApiError && e.temporary) monitor.reportFailure();
      throw e;
    }
  }

  function request<T>(path: string, init: RequestInitLite = {}): Promise<T> {
    const method = (init.method ?? "GET").toUpperCase();
    if (method !== "GET") return writeRequest<T>(path, init);
    // Deduplicación: peticiones GET idénticas en vuelo comparten una sola.
    const key = `GET ${path}`;
    let p = inflight.get(key) as Promise<T> | undefined;
    if (!p) {
      p = safeRequest<T>(path, init).finally(() => inflight.delete(key));
      inflight.set(key, p);
    }
    return p.then((v) => (v === undefined ? v : structuredClone(v)));
  }

  /** Subida con XHR (progreso real). Un único intento; nunca se reintenta sola. */
  function upload(url: string, file: File, opts: UploadOptions = {}): Promise<unknown> {
    return new Promise((resolve, reject) => {
      if (monitor.getSnapshot().status !== "online") {
        monitor.retryNow();
        reject(new UploadError(MSG.blockedUpload, undefined, "unreachable"));
        return;
      }
      const xhr = (config.createXhr ?? (() => new XMLHttpRequest() as unknown as XhrLike))();
      const body = new FormData();
      for (const [k, v] of Object.entries(opts.fields ?? {})) body.append(k, v);
      body.append(opts.field ?? "file", file);
      xhr.open("POST", url);
      xhr.timeout = cfg.uploadTimeoutMs;
      for (const [k, v] of Object.entries(opts.headers ?? {})) xhr.setRequestHeader(k, v);
      const unconfirmed = (cause: string, status?: number, kind: ErrorKind = "unreachable") => {
        monitor.reportFailure();
        reject(
          new UploadError(
            `No se pudo confirmar la subida (${cause}). No se reintenta sola: revisa si el archivo llegó antes de volver a intentarlo.`,
            status,
            kind,
            { unconfirmed: true },
          ),
        );
      };
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) opts.onProgress?.(e.loaded / e.total);
      };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          monitor.reportSuccess();
          try {
            resolve(xhr.responseText ? JSON.parse(xhr.responseText) : null);
          } catch {
            resolve(null);
          }
          return;
        }
        const err = errorFromResponse(xhr.status, xhr.responseText);
        if (err.temporary) return unconfirmed(`HTTP ${xhr.status}`, xhr.status, "unavailable");
        monitor.reportSuccess();
        reject(new UploadError(err.message, xhr.status, err.kind));
      };
      xhr.onerror = () =>
        unconfirmed(cfg.isOnline() ? "sin respuesta del servidor" : "sin conexión", undefined, cfg.isOnline() ? "unreachable" : "offline");
      xhr.ontimeout = () => unconfirmed("tiempo de espera agotado", undefined, "timeout");
      xhr.onabort = () => reject(new UploadError("Subida cancelada.", undefined, "client"));
      opts.signal?.addEventListener("abort", () => xhr.abort());
      xhr.send(body);
    });
  }

  /**
   * Revalida al volver a primer plano, restaurar desde bfcache (iOS) o
   * recuperar la red. Devuelve la función para desconectar los listeners.
   */
  function attachLifecycle(env: LifecycleEnv): () => void {
    let hiddenAt: number | null = null;
    const resume = () => {
      if (monitor.getSnapshot().status !== "online") {
        monitor.retryNow();
        return;
      }
      if (hiddenAt !== null && cfg.now() - hiddenAt >= cfg.staleAfterMs) void monitor.checkNow();
      hiddenAt = null;
    };
    const onVisibility = () => {
      if (env.document.visibilityState === "hidden") hiddenAt = cfg.now();
      else resume();
    };
    const onPageShow = (e?: unknown) => {
      // persisted: la página vuelve de la caché de navegación (iOS Safari/PWA).
      if ((e as { persisted?: boolean } | undefined)?.persisted) {
        hiddenAt = hiddenAt ?? cfg.now() - cfg.staleAfterMs;
        resume();
      }
    };
    const onOnline = () => monitor.retryNow();
    const onOffline = () => monitor.reportFailure();
    env.document.addEventListener("visibilitychange", onVisibility);
    env.window.addEventListener("pageshow", onPageShow);
    env.window.addEventListener("online", onOnline);
    env.window.addEventListener("offline", onOffline);
    return () => {
      env.document.removeEventListener("visibilitychange", onVisibility);
      env.window.removeEventListener("pageshow", onPageShow);
      env.window.removeEventListener("online", onOnline);
      env.window.removeEventListener("offline", onOffline);
    };
  }

  return { baseUrl: cfg.baseUrl, monitor, request, upload, attachLifecycle };
}

export type Backend = ReturnType<typeof createBackend>;
