# NoteEditor M1 実装・検証記録

検証日：2026-12-03。対象：C:/Users/sider/Dev/NoteEditor。
判定：**M1の機能実装・自動受入検証完了。M2以降は未着手。**

## 実装範囲と判断

中央Canvas、上部トランスポート、左ツール、右プロパティ／一覧／タイミング表の単一ページ。
色はcanvas #121212、背景 #181818、操作面 #202020、罫線 #414141、補助文字 #9b9b9b、本文 #e5e5e5。
システムの日本語UIフォント、標準字間、等幅数字を使い、影・装飾色・常設検証パネルは置かない。
1920×1080の実出力を確認し、空になっていた速度選択表示と、小節／拍のラベルを修正した。

形式・時刻・Swap配置・検証はM0 coreを使用。描画はtickベースの編集ビューで、落下プレビューは実装しない。
移動・反転・貼り付けは表示物理スロットを基準に、coreの交換前配置から論理レーンIDへ戻す。
Swapは2クリックで一括追加し、削除・移動・コピーはペア単位。Holdはドラッグで始終端を決める。
全データ編集を検証付きコマンドとし、エラー時は譜面・履歴を変更しない。Undoは最新128操作。
履歴は変更していないノーツ等を共有し、長時間の編集で譜面全体の重複コピーが蓄積するのを抑える。

coreに追加したallowEmptyNotesは編集下書きのみに使う。既定のロード・コンパイル・書き出し検証は厳密のまま。
ルート／ノーツ等の未知フィールドは拒否し、extensions内を保持する方針はユーザー確認済み。
ランプ行は終了Tick・easingを示して読み取り専用とし、UndoとJSON往復でも元データを保持する。
旧JSON／MCZはM0の取り込みを経由し、変換通知を表示する。未対応要素を黙って削除しない。

音声はAudioBufferSourceNodeとAudioContext時計を使用。位置は開始位置・開始時刻・速度から算出する。
再生追従・シーク・25〜100%変更時も同じ時計を使う。拍音とノーツ始点通過音は同じ音源開始アンカーへ予約する。
音声オフセットはcoreのaudioTimeForTick / tickForAudioTimeを使い、ms値を再解釈しない。
拍音は120ms相当の先読み窓で生成し、極端なBPM等に対して発音数を制限する。譜面データは変更しない。

IndexedDBには譜面・表示位置・ファイル名・dirty・音声Blobを保存。書き込みを直列化し、最新書き込み完了時だけ「自動保存済み」と表示する。
未保存作業の復旧／破棄を起動時に確認。最大10件の時刻付き作業バックアップを保持する。
保存失敗は表示し、JSON書き出しを使用できる。未知バージョンの既存自動保存は上書きしない。

## 検証結果

| 確認 | 結果 |
| --- | --- |
| npm test | 46 / 46成功。M0の37件＋M1の9件 |
| npm run test:legacy | 22 / 22成功 |
| npm run test:browser | 12 / 12テスト記録成功（Chromeの親1＋10シナリオ、Zenの1シナリオ） |
| Svelte／TypeScript | 0 errors / 0 warnings |
| Vite production build | 成功。JS約214KB／gzip約73KB、CSS約9KB |
| 合成v2譜面 | 開く→Tap配置→移動→削除→Undo/Redo→実JSONダウンロード→開き直し成功 |
| Hold／Swap | ドラッグ、2クリック、ペアコピー／貼付／削除、終端移動を確認 |
| 選択・修正 | クリック／Ctrl追加選択、プロパティ、1 tick移動、反転を確認。矩形選択と消去ストロークも実装 |
| BPM／Scroll | 追加・変更・削除をcore検証へ接続。BPMのUndo、競合拒否、ランプ読み取り専用と往復保全を確認 |
| 保存・復旧 | IndexedDB保存→リロード→復旧提示→復旧→書き出し成功。Zenでは音声も復旧 |
| 再生 | Chrome／Zen実ブラウザで再生追従、一時停止、速度変更を自動操作で確認。Chromeでルーラーシーク、25／50／75／100%と再開、Undo/Redoを確認 |
| ティック音 | AudioContext APIを観測し、発音予約が音源開始アンカーとcore変換時刻に一致することを確認 |
| 12同梱譜面 | 全件で開く→有効なBPM追加→Undo→ノーツを1 tick編集→保存→再度開く→内容一致を確認 |
| v1時刻回帰 | Unityの既存ゴールデン：12譜面・9,591ノーツのID／時刻／視覚時間がバイナリ一致 |
| legacy保全 | 元58ファイルのSHA-256が一致 |
| Unity保全 | 作業前の保護対象405ファイルのSHA-256が一致。Editor操作・保存データの読み書きなし |
| ブラウザ例外 | ChromeのRuntime例外を監視し、新規例外0を確認 |

