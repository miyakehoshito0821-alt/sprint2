# ADR-008: AI 抽出を OpenAI から Anthropic（Claude Haiku 5.5）に変え、外部送信の許可（02 §6 #5）を記録する

## Status
Accepted

## Date
2026-11-01

## Context
- AI 抽出（F-07・F-18、05 API-17）は、OpenAI API（Responses API、モデル `gpt-6-luna`、`store=False`）で作ってあった（01 §6、05 §5、実装 task 7・18）。API キー `OPENAI_API_KEY` は、02 §6 #5（外部 AI への原文送信の可否）の許可が出るまで本番に登録しない決まりで、AI 抽出は無効のまま運用していた（06 §4、ゲート3 G3-5）
- 2026-10-31、クライアント側の業務責任者（プロジェクトオーナー）が、外部 AI サービスへの原文送信を許可した。送信先が Anthropic であることも含む。取り扱いの条件は次の2つ（担当 B が 2026-11-01 に記録）
  1. API 経由で送ったデータが、モデルの学習（トレーニング）に使われないこと
  2. 本番を HTTPS にするまでは、実際の機密の議事録を入れず、検証用の架空のサンプル（`docs/samples/`）だけを扱う運用の制約を保つこと（06 冒頭「検証用途の制約」）
- 利用者（担当 B）が、AI 抽出の呼び先を Anthropic の Claude API に変え、本番の設定（SSM・Terraform）まで含めて有効にする方針を決めた

公式の文書で確かめたこと（2026-11-01）:
- Commercial Terms of Service（2025-06-17 発効）§B: "Anthropic may not train models on Customer Content from Services." — 条件1を満たす。https://www.anthropic.com/legal/commercial-terms
- API の入力と出力は、バックエンドで受け取りまたは生成から30日以内に自動で消す（Files API などの保持を延ばすサービスや、ゼロデータ保持の合意、利用ポリシーの執行、法の求めのときは例外）。https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-personal-data
- Claude Haiku 5.5: API ID `claude-haiku-5-5`。入力 $0.10・出力 $0.50 / 100万トークン（プロンプトが10万トークン以下のとき。超えると $0.50・$2.50）。現行の機種の中で応答がいちばん速い。抽出・分類のような大量で遅延に敏感な用途向けとされている。https://platform.claude.com/docs/en/about-claude/models/overview 、https://platform.claude.com/docs/en/about-claude/pricing
- Structured Outputs: Python SDK の `client.messages.parse(..., output_format=<Pydantic のモデル>)` で、検証済みの値が `parsed_output` に入る。Claude Haiku 5.5 も対応している。`stop_reason` が `refusal` か `max_tokens` のとき、出力はスキーマに合わない場合がある。数値の範囲や文字数の制約、再帰スキーマには対応しない。https://platform.claude.com/docs/en/build-with-claude/structured-outputs

## Decision
- **02 §6 #5 を合意済みにする**（2026-10-31、クライアントの業務責任者が許可）。条件は上の2つ。条件2は、06 冒頭「検証用途の制約」と同じなので、そのまま保つ
- **AI 抽出の呼び先を Anthropic の Claude API（Messages API）に変える。モデルは Claude Haiku 5.5（`claude-haiku-5-5`）**。選んだ理由: これまでの `gpt-6-luna` と同じ価格帯で、応答が速く、N-03 の115秒の打ち切りに収まりやすい（115秒を超えたら打ち切る仕組みは SDK のタイムアウトで守る）
- **呼び方**（05 §5.1）: Python SDK `anthropic` の `client.messages.parse(model="claude-haiku-5-5", max_tokens=…, system=…, messages=…, output_format=ExtractionResult)` で呼び、`parsed_output` を受け取る。tools は渡さない。クライアントは `timeout=115`・`max_retries=0` で作る（再試行しない。05 §5.1 のまま）。`stop_reason` が `end_turn` 以外（`refusal`・`max_tokens` を含む）なら E-AI-FAILED
- **ExtractionResult の形（05 §5.3・§5.4「AI に渡す形」）は変えない**。05 の契約（API-17 の入出力）と画面にも影響しない
- **変数名と SSM の名前**（06 §4）: `OPENAI_API_KEY` → `ANTHROPIC_API_KEY`、SSM `/salt-sprint2/prod/openai-api-key` → `/salt-sprint2/prod/anthropic-api-key`（SecureString。既存の名前の付け方に合わせる）。Terraform の変数 `openai_api_key_registered` → `anthropic_api_key_registered`
- **有効にする手順**: 担当 B が SSM にキーを手で入れ、`anthropic_api_key_registered = true` で apply する。そのあと、システム管理者が S-13 で AI 抽出を有効にする（R-08-3、索引「運用上の確認事項」）

## Alternatives Considered

### OpenAI のまま有効にする
- 却下の理由: 利用者が Anthropic を使う方針を決めた。クライアントの許可も Anthropic を含めて出ている

### Claude Opus 5.5（`claude-opus-5-5`。Anthropic の標準のモデル）
- 却下の理由: 入力 $4・出力 $20 / 100万トークンで、Haiku 5.5 の約40倍。応答の遅さは「Moderate」とされる。決まった形の候補を原文から抜き出す用途には、利用者が Haiku 5.5 で足りると判断した

### Claude Sonnet 5.5（`claude-sonnet-5-5`）
- 却下の理由: 入力 $2・出力 $10 で、Haiku 5.5 の約20倍。上と同じ理由

### SSM の名前を `/salt-sprint2/prod/backend/ANTHROPIC_API_KEY` にする
- 却下の理由: 既存のパラメータ（`database-password`・`jwt-secret-key`・`oneoff/*`）が、小文字・ハイフン区切りで、`backend/` の階層を持たない。名前の付け方を揃えることを利用者が選んだ

## Consequences
- 原文と開催日・曜日が Anthropic に送られる（名簿は送らない。05 §5.1、Q10）。Anthropic のバックエンドには、受け取りから最長30日残る（OpenAI の `store=False` に当たる設定は Messages API に無い）。クライアントの条件は学習に使わないことで、保持の期間は条件に含まれていない
- 抽出の質は、モデルが変わるため、TC-07-AI（`docs/samples/` の12件。07 §4.2）で確かめ直す。115秒に収まるかも、そのときに実測する
- `backend/app/ai/client.py`・`backend/app/config.py`・`backend/pyproject.toml`（`openai` → `anthropic`）・テスト・`.env.example`・`infrastructure/`（`variables.tf`・`secrets.tf`・`ecs.tf`・README）を変える。実装の task で行う
- 05 は担当 D の領域なので、05 §0.10・§5・API-17 の変更を担当 D に知らせる
- 本番には、今までどおり架空のデータだけを入れる。実際の議事録を入れるには HTTPS 化が要る（06 冒頭、索引「運用上の確認事項」「演習後の扱い」）
