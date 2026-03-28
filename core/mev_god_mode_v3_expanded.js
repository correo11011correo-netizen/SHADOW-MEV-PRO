const { ethers } = require("ethers");

const RPC = "https://polygon-mainnet.g.alchemy.com/v2/2YZMevwVFgAU3UMb4QRyJ";
const provider = new ethers.providers.JsonRpcProvider(RPC);

const V2_ROUTERS = { "SushiV2": "0x1b02da8cb0d097eb8d57a175b88c7d8b47997506", "ApeV2": "0xC0788A3aD43d79aa53B09c2EaCc313A787d1d607" };
const UNIV3_QUOTER = "0xb27308f9F90D607463bb33eA1BeBb41C27CE5AB6";
const QUICKV3_QUOTER = "0xa15F0D7377B2A0C0c10db057f641beD21028FC89";

// 🚀 OPORTUNIDADES EXPANDIDAS (Nuevos Tokens Añadidos)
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

const v2Abi = ["function getAmountsOut(uint amountIn, address[] memory path) public view returns (uint[] memory amounts)"];
const uniV3Abi = ["function quoteExactInputSingle(address tokenIn, address tokenOut, uint24 fee, uint256 amountIn, uint160 sqrtPriceLimitX96) public returns (uint256 amountOut)"];
const quickV3Abi = ["function quoteExactInputSingle(address tokenIn, address tokenOut, uint256 amountIn, uint160 limitSqrtPrice) public returns (uint256 amountOut, uint16 fee)"];

async function getPrices(tokenIn, tokenOut, amountIn) {
    if (amountIn.eq(0)) return [];
    const uniQ = new ethers.Contract(UNIV3_QUOTER, uniV3Abi, provider);
    const quickQ = new ethers.Contract(QUICKV3_QUOTER, quickV3Abi, provider);

    const calls = [
        ...Object.entries(V2_ROUTERS).map(async ([name, addr]) => {
            try {
                const c = new ethers.Contract(addr, v2Abi, provider);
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

async function runGodMode() {
    console.log(`\n[${new Date().toISOString()}] 🔱 GOD MODE V3 EXPANDED: INICIANDO CICLO`);
    const amountIn = ethers.utils.parseEther("10.0");
    const results = [];
    
    const scanTokens = Object.keys(TOKENS).filter(t => t !== "WPOL");

    // 1. Escaneo 2-Saltos para todos los tokens
    for (const tName of scanTokens) {
        const buys = await getPrices(TOKENS.WPOL, TOKENS[tName], amountIn);
        for (const b of buys) {
            const sells = await getPrices(TOKENS[tName], TOKENS.WPOL, b.out);
            for (const s of sells) {
                if (b.dex === s.dex) continue;
                const profit = s.out.sub(amountIn);
                results.push({ type: "2-HOP", route: `${b.dex}->${s.dex}`, pair: tName, profit: ethers.utils.formatEther(profit) });
            }
        }
    }

    // 2. Escaneo 3-Saltos (Optimizado usando USDC y USDT como puentes)
    const bridges = ["USDC.e", "USDT"];
    for (const bridge of bridges) {
        const bridgeBuys = await getPrices(TOKENS.WPOL, TOKENS[bridge], amountIn);
        for (const b1 of bridgeBuys) {
            const midSwaps = await getPrices(TOKENS[bridge], TOKENS.WETH, b1.out);
            for (const b2 of midSwaps) {
                const sells = await getPrices(TOKENS.WETH, TOKENS.WPOL, b2.out);
                for (const b3 of sells) {
                    if (b1.dex === b2.dex && b2.dex === b3.dex) continue;
                    const profit = b3.out.sub(amountIn);
                    results.push({ type: "3-HOP", route: `${b1.dex}->${b2.dex}->${b3.dex}`, pair: `${bridge}-WETH`, profit: ethers.utils.formatEther(profit) });
                }
            }
        }
    }

    results.sort((a, b) => parseFloat(b.profit) - parseFloat(a.profit));
    const top = results.slice(0, 5); // Mostrar los 5 mejores de la ráfaga
    
    top.forEach(r => {
        const spread = (parseFloat(r.profit) / 10) * 100;
        const icon = spread > 0 ? "🔥💰" : (spread > -0.2 ? "⚠️" : "🔴");
        console.log(`${icon} [${r.type}] ${r.route.padEnd(35)} | ${r.pair.padEnd(10)} | Net: ${parseFloat(r.profit).toFixed(6)} WPOL (${spread.toFixed(4)}%)`);
        
        // Simulación de Trigger Real (si fuera > 0)
        // if(spread > 0) executeFlashLoan(); 
    });

    console.log("\n--- BLACK BOX / RAW LOGS ---");
    console.log(JSON.stringify(top[0], null, 2));
}

async function loop() {
    console.log(`🚀 Motor Híbrido V3 Expanded iniciado en segundo plano. Escaneando ${Object.keys(TOKENS).length} tokens en bucle infinito...`);
    while (true) {
        try {
            await runGodMode();
        } catch (error) {
            console.error("Error en el ciclo:", error.message);
        }
        // Esperar 4 segundos entre ciclos para no saturar el RPC de Alchemy
        await new Promise(resolve => setTimeout(resolve, 4000));
    }
}

loop();