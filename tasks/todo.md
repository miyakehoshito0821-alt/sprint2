# Tasks: 議事録タスク抽出アシスタント

> 計画は [plan.md](plan.md)、spec は [SPEC.md](../SPEC.md)。設計の正は `docs/design/`。
> 各 task の完了の条件には、受入基準に加えて、SPEC の Commands のチェックがすべて通ることを含む。
> 「CI 変更あり」と書いた task は、着手の前に利用者に確認する（SPEC の Boundaries）。

---

## Phase 1: 土台

### - [x] Task 1: backend の土台

**Description:** `backend/` を uv のプロジェクトとして作る。FastAPI のアプリ、環境変数から読む設定（06 §4）、死活確認（API-34）、Ruff、型チェックの道具、pytest、ローカルの Docker Compose（PostgreSQL 18 と backend）を揃える。版は、入れる時点でレジストリと公式のリリース情報を確かめて選ぶ。

**Acceptance criteria:**
- [x] `docker compose up -d` で PostgreSQL 18 と backend が立ち上がる。`GET http://localhost:8000/api/health` が DB に接続できれば 200 `{status:"ok"}`、できなければ 503 `E-UNAVAILABLE` を返す（API-34）
- [x] `uv run ruff check .`・`uv run ruff format --check .`・型チェック・`uv run pytest` が通る
- [x] 選んだ版を 01 §6「選定した版」に書く。型チェックの道具を SPEC の Commands に書く

**Verification:**
- [x] Tests pass: `cd backend && uv run pytest`（API-34 の 200 と 503）
- [x] Manual check: `curl localhost:8000/api/health`

**Dependencies:** None

**Design references:** API-34, ENV-01（06 §2）, 06 §4, 01 §6, TC-C の死活確認の行（07 §2.29）

**Files likely touched:** `backend/pyproject.toml`, `backend/uv.lock`, `backend/app/main.py`, `backend/app/config.py`, `backend/app/api/health.py`, `docker-compose.yml`, `backend/Dockerfile.dev`, `backend/tests/integration/test_health.py`, `.gitignore`（`.env`）

**Estimated scope:** M（ファイルは多いが、ほとんどが設定）

---

### - [x] Task 2: 認証と設定のテーブル（T-01〜T-04）

**Description:** SQLAlchemy 2 のモデルと Alembic の最初のマイグレーションで T-01 users、T-02 user_call_names、T-03 auth_sessions、T-04 system_settings（初期の1行を含む。04 §5）を作る。DB への接続とセッションの依存も作る。

**Acceptance criteria:**
- [x] `alembic upgrade head` で4つのテーブルが 04 §3 のとおり（列・型・CHECK・UNIQUE・インデックス）にでき、T-04 に `ai_extraction_enabled = false` の1行が入る
- [x] TC-U-01・TC-U-05 が通る（制約を DB に直接 INSERT して確かめる）
- [x] `alembic downgrade base` から `upgrade head` に戻せる（ローカルだけ）

**Verification:**
- [x] Tests pass: `cd backend && uv run pytest tests/unit tests/integration`
- [x] Manual check: `psql` で `\d users` などを 04 と見比べる

**Dependencies:** Task 1

**Design references:** T-01〜T-04, 04 §0・§4・§5・§7, R-08-1, AC-08-1, TC-U-01, TC-U-05

**Files likely touched:** `backend/app/db.py`, `backend/app/models/auth.py`, `backend/alembic.ini`, `backend/alembic/env.py`, `backend/alembic/versions/0001_auth.py`, `backend/tests/conftest.py`

**Estimated scope:** M

---

### - [x] Task 3: API の共通規約

**Description:** すべての操作が使う共通部を作る。共通エラー形式と例外ハンドラ（422 を `E-VALIDATION` と §0.7 の rule に変える）、CSRF の依存（`X-Requested-With: fetch`）、camelCase の Pydantic の基底、文字数の数え方と前後の空白の除去、ログの共通部（05 §0.9）、`openapi.json` の書き出しコマンド。

**Acceptance criteria:**
- [x] 05 §0.5〜§0.7 の形でエラーが返る。ヘッダの無い書き込みは処理の前に 403 `E-CSRF`
- [x] `uv run python -m app.export_openapi` で `backend/openapi.json` が書き出され、コミットしたものと差分が無い
- [x] TC-C-01〜07 のうち、この task で作るもの（エラー形式・CSRF）と TC-U-17（BE 側）が通る

**Verification:**
- [x] Tests pass: `cd backend && uv run pytest`
- [x] Manual check: `openapi.json` の operationId が 05 §1 と同じ綴り

**Dependencies:** Task 1

**Design references:** 05 §0.1・§0.4〜§0.7・§0.9, N-09, N-14, TC-C-01〜07, TC-U-17

**Files likely touched:** `backend/app/api/errors.py`, `backend/app/api/deps.py`, `backend/app/schemas/base.py`, `backend/app/logging.py`, `backend/app/export_openapi.py`, `backend/openapi.json`

**Estimated scope:** M

---

### - [x] Task 4: frontend のテストの土台と TypeScript 7 の再確認

**Description:** Vitest・React Testing Library・MSW を入れ、`npm test` を足す。ADR-001 の宿題として、TypeScript 7 系に上げられるか（Vite・プラグイン・型定義との組み合わせ）を確かめ、結果を ADR-001 に追記する。

**Acceptance criteria:**
- [x] `npm test` で Vitest が動き、MSW を使った見本のテストが1件通る（`frontend/tests/integration/`）
- [x] TC-U-17（FE 側。`[...text].length`）が通る
- [x] TypeScript の版の判断（上げる／6 系のまま）と理由を ADR-001 に書く。選んだ版を 01 §6 に書く
- [x] CI の frontend のジョブで、`npm test` と `npx tsc -b` が動く（CI 変更あり）

**Verification:**
- [x] Tests pass: `cd frontend && npm test`
- [x] Build succeeds: `cd frontend && npm run build`

**Dependencies:** None

**Design references:** 07 §0.1, TC-U-17, ADR-001, 06 §5

**Files likely touched:** `frontend/package.json`, `frontend/package-lock.json`, `frontend/vite.config.ts`（test の設定）, `frontend/tests/setup.ts`, `.github/workflows/ci.yml`, `docs/decisions/ADR-001-frontend-scaffold-versions.md`

**Estimated scope:** M

---

### - [x] Task 5: orval の生成クライアントと Vite の中継

**Description:** orval を入れ、`backend/openapi.json` から `frontend/src/api/` に TanStack Query のクライアントを生成する。共通ヘッダ `X-Requested-With: fetch` と、`credentials` の扱いを fetch の mutator で付ける。`npm run dev` で `/api` を `localhost:8000` に中継する。

**Acceptance criteria:**
- [x] `npm run api:generate` で生成でき、生成し直しても `git diff` に差分が出ない
- [x] 生成した `getHealth` を MSW で返したテストが通る。書き込みの操作にヘッダが付くことをテストで確かめる
- [x] CI に orval の差分チェックと backend の OpenAPI の差分チェックを足す（CI 変更あり）

**Verification:**
- [x] Tests pass: `cd frontend && npm test`
- [x] Manual check: `npm run dev` と `docker compose up` で、ブラウザから `/api/health` が返る

**Dependencies:** Task 3, Task 4

**Design references:** 01 §6（orval）, 05 §0.1・§0.4, 06 §2（ENV-01 の中継）, 06 §5

**Files likely touched:** `frontend/orval.config.ts`, `frontend/src/api/fetcher.ts`, `frontend/src/api/`（生成物）, `frontend/vite.config.ts`, `frontend/package.json`, `.github/workflows/ci.yml`

