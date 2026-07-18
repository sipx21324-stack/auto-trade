import { Injectable, Logger } from '@nestjs/common';
import { mnemonicToSeedSync, generateMnemonic } from '@scure/bip39';
import { wordlist as english } from '@scure/bip39/wordlists/english';
import { HDKey } from '@scure/bip32';
import * as secp256k1 from '@noble/secp256k1';
import { keccak_256 } from '@noble/hashes/sha3';
import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils';

/**
 * TRON BIP44 coin type is 195. Every user deposit address is derived as
 * `m/44'/195'/0'/0/<index>` from a single Master Seed. Private keys are
 * re-derived on demand and never persisted.
 */
export const TRON_COIN_TYPE = 195;
export const TRON_DERIVATION_BASE = `m/44'/${TRON_COIN_TYPE}'/0'/0`;
const TRON_ADDRESS_PREFIX = 0x41;

const BASE58_ALPHABET =
  '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

export interface DerivedAddress {
  /** BIP44 index used in the derivation path. */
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

/**
 * Converts a 32-byte hex private key into a base58check TRON address.
 * address = base58check(0x41 || keccak256(pubkey[1:])[12:32])
 */
export function privateKeyToTronAddress(privateKeyHex: string): string {
  const priv = hexToBytes(privateKeyHex);
  const pub = secp256k1.getPublicKey(priv, false); // uncompressed: 0x04 + X + Y
  const hash = keccak_256(pub.slice(1)); // drop 0x04 prefix
  const addrBytes = hash.slice(12, 32); // last 20 bytes
  const payload = new Uint8Array([TRON_ADDRESS_PREFIX, ...addrBytes]);
  const checksum = sha256(sha256(payload)).slice(0, 4);
  const full = new Uint8Array([...payload, ...checksum]);
  return base58Encode(full);
}

@Injectable()
export class HdWalletService {
  private readonly logger = new Logger(HdWalletService.name);

  /**
   * Derives a TRON address from the Master Seed for the given BIP44 index.
   * The Master Seed must be a BIP39 mnemonic (e.g. from WALLET_MASTER_SEED).
   */
  deriveFromMnemonic(mnemonic: string, index: number): DerivedAddress {
    const seed = mnemonicToSeedSync(mnemonic.trim());
    const hd = HDKey.fromMasterSeed(seed);
    const child = hd.derive(`${TRON_DERIVATION_BASE}/${index}`);
    if (!child.privateKey) {
      throw new Error(`Failed to derive private key at index ${index}`);
    }
    const privateKey = bytesToHex(child.privateKey);
    return {
      index,
      privateKey,
      address: privateKeyToTronAddress(privateKey),
    };
  }

  /** Generates a fresh 24-word BIP39 mnemonic for first-time setup. */
  generateMnemonic(): string {
    return generateMnemonic(english, 256);
  }
}
