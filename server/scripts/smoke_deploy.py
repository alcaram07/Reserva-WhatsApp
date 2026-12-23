"""
Comprobación de solo lectura de un despliegue (no crea ni modifica datos).

  python scripts/smoke_deploy.py <URL_BACKEND> <URL_FRONTEND>
  # ej: python scripts/smoke_deploy.py https://reserva-whatsapp.onrender.com https://reserva-whats-app.vercel.app

Opcional: si existen las variables SUPERADMIN_EMAIL y SUPERADMIN_PASSWORD también prueba el login del superadmin
(las lee del entorno; no las pases por argumento para que no queden en el historial del shell).
El primer request puede tardar ~20-60 s si Render tiene el servicio dormido.
"""
import json, os, sys, time, urllib.request, urllib.error

if len(sys.argv) != 3:
    print(__doc__)
    sys.exit(2)

API = sys.argv[1].rstrip("/")
FRONT = sys.argv[2].rstrip("/")
fallos, total = [], 0


def http(method, url, body=None, headers=None, timeout=90):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method, headers=headers or {})
    if body is not None:
        req.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, {k.lower(): v for k, v in r.headers.items()}, r.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        return e.code, {k.lower(): v for k, v in e.headers.items()}, e.read().decode("utf-8", "replace")


def check(nombre, ok, detalle=""):
    global total
    total += 1
    print(("  ok   " if ok else "  FAIL ") + nombre + ("" if ok else f"  -> {detalle}"))
    if not ok:
        fallos.append(nombre)


print(f"Backend:  {API}\nFrontend: {FRONT}\n")

print("== Backend")
t0 = time.time()
s, _, b = http("GET", API + "/health")
check(f"/health responde 200 ({time.time() - t0:.0f} s)", s == 200, (s, b[:100]))

s, h, _ = http("OPTIONS", API + "/api/auth/login", headers={
    "Origin": FRONT, "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "content-type"})
check("CORS permite el origen del frontend", h.get("access-control-allow-origin") == FRONT, (s, h.get("access-control-allow-origin")))

s, h, _ = http("OPTIONS", API + "/api/auth/login", headers={
    "Origin": "https://sitio-malo.example", "Access-Control-Request-Method": "POST"})
check("CORS NO permite otros orígenes", not h.get("access-control-allow-origin"), h.get("access-control-allow-origin"))

s, _, b = http("GET", API + "/api/b/esta-barberia-no-existe")
check("slug inexistente -> 404 con {error}", s == 404 and "error" in b, (s, b[:100]))

s, _, _ = http("GET", API + "/api/admin/reservas")
check("API de admin sin token -> 401", s == 401, s)

s, _, _ = http("GET", API + "/api/super/barberias")
check("API de superadmin sin token -> 401", s == 401, s)

s, _, _ = http("POST", API + "/api/auth/login", {"email": "nadie@ejemplo.test", "password": "incorrecta123"})
check("login con datos falsos -> 401", s == 401, s)

email, password = os.environ.get("SUPERADMIN_EMAIL"), os.environ.get("SUPERADMIN_PASSWORD")
if email and password:
    s, _, b = http("POST", API + "/api/auth/login", {"email": email, "password": password})
    check("login del superadmin -> 200 con token", s == 200 and "token" in b, s)
else:
    print("  (omitido: login del superadmin; defini SUPERADMIN_EMAIL y SUPERADMIN_PASSWORD para probarlo)")

print("\n== Frontend")
s, _, b = http("GET", FRONT + "/")
check("la portada carga (200)", s == 200 and "<div id=\"root\">" in b, s)
s, _, b = http("GET", FRONT + "/b/cualquier-slug")
check("enlace directo /b/<slug> sirve la app (rewrite SPA de vercel.json)", s == 200 and "<div id=\"root\">" in b, s)

print(f"\n{total - len(fallos)}/{total} comprobaciones OK")
if fallos:
    print("FALLARON:", fallos)
    sys.exit(1)