**Estimated scope:** M

---

### - [x] Task 6: 時計の注入と SEED-BASE のフィクスチャ

**Description:** backend の「現在時刻」を依存として注入できるようにし、テストでは 2026-10-19（Asia/Tokyo）に固定する。SEED-BASE（07 §0.4）のうち、この時点で作れる部分（利用者 U1〜U8 と呼ばれ方）を pytest のフィクスチャにする。会議体（M1〜M3）は task 14 で足す。

**Acceptance criteria:**
- [x] サービスは `datetime.now()` を直接呼ばず、注入した時計を使う（ruff のルールか grep で確かめる）
- [x] 結合テストは、ケースごとに空の DB に SEED-BASE を入れて始まる
- [x] テスト用のパスワードはテストのコードの中だけにある（N-08）

**Verification:**
- [x] Tests pass: `cd backend && uv run pytest`

**Dependencies:** Task 2

**Design references:** 07 §0.3・§0.4, N-08

**Files likely touched:** `backend/app/clock.py`, `backend/tests/conftest.py`, `backend/tests/seed.py`

**Estimated scope:** S

---

### - [x] Task 7: OpenAI への最初の接続

**Description:** AI 抽出が使うクライアントを、機能より先に作る。ExtractionResult（05 §5.3）の Pydantic モデルと、`client.responses.parse(..., text_format=ExtractionResult, store=False)` を115秒のタイムアウトで呼ぶ関数を作り、失敗を E-AI-FAILED・E-AI-TIMEOUT・キーなしに分ける。SDK の書き方は、書く前に公式ドキュメントで確かめ、URL をコミットメッセージに残す。

**Acceptance criteria:**
- [x] テストでは SDK をモックにして、成功・例外・refusal・incomplete・検証失敗・タイムアウト・キーなしの7通りが正しく分かれる
- [x] 送るのは指示（05 §5.2）・開催日と曜日・原文だけで、名簿を送らない（テストで確かめる）
- [x] 手元で架空のサンプル1件を使って実際に呼ぶコマンドがあり、`OPENAI_API_KEY` が無いときは「キーなし」と報告して終わる

**Verification:**
- [x] Tests pass: `cd backend && uv run pytest tests/unit`
- [x] Manual check（利用者が実行。架空のサンプルだけ）: `cd backend && OPENAI_API_KEY=... uv run python -m app.ai.try_extract "../docs/samples/プロダクト定例_2026-09-22.txt" 2026-09-22`

**Dependencies:** Task 3

**Design references:** 05 §5・§5.1〜§5.3, F-07, R-07-8, N-03, N-08, 02 §6 #5

**Files likely touched:** `backend/app/ai/schema.py`, `backend/app/ai/client.py`, `backend/app/ai/prompt.py`, `backend/app/ai/try_extract.py`, `backend/tests/unit/test_ai_client.py`

**Estimated scope:** M

### Checkpoint A: 土台
- [ ] SPEC の Commands のうち、ここまでで動くものがすべて通る
- [ ] `docker compose up` と `npm run dev` で、ブラウザから `/api/health` に届く
- [ ] 利用者に確認してから次へ進む

---

## Phase 2: 歩く骸骨（本番まで）

> task 8〜10 は担当 B（06 の運用者）と一緒に進める。インフラの apply は担当 B が手元で行う（06 §5）。

### - [x] Task 8: 本番用のイメージ

**Description:** backend（uvicorn）と frontend（ビルドした SPA を nginx で配る）の本番用 Dockerfile を作る。nginx の設定は 06 §1 のとおり（`/api/` を `localhost:8000` へ中継、`proxy_read_timeout 130s`、`client_max_body_size 2m`、SIGTERM で処理中のリクエストを終えてから止まる）。

**Acceptance criteria:**
- [x] x86_64 で2つのイメージがビルドでき、手元で2つを並べて動かすと `/` が SPA、`/api/health` が 200 を返す
- [x] 2MB を超える本文は nginx が 413 で断る
- [x] イメージに `.env` や秘密情報が入っていない

**Verification:**
- [x] Manual check: `docker build` と `docker run` で上の3点

**Dependencies:** Task 1, Task 5

**Design references:** 06 §1（nginx・FastAPI コンテナ）, 06 §5 手順 1, N-03, ゲート3 G3-7

**Files likely touched:** `backend/Dockerfile`, `backend/.dockerignore`, `frontend/Dockerfile`, `frontend/Dockerfile.dockerignore`, `frontend/nginx.conf`, `frontend/nginx-graceful.sh`

**Estimated scope:** S

---

### - [x] Task 9: CD のワークフローとロールバック

**Description:** `main` へのマージで 06 §5 の手順 1〜6 を流すワークフローを作る。手順は、イメージのビルド、ECR への push、FN-01（マイグレーション）、タスク定義のイメージタグの更新、ECS サービスの更新、疎通確認（TC-SMOKE-1〜4）。コミット SHA を渡して手順 4〜6 をやり直す、手動のロールバックのワークフローも作る。アクションはコミット SHA でピン留めする。

**Acceptance criteria:**
- [x] `main` へのマージで本番まで届き、TC-SMOKE-1〜3 が通る（確認 4 は task 11 で足す。2026-10-30 利用者が判断）
- [x] FN-01 が失敗したら、サービスを更新せずに止まる
- [x] ロールバックのワークフローで、前の SHA に戻せる（担当 B が1回試す）

**Verification:**
- [x] Manual check: 担当 B と一緒に、`dev` → `main` の PR で1回デプロイし、TC-SMOKE-1〜4 の結果を索引 §5 に記録する

**Dependencies:** Task 8（担当 B による OIDC のロールと ECR の用意）

**Design references:** 06 §3（GitHub Actions の権限）, 06 §5, 06 §8, FN-01, TC-SMOKE-1〜4

**Files likely touched:** `.github/workflows/deploy.yml`, `.github/workflows/rollback.yml`, `scripts/deploy/`（smoke・migrate・deploy-service・render-task-definition とそのテスト）, `infrastructure/github_oidc.tf`（`sub` の形）

**状況（2026-10-30）:** ワークフローとスクリプトはできた（actionlint・shellcheck・terraform validate・render のテスト・手元のコンテナへの smoke が通る）。本番で流すには担当 B の作業が要る: (1) `infrastructure/` の OIDC の変更を plan・apply (2) リポジトリの Variables に `AWS_DEPLOY_ROLE_ARN`・`ALB_DNS_NAME` を登録 (3) README「First build」の手順でサービスを動かす（`desired_count = 1`）。そのあと `dev` → `main` で1回デプロイして、上の受入基準を確かめてから完了にする

**Estimated scope:** M（CI 変更あり）

---

**完了（2026-10-31）:** 担当 B が完了を了承した。`dev` → `main` のデプロイは PR #27（09:34）と PR #35（14:43）の2回とも成功し、どちらも TC-SMOKE-1〜4 が ok（索引 §5）。ロールバックのワークフロー（`rollback.yml`）は、Actions に実行の記録が無い（担当 B の了承で完了とした）

### - [x] Task 10: 使い捨てのタスク FN-02・FN-03

**Description:** 初期アカウントの登録（FN-02）と、パスワードの再設定・利用者の追加（FN-03）を、backend のコマンドとして作る。どちらも `ONEOFF_INPUT` の JSON を読む。あわせて、担当 B だけが手動で起動できるワークフローを作る。仮パスワードはハッシュにして保存し、ログには出さない。

