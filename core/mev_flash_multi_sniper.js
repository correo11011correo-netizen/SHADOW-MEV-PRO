const { ethers } = require("ethers");

const RPC = "https://polygon-mainnet.g.alchemy.com/v2/2YZMevwVFgAU3UMb4QRyJ";
const PRIV = "09b848caf00efb8739630cea56ff5a9dc49ce1875eee2a3837fdb6585884c475";
const CONTRACT_STRICT = "0x36b6b02297D1eca91d81fcD5262cDBA48DC7789E";

const provider = new ethers.providers.JsonRpcProvider(RPC);
const wallet = new ethers.Wallet(PRIV, provider);

const WMATIC = "0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270";
const ROUTERS = {
    "Sushi": "0x1b02da8cb0d097eb8d57a175b88c7d8b47997506",
    "Ape": "0xC0788A3aD43d79aa53B09c2EaCc313A787d1d607",
    "DFyn": "0xA102072A4C07F06EC3B4900FDC4C7B80b6c57429"
};

const TOKENS = {
    "USDC.e": "0x2791bca1f2de4661ed88a30c99a7a9449aa84174",
    "DAI": "0x8f3Cf7ad23Cd3CaDbD9735AFf958023239c6A063",
    "GHST": "0x385Eeac5cB85A38A9a07A70c73e0a3271CfB54A7",
    "LINK": "0x53E0bca35eC356BD5ddDFebbD1Fc0fD03FaBad39",
    "CRV": "0x172370d5Cd63279eFa6d502DAB29171933a610AF",
    "QUICK": "0xB5C064F955D8e7F38fE0460C556a729874d4eE17",
    "TEL": "0xdf7836723334887fed1548175f22c1d3b1eefd45",
    "BAL": "0x9a71012b13cae351054e27e0995a1259dae9000d",
    "WBTC": "0x1bfd67037b42cf73acf2047067bd4f2c47d9bfd6",
    "AAVE": "0xd6df362a13770335cc96807c0383cbc3c2f8bb44"
};

const routerAbi = ["function getAmountsOut(uint amountIn, address[] memory path) public view returns (uint[] memory amounts)"];
const flashAbi = ["function execute(address token, uint256 amount, bytes calldata data) external"];
const arbContract = new ethers.Contract(CONTRACT_STRICT, flashAbi, wallet);

async function checkPair(r1Name, r2Name, tName, tAddr, amountIn) {
    const c1 = new ethers.Contract(ROUTERS[r1Name], routerAbi, provider);
    const c2 = new ethers.Contract(ROUTERS[r2Name], routerAbi, provider);
    const start = Date.now();
    try {
        const o1 = await c1.getAmountsOut(amountIn, [WMATIC, tAddr]);
        const o2 = await c2.getAmountsOut(o1[1], [tAddr, WMATIC]);
        const latency = Date.now() - start;
        const profit = o2[1].sub(amountIn);
        const profitH = ethers.utils.formatEther(profit);
        const spread = (parseFloat(profitH) / 10) * 100;
        
        return { r1Name, r2Name, tName, tAddr, profit, profitH, spread, latency, ok: true };
    } catch (e) {
        return { ok: false };
    }
}

async function multiScan() {
    console.log("==================================================================================");
    console.log("🔥 MULTI-SNIPER MEV: ESCANEANDO 10+ PARES EN PARALELO");
    console.log(`📍 Contrato: ${CONTRACT_STRICT}`);
    console.log("==================================================================================\n");

    const amountIn = ethers.utils.parseEther("10.0");

    while (true) {
        const tasks = [];
        for (const [tName, tAddr] of Object.entries(TOKENS)) {
            const rKeys = Object.keys(ROUTERS);
            for (let i = 0; i < rKeys.length; i++) {
                for (let j = 0; j < rKeys.length; j++) {
                    if (i === j) continue;
                    tasks.push(checkPair(rKeys[i], rKeys[j], tName, tAddr, amountIn));
                }
            }
        }

        const results = await Promise.all(tasks);
        const timeStr = new Date().toLocaleTimeString();

        results.forEach(res => {
            if (!res.ok) return;
            const statusIcon = res.profit.gt(0) ? "💰" : (res.spread > -1 ? "⚠️" : "🔴");
            const routeStr = `${res.r1Name}->${res.r2Name}`.padEnd(12);
            const pairStr = `${res.tName}`.padEnd(8);
            console.log(`[${timeStr}] ${statusIcon} ${routeStr} | ${pairStr} | Net: ${parseFloat(res.profitH).toFixed(6)} | ${res.spread.toFixed(2)}% | ${res.latency}ms`);

            if (res.profit.gt(0)) {
                console.log(`\n🚨 OPORTUNIDAD MASIVA ENCONTRADA! ${res.tName} | Profit: ${res.profitH}\n`);
                // Aquí podrías disparar el executeArb automáticamente si lo deseas
            }
        });

        await new Promise(r => setTimeout(r, 500)); // Espera entre ráfagas masivas
    }
}

multiScan();
