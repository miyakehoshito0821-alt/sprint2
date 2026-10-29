output "alb_dns_name" {
  description = "Entry point: http://<alb_dns_name>/ (ENV-02)"
  value       = module.alb.dns_name
}

output "ecr_repository_urls" {
  description = "ECR repositories for the frontend and backend images"
  value       = { for k, r in aws_ecr_repository.app : k => r.repository_url }
}

output "ecs_cluster_name" {
  value = module.ecs_cluster.name
}

output "ecs_service_name" {
  value = aws_ecs_service.app.name
}

output "oneoff_task_definition_families" {
  description = "Task definition families for FN-01 (migrate), FN-02 (initial-users) and FN-03 (user-admin)"
  value       = { for k, m in module.ecs_oneoff : k => m.task_definition_family }
}

output "oneoff_network_configuration" {
  description = "Subnets and security group to pass to RunTask for the one-off tasks"
  value = {
    subnets          = module.vpc.public_subnets
    security_groups  = [module.ecs_sg.id]
    assign_public_ip = "ENABLED"
  }
}

output "log_group_name" {
  value = aws_cloudwatch_log_group.app.name
}

output "db_instance_address" {
  value = module.db.db_instance_address
}

output "github_plan_role_arn" {
  value = aws_iam_role.github_plan.arn
}

output "github_deploy_role_arn" {
  value = aws_iam_role.github_deploy.arn
}