**Acceptance criteria:**
- [x] FN-02 は、1件でも誤り（管理者0名、仮パスワードの重複、12文字未満など）があれば何も書かずに終わる。正しければ T-01（must_change_password = true）と T-02 に書く。TC-02-* が通る
- [x] FN-03 の reset は T-01 を更新して T-03 を失効させる。add は API-27 と同じ規則で書く
- [x] ログに仮パスワード・メールアドレスが出ないことをテストで確かめる

**Verification:**
- [x] Tests pass: `cd backend && uv run pytest tests/integration/test_oneoff.py`
- [x] Manual check: 担当 B が本番で FN-02 を1回流し、8名でログインできることを確かめる（task 11 の後）

**Dependencies:** Task 2, Task 6, Task 9

**Design references:** FN-02, FN-03, F-02, AC-02-1〜AC-02-5, 02 §6 #14, 06 §11, N-06, N-08, TC-02-*

**Files likely touched:** `backend/app/oneoff/`（inputs・initial_users・user_admin）, `backend/app/security/passwords.py`, `backend/tests/`（unit/test_oneoff_input.py・integration/test_oneoff.py）, `.github/workflows/oneoff.yml`, `scripts/deploy/run-oneoff.sh`, `infrastructure/`（ecs.tf のコマンド・github_oidc.tf の RunTask）

**状況（2026-10-30）:** 処理とワークフローはできた（テスト・本番用イメージでの実行・actionlint・shellcheck・terraform validate が通る）。TC-02-01 のうち「仮パスワードで API-01 が 200」は task 11 で確かめた（2026-10-31）。本番で流すには、task 9 の担当 B の作業に加えて、この PR の `infrastructure/` の変更の apply と、Variables `OPERATOR_GITHUB_LOGIN` の登録が要る。下の手動の確認が済んだら完了にする

**Estimated scope:** M（CI 変更あり）

**完了（2026-10-31）:** 担当 B が本番で FN-02（initial-users）を流し（09:41、終了コード 0）、完了を了承した

### Checkpoint B: 本番まで通った
- [x] 本番で TC-SMOKE-1〜3 が通る（TC-SMOKE-4 は task 11 で足し、Checkpoint C で確かめる）
- [x] 利用者と担当 B に確認してから次へ進む

---

## Phase 3: Scope 1 の縦切り

> 各 BE の task は、`backend/openapi.json` を更新してコミットする。05 §0.3 の認可を、すべての操作で行う。
> 各 FE の task は、対応する画面のアダプタの呼び出しを生成クライアントに置き換える。見た目のコードは触らない（03 §3）。

### - [x] Task 11: F-01 ログイン・ログアウト（BE）

**Description:** API-01（ロックを含む）・API-02・API-03・JOB-01 と、05 §0.2 の Cookie・有効の判定・スライドを作る。パスワードのハッシュは pwdlib[argon2]、JWT は PyJWT（書く前に公式ドキュメントで確かめる）。

**Acceptance criteria:**
- [x] TC-01-* と TC-U-03・TC-U-04 が通る（TC-02-01 の「FN-02 で登録した仮パスワードで API-01 が 200、`mustChangePassword: true`」も、task 10 から引き継いでここで確かめる）（ロックは5回目で15分、7日の操作なしで無効）
- [x] ログインの失敗が 05 §0.9 の形でログに残り、メールアドレスはマスクされている
- [x] 401 で Cookie が消える
- [x] `scripts/deploy/smoke.sh` に確認 4（TC-SMOKE-4: 未登録の架空のアドレスで API-01 → 401 `E-LOGIN-FAILED`）を足す（task 9 から。06 §8）

**Verification:**
- [x] Tests pass: `cd backend && uv run pytest -k "auth or login"`

**Dependencies:** Task 3, Task 6

**Design references:** F-01, API-01〜03, JOB-01, T-01, T-03, 05 §0.2, R-01-*, N-06, N-09, TC-01-*, TC-U-03, TC-U-04

**Files likely touched:** `backend/app/api/auth.py`, `backend/app/services/auth.py`, `backend/app/repositories/users.py`, `backend/app/repositories/auth_sessions.py`, `backend/tests/integration/test_auth.py`, `backend/openapi.json`

**状況（2026-10-31）:** できた。TC-01-06・TC-01-09 は API-24 がまだ無いため API-03 で確かめた（05 の表でも API-03 は TC-01-06 で確かめる）。TC-02-01 の API-01 の部分も通った。本番での確認 4 は、task 9 のデプロイのときに疎通確認として流れる

**Estimated scope:** M

---

### - [x] Task 12: F-01 ログイン・ログアウト（FE）

**Description:** S-01 のログインと NAV のログアウト、ログイン状態の確認（API-03）を生成クライアントに置き換える。401 を受けたら S-01 に移す仕組みを共通部に置く。

**Acceptance criteria:**
- [x] TC-01-* の結合 FE の行が通る（エラー文言は 03 S-01 のとおり）
- [x] どの画面でも、401 を受けたら S-01 に移る
- [ ] 手元で、SEED のアカウントでログインとログアウトができる

**Verification:**
- [x] Tests pass: `cd frontend && npm test`
- [ ] Manual check: `npm run dev` で S-01 → S-03 → ログアウト

**Dependencies:** Task 5, Task 11

**Design references:** F-01, S-01, NAV, API-01〜03, 05 §0.6（E-UNAUTHORIZED・E-LOGIN-FAILED・E-LOGIN-LOCKED）, TC-01-*, モック `mock-agreed` の S-01

**Files likely touched:** `frontend/src/pages/LoginPage.tsx`, `frontend/src/mock/session.tsx`（実 API の認証状態へ置き換え）, `frontend/src/components/AppLayout.tsx`, `frontend/src/api/errors.ts`, `frontend/tests/integration/login.test.tsx`

**状況（2026-10-31）:** 実装とテストはできた。手元で、使い捨ての DB に FN-02 で1名を入れ、Vite の中継を通して API-01 → API-03 → API-02 → API-03 が 401 になることを確かめた。ブラウザでの手動の確認（下の2つ）は利用者が行なう。置き換えの途中は、まだモックの画面に、同じメールアドレスのモックの利用者を渡す（task 25 で外す）。確認用メニューの利用者の切替と S-01 の確認用の欄は、実 API のログインでは動かないため、この task で外した（2026-10-31 利用者が判断）。初回ログインの利用者の S-02 は task 13 で実 API につないだ

**Estimated scope:** M

---

### - [x] Task 13: F-03 パスワード変更と初回の強制

**Description:** API-04（本人のほかのログイン状態の失効を含む）と、`must_change_password` の利用者に API-02・03・04 だけを許す判定（E-PASSWORD-CHANGE-REQUIRED）を作る。S-02 を置き換え、403 で S-02 に移す。

**Acceptance criteria:**
- [x] TC-03-* が通る（12文字以上、現在のパスワードの不一致、仮パスワードと同じものの拒否）
- [x] 初回ログインの利用者は、S-02 以外の画面に行けない

**Verification:**
- [x] Tests pass: `cd backend && uv run pytest -k password` と `cd frontend && npm test`

**Dependencies:** Task 12

**Design references:** F-03, S-02, API-04, R-03-*, AC-03-1〜AC-03-4, 05 §0.2, TC-03-*

**Files likely touched:** `backend/app/api/me.py`, `backend/app/services/auth.py`, `backend/tests/integration/test_password.py`, `frontend/src/pages/PasswordPage.tsx`, `frontend/tests/integration/password.test.tsx`

**状況（2026-10-31）:** できた。TC-03-03 は、API-24・06・07 がまだ無いため、テストの中だけで `current_user` を使う操作を足して確かめた（それらの操作は task 14・22 で `current_user` を使う）。TC-03-07（ほかの端末のログインの失効）も通った

