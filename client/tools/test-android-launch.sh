#!/usr/bin/env bash
# Only for the disposable AVD created on a hosted GitHub runner. No ROM.
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_ENVIRONMENT:-}" == github-hosted ]]
sdk="${ANDROID_HOME:?Android SDK is required}"
image='system-images;android-36;google_apis;x86_64'
cli="$sdk/cmdline-tools/latest/bin"
export PATH="$sdk/platform-tools:$sdk/emulator:$PATH"
"$cli/sdkmanager" --install emulator "$image" >/dev/null
echo no | "$cli/avdmanager" create avd --force --name redux --package "$image" --device pixel_6
if [[ ! -w /dev/kvm ]]; then
  sudo chgrp "$(id -gn)" /dev/kvm
  sudo chmod g+rw /dev/kvm
fi
export ANDROID_SERIAL=emulator-5554
emulator -avd redux -port 5554 -no-window -no-snapshot -noaudio -no-boot-anim \
  -gpu swiftshader_indirect -camera-back none -accel on >"$RUNNER_TEMP/avd.log" 2>&1 &
pid=$!
cleanup() {
  if [[ "$?" != 0 ]]; then
    tail -60 "$RUNNER_TEMP/avd.log"
    adb logcat -d -s ScudRaceAP AndroidRuntime | tail -50 || true
  fi
  kill "$pid" || true
}
trap cleanup EXIT
timeout 150 adb wait-for-device
timeout 180 bash -c 'until [[ $(adb shell getprop sys.boot_completed | tr -d "\r") == 1 ]]; do sleep 2; done'
adb shell input keyevent KEYCODE_WAKEUP
adb shell wm dismiss-keyguard
adb shell settings put system accelerometer_rotation 0
adb shell settings put system user_rotation 0
adb shell input keyevent KEYCODE_HOME
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
pkg=io.github.scudraceap.debug
# Check the actual display dimensions, including the initial portrait baseline.
check_orientation() {
  adb exec-out screencap -p | python3 -c '
import struct, sys
w, h = struct.unpack(">II", sys.stdin.buffer.read()[16:24])
print(f"{sys.argv[1]} check: {w} x {h}")
assert (w > h if sys.argv[1] == "landscape" else w < h)
' "$1"
}
check_orientation portrait
for launch in cold resumed; do
  echo "Checking $launch launch"
  adb shell am start -W -n "$pkg/io.github.scudraceap.MainActivity"
  sleep 6
  adb shell pidof "$pkg"
  adb shell dumpsys activity activities | grep -E "(topResumedActivity|mResumedActivity).*io.github.scudraceap.debug"
  check_orientation landscape
  adb shell input keyevent KEYCODE_HOME
  sleep 2
done
if adb logcat -d -s ScudRaceAP | grep -F 'Startup stage: menu'; then
  echo "Redux WebView initialized."
else
  echo "::warning::Orientation verified. Check emulator WebView support before testing the ROM prompt."
  adb shell dumpsys webviewupdate | head -18
fi
