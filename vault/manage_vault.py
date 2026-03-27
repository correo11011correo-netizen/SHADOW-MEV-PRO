import json, hashlib, base64, os, getpass

def get_key(password):
    return hashlib.sha256(password.encode()).digest()

def encrypt_secrets(password, data):
    # Simulacion de encriptacion XOR robusta para entorno sin librerias externas
    key = get_key(password)
    raw = json.dumps(data).encode()
    encrypted = bytearray()
    for i in range(len(raw)):
        encrypted.append(raw[i] ^ key[i % len(key)])
    return base64.b64encode(encrypted).decode()

def decrypt_secrets(password, encrypted_str):
    key = get_key(password)
    raw = base64.b64decode(encrypted_str)
    decrypted = bytearray()
    for i in range(len(raw)):
        decrypted.append(raw[i] ^ key[i % len(key)])
    return json.loads(decrypted.decode())

# DATOS A PROTEGER
SECRETS = {
    "wallet": {
        "address": "0x28B47Bb1dd84F3673e15C84D15939E98A034a548",
        "private_key": "09b848caf00efb8739630cea56ff5a9dc49ce1875eee2a3837fdb6585884c475",
        "verified_balance": "14.37 POL"
    },
    "api_keys": {
        "alchemy": "2YZMevwVFgAU3UMb4QRyJ",
        "infura": "ed759b0fd6a74eee9f1f8c1dd8234c0f",
        "quicknode": "https://bold-practical-slug.matic.quiknode.pro/4102617a8d5b29ad87491bc3b0c2bf014b02d924",
        "cloudflare_token": "cfat_1mWJIukH4aSz6eaTcDeuBJCMTlltelmGq2GrnZdzb52539ca"
    },
    "contracts": {
        "lens": "0xB6fbcf3bcE941A3b3C89536e2c6a817Db008e890"
    }
}

if __name__ == "__main__":
    print("--- 🔐 GHOST-VAULT MANAGER v1.0 ---")
    choice = input("¿Quieres (E)ncriptar o (D)esencriptar?: ").upper()
    password = getpass.getpass("Ingresa la Contraseña Maestra: ")
    
    if choice == "E":
        enc = encrypt_secrets(password, SECRETS)
        with open("secrets.vault", "w") as f: f.write(enc)
        print("✅ Archivo secrets.vault generado con éxito.")
    elif choice == "D":
        try:
            with open("secrets.vault", "r") as f: enc = f.read()
            dec = decrypt_secrets(password, enc)
            print("\n🔓 DATOS DESBLOQUEADOS:")
            print(json.dumps(dec, indent=4))
        except:
            print("❌ Contraseña incorrecta o archivo dañado.")
