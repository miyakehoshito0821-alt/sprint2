# loadtest

How many API requests per second the production task serves before the response time or the
error rate breaks down. One ECS task (0.5 vCPU, 1 GB, Fargate Spot; `infrastructure/ecs.tf`),
uvicorn with one process, RDS `db.t4g.micro`.

- `api-capacity.js`: k6 script. Reads only, logs in once in `setup()`, never calls AI extraction
  (API-17). Raises the request rate in stages (default 5 → 160 req/s, 30 s ramp + 1 min hold
  each, about 12 minutes) and stops by itself when more than 5 % of requests fail or p95 goes
  above 3 s, so the ALB health check (5 s timeout, 3 failures) does not replace the only task.
- `run.sh`: runs the script with `grafana/k6:2.3.0` in Docker, asks for the password without
  echoing it, writes `results/<UTC time>.csv` and `.txt` (git-ignored).
- `analyze.py`: per-stage table (rate served, p50 / p95 / p99, error rate, status codes) from
  the CSV.

## Before running against production

1. Run it **before** nginx's rate limit (ADR-010) reaches `main`: with it, one IP is cut at
   10 req/s and the test measures the limit, not the application.
2. Use an account that has already changed its temporary password (otherwise reads are refused)
   and takes part in at least one meeting. Fictional data only (06, "検証用途の制約").
3. Tell the team: the service may slow down for about 12 minutes. The 5xx alarm may e-mail the
   operator if the last stage breaks down.
4. Note the start time in UTC (`run.sh` prints it) for the CloudWatch metrics below.

## Run

```sh
loadtest/run.sh http://<ALB DNS name> <e-mail>
python3 loadtest/analyze.py loadtest/results/<UTC time>.csv
```

A shorter trial: `STEPS=5,10 HOLD=20s loadtest/run.sh ...` (give `analyze.py` the same
`--steps 5,10 --hold 20`).

## What limits it: CloudWatch during the run

Replace the times with the run's start and end (UTC):

```sh
export AWS_PROFILE=bootcamp
T="--start-time 2026-11-02T06:00:00Z --end-time 2026-11-02T06:15:00Z --period 60"
aws cloudwatch get-metric-statistics --namespace AWS/ECS --metric-name CPUUtilization \
  --dimensions Name=ClusterName,Value=salt-sprint2-prod Name=ServiceName,Value=salt-sprint2-prod-app \
  --statistics Average Maximum $T
aws cloudwatch get-metric-statistics --namespace AWS/ECS --metric-name MemoryUtilization \
  --dimensions Name=ClusterName,Value=salt-sprint2-prod Name=ServiceName,Value=salt-sprint2-prod-app \
  --statistics Average Maximum $T
aws cloudwatch get-metric-statistics --namespace AWS/RDS --metric-name CPUUtilization \
  --dimensions Name=DBInstanceIdentifier,Value=salt-sprint2-prod-db --statistics Average Maximum $T
```

Task CPU near 100 % while RDS stays low means the single uvicorn process is the bottleneck.

k6 docs (2026-11-02):
https://grafana.com/docs/k6/latest/using-k6/scenarios/executors/ramping-arrival-rate/ ,
https://grafana.com/docs/k6/latest/using-k6/thresholds/ ,
https://grafana.com/docs/k6/latest/results-output/real-time/csv/
