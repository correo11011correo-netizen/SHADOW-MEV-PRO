# 🚀 Guía de Ingeniería: Sistema de Arbitraje Flash Ultra-Sniper

Este sistema está diseñado para realizar arbitrajes atómicos en la red **Polygon (Mainnet)** utilizando préstamos flash (Flash Loans) de **Balancer V2**, sin arriesgar capital propio.

## 🏗️ Arquitectura del Sistema

### 1. El Contrato Inteligente (Core)
- **Dirección Actual:** `0x36b6b02297D1eca91d81fcD5262cDBA48DC7789E`
- **Seguridad Estricta:** El contrato tiene una cláusula de auto-reversión (`require`). Si el arbitraje no genera una ganancia neta superior al préstamo + comisiones, la transacción falla automáticamente y los fondos del dueño (Gas) se protegen.
- **Función Principal:** `execute(address token, uint256 amount, bytes calldata data)`.

### 2. Motores de Escaneo (Bots)
- **Ultra-Sniper (`mev_flash_ultra_sniper.js`)**: Escanea 30 tokens en paralelo a través de SushiSwap, ApeSwap y DFyn. Es la herramienta de mayor cobertura.
- **Multi-Sniper**: Optimizado para velocidad en ráfagas de 10 pares simultáneos.
- **Pro-Scanner**: Enfocado en la visualización en tiempo real con logs de latencia y spreads detallados.

## 🛠️ Cómo Extender el Sistema

### Añadir un Nuevo Token
Para monitorear un nuevo par, agrégalo al objeto `TOKENS` en cualquiera de los scripts:
```javascript
"NOMBRE": "0xDIRECCION_DEL_TOKEN"
```

### Añadir un Nuevo Router
Asegúrate de que el Router sea **V2 Compatible** (Uniswap V2 Fork) y agrégalo a `ROUTERS`:
```javascript
"NombreDEX": "0xDIRECCION_DEL_ROUTER"
```

## 📈 Análisis de Liquidez y Estrategia Híbrida
- **Slippage:** Operaciones de 10 WPOL sufren un impacto de ~1.16% en pools V2.
- **Uniswap V3 & QuickSwap V3:** La integración de pools de baja comisión (**0.05%**) ha sido la clave del éxito, reduciendo el spread negativo al **-0.0069%** (Zona de Sniper).
- **Ruta de Oro:** El par **WETH** cruzando **ApeV2 -> UniV3_0.05%** es actualmente el objetivo más rentable detectado.
- **Rutas Triangulares:** Se ha validado que rutas de 3 saltos entre UniV3 y QuickV3 son viables con spreads de -0.06%.

## 🚀 Motores Híbridos
- **God Mode V2 (`mev_god_mode_v2.js`)**: El escáner más preciso hasta la fecha. Integra V2, UniV3 (múltiples fees) y QuickSwap V3 (Algebra) con lógica de 2 y 3 saltos.
- **Hybrid V3 Scanner**: Compara precios entre Uniswap V3 y Routers V2.
- **Ultra-Sniper**: Escaneo masivo de 30 tokens secundarios.


---
**Desarrollado para:** correo11011correo-netizen
**Fecha de Última Actualización:** 28 de Marzo, 2026
