# M0 core契約

正本：2026-12-03にユーザーが提示した「NoteEditor全面改修仕様書」と「Re:Inverse譜面形式v2仕様」。編集UIは対象外。

## APIと所有権

| ファイル | 主なAPI・責務 |
| --- | --- |
| types.ts | Chart / Note / Scroll / Issue / ChartError、low / mid / high / sp |
| json.ts | 重複キー・整数トークン表記の検出 |
| format.ts | parseChart / serializeChart / compileChart / readLevel |
| math.ts | ChartTimeline：toSeconds / toTick / toVisualTime / visualTimeAtTick |
| rules.ts | swapTimeline / slotsBefore / slotsAfter / preserveLater |
| validation.ts | validateChart / assertValidChart、構造化されたエラー・警告 |
| legacy.ts | convertRicf / convertMcToRicf / importJson / importMcz |
| legacy-rules.ts | 旧Pair / Flip / Scrambleの移植元ルールを隔離。ネイティブ形式では使用不可 |
| index.ts | ネイティブAPIとインポートAPIの公開入口 |

parseChartは不正時にChartErrorを投げ、issuesにseverity / type / tick / message / 任意のnoteIdを保持します。
validateChartは投げずにIssue配列を返します。ロード前の検証と計算はDOMに依存しません。
serializeChartは検証後のコピーをソートして出力し、呼び出し元の配列を書き換えません。
extensionsはJSON値をそのまま往復します。循環参照、NaN、undefined等は黙って変換せず拒否します。

## 時刻とScroll

- resolution 960、6論理レーン、version 1 / 2。追加フィールドなしの両版は同一結果。
- 音声オフセットはms。audioTimeForTick = toSeconds(tick) + offsetMs / 1000。
- BPMと秒変換はScrollから独立。speedは有限の-10〜10。
- endTick省略／0は瞬時変更。正の場合は開始tickより後。easingはフェーズにのみlinear / inQuad / outQuad。
- フェーズ開始値は直前倍率、なければ1。補間はTick基準。BPM／フェーズ境界で区間分割し解析積分する。
- 負時刻は冒頭倍率で外挿。tick 0開始ランプは開始倍率1を使用。
- 停止中も曲と判定時間は進む。停止区間内のノーツは判定線に集結し、stop-congregation警告を返す。
- snapTicksを指定した検証では、スナップから外れたノーツにoff-grid警告を返す。
- levelの読み取りはルートlevel優先、次にextensions.legacyAdaptation.originalLevel。数値を校正しない。

## ノーツ・交換

Tap / Trace / Hold / Swapのみ。Flip / Shift / Scrambleの暗黙変換はしません。
Swapは任意の2論理レーン、同一tick・共通pair・正確に2ノーツ。pairの別tick再利用不可。
同時tickの独立Swapは交換前配置から一括計算し、重複は拒否します。
compileChartのtargetSlotは交換前配置、lockSlotは同tick交換の判定位置固定を示します。
Hold区間は両端を含めて対象論理レーンの交換を拒否し、継続区間内の他ノーツも拒否します。

## 旧形式取り込み

旧編集UIへの依存はありません。importJson / importMczのdurationSecondsは呼び出し元が明示します。
譜面長をノーツの最後から推測して切り詰めません。音源デコード・波形UIはM1以降です。

RICF-1 v2の960tick／旧7レーン構造を受け付け、実プレイレーン0〜5のTap / Trace / Holdを引き継ぎ、
旧pair_swapを同tickの明示pair付きSwapへ移します。元metadata・拍子情報はextensions.legacyImportへ保存し、
既存extensionsも保持します。旧Flip / Shift / Scramble、size変更、イベント、stops、4/4以外は削除・置換せず停止します。
これらを含む既存high.json等は変換成功と扱いません。

MCZは既存js/file_audio.jsの該当部分を参照し、最大の1桁数字フォルダにある最大番号.mcを選びます。
MCの列入れ替え・丸め・既定BPM120・旧Hold終端省略時の1拍補完・offsetの既存規則を移植しています。
不正なノーツを黙ってスキップせず拒否し、既定値規則を使用する取り込みには確認警告を返します。
展開はJSZipを使用し、ファイルシステムへの抽出は行いません。ジャケット・音源の自動移行は行いません。

## 既存テストの対応

旧22テストはlegacy側に内容不変で保存し、そのまま全件実行します。
新core側ではtiming 9件、gimmicks 7件、chart-2d 6件の元シナリオを移植しました。
v2で合法になったspeed 0／ランプは受理へ更新し、廃止FlipのネイティブケースはSwapへ対応、
旧Flipの経路・再配置ケースはlegacy-rulesへ隔離しています。旧7レーンの書き出しは新ネイティブには導入しません。
追加ケースはv1/v2互換、停止・逆走、入力データ不正、JSON、Swap不変性、警告、旧形式・MCZを検証します。


## M4の編集下書きと丸め

- math.tsのroundTickは既存の変換規則に合わせたMath.round（最も近い整数、0.5は上）を共有する。BPM・V積分・パース規則は変更しない。
- 時間伸縮貼り付けは先頭Tickを基準に各始点とHold終端を丸め、Swapのpairと新規IDを保持する。通常pasteは従来どおり検証エラーで確定しない。
- 伸縮時のノーツ競合・0 Tick Hold・範囲外等はEditorDocumentの下書きへ保持できる。validateChart / serializeChart / compileChartの厳密さは緩めない。ノーツの安全な整数表現、構造、BPM・Scrollは維持する。
- 自動保存の復旧時に同じ下書きを受理する。通常のファイル読み込みとパッケージ読み込みでは引き続き不正譜面を拒否する。検証エラーがある譜面では落下プレビューを開かない。
- ショートカット・コマンド登録・Undo履歴はeditor層。ゲーム形式へUI状態や履歴を追加しない。


## R1の編集専用情報・配置操作

- extensions.noteEditor.gridOffsetTicksは符号付き整数Tickの編集情報。保存・読み込みは既存extensionsの往復を使い、形式v2のルートは変更しない。UIの拍・小節線、スナップ、off-grid警告だけに使い、秒・V積分・交換・採点へ渡さない。
- ユーザー承認により、旧metadata.grid_offsetの拍単位を960倍して取り込む。metadataの原値もlegacyImport内へ残す。MCZの元MCにあるgrid_offsetも同じ規則を通す。
- 通常・伸縮の画面操作はbeginPaste→pasteGhosts→commitPaste。確定まではChartも履歴も書き換えず、失敗した配置は保持し、正当な候補だけを1回の編集として確定する。反転は先頭ノーツの物理スロットを基準とし、既存の論理配置変換を使う。
- M4の低レベルpasteScaled下書きAPIと既存下書きの復旧は温存するが、R1のUI確定経路では無効な候補を保存しない。
- プレビューの位置計算はcreateFallingPreview。game-visualsの0.30秒補間は表示専用で、判定位置と論理スロットを変えない。通過エフェクトも表示側だけで、ゲーム判定をエミュレートしない。
