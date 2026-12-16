---
name: breakdown
description: 機能や要望を、受け入れ条件と依存関係を持つ小さな GitHub Issue に分割して起票する。新機能に着手する前、または「Issue に分けて」と言われたときに使う。
argument-hint: "<分割したい機能・要望の説明>"
---

# 機能を小さな Issue に分割する

対象: $ARGUMENTS

## 1. 前提を読む
- `CLAUDE.md`、`docs/GLOSSARY.md`、`docs/adr/`、`docs/api/openapi.yaml` を読む。用語は GLOSSARY に合わせる
- `gh issue list --state all --limit 50` で既存 Issue を確認し、重複を作らない
- 仕様が曖昧で分割できない点があれば、推測せずユーザーに質問する（必要なら `/grilling` を提案する）

## 2. 分割する（定石）
- **縦に薄く切る**: 1 Issue は「動くもの」が 1 つ増える単位。目安は 1 PR で差分 300 行以下・半日以内
- API 契約が絡む機能は次の順に分ける。api Issue が先にマージされれば、backend と frontend を並列に進められる
  1. `api`: `docs/api/openapi.yaml` の追加・変更のみ
  2. `backend`: 契約の実装（domain → application → presentation）
  3. `frontend`: 画面
- 各 Issue に必ず書くこと:
  - **目的**（1〜2 行）
  - **受け入れ条件**（検証可能なチェックリスト。境界値・エラー時の挙動も含める）
  - **契約の要点**（値オブジェクトの不変条件、事前条件違反時の例外など。分かる範囲で）
  - **依存**（`Depends on #n`）
  - **スコープ外**
- ラベル: `api` / `backend` / `frontend` / `infra` / `docs` のいずれか（複数可）。加えて規模 `size:S` / `size:M`。`size:L` になるものはさらに分割する

## 3. ユーザーに確認する
- 分割案を表（番号・タイトル・ラベル・依存・受け入れ条件の要約）で提示し、承認を得てから起票する

## 4. 起票する
- ラベルが無ければ `gh label create <name> --force` で作る
- 依存の順に `gh issue create --title ... --body-file <tmp> --label ...` で起票する。本文は `.github/ISSUE_TEMPLATE/feature.md` の構成に合わせる
- 後続 Issue の `Depends on #n` には、実際に採番された番号を入れる
- 最後に、起票した Issue の一覧と、推奨する着手順（並列にできる組を明示）を報告する
