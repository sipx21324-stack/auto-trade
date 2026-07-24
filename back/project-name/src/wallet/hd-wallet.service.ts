import { Injectable, Logger } from '@nestjs/common';
import { mnemonicToSeedSync, generateMnemonic } from '@scure/bip39';
import { wordlist as english } from '@scure/bip39/wordlists/english';
import { HDKey } from '@scure/bip32';
import * as secp256k1 from '@noble/secp256k1';
import { keccak_256 } from '@noble/hashes/sha3';
import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils';
import type { DepositNetwork } from './networks';

/** BIP44 coin types */
export const TRON_COIN_TYPE = 195;
export const EVM_COIN_TYPE = 60;

export const TRON_DERIVATION_BASE = `m/44'/${TRON_COIN_TYPE}'/0'/0`;
export const EVM_DERIVATION_BASE = `m/44'/${EVM_COIN_TYPE}'/0'/0`;

const TRON_ADDRESS_PREFIX = 0x41;

const BASE58_ALPHABET =
  '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

export interface DerivedAddress {
  index: number;
  address: string;
  /** Raw hex private key (32 bytes). NEVER persisted. */
  privateKey: string;
}

function base58Encode(buffer: Uint8Array): string {
  let zeros = 0;
  while (zeros < buffer.length && buffer[zeros] === 0) zeros++;

  const digits: number[] = [];
  for (let i = zeros; i < buffer.length; i++) {
    let carry = buffer[i];
    for (let j = 0; j < digits.length; j++) {
      carry += digits[j] << 8;
      digits[j] = carry % 58;
      carry = (carry - digits[j]) / 58;
    }
    while (carry > 0) {
      digits.push(carry % 58);
      carry = (carry - (carry % 58)) / 58;
    }
  }

  let result = BASE58_ALPHABET[0].repeat(zeros);
  for (let i = digits.length - 1; i >= 0; i--) {
    result += BASE58_ALPHABET[digits[i]];
  }
  return result;
}

/** secp256k1 pubkey → last 20 bytes of keccak256 (EVM / TRON payload). */
function pubKeyToAddressBytes(privateKeyHex: string): Uint8Array {
  const priv = hexToBytes(privateKeyHex);
  const pub = secp256k1.getPublicKey(priv, false); // uncompressed 0x04||X||Y
  const hash = keccak_256(pub.slice(1));
  return hash.slice(12, 32);
}

export function privateKeyToTronAddress(privateKeyHex: string): string {
  const addrBytes = pubKeyToAddressBytes(privateKeyHex);
  const payload = new Uint8Array([TRON_ADDRESS_PREFIX, ...addrBytes]);
  const checksum = sha256(sha256(payload)).slice(0, 4);
  const full = new Uint8Array([...payload, ...checksum]);
  return base58Encode(full);
}

export function privateKeyToEvmAddress(privateKeyHex: string): string {
  const addrBytes = pubKeyToAddressBytes(privateKeyHex);
  return ('0x' + bytesToHex(addrBytes)).toLowerCase();
}

@Injectable()
export class HdWalletService {
  private readonly logger = new Logger(HdWalletService.name);

  /** Derive a deposit address for the given network + BIP44 index. */
  deriveForNetwork(
    mnemonic: string,
    network: DepositNetwork,
    index: number,
  ): DerivedAddress {
    const seed = mnemonicToSeedSync(mnemonic.trim());
    const hd = HDKey.fromMasterSeed(seed);
    const base =
      network === 'trc20' ? TRON_DERIVATION_BASE : EVM_DERIVATION_BASE;
    const child = hd.derive(`${base}/${index}`);
    if (!child.privateKey) {
      throw new Error(`Failed to derive private key at index ${index}`);
    }
    const privateKey = bytesToHex(child.privateKey);
    const address =
      network === 'trc20'
        ? privateKeyToTronAddress(privateKey)
        : privateKeyToEvmAddress(privateKey);
    return { index, privateKey, address };
  }

  /** @deprecated Prefer deriveForNetwork('trc20', …) */
  deriveFromMnemonic(mnemonic: string, index: number): DerivedAddress {
    return this.deriveForNetwork(mnemonic, 'trc20', index);
  }

  generateMnemonic(): string {
    return generateMnemonic(english, 256);
  }
}
