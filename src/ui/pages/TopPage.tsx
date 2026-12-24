import { usePageHeading } from '../parts/Page';

const COPIES = ['見積', '納品書', '請求書'];

export function TopPage() {
  const heading = usePageHeading('入口');
  return (
    <>
      <div className="hero">
        <div>
          <h1 ref={heading} tabIndex={-1}>
            <span className="nb">見積から請求まで、</span>
            <br />
            <span className="nb">入力は一度だけ</span>
          </h1>
          <p className="lead">
            見積の内容を、納品書・請求書に引き継ぎます。請求もれと入金待ちも、ひと目で分かります。
          </p>
          <a className="btn main wide" href="#/home">
            デモを試す
          </a>
        </div>
        <div className="copies" aria-hidden="true">
          {COPIES.map((title) => (
            <div className="copy" key={title}>
              <b>{title}</b>
              <p>
                <span>エアコン清掃</span>
                <span className="num">36,000</span>
              </p>
              <p>
                <span>出張費</span>
                <span className="num">3,500</span>
              </p>
              <p>
                <span>合計</span>
                <span className="num">43,450円</span>
              </p>
            </div>
          ))}
        </div>
      </div>
      <ol className="steps">
        <li>見積を作る</li>
        <li>予定を決める</li>
        <li>請求書を出す</li>
      </ol>
      <p className="fine">
        このデモに含まないもの:
        見積書の印刷、ログイン、複数人での共有、メール送信、会計ソフトとの連携
      </p>
      <p className="fine">
        入力した内容は、このブラウザの中だけに保存されます。外には送信しません。実在の人や会社の情報は入れないでください。
      </p>
    </>
  );
}