**Estimated scope:** M

---

### - [x] Task 14: F-04・F-05 会議体と参加者・アクセス制御（BE）

**Description:** T-05・T-06 のマイグレーションと、API-05・06・07・08・09・11 を作る。05 §0.3 の参加者の判定と役割の判定を、共通の依存にする。SEED-BASE に会議体 M1〜M3 を足す。

**Acceptance criteria:**
- [x] TC-04-*・TC-05-* と TC-U-06 が通る（存在しない ID と参加していない会議体は同じ 403）
- [x] 未完了の ToDo の担当者を外そうとすると E-PARTICIPANT-HAS-OPEN-TODOS（ToDo のテーブルは task 17 で入るので、この判定のテストは task 17 で足す）
- [x] API-11 は会議の中身を返さない

**Verification:**
- [x] Tests pass: `cd backend && uv run pytest -k "meeting or access"`

**Dependencies:** Task 11

**Design references:** F-04, F-05, API-05〜09, API-11, T-05, T-06, 05 §0.3, R-00-*, R-04-*, R-05-*, N-07, TC-04-*, TC-05-*, TC-U-06

**Files likely touched:** `backend/alembic/versions/0002_meetings.py`, `backend/app/models/meetings.py`, `backend/app/api/meetings.py`, `backend/app/services/meetings.py`, `backend/tests/integration/test_meetings.py`, `backend/openapi.json`

**状況（2026-10-31）:** task 17 で E-PARTICIPANT-HAS-OPEN-TODOS と API-06 の件数を足し、完了にした。T-05・T-06、API-05〜09・11、SEED-BASE の M1〜M3 ができた。TC-04-* のうち開催回・項目が要る部分（TC-04-01・02・04・05 の API-07・API-06 以外、TC-04-06・08・09）は、T-07・T-10 を作る task 17・22 で足す。**E-PARTICIPANT-HAS-OPEN-TODOS と API-06 の ToDo・未決事項の件数は T-10 が要るので task 17 に回した**（2 つ目の受入基準はそこで完了にする）。日本語の照合順は ICU の `ja-x-icu`

**Estimated scope:** M

---

### - [x] Task 15: F-04・F-05 会議体と参加者（FE）

**Description:** S-04（一覧と作成）・S-06（参加者の設定）・S-12（管理：会議体の設定）を置き換える。各画面の「権限なし」の状態を E-FORBIDDEN につなぐ。

**Acceptance criteria:**
- [x] TC-04-*・TC-05-* の結合 FE の行が通る
- [x] S-06・S-12 で、参加者の更新のエラー文言が 03 のとおりに人ごとに出る

**Verification:**
- [x] Tests pass: `cd frontend && npm test`
- [ ] Manual check: PM のアカウントで会議体を作り、参加者を変える

**Dependencies:** Task 12, Task 14

**Design references:** F-04, F-05, S-04, S-06, S-12, API-05〜09, API-11, TC-04-*, TC-05-*, モック `mock-agreed` の S-04・S-06・S-12

**Files likely touched:** `frontend/src/pages/MeetingsPage.tsx`, `frontend/src/pages/MeetingSettingsPage.tsx`, `frontend/src/pages/AdminPages.tsx`（S-12 の部分）, `frontend/src/components/ParticipantEditor.tsx`, `frontend/tests/integration/meetings.test.tsx`

**状況（2026-10-31）:** S-04・S-06・S-12 を実 API につないだ。TC-04-07、TC-05-01〜04・07 の FE の行が通る（TC-04-03 は S-05 なので task 21・23）。Scope 1 では S-04 の E-03・E-11 と S-06 の会議の終了（E-03〜E-07）を出さない（03）。**置き換えの途中は、S-04 → S-05 と S-05 → S-06 の移動が「権限なし」になる**（会議体の ID が実とモックで食い違うため。S-05〜S-09 を置き換える task 20〜23 で直る。2026-10-31 利用者が判断）。手動の確認（PM で会議体を作り、参加者を変える）は利用者が行なう

**Estimated scope:** M

---

### - [x] Task 16: F-08 AI 抽出の設定

**Description:** API-15・API-16 を作り、S-13 を置き換える。

**Acceptance criteria:**
- [x] TC-08-* が通る（初期は無効、システム管理者だけが変えられる、同じ値は 200 で変化なし）
- [x] S-13 の切り替えが実 API で動く

**Verification:**
- [x] Tests pass: `cd backend && uv run pytest -k ai_setting` と `cd frontend && npm test`

**Dependencies:** Task 14, Task 15

**Design references:** F-08, S-13, API-15, API-16, T-04, R-08-*, AC-08-1, TC-08-*

**Files likely touched:** `backend/app/api/settings.py`, `backend/tests/integration/test_ai_settings.py`, `backend/openapi.json`, `frontend/src/pages/AdminPages.tsx`（S-13 の部分）, `frontend/tests/integration/ai-settings.test.tsx`

**状況（2026-10-31）:** できた。TC-08-01・03・04・05 と TC-08-02 の API-16 の部分が通る。TC-08-02 の API-17 の部分は task 18 で足す。あわせて、日時の出力を 05 §0.1 の形（秒の小数なし）に直した

**Estimated scope:** S

### Checkpoint C: 会議体まで
- [ ] 手元で、ログイン → パスワード変更 → 会議体の作成 → 参加者の設定 → AI 抽出の設定ができる
- [ ] 本番で TC-SMOKE-1〜4 が通る
- [x] 利用者に確認してから次へ進む

**状況（2026-10-31）:** 利用者が判断して task 17 へ進んだ。手元の確認は利用者が行なう。本番の TC-SMOKE-1〜4 は、task 9・10 の担当 B の作業（OIDC の apply、Variables の登録、First build）のあとに行なう

---

### - [x] Task 17: 開催回の確定（API-20）

**Description:** T-07・T-08・T-10・T-11 のマイグレーションと API-20 を作る。開催回の作成から確定までを1つのトランザクションで行い、確定した人の記録と、持ち越しの加算（R-26 の Scope 1 で必要な部分）までを含める。画面が作った ID で二重送信を防ぐ（E-ALREADY-CREATED）。

- 補足（task 14 から）: API-09 の手順 4（E-PARTICIPANT-HAS-OPEN-TODOS）と、API-06 の `openTodoCount`・`overdueTodoCount`・`unresolvedOpenCount`（いまは 0 を返す。`app/api/meetings.py`）を、T-10 ができたここで足す。TC-04-06・08・09 もここで

**Acceptance criteria:**
- [x] TC-06-*・TC-09-*・TC-10-*・TC-11-* のうち API-20 の行と、TC-U-07・08・09・11・12・13 が通る
- [x] 原文の50,000文字は通り、50,001文字は E-VALIDATION になる（N-02）
- [x] task 14 で残した E-PARTICIPANT-HAS-OPEN-TODOS のテストが通る

**Verification:**
- [x] Tests pass: `cd backend && uv run pytest -k "confirm or session"`

**Dependencies:** Task 14

**Design references:** F-06, F-09, F-10, F-11, API-20, T-07, T-08, T-10, T-11, R-06-*, R-11-*, R-15-*, R-26-*, N-02, 05 §0.8, TC-06-*, TC-09-*, TC-10-*, TC-11-*, TC-U-07〜09, TC-U-11〜13

