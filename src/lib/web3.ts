import { ethers } from 'ethers';
import {
  HYPEREVM_CONFIG,
  HYPEREVM_USDC_ADDRESS,
  HYPEREVM_USDC_DECIMALS,
} from '../data/contracts';

const ERC20_ABI = [
  'function transfer(address to, uint256 value) returns (bool)',
  'function balanceOf(address owner) view returns (uint256)',
];

export interface Eip1193Provider {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
}

export function getEthereumProvider(): Eip1193Provider {
  const eth = (window as Window & { ethereum?: Eip1193Provider }).ethereum;
  if (!eth) {
    throw new Error(
      'No Web3 browser wallet detected. Install MetaMask, Rabby, or Coinbase Wallet to continue.'
    );
  }
  return eth;
}

export async function switchToHyperEvm(): Promise<void> {
  const eth = getEthereumProvider();
  const currentHex = (await eth.request({ method: 'eth_chainId' })) as string;
  if (parseInt(currentHex, 16) === HYPEREVM_CONFIG.chainId) return;

  try {
    await eth.request({
      method: 'wallet_switchEthereumChain',
      params: [{ chainId: HYPEREVM_CONFIG.chainIdHex }],
    });
  } catch (err) {
    const e = err as {
      code?: number;
      message?: string;
      data?: { originalError?: { code?: number } };
    };
    const code = e?.code ?? e?.data?.originalError?.code;
    const msg = (e?.message || '').toLowerCase();
    const isUnaddedChain =
      code === 4902 ||
      msg.includes('unrecognized chain') ||
      msg.includes('not been added') ||
      msg.includes('unknown chain');
    if (!isUnaddedChain) {
      throw err;
    }
    await eth.request({
      method: 'wallet_addEthereumChain',
      params: [
        {
          chainId: HYPEREVM_CONFIG.chainIdHex,
          chainName: HYPEREVM_CONFIG.chainName,
          rpcUrls: [HYPEREVM_CONFIG.rpcUrl],
          nativeCurrency: HYPEREVM_CONFIG.nativeCurrency,
          blockExplorerUrls: [HYPEREVM_CONFIG.explorerUrl],
        },
      ],
    });
  }
}

export async function connectAndSignEvmWallet(): Promise<{
  address: string;
  signature: string;
  message: string;
  chainId: number;
}> {
  const eth = getEthereumProvider();
  const accounts = (await eth.request({
    method: 'eth_requestAccounts',
  })) as string[];
  if (!accounts || accounts.length === 0) {
    throw new Error('Wallet connection rejected.');
  }
  const address = ethers.getAddress(accounts[0]);
  const chainHex = (await eth.request({ method: 'eth_chainId' })) as string;
  const chainId = parseInt(chainHex, 16) || HYPEREVM_CONFIG.chainId;

  const message = [
    'Sign in to perax.trade',
    `Network: ${HYPEREVM_CONFIG.chainName} (Chain ID ${HYPEREVM_CONFIG.chainId})`,
    `Address: ${address}`,
    `Timestamp: ${new Date().toISOString()}`,
  ].join('\n');

  const signature = (await eth.request({
    method: 'personal_sign',
    params: [message, address],
  })) as string;

  return { address, signature, message, chainId };
}

export async function sendHyperEvmUsdcTransfer(
  toAddress: string,
  amountUsdc: number,
  expectedFromAddress?: string
): Promise<string> {
  if (!Number.isFinite(amountUsdc) || amountUsdc < 0.01) {
    throw new Error('Enter a valid USDC amount (minimum 0.01 USDC).');
  }
  await switchToHyperEvm();
  const eth = getEthereumProvider();
  const provider = new ethers.BrowserProvider(eth);
  const signer = await provider.getSigner();
  const signerAddress = await signer.getAddress();

  if (
    expectedFromAddress &&
    signerAddress.toLowerCase() !== expectedFromAddress.toLowerCase()
  ) {
    throw new Error(
      `Active wallet (${signerAddress.slice(0, 6)}…${signerAddress.slice(-4)}) does not match signed-in account (${expectedFromAddress.slice(0, 6)}…${expectedFromAddress.slice(-4)}). Switch account in your wallet and retry.`
    );
  }

  const normalizedAmount = Number(amountUsdc.toFixed(HYPEREVM_USDC_DECIMALS));
  const amountWei = ethers.parseUnits(
    normalizedAmount.toFixed(HYPEREVM_USDC_DECIMALS),
    HYPEREVM_USDC_DECIMALS
  );
  const usdc = new ethers.Contract(HYPEREVM_USDC_ADDRESS, ERC20_ABI, signer);

  const [onChainUsdcWei, hypeGasWei] = await Promise.all([
    usdc.balanceOf(signerAddress) as Promise<bigint>,
    provider.getBalance(signerAddress),
  ]);

  if (onChainUsdcWei < amountWei) {
    const formatted = Number(ethers.formatUnits(onChainUsdcWei, HYPEREVM_USDC_DECIMALS)).toFixed(2);
    throw new Error(
      `Insufficient HyperEVM USDC balance. Wallet holds ${formatted} USDC on Chain 999.`
    );
  }
  if (hypeGasWei === 0n) {
    throw new Error('Insufficient native HYPE for HyperEVM gas fees.');
  }

  const tx = await usdc.transfer(ethers.getAddress(toAddress.toLowerCase()), amountWei);
  await tx.wait(1);
  return tx.hash as string;
}