Zen Browser 1.24.3bのpreservesPitchをM1で1回確認したが、headlessではMedia.play()が2.5秒以内に解決せず、保持有効と判断しなかった。速度連動ピッチの既定を維持した。

検証はインストール済みChrome／Zenの実ブラウザを一時プロファイルで自動操作したもの。
人による聴感、音響出力遅延、通常ウィンドウのZenでのピッチ保持、Firefoxの動作は未検証。
ブラウザのストレージ削除・容量制限・OS異常終了まで無損失を保証するものではなく、JSONを正本として保管する。
Svelteプラグインの「設定省略、既定値を使用」通知はあるが、型検証の警告ではない。

## M1の変更・追加ファイル

| ファイル | 内容 |
| --- | --- |
| src/App.svelte | ファイル操作、編集UI、トランスポート、プロパティ、タイミング表、復旧・エラーダイアログ、ショートカット |
| src/ui/EditorCanvas.svelte | 6レール、波形、拍／小節／スナップ線、ノーツ、選択・ドラッグ・消去・シーク・ズーム |
| src/editor.css | 無彩色の道具としてのレイアウト、状態、レスポンシブ配置 |
| src/main.ts | 共通CSS読み込み |
| src/editor/document.ts | 検証付き編集コマンド、履歴、物理スロットに基づく操作、クリップボード |
| src/editor/geometry.ts | coreの座標投影を使うCanvas配置・ピッキング |
| src/audio/player.ts | 音声クロック、再生・停止・シーク・速度、波形、予約ティック音 |
| src/storage/autosave.ts | IndexedDB保存・復旧・バックアップ・音声保持 |
| src/core/validation.ts | 編集下書き用の空ノーツ許可オプションのみ追加 |
| tsconfig.core.json | 純粋な編集モデル／幾何関数もDOMなしで型検証 |
| tests/editor.test.cjs | 編集モデルの9テスト |
| tests/editor-browser.test.mjs | Chromeでの実UI操作・ダウンロード・復旧・12譜面・音声予約検証 |
| tests/zen-browser.test.mjs | Zenの編集・Undo・書き出し・AudioContext再生・音声復旧 |
| scripts/browser-session.mjs | 一時プロファイル、静的配信、CDP／BiDi操作・終了処理 |
| public/examples/m1-ramp.json | 4ノーツ種とランプ、未知extensionsを持つ独立合成データ |
| package.json | 再実行できるtest:browserを追加。依存パッケージ追加なし |
| AGENTS.md | M1範囲と後続フェーズの境界を記載 |
| README.md | 操作・保存・検証手順 |
| docs/m1-verification.md | 本記録 |

M1開始時点とのハッシュ比較で既存ファイルの削除なし。legacy／Unityの変更なし。
Commit／Push／Reset／Clean、GitHub Pagesへの実公開は行っていない。

## 画面と次フェーズ

画面：.artifacts/m1/editor-1920.png（1920×1080、波形読み込み・再生確認後）。
実ダウンロードは.artifacts/m1/downloads-*へ保存し、合成譜面の内容一致まで確認した。
自動テストのブラウザプロファイルは一時領域で作成し、終了後に破棄した。

M2のランプ編集・範囲生成・速度曲線・落下プレビュー、
M3の常設検証・level等のメタ編集・パッケージ、
M4のキー再割り当て・履歴パネル・時間伸縮貼付は未実装。次の指示まで着手しない。

参考API：[IndexedDB](https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API/Using_IndexedDB)、[音声予約時刻](https://developer.mozilla.org/en-US/docs/Web/API/AudioScheduledSourceNode/start)。
