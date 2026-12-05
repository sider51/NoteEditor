# NoteEditor 最終レビュー R1・検証

完了日：2026-12-04。対象：`C:/Users/sider/Dev/NoteEditor`。
判定：**6項目の実装・自動検証完了。画面レビュー可能。**

## 正本と変更境界

ユーザーの追加承認に基づき、Unity側の現行
`Assets/ReInverse/Runtime/PrototypeView.cs`（826行）を直接参照した。
PNG、VisualTheme、LuminousNote、JudgmentBurst、LaneContactLight、UiMotion、RailExchangeEffectも読み取り専用で確認した。
参照ファイルのSHA-256・行数、コピーしたPNGのSHA-256は [game-visual-reference.json](game-visual-reference.json) に保存した。

Unityの429ファイル、legacyの58ファイルは作業前とSHA-256一致。
BPM・秒・V積分、交換の論理規則、形式v2ルート、音声プレイヤー、保存モジュール、依存ロックは変更していない。
Canvas 2Dで描画を移植しており、URPの最終出力との画素一致を主張するものではない。Unity Editor／Playerの操作は実施していない。

## 1. 本番のノーツデザイン

Tap／Trace／Swap／long_tailの元PNGを無加工コピーし、編集・落下で共通のNoteRendererを使用した。
Hold始点はTap、終点はlong_tail。Traceは実画像のグレー、Swapは赤と白を維持する。

- 本番のノーツ幅：Spacing × 0.75。Glow幅1.34、最大高さ2.55、同一論理レーンの間隔による制限を使用。
- Tail幅：Spacing × 0.535。Glow幅1.20、高さ2.7。
- Hold胴体：Spacing × 0.42、非保持0.62／保持0.88をシェーダーの内部強度0.24・境界0.92へ適用。
- 編集ビューでは幅を最大104pxへ拡大し、従来の8pxバーより厚く表示する。
- Swapの編集補助として、実画像の上に薄い斜線ハッチ、大きな方向矢印、ペア間の半透明帯を残す。落下側にハッチは重ねない。

発光用32×32のcubic radialテクスチャ、レールのGaussian形状をCanvasへ移植。
画像・生成キャッシュ・RAF・ResizeObserverは表示側で所有し、破棄時に解放する。

## 2. 小節線オフセット

保存先：`extensions.noteEditor.gridOffsetTicks`（整数Tick、未設定は0）。
メタ編集「グリッド位置」で変更し、Undo／保存／再読み込み可能。
小節・拍・細分線、ペンのスナップ、編集用off-grid警告を同じ基準に揃えた。
BPM、ノーツ時刻、V、音声オフセットは変えない。既存のextensionsの他フィールドは保つ。

**ユーザー承認済み：旧metadata.grid_offsetは拍単位なので、×960でTickへ換算する。**
旧JSONとMCZの元MCにある値を同じ変換へ通す。旧metadata原値はlegacyImport内にも残す。
既存のnoteEditor領域がオブジェクト以外の場合は、黙って上書きせず理由を表示する。

## 3. サイズ・ゴースト

ペンがグリッド上にある間、スナップしたTick・物理スロットへ半透明の実画像を描く。
移動だけではChart・履歴を変更しない。
Holdはドラッグ中に実際の始点・胴体・終点で範囲を示す。
大きくした表示に合わせてノーツのヒット領域も調整した。

## 4. 落下プレビュー

位置計算は既存のcreateFallingPreviewとV積分のまま。
表示レールは6本で、ノーツ中心をレールへ置く。判定マーカーは固定物理スロットに置く。
交換時の表示だけをPrototypeViewの0.30秒・`t²(6−8t+3t²)`で補間し、屈曲と中断時の連続性も扱う。
論理スロット・同tickの固定判定位置はcoreに従い、表示途中の座標を論理計算へ返さない。

