const { ethers } = require("ethers");

const RPC = "https://polygon-mainnet.g.alchemy.com/v2/2YZMevwVFgAU3UMb4QRyJ";
const PRIV = "09b848caf00efb8739630cea56ff5a9dc49ce1875eee2a3837fdb6585884c475";
const provider = new ethers.providers.JsonRpcProvider(RPC);
const wallet = new ethers.Wallet(PRIV, provider);

// TU CONTRATO PRINCIPAL (Según documentación)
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

let triggerCount = 0;

async function scanAndTrigger() {
    console.log(`\n[${new Date().toISOString()}] 👁️  ESCANEO ACTIVO...`);
    const amountIn = ethers.utils.parseEther("10.0");
    const results = [];
    const scanTokens = Object.keys(TOKENS).filter(t => t !== "WPOL");

    for (const tName of scanTokens) {
        const buys = await getPrices(TOKENS.WPOL, TOKENS[tName], amountIn);
        for (const b of buys) {
            const sells = await getPrices(TOKENS[tName], TOKENS.WPOL, b.out);
            for (const s of sells) {
                if (b.dex === s.dex) continue;
                const profit = s.out.sub(amountIn);
                results.push({ type: "2-HOP", route: `${b.dex}->${s.dex}`, pair: tName, profit: ethers.utils.formatEther(profit), rawProfit: profit });
            }
        }
    }

    results.sort((a, b) => parseFloat(b.profit) - parseFloat(a.profit));

    for (const r of results) {
        if (r.rawProfit.gt(0) && triggerCount < 2) {
            console.log(`\n🔥 OPORTUNIDAD DINÁMICA ENCONTRADA: +${r.profit} WPOL`);
            console.log(`👉 Ruta: ${r.route} | Pair: ${r.pair}`);
            
            triggerCount++;
            console.log(`🚀 DISPARO #${triggerCount} DE 2 EN CURSO...`);

            try {
                const dexNames = r.route.split("->");
                const r1Addr = ROUTERS_MAP[dexNames[0]];
                const r2Addr = ROUTERS_MAP[dexNames[1]];
                const targetToken = TOKENS[r.pair];

                // Formato asumido según mev_flash_pro_scanner.js
                const userData = ethers.utils.defaultAbiCoder.encode(
                    ["address", "address", "address"],
                    [r1Addr, r2Addr, targetToken]
                );

                const feeData = await provider.getFeeData();
                const tx = await arbContract.execute(TOKENS.WPOL, amountIn, userData, {
                    gasLimit: 1200000,
                    maxFeePerGas: feeData.maxFeePerGas.mul(2),
                    maxPriorityFeePerGas: ethers.utils.parseUnits("40", "gwei")
                });

                console.log(`⏳ TX Enviada: ${tx.hash}`);
                const receipt = await tx.wait();
                console.log(`🎉 EJECUTADO | Status: ${receipt.status === 1 ? 'SUCCESS' : 'REVERT'} | Gas Usado: ${receipt.gasUsed.toString()}`);

                console.log("\n--- BLACK BOX / RAW LOGS ---");
                console.log(JSON.stringify({
                    trigger: triggerCount,
                    route: r.route,
                    pair: r.pair,
                    hash: tx.hash,
                    status: receipt.status === 1 ? 'SUCCESS' : 'REVERT',
                    gasUsed: receipt.gasUsed.toString()
                }, null, 2));

            } catch (error) {
                console.log(`❌ EJECUCIÓN FALLIDA O REVERTIDA: ${error.message.substring(0, 100)}...`);
                // Registramos RAW LOG incluso de la falla como requieres
                console.log("\n--- BLACK BOX / RAW LOGS (FAILED) ---");
                console.log(JSON.stringify({ trigger: triggerCount, route: r.route, pair: r.pair, error: "REVERT_OR_GAS_LOSS" }, null, 2));
            }

            if (triggerCount >= 2) {
                console.log("\n✅ LÍMITE ALCANZADO: 2 DISPAROS TEST COMPLETADOS. SALIENDO DEL SCRIPT.");
                process.exit(0);
            }
        }
    }
}

async function startAutoBot() {
    console.log(`🤖 BOT TEST AUTO-DISPARO INICIADO EN TU SMART CONTRACT PRINCIPAL (0x36b...)`);
    console.log(`⚠️  ATENCIÓN: CUALQUIER PROFIT > 0 DISPARARÁ LA TX HASTA UN MÁXIMO DE 2 VECES, SIN IMPORTAR EL GASTO DE GAS.`);
    while (triggerCount < 2) {
        await scanAndTrigger();
        await new Promise(r => setTimeout(r, 3000));
    }
}

startAutoBot();