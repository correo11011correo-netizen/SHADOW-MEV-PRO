import urllib.request, json, time, asyncio
from datetime import datetime

# CONFIGURACIÓN
NODES = [
    {"name": "Alchemy ", "url": "https://polygon-mainnet.g.alchemy.com/v2/2YZMevwVFgAU3UMb4QRyJ"},
    {"name": "QuickNod", "url": "https://bold-practical-slug.matic.quiknode.pro/4102617a8d5b29ad87491bc3b0c2bf014b02d924"},
    {"name": "Infura  ", "url": "https://polygon-mainnet.infura.io/v3/ed759b0fd6a74eee9f1f8c1dd8234c0f"},
    {"name": "CF-Relay", "url": "https://mev-shadow-relay.adriandelpiano.workers.dev"}
]

# Pool de prueba (WMATIC/USDC QuickSwap) que sabemos que tiene datos
TEST_POOL = "0x6e7a5fafcec6bb1e78bae2a1f0b612012bf14827"
GET_RESERVES = "0x0902f1ac"

def probe_node(node):
    payload = json.dumps({
        "jsonrpc": "2.0", "id": 1, 
        "method": "eth_call", 
        "params": [{"to": TEST_POOL, "data": GET_RESERVES}, "latest"]
    }).encode()
    
    start = time.time()
    try:
        req = urllib.request.Request(node["url"], data=payload, headers={'Content-Type': 'application/json'})
        with urllib.request.urlopen(req, timeout=2.0) as f:
            res = json.loads(f.read().decode())
            data = res.get("result")
            latency = (time.time() - start) * 1000
            
            # CRITERIO DE CALIDAD: La respuesta debe tener el largo correcto de reservas (130+ chars)
            if data and len(data) > 130:
                return {"status": "✅ READY", "lat": latency, "error": False}
            else:
                return {"status": "❌ EMPTY_DATA", "lat": latency, "error": True}
    except Exception as e:
        return {"status": "💀 DOWN", "lat": 9999, "error": True}

async def optimize():
    print(f"\n" + "="*70)
    print(f" 🦅  SHADOW-OPTIMIZER v2.0 | DIAGNÓSTICO DE ALTA PRECISIÓN")
    print(f" OBJETIVO: ELIMINAR ERRORES Y MAXIMIZAR VELOCIDAD")
    print("="*70)

    while True:
        reliable_nodes = []
        print(f"\n🔍 ESCANEANDO NODOS ({datetime.now().strftime('%H:%M:%S')})...")
        
        for n in NODES:
            # Probamos 2 veces para confirmar estabilidad
            p1 = probe_node(n)
            p2 = probe_node(n)
            avg_lat = (p1["lat"] + p2["lat"]) / 2
            
            is_reliable = not (p1["error"] or p2["error"])
            
            color = "\033[92m" if is_reliable else "\033[91m"
            print(f" {color}{p1['status'].ljust(12)}\033[0m | {n['name']} | Lat: {avg_lat:>7.1f}ms")
            
            if is_reliable:
                reliable_nodes.append({"url": n["url"], "lat": avg_lat})

        # ORDENAR POR VELOCIDAD LOS QUE SÍ FUNCIONAN
        reliable_nodes.sort(key=lambda x: x["lat"])
        
        # GUARDAR LA SOLUCIÓN PARA EL MOTOR
        if reliable_nodes:
            with open("optimized_config.json", "w") as f:
                json.dump([node["url"] for node in reliable_nodes], f)
            print(f"\n✨ SOLUCIÓN APLICADA: {len(reliable_nodes)} nodos verificados y ordenados.")
            print(f"👉 El motor ahora usará solo nodos con DATOS REALES.")
        else:
            print(f"\n⚠️ ALERTA: Ningún nodo devolvió datos válidos. Revisa tus APIs.")

        await asyncio.sleep(10)

if __name__ == "__main__":
    try: asyncio.run(optimize())
    except KeyboardInterrupt: pass