- 最大1.08秒のイントロ、中央からのstagger、Soft／Settle、レール／マーカー／キーの出現窓を現行コードから使用。
- Swap予告：0.8秒前から最大0.035の静かな面。交換時は0.12から0.28秒でフェードし、0.32秒で終了。
- 通過：六角形を0.20→1.05倍へ展開、0.025〜0.32秒でSoft fade、0.36秒で終了。閃光0.14秒、中心0.085秒、反射0.28秒、横光0.16秒。
- 5個の中央起点パーティクルは0.24秒。速度・大きさの範囲と減速／消失は現行値を使用し、表示の乱数配置は決定的なseedで再現する。
- Hold中：0.52／0.36倍の六角形、24°/sと−30°/sの逆回転、細い接触光。

通過エフェクトは音楽時計でノーツ時刻をまたいだ時の自動表示であり、ゲーム判定や採点の移植ではない。
シークを検出して残留エフェクトを消す。静止状態では勝手に通過判定しない。
再生速度による音楽時間と実時間の違いを表示エフェクト側で扱う。

## 5. Scroll表示

瞬時イベントは×倍率、ランプは区間の帯と「開始倍率→終了倍率」を表示。
開始倍率はcoreのscrollSpeedAtTick(..., before)を使い、BPMやランプ計算を複製しない。
右の倍率ラベル・帯をクリックするとタイミングタブへ移り、該当イベントのTick欄へフォーカスする。
BPMと同tickでも文字が重ならないように配置し、ラベル全体をクリック領域に含めた。

## 6. フローティング貼り付け

通常・伸縮とも、コピー後は未確定のゴーストへ入る。
コピー群の先頭ノーツをアンカーにし、マウスのスナップTick・物理スロットに相対配置する。
左右反転ボタン／設定された左右反転コマンドで、アンカー基準の左右差分を反転できる。

- クリック：全候補をcoreで検証し、正常な場合だけ1つのUndoコマンドとして確定。
- 失敗：Chart・履歴は不変。理由をバナー／状態欄に表示し、ゴーストを保持する。
- Esc／取消：変更なしで終了。
- Hold終端、Swapの両ノーツ、固有pair／ID、先行交換後の論理レーン変換を保持する。
- M4の0.5倍等も同じフローティング操作へ接続。丸めは既存のcore roundTickを使用。

M4の低レベル下書きAPIと既存下書きの復旧は温存したが、R1の画面確定経路では不正な配置を保存しない。

## 検証結果

| 対象 | 結果 |
| --- | --- |
| Node単体 | **87 / 87 PASS**（既存79＋R1追加8） |
| 全ブラウザ回帰 | **53 / 53 PASS**（M0〜M4・M1.1＋R1、Chrome／既存Zen確認を含む） |
| 最終表示調整後 | build成功・R1ブラウザ **8 / 8 PASS** |
| legacy Node | **22 / 22 PASS** |
| Svelte／TypeScript | **0 errors / 0 warnings** |
| 同梱12譜面 | 全譜面の開く→編集→ダウンロード→開き直しを維持 |
| 時刻回帰 | 12譜面・9,591ノーツの時刻と視覚時間がUnityゴールデンとバイナリ一致 |
| grid位置 | 保存→再読み込み、旧拍単位／MCZ変換、コンパイル結果不変 |
| 配置 | ペン／Holdゴースト、浮動貼り付けの失敗・反転・確定・取消、0.5倍のHold長とSwapペア |
| Scroll | ラベル内容、帯クリック、対象イベント編集と即時反映 |
| プレビュー | 元画像の白・赤、coreのV／スロット、交換途中、ヒット／Hold、マウント繰り返し、DPR 2の小画面 |
| 保護 | Unity 429ファイル・legacy 58ファイル、元PNG4枚、時刻・音声・保存コードのハッシュ監査PASS |
| 新規Runtime例外 | Chrome監視で0 |

全回帰後は表示の出現窓とSwapの面のパラメータを正本へ揃え、極端な倍率をゴースト描画前に拒否する境界も補強。単体・ビルド・R1全ケースを再確認した。
Firefox、実機タッチ、Webと実機Unity Playerの並列比較は未実施。

