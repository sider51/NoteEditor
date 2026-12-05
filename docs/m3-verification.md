# NoteEditor M3 実装・検証記録

完了日：2026-12-04。対象：`C:/Users/sider/Dev/NoteEditor`。
判定：**M3の実装・自動受入検証完了**。M1.1／M4には着手していない。

## 実装と確定した細部

- 検証は既存coreを使用し、編集ごとに更新する。右側にブロック／警告を常設し、タイミングタブでも選択数・Tick範囲と検証を表示する。
- 項目のクリックで再生を止め、対象難易度へ切り替え、該当TickをCanvasの実寸から中央に配置する。存在する対象ノーツは選択し、Swapはペア選択する。
- 形式違反のファイルはM0の厳密読込を維持し、未適用のままエラーを常設パネルへ表示する。旧ドキュメントを不正データで置き換えない。未読込ノーツを存在するものとして選択しない。
- ルートlevelを追加・変更・削除でき、Undo対象。小数を保持し、version・extensionsを自動変更しない。旧レベルの互換フォールバックがある場合は空欄時の継承を表示する。
- 譜面タイトル・音声オフセット・譜面長も既存coreで検証する。manifestの曲名・アーティスト名は共有メタとして編集・保存する。
- Low／Mid／High／SPのタブを固定し、存在しない譜面は無効化する。各ドキュメントとUndo履歴を保持し、音源を再デコードせず共有する。切替時は譜面終端の範囲内でTickを引き継ぎ、新しいBPM・音声オフセットに対応する共有音源位置へシークする。
- 同じ譜面パスを異なる難易度が参照する合法な表現は拒否せず、同じ編集ドキュメントを共有する。復旧内容が食い違う場合は無言で上書きしない。
- ノーツ一覧を廃止。選択プロパティはTap／Trace／HoldとSwapペアの数値編集に対応し、coreで検証して1操作ずつUndoする。
- 発音補正は±1000msの手動設定。＋で遅く、−で早くする。再生速度で割らない実時間の補正で、拍音・ノーツ音だけへ適用する。音楽の時計・譜面時刻・音声オフセット・V積分は変更しない。ブラウザ保存、破損・範囲外値は0へフォールバック。
- 遅延した発音が音源終端で突然取り消されないよう、自然終了時は予約済みの短い音を完了させる。停止・変更・破棄時は所有する音ノードを解除する。

## パッケージの契約と入出力

正本はUnity Phase 4のmanifest：
`id / title / artist / audio / charts[{id, difficulty, path}]`。
ID、4難易度、相対パス、重複、参照ファイル、譜面の検証はDOM非依存のcoreへ集約した。JSONの重複キーも拒否する。
ID・パス・難易度は維持し、カタログは生成しない。

フォルダー選択・フォルダードロップ、ZIPの開き直しに対応。
manifest単体の選択／ドロップでは、ブラウザが兄弟ファイルへアクセスする権限を持たないため、同じmanifestを含む曲フォルダーの追加選択へ案内する。読めたように装わない。

出力は `songs/<song-id>/` を含むZIP。元の音源と追加ファイルを保持し、編集中の全譜面とmanifestを更新する。
既存依存JSZipを再利用し、新規依存は追加していない。
単一JSON／Ctrl+Sは維持する。フォルダーへの直接書込はしない。
ZIPの危険なパスは正規化して黙認せず拒否する。展開後512MiB超は理由を表示し、フォルダー選択へ誘導する。
ジャケットの形式・Resources運用は変更しない。

パッケージ音源はmanifest所有とし、単体音声読込でプレビューだけが別音源になることを防ぐため、パッケージ編集中はその操作を無効にする。
IndexedDBのv1レコードに任意のプロジェクト情報を追加し、全難易度・メタ・選択タブ・共有音源・ファイルを復旧する。M1の単体復旧も維持する。

## 検証結果

| 検証 | 結果 |
| --- | --- |
| Node単体 | **66 / 66 PASS**。既存54＋M3追加12 |
| legacy Node | **22 / 22 PASS** |
| ブラウザ記録 | **30 / 30 PASS**。27操作シナリオ＋親テスト3 |
| 型検証 | Svelte / TypeScript 0 errors / 0 warnings |
| production build | 成功 |
| 検証ジャンプ | 停止集結警告、Tick・ノーツ選択・中央寄せ、別難易度への移動、常設表示 |
| メタ | 小数levelの追加／削除／Undo／JSON保存・再読込、extensions保持、共有title / artist |
| 選択 | Swapペアの両レーン・Tick編集、競合の拒否、Undo |
| パッケージ | フォルダー読込→タブ編集→全タブ自動保存／復旧→ZIPの実ダウンロード→開き直し |
| ファイル保持 | 音源バイト一致、追加ファイル・extensions・ID・難易度・パス保持 |
| 不正データ | 重複ID・難易度・不正パス・欠落ファイル・不正譜面・不正ZIPを拒否 |
| manifest選択 | ファイル選択・ドロップとも兄弟フォルダーの権限取得へ案内 |
| 実曲 | 移行済み `songs/circuit/` を読込・メタ編集・ZIP出力・再読込。Unity原本は不変更 |
| 再生 | 既存25〜100%再生・シーク・無音リードイン・M2停止／逆走／ランプ回帰がPASS |
| 発音補正 | ＋100ms／−80msを実際のWeb Audio予約時刻で確認。音楽時計不変、値保存・範囲外拒否 |
| Unity計算照合 | **12譜面・9,591ノーツ**の時刻・視覚時間が既存Unityゴールデンとバイナリ一致 |
| 不変性 | Unity **429ファイル**、legacy **58ファイル**、既存Canvas／落下描画・計算モジュール・依存ロックのSHA-256一致 |
| Runtime例外 | Chromeの既存Runtime例外監視で新規例外0 |

