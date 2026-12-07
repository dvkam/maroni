import {
  TZEL_ALLOWED_NETWORK,
  TZEL_DEFAULT_DAL_FEE_MUTEZ,
  TZEL_MAX_INPUT_NOTES,
  TZEL_MIN_PROTOCOL_FEE_MUTEZ,
} from "./constants";
import { type TzelCryptoBackend, bytesToHex, createSimulatedShadownetBackend } from "./crypto";
import { TzelValidationError } from "./errors";
import { TzelProverClient, assertShadownetOnly } from "./proverClient";
import {
  type TzelDiversifiedAddress,
  type TzelNote,
  type TzelOperationReceipt,
  type TzelProverProgress,
  type TzelSpendAuthorizationPayload,
  type TzelVaultSnapshot,
  type TzelWotsSignature,
  type TzelWotsState,
} from "./types";
import { WotsLeafLock } from "./wotsLock";

export type TzelVaultControllerOptions = {
  network?: string;
  cryptoBackend?: TzelCryptoBackend;
  wotsLock?: WotsLeafLock;
  proverClient?: TzelProverClient;
};

const IDLE_PROGRESS: TzelProverProgress = {
  stage: "idle",
  percent: 0,
  message: "Ready on Shadownet.",
};

const createNonce = (): string => {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
};

export class TzelVaultController {
  private network: string;
  private readonly cryptoBackend: TzelCryptoBackend;
  private readonly wotsLock: WotsLeafLock;
  private readonly proverClient: TzelProverClient;

  private masterSeed: Uint8Array | null = null;
  private diversifiedAddresses: TzelDiversifiedAddress[] = [];
  private activeAddressIndex = 0;
  private notes: TzelNote[] = [];
  private wotsState: TzelWotsState | null = null;
  private proverProgress: TzelProverProgress = IDLE_PROGRESS;
  private recentOperations: TzelOperationReceipt[] = [];
  private activeAbortController: AbortController | null = null;
  private listeners = new Set<() => void>();
  private snapshot: TzelVaultSnapshot;

  constructor(options: TzelVaultControllerOptions = {}) {
    this.network = options.network ?? TZEL_ALLOWED_NETWORK;
    this.cryptoBackend = options.cryptoBackend ?? createSimulatedShadownetBackend();
    this.wotsLock = options.wotsLock ?? new WotsLeafLock();
    this.proverClient = options.proverClient ?? new TzelProverClient();
    this.snapshot = this.buildSnapshot();
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): TzelVaultSnapshot => this.snapshot;

  private emit(): void {
    this.snapshot = this.buildSnapshot();
    for (const listener of this.listeners) {
      listener();
    }
  }

  private buildSnapshot(): TzelVaultSnapshot {
    const activeAddress = this.diversifiedAddresses[this.activeAddressIndex] ?? null;
    const unspentNotes = this.notes.filter(note => !note.spent);
    const balanceMutez = unspentNotes.reduce((sum, note) => sum + note.amountMutez, 0n);

    return {
      initialized: this.masterSeed !== null && activeAddress !== null,
      network: this.network,
      cryptoMode: this.cryptoBackend.mode,
      proverUrl: this.proverClient.getProverUrl(),
      detectionServiceUrl: this.proverClient.getDetectionServiceUrl(),
      activeAddress,
      diversifiedAddresses: [...this.diversifiedAddresses],
      balanceMutez,
      unspentNoteCount: unspentNotes.length,
      wotsState: this.wotsState,
      proverProgress: this.proverProgress,
      recentOperations: [...this.recentOperations],
    };
  }

  setNetwork(networkName: string): void {
    this.network = networkName;
    this.emit();
  }

  setEndpoints(proverUrl: string, detectionServiceUrl: string): void {
    this.proverClient.setEndpoints(proverUrl, detectionServiceUrl);
    this.emit();
  }

