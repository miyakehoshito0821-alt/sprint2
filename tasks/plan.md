# Implementation Plan: 議事録タスク抽出アシスタント

> 入力: [SPEC.md](../SPEC.md) と `docs/design/`（設計凍結 2026-10-29、タグ `design-frozen`）。task は設計書の ID（F-, S-, API-, T-, TC-）を名指しし、設計にない画面・契約・テーブルを作らない。設計に無い判断が要ったら、task を止めて設計に戻す。
> task の一覧と受入基準は [todo.md](todo.md)。

## Overview

凍結したモック（`frontend/` の UI シェル）を製品の frontend としてそのまま使い、その裏に FastAPI + PostgreSQL の backend を作る。画面ごとにモックアダプタを orval の生成クライアントへ置き換えながら、Scope 1（F-01〜F-16 と API-28）を縦に切って作る。そのあとで Scope 2、Scope 3 に進む。早い段階で本番（ENV-02）へのデプロイの通り道を通し、OpenAI への最初の接続を独立した task で確かめる。

## Architecture Decisions

- **SPEC は1本、機能ごとの spec は作らない**: 全機能が認証・認可・データモデルを共有しているため。作る順番は 02 §3 の Scope に従う
- **縦切りの単位**: F-（とその API-・S-・T-・TC-）ごと。ただし1つの task で触るファイルを約5個に抑えるため、同じ機能を「BE（API と結合テスト）」と「FE（画面の置き換えと結合テスト）」の2つの task に分けることがある。その場合も FE の task をすぐ後に置き、2つ合わせて1本の縦切りとして扱う
- **契約が先**: BE の task で `backend/openapi.json` を更新・コミットし、FE の task はその生成クライアントを使う（05 §0.1）。BE と FE の間の契約は 05 が正
- **テーブルは使う機能の前に足す**: 土台では T-01〜T-04（認証と設定）だけを作る。T-05 以降は、最初に使う縦切りのマイグレーションで足す。Scope 2 だけのテーブル（T-09）は Scope 2 の task で足す
- **時計とテストデータ**: 「現在時刻」は依存として注入する（07 §0.3）。テストデータ SEED-BASE（07 §0.4）は pytest のフィクスチャで組み立てる。必要なテーブルが揃うたびに、その task でフィクスチャを育てる
- **外部サービス**: OpenAI への最初の接続は、独立した task（task 7）で、機能が使う同じクライアントのコードを通す。テストではクライアントをモックにする。実際の呼び出しは、利用者が手元（ENV-01）で架空のサンプルを使って流す。本番には API キーを登録しない（02 §6 #5）
- **歩く骸骨（walking skeleton）を早く通す**: `/api/health` と SPA だけの状態で、CD（06 §5 の手順 1〜6）を本番まで通す（task 8〜10）。Fargate・nginx・ALB・RDS・OIDC のつまずきを、機能を作る前に出しておく
- **確認用の部品はまとめて外す**: `src/review/`・`data-review-aid`・`fixtures.ts` は、画面の置き換えが済んでから1つの task（task 24）で外す。置き換えの途中は、モックと実 API が混ざって動く
- **CI の設定を変える task**: SPEC の Boundaries で「Ask first」にしているため、そういう task は着手の前に利用者に確認する（todo.md で「CI 変更あり」と書いた task）

## 依存の流れ

```
task 1 backend の土台 ─┬─ task 2 認証テーブル ─ task 3 API の共通規約 ─┬─ task 11〜 Scope 1 の縦切り
                       │                                               │
task 4 frontend のテスト ─ task 5 orval ──────────────────────────────┘
task 6 時計とテストデータ（task 2 の後）
task 7 OpenAI への接続（task 3 の後）──────── task 18 AI 抽出（API-17）
task 8 本番用イメージ ─ task 9 CD ─ task 10 使い捨てタスク（FN-02・FN-03）
```

## Task List（要約。詳細は todo.md）

### Phase 1: 土台
- task 1: backend の土台（uv・FastAPI・API-34・設定・Docker Compose・Ruff・型チェック）
- task 2: 認証と設定のテーブル（T-01〜T-04、Alembic の最初のマイグレーション）
- task 3: API の共通規約（エラー形式・CSRF・camelCase・OpenAPI の書き出し）
- task 4: frontend のテストの土台（Vitest・RTL・MSW）と TypeScript 7 の再確認
- task 5: orval の生成クライアントと Vite の中継
- task 6: 時計の注入と SEED-BASE のフィクスチャ
- task 7: OpenAI への最初の接続（ExtractionResult とクライアント）
- **Checkpoint A**: 土台

### Phase 2: 歩く骸骨（本番まで）
- task 8: 本番用のイメージ（backend・frontend と nginx の設定）
- task 9: CD のワークフロー（FN-01 と疎通確認まで）とロールバック
- task 10: 使い捨てのタスク FN-02・FN-03 とそのワークフロー
- **Checkpoint B**: 本番で TC-SMOKE-1〜3 が通る（TC-SMOKE-4 は API-01 が要るので task 11 で足す。2026-10-30）

