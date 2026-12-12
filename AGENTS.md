# 作業時の注意

- 機密情報をアップロードしない。研究計画書、記入済みWord、未公開の試験情報、個人の連絡先、認証情報、受付番号、画面画像をGitHub・Issue・スキル配布物・外部の検証／翻訳サービスへ送らない。
- UMINへの転記は、ユーザーが指定した原稿・対象試験・操作範囲に限る。この作業の許可を、別の送信先へのアップロード許可に流用しない。
- 資料と一時ファイルはリポジトリ外または `work/` に、検証結果は `outputs/` に置く。対応表には項目定義だけを残し、実際の入力値を保存しない。
- Chrome読込用のビルド先は `extension/dist/` と `extension/dist-production/`。配布用ZIPは `npm --prefix extension run package` でリポジトリ直下の `dist/umin-ctr-practice.zip` と `dist/umin-ctr-production-draft.zip` を毎回上書きする。これらの作業・出力ディレクトリはすべてGit対象外とする。
- 検証は架空データで行う。commit・push・Issue作成前に対象ファイルと本文を確認する。公開対象のWordは未記入の `templates/UMIN-CTR_Prep.doc` のみ。
- 実装はKISS/YAGNIを守る。実際の運用に必要な入力・照合・停止処理を優先し、網羅的なE2E基盤や将来用の抽象化を足さない。
