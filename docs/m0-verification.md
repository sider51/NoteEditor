# NoteEditor M0 検証記録

検証日：2026-12-03。対象：C:/Users/sider/Dev/NoteEditor。
判定：**M0の基盤実装・テスト完了。ピッチ保持は仕様で許可されたフォールバックを採用。M1未着手。**

## 検証結果

| 確認 | 結果 |
| --- | --- |
| 新coreのnode --test | 37 / 37成功（既存シナリオ移植22＋追加15） |
| legacyの元Nodeテスト | 22 / 22成功、内容変更なし |
| TypeScript / svelte-check | 成功、0 errors / 0 warnings |
| Vite production build | 成功。dist/legacy/を含む |
| legacyファイル保全 | 元58ファイルすべてSHA-256一致 |
| Unityゴールデン照合 | 同梱12譜面・9,591ノーツのID・時刻・終端時刻・視覚時間・視覚終端時間がバイナリ一致 |
| Unity保護対象の不変性 | 作業前後のAssets / Docs / Packages / ProjectSettings / AGENTSの405ファイルがSHA-256一致 |
| Chrome：新トップ／legacy（Pagesの/NoteEditor/配下） | 起動・legacy初期化を確認 |
| Zen：新トップ／legacy（同上） | 起動・legacy初期化を確認 |
| legacy現行エディタのChrome smoke | 作成・配置・編集・Swap/Flip・ダウンロード・再読込・波形・シーク・旧パッケージ書込モック成功 |
| legacy/old-editorのChrome smoke | 旧v1編集・再生・Undo/Redo・プレビュー・タイミング・Scramble成功 |
| ピッチ測定 | Chromeで25/50/75/100%の周波数保持を観測。Zenは再生開始待ちで未完走。Firefox・聴感・音響シーク精度は未検証 |
| 依存インストール | npm install成功、報告された脆弱性0件 |

ブラウザ測定とビルドは別の確認です。Zenの音声プローブは未完走のため非ゼロ終了しており、成功に数えません。
Svelte設定ファイル省略によるプラグインの「default configuration」通知は出ますが、型検証の警告ではありません。
Unityの既存未コミット差分は維持しています。本作業によるUnityファイル変更はありません。
Commit / Push / Reset / Clean、GitHub Pagesの実公開は行っていません。

## 追加・変更したファイル

| 対象 | 内容 |
| --- | --- |
| legacy/（58ファイル） | 従来のルート一式を移動。元パスとハッシュはlegacy-migration.jsonに全件記載 |
| .gitignore / AGENTS.md / README.md | 新構成の生成物除外、作業ルール、利用・検証手順 |
| package.json / package-lock.json | Svelte 5.60.0、Vite 8.4.1、TypeScript 6.0.3、JSZip 3.10.1、型検証とNode標準テスト |
| index.html / src/main.ts / src/App.svelte | 編集UIを含まないM0トップページ |
| vite.config.mts / tsconfig.json / tsconfig.core.json | Pagesのbase、Svelte、DOM非依存coreの分離検証 |
| .github/workflows/pages.yml | CIテスト、ビルド、GitHub Pages配布設定 |
| src/core/types.ts | 形式・ノーツ・Scroll・Issue・難易度の型 |
| src/core/json.ts | 重複キー・整数トークン検証 |
| src/core/format.ts | native読み書き・level読み取り・コンパイル |
| src/core/math.ts | tick⇔秒、解析的V積分、編集座標の純関数 |
| src/core/rules.ts | 6レーンSwapタイムライン・後続位置保持 |
| src/core/validation.ts | Unityと同じ意味検証、停止・スナップ警告 |
| src/core/legacy-rules.ts | 移植元の旧交換ルールを隔離 |
| src/core/legacy.ts | RICF / MC / MCZ取り込み |
| src/core/index.ts | 公開API |
| tests/helpers.cjs | 合成テストデータ共通定義 |
| tests/timing.test.cjs | 時刻・ランプ・BPM境界・停止・逆走 |
| tests/gimmicks.test.cjs | 旧ルール移植とnative Swap検証 |
| tests/chart-2d.test.cjs | 形式・検証・互換・JSON・警告 |
| tests/import.test.cjs | RICF / MC / MCZの取り込み・拒否 |
| scripts/copy-legacy.mjs / scripts/verify-legacy.mjs | 配布コピーと元58ファイルのハッシュ確認 |
| scripts/verify-unity.mjs | 開発環境でのUnity既存ゴールデン読み取り照合 |
| scripts/browser-probe.mjs | 一時ブラウザプロファイルによるPagesパスと音声測定 |
| public/experiments/pitch/index.html / probe.js | 最小の音声検証ページ |
| docs/core-contract.md | API、時間モデル、変換規則、既存テストとの対応 |
| docs/legacy-migration.json | 移動した全58ファイルの元パス・移動先・SHA-256 |
| docs/pitch-verification.md / pitch-measurements.json | 音声方式の結論と実測値・未検証事項 |
| docs/m0-verification.md | 本記録 |

## 残課題

- M1の編集UI・再生UI・波形・IndexedDBは未実装。本フェーズの範囲外。
- M1はAudioContext基準の速度連動ピッチで進める。保持方式の再検討には通常ブラウザでの聴感と音響シークの確認が必要。
- 実際のGitHub Actions実行とPages公開は未実施。公開時はSource設定を確認する。
- 廃止ノーツを含む旧譜面の取り込みは、削除・置換せず拒否する。旧編集はlegacyで継続可能。
