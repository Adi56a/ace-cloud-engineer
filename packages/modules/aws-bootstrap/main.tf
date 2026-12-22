# ACE aws-bootstrap: the one-time foundation in the user's AWS account.
# Creates: GitHub OIDC provider, a deploy role limited by a permission boundary,
# a private encrypted S3 bucket for OpenTofu state, and an ECR repository.
# Nothing here runs compute. Cost: storage only (normally cents per month).

terraform {
  required_version = ">= 1.6"
  required_providers {
    aws = { source = "hashicorp/aws", version = "~> 5.0" }
  }
}

variable "app_name" {
  description = "Short app name (lowercase, digits, dashes)."
  type        = string
  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{1,30}$", var.app_name))
    error_message = "Use 2-31 lowercase letters, digits or dashes."
  }
}

variable "github_repository" {
  description = "owner/repo allowed to deploy (via GitHub Actions OIDC)."
  type        = string
}

variable "github_owner_id" {
  description = "Numeric GitHub owner ID (pins the trust to this exact account). \"*\" accepts any."
  type        = string
  default     = "*"
}

variable "github_repository_id" {
  description = "Numeric GitHub repository ID. \"*\" accepts any."
  type        = string
  default     = "*"
}

variable "deploy_branch" {
  description = "Only workflows on this branch may assume the deploy role."
  type        = string
  default     = "main"
}

variable "create_oidc_provider" {
  description = "Set false if the account already has the GitHub OIDC provider."
  type        = bool
  default     = true
}

data "aws_caller_identity" "me" {}
data "aws_region" "current" {}

locals {
  prefix   = "ace-${var.app_name}"
  tags     = { "managed-by" = "ace", "ace-app" = var.app_name }
  oidc     = "token.actions.githubusercontent.com"
  gh_owner = split("/", var.github_repository)[0]
  gh_repo  = split("/", var.github_repository)[1]
}

resource "aws_iam_openid_connect_provider" "github" {
  count          = var.create_oidc_provider ? 1 : 0
  url            = "https://${local.oidc}"
  client_id_list = ["sts.amazonaws.com"]
  tags           = local.tags
}

data "aws_iam_openid_connect_provider" "github" {
  count = var.create_oidc_provider ? 0 : 1
  url   = "https://${local.oidc}"
}

locals {
  oidc_arn = var.create_oidc_provider ? aws_iam_openid_connect_provider.github[0].arn : data.aws_iam_openid_connect_provider.github[0].arn
}

# --- State bucket: private, versioned, encrypted, TLS only -------------------
resource "aws_s3_bucket" "state" {
  bucket_prefix = "${local.prefix}-state-"
  tags          = local.tags
}

resource "aws_s3_bucket_versioning" "state" {
  bucket = aws_s3_bucket.state.id
  versioning_configuration { status = "Enabled" }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "state" {
  bucket = aws_s3_bucket.state.id
  rule {
    apply_server_side_encryption_by_default { sse_algorithm = "AES256" }
  }
}

resource "aws_s3_bucket_public_access_block" "state" {
  bucket                  = aws_s3_bucket.state.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_lifecycle_configuration" "state" {
  bucket = aws_s3_bucket.state.id
  rule {
    id     = "expire-old-state-versions"
    status = "Enabled"
    filter {}
    noncurrent_version_expiration { noncurrent_days = 90 }
  }
}

resource "aws_s3_bucket_policy" "state_tls" {
  bucket = aws_s3_bucket.state.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Sid       = "DenyInsecureTransport"
      Effect    = "Deny"
      Principal = "*"
      Action    = "s3:*"
      Resource  = [aws_s3_bucket.state.arn, "${aws_s3_bucket.state.arn}/*"]
      Condition = { Bool = { "aws:SecureTransport" = "false" } }
    }]
  })
}

# --- Container registry ------------------------------------------------------
resource "aws_ecr_repository" "app" {
  name                 = local.prefix
  image_tag_mutability = "IMMUTABLE"
  force_delete         = true
  image_scanning_configuration { scan_on_push = true }
  encryption_configuration { encryption_type = "AES256" }
  tags = local.tags
}

resource "aws_ecr_lifecycle_policy" "app" {
  repository = aws_ecr_repository.app.name
  policy = jsonencode({
    rules = [{
      rulePriority = 1
      description  = "Keep the last 10 images (rollback window) to limit storage cost"
      selection    = { tagStatus = "any", countType = "imageCountMoreThan", countNumber = 10 }
      action       = { type = "expire" }
    }]
  })
}

