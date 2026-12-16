---
name: implement
description: GitHub Issue 1 件を、契約→失敗するテスト→実装→レビュー→PR の順で実装する。「#12 をやって」「Issue を実装して」と言われたときに使う。
argument-hint: "<issue番号>"
---

# Issue を実装して PR を出す

対象 Issue: #$ARGUMENTS

## 1. 着手
- `gh issue view $ARGUMENTS --comments` で内容を読む。`Depends on` の Issue が未完了なら、止めて報告する
- `git switch main && git pull --ff-only` を実行し、`git switch -c feat/$ARGUMENTS-<英小文字ケバブの要約>` でブランチを切る（バグなら `fix/`）
- `gh issue edit $ARGUMENTS --add-assignee @me`

## 2. 契約を決める
- 小さい Issue（`size:S`、または変更が 1 レイヤーに収まる）: 新しく作るクラスやメソッドの**契約**を箇条書きで決める
  - シグニチャ、事前条件と違反時の例外、事後条件、不変条件、副作用の有無と置き場所
  - Issue にコメントとして残す（`gh issue comment`）
- 大きい Issue: ここで止め、ユーザーに `/impl-plan`（必要なら続けて `/plan-review-loop`）の実行を依頼する（どちらも人間が起動する skill）。`design-docs-for-ai/` に承認済みの計画ができたら、それに従って再開する
- API の変更を含むのに、その api Issue がまだ無い場合は、先に `/api-change` を行う
- 受け入れ条件が曖昧なときは、推測で埋めずに質問する

## 3. テストを先に書く（red）
- 契約を検証するテストを書く。正常系、境界値、事前条件違反時の例外を含める
  - domain: 純粋な JUnit
  - DB を伴うもの: `*IT.java`
  - frontend: Vitest + Testing Library
- テストを実行し、**期待どおりの理由で失敗する**ことを確認する

## 4. 実装する（green）
- 範囲が明確な実装は `worker` サブエージェントに委譲する。プロンプトには次を含める
  - Issue 番号
  - 契約
  - テストファイルのパス
  - 守るべき CLAUDE.md の規約
  - 「テストは変更しないこと」
- backend と frontend が独立している場合は、2 つの worker を同時に起動してよい
- 戻ってきた差分を自分で読み、契約からの逸脱が無いか確認する

## 5. 品質ゲート
- 次を実行し、すべて green にする
  - backend: `./gradlew check integrationTest`
  - frontend: `npm run lint && npm run typecheck && npm test && npm run build`
- 画面の変更がある場合は、`npm run dev` を起動してブラウザで受け入れ条件を確認する
- `reviewer` サブエージェントにレビューさせ、指摘を直す（直さない指摘は理由を PR に書く）
- 同じエラーが 2 回続いたら advisor に相談する

## 6. PR を出す
- Conventional Commits 形式でコミットする（例: `feat(stock): 出庫登録 API (#12)`）
- `git push -u origin HEAD`
- `gh pr create --fill-first --body-file <tmp>` で PR を作る。本文は `.github/pull_request_template.md` に沿って書き、`Closes #$ARGUMENTS` を含める
- CI の結果を `gh pr checks --watch` で確認し、失敗したら直す
- PR の URL と、ユーザーに見てほしい点を報告する。**マージはしない**
