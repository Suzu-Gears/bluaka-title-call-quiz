import { isSameJson } from './json'
import {
  joinRecords,
  mergeRecords,
  moveUnsent,
  type Records,
  type Sheet,
  type SheetId,
} from './records'

/**
 * 同期先の文書と、手元の記録の合わせ方。
 *
 *   取る → receive で合わせる → 同期先と違えば送る → acknowledge
 *
 * 自分の列を書くのは自分だけなので、同期先の自分の列は、前に送ったものと必ず
 * 同じになる。違うときは、端末が複製されたか、保存が巻き戻って、同じ列に
 * 2 通りの続きができている。そのままだと多い方しか残らないので、送っていない分を
 * 新しい列へ移す。
 */

/** 記録と、送ったものの控え。片方だけが巻き戻らないよう、まとめて保存する。 */
export interface Ledger {
  /** この端末の列の Id。 */
  device: SheetId
  records: Records
  /** 今の同期先に届いた、最後の自分の列。一度も届いていなければ無い。 */
  sent?: Sheet
  /**
   * 送り始めたが、返事をまだ受け取っていない自分の列。返事が無くても、後から
   * 届くことがあるので、届いたと分かるまで残す。
   */
  sending?: Sheet[]
}

/** 返事を待つ列を控える数。 */
const KEPT_SENDING = 4

export const ownSheet = ({ records, device }: Ledger): Sheet =>
  records.sheets[device] ?? {}

/** 同期先に届いていない回答があるか。 */
export const hasUnsent = (ledger: Ledger): boolean =>
  !isSameJson(ownSheet(ledger), ledger.sent ?? {})

/** 同期先の自分の列を見て、どこまで届いたかを確かめる。 */
const settle = <T extends Ledger>(
  ledger: T,
  stored: Sheet,
  newId: SheetId,
): T => {
  const { device, records, sent, sending = [] } = ledger
  if (sending.some((sheet) => isSameJson(sheet, stored))) {
    // 版が進んだので、ほかの送りかけは、もう届かない
    return { ...ledger, sent: stored, sending: [] }
  }
  if (!sent || isSameJson(sent, stored)) {
    return ledger
  }
  return {
    ...ledger,
    device: newId,
    records: moveUnsent(records, device, newId, sent),
    sent: undefined,
    sending: [],
  }
}

/**
 * 同期先の文書を合わせる。返した記録が remote と違えば、送る必要がある。
 *
 * remote は、まだ何も無ければ null。joining は、別々に使ってきた記録をつなぐ
 * 最初の 1 回だけ true にする。newId は、列を新しくするときの Id。
 */
export const receive = <T extends Ledger>(
  ledger: T,
  remote: Records | null,
  newId: SheetId,
  joining = false,
): T => {
  if (joining) {
    // 前の同期先に送ったものの控えは、新しい同期先では使えない
    return {
      ...ledger,
      records: remote ? joinRecords(remote, ledger.records) : ledger.records,
      sent: undefined,
      sending: [],
    }
  }
  if (!remote) {
    return ledger
  }
  const { epoch } = ledger.records
  if (remote.epoch > epoch) {
    // ほかの端末で「0 から」にした。前の回の列に書き続けない
    return {
      ...ledger,
      device: newId,
      records: remote,
      sent: undefined,
      sending: [],
    }
  }
  const settled =
    remote.epoch === epoch
      ? settle(ledger, remote.sheets[ledger.device] ?? {}, newId)
      : ledger
  return { ...settled, records: mergeRecords(settled.records, remote) }
}

/** 送る直前の控え。 */
export const beginSending = <T extends Ledger>(ledger: T): T => ({
  ...ledger,
  sending: [ownSheet(ledger), ...(ledger.sending ?? [])].slice(0, KEPT_SENDING),
})

/**
 * own が同期先に届いた。初めから同じで、送らずに済んだときも呼ぶ。
 * 通信の間に増えた回答は、まだ届いていない。
 */
export const acknowledge = <T extends Ledger>(ledger: T, own: Sheet): T => ({
  ...ledger,
  sent: own,
  sending: [],
})

/** すべての記録を捨てて 0 から始める。同期していれば、ほかの端末にも伝わる。 */
export const startOver = <T extends Ledger>(ledger: T, newId: SheetId): T => ({
  ...ledger,
  device: newId,
  records: { v: 2, epoch: ledger.records.epoch + 1, sheets: {} },
  sent: undefined,
  sending: [],
})