**状況（2026-10-31）:** できた。T-07・T-08・T-10・T-11 のマイグレーション（`0003`。T-09 は Scope 2）と API-20（`app/services/confirm.py`）。TC-06-01・02・03・05・06（API-20 の部分）・07・09・10、TC-09-01・04、TC-10-02（BE）・04（T-11 まで）・05・07、TC-11-01・02（DB まで）・03・04・05・10・12（DB まで）・13・14、TC-26-01〜05・07、TC-U-07・08・09・11・12・13 が通る。API-12・13・21・22・24 で読み返す部分は task 19・22 で足す。TC-04-06・08・09 と API-06 の件数もここで足した（TC-04-08 の API-25 は、task 22 まで DB を直接更新して代える）。参加者の判定は依存（`app/api/sessions.py` の `participant_meeting`）にして、本文の検証より先に 403 を返す。本文の形（型・形式・文字数・件数・重複）は Pydantic で確かめるので、形の誤りは手順 2〜4（ロック・E-MEETING-ENDED・E-ALREADY-CREATED）より先に 400 になる（画面からは起きない）

**Files likely touched:** `backend/alembic/versions/0003_sessions_items.py`, `backend/app/models/sessions.py`, `backend/app/api/sessions.py`, `backend/app/services/confirm.py`, `backend/tests/integration/test_confirm.py`, `backend/openapi.json`

**Estimated scope:** L（必要なら、マイグレーションとモデルを別の task に分ける）

---

### - [x] Task 18: F-07 AI 抽出（API-17）

**Description:** task 7 のクライアントを使って API-17 を作る。担当者の照合と期限の計算（05 §5.3）を関数として作り、候補の形に直して返す。AI 抽出が無効、またはキーが無いときは E-AI-DISABLED を返す。

- 補足（task 16 から）: TC-08-02 の API-17 の部分（API-16 で有効 → API-17 が 200、無効 → 409 `E-AI-DISABLED`）をここで足す

**Acceptance criteria:**
- [x] TC-07-* と TC-U-15・TC-U-16 が通る（SDK はモック）
- [x] 失敗・時間切れが 05 §0.9 の形でログに残り、原文はログに出ない
- [x] 終了した会議体では E-MEETING-ENDED

**Verification:**
- [x] Tests pass: `cd backend && uv run pytest -k extract`
- [ ] Manual check（利用者が手元で。架空のサンプルだけ）: TC-07-AI の手順の1件

**Dependencies:** Task 7, Task 16, Task 17

**Design references:** F-07, API-17, 05 §5・§5.3, R-07-*, N-03, N-09, TC-07-*, TC-U-15, TC-U-16, TC-07-AI

**状況（2026-10-31）:** できた。API-17（`app/api/extractions.py`・`app/services/extraction.py`）、05 §5.3 の照合と期限の計算（`app/services/matching.py`）。BE の TC-07-01・03〜09・11〜22（07・08・09 は BE の部分）、TC-U-15・16、TC-06-06 と TC-08-02 の API-17 の部分が通る。FE の行（TC-07-02・06・07・08・09・10）は S-08 を置き換える task 20 で足す。AI の呼び出しは依存 `get_extractor`（キーが無ければ None）で、テストは SDK の偽物を渡した `extract_candidates` に差し替える（失敗の分類は本物を通る）。TC-07-07 の115秒は SDK のタイムアウトで守り、テストは SDK が時間切れを返す形で確かめる。手動の確認（TC-07-AI の1件）は利用者が行なう

**Files likely touched:** `backend/app/api/extractions.py`, `backend/app/services/extraction.py`, `backend/app/services/matching.py`, `backend/tests/unit/test_matching.py`, `backend/tests/integration/test_extract.py`, `backend/openapi.json`

**Estimated scope:** M

---

### - [x] Task 19: 開催回の読み取り（API-12・13・21・23）

**Description:** 開催回の一覧、開催回の取得（Scope 1 では `rawText` と `candidates` を返さない）、外した候補の一覧、開催回の項目の一覧を作る。

**Acceptance criteria:**
- [x] TC-11-* のうち読み取りの行と、TC-SC-08 の API-13 の部分が通る
- [x] 参加していない会議体の開催回は 403

**Verification:**
- [x] Tests pass: `cd backend && uv run pytest -k "session_read"`

**Dependencies:** Task 17

**Design references:** F-10, F-11, API-12, API-13, API-21, API-23, T-07, T-11, TC-11-*, TC-SC-08

**状況（2026-10-31）:** できた。TC-04-01・02・05 の API-12・13・21・23 の部分、TC-06-09 の API-12、TC-10-04 の API-21、TC-11-02 の API-13、TC-11-08、TC-SC-08 の API-13 が通る。開催回の参加者の判定は依存 `participant_session`（ID が無い・形式違い・参加者でない、のどれも同じ 403）。05 §3 の Item は `app/api/items.py` に置き、task 22 の API-22・24・25 でも使う。Scope 2 の項目（API-12 の `createdBy`、API-13 の `rawText`・`candidates`、Item の `carryoverCount`）は返さない（05 §0.1）

**Files likely touched:** `backend/app/api/sessions.py`, `backend/app/services/sessions.py`, `backend/tests/integration/test_session_read.py`, `backend/openapi.json`

**Estimated scope:** S

---

### - [x] Task 20: S-07・S-08 の置き換え

**Description:** S-07（取り込み）と S-08（候補の確認・確定）を、実 API につなぐ。Scope 1 では下書きを保存しないため、S-07 の入力を画面の状態として S-08 に渡し、確定のときに API-20 で開催回を作る（03 S-07・S-08 の Scope による違い）。AI 抽出（API-17）・手入力・確定・離脱の確認を置き換える。

**Acceptance criteria:**
- [x] TC-06-*・TC-07-*・TC-09-*・TC-10-*・TC-11-* の結合 FE の行と、TC-SC-04 が通る
- [x] AI 抽出が無効でも、手入力で確定まで進める
- [x] 確定の二重送信で、E-ALREADY-CREATED から S-09 に移る

**Verification:**
- [x] Tests pass: `cd frontend && npm test`
- [ ] Manual check: 手元で `docs/samples/` の原文を貼り、手入力で3件を確定する

**Dependencies:** Task 15, Task 18, Task 19

**Design references:** F-06, F-07, F-09, F-10, F-11, S-07, S-08, API-17, API-20, R-11-8, TC-SC-04, モック `mock-agreed` の S-07・S-08

**状況（2026-10-31）:** できた。S-07 は API を呼ばず、開催日・参加者・原文と、画面で作った開催回の ID を持って S-08 へ移る（ルーターの state）。S-08 は API-07・15・17・20 を使い、確定まで何も保存しない。そのため、開いた時点から E-42「未保存の変更があります」を出し、離れるときは E-60 で確かめる（R-06-7、R-11-8）。取り込んだ入力を持たずに S-08 を開いた（再読込・直接の URL）ときは S-07 へ戻す。抽出は画面でも125秒で打ち切る。FE の行のうち TC-06-06（S-05.E-30）と TC-11-02（S-09）は、S-05・S-09 を置き換える task 21 で足す。**置き換えの途中は、確定後に移る S-09 がまだモックなので「権限なし」になる**（task 21 で直る）。手動の確認（`docs/samples/` の原文を貼り、手入力で3件を確定）は利用者が行なう

**Files likely touched:** `frontend/src/pages/NewSessionPage.tsx`, `frontend/src/pages/ReviewSessionPage.tsx`, `frontend/tests/integration/new-session.test.tsx`, `frontend/tests/integration/review-session.test.tsx`

**Estimated scope:** L（ReviewSessionPage が大きいので、AI 抽出の配線を別の task に分けてもよい）

---

### - [x] Task 21: S-09 と S-05「開催回」タブの置き換え

**Description:** 確定した開催回の詳細（S-09。外した候補と確定の情報）と、S-05 の開催回の一覧を実 API につなぐ。

