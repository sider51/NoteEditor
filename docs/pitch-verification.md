# M0 ピッチ保持・再生位置の技術検証

検証日：2026-12-03。結論：**M1は「速度と一緒にピッチが変わる」フォールバックで進める。**
AudioBufferSourceNode.playbackRateとAudioContextの時計を基準にする方針。M0では再生UI自体は実装しない。

HTMLAudioElement.preservesPitchはChromeで有効だったが、Zenで同じ測定を完走できず、聴感と実際の発音位置・譜面時計の対応を保証できていないため、ピッチ保持の全面採用とは判定しない。
独自タイムストレッチ／AudioWorklet／追加ライブラリの導入は行っていない。ピッチ保持のために未検証の時計補正を入れない。

## 方法

public/experiments/pitch/で48kHz・8秒・440Hzの合成WAVを生成。
HTMLAudioElement → MediaElementAudioSourceNode → AnalyserNode → Gain 0 → AudioContext.destinationで、
25 / 50 / 75 / 100%の周波数をゼロクロスから推定した。比較としてAudioBufferSourceNode.playbackRateも測定。
試料は正弦波のみで、音楽や打撃音の音質評価を代替しない。

シークは1.234 / 3.333 / 5.123秒に設定し、seeked時のcurrentTimeと待ち時間を記録。
これはAPI上の読戻し値であり、音響出力のシーク誤差・入力遅延・発音位置の精度ではない。
ブラウザは一時プロファイルのheadless。ユーザーの通常プロファイル・設定は変更しない。
自動測定は無音であり、人による聴感確認は未実施。

## 結果

| 環境 | 25% | 50% | 75% | 100% | 結果 |
| --- | ---: | ---: | ---: | ---: | --- |
| Chrome 158 / preservesPitch=true | 440.003 Hz | 440.003 Hz | 440.000 Hz | 440.000 Hz | 周波数保持を確認 |
| Chrome 158 / Web Audio playbackRate | 110.000 Hz | 220.000 Hz | 330.000 Hz | 440.000 Hz | フォールバックの想定どおり |
| Zen 1.24.3b | — | — | — | — | headless測定未完了 |
| Firefox | — | — | — | — | 実行ファイルを環境で確認できず未実施 |

ChromeのAudioContextは96kHz。3シークのAPI読戻し差はすべて0ms、seeked待ちは約0.3〜0.7ms。
この測定だけで譜面編集に必要な発音位置精度が保証されたとは判定しない。
Zenはページ表示・legacyの初期化・AudioContext runningまで確認できたが、HTMLAudioElement.play()が2.5秒以内に解決しなかった。
ブラウザ自体の非対応とは断定しない。自動再生条件・headless音声経路等が未切り分け。
通常のFirefoxはPATHとProgram Files / Program Files (x86)の既定パスで見つからなかった。Zenの結果で代用しない。

docs/pitch-measurements.jsonにChromeの測定値と各環境の状態を保存。
scripts/browser-probe.mjsが新旧ページ表示と測定を再実行し、未完走時は非ゼロで終了する。
既知の未検証環境を通常のcoreテスト／Pages公開ジョブの失敗条件にはしない。

## M1への条件と手動確認

- AudioContextの時刻を正本にし、速度変更・シークごとに音源の開始位置と開始時刻を管理する。
- currentTimeの読戻し値を根拠に、AudioContextと同じ時計だと仮定しない。
- 波形・譜面シークの同期は実音源で検証する。M0では音響遅延の補正値を推測しない。
- ピッチ保持を再検討する場合は、Chrome／Firefox／Zenの通常ウィンドウで検証ページを開き、50／75%で音楽・打撃音を聴き、元音高との一致と劣化を確認する。
- 既知の時刻のクリック音を含む音源で繰り返しシークし、発音位置と譜面カーソルの差を測る。API読戻しと区別する。

## 参照

- [MDN: preservesPitch](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/preservesPitch)
- [MDN: currentTime](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/currentTime)
- [MDN: AudioBufferSourceNode.playbackRate](https://developer.mozilla.org/en-US/docs/Web/API/AudioBufferSourceNode/playbackRate)
- [MDN: WebDriver BiDi接続](https://developer.mozilla.org/en-US/docs/Web/WebDriver/How_to/Create_BiDi_connection)
- [Firefox Remote Agent](https://firefox-source-docs.mozilla.org/remote/Security.html)
