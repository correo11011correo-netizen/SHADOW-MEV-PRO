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

## 📈 Análisis de Liquidez (Lecciones Aprendidas)
- **Slippage:** Operaciones de 10 WPOL sufren un impacto de ~1.16% en pools secundarios. 
- **Pares Top:** Los pares más cercanos al profit real hoy son **WETH/WPOL** y **DAI/WPOL** entre Sushi y ApeSwap.
- **Costo de Operación:** Se recomienda mantener un mínimo de **5 POL** en la wallet `0x28B4...` para cubrir gas de intentos fallidos a alta velocidad.

---
**Desarrollado para:** correo11011correo-netizen
**Fecha de Última Actualización:** 28 de Marzo, 2026