  async initialize(
    existingSeed?: Uint8Array,
    options?: { restoredFromBackup?: boolean }
  ): Promise<TzelVaultSnapshot> {
    assertShadownetOnly(this.network);
    if (!this.masterSeed) {
      this.masterSeed = existingSeed
        ? new Uint8Array(existingSeed)
        : await this.cryptoBackend.generateMasterSeed();
    }
    if (this.diversifiedAddresses.length === 0) {
      const initialAddress = await this.cryptoBackend.deriveDiversifiedAddress(this.masterSeed, 0);
      this.diversifiedAddresses = [initialAddress];
      this.activeAddressIndex = 0;
    }
    const active = this.diversifiedAddresses[this.activeAddressIndex]!;
    if (options?.restoredFromBackup) {
      const hasLocalWal = await this.wotsLock.hasRecord(active.address);
      this.wotsState = hasLocalWal
        ? await this.wotsLock.getState(active.address)
        : await this.wotsLock.markBackupRestored(active.address);
    } else {
      this.wotsState = await this.wotsLock.ensureInitialized(active.address);
    }
    this.emit();
    return this.snapshot;
  }

  async rotateDiversifiedAddress(): Promise<TzelDiversifiedAddress> {
    assertShadownetOnly(this.network);
    if (!this.masterSeed) {
      await this.initialize();
    }
    const nextIndex = this.diversifiedAddresses.length;
    const derived = await this.cryptoBackend.deriveDiversifiedAddress(this.masterSeed!, nextIndex);
    this.diversifiedAddresses = [...this.diversifiedAddresses, derived];
    this.activeAddressIndex = nextIndex;
    this.wotsState = await this.wotsLock.getState(derived.address);
    this.emit();
    return derived;
  }

  async markBackupRestored(): Promise<TzelWotsState> {
    if (!this.snapshot.activeAddress) {
      await this.initialize();
    }
    const active = this.diversifiedAddresses[this.activeAddressIndex]!;
    this.wotsState = await this.wotsLock.markBackupRestored(active.address);
    this.emit();
    return this.wotsState;
  }

  async reconcileAfterRestore(observedMaxSpentIndex?: number): Promise<TzelWotsState> {
    assertShadownetOnly(this.network);
    if (!this.snapshot.activeAddress) {
      await this.initialize();
    }
    const active = this.diversifiedAddresses[this.activeAddressIndex]!;
    const maxSpent =
      observedMaxSpentIndex !== undefined
        ? observedMaxSpentIndex
        : await this.proverClient.fetchSpentLeafIndex(active.address, this.network);
    this.wotsState = await this.wotsLock.reconcileWithRollupState(active.address, maxSpent);
    this.emit();
    return this.wotsState;
  }

  async scanNotes(): Promise<number> {
    assertShadownetOnly(this.network);
    if (!this.masterSeed || !this.snapshot.activeAddress) {
      await this.initialize();
    }
    let added = 0;
    const knownCommitments = new Set(this.notes.map(note => note.commitment));
    for (const address of this.diversifiedAddresses) {
      const memos = await this.proverClient.fetchDetectedNotes(address.viewingTag, this.network);
      for (const memo of memos) {
        if (knownCommitments.has(memo.commitment)) {
          continue;
        }
        const memoWithIndex =
          memo.diversificationIndex === undefined
            ? { ...memo, diversificationIndex: address.diversificationIndex }
            : memo;
        const decrypted = await this.cryptoBackend.decryptMemo(this.masterSeed!, memoWithIndex);
        if (decrypted) {
          this.notes = [...this.notes, decrypted];
          knownCommitments.add(decrypted.commitment);
          added += 1;
        }
      }
    }
    if (added > 0) {
      this.emit();
    }
    return added;
  }

  cancelActiveProof(): void {
    if (this.activeAbortController) {
      this.activeAbortController.abort();
      this.activeAbortController = null;
    }
  }

  private selectNotesForSpend(requiredMutez: bigint): TzelNote[] {
    const unspent = this.notes
      .filter(note => !note.spent)
      .sort((a, b) => (b.amountMutez > a.amountMutez ? 1 : -1));
    const selected: TzelNote[] = [];
    let accumulated = 0n;
    for (const note of unspent) {
      if (selected.length >= TZEL_MAX_INPUT_NOTES) {
        break;
      }
      selected.push(note);
      accumulated += note.amountMutez;
      if (accumulated >= requiredMutez) {
        return selected;
      }
    }
    throw new TzelValidationError(
      `Insufficient shielded balance (need ${requiredMutez.toString()} mutez across at most ${TZEL_MAX_INPUT_NOTES} notes).`
    );
  }

