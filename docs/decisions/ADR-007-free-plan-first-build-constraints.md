# ADR-007: インフラの初回構築で見つかった Free Plan とガードレールの制約（N-05 を1日分に変える）

## Status
Accepted

## Date
2026-10-31

## Context
担当 B が手元で、本番（ENV-02）の初回の `terraform apply` を流した（`desired_count = 0`、作成 66 件の plan）。55 件ができたところで、次の3件で失敗した。

1. RDS の作成: `FreeTierRestrictionError: The specified backup retention period exceeds the maximum available to free tier customers.`（RequestID 11c6369b-0437-491a-83af-9e63cfbb6229）。06 §6 と 02 N-05 の「保持 7 日」を、Free Plan のアカウントが受け付けない。AWS の公式の文書に Free Plan での上限は見つからなかった。同じエラーで上限を1日とする報告がある（https://github.com/aaronpotter/terraform-aws/pull/18 。公式ではない）。通常の上限は35日（https://aws.amazon.com/rds/details/backup ）
2. 予算の作成: `AccessDeniedException ... budgets:ModifyBudget ... with an explicit deny in an identity-based policy: arn:aws:iam::778127141915:policy/sprint2`。教材の管理者が IAM ユーザー `sprint2` に付けたガードレール（`DenyBudgetChanges`）で、こちらからは外せない（`DenyGuardrailTampering`・`DenyGuardrailDetach`）。アカウントに予算は1つも無い
3. SG ルールの作成: 説明文の `§` が、EC2 の説明文に使えない文字だった（コードの誤り）

## Decision
- RDS の自動バックアップの保持を1日にする。02 N-05 を「1日1回取り、1日分を保持する」に変え、06 §6・§9、07 の N-05 を合わせる。PITR で戻せるのは直近1日になる
- 予算（06 §9）を Terraform から外す（`aws_budgets_budget` と `monthly_budget_usd`）。担当 B が、06 §9 の内容で教材の管理者に作成を依頼する。作られるまでは、担当 B が請求のコンソールで支出を確かめる
- SG ルールの説明文から `§` を外す

アプリの契約・画面・機能には影響しない。インフラ担当の担当 B が判断した（2026-10-31）。1日も受け付けられなかったときは、この ADR を見直す。

## Alternatives Considered

### N-05 の7日分を、AWS Backup の日次のスナップショット（7日保持）で満たす
- 却下の理由: Free Plan のアカウントで AWS Backup が使えるかは、作ってみるまで分からない。バックアップ用の IAM ロールとプランを足す手間に対して、架空のデータで3週間だけ運用する演習には、1日分で足りると担当 B が判断した

### 有料プランに切り替えて7日を保つ
- 却下の理由: Free Plan のクレジットの中で運用する前提（06 §0・§9）を崩す

### 予算を別の IAM 主体（ルートユーザーなど）で Terraform から作る
- 却下の理由: 状態と認証情報を `bootcamp` プロファイル1つに揃える前提（06 §0）を崩す。ガードレールの意図は、予算の変更を管理者に限ることにある

## Consequences
- データが壊れたとき、戻せるのは直近1日の範囲になる（06 §5「ロールバック（データベース）」）。1日より前に壊れていたことに後で気づいても、戻せない
- 予算が作られるまでは、費用の超過がメールで届かない
- TC-N-05 の合格条件は「設定が1日」になる

## 追記（2026-10-31）
予算は教材の運営が受講生のアカウントをまとめて管理していて、受講生のガードレールで制限されている仕様だと分かった（担当 B が確認）。そのため、Decision の「担当 B が教材の管理者に作成を依頼する」は取り消し、依頼はしない。06 §9 の 3 つの通知は届かないので、担当 B が請求のコンソールで支出を確かめる。Consequences の「予算が作られるまでは、費用の超過がメールで届かない」は、「費用の超過は、このリポジトリの設定ではメールで届かない」と読み替える。
