// Pruebas de la capa de transporte y recuperación (npm test).
// Usan fetch/XHR simulados y un reloj falso: no tocan red ni el backend real.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  ApiError,
  UploadError,
  createBackend,
  type BackendStatus,
  type LifecycleEnv,
  type XhrLike,
} from "./core.ts";

const BASE = "https://api.test";

type Reply = Response | Error | "hang";
interface Call {
  n: number;
  path: string;
  method: string;
  headers: Record<string, string>;
  body?: string;
}
type Handler = (c: Call) => Reply | Promise<Reply>;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const text = (body: string, status: number) => new Response(body, { status });
/** Espera el rechazo de la promesa y devuelve el ApiError (falla si resuelve). */
const fail = (p: Promise<unknown>) =>
  p.then(
    () => {
      throw new Error("se esperaba un error y la petición tuvo éxito");
    },
    (e) => e as ApiError,
  );
const down = () => new TypeError("Load failed"); // lo que lanza fetch en Safari sin respuesta/CORS

function harness(
  handler: Handler,
  opts: {
    sleep?: "instant" | "manual";
    online?: () => boolean;
    cfg?: Partial<Parameters<typeof createBackend>[0]>;
  } = {},
) {
  let clock = 1_000;
  const calls: Call[] = [];
  const sleeps: number[] = [];
  const fetchFn = (async (url: string, init: RequestInit = {}) => {
    const call: Call = {
      n: calls.length + 1,
      path: String(url).replace(BASE, ""),
      method: init.method ?? "GET",
      headers: (init.headers as Record<string, string>) ?? {},
      body: init.body as string | undefined,
    };
    calls.push(call);
    const r = await handler(call);
    if (r === "hang") {
      return new Promise<Response>((_, reject) => {
        init.signal?.addEventListener("abort", () =>
          reject(new DOMException("Aborted", "AbortError")),
        );
      });
    }
    if (r instanceof Error) throw r;
    return r;
  }) as unknown as typeof fetch;
  const sleep =
    opts.sleep === "manual"
      ? (ms: number) => {
          sleeps.push(ms);
          return new Promise<void>(() => {}); // solo se avanza con retryNow()/kick
        }
      : async (ms: number) => {
          sleeps.push(ms);
          clock += ms;
          await new Promise((r) => setImmediate(r)); // cede el bucle de eventos
        };
  const backend = createBackend({
    baseUrl: BASE,
    fetch: fetchFn,
    sleep,
    now: () => clock,
    random: () => 0.5, // jitter neutro (factor 1.0)
    isOnline: opts.online ?? (() => true),
    requestTimeoutMs: 40,
    writeTimeoutMs: 40,
    probeTimeoutMs: 40,
    maxWaitMs: 60_000,
    ...opts.cfg,
  });
  const statuses: BackendStatus[] = [backend.monitor.getSnapshot().status];
  backend.monitor.subscribe(() => {
    const s = backend.monitor.getSnapshot().status;
    if (statuses[statuses.length - 1] !== s) statuses.push(s);
  });
  const api = (m?: string) => calls.filter((c) => c.path !== "/health" && (!m || c.method === m));
  const health = () => calls.filter((c) => c.path === "/health");
  const tick = () => new Promise((r) => setTimeout(r, 25));
  return { backend, calls, sleeps, statuses, api, health, tick, advance: (ms: number) => (clock += ms) };
}

// ─────────────────────────── Backend disponible ───────────────────────────

describe("backend disponible", () => {
  it("GET correcto: una sola petición, sin Content-Type (sin preflight) y sin estado de espera", async () => {
    const h = harness(() => json({ ok: 1 }));
    const r = await h.backend.request<{ ok: number }>("/api/x");
    assert.deepEqual(r, { ok: 1 });
    assert.equal(h.calls.length, 1);
    assert.equal(h.calls[0].headers["Content-Type"], undefined);
    assert.deepEqual(h.statuses, ["online"]);
  });

  it("escritura correcta: envía Content-Type JSON y cuerpo una vez", async () => {
    const h = harness(() => json({ id: 7 }, 201));
    const r = await h.backend.request("/api/readings", { method: "POST", body: '{"a":1}' });
    assert.deepEqual(r, { id: 7 });
    assert.equal(h.calls.length, 1);
    assert.equal(h.calls[0].headers["Content-Type"], "application/json");
    assert.equal(h.calls[0].body, '{"a":1}');
  });

  it("DELETE 204 sin cuerpo resuelve undefined", async () => {
    const h = harness(() => new Response(null, { status: 204 }));
    assert.equal(await h.backend.request("/api/readings/1", { method: "DELETE" }), undefined);
  });
});

