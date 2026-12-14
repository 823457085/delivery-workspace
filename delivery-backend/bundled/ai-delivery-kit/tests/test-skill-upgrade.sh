#!/usr/bin/env bash
# Regression fixtures for retired-skill migration during install/upgrade.
set -euo pipefail

KIT_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
INSTALL="${KIT_ROOT}/install.sh"
TMP_ROOT="$(mktemp -d "${TMPDIR:-/tmp}/ai-delivery-kit-skill-upgrade.XXXXXX")"
PASS=0
FAIL=0

LEGACY_SKILL_IDS=(
  test-api-automation-run
  test-ui-automation-run
  test-automation-heal
  test-automation-bug-record
  test-plan-coverage-review
  test-cases-coverage-review
)

cleanup() {
  rm -rf "$TMP_ROOT"
}
trap cleanup EXIT

log_pass() {
  PASS=$((PASS + 1))
  printf 'PASS: %s\n' "$1"
}

log_fail() {
  FAIL=$((FAIL + 1))
  printf 'FAIL: %s\n' "$1" >&2
}

assert_path_missing() {
  local label="$1"
  local path="$2"
  if [[ -e "$path" || -L "$path" ]]; then
    log_fail "${label}: expected missing ${path}"
    return 1
  fi
  return 0
}

assert_path_exists() {
  local label="$1"
  local path="$2"
  if [[ ! -e "$path" && ! -L "$path" ]]; then
    log_fail "${label}: expected present ${path}"
    return 1
  fi
  return 0
}

write_minimal_skill() {
  local dir="$1"
  local name="$2"
  mkdir -p "$dir"
  cat > "${dir}/SKILL.md" <<EOF
name: ${name}
description: fixture skill ${name}
EOF
}

create_legacy_prior_package() {
  local dest="$1"
  local skill_name="${2:-test-api-automation-run}"
  mkdir -p "${dest}/skills"
  cp "${KIT_ROOT}/kit.yaml" "${dest}/kit.yaml"
  cat > "${dest}/skills/manifest.tsv" <<EOF
# skill	targets	role	summary
${skill_name}	codex,cursor	qa	legacy install fixture
EOF
  write_minimal_skill "${dest}/skills/${skill_name}" "${skill_name}"
}

create_legacy_prior_package_six() {
  local dest="$1"
  local skill
  mkdir -p "${dest}/skills"
  cp "${KIT_ROOT}/kit.yaml" "${dest}/kit.yaml"
  {
    printf '# skill\ttargets\trole\tsummary\n'
    for skill in "${LEGACY_SKILL_IDS[@]}"; do
      printf '%s\tcodex,cursor\tqa\tlegacy six-skill fixture\n' "$skill"
    done
  } > "${dest}/skills/manifest.tsv"
  for skill in "${LEGACY_SKILL_IDS[@]}"; do
    write_minimal_skill "${dest}/skills/${skill}" "$skill"
  done
}

create_current_kit_package_link() {
  local package_dest="$1"
  mkdir -p "$(dirname "$package_dest")"
  ln -s "$KIT_ROOT" "$package_dest"
}

create_kit_copy_unterminated_retired_tsv() {
  local kit_copy="$1"
  cp -a "$KIT_ROOT" "$kit_copy"
  {
    printf '# legacy_name\treplacement_name\n'
    printf 'test-api-automation-run\ttest-automation-run\n'
    printf 'test-cases-coverage-review\ttest-design-review'
  } > "${kit_copy}/skills/retired-skills.tsv"
}

fixture_layout() {
  local id="$1"
  local root="${TMP_ROOT}/${id}"
  mkdir -p "${root}/codex/skills" "${root}/codex/ai-delivery-kit" \
    "${root}/cursor/skills" "${root}/cursor/ai-delivery-kit"
  printf '%s' "$root"
}

run_install() {
  local root="$1"
  local installer="$INSTALL"
  shift
  if [[ "${1:-}" == *.sh ]]; then
    installer="$1"
    shift
  fi
  CODEX_SKILLS_DIR="${root}/codex/skills" \
    AI_DELIVERY_KIT_CODEX_DEST="${root}/codex/ai-delivery-kit" \
    CURSOR_SKILLS_DIR="${root}/cursor/skills" \
    AI_DELIVERY_KIT_CURSOR_DEST="${root}/cursor/ai-delivery-kit" \
    bash "$installer" "$@"
}