  async shield(params: {
    amountMutez: bigint;
    protocolFeeMutez?: bigint;
    dalFeeMutez?: bigint;
  }): Promise<TzelOperationReceipt> {
    assertShadownetOnly(this.network);
    if (!this.masterSeed || !this.snapshot.activeAddress) {
      await this.initialize();
    }
    const active = this.diversifiedAddresses[this.activeAddressIndex]!;
    const protocolFeeMutez = params.protocolFeeMutez ?? TZEL_MIN_PROTOCOL_FEE_MUTEZ;
    const dalFeeMutez = params.dalFeeMutez ?? TZEL_DEFAULT_DAL_FEE_MUTEZ;
    const nonce = createNonce();

    const payload: TzelSpendAuthorizationPayload = {
      kind: "shield",
      network: this.network,
      recipient: active.address,
      amountMutez: params.amountMutez,
      protocolFeeMutez,
      dalFeeMutez,
      inputCommitments: [],
      nonce,
    };

    const controller = new AbortController();
    this.activeAbortController = controller;
    try {
      const result = await this.proverClient.submitDelegatedProof(
        { payload, wotsSignature: null },
        progress => {
          this.proverProgress = progress;
          this.emit();
        },
        controller.signal
      );

      const newNote: TzelNote = {
        commitment: `cm_${nonce}`,
        nullifier: `nf_${nonce}`,
        amountMutez: params.amountMutez,
        diversificationIndex: active.diversificationIndex,
        spent: false,
        createdAt: Date.now(),
      };
      this.notes = [...this.notes, newNote];

      const receipt: TzelOperationReceipt = {
        kind: "shield",
        operationHash: result.operationHash,
        jobId: result.jobId,
        amountMutez: params.amountMutez,
        protocolFeeMutez,
        dalFeeMutez,
        recipient: active.address,
        wotsLeafIndex: null,
        timestamp: Date.now(),
      };
      this.recentOperations = [receipt, ...this.recentOperations].slice(0, 10);
      this.proverProgress = {
        stage: "confirmed",
        percent: 100,
        kind: "shield",
        jobId: result.jobId,
        operationHash: result.operationHash,
        message: "Shield proof confirmed on Shadownet.",
      };
      this.emit();
      return receipt;
    } catch (error) {
      this.handleProofError("shield", error);
      throw error;
    } finally {
      this.activeAbortController = null;
    }
  }

  async privateSend(params: {
    recipient: string;
    amountMutez: bigint;
    protocolFeeMutez?: bigint;
    dalFeeMutez?: bigint;
  }): Promise<TzelOperationReceipt> {
    return this.executeSpend("transfer", params);
  }

  async unshield(params: {
    recipient: string;
    amountMutez: bigint;
    protocolFeeMutez?: bigint;
    dalFeeMutez?: bigint;
  }): Promise<TzelOperationReceipt> {
    return this.executeSpend("unshield", params);
  }

