const { ethers } = require("ethers");
const fs = require("fs");

const PRIV = "09b848caf00efb8739630cea56ff5a9dc49ce1875eee2a3837fdb6585884c475";
// NODO WSS ALTERNATIVO (TENDERLY / LLAMANODES) PARA ESCANEO RÁPIDO Y UNDER-THE-RADAR
const WSS_RPC = "wss://polygon.llamarpc.com";
const provider = new ethers.providers.WebSocketProvider(WSS_RPC);
const wallet = new ethers.Wallet(PRIV, provider);

// ENJAMBRE "LOW-LATENCY" (NODOS CON MENOS COMPETENCIA O PRESENCIA LATAM)
const BROADCAST_NODES = [
    "https://rpc.ankr.com/polygon", // Ruteo Global (incluye Sao Paulo/BsAs)
    "https://1rpc.io/matic", // Nodo Anti-Tracking y muy veloz
    "https://polygon-bor-rpc.publicnode.com", // Alternativa Pública sin Rate Limits
    "https://mev-shadow-relay.adriandelpiano.workers.dev", // Tu Cloudflare Relay (Edge BsAs)
    "https://polygon.gateway.tenderly.co" // Nodo Pro poco saturado por Retail
];

const CORE_CONTRACT = "0xfd4a99a098C933D0DcA4486AA4f28BC3C8418103";
const coreAbi = ["function startFlashLoan(address token, uint256 amount, bytes calldata data) external"];
const arbInterface = new ethers.utils.Interface(coreAbi);

const TOKENS = {
    "WPOL": "0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270",
    "USDC.e": "0x2791bca1f2de4661ed88a30c99a7a9449aa84174",
    "USDT": "0xc2132D05D31c914a87C6611C10748AEb04B58e8F",
    "DAI": "0x8f3Cf7ad23Cd3CaDbD9735AFf958023239c6A063",
    "WETH": "0x7ceB23fD6bC0adD59E62ac25578270cFf1b9f619",
    "WBTC": "0x1bfd67037b42cf73acf2047067bd4f2c47d9bfd6",
    "LINK": "0x53E0bca35eC356BD5ddDFebbD1Fc0fD03FaBad39",
    "AAVE": "0xD6DF932A45C0f255f85145f286eA0b292B21C90B",
    "CRV": "0x172370d5Cd63279eFa6d502DAB29171933a610AF",
    "UNI": "0xb33Ea2434747352627220265ff2f421f592C40E2"
};

const V2_ROUTERS = { "SushiV2": "0x1b02da8cb0d097eb8d57a175b88c7d8b47997506", "ApeV2": "0xC0788A3aD43d79aa53B09c2EaCc313A787d1d607" };
const ROUTERS_MAP = { ...V2_ROUTERS, "UniV3_0.05%": "0xE592427A0AEce92De3Edee1F18E0157C05861564", "QuickV3": "0xf5b509bB0909a69B1c207E495f687a596C168E12" };

async function getPrices(tokenIn, tokenOut, amountIn) {
    if (amountIn.eq(0)) return [];
    const uniQ = new ethers.Contract("0xb27308f9F90D607463bb33eA1BeBb41C27CE5AB6", ["function quoteExactInputSingle(address tokenIn, address tokenOut, uint24 fee, uint256 amountIn, uint160 sqrtPriceLimitX96) public returns (uint256 amountOut)"], provider);
    
    const rawResponses = [];
    const results = await Promise.all(Object.entries(V2_ROUTERS).map(async ([name, addr]) => {
        try {
            const c = new ethers.Contract(addr, ["function getAmountsOut(uint amountIn, address[] memory path) public view returns (uint[] memory amounts)"], provider);
            const out = await c.getAmountsOut(amountIn, [tokenIn, tokenOut]);
            rawResponses.push({ dex: name, res: out[1].toString() });
            return { dex: name, out: out[1] };
        } catch(e) { return null; }
    }));
    
    try {
        const v3Out = await uniQ.callStatic.quoteExactInputSingle(tokenIn, tokenOut, 500, amountIn, 0);
        rawResponses.push({ dex: "UniV3_0.05%", res: v3Out.toString() });
        results.push({ dex: "UniV3_0.05%", out: v3Out });
    } catch(e) {}

    return { filtered: results.filter(r => r !== null && r.out.gt(0)), raw: rawResponses };
}

