#!/usr/bin/env bash
set -euo pipefail
mode=unsigned
case "$1" in
  windows)
    if [[ "${SIGNPATH_ENABLED:-false}" == true ]]; then
      [[ -z "$AZURE_CLIENT_ID$AZURE_TENANT_ID$AZURE_SUBSCRIPTION_ID$AZURE_ENDPOINT$AZURE_ACCOUNT$AZURE_PROFILE$SIGN_CERT_BASE64$SIGN_CERT_PASSWORD" ]] || { echo "::error::Tek bir Windows imzalama yöntemi seçin."; exit 1; }
      mode=signpath
    elif [[ -n "$AZURE_CLIENT_ID$AZURE_TENANT_ID$AZURE_SUBSCRIPTION_ID$AZURE_ENDPOINT$AZURE_ACCOUNT$AZURE_PROFILE" ]]; then
      : "${AZURE_CLIENT_ID:?}" "${AZURE_TENANT_ID:?}" "${AZURE_SUBSCRIPTION_ID:?}" "${AZURE_ENDPOINT:?}" "${AZURE_ACCOUNT:?}" "${AZURE_PROFILE:?}"
      [[ -z "$SIGN_CERT_BASE64$SIGN_CERT_PASSWORD" ]] || { echo "::error::Tek bir Windows imzalama yöntemi seçin."; exit 1; }
      mode=azure
    elif [[ -n "$SIGN_CERT_BASE64$SIGN_CERT_PASSWORD" ]]; then
      : "${SIGN_CERT_BASE64:?}" "${SIGN_CERT_PASSWORD:?}"
      mode=pfx
    fi ;;
  macos)
    if [[ -n "$APPLE_CERTIFICATE$APPLE_CERTIFICATE_PASSWORD$APPLE_SIGNING_IDENTITY$APPLE_ID$APPLE_PASSWORD$APPLE_TEAM_ID" ]]; then
      : "${APPLE_CERTIFICATE:?}" "${APPLE_CERTIFICATE_PASSWORD:?}" "${APPLE_SIGNING_IDENTITY:?}" "${APPLE_ID:?}" "${APPLE_PASSWORD:?}" "${APPLE_TEAM_ID:?}"
      [[ "$APPLE_SIGNING_IDENTITY" == "Developer ID Application: "* ]] || { echo "::error::Developer ID Application gerekli."; exit 1; }
      mode=apple
    fi ;;
  *) exit 1 ;;
esac
if [[ "$mode" == unsigned ]]; then
  case "${REQUIRE_SIGNING:-false}" in
    false) echo "::warning::$1 için imza yapılandırılmamış. Paket imzasız üretilecek. Yayın politikası ayrıca denetlenecek." ;;
    *) echo "::error::$1 imza ayarları zorunlu."; exit 1 ;;
  esac
fi
echo "mode=$mode" >> "$GITHUB_OUTPUT"
