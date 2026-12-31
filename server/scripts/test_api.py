"""
Pruebas de integración de la API contra un backend LOCAL en modo Development (usa las cuentas de prueba
de appsettings.Development.json: superadmin y barbería "demo"). No apuntar a producción.

  # 1) Backend con DB limpia (borrar server/barberia.db) y límites de peticiones altos:
  cd server && RateLimit__Login=1000 RateLimit__Reservas=1000 ASPNETCORE_ENVIRONMENT=Development \
      ASPNETCORE_URLS=http://localhost:5000 dotnet run
  python scripts/test_api.py            # suite completa: permisos, aislamiento entre barberías, reservas...

  # 2) Reiniciar el backend con DB limpia y límites por defecto:
  python scripts/test_api.py limites    # concurrencia (1 sola reserva gana) y límites 429
"""
import json, sys, urllib.request, urllib.error, datetime, concurrent.futures

BASE = "http://localhost:5000"
fallos = []
total = 0

def call(method, path, body=None, token=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(BASE + path, data=data, method=method)
    req.add_header("Content-Type", "application/json")
    if token:
        req.add_header("Authorization", "Bearer " + token)
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            txt = r.read().decode()
            return r.status, (json.loads(txt) if txt else None)
    except urllib.error.HTTPError as e:
        txt = e.read().decode()
        try:
            return e.code, json.loads(txt)
        except Exception:
            return e.code, txt

def check(nombre, cond, detalle=""):
    global total
    total += 1
    if cond:
        print(f"  ok   {nombre}")
    else:
        print(f"  FAIL {nombre} {detalle}")
        fallos.append(nombre)

MODO = sys.argv[1] if len(sys.argv) > 1 else "full"
hoy = datetime.date.today()
manana = (hoy + datetime.timedelta(days=1)).isoformat()
pasado = (hoy - datetime.timedelta(days=10)).isoformat()

def limites():
    s, r = call("POST", "/api/auth/login", {"email": "demo@local.test", "password": "DemoLocal#2026", "slug": "demo"})
    base = {"nombre": "Juan Pérez", "telefono": "099 123 456", "servicio": "Corte de Cabello", "barbero": "Diego", "fecha": manana, "hora": "09:00"}
    print("== Reservas simultáneas (capacidad 1, 12 peticiones a la vez)")
    def reservar(i):
        return call("POST", "/api/b/demo/reservas", {**base, "nombre": f"Cliente {i:02d}", "hora": "10:00"})[0]
    with concurrent.futures.ThreadPoolExecutor(max_workers=12) as ex:
        codigos = list(ex.map(reservar, range(12)))
    check("exactamente 1 reserva gana, el resto 409", codigos.count(200) == 1 and codigos.count(409) == 11, sorted(codigos))
    _, ocup = call("GET", f"/api/b/demo/ocupacion?fecha={manana}")
    check("la base quedó con 1 sola reserva a las 10:00", ocup == [{"hora": "10:00", "cantidad": 1}], ocup)
    print("== Límite de intentos de login")
    codigos = [call("POST", "/api/auth/login", {"email": "demo@local.test", "password": "mala", "slug": "demo"})[0] for _ in range(14)]
    check("los primeros fallos dan 401 y después 429", codigos[0] == 401 and 429 in codigos, codigos)
    print("== Límite de reservas por IP")
    codigos = [call("POST", "/api/b/demo/reservas", {**base, "hora": "11:00", "nombre": f"Spam {i:02d}"})[0] for i in range(25)]
    check("tras 20 reservas por minuto aparece 429", 429 in codigos, codigos)

if MODO == "limites":
    limites()
    print(f"\n{total - len(fallos)}/{total} pruebas OK")
    sys.exit(1 if fallos else 0)

print("== Público")
s, info = call("GET", "/api/b/demo")
check("GET /api/b/demo 200", s == 200, s)
check("info trae servicios, barberos y horarios", s == 200 and len(info["servicios"]) == 3 and len(info["barberos"]) == 1 and len(info["horarios"]) == 6, info)
check("slug inexistente -> 404", call("GET", "/api/b/noexiste")[0] == 404)
check("slug se normaliza a minúsculas", call("GET", "/api/b/DEMO")[0] == 200)

print("== Login")
s, r = call("POST", "/api/auth/login", {"email": "demo@local.test", "password": "mala", "slug": "demo"})
check("password incorrecta -> 401", s == 401, (s, r))
s, r = call("POST", "/api/auth/login", {"email": "nadie@x.com", "password": "DemoLocal#2026"})
check("usuario inexistente -> 401", s == 401)
s, r = call("POST", "/api/auth/login", {"email": "demo@local.test", "password": "DemoLocal#2026", "slug": "otra"})
check("admin con slug ajeno -> 401", s == 401)
s, r = call("POST", "/api/auth/login", {"email": "demo@local.test", "password": "DemoLocal#2026", "slug": "demo"})
check("login admin demo -> 200 con token", s == 200 and r.get("token") and r["rol"] == "admin" and r["slug"] == "demo", (s, r))
tok_demo = r["token"]
s, r = call("POST", "/api/auth/login", {"email": "super@local.test", "password": "SuperLocal#2026"})
check("login superadmin -> 200", s == 200 and r["rol"] == "superadmin", (s, r))
tok_super = r["token"]
s, r = call("POST", "/api/auth/login", {"email": "no-es-un-email", "password": "x"})
check("body inválido -> 400 con {error}", s == 400 and "error" in r, (s, r))

print("== Permisos")
check("admin sin token -> 401", call("GET", "/api/admin/reservas")[0] == 401)
check("token falso -> 401", call("GET", "/api/admin/reservas", token="abc.def.ghi")[0] == 401)
check("superadmin en ruta admin -> 403", call("GET", "/api/admin/reservas", token=tok_super)[0] == 403)
check("admin en ruta super -> 403", call("GET", "/api/super/barberias", token=tok_demo)[0] == 403)
check("super sin token -> 401", call("GET", "/api/super/barberias")[0] == 401)
check("admin demo accede a sus reservas", call("GET", "/api/admin/reservas", token=tok_demo)[0] == 200)

print("== Alta de barberías (superadmin)")
alta = {"nombre": "Barbería B", "slug": "barberia-b", "adminEmail": "b@local.test", "adminPassword": "ClaveB#2026x"}
s, r = call("POST", "/api/super/barberias", alta, tok_super)
check("crear barbería B -> 200", s == 200 and r["slug"] == "barberia-b", (s, r))
check("slug duplicado -> 409", call("POST", "/api/super/barberias", {**alta, "adminEmail": "otro@x.com"}, tok_super)[0] == 409)
check("email duplicado -> 409", call("POST", "/api/super/barberias", {**alta, "slug": "otro-slug"}, tok_super)[0] == 409)
check("slug reservado -> 400", call("POST", "/api/super/barberias", {**alta, "slug": "admin", "adminEmail": "z@x.com"}, tok_super)[0] == 400)
check("slug con mayúsculas/espacios -> normaliza o 400", call("POST", "/api/super/barberias", {**alta, "slug": "Mal Slug!", "adminEmail": "y@x.com"}, tok_super)[0] == 400)
check("password corta -> 400", call("POST", "/api/super/barberias", {**alta, "slug": "corta", "adminEmail": "w@x.com", "adminPassword": "123"}, tok_super)[0] == 400)
s, lista = call("GET", "/api/super/barberias", token=tok_super)
check("listado super incluye demo y B", s == 200 and {b["slug"] for b in lista} == {"demo", "barberia-b"}, lista)
s, r = call("POST", "/api/auth/login", {"email": "b@local.test", "password": "ClaveB#2026x", "slug": "barberia-b"})
check("login admin B", s == 200, (s, r))
tok_b = r["token"]
check("admin B no puede entrar con slug demo", call("POST", "/api/auth/login", {"email": "b@local.test", "password": "ClaveB#2026x", "slug": "demo"})[0] == 401)

print("== Aislamiento entre barberías")
s, r = call("POST", "/api/admin/servicios", {"nombre": "Servicio SOLO de B", "precio": "$999", "duracion": "10 min"}, tok_b)
check("B crea servicio", s == 200, (s, r))
id_servicio_b = r["id"]
_, info_demo = call("GET", "/api/b/demo")
_, info_b = call("GET", "/api/b/barberia-b")
check("demo NO ve el servicio de B (público)", all(x["nombre"] != "Servicio SOLO de B" for x in info_demo["servicios"]))
check("B sí lo ve (público)", any(x["nombre"] == "Servicio SOLO de B" for x in info_b["servicios"]))
_, adm_demo = call("GET", "/api/admin/servicios", token=tok_demo)
check("demo NO ve el servicio de B (admin)", all(x["nombre"] != "Servicio SOLO de B" for x in adm_demo))
check("demo no puede borrar servicio de B -> 404", call("DELETE", f"/api/admin/servicios/{id_servicio_b}", token=tok_demo)[0] == 404)
check("demo no puede editar servicio de B -> 404", call("PUT", f"/api/admin/servicios/{id_servicio_b}", {"nombre": "xx", "precio": "1", "duracion": "1"}, tok_demo)[0] == 404)
check("el servicio de B sigue existiendo", any(x["id"] == id_servicio_b for x in call("GET", "/api/admin/servicios", token=tok_b)[1]))
# el cliente no puede forzar el tenant mandando BarberiaId en el body
s, r = call("POST", "/api/admin/servicios", {"nombre": "Intento", "precio": "$1", "duracion": "1 min", "barberiaId": 1}, tok_b)
_, adm_b = call("GET", "/api/admin/servicios", token=tok_b)
check("BarberiaId del body se ignora (queda en B)", any(x["nombre"] == "Intento" for x in adm_b) and all(x["nombre"] != "Intento" for x in call("GET", "/api/admin/servicios", token=tok_demo)[1]))

print("== Reservas")
base = {"nombre": "Juan Pérez", "telefono": "099 123 456", "servicio": "Corte de Cabello", "barbero": "Diego", "fecha": manana, "hora": "09:00"}
s, r = call("POST", "/api/b/demo/reservas", base)
check("reserva válida -> 200", s == 200 and r["success"], (s, r))
id_reserva_demo = r["id"]
s, r = call("POST", "/api/b/demo/reservas", {**base, "nombre": "Otra Persona"})
check("mismo horario con capacidad 1 -> 409", s == 409, (s, r))
check("fecha pasada -> 400", call("POST", "/api/b/demo/reservas", {**base, "fecha": pasado})[0] == 400)
check("fecha con formato malo -> 400", call("POST", "/api/b/demo/reservas", {**base, "fecha": "mañana"})[0] == 400)
check("servicio inexistente -> 400", call("POST", "/api/b/demo/reservas", {**base, "servicio": "Inventado", "hora": "10:00"})[0] == 400)
check("barbero inexistente -> 400", call("POST", "/api/b/demo/reservas", {**base, "barbero": "Nadie", "hora": "10:00"})[0] == 400)
check("hora que no existe en la barbería -> 400", call("POST", "/api/b/demo/reservas", {**base, "hora": "03:00"})[0] == 400)
check("nombre muy corto -> 400", call("POST", "/api/b/demo/reservas", {**base, "nombre": "A", "hora": "10:00"})[0] == 400)
check("teléfono inválido -> 400", call("POST", "/api/b/demo/reservas", {**base, "telefono": "abc", "hora": "10:00"})[0] == 400)
check("slug inexistente en reserva -> 404", call("POST", "/api/b/noexiste/reservas", base)[0] == 404)
_, ocup = call("GET", f"/api/b/demo/ocupacion?fecha={manana}")
check("ocupación refleja la reserva", ocup == [{"hora": "09:00", "cantidad": 1}], ocup)
check("ocupación con fecha mala -> 400", call("GET", "/api/b/demo/ocupacion?fecha=xx")[0] == 400)
_, ocup_b = call("GET", f"/api/b/barberia-b/ocupacion?fecha={manana}")
check("la ocupación de demo no se filtra a B", ocup_b == [], ocup_b)
# B tiene el mismo horario libre aunque demo esté lleno
s, _ = call("POST", "/api/admin/barberos", {"nombre": "Pepe", "especialidad": "Clásico"}, tok_b)
s, r = call("POST", "/api/b/barberia-b/reservas", {**base, "barbero": "Pepe"})
check("el cupo de B es independiente del de demo", s == 200, (s, r))
_, res_demo = call("GET", "/api/admin/reservas", token=tok_demo)
_, res_b = call("GET", "/api/admin/reservas", token=tok_b)
check("admin demo ve solo 1 reserva (la suya)", len(res_demo) == 1, res_demo)
check("admin B ve solo 1 reserva (la suya)", len(res_b) == 1, res_b)
check("B no puede cancelar reserva de demo -> 404", call("DELETE", f"/api/admin/reservas/{id_reserva_demo}", token=tok_b)[0] == 404)

print("== Reservas simultáneas (capacidad 1, 12 peticiones a la vez)")
def reservar(i):
    return call("POST", "/api/b/demo/reservas", {**base, "nombre": f"Cliente {i:02d}", "hora": "10:00"})[0]
with concurrent.futures.ThreadPoolExecutor(max_workers=12) as ex:
    codigos = list(ex.map(reservar, range(12)))
check("exactamente 1 reserva gana, el resto 409", codigos.count(200) == 1 and codigos.count(409) == 11, sorted(codigos))
_, ocup = call("GET", f"/api/b/demo/ocupacion?fecha={manana}")
check("la base quedó con 1 sola reserva a las 10:00", {"hora": "10:00", "cantidad": 1} in ocup, ocup)

print("== Configuración, horarios y cancelación")
s, cfg = call("GET", "/api/admin/config", token=tok_demo)
check("GET config", s == 200 and cfg["slug"] == "demo", cfg)
check("config válida", call("PUT", "/api/admin/config", {"nombreNegocio": "Demo Renombrada", "whatsapp": "59899111222", "prefijo": "598", "capacidad": 2}, tok_demo)[0] == 200)
check("capacidad 0 -> 400", call("PUT", "/api/admin/config", {"nombreNegocio": "X Y", "whatsapp": "59899111222", "prefijo": "598", "capacidad": 0}, tok_demo)[0] == 400)
check("whatsapp con letras -> 400", call("PUT", "/api/admin/config", {"nombreNegocio": "X Y", "whatsapp": "+598 abc", "prefijo": "598", "capacidad": 1}, tok_demo)[0] == 400)
_, info_demo = call("GET", "/api/b/demo")
check("el cambio de config se ve en lo público", info_demo["nombreNegocio"] == "Demo Renombrada" and info_demo["capacidad"] == 2 and info_demo["whatsapp"] == "59899111222")
check("el cambio de demo no tocó a B", call("GET", "/api/b/barberia-b")[1]["nombreNegocio"] == "Barbería B")
s, r = call("POST", "/api/admin/horarios", {"hora": "18:30"}, tok_demo)
check("crear horario", s == 200, (s, r))
check("horario duplicado -> 409", call("POST", "/api/admin/horarios", {"hora": "18:30"}, tok_demo)[0] == 409)
check("horario con formato malo -> 400", call("POST", "/api/admin/horarios", {"hora": "25:99"}, tok_demo)[0] == 400)
check("B no puede borrar horario de demo -> 404", call("DELETE", f"/api/admin/horarios/{r['id']}", token=tok_b)[0] == 404)
check("demo borra su horario", call("DELETE", f"/api/admin/horarios/{r['id']}", token=tok_demo)[0] == 200)
check("demo cancela su reserva", call("DELETE", f"/api/admin/reservas/{id_reserva_demo}", token=tok_demo)[0] == 200)

print("== Desactivar barbería")
s, r = call("PUT", f"/api/super/barberias/{[b for b in lista if b['slug']=='barberia-b'][0]['id']}/activa", {"activa": False}, tok_super)
check("superadmin desactiva B", s == 200 and r["activa"] is False, (s, r))
check("B desactivada: público -> 404", call("GET", "/api/b/barberia-b")[0] == 404)
check("B desactivada: token viejo -> 403", call("GET", "/api/admin/reservas", token=tok_b)[0] == 403)
check("B desactivada: login -> 403", call("POST", "/api/auth/login", {"email": "b@local.test", "password": "ClaveB#2026x", "slug": "barberia-b"})[0] == 403)
idb = [b for b in lista if b['slug']=='barberia-b'][0]['id']
check("superadmin reactiva B", call("PUT", f"/api/super/barberias/{idb}/activa", {"activa": True}, tok_super)[0] == 200)
check("superadmin cambia password del admin de B", call("PUT", f"/api/super/barberias/{idb}/password", {"password": "NuevaClave#2026"}, tok_super)[0] == 200)
check("login con la password nueva", call("POST", "/api/auth/login", {"email": "b@local.test", "password": "NuevaClave#2026", "slug": "barberia-b"})[0] == 200)
check("la password vieja ya no sirve", call("POST", "/api/auth/login", {"email": "b@local.test", "password": "ClaveB#2026x", "slug": "barberia-b"})[0] == 401)

print("== Edición de slug y email (superadmin)")
ed = {"slug": "barberia-bb", "adminEmail": "bb@local.test"}
check("editar sin token -> 401", call("PUT", f"/api/super/barberias/{idb}", ed)[0] == 401)
check("editar como admin -> 403", call("PUT", f"/api/super/barberias/{idb}", ed, tok_demo)[0] == 403)
check("editar id inexistente -> 404", call("PUT", "/api/super/barberias/99999", ed, tok_super)[0] == 404)
check("editar slug reservado -> 400", call("PUT", f"/api/super/barberias/{idb}", {**ed, "slug": "super"}, tok_super)[0] == 400)
check("editar slug inválido -> 400", call("PUT", f"/api/super/barberias/{idb}", {**ed, "slug": "Mal Slug!"}, tok_super)[0] == 400)
check("editar email inválido -> 400", call("PUT", f"/api/super/barberias/{idb}", {**ed, "adminEmail": "no-es-email"}, tok_super)[0] == 400)
check("editar con slug de otra barbería -> 409", call("PUT", f"/api/super/barberias/{idb}", {**ed, "slug": "demo"}, tok_super)[0] == 409)
check("editar con email de otro usuario -> 409", call("PUT", f"/api/super/barberias/{idb}", {**ed, "adminEmail": "demo@local.test"}, tok_super)[0] == 409)
check("tras los rechazos B sigue igual", call("GET", "/api/b/barberia-b")[0] == 200)
s, r = call("PUT", f"/api/super/barberias/{idb}", {"slug": "barberia-bb", "adminEmail": "  BB@Local.Test "}, tok_super)
check("editar slug y email -> 200 (normaliza)", s == 200 and r["slug"] == "barberia-bb" and r["adminEmail"] == "bb@local.test", (s, r))
check("slug viejo ya no existe -> 404", call("GET", "/api/b/barberia-b")[0] == 404)
check("slug nuevo responde -> 200", call("GET", "/api/b/barberia-bb")[0] == 200)
check("login con el email viejo -> 401", call("POST", "/api/auth/login", {"email": "b@local.test", "password": "NuevaClave#2026", "slug": "barberia-bb"})[0] == 401)
check("login con slug viejo -> 401", call("POST", "/api/auth/login", {"email": "bb@local.test", "password": "NuevaClave#2026", "slug": "barberia-b"})[0] == 401)
s, r = call("POST", "/api/auth/login", {"email": "bb@local.test", "password": "NuevaClave#2026", "slug": "barberia-bb"})
check("login con email y slug nuevos -> 200", s == 200 and r.get("slug") == "barberia-bb", (s, r))
check("token anterior sigue válido (el tenant va por id)", call("GET", "/api/admin/reservas", token=tok_b)[0] == 200)
check("editar con los mismos valores es idempotente", call("PUT", f"/api/super/barberias/{idb}", {"slug": "barberia-bb", "adminEmail": "bb@local.test"}, tok_super)[0] == 200)
check("demo no se vio afectada", call("GET", "/api/b/demo")[0] == 200)

print("== Superadmin entra como admin de una barbería")
check("entrar sin token -> 401", call("POST", f"/api/super/barberias/{idb}/entrar")[0] == 401)
check("entrar como admin -> 403", call("POST", f"/api/super/barberias/{idb}/entrar", token=tok_demo)[0] == 403)
check("entrar a id inexistente -> 404", call("POST", "/api/super/barberias/99999/entrar", token=tok_super)[0] == 404)
s, r = call("POST", f"/api/super/barberias/{idb}/entrar", token=tok_super)
check("entrar -> 200 con rol admin y slug de B", s == 200 and r["rol"] == "admin" and r["slug"] == "barberia-bb" and r["token"], (s, r))
tok_ent = r["token"]
import base64
payload = json.loads(base64.urlsafe_b64decode(tok_ent.split(".")[1] + "=="))
check("el token lleva el claim impersonado", payload.get("impersonado") == "true" and payload.get("role") == "admin", payload)
check("el token dura 2 h como mucho", 0 < payload["exp"] - datetime.datetime.now(datetime.timezone.utc).timestamp() <= 7200 + 60, payload["exp"])
check("el token no sirve en las rutas de superadmin", call("GET", "/api/super/barberias", token=tok_ent)[0] == 403)
s1, l_ent = call("GET", "/api/admin/servicios", token=tok_ent)
s2, l_b = call("GET", "/api/admin/servicios", token=tok_b)
check("con ese token ve los servicios de B, no los de demo", s1 == 200 and l_ent == l_b, (s1, s2))

print("== Barberos: crear, editar, aislamiento")
s, bar = call("POST", "/api/admin/barberos", {"nombre": "Luis", "especialidad": "Fade"}, tok_ent)
check("crear barbero con el token de entrada", s == 200 and bar["nombre"] == "Luis", (s, bar))
s, r = call("PUT", f"/api/admin/barberos/{bar['id']}", {"nombre": "  Luis Mario ", "especialidad": "Clásico"}, tok_ent)
check("editar barbero -> 200 (normaliza)", s == 200 and r["nombre"] == "Luis Mario" and r["especialidad"] == "Clásico", (s, r))
check("editar barbero con nombre corto -> 400", call("PUT", f"/api/admin/barberos/{bar['id']}", {"nombre": "x"}, tok_ent)[0] == 400)
check("editar barbero inexistente -> 404", call("PUT", "/api/admin/barberos/99999", {"nombre": "Nadie"}, tok_ent)[0] == 404)
check("demo no puede editar barbero de B -> 404", call("PUT", f"/api/admin/barberos/{bar['id']}", {"nombre": "Hack"}, tok_demo)[0] == 404)
check("demo no puede borrar barbero de B -> 404", call("DELETE", f"/api/admin/barberos/{bar['id']}", token=tok_demo)[0] == 404)
check("el barbero de B quedó intacto", any(b["nombre"] == "Luis Mario" for b in call("GET", "/api/b/barberia-bb")[1]["barberos"]))
check("borrar barbero con el token de entrada", call("DELETE", f"/api/admin/barberos/{bar['id']}", token=tok_ent)[0] == 200)

print("== Alta con primer barbero")
s, r = call("POST", "/api/super/barberias", {"nombre": "Barbería C", "slug": "barberia-c", "adminEmail": "c@local.test", "adminPassword": "ClaveC#2026x", "barbero": " Pedro "}, tok_super)
check("alta con primer barbero -> 200", s == 200, (s, r))
check("la barbería nueva ya tiene su barbero", [b["nombre"] for b in call("GET", "/api/b/barberia-c")[1]["barberos"]] == ["Pedro"])
s, r = call("POST", "/api/super/barberias", {"nombre": "Barbería D", "slug": "barberia-d", "adminEmail": "d@local.test", "adminPassword": "ClaveD#2026x"}, tok_super)
check("alta sin barbero sigue siendo válida", s == 200 and call("GET", "/api/b/barberia-d")[1]["barberos"] == [], (s, r))
check("alta con barbero de nombre corto -> 400", call("POST", "/api/super/barberias", {"nombre": "Barbería E", "slug": "barberia-e", "adminEmail": "e@local.test", "adminPassword": "ClaveE#2026x", "barbero": "x"}, tok_super)[0] == 400)
check("tras el 400 no se creó barberia-e", call("GET", "/api/b/barberia-e")[0] == 404)

print("== Estado de configuración en el listado")
s, lista = call("GET", "/api/super/barberias", token=tok_super)
por_slug = {b["slug"]: b for b in lista}
c, d, demo = por_slug["barberia-c"], por_slug["barberia-d"], por_slug["demo"]
check("el listado trae los contadores y el WhatsApp", all(k in c for k in ("barberos", "servicios", "horarios", "whatsappConfigurado")), c)
check("C: 1 barbero, 3 servicios, 6 horarios, sin WhatsApp", (c["barberos"], c["servicios"], c["horarios"], c["whatsappConfigurado"]) == (1, 3, 6, False), c)
check("D (sin barbero): 0 barberos", d["barberos"] == 0, d)
check("demo tiene WhatsApp configurado", demo["whatsappConfigurado"] is True, demo)
pub = call("GET", "/api/b/demo")[1]
check("los contadores de demo coinciden con lo que ve el público", (demo["barberos"], demo["servicios"]) == (len(pub["barberos"]), len(pub["servicios"])), (demo, pub))

print("== Entrar a una barbería desactivada")
s, lista = call("GET", "/api/super/barberias", token=tok_super)
idd = [b for b in lista if b["slug"] == "barberia-d"][0]["id"]
call("PUT", f"/api/super/barberias/{idd}/activa", {"activa": False}, tok_super)
check("entrar a una desactivada -> 409", call("POST", f"/api/super/barberias/{idd}/entrar", token=tok_super)[0] == 409)

print("== Invitación por enlace")
s, r = call("POST", "/api/super/barberias", {"nombre": "Barbería F", "slug": "barberia-f", "adminEmail": "f@local.test", "barbero": "Luis"}, tok_super)
inv = (r or {}).get("invitacion") if isinstance(r, dict) else None
check("alta sin contraseña -> 200 con invitación", s == 200 and inv and len(inv.get("token", "")) >= 40 and inv.get("expiraEn"), (s, r))
id_f = r["id"] if s == 200 else 0
tok_inv = inv["token"] if inv else "x"
s, r2 = call("POST", "/api/super/barberias", {"nombre": "Barbería G", "slug": "barberia-g", "adminEmail": "g@local.test", "adminPassword": "ClaveG#2026x"}, tok_super)
check("alta con contraseña sigue sin invitación", s == 200 and r2.get("invitacion") is None, (s, r2))
lista = call("GET", "/api/super/barberias", token=tok_super)[1]
f = [b for b in lista if b["slug"] == "barberia-f"][0]
c = [b for b in lista if b["slug"] == "barberia-c"][0]
check("el listado marca a F sin contraseña y con invitación pendiente", f["duenioTienePassword"] is False and f["invitacionPendienteHasta"], f)
check("el listado marca a C con contraseña y sin invitación", c["duenioTienePassword"] is True and c["invitacionPendienteHasta"] is None, c)
check("sin contraseña elegida no se puede entrar", call("POST", "/api/auth/login", {"email": "f@local.test", "password": "cualquiera123"})[0] == 401)
s, info = call("GET", f"/api/auth/invitacion/{tok_inv}")
check("la invitación muestra email y barbería", s == 200 and info["email"] == "f@local.test" and info["nombreNegocio"] == "Barbería F", (s, info))
check("código inventado -> 404", call("GET", "/api/auth/invitacion/codigo-que-no-existe")[0] == 404)
check("código absurdamente largo -> 404", call("GET", "/api/auth/invitacion/" + "a" * 200)[0] == 404)
check("aceptar con contraseña corta -> 400", call("POST", f"/api/auth/invitacion/{tok_inv}/aceptar", {"password": "123"})[0] == 400)
check("tras el 400 el enlace sigue sirviendo", call("GET", f"/api/auth/invitacion/{tok_inv}")[0] == 200)
s, r = call("POST", f"/api/auth/invitacion/{tok_inv}/aceptar", {"password": "ClaveF#2026x"})
check("aceptar -> 200 con sesión de admin de su barbería", s == 200 and r["rol"] == "admin" and r["slug"] == "barberia-f" and r["token"], (s, r))
check("la sesión recibida sirve en el panel", call("GET", "/api/admin/servicios", token=r["token"] if s == 200 else "x")[0] == 200)
check("el enlace ya no sirve para consultar -> 404", call("GET", f"/api/auth/invitacion/{tok_inv}")[0] == 404)
check("ni para aceptar de nuevo -> 404", call("POST", f"/api/auth/invitacion/{tok_inv}/aceptar", {"password": "OtraClave#2026"})[0] == 404)
check("login normal con la contraseña elegida -> 200", call("POST", "/api/auth/login", {"email": "f@local.test", "password": "ClaveF#2026x"})[0] == 200)
lista = call("GET", "/api/super/barberias", token=tok_super)[1]
f = [b for b in lista if b["slug"] == "barberia-f"][0]
check("el listado ya muestra a F con contraseña y sin invitación pendiente", f["duenioTienePassword"] is True and f["invitacionPendienteHasta"] is None, f)

print("== Reenvío de invitación (olvidé mi contraseña)")
check("generar invitación sin token -> 401", call("POST", f"/api/super/barberias/{id_f}/invitacion")[0] == 401)
check("generar invitación siendo admin -> 403", call("POST", f"/api/super/barberias/{id_f}/invitacion", token=tok_demo)[0] == 403)
check("generar invitación de una barbería inexistente -> 404", call("POST", "/api/super/barberias/99999/invitacion", token=tok_super)[0] == 404)
s, i1 = call("POST", f"/api/super/barberias/{id_f}/invitacion", token=tok_super)
check("generar invitación -> 200 con código y email", s == 200 and len(i1["token"]) >= 40 and i1["email"] == "f@local.test", (s, i1))
check("mientras no se acepte, la contraseña vieja sigue valiendo", call("POST", "/api/auth/login", {"email": "f@local.test", "password": "ClaveF#2026x"})[0] == 200)
s, i2 = call("POST", f"/api/super/barberias/{id_f}/invitacion", token=tok_super)
check("una invitación nueva anula la anterior", call("GET", f"/api/auth/invitacion/{i1['token']}")[0] == 404 and call("GET", f"/api/auth/invitacion/{i2['token']}")[0] == 200)
s, r = call("POST", f"/api/auth/invitacion/{i2['token']}/aceptar", {"password": "ClaveF#nueva2027"})
check("aceptar el reenvío -> 200", s == 200, (s, r))
check("la contraseña vieja deja de valer", call("POST", "/api/auth/login", {"email": "f@local.test", "password": "ClaveF#2026x"})[0] == 401)
check("la nueva funciona", call("POST", "/api/auth/login", {"email": "f@local.test", "password": "ClaveF#nueva2027"})[0] == 200)

print("== Invitación: barbería desactivada y aceptaciones simultáneas")
s, i3 = call("POST", f"/api/super/barberias/{id_f}/invitacion", token=tok_super)
call("PUT", f"/api/super/barberias/{id_f}/activa", {"activa": False}, tok_super)
check("aceptar con la barbería desactivada -> 403", call("POST", f"/api/auth/invitacion/{i3['token']}/aceptar", {"password": "ClaveF#otra2028"})[0] == 403)
call("PUT", f"/api/super/barberias/{id_f}/activa", {"activa": True}, tok_super)
check("tras el 403 el enlace sigue vivo", call("GET", f"/api/auth/invitacion/{i3['token']}")[0] == 200)
def aceptar(i):
    return call("POST", f"/api/auth/invitacion/{i3['token']}/aceptar", {"password": f"ClaveSim#{i:02d}2029"})[0]
with concurrent.futures.ThreadPoolExecutor(max_workers=8) as ex:
    codigos = list(ex.map(aceptar, range(8)))
check("con 8 aceptaciones a la vez solo una gana", codigos.count(200) == 1 and codigos.count(404) == 7, sorted(codigos))

print(f"\n{total - len(fallos)}/{total} pruebas OK")
if fallos:
    print("FALLARON:", fallos)
    sys.exit(1)