**Acceptance criteria:**
- [x] TC-11-* の結合 FE の行と、TC-SC-05 が通る
- [x] 確定のあと、S-09 に確定した人と日時が出る

**Verification:**
- [x] Tests pass: `cd frontend && npm test`

**Dependencies:** Task 20

**Design references:** F-10, F-11, S-05（開催回タブ）, S-09, API-12, API-13, API-21, API-23, TC-SC-05, モック `mock-agreed` の S-05・S-09

**状況（2026-10-31）:** できた。S-09 は API-13・23・21・07 で、Scope 1 の範囲（決定事項・ToDo・未決事項・外した候補・確定の情報。内容の修正・最終更新・原文は出さない）。S-05 は、外側（見出し・参加者数・設定。API-07）と開催回タブ（API-12。確定済みだけ、行を押すと S-09）を実 API にした。TC-06-06・TC-11-02・TC-11-06 の FE の行、TC-SC-05、S-05 から S-09 までの J-03 の通しが通る。日時は Asia/Tokyo の「2026-10-20 14:00」の形（`src/lib/datetime.ts`）。**置き換えの途中は（2026-10-31 利用者が判断）、S-05 の確認タブとタスク状況タブはモックのままで、実際の会議体ではタブの中が「権限なし」になる。S-09 の ToDo は読むだけの表で、進捗の変更と S-14 は無い**（どちらも task 23 で直す）

**Files likely touched:** `frontend/src/pages/SessionDetailPage.tsx`, `frontend/src/pages/MeetingPage.tsx`（開催回タブ）, `frontend/tests/integration/session-detail.test.tsx`

**Estimated scope:** S

### Checkpoint D: J-03 が通る
- [ ] 手元で J-03-3〜J-03-5（取り込み → 手入力 → 確定 → 詳細）が実 API で通る
- [x] 利用者に確認してから次へ進む

**状況（2026-10-31）:** J-03-3〜J-03-5 は、FE の結合テスト（`session-detail.test.tsx` の通し）で通る。利用者が判断して task 22 へ進んだ。手元の確認は利用者が行なう

---

### - [x] Task 22: 項目の一覧と更新（BE）

**Description:** API-22（会議体の項目。確認一覧の並び）、API-24（自分の ToDo）、API-25（Scope 1 の項目。担当者・期限・進捗・解決。content は Scope 2）を作る。期限切れの判定はサーバーで行う。

**Acceptance criteria:**
- [x] TC-12-*・TC-13-*・TC-14-*・TC-15-*・TC-16-* と TC-U-19 が通る
- [x] Scope 1 の API-25 で content を送ると E-VALIDATION `not_editable`
- [x] 同じ値の更新は 200 で、最終更新者・更新日時を変えない

**Verification:**
- [x] Tests pass: `cd backend && uv run pytest -k item`

**Dependencies:** Task 17

**Design references:** F-12〜F-16, API-22, API-24, API-25, T-10, R-12-*〜R-16-*, 05 §0.8, TC-12-*〜TC-16-*, TC-U-19

**状況（2026-10-31）:** できた。API-22・24・25（`app/api/items.py`・`app/services/items.py`）。BE の TC-12-01〜08（05 は BE の部分）、TC-13-01〜05、TC-14-01・02・04、TC-15-01・03〜08、TC-16-01〜03、TC-U-19、TC-11-01・09・12 の API-22・24・25 の部分、TC-04-02・04・05、TC-05-06 の API-22・25 の部分が通る。並び（期限 → 元の開催回 → position）はサーバーの中で並べる（項目は多くて数千件。並びの規則を1か所で単体テストするため）。API-25 の content（Scope 2）は OpenAPI に載せず、送られたら `not_editable` を返す。progress・resolved の null は `format`。TC-04-08・TC-26-03・07 を API-25 を通す形にした。FE の行は task 23

**Files likely touched:** `backend/app/api/items.py`, `backend/app/services/items.py`, `backend/app/repositories/items.py`, `backend/tests/integration/test_items.py`, `backend/tests/unit/test_ordering.py`, `backend/openapi.json`

**Estimated scope:** M

---

### - [x] Task 23: S-03・S-05 の確認タブとタスク状況タブ・S-14 の置き換え

**Description:** 自分の ToDo（S-03）、S-05 の「次回会議前の確認」「タスク状況」タブ、ToDo の編集ダイアログ（S-14）、未決事項の「解決済みにする」を実 API につなぐ。

**Acceptance criteria:**
- [x] TC-12-*〜TC-16-* の結合 FE の行と、TC-SC-03 が通る
- [x] 期限切れのバッジ、元の開催回の表示（G-3b）が 03 のとおりに出る

**Verification:**
- [x] Tests pass: `cd frontend && npm test`
- [ ] Manual check: J-01-2・J-01-5・J-01-6 を手元で通す

**Dependencies:** Task 21, Task 22

**Design references:** F-12〜F-16, S-03, S-05, S-14, API-22, API-24, API-25, TC-SC-03, モック `mock-agreed` の S-03・S-05・S-14

**状況（2026-10-31）:** できた。S-03（API-24）、S-05 の確認タブ・タスク状況タブ（API-22）、未決事項の「解決済みにする」・進捗・S-14（API-25）を実 API にした。共通の ToDo の表（`TodoTable`）と S-14 は生成クライアントの `Item` を使い、S-09 の ToDo もこの表に戻した（task 21 の読むだけの表を外した）。Scope 1 では持ち越しのバッジ・「うち持ち越し中」・タスク状況の絞り込み・S-14 の内容の修正と最終更新を出さない（TC-SC-03）。S-14 は変わった項目だけを送る。TC-12-01・03・05・06、TC-13-04、TC-14-03・04、TC-15-02・06、TC-16-01 の FE の行と TC-SC-03 が通る。task 21 で残した途中の状態（S-05 の2つのタブの「権限なし」と S-09 の読むだけの表）はなくなった。手動の確認（J-01-2・J-01-5・J-01-6）は利用者が行なう

**Files likely touched:** `frontend/src/pages/MyTodosPage.tsx`, `frontend/src/pages/MeetingPage.tsx`, `frontend/src/components/TodoTable.tsx`, `frontend/src/components/TodoDialog.tsx`, `frontend/tests/integration/todos.test.tsx`

**Estimated scope:** M

---

### - [x] Task 24: 利用者の有効・無効（API-28・API-32、S-11 の Scope 1）

**Description:** API-28（最後の管理者の保護、無効化でログイン状態も無効）と、API-32（Scope 1 では callNames を返さない）を作り、S-11 の Scope 1 の見え方（無効化・有効に戻すだけ）を実 API につなぐ。

**Acceptance criteria:**
- [x] TC-17-* のうち Scope 1 の行、TC-U-02、TC-SC-02、TC-SC-08 の API-32 の部分が通る
- [x] 無効にした利用者のブラウザは、次の操作で S-01 に戻される

**Verification:**
- [x] Tests pass: `cd backend && uv run pytest -k user_active` と `cd frontend && npm test`

**Dependencies:** Task 11, Task 15

**Design references:** F-17（有効・無効）, S-11, API-28, API-32, R-17-4, R-00-4, AC-17-8, TC-U-02, TC-SC-02, TC-SC-08