test_old_clean_copy_upgrade() {
  local root skill backup
  root="$(fixture_layout clean-copy)"
  skill="${root}/codex/skills/test-api-automation-run"
  create_legacy_prior_package "${root}/codex/ai-delivery-kit" "test-api-automation-run"
  cp -R "${root}/codex/ai-delivery-kit/skills/test-api-automation-run" "$skill"

  run_install "$root" codex --mode copy >/dev/null

  backup="${root}/codex/skills-retired-backup/test-api-automation-run"
  if assert_path_missing "clean-copy active" "$skill" \
    && assert_path_exists "clean-copy backup" "$backup"; then
    log_pass "old clean copy upgrades and archives"
  fi
}

test_changed_copy_stays() {
  local root skill
  root="$(fixture_layout changed-copy)"
  skill="${root}/codex/skills/test-api-automation-run"
  create_legacy_prior_package "${root}/codex/ai-delivery-kit" "test-api-automation-run"
  cp -R "${root}/codex/ai-delivery-kit/skills/test-api-automation-run" "$skill"
  echo "edited" >> "${skill}/SKILL.md"

  run_install "$root" codex --mode copy >/dev/null

  if assert_path_exists "changed-copy active" "$skill" \
    && assert_path_missing "changed-copy backup" "${root}/codex/skills-retired-backup/test-api-automation-run"; then
    log_pass "edited copy stays in active skills"
  fi
}

test_same_checkout_link_upgrade() {
  local root skill backup skill_link
  root="$(fixture_layout same-checkout-link)"
  create_current_kit_package_link "${root}/codex/ai-delivery-kit"
  skill_link="${root}/codex/skills/test-ui-automation-run"
  mkdir -p "$(dirname "$skill_link")"
  ln -s "${KIT_ROOT}/skills/test-ui-automation-run" "$skill_link"

  run_install "$root" codex --mode link >/dev/null

  backup="${root}/codex/skills-retired-backup/test-ui-automation-run"
  if assert_path_missing "same-checkout-link active" "$skill_link" \
    && assert_path_exists "same-checkout-link backup" "$backup"; then
    log_pass "same-checkout link upgrade archives legacy symlink"
  fi
}

test_prior_package_current_manifest_link() {
  local root skill backup
  root="$(fixture_layout prior-current-manifest)"
  create_current_kit_package_link "${root}/codex/ai-delivery-kit"
  skill="${root}/codex/skills/test-automation-heal"
  mkdir -p "$(dirname "$skill")"
  ln -s "${KIT_ROOT}/skills/test-automation-heal" "$skill"

  run_install "$root" codex --mode link >/dev/null

  backup="${root}/codex/skills-retired-backup/test-automation-heal"
  if assert_path_missing "prior-current-manifest active" "$skill" \
    && assert_path_exists "prior-current-manifest backup" "$backup"; then
    log_pass "link upgrade works when prior package uses current manifest"
  fi
}

test_dangling_same_checkout_link() {
  local root skill backup
  root="$(fixture_layout dangling-same-checkout)"
  create_current_kit_package_link "${root}/codex/ai-delivery-kit"
  skill="${root}/codex/skills/test-automation-bug-record"
  mkdir -p "$(dirname "$skill")"
  ln -s "${KIT_ROOT}/skills/test-automation-bug-record" "$skill"

  run_install "$root" codex --mode link >/dev/null

  backup="${root}/codex/skills-retired-backup/test-automation-bug-record"
  if assert_path_missing "dangling-same-checkout active" "$skill" \
    && assert_path_exists "dangling-same-checkout backup" "$backup"; then
    log_pass "dangling same-checkout symlink is archived"
  fi
}

test_unknown_link_stays() {
  local root skill
  root="$(fixture_layout unknown-link)"
  skill="${root}/codex/skills/test-api-automation-run"
  mkdir -p "${root}/other"
  write_minimal_skill "${root}/other/test-api-automation-run" "test-api-automation-run"
  mkdir -p "$(dirname "$skill")"
  ln -s "${root}/other/test-api-automation-run" "$skill"
  create_legacy_prior_package "${root}/codex/ai-delivery-kit" "test-api-automation-run"

  run_install "$root" codex --mode copy >/dev/null

  if assert_path_exists "unknown-link active" "$skill"; then
    log_pass "unknown symlink stays in active skills"
  fi
}

