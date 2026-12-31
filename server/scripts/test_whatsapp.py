"""
Prueba de los avisos automáticos por WhatsApp Cloud API contra un Meta FALSO (no contacta a Meta de verdad).
Levanta un servidor simulado en el puerto 9100 y comprueba el mensaje enviado, los reintentos y que la reserva
nunca falle. Requiere un backend LOCAL con DB limpia y estas variables:

  cd server && WHATSAPP_TOKEN=token-falso WHATSAPP_PHONE_NUMBER_ID=111222333 \
      WHATSAPP_API_URL=http://localhost:9100 RateLimit__Reservas=1000 RateLimit__Login=1000 \
      ASPNETCORE_ENVIRONMENT=Development ASPNETCORE_URLS=http://localhost:5000 dotnet run
  python scripts/test_whatsapp.py
"""
import json, sys, time, threading, datetime, urllib.request, urllib.error
from http.server import BaseHTTPRequestHandler, HTTPServer

BASE = "http://localhost:5000"
recibidos = []          # peticiones que llegaron al Meta falso
respuestas = []         # códigos HTTP a devolver, en orden (se vacía; si no hay, 200)

class MetaFalso(BaseHTTPRequestHandler):
    def do_POST(self):
        if self.headers.get("Transfer-Encoding", "").lower() == "chunked":
            crudo = b""
            while True:
                n = int(self.rfile.readline().strip() or b"0", 16)
                if n == 0:
                    self.rfile.readline(); break
                crudo += self.rfile.read(n); self.rfile.readline()
        else:
            crudo = self.rfile.read(int(self.headers.get("Content-Length", 0)))
        cuerpo = json.loads(crudo or b"{}")
        recibidos.append({"ruta": self.path, "auth": self.headers.get("Authorization"), "cuerpo": cuerpo})
        codigo = respuestas.pop(0) if respuestas else 200
        self.send_response(codigo)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        if codigo == 200:
            self.wfile.write(b'{"messaging_product":"whatsapp","messages":[{"id":"wamid.X"}]}')
        else:
            self.wfile.write(json.dumps({"error": {"code": 190 if codigo == 401 else 131000, "message": "error simulado"}}).encode())
    def log_message(self, *a): pass

srv = HTTPServer(("localhost", 9100), MetaFalso)
threading.Thread(target=srv.serve_forever, daemon=True).start()

fallos, total = [], 0
def check(nombre, cond, detalle=""):
    global total
    total += 1
    print(("  ok   " if cond else "  FAIL ") + nombre + ("" if cond else f"  -> {detalle}"))
    if not cond: fallos.append(nombre)

def call(method, path, body=None, token=None):
    req = urllib.request.Request(BASE + path, data=json.dumps(body).encode() if body is not None else None, method=method)
    req.add_header("Content-Type", "application/json")
    if token: req.add_header("Authorization", "Bearer " + token)
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            t = r.read().decode(); return r.status, (json.loads(t) if t else None)
    except urllib.error.HTTPError as e:
        t = e.read().decode()
        try: return e.code, json.loads(t)
        except Exception: return e.code, t

def esperar(n, segundos=15):
    fin = time.time() + segundos
    while time.time() < fin and len(recibidos) < n: time.sleep(0.2)
    time.sleep(0.5)  # por si llegara un envío de más

manana = (datetime.date.today() + datetime.timedelta(days=1)).isoformat()
_, login = call("POST", "/api/auth/login", {"email": "demo@local.test", "password": "DemoLocal#2026"})
tok = login["token"]
info = call("GET", "/api/b/demo")[1]
servicio, barbero = info["servicios"][0]["nombre"], info["barberos"][0]["nombre"]
horas = [h["hora"] for h in info["horarios"]]
def reservar(hora, nombre="Cliente\nde Prueba", tel="099 123 456"):
    return call("POST", "/api/b/demo/reservas", {"nombre": nombre, "telefono": tel, "servicio": servicio, "barbero": barbero, "fecha": manana, "hora": hora})

print("== Aviso automático")
check("la barbería informa avisoAutomatico = true", info.get("avisoAutomatico") is True, info.get("avisoAutomatico"))
s, r = reservar(horas[0]); esperar(1)
check("la reserva se guarda (200)", s == 200, (s, r))
check("llega un solo mensaje a Meta", len(recibidos) == 1, len(recibidos))
m = recibidos[0] if recibidos else {"ruta": "", "auth": "", "cuerpo": {}}
c = m["cuerpo"]
check("va a /v21.0/<id del número>/messages", m["ruta"] == "/v21.0/111222333/messages", m["ruta"])
check("lleva el token como Bearer", m["auth"] == "Bearer token-falso", m["auth"])
check("es una plantilla dirigida al WhatsApp de la barbería (solo dígitos)", c.get("type") == "template" and c.get("to") == "".join(ch for ch in info["whatsapp"] if ch.isdigit()), c)
check("plantilla nueva_reserva en español", c["template"]["name"] == "nueva_reserva" and c["template"]["language"]["code"] == "es", c.get("template"))
vars_ = [p["text"] for p in c["template"]["components"][0]["parameters"]]
check("7 variables en orden: barbería, cliente, teléfono, servicio, barbero, fecha, hora",
      vars_ == [info["nombreNegocio"], "Cliente de Prueba", "099 123 456", servicio, barbero, datetime.date.fromisoformat(manana).strftime("%d/%m/%Y"), horas[0]], vars_)

print("== Reintentos")
recibidos.clear(); respuestas[:] = [500, 200]
s, _ = reservar(horas[1]); esperar(2, 20)
check("con un error 500 pasajero reintenta y la reserva sigue siendo 200", s == 200 and len(recibidos) == 2, (s, len(recibidos)))
recibidos.clear(); respuestas[:] = [401]
s, _ = reservar(horas[2]); esperar(1); time.sleep(3)
check("con un error de credenciales (401) no reintenta", s == 200 and len(recibidos) == 1, (s, len(recibidos)))
check("la reserva se guardó igual aunque Meta rechazó el aviso", any(x["hora"] == horas[2] for x in call("GET", "/api/admin/reservas", token=tok)[1]))

print("== Sin cupo no hay aviso")
recibidos.clear()
s, _ = reservar(horas[0]); time.sleep(1.5)
check("reserva rechazada (409) y sin mensaje a Meta", s == 409 and len(recibidos) == 0, (s, len(recibidos)))

print(f"\n{total - len(fallos)}/{total} pruebas OK")
if fallos:
    print("FALLARON:", fallos); sys.exit(1)
