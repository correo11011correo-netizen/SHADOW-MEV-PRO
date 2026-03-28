const { ethers } = require("ethers");

const RPC = "https://polygon-mainnet.g.alchemy.com/v2/2YZMevwVFgAU3UMb4QRyJ";
const provider = new ethers.providers.JsonRpcProvider(RPC);

const V2_ROUTERS = { "SushiV2": "0x1b02da8cb0d097eb8d57a175b88c7d8b47997506", "ApeV2": "0xC0788A3aD43d79aa53B09c2EaCc313A787d1d607" };
const UNIV3_QUOTER = "0xb27308f9F90D607463bb33eA1BeBb41C27CE5AB6";
const QUICKV3_QUOTER = "0xa15F0D7377B2A0C0c10db057f641beD21028FC89";

const TOKENS = {
    "WPOL": "0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270",
    "USDC.e": "0x2791bca1f2de4661ed88a30c99a7a9449aa84174",
    "WETH": "0x7ceB23fD6bC0adD59E62ac25578270cFf1b9f619",
    "WBTC": "0x1bfd67037b42cf73acf2047067bd4f2c47d9bfd6"
};

const v2Abi = ["function getAmountsOut(uint amountIn, address[] memory path) public view returns (uint[] memory amounts)"];
const uniV3Abi = ["function quoteExactInputSingle(address tokenIn, address tokenOut, uint24 fee, uint256 amountIn, uint160 sqrtPriceLimitX96) public returns (uint256 amountOut)"];
const quickV3Abi = ["function quoteExactInputSingle(address tokenIn, address tokenOut, uint256 amountIn, uint160 limitSqrtPrice) public returns (uint256 amountOut, uint16 fee)"];

async function getPrices(tokenIn, tokenOut, amountIn) {
    if (amountIn.eq(0)) return [];
    const prices = [];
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
    console.log("🔱 GOD MODE V2: ESCANEO SIN BLOQUEOS (QUICK V3 + UNI V3 + 2/3 SALTOS)");
    const amountIn = ethers.utils.parseEther("10.0");
    const results = [];

    // 1. Escaneo 2-Saltos
    for (const tName of ["USDC.e", "WETH", "WBTC"]) {
        process.stdout.write(`[2-HOP] ${tName}... `);
        const buys = await getPrices(TOKENS.WPOL, TOKENS[tName], amountIn);
        for (const b of buys) {
            const sells = await getPrices(TOKENS[tName], TOKENS.WPOL, b.out);
            for (const s of sells) {
                if (b.dex === s.dex) continue;
                const profit = s.out.sub(amountIn);
                results.push({ type: "2-HOP", route: `${b.dex}->${s.dex}`, pair: tName, profit: ethers.utils.formatEther(profit) });
            }
        }
        process.stdout.write(`OK\n`);
    }

    // 2. Escaneo 3-Saltos (Optimizado)
    console.log(`[3-HOP] Iniciando Secuencia Triangular...`);
    const usdcBuys = await getPrices(TOKENS.WPOL, TOKENS["USDC.e"], amountIn);
    
    for (const b1 of usdcBuys) {
        process.stdout.write(`  Ruta desde ${b1.dex}... `);
        const midSwaps = await getPrices(TOKENS["USDC.e"], TOKENS.WETH, b1.out);
        for (const b2 of midSwaps) {
            const sells = await getPrices(TOKENS.WETH, TOKENS.WPOL, b2.out);
            for (const b3 of sells) {
                if (b1.dex === b2.dex && b2.dex === b3.dex) continue;
                const profit = b3.out.sub(amountIn);
                results.push({ type: "3-HOP", route: `${b1.dex}->${b2.dex}->${b3.dex}`, pair: "USDC.e-WETH", profit: ethers.utils.formatEther(profit) });
            }
        }
        process.stdout.write(`OK\n`);
    }

    console.log("\n📊 RESULTADOS TOP:");
    results.sort((a, b) => parseFloat(b.profit) - parseFloat(a.profit)).slice(0, 10).forEach(r => {
        const spread = (parseFloat(r.profit) / 10) * 100;
        const icon = spread > 0 ? "🔥💰" : (spread > -0.2 ? "⚠️" : "🔴");
        console.log(`${icon} [${r.type}] ${r.route.padEnd(35)} | ${r.pair.padEnd(10)} | Net: ${parseFloat(r.profit).toFixed(6)} WPOL (${spread.toFixed(4)}%)`);
    });

    console.log("\n--- RAW LOGS (WINNER) ---");
    console.log(JSON.stringify(results.sort((a, b) => parseFloat(b.profit) - parseFloat(a.profit))[0], null, 2));
}

runGodMode();
