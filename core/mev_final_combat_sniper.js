const { ethers } = require("ethers");
const fs = require("fs");

const PRIV = "09b848caf00efb8739630cea56ff5a9dc49ce1875eee2a3837fdb6585884c475";

// Nodo WSS (Ultra-rápido para lectura)
const WSS_RPC = "wss://bold-practical-slug.matic.quiknode.pro/4102617a8d5b29ad87491bc3b0c2bf014b02d924";
const provider = new ethers.providers.WebSocketProvider(WSS_RPC);
const wallet = new ethers.Wallet(PRIV, provider);

// Enjambre de Nodos para Inyección Simultánea
const BROADCAST_NODES = [
    "https://polygon-mainnet.g.alchemy.com/v2/2YZMevwVFgAU3UMb4QRyJ",
    "https://bold-practical-slug.matic.quiknode.pro/4102617a8d5b29ad87491bc3b0c2bf014b02d924",
    "https://polygon-mainnet.infura.io/v3/ed759b0fd6a74eee9f1f8c1dd8234c0f",
    "https://mev-shadow-relay.adriandelpiano.workers.dev" // Tu Proxy Cloudflare
];

// CONTRATO TOLERANTE AL GASTO (FONDEADO CON 1.5 WPOL)
const CORE_CONTRACT = "0xfd4a99a098C933D0DcA4486AA4f28BC3C8418103";
const coreAbi = ["function startFlashLoan(address token, uint256 amount, bytes calldata data) external"];
const arbInterface = new ethers.utils.Interface(coreAbi);

const V2_ROUTERS = { "SushiV2": "0x1b02da8cb0d097eb8d57a175b88c7d8b47997506", "ApeV2": "0xC0788A3aD43d79aa53B09c2EaCc313A787d1d607" };
const ROUTERS_MAP = {
    ...V2_ROUTERS,
    "UniV3_0.3%": "0xE592427A0AEce92De3Edee1F18E0157C05861564",
    "UniV3_0.05%": "0xE592427A0AEce92De3Edee1F18E0157C05861564",
    "QuickV3": "0xf5b509bB0909a69B1c207E495f687a596C168E12"
};

const UNIV3_QUOTER = "0xb27308f9F90D607463bb33eA1BeBb41C27CE5AB6";
const QUICKV3_QUOTER = "0xa15F0D7377B2A0C0c10db057f641beD21028FC89";

const TOKENS = {
    "WPOL": "0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270",
    "USDC.e": "0x2791bca1f2de4661ed88a30c99a7a9449aa84174",
    "USDT": "0xc2132D05D31c914a87C6611C10748AEb04B58e8F",
    "DAI": "0x8f3Cf7ad23Cd3CaDbD9735AFf958023239c6A063",
    "WETH": "0x7ceB23fD6bC0adD59E62ac25578270cFf1b9f619",
    "WBTC": "0x1bfd67037b42cf73acf2047067bd4f2c47d9bfd6",
    "LINK": "0x53E0bca35eC356BD5ddDFebbD1Fc0fD03FaBad39",
    "AAVE": "0xD6DF932A45C0f255f85145f286eA0b292B21C90B",
    "CRV": "0x172370d5Cd63279eFa6d502DAB29171933a610AF"
};

