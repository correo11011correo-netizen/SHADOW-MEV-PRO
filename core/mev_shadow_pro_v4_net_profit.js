const { ethers } = require("ethers");

const RPC = "https://polygon-mainnet.g.alchemy.com/v2/2YZMevwVFgAU3UMb4QRyJ";
const PRIV = "09b848caf00efb8739630cea56ff5a9dc49ce1875eee2a3837fdb6585884c475";
const provider = new ethers.providers.JsonRpcProvider(RPC);
const wallet = new ethers.Wallet(PRIV, provider);

// TU CONTRATO PRINCIPAL (Según tu documentación)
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

const ESTIMATED_GAS_UNITS = 450000; // Estándar para Flash Loan + 2/3 swaps en Polygon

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

async function runProfessionalBot() {
    console.log(`\n[${new Date().toISOString()}] 🦅 SHADOW-PRO V4: ESCANEANDO PROFIT REAL...`);
    
    // 1. Obtener precio de Gas actual
    const feeData = await provider.getFeeData();
    const gasPrice = feeData.maxFeePerGas || feeData.gasPrice;
    const gasCostWPOL = ESTIMATED_GAS_UNITS * parseFloat(ethers.utils.formatUnits(gasPrice, "wei")) / 1e18;
    
    console.log(`⛽ Gas Estimado: ${gasCostWPOL.toFixed(6)} WPOL (${ethers.utils.formatUnits(gasPrice, "gwei")} Gwei)`);

    const amountIn = ethers.utils.parseEther("20.0"); // Usamos 20 WPOL para aumentar el margen contra el Gas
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
        console.log(`\n🔥💰 GANANCIA REAL DETECTADA: +${best.netProfit.toFixed(6)} WPOL (Neta de Gas)`);
        console.log(`👉 Ruta: ${best.route} | Pair: ${best.pair}`);
        
        try {
            const userData = ethers.utils.defaultAbiCoder.encode(["address", "address", "address"], [best.r1, best.r2, best.tAddr]);
            const tx = await arbContract.execute(TOKENS.WPOL, amountIn, userData, {
                gasLimit: 800000,
                maxFeePerGas: gasPrice.mul(2),
                maxPriorityFeePerGas: ethers.utils.parseUnits("45", "gwei")
            });
            console.log(`🚀 TX DISPARADA: ${tx.hash}`);
            await tx.wait();
            console.log(`✅ ARBITRAJE EXITOSO.`);
        } catch (error) {
            console.log(`❌ REVERTIDO: Otro bot fue más rápido o la liquidez cambió.`);
        }
    } else if (best) {
        console.log(`⚪ Mejor oportunidad: ${best.route} | Profit Bruto: ${best.grossProfit.toFixed(6)} | Neto: ${best.netProfit.toFixed(6)} (NO RENTABLE)`);
    }

    console.log("\n--- BLACK BOX / RAW LOGS ---");
    console.log(JSON.stringify({
        gasPriceGwei: ethers.utils.formatUnits(gasPrice, "gwei"),
        gasCostWPOL: gasCostWPOL,
        top_net_profit: best ? best.netProfit : "N/A",
        top_route: best ? best.route : "N/A"
    }, null, 2));
}

async function loop() {
    console.log("🚀 SHADOW-PRO V4: Motor de Producción iniciado con filtrado de Gas dinámico.");
    while (true) {
        try { await runProfessionalBot(); } catch (e) { console.error("Error:", e.message); }
        await new Promise(r => setTimeout(r, 4500));
    }
}

loop();