# ADR-011: インフラを変える PR で terraform fmt・validate と Trivy を流し、結果を PR にコメントする

## Status
Accepted

## Date
2026-11-02

## Context
- `dev` への PR の CI（`ci.yml`）は、frontend と backend のアプリの検査だけをしている。`infrastructure/` の Terraform、Dockerfile、nginx の設定を変えても、書式・構文・セキュリティの検査は誰も機械的にしていない（06 §5）
- Terraform の state は担当 B の手元にだけあり、`plan` と `apply` は担当 B が手で行う（06 §5「インフラの変更の反映」）。CI に AWS の認証情報と state を渡す仕組みは無い
- プロジェクトを締めたあと（索引 §5 の 2026-11-01）、担当 B が、インフラを実務の水準に近づける追加の改善の2つ目として行なうことにした（1つ目は ADR-010。Slack/Discord への通知は行わない）
- Trivy は、2026年3月にサプライチェーン攻撃を受けた。`aquasecurity/trivy-action` の77個のタグのうち76個と、`aquasecurity/setup-trivy` の全部のタグが、認証情報を盗むコードに書き換えられ、Trivy 本体も v0.69.4 として悪意のある版が出された（CVE-2026-33634、GHSA-69fq-xp46-6x23）

公式の文書・情報で確かめたこと（2026-11-02）:
- Trivy の最新の安定版は v0.76.1（2026-10-21）。`trivy_0.76.1_Linux-64bit.tar.gz` の SHA-256 は `c7cbe313…39d9c0`（リリースの `checksums.txt` と一致）。`gh attestation verify -R aquasecurity/trivy` で、`aquasecurity/trivy` の `refs/tags/v0.76.1` の `reusable-release.yaml` が作った SLSA の来歴を確かめた。https://github.com/aquasecurity/trivy/releases/tag/v0.76.1
- `.trivyignore.yaml` の `misconfigurations` に `id`・`paths`・`statement` を書け、`--ignorefile` で渡す（実験的な機能）。https://trivy.dev/latest/docs/configuration/filtering/
- `hashicorp/setup-terraform` の最新は v4.0.1（コミット `dfe3c3f8…`）。入力 `terraform_version`・`terraform_wrapper`。Terraform の最新の安定版は 1.17.1（手元と同じ）
- PR へのコメントは Issues の API（`POST /repos/{owner}/{repo}/issues/{n}/comments`、`PATCH /repos/{owner}/{repo}/issues/comments/{id}`）で書け、`pull-requests: write` の権限で足りる。https://docs.github.com/en/rest/issues/comments 、https://docs.github.com/en/rest/authentication/permissions-required-for-fine-grained-personal-access-tokens
- 手元で今のリポジトリを検査した結果（`.terraform/` の無いコピー）: HIGH・CRITICAL は、どれも設計で受け入れたもの（HTTP だけ、ALB を公開、バックアップ1日、SNS の暗号化なし、nginx のイメージが root で起動）。ロックファイルの脆弱性は0件

## Decision
- **新しいワークフロー `.github/workflows/infra-checks.yml`**。`dev` への PR のうち、`infrastructure/**`・`**/Dockerfile*`・`frontend/nginx.conf`・`backend/uv.lock`・`frontend/package-lock.json`・`.trivyignore.yaml` と、このワークフロー自身を変えたものだけで走る
- **流すもの**: `terraform fmt -check -recursive`、`terraform init -backend=false` と `terraform validate`、`trivy config`（Terraform と Dockerfile の設定の検査）、`trivy fs --scanners vuln`（ロックファイルの依存の脆弱性）
- **落とす条件**: fmt か validate が失敗したとき、または `.trivyignore.yaml` で受け入れていない HIGH・CRITICAL の設定の指摘があるとき。依存の脆弱性は知らせるだけで落とさない（PR に関係なく、新しい CVE が出るたびに落ちてしまうため）
- **受け入れた指摘は `.trivyignore.yaml` に、理由と根拠（06・ADR）を書いて並べる**。新しい HIGH・CRITICAL だけが目立つようにする
- **コメント**: 結果を1つのコメントにまとめ、push のたびに同じコメントを書き直す（先頭の `<!-- infra-checks -->` で見つける）。組み立ては `scripts/ci/infra-report.py`。同じ中身をジョブのサマリーにも書く。fork からの PR ではコメントを書けないので、サマリーだけになる
- **`terraform plan` は流さない**。state と AWS の認証情報を CI に渡さない（06 §5 の「担当 B が手元で plan を確かめて apply する」を保つ）
- **Trivy は action を使わない**。リリースの tarball を、ワークフローに書いた SHA-256 で確かめてから使う。版を上げるときは、`checksums.txt` と `gh attestation verify` で確かめて、版と SHA-256 を一緒に変える。ほかの action は、今までどおりコミットの SHA で固定する

## Alternatives Considered

### `aquasecurity/trivy-action` をコミットの SHA で固定して使う
- 却下の理由: action は中で Trivy 本体を取りに行く（`setup-trivy` を通る）ので、action を固定しても本体の取得は固定されない。2026年3月に、この経路が実際に使われた

### `terraform plan` も CI で流し、結果をコメントする
- 却下の理由: state を S3 などのリモートに移し、CI に読み取りのロールを与える必要がある。state には生成したパスワードが入っている（`infrastructure/README.md`）。費用と、秘密情報に触れる経路が増える。今の運用（担当 B が手元で plan を確かめる）で足りる

### イメージをビルドして `trivy image` で検査する
- 却下の理由: PR ごとに2つのイメージをビルドすると数分かかる。ロックファイルの検査で、アプリの依存は見られる。ベースイメージの脆弱性は、版を上げるときに手元で確かめる

### 依存の脆弱性でも落とす
- 却下の理由: PR の変更と関係なく、CVE が公開された日から全部の PR が落ちる。まず知らせて、直すかどうかは人が決める

## Consequences
- インフラの PR に、検査の結果が1つのコメントで付く。`.trivyignore.yaml` に無い HIGH・CRITICAL を入れると、CI が落ちる
- LOW・MEDIUM の指摘（ログの CMK、ECR の CMK、HEALTHCHECK、Performance Insights）は、コメントの折りたたみの中に出るだけ
- 本番を HTTPS にしたら、`.trivyignore.yaml` から AWS-0054 を消す。nginx を root で起動しないイメージに変えたら、DS-0002（`frontend/Dockerfile`）を消す
- Trivy の版を上げる手間が増える（版と SHA-256 を一緒に変える）
- `pull-requests: write` を持つジョブが、PR のコードで動く（`pull_request` のイベントなので、fork からの PR では書き込みの権限が無い）。このジョブには AWS の認証情報も秘密情報も無い
