---
name: api-change
description: docs/api/openapi.yaml（API 契約）を変更し、backend のインターフェースと frontend の型を再生成する。エンドポイントやスキーマを追加・変更するときに使う。
argument-hint: "<変更内容>"
---

# API 契約を変更する（スペックファースト）

変更内容: $ARGUMENTS

1. `docs/api/openapi.yaml` を編集する
   - 用語は `docs/GLOSSARY.md` に合わせる
   - `operationId` は動詞 + 名詞にする（例: `registerProduct`）
   - 制約（`minimum`, `pattern`, `maxLength`, `required`）は、ドメインの不変条件と一致させる
   - エラーは RFC 9457 の `ProblemDetail` を共通スキーマとして返す
   - 既存のエンドポイントに破壊的な変更を加える場合は、止めてユーザーに確認する
2. 再生成する
   - `cd backend && ./gradlew openApiGenerate compileJava`
   - `cd frontend && npm run gen:api && npm run typecheck`
3. コンパイルエラーや型エラーが出た箇所を一覧にする。それが backend と frontend の Issue で行う作業になる
4. api Issue としてこの変更だけを PR にする場合は、`/implement` の手順 6 に従う
