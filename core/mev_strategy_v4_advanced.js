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
    "MAI":     "0xa3Fa99A148fA4474142664632a099b11193FADC6", // Mimatic (Muy inestable)
    "MIM":     "0x2297aEbD3833011A60216bb751f038BD301f9D3d", // Magic Internet Money
    "stMATIC": "0x3A58a54C066FdC4c2EE3963c224b1307ED248856", // Lido Staked MATIC
    "DAI":     "0x8f3Cf7ad23Cd3CaDbD9735AFf958023239c6A063"
};

const routerAbi = ["function getAmountsOut(uint amountIn, address[] memory path) public view returns (uint[] memory amounts)"];

async function checkRoute(pathDEX, pathTokens, amountIn) {
    try {
        let currentAmount = amountIn;
        const start = Date.now();
        
        for (let i = 0; i < pathDEX.length; i++) {
            const router = new ethers.Contract(ROUTERS[pathDEX[i]], routerAbi, provider);
            const out = await router.getAmountsOut(currentAmount, [pathTokens[i], pathTokens[i+1]]);
            currentAmount = out[1];
        }

        const latency = Date.now() - start;
        const profit = currentAmount.sub(amountIn);
        const profitH = ethers.utils.formatEther(profit);
        const spread = (parseFloat(profitH) / 10) * 100;
        
        return { pathDEX, pathTokens, profit, spread, latency, ok: true };
    } catch (e) {
        return { ok: false };
    }
}

async function startAdvancedScan() {
    console.log("==================================================================");
    console.log("🚀 ESTRATEGIA AVANZADA: STABLES ALGORÍTMICAS & STAKED TOKENS");
    console.log("Buscando ineficiencias en FRAX, MAI, MIM y stMATIC");
    console.log("==================================================================\n");

    const amountIn = ethers.utils.parseEther("10.0");
    const dexKeys = Object.keys(ROUTERS);
    const tokenKeys = Object.keys(TOKENS);

    while (true) {
        const tasks = [];

        // 1. Probar todos los 2-saltos (A->B->A)
        for (const tName of tokenKeys) {
            if (tName === "WPOL") continue;
            for (let i=0; i<dexKeys.length; i++) {
                for (let j=0; j<dexKeys.length; j++) {
                    if (i === j) continue;
                    tasks.push(checkRoute([dexKeys[i], dexKeys[j]], [TOKENS.WPOL, TOKENS[tName], TOKENS.WPOL], amountIn));
                }
            }
        }

        // 2. Probar algunos 3-saltos estratégicos (WPOL -> Stable1 -> Stable2 -> WPOL)
        tasks.push(checkRoute(["Sushi", "Ape", "DFyn"], [TOKENS.WPOL, TOKENS["USDC.e"], TOKENS.FRAX, TOKENS.WPOL], amountIn));
        tasks.push(checkRoute(["Sushi", "Ape", "DFyn"], [TOKENS.WPOL, TOKENS.MAI, TOKENS.DAI, TOKENS.WPOL], amountIn));

        const results = await Promise.all(tasks);
        const timeStr = new Date().toLocaleTimeString();

        results.forEach(res => {
            if (!res.ok) return;
            
            // Solo mostrar si la pérdida es menor al 0.6% o si hay ganancia
            if (res.spread > -0.6) {
                const statusIcon = res.profit.gt(0) ? "💰" : "⚠️";
                const routeStr = res.pathDEX.join("->").padEnd(18);
                const tName = Object.keys(TOKENS).find(key => TOKENS[key] === res.pathTokens[1]);
                
                console.log(`[${timeStr}] ${statusIcon} ${routeStr} | ${tName.padEnd(8)} | Net: ${parseFloat(ethers.utils.formatEther(res.profit)).toFixed(6)} WPOL (${res.spread.toFixed(2)}%) | ${res.latency}ms`);
                
                if (res.profit.gt(0)) {
                    console.log(`\n🔥 GANANCIA REAL DETECTADA EN ${tName}! Profit: ${ethers.utils.formatEther(res.profit)}\n`);
                }
            }
        });

        await new Promise(r => setTimeout(r, 800));
    }
}

startAdvancedScan();
