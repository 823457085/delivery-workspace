#!/usr/bin/env bash
set -euo pipefail

KIT_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
FAILED=0
WITH_SKILL_UPGRADES=0

while [[ "$#" -gt 0 ]]; do
  case "$1" in
    --with-skill-upgrades)
      WITH_SKILL_UPGRADES=1
      shift
      ;;
    -h|--help)
      echo "Usage: $0 [--with-skill-upgrades]" >&2
      exit 0
      ;;
    *)
      echo "unknown argument: $1" >&2
      exit 2
      ;;
  esac
done

require_file() {
  local path="$1"
  if [[ ! -f "${KIT_ROOT}/${path}" ]]; then
    echo "missing required file: ${path}" >&2
    FAILED=1
  fi
}

require_dir() {
  local path="$1"
  if [[ ! -d "${KIT_ROOT}/${path}" ]]; then
    echo "missing required directory: ${path}" >&2
    FAILED=1
  fi
}

check_skill_required_reads() {
  local skill="$1"
  local file="${KIT_ROOT}/skills/${skill}/SKILL.md"
  local section path
  [[ -f "$file" ]] || return 0
  section="$(awk '
    /^## 必须读取[[:space:]]*$/ { capture=1; next }
    capture && /^## / { exit }
    capture { print }
  ' "$file")"
  [[ -n "$section" ]] || return 0
  while IFS= read -r path; do
    [[ -z "$path" ]] && continue
    require_file "$path"
  done < <(printf '%s\n' "$section" | grep -oE '(core|artifacts|prompts|adapters)/[A-Za-z0-9._/-]+\.(md|yaml|yml|tsv)' | sort -u)
}

manifest_lists_skill() {
  local skill="$1"
  local row
  while IFS=$'\t' read -r row _rest; do
    [[ -z "${row:-}" || "${row:0:1}" == "#" ]] && continue
    if [[ "$row" == "$skill" ]]; then
      return 0
    fi
  done < "${KIT_ROOT}/skills/manifest.tsv"
  return 1
}

skill_name_is_safe() {
  local name="$1"
  [[ -n "$name" && "$name" != *'/'* && "$name" != *'..'* ]]
}

skill_id_is_canonical() {
  local name="$1"
  [[ "$name" =~ ^[a-z0-9]+(-[a-z0-9]+)*$ ]]
}

skill_legacy_token_pattern() {
  local legacy="$1"
  printf '(^|[^[:alnum:]-])%s([^[:alnum:]-]|$)' "$legacy"
}

replacement_for_retired_legacy() {
  local legacy="$1"
  local i
  for i in "${!RETIRED_LEGACY[@]}"; do
    if [[ "${RETIRED_LEGACY[$i]}" == "$legacy" ]]; then
      printf '%s' "${RETIRED_REPLACEMENT[$i]}"
      return 0
    fi
  done
  return 1
}

retired_legacy_ref_allowed() {
  local file="$1"
  local line_num="$2"
  local legacy="$3"
  local replacement line

  if ! replacement="$(replacement_for_retired_legacy "$legacy")"; then
    return 1
  fi
  if [[ "$file" != "${KIT_ROOT}/skills/${replacement}/SKILL.md" ]]; then
    return 1
  fi
  line="$(sed -n "${line_num}p" "$file")"
  [[ "$line" =~ ^[[:space:]]*旧名称 ]]
}

report_rg_matches() {
  local label="$1"
  local matches="$2"
  [[ -z "$matches" ]] && return 1
  echo "$label" >&2
  printf '%s\n' "$matches" >&2
  return 0
}

