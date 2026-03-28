const { ethers } = require("ethers");

const RPC = "https://polygon-mainnet.g.alchemy.com/v2/2YZMevwVFgAU3UMb4QRyJ";
const PRIV = "09b848caf00efb8739630cea56ff5a9dc49ce1875eee2a3837fdb6585884c475";
const provider = new ethers.providers.JsonRpcProvider(RPC);
const wallet = new ethers.Wallet(PRIV, provider);

// CONTRATO PRINCIPAL (0x36b6b02297D1eca91d81fcD5262cDBA48DC7789E)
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

let triggerCount = 0;

async function runSniperTest() {
    console.log(`\n[${new Date().toISOString()}] 👁️  ESCANEO BUSCANDO RETORNO POSITIVO (PROFIT BRUTO > 0)`);
    const amountIn = ethers.utils.parseEther("0.5"); // Volumen MUY BAJO para eliminar el Slippage en el test
    const results = [];
    const scanTokens = Object.keys(TOKENS).filter(t => t !== "WPOL");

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
                    rawProfit: grossProfit, r1: ROUTERS_MAP[b.dex], r2: ROUTERS_MAP[s.dex], tAddr: TOKENS[tName]
                });
            }
        }
    }

    results.sort((a, b) => b.grossProfit - a.grossProfit);
    const best = results[0];

    if (best && best.rawProfit.gt(0) && triggerCount < 2) {
        console.log(`\n🔥 OPORTUNIDAD POSITIVA DETECTADA: +${best.grossProfit.toFixed(6)} WPOL`);
        console.log(`👉 Ruta: ${best.route} | Pair: ${best.pair}`);
        
        triggerCount++;
        console.log(`🚀 DISPARANDO HIT #${triggerCount} DE 2...`);

        try {
            const userData = ethers.utils.defaultAbiCoder.encode(["address", "address", "address"], [best.r1, best.r2, best.tAddr]);
            const feeData = await provider.getFeeData();
            const MEV_BRIBE = ethers.utils.parseUnits("500", "gwei"); // SOBORNO AGRESIVO AL VALIDADOR (500 Gwei)
            const tx = await arbContract.execute(TOKENS.WPOL, amountIn, userData, {
                gasLimit: 1200000,
                maxFeePerGas: feeData.maxFeePerGas.add(MEV_BRIBE),
                maxPriorityFeePerGas: MEV_BRIBE
            });
            console.log(`⏳ TX Enviada: ${tx.hash}`);
            const receipt = await tx.wait();
            
            console.log("\n--- BLACK BOX / RAW LOGS ---");
            console.log(JSON.stringify({
                trigger: triggerCount,
                route: best.route,
                pair: best.pair,
                hash: tx.hash,
                status: receipt.status === 1 ? 'SUCCESS' : 'REVERT',
                gasUsed: receipt.gasUsed.toString(),
                block: receipt.blockNumber
            }, null, 2));

        } catch (error) {
            console.log(`❌ DISPARO FALLIDO (REVERT O OTRO BOT): ${error.message.substring(0, 50)}...`);
            console.log("\n--- BLACK BOX / RAW LOGS (FAILED) ---");
            console.log(JSON.stringify({ trigger: triggerCount, route: best.route, error: "REVERT" }, null, 2));
        }

        if (triggerCount >= 2) {
            console.log("\n✅ LÍMITE DE 2 DISPAROS ALCANZADO. BOT DETENIDO.");
            process.exit(0);
        }
    } else if (best) {
        process.stdout.write("."); // Monitoreo silencioso
    }
}

async function loop() {
    console.log("🤖 SNIPER TEST 2-HITS INICIADO.");
    console.log("⚠️  EL BOT DISPARARÁ EN CUANTO EL RETORNO DEL FLASH LOAN SEA POSITIVO (+).");
    while (triggerCount < 2) {
        try { await runSniperTest(); } catch (e) { console.error("Error:", e.message); }
        await new Promise(r => setTimeout(r, 3500));
    }
}

loop();