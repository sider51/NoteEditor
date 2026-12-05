# NoteEditor

Re:Inverse の6レーン譜面エディタ。GitHub Pages などの静的ホスティングで動作します。

## 起動

`python -m http.server 5500` をプロジェクトルートで実行し、`http://127.0.0.1:5500/` を開きます。MCZ の展開に使う JSZip はリポジトリに同梱しています。

## re-inverse-2d v1

「ファイル」→「新規作成（2D v1）」で譜面を作成し、「譜面を開く」で既存 JSON を読み込みます。

- 解像度は四分音符あたり 960 Tick、論理レーンは `0..5`。配置キーは Tap `1`、Hold `2`、Trace `3`、Swap `4`、Flip `5` です。
- Swap は同じ Tick の任意の2レーンを順に選びます。Flip は交換直前の物理配置で左右どちらかの隣のレーンを選びます。同じ Tick にあるノーツは交換前のスロットで判定されます。
- 「譜面」メニューで BPM・Scroll、タイトル、音声オフセット、譜面長を設定できます。譜面長は最終ノーツの終端から 0.1 秒以上を含めてください。「構文チェック」で検証し、「保存」で 2D JSON をダウンロードします。読み込んだ `extensions` は保存時に保持されます。

Space で再生・一時停止します。Alt を押している間だけ、配置モードと選択モードが入れ替わります。

## 旧 RICF-1 v2

「ファイル」→「新規作成（旧 RICF-1 v2）」、または既存の RICF-1 v2 JSON/MCZ を開きます。このモードで MusicPackage 保存、旧 Pair / Shift / Scramble が使えます。仕様は [Pair_Flip_Chart_Contract_v2.md](Pair_Flip_Chart_Contract_v2.md) を参照してください。

- JSON は `version: 2`、`metadata.laneCount: 7`。入力レーンは `0..5` の6本、`lane: 6` は全幅 Scramble 専用です。
- Pair ツール（`4`）は同じ Tick の異なる2レーンを順にクリックして1セットを作ります。Flip ツール（`7`）は始点と移動先を順にクリックします。Pair の番号付き2点、Flip の移動先枠と矢印、Scramble の全幅帯が配置プレビューに出ます。Esc で配置途中を中止します。
- Flip の移動先は選択時の半透明ハンドル、または情報パネルの方向・歩数から変更できます。複数選択で一括変更もできます。同 Tick の Pair は1セットまで、Flip は移動区間が他の移動区間と重ならない限り複数置けます。
- 「後続の見た目を維持」をオンにすると、ギミック編集後のノーツとギミックの論理レーンを再割当します。Pair / Scramble / Flip の配置モードでは Shift を押している間だけチェックが一時的に付き、離すと元に戻ります。手動で付けたチェックは維持されます。維持できない場合は編集を取り消します。
- `1`～`7` で Tap / Hold / Trace / Pair / Flip / Shift / Scramble を選択、Ctrl/Cmd+C・V でコピー・貼り付け、`M` で選択を左右反転、Ctrl/Cmd+Z・Y で Undo・Redo。音声、BPM・Scroll、波形シーク、速度プレビュー、譜面上下反転、ミニマップも利用できます。
- v1 JSON は `old-editor` の別画面で開きます。旧 Swap 以外の選択ノーツを新エディタへ送れます。旧 Swap の意味は自動変換しません。

MusicPackage へ保存するには File System Access API 対応ブラウザでフォルダーを選んでください。JSON 単体のダウンロードもできます。現行 Unity が未対応の同 Tick 複数移動は保存時に警告します。

## 検証

- `node --test --test-isolation=none tests/timing.test.js tests/gimmicks.test.js tests/chart-2d.test.js` でルールと読み書きを検証します。
- `node tests/pair-flip-browser-smoke.js` で Chrome の 2D 編集・ダウンロード・再読込と、旧 v2 の編集を検証します。`CHART_2D_OUTPUT` にパスを指定すると、ブラウザが書き出した JSON をそのパスにコピーします。
- `node tests/browser-smoke.js` で旧 v1 エディタの回帰を確認します。
