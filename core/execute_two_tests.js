const { ethers } = require("ethers");
const fs = require("fs");
const solc = require("solc");

const RPC = "https://polygon-mainnet.g.alchemy.com/v2/2YZMevwVFgAU3UMb4QRyJ";
const PRIV = "09b848caf00efb8739630cea56ff5a9dc49ce1875eee2a3837fdb6585884c475";
const provider = new ethers.providers.JsonRpcProvider(RPC);
const wallet = new ethers.Wallet(PRIV, provider);

const BALANCER_VAULT = "0xBA12222222228d8Ba445958a75a0704d566BF2C8";
const WMATIC = "0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270";
const CRV = "0x172370d5Cd63279eFa6d502DAB29171933a610AF";
const AAVE = "0xD6DF932A45C0f255f85145f286eA0b292B21C90B";

const SUSHI_ROUTER = "0x1b02da8cb0d097eb8d57a175b88c7d8b47997506";
const APE_ROUTER = "0xC0788A3aD43d79aa53B09c2EaCc313A787d1d607";

const sourceCode = `
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

interface IFlashLoanRecipient {
    function receiveFlashLoan(address[] memory tokens, uint256[] memory amounts, uint256[] memory feeAmounts, bytes memory userData) external;
}
interface IVault {
    function flashLoan(address recipient, address[] memory tokens, uint256[] memory amounts, bytes memory userData) external;
}
interface IRouter {
    function swapExactTokensForTokens(uint amountIn, uint amountOutMin, address[] calldata path, address to, uint deadline) external returns (uint[] memory amounts);
}
interface IERC20 {
    function approve(address spender, uint256 amount) external returns (bool);
    function balanceOf(address account) external view returns (uint256);
    function transfer(address recipient, uint256 amount) external returns (bool);
}

contract FlashTestLossTolerant is IFlashLoanRecipient {
    IVault public constant vault = IVault(${BALANCER_VAULT});
    address public owner;

    constructor() { owner = msg.sender; }

    function startFlashLoan(address token, uint256 amount, bytes calldata data) external {
        require(msg.sender == owner);
        address[] memory tokens = new address[](1);
        tokens[0] = token;
        uint256[] memory amounts = new uint256[](1);
        amounts[0] = amount;
        vault.flashLoan(address(this), tokens, amounts, data);
    }

    function receiveFlashLoan(address[] memory tokens, uint256[] memory amounts, uint256[] memory feeAmounts, bytes memory userData) external override {
        require(msg.sender == address(vault));
        (address router1, address router2, address tokenB) = abi.decode(userData, (address, address, address));
        
        uint256 amountIn = amounts[0];
        address tokenA = tokens[0];

        // 1. Swap Router 1
        IERC20(tokenA).approve(router1, amountIn);
        address[] memory path1 = new address[](2);
        path1[0] = tokenA; path1[1] = tokenB;
        try IRouter(router1).swapExactTokensForTokens(amountIn, 0, path1, address(this), block.timestamp) {} catch {}

        // 2. Swap Router 2
        uint256 balanceB = IERC20(tokenB).balanceOf(address(this));
        if (balanceB > 0) {
            IERC20(tokenB).approve(router2, balanceB);
            address[] memory path2 = new address[](2);
            path2[0] = tokenB; path2[1] = tokenA;
            try IRouter(router2).swapExactTokensForTokens(balanceB, 0, path2, address(this), block.timestamp) {} catch {}
        }

        // 3. Devolver préstamo 
        uint256 totalToRepay = amountIn + feeAmounts[0];
        IERC20(tokenA).transfer(address(vault), totalToRepay);
        
        // 4. Devolver lo que sobre al dueño
        uint256 remaining = IERC20(tokenA).balanceOf(address(this));
        if (remaining > 0) {
            IERC20(tokenA).transfer(owner, remaining);
        }
    }
}
`;

