# Spec: 議事録タスク抽出アシスタント

> 設計は `docs/design/` が正（設計凍結 2026-10-29、タグ `design-frozen`）。この spec は設計書を ID でリンクし、中身を書き写さない。設計と食い違ったら設計書が正で、設計を変えるときは文書を先に直し、`docs/design/README.md` §5 に1行残す（凍結後の変更）。

## Objective

プロダクトチーム8名が、会議の議事メモ・文字起こしを貼り付けて、決定事項・ToDo・未決事項を（AI 抽出または手入力で）候補にし、人が確認・確定して、次の会議まで ToDo を追跡する Web アプリを作る。

- 目的・利用者・ジャーニー: [01-request.md](docs/design/01-request.md) §0〜§4（U-01〜U-04、J-01〜J-04）
- 作る機能: [02-requirements.md](docs/design/02-requirements.md) §1 機能一覧 F-01〜F-26、受入基準 AC-、業務ルール R-、非機能要件 N-01〜N-14
- 実装の順番: 02 §3 スコープのとおり
  - **Scope 1**: F-01〜F-16 と F-17 の有効・無効（API-28）だけ。これで使い始められる状態
  - **Scope 2**: F-17〜F-26
  - **Scope 3**: N-11・N-12・N-13
- Scope は実行時のフラグで切り替えない。Scope 2 の操作・項目は、Scope 2 を実装するときに足す（05 §0.1）

## Design Documents

| 文書 | 決めていること | ID |
|------|--------------|-----|
| [docs/design/README.md](docs/design/README.md) | 索引、ラダー、トレーサビリティ表、ゲートと凍結後の変更の記録 | — |
| [01-request.md](docs/design/01-request.md) | 背景・ゴール・KPI・ペルソナ・ジャーニー、§6 制約と技術前提（版の正） | U-, J- |
| [02-requirements.md](docs/design/02-requirements.md) | 機能一覧、業務ルール、受入基準、スコープ、非機能要件、用語集 | F-, R-, AC-, N- |
| [03-screens.md](docs/design/03-screens.md) ＋ モック `frontend/`（タグ `mock-agreed`） | 画面・要素・状態・文言・Scope による違い。見た目の正はモック | S-, NAV |
| [04-data-model.md](docs/design/04-data-model.md) | テーブル・列・制約・インデックス・初期データ・マイグレーション方針 | T-01〜T-11 |
| [05-api-ipo.md](docs/design/05-api-ipo.md) | 共通の規約（認証・認可・CSRF・エラー形式・ログ）、操作ごとの IPO、AI 抽出の呼び方（§5） | API-01〜API-34, JOB-01 |
| [06-infrastructure.md](docs/design/06-infrastructure.md) | 環境、ネットワーク、設定と秘密情報、CI/CD、デプロイ・ロールバック、監視 | ENV-, FN- |
| [07-verification-design.md](docs/design/07-verification-design.md) | テストのレベルと道具、テストデータ、テストケース | TC- |
| [docs/decisions/](docs/decisions/) | ADR-001〜006 | ADR- |

## Tech Stack

技術前提は 01 §6 のとおり。要点は次の5つ。

- **frontend**: Vite + React 19 + TypeScript の SPA。react-router-dom、Material UI v9 + emotion、TanStack Query v5 を使う。API クライアントは orval で `backend/openapi.json` から生成する
- **backend**: Python + FastAPI（uvicorn）。API・サービス・リポジトリの3層構成で、SQLAlchemy 2・psycopg 3・Alembic・Pydantic を使う。認証は PyJWT（HS256）と pwdlib[argon2]（05 §0.2）
- **DB**: PostgreSQL 18。ローカルは Docker Compose、本番は RDS
- **AI 抽出**: Anthropic の Claude API の `claude-haiku-5-5`（Messages API、Structured Outputs。05 §5、ADR-008）。02 §6 #5 は 2026-10-31 に許可。**本番を HTTPS にするまでは、架空のサンプルだけを扱い、実際の議事録を送らない**
- **テスト**: Vitest・React Testing Library・MSW（frontend）、pytest（backend）、Playwright と @axe-core/playwright（E2E）

インフラは Terraform（`infrastructure/`。構築済み）、CI/CD は GitHub Actions。

**版**: 選んだ版はロックファイルが正。
- frontend: 選定済み（`frontend/package-lock.json`、ADR-001）
- backend と、frontend にあとから足すもの（orval・Vitest・MSW・Playwright など）: 入れるときにレジストリと公式のリリース情報を確かめ、互換性のある中でいちばん新しい安定版を選ぶ。選んだ版は 01 §6「選定した版」に書く。最新から下げたときは理由を ADR に残す
- backend の型チェックの道具: mypy（strict、pydantic のプラグイン）。task 1 で選んだ（06 §5 の指定）

## Commands

各コミットの前に、下のチェックをすべて流す。CI（`.github/workflows/ci.yml`）も同じものを流す。チェックはすべて報告だけのモードで動かし、自動修正はしない。