**状況（2026-10-31）:** できた。API-28・API-32（`app/api/admin_users.py`・`app/services/admin_users.py`）と、S-11 の Scope 1（一覧と「無効にする／有効に戻す」だけ）。TC-17-02・04・06・07・08・09・12、TC-U-02、TC-SC-02、TC-SC-08 の API-32 が通る。**03 の S-11 の状態「有効（初回ログイン前）」を出すため、API-32 に `mustChangePassword` を足した**（05 の API-32 に書き戻した。v1 の中の項目の追加。2026-10-31 利用者が判断）。無効にした利用者は、次の操作で 401 になり S-01 へ移る（05 §0.2 の判定と task 12 の扱いのまま）。S-11〜S-13 の「権限なし」を、モックのエラーから実 API と同じ `E-FORBIDDEN` にそろえた。S-08 の結合テストの入力を、1文字ずつの入力から貼り付けに変えた（CPU の負荷が高いと 5 秒の制限を超えたため）

**Files likely touched:** `backend/app/api/admin_users.py`, `backend/tests/integration/test_admin_users.py`, `backend/openapi.json`, `frontend/src/pages/AdminPages.tsx`（S-11 の部分）, `frontend/tests/integration/admin-users.test.tsx`

**Estimated scope:** M

---

### - [x] Task 25: 確認用の部品とモックアダプタを外す

**Description:** 03 §3「実装への転記」のとおり、`src/review/`・各画面の `data-review-aid` の要素・`src/mock/fixtures.ts`・`src/mock/adapter.ts`・`src/mock/samples.ts` を取り除く。Scope 1 で Scope 2 の要素が出ないことを確かめる。

**Acceptance criteria:**
- [x] `grep -r "data-review-aid\|mock/" frontend/src` が0件
- [x] TC-SC-01〜08 がすべて通る（TC-SC-07: Scope 1 の OpenAPI に Scope 2 の操作が無い）
- [x] `npm run build` が通り、モックにあった見た目（確認用を除く）は変わらない

**Verification:**
- [x] Tests pass: `cd frontend && npm test` と `cd backend && uv run pytest -k scope`
- [x] Build succeeds: `cd frontend && npm run build`

**Dependencies:** Task 13, Task 16, Task 21, Task 23, Task 24

**Design references:** 03 §3（実装への転記）, 03 §0（凍結の範囲）, TC-SC-01〜08

- 補足（task 8 から）: モックを外したら、`frontend/Dockerfile` の `docs/samples` のコピーと `Dockerfile.dockerignore` の `!docs/samples/**` も外す

**状況（2026-10-31）:** できた。`src/review/`・`src/mock/`（アダプタ・データ・サンプル・型・ログイン中の利用者の変換）と S-07.E-05（サンプルの原文）を外した。ログイン中の利用者は `src/api/session.ts` が API-03 の `Me` をそのまま渡す。S-10（検索。Scope 2）のルート・画面・NAV.E-03 も外した（TC-SC-01。`/search` は知らない URL として S-03 へ）。`StateFrame` の確認用の状態と、使われていなかった成功の表示（各画面は自分で成功を出している）を外した。TC-SC-01（FE）と TC-SC-07・08 の OpenAPI の確かめ（BE `tests/unit/test_scope.py`）を足した。`frontend/Dockerfile` の `docs/samples` のコピーと `.dockerignore` の例外を外した。ビルドの起点はリポジトリ直下のまま（起点を戻すとデプロイのワークフローが変わるため。変えるなら利用者に確認する）。lint の warning は 0 件。テストの非同期の待ち時間を 3 秒にし、画面の流れを通す2件のテストだけ制限を 15 秒にした（並列で流すと既定の 1 秒・5 秒を超えることがあった）

**Files likely touched:** `frontend/src/App.tsx`, `frontend/src/review/`（削除）, `frontend/src/mock/`（削除）, 確認用の要素を持つ各画面（S-01・S-07・S-08）

**Estimated scope:** M（削除が中心）

### Checkpoint E: Scope 1 の機能がそろう
- [x] Scope 1 の BE・FE の TC- がすべて緑
- [x] 手元で J-01〜J-04 の Scope 1 のステップが通る
- [x] 利用者に確認してから次へ進む

**状況（2026-10-31）:** BE・FE の TC- は task 25 の時点ですべて緑（BE 318 件・FE 131 件）。利用者が ENV-01（Docker Compose、FN-02 で架空の3名を登録、AI 抽出は無効）で J-01〜J-04 の Scope 1 の手順を通し、すべて期待どおりだった。利用者の了承を得て task 26 へ進んだ

---

### - [x] Task 26: E2E（Playwright・axe）と CI のジョブ

**Description:** `e2e/` に Playwright を入れ、TC-E2E-01〜04 を書く。主要画面を開くたびに axe の検査を行う。CI に E2E のジョブ（PostgreSQL 18・uvicorn・`vite preview`、`retries: 1`、失敗時はトレースを残す）を足す。

**Acceptance criteria:**
- [x] TC-E2E-01〜04 の Scope 1 の部分が、手元と CI で緑（CI は PR で確かめる）
- [x] axe の検査で違反なし（TC-N-10）。N-01 の計測（TC-N-01）を記録する
- [x] `OPENAI_API_KEY` を設定せずに流れる

**Verification:**
- [x] Tests pass: `cd e2e && npx playwright test`

**Dependencies:** Task 25

**Design references:** 07 §0.2, 07 §4.1, TC-E2E-01〜04, TC-N-01, TC-N-10, N-01, N-10

**状況（2026-10-31）:** できた。`e2e/`（@playwright/test 1.64.1・@axe-core/playwright 4.14.0、Chromium）に TC-E2E-01〜04 と TC-N-01 の計測を置き、各 spec の主要画面で axe の `color-contrast`・`label` を確かめる（TC-N-10）。backend（uvicorn :8001）と `vite preview`（:4173、`/api` は `API_PROXY_TARGET` で :8001 へ）は Playwright の webServer で起動し、DB は `minutes_todo_e2e`（名前が `_e2e` で終わる DB だけを触る `backend/tests/e2e_seed.py` が、作り直し・マイグレーション・SEED-BASE と J-01・J-02・J-04 の起点の項目を入れる。spec ごとに入れ直す）。CI に e2e のジョブを足した（PostgreSQL 18、JWT の鍵はジョブの中で作る、レポートは artifact）。**TC-N-10 で S-08.E-42 の色のコントラスト不足（4.32:1）が見つかり、利用者が判断して amber を `#9A590A` に変えた**（03 §3・07 §5・索引 §5）。TC-N-01 は各画面とも中央値 0.6 秒未満（07 §5）。手元では、Chromium の OS ライブラリを `sudo npx playwright install-deps chromium` で入れる必要がある

**Files likely touched:** `e2e/package.json`, `e2e/playwright.config.ts`, `e2e/j01.spec.ts`〜`e2e/j04.spec.ts`, `.github/workflows/ci.yml`

**Estimated scope:** M（CI 変更あり）

---

### - [x] Task 27: 見た目の一致（Scope 1）

**Description:** 07 §4b の手順で、タグ `mock-agreed` のモックと実装の Scope 1 の画面を、画面 × 状態 × 幅で並べてスクリーンショットを撮る。2名で判定し、結果を 07 §5 に記録する。

**Acceptance criteria:**
- [x] TC-V-* の Scope 1 の行を2名で判定し、すべて一致（差分があれば直すか、凍結後の変更として記録する）
- [x] 判定の結果を 07 §5 に記録する

**Verification:**
- [x] Manual check: `cd e2e && npx playwright test -c playwright.visual.config.ts` のあとで、`visual/out/index.html` を2名で判定

**Dependencies:** Task 26

**Design references:** 07 §4b, TC-V-*, ADR-002

**Files likely touched:** `e2e/visual/*.spec.ts`, `docs/design/07-verification-design.md`（§5 の記録）

**Estimated scope:** S

