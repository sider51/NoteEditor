# NoteEditor 開発ルール

- 現在の作業は最終レビューR1。Unity側PrototypeViewと参照アセットは読み取り専用。ノーツ描画・小節線オフセット・ゴースト・Scroll注記・フローティング貼り付けを改修し、M0〜M4の他機能を保護する。legacy・Unity・公開操作には触れない。
- src/coreはDOM非依存のTypeScript。ネイティブは6レーン、Tap / Trace / Hold / Swapのみ。
- legacy/は旧エディタ。移動した58ファイルの内容を変えず、docs/legacy-migration.jsonのSHA-256で確認する。
- 未対応ノーツや属性を黙って削除・置換しない。読み込み失敗は構造化された種別・Tick・メッセージで返す。
- テストはNode標準node --test。追加テストフレームワークを導入しない。
- npm test / npm run test:legacy / npm run build / npm run verify:legacyで検証する。
- 既存の未コミット変更を尊重する。Commit / Push / Reset / Clean・公開操作は依頼なしに行わない。
- Unity側のコード・譜面・設定・保存データは変更しない。
- ルートはCommonJSとしてlegacy Nodeテストを保護。Vite設定はvite.config.mtsでESMにする。
- 検証結果と未検証事項を区別し、実行可能な作業がある間は継続する。
