# ADR-010: nginx で /api/ にレート制限を掛け、セキュリティヘッダーを付ける

## Status
Accepted

## Date
2026-11-02

## Context
- 本番（ENV-02）は、ALB の HTTP 80 番 → ECS タスクの nginx → `localhost:8000` の FastAPI の形で動いている（06 §1）。リクエストの数を絞るものは、ログインのアカウントごとのロック（R-01-2。5回の失敗で15分）しか無い。1つの IP から大量に API を呼ばれると、1タスク（CPU 256・メモリ 512MB）の FastAPI と RDS がそのまま受ける
- 応答にセキュリティヘッダーが無い。ほかのサイトの枠（iframe）に入れられることも、ブラウザの MIME の推測も止めていない
- 本番のログには、外部からの探り（`/api/v1/Accounts`、`POST /` など）が既に来ている（2026-11-01 の確認）
- プロジェクトを締めたあと（索引 §5 の 2026-11-01）、担当 B が、インフラを実務の水準に近づける追加の改善として行なうことにした。最初の1つとして、手元で確かめやすく、AWS の費用が増えない nginx の設定から行なう
- 本番は HTTP だけで運用している（06 §3）。そのため、HSTS（`Strict-Transport-Security`）は付けない

公式の文書で確かめたこと（2026-11-02）:
- `limit_req_zone key zone=name:size rate=rate;` は http のコンテキストに置く。key が空のリクエストは数えない。`limit_req zone=name [burst=number] [nodelay | delay=number];` は複数並べられ、上のレベルから引き継ぐのは、今のレベルに `limit_req` が無いときだけ。拒否したときの応答コードの既定は 503 で、`limit_req_status` で変えられる。1MB の zone に、64ビットでおよそ8,000の状態が入る。https://nginx.org/en/docs/http/ngx_http_limit_req_module.html
- `add_header name value [always];` は、`always` が無いと 200・201・204・206・301・302・303・304・307・308 の応答にしか付かない。上のレベルの `add_header` を引き継ぐのは、今のレベルに `add_header` が無いときだけ。https://nginx.org/en/docs/http/ngx_http_headers_module.html
- `set_real_ip_from` で信頼するアドレスを決め、`real_ip_header X-Forwarded-For` にすると、信頼したアドレスから来たリクエストでは、クライアントのアドレスを、そのヘッダーの最後のアドレスに置き換える（`real_ip_recursive` が off のとき）。このモジュールは既定では組み込まれないが、`nginx:1.30.6-alpine` は `--with-http_realip_module` で組み込んである（`nginx -V` で確認）。https://nginx.org/en/docs/http/ngx_http_realip_module.html
- ALB の `X-Forwarded-For` の扱いの既定は `append` で、クライアントの IP をヘッダーの最後に足す。クライアントが送ってきたヘッダーがあれば、その後ろに足す。https://docs.aws.amazon.com/elasticloadbalancing/latest/application/x-forwarded-headers.html

## Decision
- **クライアントの IP**: VPC（`10.0.0.0/16`）から来たリクエストだけ、`X-Forwarded-For` の最後のアドレス（ALB が足したもの）をクライアントの IP とする。`real_ip_recursive` は off のまま（クライアントが送った手前のアドレスは使わない）。FastAPI には、その IP だけを `X-Forwarded-For` で渡す
- **API 全体のレート制限**: `/api/` に、クライアントの IP ごとに 10 r/s、`burst=40`、`nodelay`。1画面を開くと API を5本ほど同時に呼ぶので、その分の余裕を見た。ALB のヘルスチェック（`/api/health`）は数えない
- **ログインのレート制限**: `/api/v1/auth/login` に、上の制限に加えて、IP ごとに 10 r/m、`burst=5`、`nodelay`。アカウントごとのロック（R-01-2）では止められない、1つの IP から多くのアカウントを試す形を遅くする
- **拒否の応答**: 429（既定の 503 にしない。サーバーの障害ではないので、5xx のアラーム（06 §7）を鳴らさない）。本文は nginx の HTML のままにする。画面（`frontend/src/api/fetcher.ts`）は、共通のエラーの形でない応答を `E-INTERNAL`（予期しないエラー）として扱う。そのため、ログインのロックの 429 `E-LOGIN-LOCKED` と取り違えない。拒否は nginx のログに warn で出る
- **セキュリティヘッダー**: server のレベルに `always` を付けて置き、エラーの応答にも付ける。location には `add_header` を置かない（置くと引き継がれなくなる）
  - `X-Content-Type-Options: nosniff`
  - `X-Frame-Options: DENY`
  - `Content-Security-Policy: frame-ancestors 'none'`（枠に入れることだけを止める。script・style の制限は、MUI（Emotion）が実行時に `<style>` を差し込むので、今回は入れない）
  - `Referrer-Policy: same-origin`
- **入れないもの**: HSTS（本番は HTTP だけ。06 §3）
- 05 の契約（API の入出力）、画面、Terraform、費用は変わらない。変わるのは nginx のイメージ（ECR `frontend`）だけで、`dev` → `main` のマージで出る

## Alternatives Considered

### AWS WAF のレートベースのルール
- 却下の理由: Web ACL とルールに月額の費用が掛かる。Free Plan の枠と低い費用で動かす決まり（06 §9、ADR-007）に合わない

### FastAPI の中でレート制限を掛ける（slowapi など）
- 却下の理由: 依存が増え、制限を超えたリクエストも uvicorn まで届く。1タスクの小さな構成では、手前の nginx で止めるほうが負荷が軽い。タスクが1つなので、nginx のメモリの中で数えても数が分かれない

### 拒否を 503 のまま返す
- 却下の理由: 5xx のアラーム（06 §7）が、障害でないのに鳴る

### `$binary_remote_addr` を、realip を使わずにそのまま key にする
- 却下の理由: nginx から見えるのは ALB のノードの IP（2つ）だけで、全員が同じ枠を分け合う。1人が使い切ると、ほかの利用者も 429 になる

## Consequences
- 1つの IP から短い間に大量に呼ぶと 429 になる。同じ社内の NAT の後ろにいる利用者は、同じ枠を分け合う。今の利用者の数（数名）なら足りる見込みだが、足りなければ rate と burst を上げる
- ログイン画面で、1つの IP から1分の間に6回を超えて送ると、6回目より後は「予期しないエラー」と出る（ロックの文言ではない）
- バックエンドと nginx のログに、ALB のノードの IP ではなく、クライアントの IP が出る（06 §7 のログ）
- タスクを2つ以上にするときは、制限がタスクごとに数えられるので、見直す
- 限界の値（何 r/s で詰まるか）は、k6 の負荷試験で確かめる（次の改善）