// ─────────────────────────── Dormido / despertando / recuperación ───────────────────────────

describe("backend dormido, despertando y recuperación automática", () => {
  it("dormido → despertando → disponible: el GET se completa solo con un único sondeo compartido", async () => {
    let awake = false;
    let probes = 0;
    const h = harness((c) => {
      if (c.path === "/health") {
        probes++;
        return probes >= 3 ? ((awake = true), json({ status: "ok" })) : down();
      }
      return awake ? json({ data: "ok" }) : down();
    });
    const r = await h.backend.request<{ data: string }>("/api/summary");
    assert.deepEqual(r, { data: "ok" });
    assert.deepEqual(h.statuses, ["online", "waking", "online"]);
    assert.equal(h.health().length, 3);
    assert.equal(h.api().length, 2, "un intento fallido y uno tras la recuperación");
    assert.equal(h.backend.monitor.getSnapshot().generation, 1);
  });

  it("varias peticiones simultáneas comparten el sondeo (sin tormenta de /health)", async () => {
    let probes = 0;
    let awake = false;
    const h = harness((c) => {
      if (c.path === "/health") return ++probes >= 2 ? ((awake = true), json({})) : down();
      return awake ? json({ p: c.path }) : down();
    });
    const paths = ["/api/a", "/api/b", "/api/c", "/api/d"];
    const out = await Promise.all(paths.map((p) => h.backend.request<{ p: string }>(p)));
    assert.deepEqual(out.map((o) => o.p), paths);
    assert.equal(h.health().length, 2);
  });

  it("backoff exponencial con tope: 2 s, 4 s, 8 s, 15 s, 15 s", async () => {
    let probes = 0;
    const h = harness((c) => {
      if (c.path === "/health") return ++probes >= 6 ? json({}) : down();
      return probes >= 6 ? json({}) : down();
    });
    await h.backend.request("/api/x");
    assert.deepEqual(h.sleeps, [2000, 4000, 8000, 15000, 15000]);
  });

  it("502/503/504 (arranque de la plataforma) se tratan como indisponibilidad temporal y se reintentan", async () => {
    for (const status of [502, 503, 504]) {
      let awake = false;
      const h = harness((c) => {
        if (c.path === "/health") return awake ? json({}) : ((awake = true), text("starting", status));
        return awake ? json({ ok: true }) : text("<html>Service waking up</html>", status);
      });
      assert.deepEqual(await h.backend.request("/api/x"), { ok: true }, `status ${status}`);
      assert.deepEqual(h.statuses, ["online", "waking", "online"]);
    }
  });

  it("si /health responde pero con 500, el backend está vivo: se recupera y el error real llega a la página", async () => {
    let first = true;
    const h = harness((c) => {
      if (c.path === "/health") return text("boom", 500);
      if (first) {
        first = false;
        return down();
      }
      return text("Internal Server Error", 500);
    });
    await assert.rejects(h.backend.request("/api/x"), (e: ApiError) => e.kind === "server" && e.status === 500);
  });

  it("recuperación: incrementa generation y notifica a los suscriptores", async () => {
    let awake = false;
    const h = harness((c) => (c.path === "/health" ? ((awake = true), json({})) : awake ? json({}) : down()));
    const gens: number[] = [];
    h.backend.monitor.subscribe(() => gens.push(h.backend.monitor.getSnapshot().generation));
    await h.backend.request("/api/x");
    assert.ok(gens.includes(1));
  });

  it("si se agota la espera máxima pasa a 'unreachable' y el GET falla con error temporal; retryNow reanuda", async () => {
    let awake = false;
    const h = harness(() => (awake ? json({ ok: 1 }) : down()), { cfg: { maxWaitMs: 20_000 } });
    await assert.rejects(
      h.backend.request("/api/x"),
      (e: ApiError) => e instanceof ApiError && e.temporary && e.kind === "unreachable",
    );
    assert.equal(h.backend.monitor.getSnapshot().status, "unreachable");
    awake = true;
    h.backend.monitor.retryNow();
    await h.backend.monitor.waitUntilOnline();
    assert.equal(h.backend.monitor.getSnapshot().status, "online");
    assert.deepEqual(await h.backend.request("/api/x"), { ok: 1 });
  });

  it("tras un largo rato en segundo plano, volver no se rinde de inmediato: el plazo se reinicia", async () => {
    let awake = false;
    const h = harness((c) => (c.path === "/health" ? (awake ? json({}) : down()) : json({})), {
      sleep: "manual",
      cfg: { maxWaitMs: 180_000 },
    });
    h.backend.monitor.reportFailure();
    await h.tick();
    assert.equal(h.backend.monitor.getSnapshot().status, "waking");
    h.advance(10 * 60_000); // 10 min con la PWA suspendida
    h.backend.monitor.retryNow(); // vuelve a primer plano; el backend aún arranca
    await h.tick();
    assert.equal(h.backend.monitor.getSnapshot().status, "waking", "no debe pasar a 'unreachable'");
    awake = true;
    h.backend.monitor.retryNow();
    await h.backend.monitor.waitUntilOnline();
    assert.equal(h.backend.monitor.getSnapshot().status, "online");
  });

  it("un GET nuevo mientras está en espera no se envía hasta que haya recuperación", async () => {
    let awake = false;
    let probes = 0;
    const h = harness(
      (c) => (c.path === "/health" ? (++probes >= 3 ? ((awake = true), json({})) : down()) : awake ? json({ ok: 1 }) : down()),
    );
    h.backend.monitor.reportFailure(); // ya se sabe que está dormido
    const before = h.api().length;
    await h.backend.request("/api/x");
    assert.equal(before, 0);
    assert.equal(h.api().length, 1, "solo se envía tras la recuperación");
  });
});