# --- Permission boundary: the most the deploy role can ever do ---------------
resource "aws_iam_policy" "boundary" {
  name        = "${local.prefix}-boundary"
  description = "ACE permission boundary: only this app's resources; no IAM users, no org/billing changes."
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "AppServices"
        Effect = "Allow"
        Action = [
          "lambda:*", "ssm:GetParameter", "ssm:GetParameters", "ssm:GetParametersByPath", "kms:Decrypt", "ecr:*", "s3:*", "cloudfront:*", "logs:*", "cloudwatch:*",
          "secretsmanager:*", "sns:*", "acm:*", "iam:PassRole", "iam:GetRole",
          "iam:CreateServiceLinkedRole", "sts:GetCallerIdentity",
        ]
        Resource = "*"
      },
      {
        # The app's own DynamoDB tables only (ace-<app>-*), when the app uses a database.
        Sid      = "OnlyAceTables"
        Effect   = "Allow"
        Action   = "dynamodb:*"
        Resource = "arn:aws:dynamodb:*:${data.aws_caller_identity.me.account_id}:table/${local.prefix}-*"
      },
      {
        Sid      = "OnlyAceRoles"
        Effect   = "Allow"
        Action   = ["iam:CreateRole", "iam:DeleteRole", "iam:AttachRolePolicy", "iam:DetachRolePolicy", "iam:PutRolePolicy", "iam:DeleteRolePolicy", "iam:TagRole", "iam:ListAttachedRolePolicies", "iam:ListRolePolicies", "iam:GetRolePolicy", "iam:ListInstanceProfilesForRole"]
        Resource = "arn:aws:iam::${data.aws_caller_identity.me.account_id}:role/${local.prefix}-*"
      },
      {
        Sid      = "NeverTheseRegardlessOfPolicy"
        Effect   = "Deny"
        Action   = ["iam:CreateUser", "iam:CreateAccessKey", "iam:DeleteRolePermissionsBoundary", "iam:PutRolePermissionsBoundary", "organizations:*", "account:*", "aws-portal:*", "billing:*"]
        Resource = "*"
      },
      {
        Sid      = "ProtectStateBucket"
        Effect   = "Deny"
        Action   = ["s3:DeleteBucket", "s3:PutBucketPolicy", "s3:DeleteBucketPolicy", "s3:PutBucketVersioning"]
        Resource = aws_s3_bucket.state.arn
      },
    ]
  })
  tags = local.tags
}

# --- Deploy role, assumable only by this repo's workflows on one branch -------
resource "aws_iam_role" "deploy" {
  name                 = "${local.prefix}-deploy"
  permissions_boundary = aws_iam_policy.boundary.arn
  max_session_duration = 3600
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Federated = local.oidc_arn }
      Action    = "sts:AssumeRoleWithWebIdentity"
      Condition = {
        StringEquals = {
          "${local.oidc}:aud" = "sts.amazonaws.com"
        }
        # GitHub sends either the classic subject or one with immutable owner/repo IDs
        # ("repo:owner@123/name@456:ref:..."). Pinning the IDs survives renames of the owner or repo.
        StringLike = {
          "${local.oidc}:sub" = [
            "repo:${var.github_repository}:ref:refs/heads/${var.deploy_branch}",
            "repo:${local.gh_owner}@${var.github_owner_id}/${local.gh_repo}@${var.github_repository_id}:ref:refs/heads/${var.deploy_branch}",
          ]
        }
      }
    }]
  })
  tags = local.tags
}

resource "aws_iam_role_policy_attachment" "deploy_power" {
  role       = aws_iam_role.deploy.name
  policy_arn = "arn:aws:iam::aws:policy/PowerUserAccess" # effective rights = intersection with the boundary
}

resource "aws_iam_role_policy" "deploy_iam" {
  name = "ace-roles"
  role = aws_iam_role.deploy.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = ["iam:CreateRole", "iam:DeleteRole", "iam:AttachRolePolicy", "iam:DetachRolePolicy", "iam:PutRolePolicy", "iam:DeleteRolePolicy", "iam:TagRole", "iam:PassRole", "iam:GetRole", "iam:ListAttachedRolePolicies", "iam:ListRolePolicies", "iam:GetRolePolicy", "iam:ListInstanceProfilesForRole"]
      Resource = "arn:aws:iam::${data.aws_caller_identity.me.account_id}:role/${local.prefix}-*"
    }]
  })
}

output "deploy_role_arn" { value = aws_iam_role.deploy.arn }
output "state_bucket" { value = aws_s3_bucket.state.bucket }
output "ecr_repository_url" { value = aws_ecr_repository.app.repository_url }
output "region" { value = data.aws_region.current.name }
