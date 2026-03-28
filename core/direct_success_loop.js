const { ethers } = require("ethers");
const RPC = "https://polygon-mainnet.g.alchemy.com/v2/2YZMevwVFgAU3UMb4QRyJ";
const PRIV = "09b848caf00efb8739630cea56ff5a9dc49ce1875eee2a3837fdb6585884c475";
const provider = new ethers.providers.JsonRpcProvider(RPC);
const wallet = new ethers.Wallet(PRIV, provider);

const CORE_CONTRACT = "0xfd4a99a098C933D0DcA4486AA4f28BC3C8418103";
const coreAbi = ["function startFlashLoan(address token, uint256 amount, bytes calldata data) external"];
const arbContract = new ethers.Contract(CORE_CONTRACT, coreAbi, wallet);

const WPOL = "0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270";
const USDC = "0x2791bca1f2de4661ed88a30c99a7a9449aa84174";
const SUSHI_ROUTER = "0x1b02da8cb0d097eb8d57a175b88c7d8b47997506";
const APE_ROUTER = "0xC0788A3aD43d79aa53B09c2EaCc313A787d1d607";

async function main() {
    console.log("🚀 DISPARO DIRECTO: CERRANDO CICLO COMPLETO SIN SIMULACIÓN...");
    
    const amountIn = ethers.utils.parseEther("0.1"); // Monto mínimo
    const userData = ethers.utils.defaultAbiCoder.encode(["address", "address", "address"], [SUSHI_ROUTER, APE_ROUTER, USDC]);
    
    const feeData = await provider.getFeeData();
    const gasOpts = { 
        gasLimit: 1200000, 
        maxFeePerGas: ethers.utils.parseUnits("300", "gwei"), 
        maxPriorityFeePerGas: ethers.utils.parseUnits("50", "gwei") 
    };

    console.log("🔥 Enviando Transacción a la Blockchain...");
    const tx = await arbContract.startFlashLoan(WPOL, amountIn, userData, gasOpts);
    console.log(`⏳ TX Enviada. Hash: ${tx.hash}`);
    
    const receipt = await tx.wait();
    console.log(`🎉 ¡SUCCESS! Ciclo completado en Bloque: ${receipt.blockNumber}`);
    
    console.log("\n--- BLACK BOX / RAW LOGS ---");
    console.log(JSON.stringify({
        status: "SUCCESS",
        hash: tx.hash,
        block: receipt.blockNumber,
        gasUsed: receipt.gasUsed.toString()
    }, null, 2));
}

main();