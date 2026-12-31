# Checa para Android (APK)

Envoltura Capacitor de la app web `apps/checador/`. El APK abre https://draguz.com/apps/checador/,
así que **se actualiza sola** con cada cambio de la web; sólo hay que recompilar si cambia el icono,
los permisos o el nombre.

- Lo compila GitHub Actions (`.github/workflows/checa-apk.yml`) al cambiar esta carpeta.
- Descarga: https://github.com/draguz-web/draguz-web.github.io/releases/download/checa-apk/Checa.apk
- Firma: `android/checa-pruebas.jks` es una llave de PRUEBAS (pública en este repo). Antes de Play Store,
  crea una llave propia y ponla como secretos del repo: CHECA_KEYSTORE_B64, CHECA_KEYSTORE_PASSWORD,
  CHECA_KEY_ALIAS, CHECA_KEY_PASSWORD (Play App Signing permite cambiar la llave de subida).
- Sube `versionCode`/`versionName` en android/app/build.gradle en cada APK nuevo.
