# ACE infrastructure modules (OpenTofu)

Plain OpenTofu/Terraform modules that ACE writes into a user's repo (`infra/`). Everything runs in the **user's own AWS account**; ACE never holds AWS credentials.

| Module          | Creates                                                                                  | Keeps running?                                     | Typical cost                                                            |
| --------------- | ---------------------------------------------------------------------------------------- | -------------------------------------------------- | ----------------------------------------------------------------------- |
| `aws-bootstrap` | GitHub OIDC provider, deploy role + permission boundary, S3 state bucket, ECR repository | Storage only, nothing computes                     | ~$0 (cents for state + images; ECR 500 MB free for 12 months)           |
| `aws-starter`   | App Runner service (+ optional S3/CloudFront static site)                                | **Yes: App Runner bills while the service exists** | ~$5/mo idle (1 instance, 0.5 vCPU/1 GB, paused CPU), more under traffic |

Remove everything with `tofu destroy` in `infra/` (starter first, then bootstrap).
