const { ethers } = require("ethers");

const RPC = "https://polygon-mainnet.g.alchemy.com/v2/2YZMevwVFgAU3UMb4QRyJ";
const provider = new ethers.providers.JsonRpcProvider(RPC);

const V2_ROUTERS = {
    "SushiV2": "0x1b02da8cb0d097eb8d57a175b88c7d8b47997506",
    "ApeV2":   "0xC0788A3aD43d79aa53B09c2EaCc313A787d1d607"
};

const V3_QUOTER = "0xb27308f9F90D607463bb33eA1BeBb41C27CE5AB6"; // Uniswap V3 Quoter

const TOKENS = {
    "WPOL":   "0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270",
    "WETH":   "0x7ceB23fD6bC0adD59E62ac25578270cFf1b9f619",
    "WBTC":   "0x1bfd67037b42cf73acf2047067bd4f2c47d9bfd6",
    "LINK":   "0x53E0bca35eC356BD5ddDFebbD1Fc0fD03FaBad39",
    "PENDLE": "0x28976C32185b31f79C99321528691515f4886675",
    "AAVE":   "0xd6df362a13770335cc96807c0383cbc3c2f8bb44",
    "USDC.e": "0x2791bca1f2de4661ed88a30c99a7a9449aa84174"
};

const v2Abi = ["function getAmountsOut(uint amountIn, address[] memory path) public view returns (uint[] memory amounts)"];
const v3QuoterAbi = ["function quoteExactInputSingle(address tokenIn, address tokenOut, uint24 fee, uint256 amountIn, uint160 sqrtPriceLimitX96) public returns (uint256 amountOut)"];

async function getV2Price(routerAddr, amountIn, path) {
    try {
        const contract = new ethers.Contract(routerAddr, v2Abi, provider);
        const amounts = await contract.getAmountsOut(amountIn, path);
        return amounts[1];
    } catch (e) { return ethers.BigNumber.from(0); }
}

async function getV3Price(tokenIn, tokenOut, amountIn) {
    try {
        const quoter = new ethers.Contract(V3_QUOTER, v3QuoterAbi, provider);
        // Probamos con la pool de 0.3% (3000) que es la mas común
        return await quoter.callStatic.quoteExactInputSingle(tokenIn, tokenOut, 3000, amountIn, 0);
    } catch (e) { return ethers.BigNumber.from(0); }
}

async function scan() {
    console.log("🔍 ESCANEO HÍBRIDO (V2 + V3) - TOKENS VOLÁTILES");
    const amountIn = ethers.utils.parseEther("10.0"); // 10 WPOL
    const tokenKeys = Object.keys(TOKENS).filter(k => k !== "WPOL");

    const results = [];

    for (const tName of tokenKeys) {
        const tAddr = TOKENS[tName];
        console.log(`\n--- Analizando: WPOL ↔ ${tName} ---`);

        // Obtener precios de compra (WPOL -> Token)
        const pSushiBuy = await getV2Price(V2_ROUTERS.SushiV2, amountIn, [TOKENS.WPOL, tAddr]);
        const pApeBuy   = await getV2Price(V2_ROUTERS.ApeV2, amountIn, [TOKENS.WPOL, tAddr]);
        const pV3Buy    = await getV3Price(TOKENS.WPOL, tAddr, amountIn);

        const buyExchanges = [
            { name: "SushiV2", out: pSushiBuy },
            { name: "ApeV2",   out: pApeBuy },
            { name: "UniV3",   out: pV3Buy }
        ];

        // Obtener precios de venta (Token -> WPOL)
        for (const buyEx of buyExchanges) {
            if (buyEx.out.eq(0)) continue;

            const pSushiSell = await getV2Price(V2_ROUTERS.SushiV2, buyEx.out, [tAddr, TOKENS.WPOL]);
            const pApeSell   = await getV2Price(V2_ROUTERS.ApeV2, buyEx.out, [tAddr, TOKENS.WPOL]);
            const pV3Sell    = await getV3Price(tAddr, TOKENS.WPOL, buyEx.out);

            const sellExchanges = [
                { name: "SushiV2", out: pSushiSell },
                { name: "ApeV2",   out: pApeSell },
                { name: "UniV3",   out: pV3Sell }
            ];

            for (const sellEx of sellExchanges) {
                if (sellEx.out.eq(0) || buyEx.name === sellEx.name) continue;

                const profit = sellEx.out.sub(amountIn);
                const spread = (parseFloat(ethers.utils.formatEther(profit)) / 10) * 100;
                
                results.push({
                    route: `${buyEx.name} -> ${sellEx.name}`,
                    pair: `WPOL-${tName}`,
                    spread,
                    profit: ethers.utils.formatEther(profit)
                });
            }
        }
    }

    console.log("\n📊 RESULTADOS TOP (V2/V3):");
    results.sort((a, b) => b.spread - a.spread).slice(0, 10).forEach(r => {
        const icon = r.spread > 0 ? "💰" : "🔴";
        console.log(`${icon} ${r.route.padEnd(20)} | ${r.pair.padEnd(12)} | Spread: ${r.spread.toFixed(4)}% | Net: ${r.profit} WPOL`);
    });

    console.log("\n--- RAW LOGS (BEST) ---");
    console.log(JSON.stringify(results.sort((a, b) => b.spread - a.spread)[0], null, 2));
}

scan();