```bash
# frontend（cd frontend）
npm ci
npm run lint                  # oxlint
npx tsc -b                    # 型チェック
npm test                      # Vitest（src の単体と tests/integration）
npm run api:generate && test -z "$(git status --porcelain -- src/api/generated)"   # orval の生成に差分なし
npm run build                 # tsc -b && vite build
npm run dev                   # http://localhost:5173/（/api は localhost:8000 へ中継）

# backend（cd backend）
uv sync --locked
uv run ruff check .
uv run ruff format --check .
uv run mypy .                 # 型チェック
uv run pytest tests/unit      # DB なし
uv run pytest tests/integration   # PostgreSQL 18 の実物が要る（Docker Compose か CI の service container）
uv run python -m app.export_openapi && git diff --exit-code openapi.json   # OpenAPI に差分なし

# ローカルの起動（ENV-01、06 §2）。初回は .env.example を .env に写して DATABASE_PASSWORD を入れる
docker compose up -d          # PostgreSQL 18（5432）と backend（8000、コードを直すと自動で再起動）
docker compose exec backend alembic upgrade head   # マイグレーション（04 §7）
# ログインする利用者を入れる（FN-02。名簿は docs/samples/ の架空のもの。仮パスワードは自分で決め、リポジトリに書かない — N-08）
#   docker compose exec -e ONEOFF_INPUT='{"users":[{"name":…,"email":…,"isPm":…,"isAdmin":…,"callNames":[…],"temporaryPassword":…}]}' backend python -m app.oneoff.initial_users

# E2E（cd e2e）                                                          ※ task 26 で追加
npx playwright test           # J-01〜J-04 のハッピーパスと axe の検査（07 §4.1）

# infrastructure（cd infrastructure）
terraform fmt -check -recursive
terraform validate
```

`※` の付いた行は、その task が入るまではまだ動かせない。

**凍結した設計の扱い**: モックは UI シェル（製品の frontend そのもの）なので、ほかのコードと同じくすべてのチェックの対象にする。凍結したモックとの照合は、タグ `mock-agreed` と比べて行う（07 §4b）。

## Project Structure

```
frontend/                 → 製品の frontend。凍結したモック（UI シェル）をそのまま使う
  src/App.tsx             → ルーティング（S-01〜S-14 のパスは 03 §1 のとおり。変えない）
  src/pages/              → 画面（既存のファイルを使う。新しい画面ファイルを並べて作らない）
  src/components/         → 共通の部品（既存）
  src/theme/              → トークンとテーマ（既存。03 §3）
  src/api/                → orval の生成物（手で編集しない）と、共通ヘッダ（X-Requested-With: fetch）の設定
  src/mock/               → モックアダプタ。画面ごとに src/api の呼び出しへ置き換え、最後に取り除く
  src/review/             → 確認用メニュー。data-review-aid の要素と fixtures.ts とあわせて、実装のときに取り除く（03 §3）
  tests/integration/      → 画面の結合テスト（Vitest + RTL + MSW）
backend/
  app/api/                → FastAPI のルーター（05 の operationId と一致させる）。共通エラー形式・CSRF・認証の依存
  app/services/           → 業務ルール（R-）、照合と期限の計算（05 §5.3）、AI 抽出
  app/repositories/       → SQLAlchemy のデータアクセス
  app/models/             → SQLAlchemy のモデル（04 のテーブル定義のとおり）
  app/schemas/            → Pydantic（camelCase の alias）
  alembic/                → マイグレーション（04 §7。新旧どちらのアプリでも動く形で書く）
  openapi.json            → 書き出してコミットする OpenAPI（orval の入力）
  tests/unit/             → DB なしの単体テスト（07 §3）
  tests/integration/      → TestClient と PostgreSQL の実物で行う結合テスト
e2e/                      → Playwright（j01〜j04.spec.ts、visual/）
infrastructure/           → Terraform（構築済み。担当 B が手元で apply する）
docker-compose.yml        → ENV-01（PostgreSQL 18 と backend）
.github/workflows/        → CI（ci.yml）。CD は main へのマージで動く（06 §5）
docs/design/              → 設計書（正）
docs/decisions/           → ADR
tasks/                    → plan.md・todo.md
```

## Code Style

各ディレクトリの既存の書き方に合わせる。frontend の手本は凍結したモックのコード。

- **frontend**
  - MUI v9 の書き方を使う（`sx`、`slotProps`。ADR-001）
  - 色と余白は `src/theme/tokens.ts` のトークンから取り、直接の値を書かない
  - 画面のコメントには画面 ID（S-xx）と要素 ID を残す
  - サーバーの状態は TanStack Query で扱う
  - エラーは、`error.code` と `details` から 03 の文言を選んで出す（サーバーは日本語の文言を返さない。05 §0.5）
