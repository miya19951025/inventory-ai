# inventory-ai — 在庫管理システム

AI 駆動開発の練習用モノレポ。Backend: Java 25 + Spring Boot / Frontend: TypeScript + React (Vite) / DB: PostgreSQL。

## ディレクトリ
- `backend/` Spring Boot (Gradle Kotlin DSL, wrapper 同梱)
- `frontend/` Vite + React + TS
- `docs/api/openapi.yaml` API 契約の唯一の正（スペックファースト）
- `docs/GLOSSARY.md` 用語集 / `docs/adr/` 設計判断の記録
- `design-docs-for-ai/` `/impl-plan` が出力する実装計画
- `.claude/` hooks・skills・agents

## コマンド
- DB 起動: `docker compose up -d`
- Backend: `cd backend && ./gradlew test`（unit）/ `./gradlew integrationTest`（Testcontainers）/ `./gradlew check` / `./gradlew bootRun`
- Java の整形: `cd backend && ./gradlew spotlessApply`（google-java-format。`check` に含まれるので、整形漏れは CI で失敗する。hook では整形しない）
- Frontend: `cd frontend && npm run lint && npm run typecheck && npm test && npm run build` / `npm run dev`
- API 型生成: `cd backend && ./gradlew openApiGenerate` / `cd frontend && npm run gen:api`
- hooks のテスト: `node --test ".claude/hooks/*.test.mjs"`（`.claude/hooks/` を変更したら必ず実行）

## 開発フロー（必ず守る）
1. 作業はすべて GitHub Issue 起点。1 Issue = 1 ブランチ（`feat/<issue番号>-<slug>` / `fix/...`）= 1 PR
2. `main` に直接 commit / push しない。force push しない（hook でブロックされる）
3. 機能の分割は `/breakdown`、実装は `/implement <issue番号>`、API 変更は `/api-change`
4. PR 本文に `Closes #<n>`。PR のマージは人間が行う
5. 実装前に契約（事前条件・事後条件・不変条件）を決め、契約を検証するテストを先に書く

## 設計規約
- レイヤー: `domain`（純粋な計算・判定のみ。Spring/JPA に依存しない）→ `application`（ユースケース、トランザクション境界）→ `infrastructure`（JPA・外部 I/O）/ `presentation`（生成された API インターフェースの実装）
- 値に制約がある概念（数量・コードなど）は値オブジェクト（`record` + コンストラクタで検証、不正値は例外）
- 事前条件違反は例外を投げる。黙って補正しない
- 副作用は repository / application service に隔離し、名前で分かるようにする
- Frontend: API 呼び出しは生成型（`src/api/schema.d.ts`）を使い、手書きの型を作らない。サーバー状態は TanStack Query で扱う
- テスト: domain は JUnit の純粋な unit テスト。DB を伴うものは `*IT.java`（integrationTest タスク）
