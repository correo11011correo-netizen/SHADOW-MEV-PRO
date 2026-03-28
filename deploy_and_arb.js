const { ethers } = require("ethers");
const fs = require("fs");
const solc = require("solc");

const RPC = "https://polygon-mainnet.g.alchemy.com/v2/2YZMevwVFgAU3UMb4QRyJ";
const PRIV = "09b848caf00efb8739630cea56ff5a9dc49ce1875eee2a3837fdb6585884c475";

const provider = new ethers.providers.JsonRpcProvider(RPC);
const wallet = new ethers.Wallet(PRIV, provider);

const WMATIC_ADDR = "0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270";
const GHST_ADDR = "0x385Eeac5cB85A38A9a07A70c73e0a3271CfB54A7";
const SUSHI_ROUTER = "0x1b02da8cb0d097eb8d57a175b88c7d8b47997506";
const APE_ROUTER = "0xC0788A3aD43d79aa53B09c2EaCc313A787d1d607";
const DFYN_ROUTER = "0xA102072A4C07F06EC3B4900FDC4C7B80b6c57429";

const sourceCode = `
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

interface IRouter {
    function swapExactTokensForTokens(uint amountIn, uint amountOutMin, address[] calldata path, address to, uint deadline) external returns (uint[] memory amounts);
}

interface IERC20 {
    function approve(address spender, uint256 amount) external returns (bool);
    function balanceOf(address account) external view returns (uint256);
    function transfer(address recipient, uint256 amount) external returns (bool);
    function transferFrom(address sender, address recipient, uint256 amount) external returns (bool);
}

contract MicroArb {
    address public owner;
    constructor() { owner = msg.sender; }

    function executeArb(address router1, address router2, address tokenA, address tokenB, uint256 amountIn, uint256 minProfit) external {
        require(msg.sender == owner, "Only owner");
        IERC20(tokenA).transferFrom(msg.sender, address(this), amountIn);
        
        IERC20(tokenA).approve(router1, amountIn);
        address[] memory path1 = new address[](2);
        path1[0] = tokenA; path1[1] = tokenB;
        uint[] memory amounts1 = IRouter(router1).swapExactTokensForTokens(amountIn, 0, path1, address(this), block.timestamp);
        
        uint256 balanceB = amounts1[1];
        IERC20(tokenB).approve(router2, balanceB);
        address[] memory path2 = new address[](2);
        path2[0] = tokenB; path2[1] = tokenA;
        uint[] memory amounts2 = IRouter(router2).swapExactTokensForTokens(balanceB, 0, path2, address(this), block.timestamp);

        uint256 finalBalance = amounts2[1];
        require(finalBalance > amountIn, "Arb is not profitable");
        require((finalBalance - amountIn) >= minProfit, "Profit is too low");

        IERC20(tokenA).transfer(owner, IERC20(tokenA).balanceOf(address(this)));
    }
}
`;

async function compileContract() {
    console.log("🛠️ Compilando contrato atómico en memoria...");
    const input = {
        language: 'Solidity',
        sources: { 'MicroArb.sol': { content: sourceCode } },
        settings: { outputSelection: { '*': { '*': ['*'] } } }
    };
    const output = JSON.parse(solc.compile(JSON.stringify(input)));
    const contract = output.contracts['MicroArb.sol']['MicroArb'];
    return { abi: contract.abi, bytecode: contract.evm.bytecode.object };
}

const erc20Abi = [
    "function deposit() public payable",
    "function approve(address spender, uint256 amount) external returns (bool)",
    "function balanceOf(address account) external view returns (uint256)"
];

const routerAbi = ["function getAmountsOut(uint amountIn, address[] memory path) public view returns (uint[] memory amounts)"];
const raw_logs = [];
async function logRaw(action, details, result) { raw_logs.push({ timestamp: Date.now(), action, details, result }); }

async function getGasOpts() {
    const feeData = await provider.getFeeData();
    // Multiplicamos por 2 para asegurar la ejecución rápida incluso en picos de red en Polygon
    return {
        maxFeePerGas: feeData.maxFeePerGas.mul(2),
        maxPriorityFeePerGas: ethers.utils.parseUnits("35", "gwei")
    };
}

