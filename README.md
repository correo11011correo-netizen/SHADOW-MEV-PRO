# 🦅 SHADOW-MEV PRODUCTION SUITE

Este repositorio contiene las herramientas de arbitraje que pasaron el control de calidad.

## 🚀 Guía de Uso
1. Primero corre `infrastructure/node_speed_tester.py` para detectar los nodos mas rapidos.
2. Verifica que el contrato en `contracts/deployed_assets.json` responda.
3. Lanza el motor en `core/`.

## 🛡️ Seguridad
Nunca subas la carpeta `vault/` a un repositorio publico.

## 🔐 Acceso a Secretos
Para acceder a las llaves privadas y APIs:
1. Ve a 'vault/'
2. Ejecuta 'python3 manage_vault.py'
3. Elige 'D' e ingresa tu clave.