async function main() {
    console.log("🚀 INICIANDO EJECUCIÓN DOBLE DE ARBITRAJE EN VIVO (TEST DE GASTO ACEPTADO)");
    
    // 1. Compilar y Desplegar
    const input = { language: 'Solidity', sources: { 'Arb.sol': { content: sourceCode } }, settings: { outputSelection: { '*': { '*': ['*'] } } } };
    const output = JSON.parse(solc.compile(JSON.stringify(input)));
    const contractData = output.contracts['Arb.sol']['FlashTestLossTolerant'];
    const factory = new ethers.ContractFactory(contractData.abi, contractData.evm.bytecode.object, wallet);
    
    const feeData = await provider.getFeeData();
    const gasOpts = { maxFeePerGas: feeData.maxFeePerGas.mul(2), maxPriorityFeePerGas: ethers.utils.parseUnits("35", "gwei") };

    console.log("🛠️  Desplegando Contrato de Ejecución Resiliente (No Revertirá si hay pérdida)...");
    const arb = await factory.deploy(gasOpts);
    await arb.deployed();
    console.log(`✅ Contrato listo en: ${arb.address}`);

    // 2. Fondeo preventivo de 1.5 WMATIC para cubrir el test de pérdida
    const wmatic = new ethers.Contract(WMATIC, ["function transfer(address,uint256) returns (bool)", "function balanceOf(address) view returns (uint256)"], wallet);
    console.log("💰 Fondeando contrato con 1.5 WPOL de reserva...");
    const txFund = await wmatic.transfer(arb.address, ethers.utils.parseEther("1.5"), gasOpts);
    await txFund.wait();
    console.log("✅ Fondeo completado.");

    // TEST 1: Oportunidad CRV (ApeV2 -> SushiV2) simulando la ruta detectada
    const LOAN_AMOUNT = ethers.utils.parseEther("10"); 
    const userData1 = ethers.utils.defaultAbiCoder.encode(["address", "address", "address"], [APE_ROUTER, SUSHI_ROUTER, CRV]);

    console.log(`\n🔥 DISPARANDO TEST 1: Ruta ApeV2 -> CRV -> SushiV2 | 10 WPOL`);
    const start1 = Date.now();
    try {
        const tx1 = await arb.startFlashLoan(WMATIC, LOAN_AMOUNT, userData1, { gasLimit: 1200000, ...gasOpts });
        console.log(`⏳ TX Enviada. Hash: ${tx1.hash}`);
        const receipt1 = await tx1.wait();
        console.log(`🎉 TEST 1 COMPLETADO EN ${Date.now() - start1} ms`);
        
        console.log("\n--- BLACK BOX / RAW LOGS (TEST 1) ---");
        console.log(JSON.stringify({ status: "SUCCESS", hash: tx1.hash, block: receipt1.blockNumber, gasUsed: receipt1.gasUsed.toString() }, null, 2));
    } catch (e) { console.log(`❌ Error: ${e.message}`); }

    // TEST 2: Oportunidad AAVE (ApeV2 -> SushiV2)
    const userData2 = ethers.utils.defaultAbiCoder.encode(["address", "address", "address"], [APE_ROUTER, SUSHI_ROUTER, AAVE]);
    console.log(`\n🔥 DISPARANDO TEST 2: Ruta ApeV2 -> AAVE -> SushiV2 | 10 WPOL`);
    const start2 = Date.now();
    try {
        const tx2 = await arb.startFlashLoan(WMATIC, LOAN_AMOUNT, userData2, { gasLimit: 1200000, ...gasOpts });
        console.log(`⏳ TX Enviada. Hash: ${tx2.hash}`);
        const receipt2 = await tx2.wait();
        console.log(`🎉 TEST 2 COMPLETADO EN ${Date.now() - start2} ms`);

        console.log("\n--- BLACK BOX / RAW LOGS (TEST 2) ---");
        console.log(JSON.stringify({ status: "SUCCESS", hash: tx2.hash, block: receipt2.blockNumber, gasUsed: receipt2.gasUsed.toString() }, null, 2));
    } catch (e) { console.log(`❌ Error: ${e.message}`); }
}

main();