// ─────────────────────────── Pérdida de conexión ───────────────────────────

describe("pérdida de conexión", () => {
  it("sin red: estado 'offline', el GET espera y se completa al volver la red", async () => {
    let online = false;
    const h = harness(() => (online ? json({ ok: 1 }) : down()), {
      sleep: "manual",
      online: () => online,
    });
    const p = h.backend.request("/api/x");
    await h.tick();
    assert.equal(h.backend.monitor.getSnapshot().status, "offline");
    online = true;
    h.backend.monitor.retryNow(); // lo que hace el evento 'online' del navegador
    assert.deepEqual(await p, { ok: 1 });
    assert.deepEqual(h.statuses, ["online", "offline", "online"]);
  });

  it("el tiempo sin red no cuenta para rendirse", async () => {
    let online = false;
    const h = harness(() => (online ? json({ ok: 1 }) : down()), {
      online: () => online,
      cfg: { maxWaitMs: 5_000 },
    });
    let probes = 0;
    const orig = h.backend.monitor.subscribe;
    void orig;
    const p = h.backend.request("/api/x");
    await h.tick();
    probes = h.health().length;
    assert.ok(probes > 3, "sigue sondeando aunque supere maxWaitMs");
    assert.equal(h.backend.monitor.getSnapshot().status, "offline");
    online = true;
    h.backend.monitor.retryNow();
    assert.deepEqual(await p, { ok: 1 });
  });

  it("mensajes distintos: sin red (offline) frente a backend inalcanzable", async () => {
    // Sin red un GET espera indefinidamente (por diseño); el mensaje se comprueba con una escritura.
    const off = harness(() => down(), { online: () => false, sleep: "manual" });
    const unr = harness(() => down(), { cfg: { maxWaitMs: 1 } });
    const e1 = await fail(off.backend.request("/api/x", { method: "POST", body: "{}" }));
    const e2 = await fail(unr.backend.request("/api/x"));
    assert.equal(e1.kind, "offline");
    assert.match(e1.message, /Sin conexión a internet/);
    assert.equal(e2.kind, "unreachable");
    assert.match(e2.message, /iniciándose o haber un problema de red/);
    assert.doesNotMatch(e2.message, /¿Está corriendo el backend\?/);
  });
});