初回のブラウザ確認で中央寄せの寸法参照とタブ表示の反応漏れを修正した。
一覧廃止に伴い、既存テストの選択操作を実Canvasへ変更した。
Zenでは合成PointerEventからWebDriver BiDiの実ポインターへ変更し、スクロール後は描画済みの座標を待つ。固定時間だけの待機で旧座標をクリックしない。
負のTickを含むテスト式の生成も修正済み。これらを含め、最終のブラウザ全件実行は失敗0。
Unity譜面の検証用参照は移行後catalogから解決し、既存ゴールデン値自体は変更していない。

## 確認範囲と未検証

M3の新規シナリオはChrome、Zenでは既存M1の編集・Undo・保存・再生・復旧を確認した。
M3の全新機能をZen／Firefoxで確認したわけではない。実際の音響出力遅延・聴感校正は未検証であり、手動校正が必要。
M0の速度連動ピッチのフォールバックを維持し、ピッチ保持の追加実装・自動遅延測定はしていない。
M1.1のSwap／Hold／波形／小節線の描画改修、M4、公開操作は未実施。

## レビューと証跡

- ローカルプレビュー： http://127.0.0.1:4173/NoteEditor/
- `.artifacts/m3/package-inspector.png`：1920×1080の実出力。難易度、メタ、常設検証。
- `.artifacts/m3/fixture-roundtrip.zip`：ブラウザで実際に書き出した検証パッケージ。
- `.artifacts/m3/browser-results.xml`／`browser-final.log`：最終ブラウザ結果。
- `.artifacts/m3/unit-tests.log`：単体テスト。
- `.artifacts/unity-parity.json`：Unityゴールデンの照合結果。
- `.artifacts/m3/change-audit.json`：追加・変更ファイルと保護対象のハッシュ照合。

[WebDriver BiDiの入力仕様](https://www.w3.org/TR/webdriver-bidi/#command-input-performActions)はZenのテスト操作実装の参照資料。アプリの描画規則は変更していない。
Git Commit／Push／Reset／Clean、legacyとUnityの変更は行っていない。

## 変更ファイル

| ファイル | 内容 |
| --- | --- |
| src/core/package.ts | Phase 4 manifest・参照・パッケージ検証 |
| src/core/calibration.ts | 発音補正の実時間計算 |
| src/core/index.ts | M3 APIの公開 |
| src/editor/project.ts | 複数譜面・共有メタ・復旧状態 |
| src/editor/document.ts | SwapペアのUndo対応プロパティ編集 |
| src/storage/packages.ts | フォルダー／ZIP読込・書出・ドロップ |
| src/storage/autosave.ts | 全タブ・パッケージファイルの保存／復旧 |
| src/audio/player.ts | 補正済み発音予約とノード寿命 |
| src/ui/MetadataPanel.svelte | 譜面・曲メタ編集 |
| src/ui/SelectionPanel.svelte | 選択ノーツ／ペアのプロパティ |
| src/ui/ValidationPanel.svelte | 常設のブロック／警告・ジャンプ |
| src/App.svelte | M3全体の接続・タブ・選択情報 |
| src/editor.css | 右パネル・メタ・検証の構成 |
| tests/package.test.cjs | M3の12単体テスト |
| tests/package-browser.test.mjs | M3の10操作シナリオ |
| tests/editor-browser.test.mjs | 一覧廃止と移行済みパスへの参照更新 |
| tests/scroll-browser.test.mjs | 選択操作をCanvasへ変更 |
| tests/zen-browser.test.mjs | 選択操作をCanvasへ変更 |
| scripts/browser-interactions.mjs | core投影に基づくCanvas操作・描画待機 |
| scripts/browser-session.mjs | Zenの実ポインター操作 |
| scripts/verify-unity.mjs | catalogから移動後の照合パスを解決 |
| package.json | M3ブラウザ検証の追加。依存変更なし |
| tsconfig.core.json | プロジェクトモデルのNode検証対象追加 |
| AGENTS.md | M3の作業範囲 |
| README.md | M3の操作と制約 |
| docs/m3-verification.md | 本記録 |