### Phase 3: Scope 1 の縦切り
- task 11・12: F-01 ログイン・ログアウト（BE／FE）
- task 13: F-03 パスワード変更と初回の強制（BE＋FE）
- task 14・15: F-04・F-05 会議体と参加者・アクセス制御（BE／FE）
- task 16: F-08 AI 抽出の設定（BE＋FE）
- **Checkpoint C**: ログインして会議体を作り、設定できる
- task 17: 開催回の確定（API-20。T-07・T-08・T-10・T-11、持ち越しの加算）
- task 18: F-07 AI 抽出（API-17、照合と期限の計算）
- task 19: 開催回の読み取り（API-12・13・21・23）
- task 20: S-07・S-08 の置き換え（取り込み・手入力・AI 抽出・確定）
- task 21: S-09 と S-05「開催回」タブの置き換え
- **Checkpoint D**: 原文を取り込んで確定し、確定の内容を見られる（J-03）
- task 22: 項目の一覧と更新（API-22・24・25 の Scope 1）
- task 23: S-03・S-05 の確認タブとタスク状況タブ・S-14 の置き換え
- task 24: 利用者の有効・無効（API-28・API-32 の Scope 1、S-11）
- task 25: 確認用の部品とモックアダプタを外す（TC-SC-01〜08）
- **Checkpoint E**: Scope 1 の機能がすべて実 API で動く
- task 26: E2E（Playwright・axe）と CI のジョブ
- task 27: 見た目の一致（Scope 1）と N-01・N-10 の計測
- **Checkpoint F**: Scope 1 のリリース

### Phase 4: Scope 2
- task 28・28b: F-19 下書き（T-09、API-14・18・19・33）（BE／FE）
- task 29: F-18 AI 抽出の再実行（S-08）
- task 30: F-20・F-22 確定後の内容修正と原文の閲覧
- task 31: F-26 持ち越し回数の表示
- task 32: F-21・F-25 検索と絞り込み（API-26）
- task 33: F-17 利用者の追加・役割・呼ばれ方（API-27・29・31）
- task 34: F-23 仮パスワードの再発行（API-30）
- task 35: F-24 会議体の終了（API-10）
- **Checkpoint G**: Scope 2 のリリース

### Phase 5: Scope 3
- task 36: N-12 スマートフォン幅（375px）
- task 37: N-13 キーボード操作、N-11 WCAG 2.2 AA の点検
- **Checkpoint H**: 完了

## 要件の被覆

| 要件 | task |
|------|------|
| F-01 | 11, 12 |
| F-02 | 2（列）, 10（FN-02） |
| F-03 | 13 |
| F-04 | 14, 15（以後すべての BE の task で 05 §0.3） |
| F-05 | 14, 15 |
| F-06 | 17, 20 |
| F-07 | 7, 18, 20 |
| F-08 | 16 |
| F-09 | 17, 20 |
| F-10 | 17, 19, 20, 21 |
| F-11 | 17, 19, 20, 21 |
| F-12 | 22, 23 |
| F-13 | 22, 23 |
| F-14 | 22, 23 |
| F-15 | 17（持ち越し）, 22, 23 |
| F-16 | 22, 23 |
| F-17 | 24（有効・無効）, 33 |
| F-18 | 29 |
| F-19 | 28, 28b |
| F-20 | 30 |
| F-21 | 32 |
| F-22 | 30 |
| F-23 | 34 |
| F-24 | 35 |
| F-25 | 32 |
| F-26 | 31 |
| N-01, N-10 | 26, 27 |
| N-02 | 17, 20 |
| N-03 | 7, 8（タイムアウト）, 18 |
| N-04, N-05 | 運用（担当 B。TC-N-04・TC-N-05） |
| N-06 | 2, 11, 13 |
| N-07 | 14 と各 BE の task |
| N-08 | 7, 10, 26 |
| N-09 | 3（ログの共通部）, 11, 18 |
| N-11, N-13 | 37 |
| N-12 | 36 |
| N-14 | 3, 14 |

## Risks and Mitigations

| Risk | Impact | Mitigation |
|------|--------|------------|
| 担当 D が不在で、実装の人手が足りない | High | 縦切りを小さく保ち、BE と FE を別の人が並行して進められるように、契約（05 と `openapi.json`）を先に置く |
| 本番のデプロイで初めてつまずく（OIDC・Fargate Spot・nginx・RDS） | High | task 8〜10 で歩く骸骨を本番まで通す。担当 B と一緒に進める |
| OpenAI の `gpt-6-luna` の Structured Outputs が、設計どおりに動かない | Med | task 7 で、手元から架空のサンプルを使って実際に1回呼ぶ。SDK の書き方は公式ドキュメントで確かめる |
| 02 §6 #5 の許可が演習期間中に出ない | Med | AI 抽出が無効のままでも、手入力で確定まで進められる（F-09）。E2E も無効の状態で流す（07 §0.2） |
| 凍結したモックの見た目を、置き換えの途中で崩す | Med | 見た目のコードは触らない（03 §3）。task 27 で `mock-agreed` と並べて確かめる |
| 3週間の期限 | High | Scope 1 を先に仕上げてリリースする（Checkpoint F）。Scope 2・3 は残りの時間で進める |

## Parallelization

- task 1〜3（BE の土台）と task 4〜5（FE の土台）は並行できる。ただし task 5 は、task 3 の `openapi.json` ができてから仕上げる
- task 8〜10（デプロイ）は担当 B と並行できる
- Scope 1 の縦切りでは、BE の task が `openapi.json` をコミットしたあと、FE の task と次の BE の task を並行できる
- マイグレーションを足す task（2, 14, 17, 28）は順番に進める（Alembic の版の鎖が分かれないように）

## Open Questions

- SPEC.md の Open Questions 1〜4 を引き継ぐ
- task 8〜10 は担当 B（06 の運用者）と一緒に進める。どこまでを担当 B に任せるかは、着手の前に決める