// ─────────────────────────── Errores reales ───────────────────────────

describe("errores reales del servidor (sin reintentos ni pantalla de espera)", () => {
  it("500: error real, una sola petición, estado sigue online, mensaje no habla de conexión", async () => {
    const h = harness(() => text("Internal Server Error", 500));
    const e = await fail(h.backend.request("/api/x"));
    assert.equal(e.kind, "server");
    assert.equal(e.status, 500);
    assert.equal(e.temporary, false);
    assert.match(e.message, /HTTP 500/);
    assert.match(e.message, /No es un problema de conexión/);
    assert.equal(h.calls.length, 1);
    assert.deepEqual(h.statuses, ["online"]);
  });

  it("401, 403 y 422: errores de cliente, sin reintento, estado online", async () => {
    const cases: Array<[number, unknown, RegExp]> = [
      [401, {}, /No autorizado/],
      [403, {}, /Acceso denegado/],
      [422, { detail: [{ msg: "valor inválido" }, { msg: "fecha requerida" }] }, /valor inválido; fecha requerida/],
      [404, { detail: "Lectura no encontrada" }, /Lectura no encontrada/],
    ];
    for (const [status, body, re] of cases) {
      const h = harness(() => json(body, status));
      const e = await fail(h.backend.request("/api/x"));
      assert.equal(e.kind, "client", `status ${status}`);
      assert.equal(e.status, status);
      assert.equal(e.temporary, false);
      assert.match(e.message, re);
      assert.equal(h.calls.length, 1, `status ${status} no se reintenta`);
      assert.deepEqual(h.statuses, ["online"]);
    }
  });

  it("errores 4xx/5xx en escritura: tampoco se reintentan", async () => {
    for (const status of [401, 403, 422, 500]) {
      const h = harness(() => json({ detail: "x" }, status));
      await assert.rejects(h.backend.request("/api/x", { method: "POST", body: "{}" }));
      assert.equal(h.calls.length, 1);
    }
  });

  it("200 con cuerpo no JSON: error 'invalid', sin reintento", async () => {
    const h = harness(() => text("<html>", 200));
    const e = await fail(h.backend.request("/api/x"));
    assert.equal(e.kind, "invalid");
    assert.equal(h.calls.length, 1);
  });
});

// ─────────────────────────── Timeout ───────────────────────────

describe("timeout", () => {
  it("GET sin respuesta: aborta, marca 'timeout', sondea y reintenta de forma acotada", async () => {
    const h = harness((c) => (c.path === "/health" ? json({}) : "hang"), { cfg: { maxRecoveryRetries: 1 } });
    const e = await fail(h.backend.request("/api/x"));
    assert.equal(e.kind, "timeout");
    assert.equal(e.temporary, true);
    assert.equal(h.api().length, 2, "intento inicial + 1 reintento tras recuperación");
  });

  it("sondeo /health colgado también expira (no bloquea el monitor)", async () => {
    let n = 0;
    const h = harness((c) => (c.path === "/health" ? (++n === 1 ? "hang" : json({})) : n > 1 ? json({ ok: 1 }) : down()));
    assert.deepEqual(await h.backend.request("/api/x"), { ok: 1 });
    assert.equal(h.health().length, 2);
  });

  it("escritura que expira: un solo intento, marcada como no confirmada", async () => {
    const h = harness((c) => (c.path === "/health" ? json({}) : "hang"));
    const e = await fail(h.backend.request("/api/readings", { method: "POST", body: "{}" }));
    assert.equal(e.kind, "timeout");
    assert.equal(e.unconfirmed, true);
    assert.match(e.message, /No se pudo confirmar/);
    await h.tick();
    assert.equal(h.api().length, 1);
  });
});

// ─────────────────────────── GET: reintentos y deduplicación ───────────────────────────