既存テストの変更はR1の挙動変更に対応するもの：
- editor-browser：貼り付け後にグリッドをクリックして確定。ペア生成・削除のアサーションは維持。
- finishing-browser：伸縮の確定クリックを追加。不正結果の即時保存期待を「未確定保持・無変更・取消」へ更新し、保存済み編集の復旧を確認。
- visibility-browser：表示変更を要求されたため旧画素の不変期待を、静止画素の安定性とcoreのノーツ位置／スロット一致へ置き換え。M1.1の歴史的画像は上書きせず、R1へ保存。

## 画像

同一条件の比較：1920×1080、倍率0.13、表示開始Tick −480、カーソル3840、同一譜面・音源。
- [編集ビュー・前](../.artifacts/r1/before-editor.png) ／ [後](../.artifacts/r1/after-editor.png)
- [落下プレビュー・前](../.artifacts/r1/before-preview.png) ／ [後](../.artifacts/r1/after-preview.png)

追加の実出力：
- [全ノーツが見える編集画面](../.artifacts/r1/editor.png)
- [Holdゴースト](../.artifacts/r1/hold-ghost.png)
- [反転中のフローティング配置](../.artifacts/r1/floating.png)
- [通常の落下プレビュー](../.artifacts/r1/preview.png)
- [交換途中](../.artifacts/r1/preview-exchange.png)
- [通過エフェクト](../.artifacts/r1/preview-hit.png)
- [Hold中](../.artifacts/r1/preview-hold.png)
- [1172×752・DPR 2](../.artifacts/r1/compact-editor.png)

実出力を確認し、レールの光幅、BPM／Scroll文字の重なり、ラベルのクリック領域を調整した。
外観の最終受入はユーザーの画面レビューと区別する。

## 変更ファイル

| 対象 | 内容 |
| --- | --- |
| src/ui/note-renderer.ts | 共通の実画像・発光・胴体・レール・六角形・接触描画 |
| src/editor/game-visuals.ts | 正本の表示定数、エンベロープ、レーン補間 |
| public/game-notes/{tap,trace,swap,long_tail}.png | Unityから無加工コピー |
| src/ui/EditorCanvas.svelte | 大きなノーツ、判別補助、ゴースト、Scroll注記とクリック |
| src/ui/FallingPreview.svelte | 本番のノーツ／レール／判定ライン／通過・保持・交換演出 |
| src/core/editor-metadata.ts | 編集用オフセットの取得・設定とスナップ |
| src/core/legacy.ts | 旧grid_offsetの取り込み |
| src/core/validation.ts | 編集用off-grid警告を新オフセット基準へ |
| src/core/index.ts | 編集情報APIの公開 |
| src/editor/document.ts | 未確定の配置状態、相対配置・反転・厳密な確定 |
| src/ui/MetadataPanel.svelte | グリッド位置設定 |
| src/ui/ScrollPanel.svelte | グリッドから選択したイベントの表示 |
| src/App.svelte | 設定／Scroll選択／通常・伸縮貼り付け接続 |
| src/editor.css | フローティング操作バナー、イベント選択表示 |
| scripts/browser-interactions.mjs | 実際の配置クリック用テスト補助 |
| tests/review.test.cjs / review-browser.test.mjs | R1の単体・ブラウザ検証 |
| tests/editor-browser.test.mjs / finishing-browser.test.mjs / visibility-browser.test.mjs | 上述のR1操作・期待値への対応 |
| package.json / tsconfig.core.json | テスト登録のみ、依存追加なし |
| AGENTS.md / README.md / docs/core-contract.md | 範囲・操作・仕様境界の記録 |
| docs/game-visual-reference.json | 参照元とアセットの来歴・ハッシュ |
| docs/r1-verification.md | 本記録 |

証跡：`.artifacts/r1/unit-tests.log`、`browser-tests.log`、`focused-browser.log`、`legacy-tests.log`、`build.log`、
`change-audit.json`、`verification.json`。
ローカルレビュー：http://127.0.0.1:4173/NoteEditor/

Unity・legacyの変更、Git Commit／Push／Reset／Clean、公開操作は行っていない。
