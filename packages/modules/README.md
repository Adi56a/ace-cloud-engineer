# ACE infrastructure modules (OpenTofu)

Plain OpenTofu/Terraform modules that ACE writes into a user's repo (`infra/`). Everything runs in the **user's own AWS account**; ACE never holds AWS credentials.

| Module          | Creates                                                                                      | Keeps running?                            | Typical cost                                                       |
| --------------- | -------------------------------------------------------------------------------------------- | ----------------------------------------- | ------------------------------------------------------------------ |
| `aws-bootstrap` | GitHub OIDC provider, deploy role + permission boundary, S3 state bucket, ECR repository     | Storage only, nothing computes            | ~$0 (cents for state + images; ECR 500 MB free for 12 months)      |
| `aws-starter`   | Lambda function (container image + Web Adapter) with a public HTTPS function URL, 7-day logs | **No: $0 while idle**, billed per request | $0 within the always-free tier (1M requests + 400k GB-s per month) |

Remove everything with `tofu destroy` in `infra/` (starter first, then bootstrap).