- **backend**
  - Ruff に従う
  - JSON は camelCase、Python の中は snake_case（Pydantic の alias。05 §0.1）
  - 層の向きは api → services → repositories の一方向
  - 「現在時刻」は関数として注入し、テストから差し替えられるようにする（07 §0.3）
  - ルーターは、05 の operationId と同じ名前の関数で書く

```python
@router.patch("/items/{item_id}", operation_id="updateItem", response_model=ItemOut)
def update_item(
    item_id: UUID,
    body: ItemPatch,
    user: User = Depends(current_user),      # 05 §0.2 の有効の判定とスライド
    _: None = Depends(require_csrf_header),  # 05 §0.4
    service: ItemService = Depends(item_service),
) -> ItemOut:
    # 参加者の判定は service の中で行い、存在しない・参加していないは同じ E-FORBIDDEN（05 §0.3）
    return service.update(item_id, body, actor=user)
```

- **コメント・識別子・コミットメッセージ**: これまでの運用に従う（コードとコミットは英語、文書は日本語）

## Testing Strategy

[07-verification-design.md](docs/design/07-verification-design.md) §0 のとおり。

- **テストのレベル**: 単体（pytest・Vitest）、結合（PostgreSQL の実物を使う。DB はモックにしない）、frontend の結合（MSW）、E2E（Playwright と axe）、見た目の一致（07 §4b）、手動（07 §4.2）
- **テストデータ**: SEED-BASE（07 §0.4）。「今日」は 2026-10-19 に固定する（07 §0.3）
- **Scope ごとのテスト**: 各 Scope を実装するとき、その Scope の TC- を流す。Scope 1 では、Scope 2 の要素が出ないことを TC-SC-01〜08 で確かめる
- **書く順番**: 受入基準（AC-）ごとに、対応する TC- を先に書いて落ちることを確かめてから実装する（test-driven-development）
- **カバレッジ**: 率の目標は置かない。07 §1 のカバレッジ表の TC- がすべて緑になることを基準にする
- **テスト用のパスワード**: テストのコードの中だけに置き、設定ファイルや文書に書かない（N-08）

## Boundaries

- **Always**
  - コミットの前に Commands のチェックをすべて流す
  - API の入出力・エラーは 05 のとおりにする
  - 画面の文言・配置は 03 とモックのとおりにする
  - 認可は 05 §0.3 の判定を、すべての操作で行う
  - ログに、原文・氏名・メールアドレス・パスワード・JWT を出さない（05 §0.9、N-09）
  - 架空のデータだけを使う
- **Ask first**
  - 設計書（01〜07）や凍結したモックの見た目に変更が要るとき（凍結後の変更として、文書を先に直す）
  - 依存を足すとき（版の選び方は Tech Stack のとおり）
  - CI の設定を変えるとき
  - `infrastructure/` を変えるとき（担当 B が手元で plan と apply をする）
  - マイグレーションで、列を外す・型を変えるとき
- **Never**
  - 秘密情報（`.env`、キー、仮パスワード）をコミットする
  - 本番を HTTPS にする前に、実際の議事録を外部 AI に送る（02 §6 #5 の条件、ADR-008）
  - 本番（ENV-02）に実際の議事録を入れる
  - 落ちるテストを許可なく消す・飛ばす
  - Scope 2 の操作を Scope 1 の OpenAPI に載せる
  - orval の生成物を手で直す
  - タグ `mock-agreed`・`design-frozen` を動かす

## Success Criteria

- **Scope 1 の完了**
  - F-01〜F-16 と API-28 の受入基準について、07 §1 のカバレッジ表に対応する TC- がすべて緑
  - TC-SC-01〜08 が緑
  - TC-E2E-01〜04 の Scope 1 の部分が CI で緑
  - 見た目の一致（07 §4b）の Scope 1 の画面を、2名で判定済み
  - TC-SMOKE-1〜4 が本番で通る
  - 手動の TC-07-AI は、02 §6 #5 の許可の後で行う（許可が出るまでは AI 抽出を無効のまま、手入力で確定まで進める）
- **Scope 2・Scope 3 の完了**: その Scope の TC- がすべて緑
- **非機能要件**: N- ごとに 07 §1「非機能要件の検証」の TC-N- が通る（N-01 は2秒以内、N-03 は120秒以内、N-10 は axe の検査で違反なし など）
- **デプロイ**: `main` へのマージで 06 §5 の手順 1〜6 が通る

## Open Questions

1. **ゲート3と設計凍結の合意の範囲**: どちらも記録上は「利用者の合意」で、ゲート1・2のようなチームの合意の記録がない。チームとして追認するかの確認
2. **索引の小さな食い違い**: 索引（README §1）の 05 の行が「API-01〜API-33」のまま（実際は API-34 まで）
3. **TypeScript 7 系**: 実装を始めるときに、7 系へ上げられるかを確かめ直す（ADR-001）。上げないときは理由を ADR に残す
4. **02 §6 #5（外部 AI への原文送信の可否）**: クライアントの確認待ち。凍結の例外で、実装は AI 抽出の有効・無効の両方に対応する