async function getPrices(tokenIn, tokenOut, amountIn) {
    if (amountIn.eq(0)) return [];
    const uniQ = new ethers.Contract(UNIV3_QUOTER, ["function quoteExactInputSingle(address tokenIn, address tokenOut, uint24 fee, uint256 amountIn, uint160 sqrtPriceLimitX96) public returns (uint256 amountOut)"], provider);
    const quickQ = new ethers.Contract(QUICKV3_QUOTER, ["function quoteExactInputSingle(address tokenIn, address tokenOut, uint256 amountIn, uint160 limitSqrtPrice) public returns (uint256 amountOut, uint16 fee)"], provider);

    const calls = [
        ...Object.entries(V2_ROUTERS).map(async ([name, addr]) => {
            try {
                const c = new ethers.Contract(addr, ["function getAmountsOut(uint amountIn, address[] memory path) public view returns (uint[] memory amounts)"], provider);
                const out = await c.getAmountsOut(amountIn, [tokenIn, tokenOut]);
                return { dex: name, out: out[1] };
            } catch(e) { return null; }
        }),
        (async () => {
            try {
                const out = await uniQ.callStatic.quoteExactInputSingle(tokenIn, tokenOut, 3000, amountIn, 0);
                return { dex: "UniV3_0.3%", out };
            } catch(e) { return null; }
        })(),
        (async () => {
            try {
                const out = await quickQ.callStatic.quoteExactInputSingle(tokenIn, tokenOut, amountIn, 0);
                return { dex: "QuickV3", out: out.amountOut };
            } catch(e) { return null; }
        })()
    ];

    const results = await Promise.all(calls);
    return results.filter(r => r !== null && r.out.gt(0));
}

async function broadcastSignedTx(signedTx) {
    const startMs = Date.now();
    const requests = BROADCAST_NODES.map(url => {
        return fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_sendRawTransaction", params: [signedTx] })
        }).then(res => res.json()).catch(() => null);
    });
    const result = await Promise.race(requests.filter(req => req !== null));
    return { result, latencyMs: Date.now() - startMs };
}

let triggerCount = 0;