test_dry_run_no_backup() {
  local root skill
  root="$(fixture_layout dry-run)"
  create_legacy_prior_package "${root}/codex/ai-delivery-kit" "test-api-automation-run"
  skill="${root}/codex/skills/test-api-automation-run"
  cp -R "${root}/codex/ai-delivery-kit/skills/test-api-automation-run" "$skill"

  run_install "$root" codex --mode copy --dry-run >/dev/null

  if assert_path_exists "dry-run active" "$skill" \
    && assert_path_missing "dry-run backup dir" "${root}/codex/skills-retired-backup"; then
    log_pass "dry-run leaves skills and backup untouched"
  fi
}

test_fresh_deep_destination() {
  local root
  root="${TMP_ROOT}/deep/nested/workstation"
  mkdir -p "${root}/codex/skills" "${root}/codex/ai-delivery-kit"

  run_install "$root" codex --mode copy >/dev/null

  if assert_path_exists "fresh-deep package" "${root}/codex/ai-delivery-kit/kit.yaml" \
    && assert_path_missing "fresh-deep backup" "${root}/codex/skills-retired-backup"; then
    log_pass "fresh deeply nested destination installs without backup side effects"
  fi
}

test_active_manifest_blocks_migration() {
  local root skill kit_copy installer backup
  root="$(fixture_layout active-manifest)"
  skill="${root}/codex/skills/test-api-automation-run"
  kit_copy="${root}/kit-with-legacy-listed"
  installer="${kit_copy}/install.sh"
  create_legacy_prior_package "${root}/codex/ai-delivery-kit" "test-api-automation-run"
  cp -R "${root}/codex/ai-delivery-kit/skills/test-api-automation-run" "$skill"

  cp -a "$KIT_ROOT" "$kit_copy"
  printf 'test-api-automation-run\tcodex,cursor\tqa\taccidental active listing\n' \
    >> "${kit_copy}/skills/manifest.tsv"

  run_install "$root" "$installer" codex --mode copy >/dev/null

  backup="${root}/codex/skills-retired-backup/test-api-automation-run"
  if assert_path_exists "active-manifest still installed" "$skill" \
    && assert_path_missing "active-manifest backup" "$backup"; then
    log_pass "active manifest listing blocks silent legacy migration"
  fi
}

test_repeated_upgrade_safe() {
  local root backup
  root="$(fixture_layout repeat)"
  create_legacy_prior_package "${root}/codex/ai-delivery-kit" "test-automation-bug-record"
  cp -R "${root}/codex/ai-delivery-kit/skills/test-automation-bug-record" \
    "${root}/codex/skills/test-automation-bug-record"

  run_install "$root" codex --mode copy >/dev/null
  backup="${root}/codex/skills-retired-backup/test-automation-bug-record"
  assert_path_exists "repeat first backup" "$backup" || return

  run_install "$root" codex --mode copy >/dev/null
  if assert_path_exists "repeat backup" "$backup"; then
    log_pass "second upgrade keeps first backup intact"
  fi
}

test_cursor_target_isolated() {
  local root codex_skill cursor_skill
  root="$(fixture_layout cursor-isolated)"
  create_legacy_prior_package "${root}/codex/ai-delivery-kit" "test-plan-coverage-review"
  create_legacy_prior_package "${root}/cursor/ai-delivery-kit" "test-plan-coverage-review"
  codex_skill="${root}/codex/skills/test-plan-coverage-review"
  cursor_skill="${root}/cursor/skills/test-plan-coverage-review"
  cp -R "${root}/codex/ai-delivery-kit/skills/test-plan-coverage-review" "$codex_skill"
  cp -R "${root}/cursor/ai-delivery-kit/skills/test-plan-coverage-review" "$cursor_skill"

  run_install "$root" cursor --mode copy >/dev/null

  if assert_path_missing "cursor migrated" "$cursor_skill" \
    && assert_path_exists "codex untouched" "$codex_skill"; then
    log_pass "cursor-only install migrates only cursor destination"
  fi
}