async function main() {
    console.log("==================================================");
    console.log("🚀 EJECUCIÓN DE MICRO-ARBITRAJE ATÓMICO (REAL)");
    console.log("==================================================\n");

    const GAS_OPT = await getGasOpts();
    console.log(`⛽ Usando Gas Dinámico: Base: ${ethers.utils.formatUnits(GAS_OPT.maxFeePerGas, "gwei")} gwei`);

    const wmatic = new ethers.Contract(WMATIC_ADDR, erc20Abi, wallet);
    const maticBal = await wallet.getBalance();
    let wmaticBal = await wmatic.balanceOf(wallet.address);
    console.log(`💰 Saldo POL nativo: ${ethers.utils.formatEther(maticBal)} POL`);
    console.log(`💰 Saldo WMATIC actual: ${ethers.utils.formatEther(wmaticBal)} WMATIC`);

    const TARGET_WMATIC = ethers.utils.parseEther("10.0");
    
    if (wmaticBal.lt(TARGET_WMATIC)) {
        const toWrap = TARGET_WMATIC.sub(wmaticBal);
        console.log(`🔄 Envolviendo ${ethers.utils.formatEther(toWrap)} POL a WMATIC...`);
        const txWrap = await wmatic.deposit({ value: toWrap, ...GAS_OPT });
        await txWrap.wait();
        console.log("✅ WMATIC envuelto exitosamente.");
        await logRaw("Wrap_POL", "Deposit POL -> WMATIC", txWrap.hash);
    }

    const { abi, bytecode } = await compileContract();
    const factory = new ethers.ContractFactory(abi, bytecode, wallet);
    console.log("🚀 Desplegando Contrato Inteligente de Arbitraje...");
    const arbContract = await factory.deploy(GAS_OPT);
    await arbContract.deployed();
    console.log(`✅ Contrato desplegado en: ${arbContract.address}`);
    await logRaw("Deploy_Contract", "MicroArb Deployed", arbContract.address);

    console.log("🔓 Aprobando WMATIC para el contrato...");
    const txApprove = await wmatic.approve(arbContract.address, ethers.constants.MaxUint256, GAS_OPT);
    await txApprove.wait();
    console.log("✅ WMATIC aprobado.");

    console.log("\n🔍 Buscando Ineficiencia WMATIC <-> GHST...");
    const sushi = new ethers.Contract(SUSHI_ROUTER, routerAbi, provider);
    const ape = new ethers.Contract(APE_ROUTER, routerAbi, provider);
    const dfyn = new ethers.Contract(DFYN_ROUTER, routerAbi, provider);

    const amountIn = ethers.utils.parseEther("10.0");
    
    try {
        const outSushi = await sushi.getAmountsOut(amountIn, [WMATIC_ADDR, GHST_ADDR]);
        console.log(`🔹 SushiSwap te da: ${ethers.utils.formatEther(outSushi[1])} GHST`);
        
        const outApe = await ape.getAmountsOut(outSushi[1], [GHST_ADDR, WMATIC_ADDR]);
        console.log(`🔹 ApeSwap te devuelve: ${ethers.utils.formatEther(outApe[1])} WMATIC`);
        
        const outDfyn = await dfyn.getAmountsOut(outSushi[1], [GHST_ADDR, WMATIC_ADDR]);
        console.log(`🔹 DFyn te devuelve: ${ethers.utils.formatEther(outDfyn[1])} WMATIC`);

        let bestRouter = null;
        let bestOut = amountIn;
        let routerName = "";

        if (outApe[1].gt(bestOut)) { bestOut = outApe[1]; bestRouter = APE_ROUTER; routerName = "ApeSwap"; }
        if (outDfyn[1].gt(bestOut)) { bestOut = outDfyn[1]; bestRouter = DFYN_ROUTER; routerName = "DFyn"; }

        if (bestRouter) {
            const expectedProfit = bestOut.sub(amountIn);
            console.log(`\n🔥 RENTABLE! Ganancia bruta estimada: ${ethers.utils.formatEther(expectedProfit)} WMATIC enviando a ${routerName}`);
            
            console.log(`🚀 EJECUTANDO ARBITRAJE ATÓMICO EN LA RED...`);
            const minProfit = ethers.utils.parseEther("0.001");
            const FRESH_GAS_OPT = await getGasOpts();
            
            const txArb = await arbContract.executeArb(
                SUSHI_ROUTER, bestRouter,
                WMATIC_ADDR, GHST_ADDR,
                amountIn, minProfit,
                { gasLimit: 800000, ...FRESH_GAS_OPT }
            );
            console.log(`⏳ Transacción enviada. Hash: ${txArb.hash}`);
            await logRaw("Execute_Arb", `Sushi -> ${routerName}`, txArb.hash);
            
            const receipt = await txArb.wait();
            console.log(`🎉 ¡ARBITRAJE EXITOSO! Confirmado en bloque ${receipt.blockNumber}`);
        } else {
            console.log("\n⚠️ No hay rentabilidad en este momento exacto. (Los pools de salida te dan menos de 10 WMATIC).");
        }

    } catch (e) {
        console.log("❌ Error en simulación/ejecución:", e.message);
        await logRaw("Error", "Arb Execution", e.message);
    }
}

main().then(() => {
    console.log("\n" + "=".repeat(50));
    console.log("--- BLACK BOX / RAW LOGS ---");
    console.log("=".repeat(50));
    console.log(JSON.stringify(raw_logs, null, 2));
});
