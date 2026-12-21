# ACE aws-starter: runs one containerized service on AWS App Runner.
# KEEPS RUNNING AND BILLING while it exists (~$5/month idle at 0.5 vCPU / 1 GB, 1 instance).
# No database, NAT gateway or load balancer is created (those are the expensive parts).

terraform {
  required_version = ">= 1.6"
  required_providers {
    aws = { source = "hashicorp/aws", version = "~> 5.0" }
  }
}

variable "app_name" { type = string }
variable "image" {
  description = "Full ECR image URI with an immutable tag (from the deploy workflow)."
  type        = string
}
variable "port" {
  type    = number
  default = 3000
}
variable "health_path" {
  type    = string
  default = "/"
}
variable "cpu" {
  type    = string
  default = "512" # 0.5 vCPU
}
variable "memory" {
  type    = string
  default = "1024" # 1 GB
}
variable "max_instances" {
  description = "Upper bound on instances: caps the bill under traffic spikes."
  type        = number
  default     = 2
  validation {
    condition     = var.max_instances >= 1 && var.max_instances <= 10
    error_message = "max_instances must be 1-10."
  }
}
variable "env" {
  description = "Plain (non-secret) environment variables."
  type        = map(string)
  default     = {}
}
variable "secrets" {
  description = "Env var name -> Secrets Manager secret ARN. Values never pass through ACE."
  type        = map(string)
  default     = {}
}

locals {
  prefix = "ace-${var.app_name}"
  # Public images (public.ecr.aws/...) need no registry access role; used for smoke tests.
  public_image = startswith(var.image, "public.ecr.aws/")
  tags   = { "managed-by" = "ace", "ace-app" = var.app_name }
}

resource "aws_iam_role" "access" {
  name = "${local.prefix}-ecr-access"
  assume_role_policy = jsonencode({
    Version   = "2012-10-17"
    Statement = [{ Effect = "Allow", Principal = { Service = "build.apprunner.amazonaws.com" }, Action = "sts:AssumeRole" }]
  })
  tags = local.tags
}

resource "aws_iam_role_policy_attachment" "access" {
  role       = aws_iam_role.access.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSAppRunnerServicePolicyForECRAccess"
}

resource "aws_iam_role" "instance" {
  name = "${local.prefix}-instance"
  assume_role_policy = jsonencode({
    Version   = "2012-10-17"
    Statement = [{ Effect = "Allow", Principal = { Service = "tasks.apprunner.amazonaws.com" }, Action = "sts:AssumeRole" }]
  })
  tags = local.tags
}

resource "aws_iam_role_policy" "instance_secrets" {
  count = length(var.secrets) > 0 ? 1 : 0
  name  = "read-app-secrets"
  role  = aws_iam_role.instance.id
  policy = jsonencode({
    Version   = "2012-10-17"
    Statement = [{ Effect = "Allow", Action = ["secretsmanager:GetSecretValue"], Resource = values(var.secrets) }]
  })
}

resource "aws_apprunner_auto_scaling_configuration_version" "this" {
  auto_scaling_configuration_name = local.prefix
  min_size                        = 1
  max_size                        = var.max_instances
  max_concurrency                 = 100
  tags                            = local.tags
}

resource "aws_apprunner_service" "this" {
  service_name                   = local.prefix
  auto_scaling_configuration_arn = aws_apprunner_auto_scaling_configuration_version.this.arn

  source_configuration {
    auto_deployments_enabled = false
    dynamic "authentication_configuration" {
      for_each = local.public_image ? [] : [1]
      content { access_role_arn = aws_iam_role.access.arn }
    }
    image_repository {
      image_identifier      = var.image
      image_repository_type = local.public_image ? "ECR_PUBLIC" : "ECR"
      image_configuration {
        port                          = tostring(var.port)
        runtime_environment_variables = var.env
        runtime_environment_secrets   = var.secrets
      }
    }
  }

  instance_configuration {
    cpu               = var.cpu
    memory            = var.memory
    instance_role_arn = aws_iam_role.instance.arn
  }

  health_check_configuration {
    protocol            = "HTTP"
    path                = var.health_path
    interval            = 10
    healthy_threshold   = 1
    unhealthy_threshold = 5
  }

  tags = local.tags
}

output "url" { value = "https://${aws_apprunner_service.this.service_url}" }
output "service_arn" { value = aws_apprunner_service.this.arn }