test_preexisting_backup_collision() {
  local root skill reserve
  root="$(fixture_layout backup-collision)"
  create_legacy_prior_package "${root}/codex/ai-delivery-kit" "test-cases-coverage-review"
  skill="${root}/codex/skills/test-cases-coverage-review"
  cp -R "${root}/codex/ai-delivery-kit/skills/test-cases-coverage-review" "$skill"
  reserve="${root}/codex/skills-retired-backup/test-cases-coverage-review"
  mkdir -p "$(dirname "$reserve")"
  write_minimal_skill "$reserve" "test-cases-coverage-review"

  run_install "$root" codex --mode copy >/dev/null

  if assert_path_exists "collision active" "$skill"; then
    log_pass "preexisting backup entry prevents overwrite"
  fi
}

test_final_retired_row_without_newline() {
  local root skill kit_copy installer backup
  root="$(fixture_layout unterminated-retired-tsv)"
  kit_copy="${root}/kit-unterminated-retired-tsv"
  installer="${kit_copy}/install.sh"
  create_legacy_prior_package "${root}/codex/ai-delivery-kit" "test-cases-coverage-review"
  skill="${root}/codex/skills/test-cases-coverage-review"
  cp -R "${root}/codex/ai-delivery-kit/skills/test-cases-coverage-review" "$skill"
  create_kit_copy_unterminated_retired_tsv "$kit_copy"

  run_install "$root" "$installer" codex --mode copy >/dev/null

  backup="${root}/codex/skills-retired-backup/test-cases-coverage-review"
  if assert_path_missing "unterminated-retired-tsv active" "$skill" \
    && assert_path_exists "unterminated-retired-tsv backup" "$backup"; then
    log_pass "final retired-skills.tsv row migrates without trailing newline"
  fi
}

test_old_install_uninstall_reinstall() {
  local root skill backup personal skill_path ok=1
  root="$(fixture_layout old-uninstall-reinstall)"
  personal="${root}/codex/skills/personal-local-skill"
  create_legacy_prior_package_six "${root}/codex/ai-delivery-kit"
  for skill in "${LEGACY_SKILL_IDS[@]}"; do
    skill_path="${root}/codex/skills/${skill}"
    cp -R "${root}/codex/ai-delivery-kit/skills/${skill}" "$skill_path"
  done
  write_minimal_skill "$personal" "personal-local-skill"

  run_install "$root" codex --uninstall >/dev/null
  for skill in "${LEGACY_SKILL_IDS[@]}"; do
    backup="${root}/codex/skills-retired-backup/${skill}"
    if ! assert_path_missing "old-uninstall active ${skill}" "${root}/codex/skills/${skill}"; then
      ok=0
    fi
    if ! assert_path_exists "old-uninstall backup ${skill}" "$backup"; then
      ok=0
    fi
  done
  if ! assert_path_exists "old-uninstall personal skill" "$personal"; then
    ok=0
  fi
  if ! assert_path_missing "old-uninstall package" "${root}/codex/ai-delivery-kit/kit.yaml"; then
    ok=0
  fi

  run_install "$root" codex --mode copy >/dev/null
  if assert_path_exists "reinstall package" "${root}/codex/ai-delivery-kit/kit.yaml" \
    && assert_path_exists "reinstall personal skill" "$personal" \
    && assert_path_exists "reinstall test-automation-run" "${root}/codex/skills/test-automation-run" \
    && [[ "$ok" == "1" ]]; then
    log_pass "old six-skill uninstall archives all legacy entries and reinstall preserves personal skill"
  fi
}

test_uninstall_preserves_edited_legacy() {
  local root skill
  root="$(fixture_layout uninstall-edited-legacy)"
  skill="${root}/codex/skills/test-api-automation-run"
  create_legacy_prior_package_six "${root}/codex/ai-delivery-kit"
  cp -R "${root}/codex/ai-delivery-kit/skills/test-api-automation-run" "$skill"
  echo "edited" >> "${skill}/SKILL.md"

  run_install "$root" codex --uninstall >/dev/null

  if assert_path_exists "uninstall-edited active" "$skill" \
    && assert_path_missing "uninstall-edited backup" "${root}/codex/skills-retired-backup/test-api-automation-run"; then
    log_pass "uninstall leaves edited legacy copy in active skills"
  fi
}

