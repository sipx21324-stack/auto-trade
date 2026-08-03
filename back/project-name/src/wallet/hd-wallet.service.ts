import { Injectable, Logger } from '@nestjs/common';
import { mnemonicToSeedSync, generateMnemonic } from '@scure/bip39';
import { wordlist as english } from '@scure/bip39/wordlists/english';
import { HDKey } from '@scure/bip32';
import * as secp256k1 from '@noble/secp256k1';
import { keccak_256 } from '@noble/hashes/sha3';
import { sha256 } from '@noble/hashes/sha256';
import { sha512 } from '@noble/hashes/sha512';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils';
import { derivePath } from 'ed25519-hd-key';
import * as ed25519 from '@noble/ed25519';
import type { DepositNetwork } from './networks';

/** BIP44 coin types */
export const TRON_COIN_TYPE = 195;
export const EVM_COIN_TYPE = 60;
export const SOLANA_COIN_TYPE = 501;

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
  private edReady = false;

  private ensureEd() {
    if (this.edReady) return;
    // Wire sync SHA-512 for @noble/ed25519 sync API
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (ed25519.hashes as any).sha512 = (msg: Uint8Array) => sha512(msg);
    this.edReady = true;
  }

  /** Derive a deposit address for the given network + BIP44 index. */
  deriveForNetwork(
    mnemonic: string,
    network: DepositNetwork,
    index: number,
  ): DerivedAddress {
    if (network === 'solana') {
      return this.deriveSolana(mnemonic, index);
    }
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

  /** Solana: m/44'/501'/{index}'/0' (Phantom-compatible account path). */
  private deriveSolana(mnemonic: string, index: number): DerivedAddress {
    this.ensureEd();
    const seed = mnemonicToSeedSync(mnemonic.trim());
    const seedHex = bytesToHex(seed);
    const path = `m/44'/${SOLANA_COIN_TYPE}'/${index}'/0'`;
    const derived = derivePath(path, seedHex);
    // ed25519-hd-key may return Buffer / Uint8Array / number[] — normalize to 32 bytes
    const keyBytes = Uint8Array.from(derived.key as ArrayLike<number>).slice(
      0,
      32,
    );
    if (keyBytes.length !== 32) {
      throw new Error(
        `Solana derive produced ${keyBytes.length}-byte key (want 32)`,
      );
    }
    const pub = ed25519.getPublicKey(keyBytes);
    const publicKey =
      pub instanceof Uint8Array ? pub : Uint8Array.from(pub as ArrayLike<number>);
    if (publicKey.length !== 32) {
      throw new Error(
        `Solana pubkey length ${publicKey.length} (want 32)`,
      );
    }
    const address = base58Encode(publicKey);
    // Valid Solana addresses are typically 32–44 base58 chars
    if (address.length < 32 || address.length > 48) {
      throw new Error(
        `Solana address length ${address.length} looks invalid: ${address.slice(0, 24)}…`,
      );
    }
    const privateKey = bytesToHex(keyBytes);
    this.logger.debug(`Derived Solana index=${index} ${address.slice(0, 8)}…`);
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