require_file "kit.yaml"
require_file "README.md"
require_file "core/gates.md"
require_file "core/gate-policy.md"
require_file "core/ai-friendly.md"
require_file "core/code-review-standard.md"
require_file "core/unit-test-standard.md"
require_file "core/api-contract-standard.md"
require_file "core/db-change-standard.md"
require_file "core/self-test-evidence-standard.md"
require_file "core/frontend-quality-standard.md"
require_file "core/repo-extension-standard.md"
require_file "core/artifacts.yaml"
require_file "core/deliverables.yaml"
require_file "core/checkpoints.yaml"
require_file "core/sop-delivery-process.md"
require_file "core/sop-delivery-process.yaml"
require_file "artifacts/templates/PRD.md"
require_file "artifacts/templates/prd-self-check.md"
require_file "artifacts/templates/gate-report.md"
require_file "artifacts/templates/demand-intake.md"
require_file "artifacts/templates/weekly-planning-record.md"
require_file "artifacts/templates/insertion-assessment.md"
require_file "artifacts/templates/iteration-retrospective.md"
require_file "artifacts/schemas/gate-result-schema.md"
require_file "artifacts/schemas/repo-profile-schema.md"
require_file "scripts/resolve-repo-extension.py"
require_file "prompts/gate-review.md"
require_file "prompts/R0-prd-self-check.md"
require_file "skills/manifest.tsv"
require_file "skills/retired-skills.tsv"
require_file "adapters/codex/AGENTS.md.template"
require_file "adapters/cursor/rules/ai-delivery-kit.mdc.template"
require_file "adapters/gate-engine/package-contract.md"
require_file "adapters/ai-delivery-hub/package-loader.md"

require_dir "core"
require_dir "artifacts/templates"
require_dir "prompts"
require_dir "skills"
require_dir "adapters"

declare -a ACTIVE_SKILLS=()
while IFS=$'\t' read -r skill targets role summary || [[ -n "${skill:-}" ]]; do
  [[ -z "${skill:-}" || "${skill:0:1}" == "#" ]] && continue
  ACTIVE_SKILLS+=("$skill")
  require_file "skills/${skill}/SKILL.md"
  if [[ -f "${KIT_ROOT}/skills/${skill}/SKILL.md" ]]; then
    if ! grep -q "^name:[[:space:]]*${skill}[[:space:]]*$" "${KIT_ROOT}/skills/${skill}/SKILL.md"; then
      echo "skill name mismatch: ${skill}" >&2
      FAILED=1
    fi
    check_skill_required_reads "$skill"
  fi
done < "${KIT_ROOT}/skills/manifest.tsv"

dup_manifest="$(
  awk -F'\t' '
    /^#/ { next }
    NF == 0 { next }
    { c[$1]++ }
    END { for (s in c) if (c[s] > 1) print s }
  ' "${KIT_ROOT}/skills/manifest.tsv" | sort
)"
if [[ -n "$dup_manifest" ]]; then
  echo "duplicate manifest skill ids:" >&2
  printf '%s\n' "$dup_manifest" >&2
  FAILED=1
fi

declare -a RETIRED_LEGACY=()
declare -a RETIRED_REPLACEMENT=()
if [[ -f "${KIT_ROOT}/skills/retired-skills.tsv" ]]; then
  while IFS=$'\t' read -r legacy replacement _ || [[ -n "${legacy:-}" ]]; do
    [[ -z "${legacy:-}" || "${legacy:0:1}" == "#" ]] && continue
    if [[ -z "${replacement:-}" ]]; then
      echo "retired-skills: missing replacement for legacy id: ${legacy}" >&2
      FAILED=1
      continue
    fi

    if [[ "${#RETIRED_LEGACY[@]}" -gt 0 ]]; then
      for seen in "${RETIRED_LEGACY[@]}"; do
        if [[ "$seen" == "$legacy" ]]; then
          echo "retired-skills: duplicate legacy id ${legacy}" >&2
          FAILED=1
        fi
      done
    fi
    RETIRED_LEGACY+=("$legacy")
    RETIRED_REPLACEMENT+=("$replacement")

    if ! skill_id_is_canonical "$legacy" || ! skill_id_is_canonical "$replacement"; then
      echo "retired-skills: skill id must be lowercase hyphenated (${legacy} -> ${replacement})" >&2
      FAILED=1
    fi
    if ! skill_name_is_safe "$legacy" || ! skill_name_is_safe "$replacement"; then
      echo "retired-skills: unsafe skill name (${legacy} -> ${replacement})" >&2
      FAILED=1
    fi
    if manifest_lists_skill "$legacy"; then
      echo "retired-skills: legacy id still active in manifest: ${legacy}" >&2
      FAILED=1
    fi
    if ! manifest_lists_skill "$replacement"; then
      echo "retired-skills: replacement not in active manifest: ${replacement}" >&2
      FAILED=1
    fi
  done < "${KIT_ROOT}/skills/retired-skills.tsv"
fi

