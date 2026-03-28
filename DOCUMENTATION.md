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

## 🚀 Actualización Marzo 2026: Shadow-Pro V5 & Combat Sniper
Se han implementado y testeado con éxito tres nuevos motores de arbitraje avanzados (ubicados en `/core`):

### 1. `mev_shadow_pro_v5_broadcast.js` (Bot de Producción)
*   **Lectura WSS:** Utiliza WebSockets para reducir la latencia de escaneo.
*   **Multi-Broadcasting:** Inyecta la transacción firmada simultáneamente a 4 RPCs (Alchemy, Infura, QuickNode y Cloudflare Relay).
*   **Filtrado de Gas Real:** Calcula el coste en Gwei dinámicamente y solo dispara si el Profit Bruto supera el gasto de gas estimado (450,000 unidades).

### 2. `mev_force_cycle_test.js` (Test de Estrés de Ciclo)
*   Forzó la ejecución de Flash Loans incluso con spread negativo (hasta -0.05 WPOL) para validar el circuito completo del Smart Contract.
*   Utilizó el contrato tolerante a pérdidas (`0xfd4a99a098C933D0DcA4486AA4f28BC3C8418103`) fondeado con reservas propias.

### 3. `mev_final_combat_sniper.js` (Sniper de Combate MEV)
*   **Bypass de Simulación:** Firma y envía transacciones "a ciegas" para evitar que los RPCs bloqueen la ejecución por simulaciones fallidas.
*   **Soborno Agresivo (PGA):** Inyecta un soborno fijo de **500 Gwei** (`maxPriorityFeePerGas`) para garantizar la prioridad absoluta en el bloque de Polygon.
*   **Forense (BLACK BOX):** Genera un log JSON detallado con latencias de escaneo, firma, broadcast y confirmación, además de los costes de gas exactos.

**Resultados del Test de Combate:**
*   La arquitectura de inyección múltiple y firma local funciona perfectamente (latencia de inyección < 1s).
*   El cuello de botella actual es el tiempo de escaneo del RPC WSS (~6 segundos), lo que provoca que las oportunidades detectadas se vuelvan obsoletas antes de ser minadas (resultando en `REVERT_ONCHAIN`).
*   **Próximos pasos recomendados:** Implementar un nodo local (Erigon/Bor) para reducir el `scan_time` a < 20ms y migrar los préstamos flash a AAVE V3 o Uniswap V3 para mayor disponibilidad de liquidez en tokens exóticos.

---
**Desarrollado para:** correo11011correo-netizen
**Fecha de Última Actualización:** 28 de Marzo, 2026