test_uninstall_dry_run_no_mutation() {
  local root skill
  root="$(fixture_layout uninstall-dry-run)"
  create_legacy_prior_package "${root}/codex/ai-delivery-kit" "test-api-automation-run"
  skill="${root}/codex/skills/test-api-automation-run"
  cp -R "${root}/codex/ai-delivery-kit/skills/test-api-automation-run" "$skill"

  run_install "$root" codex --uninstall --dry-run >/dev/null

  if assert_path_exists "uninstall-dry-run active" "$skill" \
    && assert_path_exists "uninstall-dry-run package" "${root}/codex/ai-delivery-kit/kit.yaml" \
    && assert_path_missing "uninstall-dry-run backup" "${root}/codex/skills-retired-backup"; then
    log_pass "uninstall dry-run leaves legacy skills and package untouched"
  fi
}

test_bad_retired_replacement_rejected() {
  local root kit_copy installer
  root="$(fixture_layout bad-retired-replacement)"
  kit_copy="${root}/kit-bad-retired"
  installer="${kit_copy}/install.sh"
  cp -a "$KIT_ROOT" "$kit_copy"
  printf 'test-api-automation-run\tnot-a-real-skill\n' >> "${kit_copy}/skills/retired-skills.tsv"
  create_legacy_prior_package "${root}/codex/ai-delivery-kit" "test-api-automation-run"

  if CODEX_SKILLS_DIR="${root}/codex/skills" \
    AI_DELIVERY_KIT_CODEX_DEST="${root}/codex/ai-delivery-kit" \
    bash "$installer" codex --mode copy >/dev/null 2>&1; then
    log_fail "bad retired replacement should fail install validation"
  else
    log_pass "invalid retired replacement blocks install"
  fi
}

test_validate_rejects_stale_retired_reference() {
  local kit_copy
  kit_copy="${TMP_ROOT}/kit-stale-retired-ref"
  cp -a "$KIT_ROOT" "$kit_copy"
  printf '\nStale invoke: test-api-automation-run\n' >> "${kit_copy}/skills/test-automation-run/SKILL.md"

  if bash "${kit_copy}/tests/validate-package.sh" >/dev/null 2>&1; then
    log_fail "stale retired reference outside 旧名称 line should fail package validation"
  else
    log_pass "stale retired reference in replacement SKILL.md fails validation"
  fi
}

test_relative_skills_destination() {
  local root work skill backup
  root="$(fixture_layout relative-dest)"
  work="${root}/work"
  mkdir -p "${work}/codex/ai-delivery-kit"
  create_legacy_prior_package "${work}/codex/ai-delivery-kit" "test-api-automation-run"
  skill="${work}/skills/test-api-automation-run"
  mkdir -p "$(dirname "$skill")"
  cp -R "${work}/codex/ai-delivery-kit/skills/test-api-automation-run" "$skill"

  (
    cd "$work" || exit 1
    CODEX_SKILLS_DIR="skills" \
      AI_DELIVERY_KIT_CODEX_DEST="codex/ai-delivery-kit" \
      bash "$INSTALL" codex --mode copy >/dev/null
  )

  backup="${work}/skills-retired-backup/test-api-automation-run"
  if assert_path_missing "relative-dest active" "$skill" \
    && assert_path_exists "relative-dest backup" "$backup"; then
    log_pass "relative skills destination archives legacy copy"
  fi
}

bash -n "$INSTALL"
if [[ "${AI_DELIVERY_KIT_SKIP_PACKAGE_VALIDATE:-}" != "1" ]]; then
  "$KIT_ROOT/tests/validate-package.sh" >/dev/null
fi

test_old_clean_copy_upgrade
test_changed_copy_stays
test_same_checkout_link_upgrade
test_prior_package_current_manifest_link
test_dangling_same_checkout_link
test_unknown_link_stays
test_dry_run_no_backup
test_fresh_deep_destination
test_active_manifest_blocks_migration
test_repeated_upgrade_safe
test_cursor_target_isolated
test_preexisting_backup_collision
test_final_retired_row_without_newline
test_old_install_uninstall_reinstall
test_uninstall_preserves_edited_legacy
test_uninstall_dry_run_no_mutation
test_bad_retired_replacement_rejected
test_validate_rejects_stale_retired_reference
test_relative_skills_destination

printf '\nSkill upgrade fixtures: %s passed, %s failed\n' "$PASS" "$FAIL"
if [[ "$FAIL" -gt 0 ]]; then
  exit 1
fi