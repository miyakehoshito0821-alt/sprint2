# 議事録タスク抽出アシスタント（SALT_Sprint2）

**会議の議事メモから、決定事項・ToDo・未決事項を AI で抜き出し、次の会議まで ToDo を追跡する Web アプリ。**
SALT2 ブートキャンプ Sprint 2 のチーム開発の作品です。AWS 上の本番環境を Terraform で作り、GitHub Actions でデプロイしました。

- 設計書: [docs/design/](docs/design/README.md) ／ 設計判断の記録: [docs/decisions/](docs/decisions/)
- インフラのコード: [infrastructure/](infrastructure/) ／ インフラ設計書: [06-infrastructure.md](docs/design/06-infrastructure.md)
- 本番の負荷試験の記録: [docs/reports/load-test-2026-11-02.md](docs/reports/load-test-2026-11-02.md)

> このリポジトリは、チームのリポジトリ（mitsushin71-sudo/SALT_Sprint2）を、メンバーの了承を得て公開用に移したものです。

## 何を解決するか

プロダクトチーム8名の定例会議で決まった ToDo が、会議後に追跡されず、担当者の記憶や Slack に散らばっていました。
このアプリでは、議事メモや文字起こしを貼り付けると、AI が決定事項・ToDo・未決事項の候補を出し、人が確認して確定します。確定した ToDo は担当者・期限・進捗・持ち越しまで一か所で追えます。
目標は、会議冒頭の宿題確認を 3〜5分から 1分以内にすることです（[要求定義書](docs/design/01-request.md) §0）。

## 本番インフラ（AWS / Terraform）

```mermaid
flowchart LR
    U[利用者のブラウザ] -- HTTP :80 --> ALB[ALB<br>パブリックサブネット]
    subgraph TASK[ECS タスク / Fargate Spot]
        NGINX[nginx<br>SPA の配信と /api/ の中継] -- localhost:8000 --> API[FastAPI / uvicorn]
    end
    ALB --> NGINX
    API -- :5432 --> RDS[(RDS PostgreSQL 18<br>プライベートサブネット)]
    API -.-> AI[Claude API]
    API --> CW[CloudWatch Logs / アラーム]
    SSM[SSM Parameter Store] -. 秘密情報 .-> TASK
    ECR[ECR] -. イメージ .-> TASK
    GHA[GitHub Actions<br>OIDC] --> ECR
```

- **IaC**: VPC・ALB・ECS（Fargate Spot）・RDS・ECR・SSM・CloudWatch の監視と SNS 通知を Terraform で定義（[infrastructure/](infrastructure/)）
- **秘密情報**: パスワードは Terraform の `random_password` で作って SSM に置き、リポジトリやログには出さない
- **CI/CD**: GitHub Actions。AWS への認証はアクセスキーを使わず OIDC。デプロイ・マイグレーション用の使い捨てタスク・ロールバックをワークフローにした（[.github/workflows/](.github/workflows/)）
- **負荷試験**: k6 で本番の1タスクに 5〜160 req/s をかけ、限界と崩れ方を測った（[記録](docs/reports/load-test-2026-11-02.md)）
- **コスト**: AWS の Free Plan の中で動かすため、`desired_count` を 0 にすればアプリを止められる作りにした

## 技術スタック

- **frontend**: Vite・React 19・TypeScript の SPA。Material UI・TanStack Query。API クライアントは orval で OpenAPI から生成
- **backend**: Python・FastAPI。SQLAlchemy 2・psycopg 3・Alembic・Pydantic。認証は JWT と Argon2
- **DB**: PostgreSQL 18（ローカルは Docker Compose、本番は RDS）
- **AI 抽出**: Claude API（`claude-haiku-5-5`、Structured Outputs）
- **テスト**: Vitest・React Testing Library・MSW、pytest、Playwright と axe-core（E2E・アクセシビリティ）
- **インフラ**: Terraform、GitHub Actions、k6

## 担当

私（Miyake Hoshito）は、主にインフラ（Terraform）・CI/CD・本番の運用と負荷試験を担当しました。

## ローカルで動かす

Docker と Node.js が必要です。

```bash
cp .env.example .env          # パスワードや鍵を自分の値に変える（.env は Git に入れない）
docker compose up --build     # db（5432）と backend（8000）

cd frontend
npm ci
npm run dev                   # http://localhost:5173/（/api は localhost:8000 へ中継）
```

コマンドの一覧と、コミット前の検査は [SPEC.md](SPEC.md) の Commands にあります。