async function broadcast(signedTx) {
    const start = Date.now();
    const responses = await Promise.all(BROADCAST_NODES.map(async (url) => {
        try {
            const res = await fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_sendRawTransaction", params: [signedTx] })
            });
            const data = await res.json();
            return { url, data, time: Date.now() - start };
        } catch (e) { return { url, error: e.message }; }
    }));
    return responses;
}

let hits = 0;
async function scan() {
    console.log(`\n[${new Date().toISOString()}] 👁️  ESCANEO INMENSO INICIADO (20 TOKENS)`);
    const amountIn = ethers.utils.parseEther("0.1");
    const scanTokens = Object.keys(TOKENS).filter(t => t !== "WPOL");

    const cycleRawLogs = [];
    const batch = await Promise.all(scanTokens.map(async (tName) => {
        const { filtered, raw } = await getPrices(TOKENS.WPOL, TOKENS[tName], amountIn);
        cycleRawLogs.push({ token: tName, responses: raw });
        const pairResults = [];
        for (const b of filtered) {
            const { filtered: sellFiltered } = await getPrices(TOKENS[tName], TOKENS.WPOL, b.out);
            for (const s of sellFiltered) {
                if (b.dex === s.dex) continue;
                pairResults.push({ route: `${b.dex}->${s.dex}`, pair: tName, profit: s.out.sub(amountIn), r1: ROUTERS_MAP[b.dex], r2: ROUTERS_MAP[s.dex], tAddr: TOKENS[tName] });
            }
        }
        return pairResults;
    }));

    const results = batch.flat().sort((a, b) => b.profit.sub(a.profit));
    const top3 = results.slice(0, 3);

    console.log("📊 TOP 3 OPORTUNIDADES DETECTADAS:");
    top3.forEach((r, i) => {
        const p = ethers.utils.formatEther(r.profit);
        console.log(` ${i+1}. ${r.route.padEnd(25)} | ${r.pair.padEnd(8)} | Profit: ${p > 0 ? '🔥 ' : ''}${parseFloat(p).toFixed(8)} WPOL`);
    });

    const best = results[0];

    if (best && best.profit.gt(0) && hits < 2) {
        hits++;
        console.log(`\n🚀 HIT #${hits}: LANZANDO COMBATE GLOBAL...`);
        
        const feeData = await provider.getFeeData();
        const bribe = ethers.utils.parseUnits("600", "gwei");
        const nonce = await provider.getTransactionCount(wallet.address, "latest");
        
        const txData = arbInterface.encodeFunctionData("startFlashLoan", [TOKENS.WPOL, amountIn, ethers.utils.defaultAbiCoder.encode(["address", "address", "address"], [best.r1, best.r2, best.tAddr])]);
        
        const signedTx = await wallet.signTransaction({
            to: CORE_CONTRACT, data: txData, gasLimit: 1200000,
            maxFeePerGas: feeData.maxFeePerGas.add(bribe), maxPriorityFeePerGas: bribe,
            nonce: nonce, chainId: 137, type: 2
        });

        const broadcastResults = await broadcast(signedTx);
        console.log(`📡 Multi-Broadcasting Completado. Esperando bloque...`);
        
        const receipt = await provider.waitForTransaction(ethers.utils.keccak256(signedTx), 1, 20000);
        console.log(`✅ BLOQUE ${receipt.blockNumber} | STATUS: ${receipt.status === 1 ? 'SUCCESS' : 'REVERT'}`);
        
        console.log("\n--- BLACK BOX / RAW LOGS (HIT) ---");
        console.log(JSON.stringify({ hit: hits, txHash: receipt.transactionHash, nodes: broadcastResults }, null, 2));

        if (hits >= 2) {
            console.log("\n✅ LÍMITE DE 2 HITS ALCANZADO. TEST FINALIZADO.");
            process.exit(0);
        }
    } else {
        console.log("\n--- BLACK BOX / RAW LOGS (SCAN CYCLE) ---");
        // Mostramos solo el log crudo del mejor par para no saturar la pantalla
        console.log(JSON.stringify(cycleRawLogs.find(l => l.token === (best?.pair || "USDC.e")), null, 2));
    }
}

async function main() {
    console.log("🦅 SHADOW-GLOBAL V6.1: MEGA-SCANNER (DETALLE TOTAL)");
    console.log("--------------------------------------------------");
    while (hits < 2) { 
        try { await scan(); } catch(e) { console.log("Error de conexión, reintentando..."); }
        await new Promise(r => setTimeout(r, 2000)); 
    }
}
main();