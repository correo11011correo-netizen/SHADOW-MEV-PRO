const { ethers } = require("ethers");

const RPC = "https://polygon-mainnet.g.alchemy.com/v2/2YZMevwVFgAU3UMb4QRyJ";
const provider = new ethers.providers.JsonRpcProvider(RPC);

const ROUTERS = {
    "Sushi": "0x1b02da8cb0d097eb8d57a175b88c7d8b47997506",
    "Ape":   "0xC0788A3aD43d79aa53B09c2EaCc313A787d1d607",
    "DFyn":  "0xA102072A4C07F06EC3B4900FDC4C7B80b6c57429"
};

const TOKENS = {
    "WPOL":    "0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270",
    "USDC.e":  "0x2791bca1f2de4661ed88a30c99a7a9449aa84174",
    "FRAX":    "0x45c32fa6df82ead1e2ef74d17b5eb548c1151585",
    "MAI":     "0xa3Fa99A148fA4474142664632a099b11193FADC6",
    "MIM":     "0x2297aEbD3833011A60216bb751f038BD301f9D3d",
    "stMATIC": "0x3A58a54C066FdC4c2EE3963c224b1307ED248856",
    "DAI":     "0x8f3Cf7ad23Cd3CaDbD9735AFf958023239c6A063",
    "LINK":    "0x53E0bca35eC356BD5ddDFebbD1Fc0fD03FaBad39",
    "WBTC":    "0x1bfd67037b42cf73acf2047067bd4f2c47d9bfd6"
};

const routerAbi = ["function getAmountsOut(uint amountIn, address[] memory path) public view returns (uint[] memory amounts)"];

async function checkRoute(pathDEX, pathTokens, amountIn) {
    try {
        let currentAmount = amountIn;
        for (let i = 0; i < pathDEX.length; i++) {
            const router = new ethers.Contract(ROUTERS[pathDEX[i]], routerAbi, provider);
            const out = await router.getAmountsOut(currentAmount, [pathTokens[i], pathTokens[i+1]]);
            currentAmount = out[1];
        }
        const profit = currentAmount.sub(amountIn);
        const spread = (parseFloat(ethers.utils.formatEther(profit)) / (parseFloat(ethers.utils.formatEther(amountIn)))) * 100;
        return { pathDEX, pathTokens, profit, spread, ok: true };
    } catch (e) {
        return { ok: false, error: e.message };
    }
}

async function runSingleCycle() {
    console.log("🔍 Iniciando Ciclo de Escaneo Único...");
    const amountIn = ethers.utils.parseEther("10.0");
    const dexKeys = Object.keys(ROUTERS);
    const tokenKeys = Object.keys(TOKENS);
    const tasks = [];

    for (const tName of tokenKeys) {
        if (tName === "WPOL") continue;
        for (let i=0; i<dexKeys.length; i++) {
            for (let j=0; j<dexKeys.length; j++) {
                if (i === j) continue;
                tasks.push(checkRoute([dexKeys[i], dexKeys[j]], [TOKENS.WPOL, TOKENS[tName], TOKENS.WPOL], amountIn));
            }
        }
    }

    const results = await Promise.all(tasks);
    console.log("\n--- RESULTADOS DEL ESCANEO ---");
    
    const sorted = results.filter(r => r.ok).sort((a, b) => b.spread - a.spread);

    sorted.forEach(res => {
        const route = res.pathDEX.join(" -> ");
        const token = Object.keys(TOKENS).find(k => TOKENS[k] === res.pathTokens[1]);
        const status = res.spread > 0 ? "💰 [GANANCIA]" : "🔴 [PÉRDIDA]";
        console.log(`${status} ${route} | ${token.padEnd(8)} | Spread: ${res.spread.toFixed(4)}% | Net: ${ethers.utils.formatEther(res.profit)} WPOL`);
    });

    console.log("\n--- RAW LOGS (TOP 3) ---");
    console.log(JSON.stringify(sorted.slice(0, 3), null, 2));
}

runSingleCycle();
