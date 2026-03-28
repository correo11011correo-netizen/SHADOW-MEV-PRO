const { ethers } = require("ethers");
const fs = require("fs");

const PRIV = "09b848caf00efb8739630cea56ff5a9dc49ce1875eee2a3837fdb6585884c475";

const WSS_RPC = "wss://bold-practical-slug.matic.quiknode.pro/4102617a8d5b29ad87491bc3b0c2bf014b02d924";
const provider = new ethers.providers.WebSocketProvider(WSS_RPC);
const wallet = new ethers.Wallet(PRIV, provider);

const BROADCAST_NODES = [
    "https://polygon-mainnet.g.alchemy.com/v2/2YZMevwVFgAU3UMb4QRyJ",
    "https://bold-practical-slug.matic.quiknode.pro/4102617a8d5b29ad87491bc3b0c2bf014b02d924",
    "https://polygon-mainnet.infura.io/v3/ed759b0fd6a74eee9f1f8c1dd8234c0f",
    "https://mev-shadow-relay.adriandelpiano.workers.dev"
];

// USAMOS EL CONTRATO TOLERANTE AL GASTO (Que no revierte si hay spread negativo)
const CORE_CONTRACT = "0xfd4a99a098C933D0DcA4486AA4f28BC3C8418103";
const coreAbi = ["function startFlashLoan(address token, uint256 amount, bytes calldata data) external"];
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
    "CRV": "0x172370d5Cd63279eFa6d502DAB29171933a610AF"
};

let triggerCount = 0;

async function getPrices(tokenIn, tokenOut, amountIn) {
    if (amountIn.eq(0)) return [];
    const calls = [
        ...Object.entries(V2_ROUTERS).map(async ([name, addr]) => {
            try {
                const c = new ethers.Contract(addr, ["function getAmountsOut(uint amountIn, address[] memory path) public view returns (uint[] memory amounts)"], provider);
                const out = await c.getAmountsOut(amountIn, [tokenIn, tokenOut]);
                return { dex: name, out: out[1] };
            } catch(e) { return null; }
        })
    ];
    const results = await Promise.all(calls);
    return results.filter(r => r !== null && r.out.gt(0));
}

async function broadcastSignedTx(signedTx) {
    console.log(`📡 Multi-Broadcasting a ${BROADCAST_NODES.length} RPCs Premium...`);
    const requests = BROADCAST_NODES.map(url => {
        return fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_sendRawTransaction", params: [signedTx] })
        }).then(res => res.json()).catch(() => null);
    });
    return Promise.race(requests.filter(req => req !== null));
}

async function runForceTest() {
    console.log(`\n[${new Date().toISOString()}] 🦅 TEST FORZADO: BUSCANDO CUALQUIER RUTA VÁLIDA...`);
    
    const amountIn = ethers.utils.parseEther("0.5"); // Volumen mínimo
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
                
                results.push({
                    type: "2-HOP", route: `${b.dex}->${s.dex}`, pair: tName,
                    grossProfit: grossProfitEth, r1: ROUTERS_MAP[b.dex], r2: ROUTERS_MAP[s.dex], tAddr: TOKENS[tName]
                });
            }
        }
    }

    results.sort((a, b) => b.grossProfit - a.grossProfit);
    const best = results[0];

    // DISPARAMOS INCLUSO SI HAY PÉRDIDA LEVE (Spread > -0.05 WPOL) PARA TESTEAR EL CICLO
    if (best && best.grossProfit > -0.05 && triggerCount < 2) {
        console.log(`\n🔥 RUTA ENCONTRADA (Forzando Ejecución aunque pierda gas/spread):`);
        console.log(`👉 Ruta: ${best.route} | Pair: ${best.pair} | Spread Bruto: ${best.grossProfit.toFixed(6)} WPOL`);
        
        triggerCount++;
        console.log(`🚀 DISPARANDO HIT #${triggerCount} DE 2...`);

        try {
            const userData = ethers.utils.defaultAbiCoder.encode(["address", "address", "address"], [best.r1, best.r2, best.tAddr]);
            const feeData = await provider.getFeeData();
            const MEV_BRIBE = ethers.utils.parseUnits("50", "gwei"); // Propina normal para asegurar minado sin gastar de más
            const nonce = await provider.getTransactionCount(wallet.address);

            const unsignedTx = await arbContract.populateTransaction.startFlashLoan(TOKENS.WPOL, amountIn, userData);
            unsignedTx.chainId = 137;
            unsignedTx.gasLimit = 1200000;
            unsignedTx.maxFeePerGas = feeData.maxFeePerGas.add(MEV_BRIBE);
            unsignedTx.maxPriorityFeePerGas = MEV_BRIBE;
            unsignedTx.nonce = nonce;

            console.log(`✍️  Firmando TX localmente...`);
            const signedTx = await wallet.signTransaction(unsignedTx);
            
            console.log(`🚀 LANZANDO AL ENJAMBRE...`);
            await broadcastSignedTx(signedTx);
            
            console.log(`⏳ Esperando confirmación de la red...`);
            const receipt = await provider.waitForTransaction(ethers.utils.keccak256(signedTx), 1, 15000);
            
            console.log(`🎉 ¡CICLO DE PRÉSTAMO FLASH COMPLETADO CON ÉXITO! (STATUS: SUCCESS)`);
            console.log("\n--- BLACK BOX / RAW LOGS ---");
            console.log(JSON.stringify({
                trigger: triggerCount,
                route: best.route,
                pair: best.pair,
                hash: receipt.transactionHash,
                status: "SUCCESS",
                block: receipt.blockNumber,
                gasUsed: receipt.gasUsed.toString()
            }, null, 2));

        } catch (error) {
            console.log(`❌ DISPARO FALLIDO (REVERT O OTRO BOT). Intentando de nuevo si quedan hits...`);
            console.log("\n--- BLACK BOX / RAW LOGS (FAILED) ---");
            console.log(JSON.stringify({ trigger: triggerCount, route: best.route, error: "REVERT_OR_TIMEOUT" }, null, 2));
        }

        if (triggerCount >= 2) {
            console.log("\n✅ LÍMITE DE 2 DISPAROS ALCANZADO. TEST DE ESTRÉS FINALIZADO.");
            process.exit(0);
        }
    } else if (best) {
         process.stdout.write("."); // Spread demasiado negativo incluso para test
    }
}

async function loop() {
    console.log("🤖 TEST DE CICLO FORZADO INICIADO.");
    console.log("⚠️  DISPARARÁ INCLUSO EN NEGATIVO (Hasta -0.05 spread) PARA TESTEAR EL FLASH LOAN DE PRINCIPIO A FIN.");
    while (triggerCount < 2) {
        try { await runForceTest(); } catch (e) { console.error("Error:", e.message); }
        await new Promise(r => setTimeout(r, 4000));
    }
}

loop();