describe("GET: reintentos y deduplicación", () => {
  it("reintenta tras recuperación y respeta el máximo de ciclos", async () => {
    const h = harness((c) => (c.path === "/health" ? json({}) : down()), { cfg: { maxRecoveryRetries: 2 } });
    await assert.rejects(h.backend.request("/api/x"));
    assert.equal(h.api().length, 3, "1 inicial + 2 reintentos, nunca más");
  });

  it("GET idénticos simultáneos comparten una sola petición y reciben copias independientes", async () => {
    const h = harness(async () => json({ list: [1, 2] }));
    const [a, b] = await Promise.all([
      h.backend.request<{ list: number[] }>("/api/readings"),
      h.backend.request<{ list: number[] }>("/api/readings"),
    ]);
    assert.equal(h.api().length, 1);
    a.list.push(3);
    assert.deepEqual(b.list, [1, 2]);
  });

  it("GET distintos o secuenciales no se deduplican", async () => {
    const h = harness(() => json({}));
    await h.backend.request("/api/a");
    await h.backend.request("/api/a");
    await h.backend.request("/api/b");
    assert.equal(h.api().length, 3);
  });
});

// ─────────────────────────── Escrituras: nunca se reintentan ───────────────────────────

describe("POST, PUT, PATCH y DELETE no se reintentan automáticamente", () => {
  for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
    it(`${method}: fallo de red → 1 solo envío, sin duplicar aunque el backend se recupere`, async () => {
      const h = harness((c) => (c.path === "/health" ? json({}) : down()));
      const e = await fail(h.backend.request("/api/x", { method, body: method === "DELETE" ? undefined : "{}" }));
      assert.ok(e instanceof ApiError);
      assert.equal(e.unconfirmed, true);
      assert.equal(e.temporary, true);
      assert.match(e.message, /Tus datos siguen en el formulario/);
      // Deja correr el monitor: tras recuperarse, no debe reenviarse la escritura.
      await h.backend.monitor.waitUntilOnline();
      await h.tick();
      assert.equal(h.api(method).length, 1);
      assert.equal(h.api().length, 1);
    });

    it(`${method}: respuesta 503 → 1 solo envío, no confirmada`, async () => {
      const h = harness((c) => (c.path === "/health" ? json({}) : text("down", 503)));
      const e = await fail(h.backend.request("/api/x", { method }));
      assert.equal(e.unconfirmed, true);
      await h.backend.monitor.waitUntilOnline();
      await h.tick();
      assert.equal(h.api().length, 1);
    });

    it(`${method}: con el backend en espera NO se envía (los datos no se pierden ni se duplican)`, async () => {
      const h = harness((c) => (c.path === "/health" ? down() : json({})), { sleep: "manual" });
      h.backend.monitor.reportFailure();
      const e = await fail(h.backend.request("/api/x", { method }));
      assert.equal(e.unconfirmed, false);
      assert.match(e.message, /No se envió nada/);
      assert.match(e.message, /tus datos siguen en el formulario/);
      assert.equal(h.api().length, 0);
    });
  }

  it("una escritura fallida avisa al monitor (estado 'waking') para que la pantalla global aparezca", async () => {
    const h = harness((c) => (c.path === "/health" ? down() : down()), { sleep: "manual" });
    await h.backend.request("/api/x", { method: "POST", body: "{}" }).catch(() => {});
    assert.equal(h.backend.monitor.getSnapshot().status, "waking");
  });
});

// ─────────────────────────── Subidas de archivos ───────────────────────────

