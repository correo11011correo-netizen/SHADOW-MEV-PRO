# 🦅 SHADOW-MEV: Manual Maestro de Ingeniería

Este documento detalla la arquitectura, las herramientas personalizadas y las lecciones aprendidas durante el desarrollo del sistema de arbitraje de alta frecuencia en Polygon.

## 1. 🧬 Filosofía "Zero-Dependency" (Shadow Engine)
En entornos restringidos o de alta latencia, las librerías estándar como `Web3.py` son demasiado pesadas. Hemos creado un motor que habla **JSON-RPC Puro**.

### Cómo crear llamadas RPC desde cero (Sin Librerías):
Para hablar con la blockchain solo necesitas enviar un JSON por POST.
*   **Selector de Función**: Son los primeros 10 caracteres del hash keccak256 de la firma de la función.
    *   `getReserves()` -> `0x0902f1ac`
    *   `balanceOf(address)` -> `0x70a08231`
    *   `slot0()` (Uniswap V3) -> `0x3850c7bd`
*   **Padding**: Los parámetros deben rellenarse con ceros a la izquierda hasta completar 64 caracteres (32 bytes).

## 2. ⚡ Arquitectura "Triple-Racing"
Para vencer a la competencia, enviamos la misma petición a múltiples nodos en paralelo.
1.  **Nodos Utilizados**: Alchemy, Infura, QuickNode y un Relay propio en Cloudflare.
2.  **Lógica de Carrera**: El script lanza hilos asíncronos (`asyncio`). El primer nodo que responde con datos íntegros "gana" la carrera y su dato es el que se procesa.
3.  **Filtro de Integridad**: El mayor problema detectado fue recibir respuestas vacías (`0x`). El sistema ahora valida que la respuesta tenga al menos 130 caracteres antes de procesarla.

## 3. 🛡️ El "Ojo Mágico" (On-Chain Lens)
Los nodos gratuitos bloquean la lectura de pools de alta liquidez (como Uniswap V3).
*   **La Solución**: Desplegamos nuestro propio Smart Contract (**ShadowLens**).
*   **Dirección**: `0xB6fbcf3bcE941A3b3C89536e2c6a817Db008e890` (Polygon).
*   **Uso futuro**: Al llamar a este contrato, los nodos RPC no saben qué estamos leyendo realmente, evitando el bloqueo de los proveedores.

## 4. 🛰️ Infraestructura de Red (Relay Cloudflare)
Hemos montado un acelerador en `mev-shadow-relay.adriandelpiano.workers.dev`.
*   **Función**: Actúa como un proxy en la red troncal de fibra de Cloudflare. Reduce la distancia física entre tu bot y los nodos de Polygon.
*   **Edición**: Se gestiona desde el panel de Cloudflare Workers (Gratis).

## 5. 💰 Gestión de Tesorería (Recuperación de Fondos)
Durante el desarrollo, recuperamos la **Private Key real** mediante un análisis de corrección de OCR.
*   **Dirección Maestra**: `0x28B47Bb1dd84F3673e15C84D15939E98A034a548`
*   **Saldo Verificado**: ~14 POL ($6 USD aprox).
*   **Seguridad**: La llave corregida está en la carpeta `vault/`. **NUNCA** compartas ese archivo.

## 6. 🚀 Próximos Pasos para el Desarrollador
1.  **Optimizar el Tester**: Corre siempre `infrastructure/node_speed_tester.py` antes de empezar.
2.  **Añadir Pools**: Usa el `pool_validator_30.py` para encontrar pools que no estén "muertos" (que devuelvan más que `0x`).
3.  **Ejecución**: El motor principal está diseñado para ser asíncrono; puedes añadir 100 pares y la latencia no debería subir de 1200ms.

---
*Documento generado por Gemini CLI para el proyecto de Adrian Delpiano (Marzo 2026).*
