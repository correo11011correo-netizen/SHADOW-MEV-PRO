const { ethers } = require("ethers");
const fs = require("fs");
const solc = require("solc");

const RPC = "https://polygon-mainnet.g.alchemy.com/v2/2YZMevwVFgAU3UMb4QRyJ";
const PRIV = "09b848caf00efb8739630cea56ff5a9dc49ce1875eee2a3837fdb6585884c475";
const provider = new ethers.providers.JsonRpcProvider(RPC);
const wallet = new ethers.Wallet(PRIV, provider);

const BALANCER_VAULT = "0xBA12222222228d8Ba445958a75a0704d566BF2C8";
const WMATIC = "0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270";
const USDC = "0x2791bca1f2de4661ed88a30c99a7a9449aa84174";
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
        IRouter(router1).swapExactTokensForTokens(amountIn, 0, path1, address(this), block.timestamp);

        // 2. Swap Router 2
        uint256 balanceB = IERC20(tokenB).balanceOf(address(this));
        IERC20(tokenB).approve(router2, balanceB);
        address[] memory path2 = new address[](2);
        path2[0] = tokenB; path2[1] = tokenA;
        IRouter(router2).swapExactTokensForTokens(balanceB, 0, path2, address(this), block.timestamp);

        // 3. Devolver préstamo (Usamos el balance total del contrato para evitar REVERT si hay pérdida)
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
    console.log("🚀 INICIANDO TEST REAL DE FLASH LOAN (TOLERANCIA A PÉRDIDA)");
    
    // 1. Compilar y Desplegar
    const input = { language: 'Solidity', sources: { 'Arb.sol': { content: sourceCode } }, settings: { outputSelection: { '*': { '*': ['*'] } } } };
    const output = JSON.parse(solc.compile(JSON.stringify(input)));
    const contractData = output.contracts['Arb.sol']['FlashTestLossTolerant'];
    const factory = new ethers.ContractFactory(contractData.abi, contractData.evm.bytecode.object, wallet);
    
    const feeData = await provider.getFeeData();
    const gasOpts = { maxFeePerGas: feeData.maxFeePerGas.mul(2), maxPriorityFeePerGas: ethers.utils.parseUnits("35", "gwei") };

    console.log("🛠️  Desplegando Contrato Tolerante...");
    const arb = await factory.deploy(gasOpts);
    await arb.deployed();
    console.log(`✅ Contrato listo en: ${arb.address}`);

    // 2. Fondeo preventivo de 1.5 WMATIC para cubrir la posible pérdida del test
    const wmatic = new ethers.Contract(WMATIC, ["function transfer(address,uint256) returns (bool)", "function balanceOf(address) view returns (uint256)"], wallet);
    console.log("💰 Enviando 1.5 WMATIC de reserva al contrato...");
    const txFund = await wmatic.transfer(arb.address, ethers.utils.parseEther("1.5"), gasOpts);
    await txFund.wait();
    console.log("✅ Reserva enviada.");

    // 3. Ejecutar Flash Loan
    const LOAN_AMOUNT = ethers.utils.parseEther("10"); // Pediremos 10 WMATIC
    const userData = ethers.utils.defaultAbiCoder.encode(["address", "address", "address"], [SUSHI_ROUTER, APE_ROUTER, USDC]);

    console.log(`\n🔥 DISPARANDO FLASH LOAN REAL: 10 WMATIC...`);
    const start = Date.now();
    try {
        const tx = await arb.startFlashLoan(WMATIC, LOAN_AMOUNT, userData, { gasLimit: 1200000, ...gasOpts });
        console.log(`⏳ Transacción enviada. Hash: ${tx.hash}`);
        const receipt = await tx.wait();
        const latency = Date.now() - start;
        
        console.log(`\n🎉 TRANSACCIÓN COMPLETADA CON ÉXITO`);
        console.log(`⏱️ Latencia Total (Confirmación): ${latency} ms`);
        console.log(`📦 Bloque: ${receipt.blockNumber}`);
        console.log(`⛽ Gas Usado: ${receipt.gasUsed.toString()}`);

        console.log("\n--- BLACK BOX / RAW TRANSACTION LOGS ---");
        console.log(JSON.stringify({
            status: "SUCCESS",
            hash: tx.hash,
            block: receipt.blockNumber,
            gasUsed: receipt.gasUsed.toString(),
            effectiveGasPrice: receipt.effectiveGasPrice.toString(),
            logs_count: receipt.logs.length
        }, null, 2));

    } catch (e) {
        console.log(`❌ Error crítico en ejecución: ${e.message}`);
    }
}

main();