class FakeXhr implements XhrLike {
  static instances: FakeXhr[] = [];
  sends = 0;
  opened: string[] = [];
  upload: XhrLike["upload"] = { onprogress: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;
  ontimeout: (() => void) | null = null;
  timeout = 0;
  status = 0;
  responseText = "";
  aborted = false;
  constructor() {
    FakeXhr.instances.push(this);
  }
  open(m: string, u: string) {
    this.opened.push(`${m} ${u}`);
  }
  setRequestHeader() {}
  send() {
    this.sends++;
  }
  abort() {
    this.aborted = true;
    this.onabort?.();
  }
  respond(status: number, body = "") {
    this.status = status;
    this.responseText = body;
    this.onload?.();
  }
}

describe("subidas de archivos", () => {
  const file = new File(["abc"], "factura.pdf", { type: "application/pdf" });
  function uploadHarness(handler: Handler = () => json({})) {
    FakeXhr.instances = [];
    const h = harness(handler, { sleep: "manual", cfg: { createXhr: () => new FakeXhr(), uploadTimeoutMs: 1234 } });
    return h;
  }
  const xhr = () => FakeXhr.instances[0];

  it("éxito: progreso real, timeout configurado y un solo envío", async () => {
    const h = uploadHarness();
    const progress: number[] = [];
    const p = h.backend.upload(`${BASE}/api/up`, file, { onProgress: (f) => progress.push(f) });
    xhr().upload.onprogress?.({ lengthComputable: true, loaded: 1, total: 4 });
    xhr().upload.onprogress?.({ lengthComputable: false, loaded: 0, total: 0 });
    xhr().respond(201, '{"id":3}');
    assert.deepEqual(await p, { id: 3 });
    assert.deepEqual(progress, [0.25]);
    assert.equal(xhr().timeout, 1234);
    assert.equal(xhr().sends, 1);
  });

  it("error de red: no confirmada, avisa al monitor y NO se reintenta", async () => {
    const h = uploadHarness((c) => (c.path === "/health" ? down() : json({})));
    const p = h.backend.upload(`${BASE}/api/up`, file);
    xhr().onerror?.();
    const e = await fail(p);
    assert.ok(e instanceof UploadError);
    assert.equal(e.unconfirmed, true);
    assert.equal(e.kind, "unreachable");
    assert.match(e.message, /No se reintenta sola/);
    assert.equal(h.backend.monitor.getSnapshot().status, "waking");
    await h.tick();
    assert.equal(FakeXhr.instances.length, 1);
    assert.equal(xhr().sends, 1);
  });

  it("timeout de subida: no confirmada, sin reintento", async () => {
    const h = uploadHarness();
    const p = h.backend.upload(`${BASE}/api/up`, file);
    xhr().ontimeout?.();
    const e = await fail(p);
    assert.equal(e.kind, "timeout");
    assert.equal(e.unconfirmed, true);
    assert.equal(xhr().sends, 1);
  });

  it("503 durante la subida: no confirmada y sin reintento automático", async () => {
    const h = uploadHarness();
    const p = h.backend.upload(`${BASE}/api/up`, file);
    xhr().respond(503, "starting");
    const e = await fail(p);
    assert.equal(e.unconfirmed, true);
    assert.equal(e.kind, "unavailable");
    assert.equal(FakeXhr.instances.length, 1);
  });

  it("422 y 500: errores reales sin pantalla de espera ni reintento", async () => {
    for (const [status, kind] of [[422, "client"], [500, "server"]] as const) {
      const h = uploadHarness();
      FakeXhr.instances = [];
      const p = h.backend.upload(`${BASE}/api/up`, file);
      FakeXhr.instances[0].respond(status, '{"detail":"archivo inválido"}');
      const e = await fail(p);
      assert.equal(e.kind, kind);
      assert.equal(e.unconfirmed, false);
      assert.equal(h.backend.monitor.getSnapshot().status, "online");
      assert.equal(FakeXhr.instances[0].sends, 1);
    }
  });

  it("con el backend en espera no se envía el archivo", async () => {
    const h = uploadHarness((c) => (c.path === "/health" ? down() : json({})));
    h.backend.monitor.reportFailure();
    const e = await fail(h.backend.upload(`${BASE}/api/up`, file));
    assert.ok(e instanceof UploadError);
    assert.match(e.message, /No se envió el archivo/);
    assert.equal(FakeXhr.instances.length, 0);
  });

  it("cancelación por AbortSignal", async () => {
    const h = uploadHarness();
    const ctrl = new AbortController();
    const p = h.backend.upload(`${BASE}/api/up`, file, { signal: ctrl.signal });
    ctrl.abort();
    const e = await fail(p);
    assert.match(e.message, /cancelada/);
    assert.equal(xhr().aborted, true);
  });
});

// ─────────────────────────── PWA en iOS: primer plano y bfcache ───────────────────────────

function fakeEnv() {
  type L = (e?: unknown) => void;
  const make = () => {
    const m = new Map<string, Set<L>>();
    return {
      m,
      addEventListener: (t: string, l: L) => (m.get(t) ?? m.set(t, new Set()).get(t)!).add(l),
      removeEventListener: (t: string, l: L) => m.get(t)?.delete(l),
      fire: (t: string, e?: unknown) => m.get(t)?.forEach((l) => l(e)),
      count: () => [...m.values()].reduce((n, s) => n + s.size, 0),
    };
  };
  const doc = Object.assign(make(), { visibilityState: "visible" });
  const win = make();
  return { doc, win, env: { document: doc, window: win } as unknown as LifecycleEnv };
}

describe("PWA iOS: recuperación al volver a primer plano", () => {
  it("tras >30 s en segundo plano revalida; si el backend durmió, muestra espera y se recupera solo", async () => {
    let asleep = false;
    const h = harness((c) => (c.path === "/health" ? (asleep ? down() : json({})) : json({})), { sleep: "manual" });
    const { doc, env } = fakeEnv();
    h.backend.attachLifecycle(env);

    doc.visibilityState = "hidden";
    doc.fire("visibilitychange");
    asleep = true; // Render durmió mientras la app estaba suspendida
    h.advance(10 * 60_000);
    doc.visibilityState = "visible";
    doc.fire("visibilitychange");
    await h.tick();
    assert.equal(h.backend.monitor.getSnapshot().status, "waking");

    asleep = false; // el backend despierta
    h.backend.monitor.retryNow();
    await h.backend.monitor.waitUntilOnline();
    assert.equal(h.backend.monitor.getSnapshot().status, "online");
    assert.equal(h.backend.monitor.getSnapshot().generation, 1);
  });

  it("vuelta rápida (<30 s): no hace sondeos innecesarios", async () => {
    const h = harness(() => json({}));
    const { doc, env } = fakeEnv();
    h.backend.attachLifecycle(env);
    doc.visibilityState = "hidden";
    doc.fire("visibilitychange");
    h.advance(5_000);
    doc.visibilityState = "visible";
    doc.fire("visibilitychange");
    await h.tick();
    assert.equal(h.health().length, 0);
  });

  it("si ya estaba en espera, volver a primer plano reintenta de inmediato (sin esperar el backoff)", async () => {
    let awake = false;
    const h = harness((c) => (c.path === "/health" ? (awake ? json({}) : down()) : json({})), { sleep: "manual" });
    const { doc, env } = fakeEnv();
    h.backend.attachLifecycle(env);
    h.backend.monitor.reportFailure();
    await h.tick();
    const before = h.health().length;
    awake = true;
    doc.visibilityState = "visible";
    doc.fire("visibilitychange");
    await h.backend.monitor.waitUntilOnline();
    assert.ok(h.health().length > before);
    assert.equal(h.backend.monitor.getSnapshot().status, "online");
  });

  it("pageshow con persisted (restauración desde bfcache de iOS) revalida; sin persisted se ignora", async () => {
    const h = harness(() => json({}));
    const { win, env } = fakeEnv();
    h.backend.attachLifecycle(env);
    win.fire("pageshow", { persisted: false });
    await h.tick();
    assert.equal(h.health().length, 0);
    win.fire("pageshow", { persisted: true });
    await h.tick();
    assert.equal(h.health().length, 1);
  });

  it("eventos online/offline del dispositivo: offline marca el estado y online reintenta", async () => {
    let online = false;
    let awake = false;
    const h = harness((c) => (c.path === "/health" ? (awake ? json({}) : down()) : json({})), {
      sleep: "manual",
      online: () => online,
    });
    const { win, env } = fakeEnv();
    h.backend.attachLifecycle(env);
    win.fire("offline");
    await h.tick();
    assert.equal(h.backend.monitor.getSnapshot().status, "offline");
    online = true;
    awake = true;
    win.fire("online");
    await h.backend.monitor.waitUntilOnline();
    assert.equal(h.backend.monitor.getSnapshot().status, "online");
  });

  it("detach elimina todos los listeners", () => {
    const h = harness(() => json({}));
    const { doc, win, env } = fakeEnv();
    const detach = h.backend.attachLifecycle(env);
    assert.ok(doc.count() + win.count() > 0);
    detach();
    assert.equal(doc.count() + win.count(), 0);
  });
});