  private async executeSpend(
    kind: "transfer" | "unshield",
    params: {
      recipient: string;
      amountMutez: bigint;
      protocolFeeMutez?: bigint;
      dalFeeMutez?: bigint;
    }
  ): Promise<TzelOperationReceipt> {
    assertShadownetOnly(this.network);
    if (!this.masterSeed || !this.snapshot.activeAddress) {
      await this.initialize();
    }

    const active = this.diversifiedAddresses[this.activeAddressIndex]!;
    const protocolFeeMutez = params.protocolFeeMutez ?? TZEL_MIN_PROTOCOL_FEE_MUTEZ;
    const dalFeeMutez = params.dalFeeMutez ?? TZEL_DEFAULT_DAL_FEE_MUTEZ;
    const totalDebit = params.amountMutez + protocolFeeMutez + dalFeeMutez;
    const selectedNotes = this.selectNotesForSpend(totalDebit);
    const totalInput = selectedNotes.reduce((sum, note) => sum + note.amountMutez, 0n);
    const changeMutez = totalInput - totalDebit;
    const nonce = createNonce();

    const payload: TzelSpendAuthorizationPayload = {
      kind,
      network: this.network,
      recipient: params.recipient,
      amountMutez: params.amountMutez,
      protocolFeeMutez,
      dalFeeMutez,
      inputCommitments: selectedNotes.map(note => note.commitment),
      nonce,
    };

    this.proverProgress = {
      stage: "authorizing_wots",
      percent: 10,
      kind,
      message: "Locking monotonic WOTS+ leaf index and signing outputs locally...",
    };
    this.emit();

    const lease = await this.wotsLock.prepareNextIndex(active.address);
    const controller = new AbortController();
    this.activeAbortController = controller;
    let wotsSignature: TzelWotsSignature;

    try {
      wotsSignature = await this.cryptoBackend.signSpendAuthorization(
        this.masterSeed!,
        active,
        lease.index,
        payload
      );

      const result = await this.proverClient.submitDelegatedProof(
        { payload, wotsSignature },
        progress => {
          this.proverProgress = progress;
          this.emit();
        },
        controller.signal
      );

      this.wotsState = await this.wotsLock.commitLease(lease);

      const spentSet = new Set(selectedNotes.map(note => note.commitment));
      const updatedNotes = this.notes.map(note =>
        spentSet.has(note.commitment) ? { ...note, spent: true } : note
      );
      if (changeMutez > 0n) {
        updatedNotes.push({
          commitment: `cm_chg_${nonce}`,
          nullifier: `nf_chg_${nonce}`,
          amountMutez: changeMutez,
          diversificationIndex: active.diversificationIndex,
          spent: false,
          createdAt: Date.now(),
        });
      }
      this.notes = updatedNotes;

      const receipt: TzelOperationReceipt = {
        kind,
        operationHash: result.operationHash,
        jobId: result.jobId,
        amountMutez: params.amountMutez,
        protocolFeeMutez,
        dalFeeMutez,
        recipient: params.recipient,
        wotsLeafIndex: lease.index,
        timestamp: Date.now(),
      };
      this.recentOperations = [receipt, ...this.recentOperations].slice(0, 10);
      this.proverProgress = {
        stage: "confirmed",
        percent: 100,
        kind,
        jobId: result.jobId,
        operationHash: result.operationHash,
        message:
          kind === "transfer"
            ? "Private transfer proof confirmed on Shadownet."
            : "Unshield proof confirmed on Shadownet.",
      };

      // Automatically rotate to a fresh diversified address once 80% of 65,536 keys are consumed.
      if (this.wotsState.rotationRecommended) {
        await this.rotateDiversifiedAddress();
      } else {
        this.emit();
      }

      return receipt;
    } catch (error) {
      this.wotsState = await this.wotsLock.abortLease(lease);
      this.handleProofError(kind, error);
      throw error;
    } finally {
      this.activeAbortController = null;
    }
  }

  private handleProofError(kind: "shield" | "transfer" | "unshield", error: unknown): void {
    if (error instanceof DOMException && error.name === "AbortError") {
      this.proverProgress = {
        stage: "cancelled",
        percent: 0,
        kind,
        message: "Delegated proof request cancelled.",
      };
    } else {
      const message = error instanceof Error ? error.message : String(error);
      this.proverProgress = {
        stage: "failed",
        percent: 0,
        kind,
        message,
        error: message,
      };
    }
    this.emit();
  }

  lock(): void {
    this.cancelActiveProof();
    if (this.masterSeed) {
      this.masterSeed.fill(0);
      this.masterSeed = null;
    }
    this.diversifiedAddresses = [];
    this.activeAddressIndex = 0;
    this.notes = [];
    this.wotsState = null;
    this.emit();
  }

  dispose(): void {
    this.cancelActiveProof();
    if (this.masterSeed) {
      this.masterSeed.fill(0);
      this.masterSeed = null;
    }
    this.listeners.clear();
  }
}
