const { ethers } = require("ethers");
const RPC = "https://polygon-mainnet.g.alchemy.com/v2/2YZMevwVFgAU3UMb4QRyJ";
const PRIV = "09b848caf00efb8739630cea56ff5a9dc49ce1875eee2a3837fdb6585884c475";
const provider = new ethers.providers.JsonRpcProvider(RPC);
const wallet = new ethers.Wallet(PRIV, provider);

const WPOL_ADDR = "0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270";
const TARGET = "0xfd4a99a098C933D0DcA4486AA4f28BC3C8418103";

async function main() {
    const wpol = new ethers.Contract(WPOL_ADDR, [
        "function deposit() payable",
        "function transfer(address,uint256) returns (bool)",
        "function balanceOf(address) view returns (uint256)"
    ], wallet);

    const feeData = await provider.getFeeData();
    const gasOpts = { 
        maxFeePerGas: ethers.utils.parseUnits("300", "gwei"), 
        maxPriorityFeePerGas: ethers.utils.parseUnits("50", "gwei") 
    };

    console.log("💰 Depositando 1.5 POL -> WPOL...");
    const tx1 = await wpol.deposit({ value: ethers.utils.parseEther("1.5"), ...gasOpts });
    await tx1.wait();
    
    console.log("📦 Enviando 1.5 WPOL al contrato...");
    const tx2 = await wpol.transfer(TARGET, ethers.utils.parseEther("1.5"), gasOpts);
    await tx2.wait();
    
    const bal = await wpol.balanceOf(TARGET);
    console.log("✅ Contrato fondeado. Saldo actual:", ethers.utils.formatEther(bal), "WPOL");
}

main();