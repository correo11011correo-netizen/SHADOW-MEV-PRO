const { ethers } = require("ethers");
const fs = require("fs");
const solc = require("solc");

const RPC = "https://polygon-mainnet.g.alchemy.com/v2/2YZMevwVFgAU3UMb4QRyJ";
const PRIV = "09b848caf00efb8739630cea56ff5a9dc49ce1875eee2a3837fdb6585884c475";
const provider = new ethers.providers.JsonRpcProvider(RPC);
const wallet = new ethers.Wallet(PRIV, provider);

const BALANCER_VAULT = "0xBA12222222228d8Ba445958a75a0704d566BF2C8";
const WMATIC = "0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270";
const ROUTERS = {
    "SushiSwap": "0x1b02da8cb0d097eb8d57a175b88c7d8b47997506",
    "ApeSwap": "0xC0788A3aD43d79aa53B09c2EaCc313A787d1d607",
    "DFyn": "0xA102072A4C07F06EC3B4900FDC4C7B80b6c57429"
};
const TOKENS = {
    "USDC.e": "0x2791bca1f2de4661ed88a30c99a7a9449aa84174",
    "DAI": "0x8f3Cf7ad23Cd3CaDbD9735AFf958023239c6A063",
    "GHST": "0x385Eeac5cB85A38A9a07A70c73e0a3271CfB54A7"
};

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

contract StrictFlashArb is IFlashLoanRecipient {
    IVault public constant vault = IVault(${BALANCER_VAULT});
    address public owner;
    constructor() { owner = msg.sender; }

    function execute(address token, uint256 amount, bytes calldata data) external {
        require(msg.sender == owner);
        address[] memory tokens = new address[](1); tokens[0] = token;
        uint256[] memory amounts = new uint256[](1); amounts[0] = amount;
        vault.flashLoan(address(this), tokens, amounts, data);
    }

    function receiveFlashLoan(address[] memory tokens, uint256[] memory amounts, uint256[] memory feeAmounts, bytes memory userData) external override {
        require(msg.sender == address(vault));
        (address r1, address r2, address tB) = abi.decode(userData, (address, address, address));
        address tA = tokens[0];
        uint256 amountIn = amounts[0];

        IERC20(tA).approve(r1, amountIn);
        address[] memory p1 = new address[](2); p1[0] = tA; p1[1] = tB;
        uint[] memory o1 = IRouter(r1).swapExactTokensForTokens(amountIn, 0, p1, address(this), block.timestamp);

        uint256 balB = o1[1];
        IERC20(tB).approve(r2, balB);
        address[] memory p2 = new address[](2); p2[0] = tB; p2[1] = tA;
        uint[] memory o2 = IRouter(r2).swapExactTokensForTokens(balB, 0, p2, address(this), block.timestamp);

        uint256 totalRepay = amountIn + feeAmounts[0];
        require(o2[1] > totalRepay, "STRICT: NO PROFIT");

        IERC20(tA).transfer(address(vault), totalRepay);
        IERC20(tA).transfer(owner, IERC20(tA).balanceOf(address(this)));
    }
}
`;

async function main() {
    console.log("🛠️  Compilando y Desplegando Contrato ESTRICTO...");
    const input = { language: 'Solidity', sources: { 'Arb.sol': { content: sourceCode } }, settings: { outputSelection: { '*': { '*': ['*'] } } } };
    const output = JSON.parse(solc.compile(JSON.stringify(input)));
    const contractData = output.contracts['Arb.sol']['StrictFlashArb'];
    const factory = new ethers.ContractFactory(contractData.abi, contractData.evm.bytecode.object, wallet);
    
    const feeData = await provider.getFeeData();
    const gasOpts = { maxFeePerGas: feeData.maxFeePerGas.mul(2), maxPriorityFeePerGas: ethers.utils.parseUnits("40", "gwei") };
    
    const arb = await factory.deploy(gasOpts);
    await arb.deployed();
    console.log(`✅ Sniper Estricto listo en: ${arb.address}\n`);

    const routerAbi = ["function getAmountsOut(uint amountIn, address[] memory path) public view returns (uint[] memory amounts)"];
    
    console.log("🕵️  Iniciando escaneo infinito de spreads > 0...");
    
    while(true) {
        for (const [tName, tAddr] of Object.entries(TOKENS)) {
            const rKeys = Object.keys(ROUTERS);
            for (let i=0; i<rKeys.length; i++) {
                for (let j=0; j<rKeys.length; j++) {
                    if (i === j) continue;
                    const r1 = ROUTERS[rKeys[i]]; const r2 = ROUTERS[rKeys[j]];
                    const c1 = new ethers.Contract(r1, routerAbi, provider);
                    const c2 = new ethers.Contract(r2, routerAbi, provider);

                    try {
                        const amountIn = ethers.utils.parseEther("10"); // Testeamos con 10 WPOL de préstamo
                        const o1 = await c1.getAmountsOut(amountIn, [WMATIC, tAddr]);
                        const o2 = await c2.getAmountsOut(o1[1], [tAddr, WMATIC]);

                        const profit = o2[1].sub(amountIn);
                        if (profit.gt(0)) {
                            console.log(`\n🔥 OPORTUNIDAD REAL: ${tName} (${rKeys[i]} -> ${rKeys[j]}) | Profit: ${ethers.utils.formatEther(profit)} WPOL`);
                            const userData = ethers.utils.defaultAbiCoder.encode(["address", "address", "address"], [r1, r2, tAddr]);
                            
                            // DISPARO REAL
                            const tx = await arb.execute(WMATIC, amountIn, userData, { gasLimit: 1000000, ...gasOpts });
                            console.log(`🚀 Tx Enviada: ${tx.hash}`);
                            await tx.wait();
                            console.log(`🎉 GANANCIA CAPTURADA!`);
                        } else {
                            process.stdout.write("."); // Indicador de vida
                        }
                    } catch(e) {}
                }
            }
        }
        await new Promise(r => setTimeout(r, 100));
    }
}

main();