**状況（2026-10-31）:** 64組（Scope 1、1280）を担当 A・担当 D の2名で判定し、全体一致。差分のうち実装の誤りは S-12 の成功表示の1件で、直した。ほかは 03・05・07 の定めかモックの作りによる差として 07 §5 に記録した

### Checkpoint F: Scope 1 のリリース
- [x] `dev` → `main` で本番に出し、TC-SMOKE-1〜4 が通る
- [x] 担当 B が FN-02 で8名を登録し、ログインできる
- [ ] チームに確認してから Scope 2 に進む

**状況（2026-10-31）:** PR #35 で Scope 1（task 23〜27）を本番に出し、デプロイの TC-SMOKE-1〜4 がすべて ok。FN-02 と8名の登録は担当 B が了承（task 10）。ただし、PR #35 の直後に dev に入った PR #34（本番の HTTP では `crypto.randomUUID` が無く、S-07「取り込んで候補の確認へ」が反応しない不具合の修正）は、まだ本番に出ていない。もう一度 `dev` → `main` で出し、本番で S-07 から確定まで進めることを確かめる。そのあとチームの確認が済んだら Scope 2 に進む

### - [ ] Task 38: AI 抽出の呼び先を Anthropic（Claude Haiku 5.5）に変え、本番で有効にする（ADR-008）

**Description:** 02 §6 #5 の許可（2026-10-31）と利用者の決定（2026-11-01）により、AI 抽出（API-17）の呼び先を OpenAI（`gpt-6-luna`）から Anthropic の Claude API（`claude-haiku-5-5`）に変える。設計の書き戻しは `docs/anthropic-switch`（ADR-008）。backend の SDK を `anthropic` にし、Terraform の変数・SSM の名前を変え、担当 B が本番でキーを登録して有効にする。

**Acceptance criteria:**
- [x] `backend/app/ai/client.py` が `client.messages.parse(model="claude-haiku-5-5", …, output_format=ExtractionResult)` で呼ぶ。`timeout=115`・`max_retries=0`。`stop_reason` が `end_turn` 以外は E-AI-FAILED（05 §5.1）
- [x] 依存が `openai` から `anthropic==2.3.0` に替わり、`uv.lock` に残る。01 §6「選定した版」に書いた
- [x] 環境変数は `ANTHROPIC_API_KEY`（`app/config.py`・`.env.example`・`try_extract`）。ExtractionResult と API-17 の契約（`openapi.json`）は変わらない
- [x] Terraform: `anthropic_api_key_registered`、SSM `/salt-sprint2/prod/anthropic-api-key`、タスク定義の `secrets` の `ANTHROPIC_API_KEY`。`infrastructure/README.md`「Turn on AI extraction」に手順
- [ ] 担当 B: task 38 だけを `hotfix/anthropic-client` で `main` に出したあと（Scope 2 は Checkpoint G のまま。2026-11-01 利用者の決定）、06 §11「AI 抽出を有効にする手順」で SSM に登録し、`anthropic_api_key_registered = true` で apply する。tfvars のイメージタグを、そのとき動いている SHA に合わせる
- [ ] システム管理者が S-13 で有効にし、架空のサンプルで API-17 が 200 を返す（115秒以内）

**Verification:**
- [x] Tests pass: `cd backend && uv run pytest`（320 passed、2026-11-01）。ruff・mypy・`app.export_openapi` の差分なし
- [x] `terraform fmt -check`・`terraform validate`
- [ ] Manual check: 担当 B が手元で `ANTHROPIC_API_KEY=... uv run python -m app.ai.try_extract` を架空のサンプル1件で流す

**Dependencies:** Checkpoint F、`docs/anthropic-switch` のマージ

**Design references:** ADR-008, 02 §6 #5, 05 §5・§5.1・API-17, 06 §4・§11, 07 N-03・TC-07-AI

**Files likely touched:** `backend/app/ai/client.py`, `backend/app/ai/prompt.py`, `backend/app/config.py`, `backend/pyproject.toml`, `backend/uv.lock`, `backend/tests/`, `infrastructure/*.tf`, `infrastructure/README.md`, `.env.example`

---

## Phase 4: Scope 2

> Scope 2 の task は、Scope 1 のリリースのあとで、todo.md の詳細を書き足してから着手する（この版では、範囲と設計の ID だけを決めている）。各 task は、BE（OpenAPI に Scope 2 の操作・項目を足す）と FE（03 の「Scope による違い」の Scope 2 側を出す）を含む。

### - [ ] Task 28: F-19 下書きの途中保存・再開・削除
- **Acceptance:** TC-19-* と TC-U-10 が通る。API-14・18・19・33 と T-09 が 04・05 のとおり
- **Design references:** F-19, API-14, API-18, API-19, API-33, T-09, S-05, S-07, S-08
- **Dependencies:** Checkpoint F

### - [ ] Task 29: F-18 AI 抽出の再実行
- **Acceptance:** TC-18-* が通る。S-08 の「もう一度抽出する」
- **Design references:** F-18, API-17, S-08
- **Dependencies:** Task 28

### - [ ] Task 30: F-20・F-22 確定後の内容修正と原文の閲覧
- **Acceptance:** TC-20-*・TC-22-* が通る。API-25 の content、API-13 の rawText
- **Design references:** F-20, F-22, API-13, API-25, S-09, S-14
- **Dependencies:** Checkpoint F

### - [ ] Task 31: F-26 持ち越し回数の表示
- **Acceptance:** TC-26-* が通る。S-03・S-05 の持ち越しバッジと件数
- **Design references:** F-26, API-22, API-24, S-03, S-05
- **Dependencies:** Checkpoint F

### - [ ] Task 32: F-21・F-25 検索と絞り込み
- **Acceptance:** TC-21-*・TC-25-* が通る。API-26 の200件の上限と S-10.E-08
- **Design references:** F-21, F-25, API-26, S-05, S-10
- **Dependencies:** Checkpoint F

### - [ ] Task 33: F-17 利用者の追加・役割・呼ばれ方
- **Acceptance:** TC-17-* の Scope 2 の行と TC-U-14 が通る
- **Design references:** F-17, API-27, API-29, API-31, API-32, T-02, S-11
- **Dependencies:** Checkpoint F

### - [ ] Task 34: F-23 仮パスワードの再発行
- **Acceptance:** TC-23-* と TC-U-18 が通る
- **Design references:** F-23, API-30, S-11
- **Dependencies:** Task 33

### - [ ] Task 35: F-24 会議体の終了
- **Acceptance:** TC-24-* が通る
- **Design references:** F-24, API-10, S-06
- **Dependencies:** Checkpoint F

### Checkpoint G: Scope 2 のリリース
- [ ] Scope 2 の TC-（E2E と見た目の一致の Scope 2 の行を含む）がすべて緑
- [ ] 本番で TC-SMOKE-1〜4

---

## Phase 5: Scope 3

### - [ ] Task 36: N-12 スマートフォン幅（375px）
- **Acceptance:** TC-N-12 を2名で確かめる（S-03・S-05・S-14 が横スクロールなしで使える）
- **Design references:** N-12, 07 §4.2
- **Dependencies:** Checkpoint F

### - [ ] Task 37: N-13 キーボード操作、N-11 WCAG 2.2 AA の点検
- **Acceptance:** TC-N-13・TC-N-11 を2名で確かめ、07 §5 に記録する
- **Design references:** N-11, N-13, 07 §4.2
- **Dependencies:** Checkpoint F

### Checkpoint H: 完了
- [ ] 07 §1 のカバレッジ表の TC- がすべて緑、または手動で判定済み
- [ ] 手動の TC-07-AI を行う（02 §6 #5 は 2026-10-31 に許可。task 38 のあと。架空のサンプルだけ）
