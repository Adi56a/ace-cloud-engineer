# ACE aws-starter: runs one containerized web app on AWS Lambda behind a public HTTPS function URL.
# Costs nothing while idle: billed per request (AWS always-free tier: 1M requests and 400,000 GB-seconds
# per month). The container includes the AWS Lambda Web Adapter, so a normal HTTP server works unchanged.
# No database, NAT gateway or load balancer is created (those are the expensive parts).

terraform {
  required_version = ">= 1.6"
  required_providers {
    aws = { source = "hashicorp/aws", version = "~> 5.0" }
  }
}

variable "app_name" { type = string }
variable "image" {
  description = "Private ECR image URI (same account and region) with an immutable tag."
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
variable "memory" {
  description = "MB of memory (CPU scales with it). 1024 is a good default for web apps."
  type        = number
  default     = 1024
}
variable "timeout" {
  description = "Seconds per request before Lambda stops it."
  type        = number
  default     = 30
}
variable "reserved_concurrency" {
  description = "Hard cap on parallel instances (caps the bill). null = account default. New accounts cannot reserve."
  type        = number
  default     = null
}
variable "env" {
  description = "Plain (non-secret) environment variables."
  type        = map(string)
  default     = {}
}
variable "secret_env" {
  description = "Secret environment variables, read from SSM Parameter Store by the deploy workflow."
  type        = map(string)
  default     = {}
  sensitive   = true
}

locals {
  prefix = "ace-${var.app_name}"
  tags   = { "managed-by" = "ace", "ace-app" = var.app_name }
}

resource "aws_iam_role" "exec" {
  name = "${local.prefix}-exec"
  assume_role_policy = jsonencode({
    Version   = "2012-10-17"
    Statement = [{ Effect = "Allow", Principal = { Service = "lambda.amazonaws.com" }, Action = "sts:AssumeRole" }]
  })
  tags = local.tags
}

resource "aws_iam_role_policy_attachment" "logs" {
  role       = aws_iam_role.exec.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

resource "aws_cloudwatch_log_group" "app" {
  name              = "/aws/lambda/${local.prefix}"
  retention_in_days = 7 # keeps log storage cost near zero
  tags              = local.tags
}

resource "aws_lambda_function" "app" {
  function_name                  = local.prefix
  role                           = aws_iam_role.exec.arn
  package_type                   = "Image"
  image_uri                      = var.image
  architectures                  = ["x86_64"]
  memory_size                    = var.memory
  timeout                        = var.timeout
  reserved_concurrent_executions = var.reserved_concurrency == null ? -1 : var.reserved_concurrency

  environment {
    variables = merge(var.env, nonsensitive(var.secret_env), {
      PORT                         = tostring(var.port)
      AWS_LWA_PORT                 = tostring(var.port)
      AWS_LWA_READINESS_CHECK_PATH = var.health_path
    })
  }

  depends_on = [aws_cloudwatch_log_group.app, aws_iam_role_policy_attachment.logs]
  tags       = local.tags
}

resource "aws_lambda_function_url" "app" {
  function_name      = aws_lambda_function.app.function_name
  authorization_type = "NONE"
}

# Public function URLs need both permissions (InvokeFunctionUrl, and InvokeFunction via the URL only).
resource "aws_lambda_permission" "url" {
  statement_id           = "AllowPublicFunctionUrl"
  action                 = "lambda:InvokeFunctionUrl"
  function_name          = aws_lambda_function.app.function_name
  principal              = "*"
  function_url_auth_type = "NONE"
}

resource "aws_lambda_permission" "invoke" {
  statement_id  = "AllowInvokeViaFunctionUrl"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.app.function_name
  principal     = "*"
}

output "url" { value = trimsuffix(aws_lambda_function_url.app.function_url, "/") }
output "function_name" { value = aws_lambda_function.app.function_name }
