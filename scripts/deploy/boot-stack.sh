#!/bin/bash
set -euo pipefail

# Runs at boot, after the fixed network interface is attached (see asg-boot.sh),
# so a replaced app box comes back with everything on it and not only the server.
#
#   1. Brings up the long-lived containers from the compose file baked into the
#      machine image. Which ones is decided by the Parameter Store value
#      /pulse/boot/profiles (comma separated: tunnel, redis, broker; broker is Redis and RabbitMQ). Absent or empty
#      means none, so a new box never starts a second tunnel connector before the
#      tunnel routing has been changed for it.
#   2. Starts the server, then the client, each through its own blue/green deploy
#      script, with the last good tag recorded after its last passing deploy.
#      The server falls back to "latest" when no tag is recorded (today's
#      behaviour). The client and the chat service are skipped until each has a
#      recorded tag (chat: /pulse/last-good/chat, written by its own deploy script).
#
# Secrets are read here and exported only for the compose command.

REGION="eu-central-1"
COMPOSE_DIR="${PULSE_COMPOSE_DIR:-/opt/pulse/compose}"
SERVER_DEPLOY="${PULSE_SERVER_DEPLOY:-/opt/pulse/redeploy.sh}"
CLIENT_DEPLOY="${PULSE_CLIENT_DEPLOY:-/opt/pulse/client-redeploy.sh}"
CHAT_DEPLOY="${PULSE_CHAT_DEPLOY:-/opt/pulse/chat-redeploy.sh}"

last_good_param_name() {
    printf '/pulse/last-good/%s' "$1"
}

# Prints the recorded value, or nothing when the parameter does not exist.
read_param() {
    aws ssm get-parameter --region "$REGION" --name "$1" \
        --query Parameter.Value --output text 2>/dev/null || true
}

read_last_good() {
    read_param "$(last_good_param_name "$1")"
}

# Comma separated profiles from Parameter Store, with spaces removed. Nothing for
# an absent parameter or the literal "None" the CLI prints for an empty value.
boot_profiles() {
    local value
    value=$(read_param /pulse/boot/profiles | tr -d '[:space:]')
    if [ "$value" = "None" ]; then
        value=""
    fi
    printf '%s' "$value"
}

# The server's tag to boot: the last good one, or "latest".
server_boot_tag() {
    local tag
    tag=$(read_last_good server)
    if [ -z "$tag" ] || [ "$tag" = "None" ]; then
        tag="latest"
    fi
    printf '%s' "$tag"
}

# The compose file marks both networks external, so they must exist before
# `docker compose up`. Keep in sync with ensure_networks in ec2-redeploy.sh.
ensure_networks() {
    docker network inspect pulse_edge > /dev/null 2>&1 \
        || docker network create --subnet 172.30.0.0/24 --ip-range 172.30.0.128/25 pulse_edge > /dev/null
    docker network inspect pulse_internal > /dev/null 2>&1 \
        || docker network create --internal --subnet 172.30.1.0/24 pulse_internal > /dev/null
}

# The broker keeps its users on its data volume, which a replaced box does not
# have, so the application user is created again at every boot: wait until the
# broker answers, then run the script that adds the user (safe to repeat).
# Needs RABBITMQ_NODE_PASSWORD exported.
create_broker_user() {
    local compose="docker compose -f $COMPOSE_DIR/docker-compose.yml"
    local attempt
    for attempt in $(seq 1 45); do
        if $compose exec -T rabbitmq rabbitmq-diagnostics -q ping > /dev/null 2>&1; then
            $compose exec -T -e RABBITMQ_NODE_PASSWORD rabbitmq sh /etc/rabbitmq/create-node-user.sh
            return 0
        fi
        sleep 2
    done
    echo "WARNING: the broker did not answer, its application user was not created." >&2
}

start_infrastructure() {
    local profiles="$1"
    ensure_networks
    if [ -z "$profiles" ]; then
        echo "No boot profiles set: starting no compose containers."
        return 0
    fi
    case ",$profiles," in
        *,tunnel,*)
            TUNNEL_TOKEN=$(aws secretsmanager get-secret-value --region "$REGION" \
                --secret-id pulse/app/CLOUDFLARE_TUNNEL_TOKEN --query SecretString --output text)
            export TUNNEL_TOKEN
            ;;
    esac
    case ",$profiles," in
        *,redis,*|*,broker,*)
            REDIS_PASSWORD=$(aws secretsmanager get-secret-value --region "$REGION"                 --secret-id pulse/app/REDIS_PASSWORD --query SecretString --output text)
            export REDIS_PASSWORD
            ;;
    esac
    case ",$profiles," in
        *,broker,*)
            RABBITMQ_NODE_PASSWORD=$(aws secretsmanager get-secret-value --region "$REGION"                 --secret-id pulse/app/RABBITMQ_NODE_PASSWORD --query SecretString --output text)
            export RABBITMQ_NODE_PASSWORD
            ;;
    esac
    COMPOSE_PROFILES="$profiles" docker compose -f "$COMPOSE_DIR/docker-compose.yml" up -d
    case ",$profiles," in
        *,broker,*) create_broker_user ;;
    esac
    unset TUNNEL_TOKEN REDIS_PASSWORD RABBITMQ_NODE_PASSWORD
}

# Starts a service from its last good tag, or skips it when there is no tag or no deploy script.
start_from_last_good() {
    local name="$1" script="$2" tag
    tag=$(read_last_good "$name")
    if [ -n "$tag" ] && [ "$tag" != "None" ] && [ -f "$script" ]; then
        bash "$script" "$tag"
    else
        echo "No last good $name tag or no $name deploy script: not starting $name."
    fi
}

if [ -n "${BOOT_SOURCE_ONLY:-}" ]; then
    return 0
fi

start_infrastructure "$(boot_profiles)"

bash "$SERVER_DEPLOY" "$(server_boot_tag)"

start_from_last_good client "$CLIENT_DEPLOY"
start_from_last_good chat "$CHAT_DEPLOY"
