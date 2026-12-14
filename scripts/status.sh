#!/usr/bin/env bash

wait_frontend() {
  local group count attempt
  group=$(output campus-infra TargetGroup)

  # EC2 puede estar activa mientras Docker todavía compila la web.
  for ((attempt=0; attempt<60; attempt++)); do
    count=$(aws elbv2 describe-target-health --target-group-arn "$group" \
      --query "length(TargetHealthDescriptions[?TargetHealth.State=='healthy'])" --output text)
    if [[ $count == "$FRONTEND_INSTANCES" ]]; then
      return
    fi
    sleep 15
  done
  fail "Frontend incompleto. Revisa cloud-init-output.log en EC2."
}

status() {
  local group
  aws cloudformation describe-stacks --stack-name "campus-infra-$STAGE" \
    --query 'Stacks[0].Outputs[*].[OutputKey,OutputValue]' --output table
  group=$(output campus-infra TargetGroup)
  if [[ $group == None ]]; then
    return
  fi

  aws elbv2 describe-target-health --target-group-arn "$group" \
    --query 'TargetHealthDescriptions[*].[Target.Id,TargetHealth.State]' --output table
  if [[ $TLS == yes ]]; then
    echo "https://$PUBLIC_DOMAIN"
  else
    echo "http://$(output campus-infra Host)"
  fi
}