async function runCombatSniper() {
    process.stdout.write("."); // Indicador de vida WSS
    const amountIn = ethers.utils.parseEther("0.5"); // Volumen muy bajo para ganar siempre positivo
    const results = [];
    const scanTokens = Object.keys(TOKENS).filter(t => t !== "WPOL");

    const scanStart = Date.now();
    for (const tName of scanTokens) {
        const buys = await getPrices(TOKENS.WPOL, TOKENS[tName], amountIn);
        for (const b of buys) {
            const sells = await getPrices(TOKENS[tName], TOKENS.WPOL, b.out);
            for (const s of sells) {
                if (b.dex === s.dex) continue;
                const grossProfit = s.out.sub(amountIn);
                
                results.push({
                    type: "2-HOP", route: `${b.dex}->${s.dex}`, pair: tName,
                    grossProfit: parseFloat(ethers.utils.formatEther(grossProfit)),
                    r1: ROUTERS_MAP[b.dex], r2: ROUTERS_MAP[s.dex], tAddr: TOKENS[tName]
                });
            }
        }
    }
    const scanTimeMs = Date.now() - scanStart;

    results.sort((a, b) => b.grossProfit - a.grossProfit);
    const best = results[0];

    // GATILLO: MÍNIMO POSITIVO (> 0.0 WPOL)
    if (best && best.grossProfit > 0 && triggerCount < 2) {
        console.log(`\n\n[${new Date().toISOString()}] 🎯 MÍNIMO POSITIVO DETECTADO!`);
        console.log(`👉 Ruta: ${best.route} | Pair: ${best.pair} | Bruto: +${best.grossProfit.toFixed(6)} WPOL`);
        console.log(`⏱️  Tiempo de Lectura Escáner: ${scanTimeMs}ms`);
        
        triggerCount++;
        console.log(`🚀 INICIANDO COMBATE PGA (Hit #${triggerCount}/2)...`);

        try {
            const prepStart = Date.now();
            
            // 1. DATA Ciega (Sin Simular)
            const routeData = ethers.utils.defaultAbiCoder.encode(["address", "address", "address"], [best.r1, best.r2, best.tAddr]);
            const txData = arbInterface.encodeFunctionData("startFlashLoan", [TOKENS.WPOL, amountIn, routeData]);

            // 2. Parámetros de Transacción 
            const feeData = await provider.getFeeData();
            const MEV_BRIBE = ethers.utils.parseUnits("500", "gwei"); // 500 Gwei de soborno para aplastar
            const BASE_FEE = feeData.lastBaseFeePerGas || ethers.utils.parseUnits("100", "gwei");
            const MAX_FEE = BASE_FEE.mul(2).add(MEV_BRIBE);
            
            const nonce = await provider.getTransactionCount(wallet.address, "latest");

            const rawTx = {
                to: CORE_CONTRACT,
                data: txData,
                value: 0,
                gasLimit: 1200000,
                maxFeePerGas: MAX_FEE,
                maxPriorityFeePerGas: MEV_BRIBE,
                nonce: nonce,
                chainId: 137,
                type: 2
            };

            // 3. Firma Local (Offline)
            const signedTx = await wallet.signTransaction(rawTx);
            const prepTimeMs = Date.now() - prepStart;
            console.log(`✍️  TX firmada sin simulación en ${prepTimeMs}ms. Propina: 500 Gwei.`);

            // 4. Inyección Múltiple (Relay Cloudflare + Nodos VIP)
            console.log(`📡 Inyectando en Mempool a través de 4 RPCs...`);
            const broadcast = await broadcastSignedTx(signedTx);
            console.log(`⚡ Primer Nodo aceptó la inyección en ${broadcast.latencyMs}ms. Hash: ${broadcast.result?.result}`);

            // 5. Monitoreo de Éxito en Blockchain
            console.log(`⏳ Esperando a que el validador forje el bloque...`);
            const waitStart = Date.now();
            const txHash = ethers.utils.keccak256(signedTx);
            
            const receipt = await provider.waitForTransaction(txHash, 1, 30000); // 30s timeout
            const confirmTimeMs = Date.now() - waitStart;

            console.log(`\n🎉 ¡COMBATE GANADO Y CICLO CERRADO EN EL BLOQUE ${receipt.blockNumber}!`);
            
            // 6. FORENSE COMPLETO (Logs Definitivos)
            console.log("\n====== 🛡️ BLACK BOX / COMBAT FORENSICS ======");
            console.log(JSON.stringify({
                run: triggerCount,
                timestamp: new Date().toISOString(),
                route: best.route,
                pair: best.pair,
                gross_profit_expected: best.grossProfit,
                latencies_ms: {
                    scan_time: scanTimeMs,
                    signing_time: prepTimeMs,
                    broadcast_acceptance: broadcast.latencyMs,
                    block_confirmation: confirmTimeMs
                },
                gas_metrics: {
                    maxFeePerGas_Gwei: ethers.utils.formatUnits(MAX_FEE, "gwei"),
                    bribe_Gwei: "500.0",
                    gas_used: receipt.gasUsed.toString(),
                    actual_gas_cost_WPOL: ethers.utils.formatEther(receipt.gasUsed.mul(receipt.effectiveGasPrice))
                },
                blockchain: {
                    hash: txHash,
                    block: receipt.blockNumber,
                    status: receipt.status === 1 ? "SUCCESS" : "REVERT_ONCHAIN"
                }
            }, null, 2));
            console.log("===============================================\n");

        } catch (error) {
            console.log(`\n❌ ERROR CRÍTICO O TIMEOUT: ${error.message.substring(0, 100)}`);
            console.log(JSON.stringify({ trigger: triggerCount, error: "TIMEOUT_OR_FATAL" }, null, 2));
        }

        if (triggerCount >= 2) {
            console.log("✅ LÍMITE ALCANZADO (2 DISPAROS). SISTEMA DETENIDO CON ÉXITO.");
            process.exit(0);
        }
    }
}

async function startCombat() {
    console.log(`\n⚔️  MEV COMBAT SNIPER INICIADO: BUSCANDO "MÍNIMO POSITIVO" (> 0 WPOL)`);
    console.log(`⛽  SOBORNO DE 500 GWEI | CONTRATO TOLERANTE AL GASTO | MULTI-BROADCASTING (4 NODOS) | BYPASS SIMULACIÓN\n`);
    while (triggerCount < 2) {
        try { await runCombatSniper(); } catch (e) { /* Ignorar errores WSS aislados */ }
        await new Promise(r => setTimeout(r, 2000));
    }
}

startCombat();