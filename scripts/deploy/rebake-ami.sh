#!/bin/bash
set -euo pipefail

# Run by the owner from their machine after a change to boot-stack.sh or to any
# of the three ec2-redeploy.sh scripts. A Deploy run sends the script to the box
# without saving it, while a replaced box runs the copies baked into the machine
# image. This writes the origin/main copies to the running box, checks them,
# bakes a new image and makes it the launch template default.
#
#   bash scripts/deploy/rebake-ami.sh            (does it)
#   DRY_RUN=1 bash scripts/deploy/rebake-ami.sh  (builds the payload, calls no AWS)

# Git Bash would rewrite /opt and /pulse arguments into Windows paths.
export MSYS_NO_PATHCONV=1
export AWS_PAGER=''

REGION="eu-central-1"
ASG_NAME="pulse-server-asg"
LAUNCH_TEMPLATE="pulse-server-lt"
BOX_DIR="/opt/pulse"
STAGE_DIR="/tmp/pulse-bake"

# <repo>:<path in the repo>:<file name on the box>
FILES=(
    "pulse--server:scripts/deploy/boot-stack.sh:boot-stack.sh"
    "pulse--server:scripts/deploy/ec2-redeploy.sh:redeploy.sh"
    "pulse--client:scripts/deploy/ec2-redeploy.sh:client-redeploy.sh"
    "pulse--chat:scripts/deploy/ec2-redeploy.sh:chat-redeploy.sh"
)

common_git_dir=$(git -C "$(dirname "$0")" rev-parse --path-format=absolute --git-common-dir)
PROJECTS_DIR=$(dirname "$(dirname "$common_git_dir")")

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

stage="set -eu\nmkdir -p $STAGE_DIR"
install=""
for entry in "${FILES[@]}"; do
    IFS=':' read -r repo path name <<< "$entry"
    git -C "$PROJECTS_DIR/$repo" fetch --quiet origin main
    git -C "$PROJECTS_DIR/$repo" show "origin/main:$path" | tr -d '\r' > "$work/$name"
    bash -n "$work/$name"
    sum=$(md5sum "$work/$name" | cut -d' ' -f1)
    payload=$(gzip -9 -n -c "$work/$name" | base64 | tr -d '\n')
    echo "$name  $sum  ($repo origin/main)"
    stage+="\necho $payload | base64 -d | gunzip > $STAGE_DIR/$name"
    stage+="\nbash -n $STAGE_DIR/$name"
    stage+="\necho '$sum  $STAGE_DIR/$name' | md5sum -c -"
    install+="\necho \"before: \$(md5sum $BOX_DIR/$name)\""
    install+="\ncp $STAGE_DIR/$name $BOX_DIR/$name"
    install+="\necho \"after:  \$(md5sum $BOX_DIR/$name)\""
done

# Every file is staged and checked before the first one on the box is replaced.
remote="$stage"
remote+="\necho \"RAG flag lines before: \$(grep -c 'RAG_ENABLED=true' $BOX_DIR/redeploy.sh || true)\""
remote+="$install"
remote+="\necho \"RAG flag lines after: \$(grep -c 'RAG_ENABLED=true' $BOX_DIR/redeploy.sh)\""
remote+="\nrm -rf $STAGE_DIR"

# The whole script travels as one command: newlines, quotes and backslashes are
# escaped for JSON.
script=$(printf '%b' "$remote")
script=${script//\\/\\\\}
script=${script//\"/\\\"}
script=${script//$'\n'/\\n}
printf '{"commands":["%s"]}' "$script" > "$work/params.json"

if [ -n "${DRY_RUN:-}" ]; then
    cp "$work/params.json" "${DRY_RUN_OUT:-/dev/null}"
    echo "Dry run: payload $(wc -c < "$work/params.json") bytes, nothing sent."
    exit 0
fi

instance=$(aws autoscaling describe-auto-scaling-groups --region "$REGION" \
    --auto-scaling-group-names "$ASG_NAME" \
    --query "AutoScalingGroups[0].Instances[?LifecycleState=='InService'] | [0].InstanceId" --output text)
echo "Writing the scripts to $instance"
# A relative file:// path, because aws.exe does not know Git Bash's /tmp.
command_id=$(cd "$work" && aws ssm send-command --region "$REGION" --instance-ids "$instance" \
    --document-name AWS-RunShellScript --parameters file://params.json \
    --query Command.CommandId --output text)
aws ssm wait command-executed --region "$REGION" --command-id "$command_id" --instance-id "$instance" || true
aws ssm get-command-invocation --region "$REGION" --command-id "$command_id" --instance-id "$instance" \
    --query '[Status,StandardOutputContent,StandardErrorContent]' --output text
status=$(aws ssm get-command-invocation --region "$REGION" --command-id "$command_id" --instance-id "$instance" \
    --query Status --output text)
[ "$status" = "Success" ] || { echo "The box was not updated, nothing baked."; exit 1; }

image_name="pulse-app-base-$(date -u +%Y%m%d-%H%M)"
image=$(aws ec2 create-image --region "$REGION" --instance-id "$instance" --no-reboot \
    --name "$image_name" --query ImageId --output text)
echo "Baking $image ($image_name), this takes a few minutes"
# The CLI waiter gives up after 10 minutes, and an image can take longer.
until aws ec2 wait image-available --region "$REGION" --image-ids "$image"; do
    state=$(aws ec2 describe-images --region "$REGION" --image-ids "$image" \
        --query 'Images[0].State' --output text)
    [ "$state" = "pending" ] || { echo "Image $image is $state, the default is unchanged."; exit 1; }
done

previous=$(aws ec2 describe-launch-template-versions --region "$REGION" \
    --launch-template-name "$LAUNCH_TEMPLATE" --versions '$Default' \
    --query 'LaunchTemplateVersions[0].VersionNumber' --output text)
version=$(aws ec2 create-launch-template-version --region "$REGION" \
    --launch-template-name "$LAUNCH_TEMPLATE" --source-version "$previous" \
    --launch-template-data "{\"ImageId\":\"$image\"}" \
    --query 'LaunchTemplateVersion.VersionNumber' --output text)

read -r -p "Make version $version ($image) the default instead of $previous? [y/N] " answer
if [ "$answer" != "y" ]; then
    echo "Default stays $previous. Version $version exists and is unused."
    exit 0
fi
aws ec2 modify-launch-template --region "$REGION" --launch-template-name "$LAUNCH_TEMPLATE" \
    --default-version "$version" > /dev/null

echo "Done: $LAUNCH_TEMPLATE v$version, $image. Record both in docs/DEPLOYMENT.md."
echo "Rollback: aws ec2 modify-launch-template --region $REGION --launch-template-name $LAUNCH_TEMPLATE --default-version $previous"
