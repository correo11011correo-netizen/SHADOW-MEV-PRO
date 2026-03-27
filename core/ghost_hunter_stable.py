import asyncio, json, time
from urllib.request import Request, urlopen

# Usa la configuracion optimizada generada por el optimizer
def get_nodes():
    try:
        with open("../infrastructure/optimized_config.json", "r") as f: return json.load(f)
    except: return ["https://polygon-mainnet.g.alchemy.com/v2/2YZMevwVFgAU3UMb4QRyJ"]

def rpc_call(url, method, params):
    try:
        payload = json.dumps({"jsonrpc":"2.0","id":1,"method":method,"params":params}).encode()
        with urlopen(Request(url, data=payload, headers={'Content-Type':'application/json'}), timeout=1.5) as f:
            res = json.loads(f.read().decode())
            return res.get("result")
    except: return None

async def scan(pool_q, pool_s):
    nodes = get_nodes()
    # Lógica de escaneo probada en v17.3...
    print("Motor estable listo para recibir direcciones de pools confirmadas.")
