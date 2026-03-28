const { ethers } = require("ethers");

const RPC = "https://polygon-mainnet.g.alchemy.com/v2/2YZMevwVFgAU3UMb4QRyJ";
const PRIV = "09b848caf00efb8739630cea56ff5a9dc49ce1875eee2a3837fdb6585884c475";
const CONTRACT_STRICT = "0x36b6b02297D1eca91d81fcD5262cDBA48DC7789E"; // Tu contrato estricto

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
    "CRV": "0x172370d5Cd63279eFa6d502DAB29171933a610AF"
};

const routerAbi = ["function getAmountsOut(uint amountIn, address[] memory path) public view returns (uint[] memory amounts)"];
const flashAbi = ["function execute(address token, uint256 amount, bytes calldata data) external"];
const arbContract = new ethers.Contract(CONTRACT_STRICT, flashAbi, wallet);

async function scan() {
    console.log("==================================================================================");
    console.log("🚀 MONITOR DE ARBITRAJE FLASH EN TIEMPO REAL (STRICT PROFIT)");
    console.log(`📍 Contrato: ${CONTRACT_STRICT} | Billetera: ${wallet.address}`);
    console.log("==================================================================================\n");

    const amountIn = ethers.utils.parseEther("10.0"); // Usamos 10 WPOL como base de escaneo
    const amountInNum = 10.0;

    while (true) {
        for (const [tName, tAddr] of Object.entries(TOKENS)) {
            const rKeys = Object.keys(ROUTERS);
            for (let i = 0; i < rKeys.length; i++) {
                for (let j = 0; j < rKeys.length; j++) {
                    if (i === j) continue;

                    const r1Name = rKeys[i];
                    const r2Name = rKeys[j];
                    const c1 = new ethers.Contract(ROUTERS[r1Name], routerAbi, provider);
                    const c2 = new ethers.Contract(ROUTERS[r2Name], routerAbi, provider);

                    const startTime = Date.now();
                    try {
                        // Consulta en paralelo para máxima velocidad
                        const [out1, out2] = await Promise.all([
                            c1.getAmountsOut(amountIn, [WMATIC, tAddr]),
                            c1.getAmountsOut(amountIn, [WMATIC, tAddr]).then(o1 => c2.getAmountsOut(o1[1], [tAddr, WMATIC]))
                        ]);

                        const latency = Date.now() - startTime;
                        const finalOut = out2[1];
                        const profit = finalOut.sub(amountIn);
                        const profitHuman = ethers.utils.formatEther(profit);
                        const spreadPct = (parseFloat(profitHuman) / amountInNum) * 100;

                        const timeStr = new Date().toLocaleTimeString();
                        const routeStr = `${r1Name}->${r2Name}`.padEnd(12);
                        const pairStr = `${tName}`.padEnd(8);
                        const profitStr = (profit.gt(0) ? "+" : "") + parseFloat(profitHuman).toFixed(6);
                        const statusIcon = profit.gt(0) ? "💰" : (spreadPct > -1 ? "⚠️" : "🔴");

                        console.log(`[${timeStr}] ${statusIcon} ${routeStr} | ${pairStr} | Net: ${profitStr} WPOL (${spreadPct.toFixed(2)}%) | ${latency}ms`);

                        if (profit.gt(0)) {
                            console.log(`\n🔥 OPORTUNIDAD DETECTADA! Disparando Arbitraje Real...`);
                            const userData = ethers.utils.defaultAbiCoder.encode(["address", "address", "address"], [ROUTERS[r1Name], ROUTERS[r2Name], tAddr]);
                            const feeData = await provider.getFeeData();
                            const tx = await arbContract.execute(WMATIC, amountIn, userData, {
                                gasLimit: 1000000,
                                maxFeePerGas: feeData.maxFeePerGas.mul(2),
                                maxPriorityFeePerGas: ethers.utils.parseUnits("40", "gwei")
                            });
                            console.log(`🚀 Transacción Enviada! Hash: ${tx.hash}`);
                            const receipt = await tx.wait();
                            console.log(`🎉 GANANCIA CONFIRMADA en bloque ${receipt.blockNumber}\n`);
                        }
                    } catch (e) {
                        // console.log(`[ERROR] ${r1Name}->${r2Name} | ${tName}: ${e.message.slice(0, 50)}`);
                    }
                    await new Promise(r => setTimeout(r, 30)); // Delay mínimo para no ser bloqueado por Alchemy
                }
            }
        }
    }
}

scan();
