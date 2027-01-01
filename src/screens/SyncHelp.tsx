import { SectionHead } from '@/ui/SectionHead'
import { Window } from '@/ui/Window'

import css from './SyncHelp.module.css'

type Props = { open: boolean; onClose: () => void }

/** 同期のヘルプ。同期まわりのどのウィンドウからも開ける。 */
export const SyncHelp = ({ open, onClose }: Props) => (
  <Window open={open} title="ヘルプ" onClose={onClose}>
    <div className={css.help}>
      <SectionHead as="h3">同期の始め方</SectionHead>
      <ol>
        <li>「同期コードを発行」を押すと記録がクラウドに保存されます。</li>
        <li>
          ほかの端末でも同じ記録を使うには、その端末で「同期コードを入力」を押して発行した同期コードを入れます。
        </li>
      </ol>
      <p>
        アプリを開いたときとクイズが終わったときに記録が自動で同期されます。
      </p>

      <SectionHead as="h3">同期されるもの</SectionHead>
      <p>
        生徒ごとの正解と不正解の記録です。設定・挑戦状・作ったクイズは同期されません。
      </p>

      <SectionHead as="h3">記録の統合</SectionHead>
      <p>
        どちらかの端末にしかない記録はそのまま両方の端末に入ります。同じ生徒の記録が両方にあるときは多い方の回数になります。正解と不正解は別々に比べます。合計にはなりません。
      </p>
      <table>
        <thead>
          <tr>
            <th scope="col">正解の例</th>
            <th scope="col">スマホ</th>
            <th scope="col">PC</th>
            <th scope="col">同期後</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">ヒナ</th>
            <td>2回</td>
            <td>なし</td>
            <td>2回</td>
          </tr>
          <tr>
            <th scope="row">ホシノ</th>
            <td>3回</td>
            <td>5回</td>
            <td>5回</td>
          </tr>
        </tbody>
      </table>
      <p>記録を0に戻すと同期中のすべての端末の記録が削除されます。</p>

      <SectionHead as="h3">同期コードの再発行</SectionHead>
      <p>
        同期コードはいつでも再発行できます。どれか1台で「同期コード」を開いて「再発行」を押してください。
      </p>
      <ul>
        <li>記録は新しい同期コードに引き継がれます。</li>
        <li>それまでの同期コードは使えなくなります。</li>
        <li>
          同じ同期コードを使っていたほかの端末では同期が停止します。新しい同期コードを入力すると同期が再開します。
        </li>
        <li>
          同期が停止している間に遊んだ記録は、同期が再開したときにクラウドの記録に統合されます。
        </li>
      </ul>

      <SectionHead as="h3">同期をやめる</SectionHead>
      <ul>
        <li>端末の記録は削除されません。</li>
        <li>ほかの端末の同期は続きます。</li>
        <li>
          「クラウドの記録も削除」にチェックを入れるとほかの端末の同期も停止します。このときも端末の記録は削除されません。
        </li>
      </ul>
    </div>
  </Window>
)
