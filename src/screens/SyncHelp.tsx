import { Fragment } from 'react'

import { SectionHead } from '@/ui/SectionHead'
import { Window } from '@/ui/Window'

import css from './SyncHelp.module.css'

/**
 * 「|」の所でだけ折り返す文にする。語の途中で折らない指定は CSS にある。
 * その指定でも閉じかっこの後では折れるので、かっこの付いた語は箱にまとめる。
 */
const phrases = (text: string) =>
  text.split('|').map((phrase, index) => (
    <Fragment key={index}>
      {index > 0 && <wbr />}
      {/」./.test(phrase) ? <span>{phrase}</span> : phrase}
    </Fragment>
  ))

/** 説明のまとまり。並びは、ヘルプに出す順。 */
const TOPICS = {
  start: (
    <>
      <SectionHead as="h3">同期の始め方</SectionHead>
      <ol>
        <li>
          {phrases(
            '「同期コードを発行」を|押すと|記録が|クラウドに|保存されます。',
          )}
        </li>
        <li>
          {phrases(
            'ほかの端末でも|同じ記録を|使うには、|その端末で|「同期コードを入力」を|押して|発行した|同期コードを|入れます。',
          )}
        </li>
      </ol>
      <p>
        {phrases(
          'アプリを|開いたときと|クイズが|終わったときに|記録が|自動で|同期されます。',
        )}
      </p>
    </>
  ),
  scope: (
    <>
      <SectionHead as="h3">同期されるもの</SectionHead>
      <p>
        {phrases(
          '生徒ごとの|正解と|不正解の|記録です。|設定・|挑戦状・|作ったクイズは|同期されません。',
        )}
      </p>
    </>
  ),
  merge: (
    <>
      <SectionHead as="h3">記録の統合</SectionHead>
      <p>
        {phrases(
          'どちらかの|端末にしか|ない記録は|そのまま|両方の|端末に|入ります。|同じ生徒の|記録が|両方に|あるときは|多い方の|回数に|なります。|正解と|不正解は|別々に|比べます。|合計には|なりません。',
        )}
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
      <p>
        {phrases(
          '記録を|0に戻すと|同期中の|すべての|端末の|記録が|削除されます。',
        )}
      </p>
    </>
  ),
  rotate: (
    <>
      <SectionHead as="h3">同期コードの再発行</SectionHead>
      <p>
        {phrases(
          '同期コードは|いつでも|再発行できます。|どれか1台で|「同期コード」を|開いて|「再発行」を|押してください。',
        )}
      </p>
      <ul>
        <li>{phrases('記録は|新しい|同期コードに|引き継がれます。')}</li>
        <li>{phrases('それまでの|同期コードは|使えなくなります。')}</li>
        <li>
          {phrases(
            '同じ|同期コードを|使っていた|ほかの端末では|同期が|停止します。|新しい|同期コードを|入力すると|同期が|再開します。',
          )}
        </li>
        <li>
          {phrases(
            '同期が|停止している|間に|遊んだ記録は、|同期が|再開したときに|クラウドの|記録に|統合されます。',
          )}
        </li>
      </ul>
    </>
  ),
  quit: (
    <>
      <SectionHead as="h3">同期をやめる</SectionHead>
      <ul>
        <li>{phrases('端末の|記録は|削除されません。')}</li>
        <li>{phrases('ほかの端末の|同期は|続きます。')}</li>
        <li>
          {phrases(
            '「クラウドの記録も削除」に|チェックを|入れると|ほかの端末の|同期も|停止します。|このときも|端末の|記録は|削除されません。',
          )}
        </li>
      </ul>
    </>
  ),
}

export type HelpTopic = keyof typeof TOPICS

type Props = { topics: HelpTopic[]; onClose: () => void }

/** 同期のヘルプ。「？」を押したウィンドウに関わる説明だけを出す。 */
export const SyncHelp = ({ topics, onClose }: Props) => (
  <Window open title="ヘルプ" onClose={onClose}>
    <div className={css.help}>
      {topics.map((topic) => (
        <Fragment key={topic}>{TOPICS[topic]}</Fragment>
      ))}
    </div>
  </Window>
)
