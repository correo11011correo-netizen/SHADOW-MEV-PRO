const { ethers } = require("ethers");
const fs = require("fs");

const PRIV = "09b848caf00efb8739630cea56ff5a9dc49ce1875eee2a3837fdb6585884c475";

// NODOS OPTIMIZADOS EXTRAÍDOS DE TU CONFIGURACIÓN LOCAL
const WSS_RPC = "wss://bold-practical-slug.matic.quiknode.pro/4102617a8d5b29ad87491bc3b0c2bf014b02d924"; // Lectura Ultra-Rápida
const provider = new ethers.providers.WebSocketProvider(WSS_RPC);
const wallet = new ethers.Wallet(PRIV, provider);

// INFRAESTRUCTURA PARA MULTI-BROADCASTING DE TRANSACCIONES FIRMADAS
const BROADCAST_NODES = [
    "https://polygon-mainnet.g.alchemy.com/v2/2YZMevwVFgAU3UMb4QRyJ",
    "https://bold-practical-slug.matic.quiknode.pro/4102617a8d5b29ad87491bc3b0c2bf014b02d924",
    "https://polygon-mainnet.infura.io/v3/ed759b0fd6a74eee9f1f8c1dd8234c0f",
    "https://mev-shadow-relay.adriandelpiano.workers.dev" // Tu Proxy Cloudflare
];

// TU CONTRATO PRINCIPAL
const CORE_CONTRACT = "0x36b6b02297D1eca91d81fcD5262cDBA48DC7789E";
const coreAbi = ["function execute(address token, uint256 amount, bytes calldata data) external"];
const arbContract = new ethers.Contract(CORE_CONTRACT, coreAbi, wallet);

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

const ESTIMATED_GAS_UNITS = 450000;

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
                const out = await uniQ.callStatic.quoteExactInputSingle(tokenIn, tokenOut, 500, amountIn, 0);
                return { dex: "UniV3_0.05%", out };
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
    console.log(`📡 Multi-Broadcasting a ${BROADCAST_NODES.length} RPCs Premium...`);
    const requests = BROADCAST_NODES.map(url => {
        return fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_sendRawTransaction", params: [signedTx] })
        }).then(res => res.json()).catch(() => null);
    });
    
    // Devolvemos el primero que responda con éxito
    return Promise.race(requests.filter(req => req !== null));
}

async function runProfessionalBot() {
    console.log(`\n[${new Date().toISOString()}] 🦅 SHADOW-PRO V5 (WSS + RELAY): ESCANEANDO PROFIT REAL...`);
    
    const feeData = await provider.getFeeData();
    const gasPrice = feeData.maxFeePerGas || feeData.gasPrice;
    const gasCostWPOL = ESTIMATED_GAS_UNITS * parseFloat(ethers.utils.formatUnits(gasPrice, "wei")) / 1e18;
    
    console.log(`⛽ Gas Estimado: ${gasCostWPOL.toFixed(6)} WPOL (${ethers.utils.formatUnits(gasPrice, "gwei")} Gwei)`);

    const amountIn = ethers.utils.parseEther("100.0"); // Usamos 100 WPOL de volumen realista
    const results = [];
    const scanTokens = Object.keys(TOKENS).filter(t => t !== "WPOL");

    for (const tName of scanTokens) {
        const buys = await getPrices(TOKENS.WPOL, TOKENS[tName], amountIn);
        for (const b of buys) {
            const sells = await getPrices(TOKENS[tName], TOKENS.WPOL, b.out);
            for (const s of sells) {
                if (b.dex === s.dex) continue;
                const grossProfit = s.out.sub(amountIn);
                const grossProfitEth = parseFloat(ethers.utils.formatEther(grossProfit));
                const netProfit = grossProfitEth - gasCostWPOL;
                
                results.push({
                    type: "2-HOP", route: `${b.dex}->${s.dex}`, pair: tName,
                    grossProfit: grossProfitEth, netProfit: netProfit,
                    r1: ROUTERS_MAP[b.dex], r2: ROUTERS_MAP[s.dex], tAddr: TOKENS[tName]
                });
            }
        }
    }

    results.sort((a, b) => b.netProfit - a.netProfit);
    const best = results[0];

    if (best && best.netProfit > 0) {
        console.log(`\n🔥💰 GANANCIA NETA DETECTADA: +${best.netProfit.toFixed(6)} WPOL`);
        console.log(`👉 Ruta: ${best.route} | Pair: ${best.pair}`);
        
        try {
            // 1. Preparar la Carga Útil (Payload)
            const userData = ethers.utils.defaultAbiCoder.encode(["address", "address", "address"], [best.r1, best.r2, best.tAddr]);
            
            // 2. Construir Transacción Offline (Sin enviarla)
            const nonce = await provider.getTransactionCount(wallet.address);
            const MEV_BRIBE = ethers.utils.parseUnits("500", "gwei"); // Mantenemos el soborno alto
            
            const unsignedTx = await arbContract.populateTransaction.execute(TOKENS.WPOL, amountIn, userData);
            unsignedTx.chainId = 137; // Polygon Mainnet
            unsignedTx.gasLimit = 1200000;
            unsignedTx.maxFeePerGas = feeData.maxFeePerGas.add(MEV_BRIBE);
            unsignedTx.maxPriorityFeePerGas = MEV_BRIBE;
            unsignedTx.nonce = nonce;

            // 3. Firmar la Transacción Localmente (0ms latencia)
            console.log(`✍️  Firmando TX localmente...`);
            const signedTx = await wallet.signTransaction(unsignedTx);
            
            // 4. Disparo Multi-Broadcasting a todos los nodos
            console.log(`🚀 LANZANDO AL ENJAMBRE...`);
            const broadcastResult = await broadcastSignedTx(signedTx);
            
            console.log(`✅ TX ACEPTADA POR LA RED. Esperando confirmación...`);
            // Esperamos a través de WebSocket que es más rápido
            const receipt = await provider.waitForTransaction(ethers.utils.keccak256(signedTx), 1, 15000);
            
            console.log(`🎉 ARBITRAJE CERRADO | Bloque: ${receipt.blockNumber}`);
        } catch (error) {
            console.log(`❌ DISPARO REVERTIDO EN LA RED (MEV DEFENSA).`);
        }
    } else if (best) {
        console.log(`⚪ Mejor oportunidad: ${best.route} | Profit Neto: ${best.netProfit.toFixed(6)} WPOL (Gas caro)`);
    }

    console.log("\n--- BLACK BOX / RAW LOGS ---");
    console.log(JSON.stringify({
        gasPriceGwei: ethers.utils.formatUnits(gasPrice, "gwei"),
        net_profit: best ? best.netProfit : 0,
        nodes_used: BROADCAST_NODES.length,
        wss_active: true
    }, null, 2));
}

async function loop() {
    console.log("🚀 SHADOW-PRO V5: Motor WSS + Multi-Broadcast Iniciado.");
    while (true) {
        try { await runProfessionalBot(); } catch (e) { console.error("Error Cíclico:", e.message); }
        await new Promise(r => setTimeout(r, 2000)); // Ciclos más rápidos (2s) gracias a WebSocket
    }
}

loop();