variable "aws_account_id" {
  type = string
}

variable "aws_region" {
  type    = string
  default = "ap-southeast-2"
}

variable "environment" {
  type = string

  validation {
    condition     = contains(["dev", "staging", "demo"], var.environment)
    error_message = "Use dev, staging, or demo."
  }
}

variable "vpc_cidr" {
  description = "IPv4 /16 used for two public and two private subnets."
  type        = string

  validation {
    condition     = can(cidrnetmask(var.vpc_cidr)) && endswith(var.vpc_cidr, "/16")
    error_message = "Use a valid IPv4 /16 network."
  }
}

variable "certificate_arn" {
  description = "Issued ACM certificate in this account and region covering the Strata and API hostnames."
  type        = string
}

variable "hosts" {
  description = "Fully qualified domain names without scheme or path. Auth points to this environment's Keycloak."
  type = object({
    strata = string
    fm     = string
    api    = string
    auth   = string
  })

  validation {
    condition = alltrue([
      for host in values(var.hosts) : can(regex("^[a-z0-9-]+(\\.[a-z0-9-]+)+$", host))
    ]) && length(distinct(values(var.hosts))) == 4
    error_message = "Use four distinct, lowercase DNS hostnames."
  }
}

variable "github_oidc_provider_arn" {
  type = string
}

variable "github_deploy_subject" {
  description = "Exact GitHub OIDC subject for the corresponding protected environment."
  type        = string

  validation {
    condition     = can(regex("^repo:[a-zA-Z0-9_.@-]+/[a-zA-Z0-9_.@-]+:environment:${var.environment}$", var.github_deploy_subject))
    error_message = "Use the exact repository subject ending in the selected environment."
  }
}

variable "clamav_host" {
  description = "Reachable private ClamAV hostname and optional port."
  type        = string
}

variable "runtime_environment" {
  description = "Non-secret optional settings only, for example MAIL_FROM or mock integration URLs."
  type        = map(string)
  default     = {}

  validation {
    condition = alltrue([
      for key in keys(var.runtime_environment) : contains([
        "MAIL_FROM", "SMS_PROVIDER_URL", "PAYMENTS_PROVIDER_URL",
        "AI_FALLBACK_URL", "RESIDENT_APP_WEBHOOK_URL", "FEATURE_FLAGS"
      ], key)
    ])
    error_message = "Use only the supported non-secret integration settings."
  }
}
