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
variable "database" {
  description = "Create a DynamoDB table for the app (pay per request: $0 while idle). Its name is passed as ACE_TABLE."
  type        = bool
  default     = false
}

resource "aws_dynamodb_table" "app" {
  count        = var.database ? 1 : 0
  name         = "${local.prefix}-data"
  billing_mode = "PAY_PER_REQUEST" # no hourly charge; 25 GB storage always free
  hash_key     = "pk"
  range_key    = "sk"
  attribute {
    name = "pk"
    type = "S"
  }
  attribute {
    name = "sk"
    type = "S"
  }
  server_side_encryption { enabled = true }
  tags = local.tags
}

resource "aws_iam_role_policy" "data" {
  count = var.database ? 1 : 0
  name  = "app-table"
  role  = aws_iam_role.exec.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = ["dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:UpdateItem", "dynamodb:DeleteItem", "dynamodb:Query", "dynamodb:Scan", "dynamodb:BatchGetItem", "dynamodb:BatchWriteItem", "dynamodb:ConditionCheckItem", "dynamodb:TransactGetItems", "dynamodb:TransactWriteItems"]
      Resource = [aws_dynamodb_table.app[0].arn, "${aws_dynamodb_table.app[0].arn}/index/*"]
    }]
  })
}

output "table_name" { value = var.database ? aws_dynamodb_table.app[0].name : "" }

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
    variables = merge(var.env, nonsensitive(var.secret_env), var.database ? { ACE_TABLE = aws_dynamodb_table.app[0].name } : {}, {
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
# One after the other: AWS refuses two changes to a function at the same time (409 ResourceConflict),
# and creating the URL above adds a permission as well.
resource "aws_lambda_permission" "url" {
  statement_id           = "AllowPublicFunctionUrl"
  action                 = "lambda:InvokeFunctionUrl"
  function_name          = aws_lambda_function.app.function_name
  principal              = "*"
  function_url_auth_type = "NONE"
  depends_on             = [aws_lambda_function_url.app]
}

resource "aws_lambda_permission" "invoke" {
  statement_id  = "AllowInvokeViaFunctionUrl"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.app.function_name
  principal     = "*"
  depends_on    = [aws_lambda_permission.url]
}

output "url" { value = trimsuffix(aws_lambda_function_url.app.function_url, "/") }
output "function_name" { value = aws_lambda_function.app.function_name }

# ---------------------------------------------------------------------------------------------
# Alerts: email when the app crashes, returns server errors or is throttled.
# SNS email is free for the first 1,000 emails a month; CloudWatch gives 10 alarms free forever
# (3 per app here, $0.10 per alarm-month after that). AWS sends a confirmation email first.
# ---------------------------------------------------------------------------------------------
variable "alert_email" {
  description = "Email address for alerts. Empty: alarms still exist and show in the console, but nobody is emailed."
  type        = string
  default     = ""
}

resource "aws_sns_topic" "alerts" {
  name = "ace-${var.app_name}-alerts"
}

resource "aws_sns_topic_subscription" "email" {
  count     = var.alert_email == "" ? 0 : 1
  topic_arn = aws_sns_topic.alerts.arn
  protocol  = "email"
  endpoint  = var.alert_email
}

locals {
  alarms = {
    crashes = {
      metric    = "Errors"
      threshold = 1
      text      = "The app crashed or timed out at least once in 5 minutes."
    }
    server-errors = {
      metric    = "Url5xxCount"
      threshold = 5
      text      = "The app returned 5 or more server errors (HTTP 5xx) in 5 minutes."
    }
    throttled = {
      metric    = "Throttles"
      threshold = 1
      text      = "Requests were turned away because the app hit its concurrency limit."
    }
  }
}

resource "aws_cloudwatch_metric_alarm" "app" {
  for_each            = local.alarms
  alarm_name          = "ace-${var.app_name}-${each.key}"
  alarm_description   = each.value.text
  namespace           = "AWS/Lambda"
  metric_name         = each.value.metric
  dimensions          = { FunctionName = aws_lambda_function.app.function_name }
  statistic           = "Sum"
  period              = 300
  evaluation_periods  = 1
  threshold           = each.value.threshold
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alerts.arn]
  ok_actions          = [aws_sns_topic.alerts.arn]
}

output "alert_topic_arn" { value = aws_sns_topic.alerts.arn }
