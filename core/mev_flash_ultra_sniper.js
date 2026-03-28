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

// 30 Tokens para máxima cobertura de microganancias
const TOKENS = {
    "USDC.e": "0x2791bca1f2de4661ed88a30c99a7a9449aa84174",
    "USDT":   "0xc2132D05D31c914a87C6611C10748AEb04B58e8F",
    "DAI":    "0x8f3Cf7ad23Cd3CaDbD9735AFf958023239c6A063",
    "WETH":   "0x7ceB23fD6bC0adD59E62ac25578270cFf1b9f619",
    "WBTC":   "0x1bfd67037b42cf73acf2047067bd4f2c47d9bfd6",
    "LINK":   "0x53E0bca35eC356BD5ddDFebbD1Fc0fD03FaBad39",
    "GHST":   "0x385Eeac5cB85A38A9a07A70c73e0a3271CfB54A7",
    "CRV":    "0x172370d5Cd63279eFa6d502DAB29171933a610AF",
    "QUICK":  "0xB5C064F955D8e7F38fE0460C556a729874d4eE17",
    "SUSHI":  "0x0b3F868E0BE5597D5DB7fEB59E1CADBb0fdDa50a",
    "BAL":    "0x9a71012b13cae351054e27e0995a1259dae9000d",
    "AAVE":   "0xd6df362a13770335cc96807c0383cbc3c2f8bb44",
    "TEL":    "0xdf7836723334887fed1548175f22c1d3b1eefd45",
    "GRT":    "0x5fe2a8171b3051d5d7b489a6134f057864197ba5",
    "SNX":    "0x50b6a637308a30f662469bbb500f90700dec968e",
    "UNI":    "0xb33E4701a223B172901d2fd542037667d4F4357c",
    "FRAX":   "0x45c32fa6df82ead1e2ef74d17b5eb548c1151585",
    "GNS":    "0xE5417Af564e4bF9a2c6c109df093933441d3e020",
    "WOO":    "0x1b230514F4f91883927800c06611C10748AEb04B",
    "LDO":    "0xc3c7d422809852031b44ab29eec9f1eff2a58756",
    "SAND":   "0xBbBa073C31bF03b8bdD7A84970F3b7ad611860E0",
    "MANA":   "0xA1c57f41A039d233bF2c0560D26C0651f280f63A",
    "OCEAN":  "0x282d8dac7b476041113567544d63900bb39786a5",
    "MKR":    "0x6f7C932e7684666C9fd1d44527765433e01fF61d",
    "COMP":   "0x8505b9bd4d31fe1023730960925501865324317d",
    "RENDER": "0x61299774020dA444Af134c82afdb37E471f21130",
    "DYDX":   "0xab69f410c9d51953288a70f808df377f8841445b",
    "BAT":    "0xd32d9c636f235555555555555555555555555555",
    "ENJ":    "0x3344654354354354354354354354354354354354",
    "PAXG":   "0x00c87428800c87428800c87428800c87428800c8"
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
        if (o1[1].eq(0)) return { ok: false };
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

async function ultraScan() {
    console.log("==================================================================================");
    console.log("🚀 ULTRA-SNIPER MEV: ESCANEANDO 30 TOKENS EN PARALELO");
    console.log(`📍 Contrato Estricto: ${CONTRACT_STRICT}`);
    console.log("==================================================================================\n");

    const amountIn = ethers.utils.parseEther("10.0"); // Escaneo con 10 WPOL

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

        const results = await Promise.all(results_promises = tasks);
        const timeStr = new Date().toLocaleTimeString();

        results.forEach(res => {
            if (!res.ok) return;
            if (res.spread < -30) return; // Filtrar ruidos extremos de pools sin liquidez real

            const statusIcon = res.profit.gt(0) ? "💰" : (res.spread > -1 ? "⚠️" : "🔴");
            const routeStr = `${res.r1Name}->${res.r2Name}`.padEnd(12);
            const pairStr = `${res.tName}`.padEnd(8);
            
            console.log(`[${timeStr}] ${statusIcon} ${routeStr} | ${pairStr} | Net: ${parseFloat(res.profitH).toFixed(6)} | ${res.spread.toFixed(2)}% | ${res.latency}ms`);

            if (res.profit.gt(0)) {
                console.log(`\n🚨 OPORTUNIDAD DETECTADA! ${res.tName} | Profit: ${res.profitH} WPOL\n`);
                // Aquí el bot podría disparar automáticamente:
                // await arbContract.execute(WMATIC, amountIn, data, gasOpts);
            }
        });

        await new Promise(r => setTimeout(r, 1000)); // Latido cada 1 seg para no saturar Alchemy
    }
}

ultraScan();