while IFS= read -r deliverable_skill; do
  [[ -z "$deliverable_skill" ]] && continue
  if ! manifest_lists_skill "$deliverable_skill"; then
    echo "deliverables.yaml: skill/review_skill is not an active manifest skill: ${deliverable_skill}" >&2
    FAILED=1
  fi
done < <(awk '/^[[:space:]]+(skill|review_skill):/ {
  sub(/^[[:space:]]+/, "", $0)
  sub(/^[^:]+:[[:space:]]*/, "", $0)
  gsub(/\r/, "", $0)
  gsub(/[[:space:]]+$/, "", $0)
  if ($0 != "") print $0
}' "${KIT_ROOT}/core/deliverables.yaml")

RETIRED_REF_PATHS=(
  "${KIT_ROOT}/core"
  "${KIT_ROOT}/prompts"
  "${KIT_ROOT}/guides"
  "${KIT_ROOT}/artifacts/templates"
  "${KIT_ROOT}/adapters/codex"
  "${KIT_ROOT}/adapters/cursor"
  "${KIT_ROOT}/adapters/gate-engine"
  "${KIT_ROOT}/adapters/ai-delivery-hub"
  "${KIT_ROOT}/skills"
)

for legacy in "${RETIRED_LEGACY[@]}"; do
  pattern="$(skill_legacy_token_pattern "$legacy")"
  hits="$(rg -n -e "$pattern" "${RETIRED_REF_PATHS[@]}" --glob '!retired-skills.tsv' 2>/dev/null || true)"
  stale_hits=""
  while IFS= read -r hit; do
    [[ -z "$hit" ]] && continue
    file="${hit%%:*}"
    rest="${hit#*:}"
    line_num="${rest%%:*}"
    if retired_legacy_ref_allowed "$file" "$line_num" "$legacy"; then
      continue
    fi
    stale_hits+="${hit}"$'\n'
  done <<< "$hits"
  if report_rg_matches "retired skill referenced in maintained workflow sources: ${legacy}" "$stale_hits"; then
    FAILED=1
  fi
done

check_skill_markdown_link() {
  local skill_id="$1"
  local skill_file="${KIT_ROOT}/skills/${skill_id}/SKILL.md"
  local link target

  [[ -f "$skill_file" ]] || return 0
  while IFS= read -r link; do
    [[ -z "$link" ]] && continue
    target="${KIT_ROOT}/skills/${skill_id}/${link}"
    if [[ ! -f "$target" ]]; then
      echo "broken local link in ${skill_id}/SKILL.md: ${link}" >&2
      FAILED=1
    fi
  done < <(grep -oE '\[[^]]+\]\((references/[^)]+\.md)\)' "$skill_file" \
    | sed -E 's/.*\((references\/[^)]+)\).*/\1/')
}

check_skill_markdown_link "test-design-review"
check_skill_markdown_link "test-automation-run"

opencore_hits="$(rg -n "[o]pencore/" "${KIT_ROOT}" 2>/dev/null || true)"
if report_rg_matches "found accidental opencore path replacements:" "$opencore_hits"; then
  FAILED=1
fi

ACTIVE_SCAN_PATHS=(
  "README.md"
  "kit.yaml"
  "core"
  "artifacts"
  "prompts"
  "skills"
  "adapters"
)

OBSOLETE_PATTERNS=(
  "OPENSPEC_ROOT"
  "openspec_path"
  "spec_id"
  "spec_version"
  "openspec:artifact"
  "openspec_gate_runs"
  "ai-delivery-gate"
  "openspec-runner-server"
  "AI Delivery Runner"
  "OpenSpec"
  "openspec-review-hub($|[^-[:alnum:]_])"
)

for pattern in "${OBSOLETE_PATTERNS[@]}"; do
  obsolete_hits="$(rg -n "${pattern}" "${ACTIVE_SCAN_PATHS[@]/#/${KIT_ROOT}/}" 2>/dev/null || true)"
  if report_rg_matches "found obsolete active AI Delivery Kit token: ${pattern}" "$obsolete_hits"; then
    FAILED=1
  fi
done

if [[ "$FAILED" == "1" ]]; then
  exit 1
fi

echo "AI Delivery Kit package is valid."

if [[ "$WITH_SKILL_UPGRADES" == "1" ]]; then
  AI_DELIVERY_KIT_SKIP_PACKAGE_VALIDATE=1 bash "${KIT_ROOT}/tests/test-skill-upgrade.sh"
fi