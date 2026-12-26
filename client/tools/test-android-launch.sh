#!/usr/bin/env bash
# Only for the disposable AVD created on a hosted GitHub runner. No ROM.
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_ENVIRONMENT:-}" == github-hosted ]]
sdk="${ANDROID_HOME:?Android SDK is required}"
cli="$sdk/cmdline-tools/latest/bin"
export PATH="$sdk/platform-tools:$sdk/emulator:$PATH"
# The original API 36 image ships WebView 133 without the isolation API.
# Use the newest stable Google APIs phone image available on the runner.
image=$("$cli/sdkmanager" --list --channel=0 | awk '$1 ~ /^system-images;android-[0-9]+([.][0-9]+)?;google_apis;x86_64$/ {print $1}' | sort -Vu | tail -1)
: "${image:?No stable Android phone image found}"
target=$(cut -d ';' -f 2 <<<"$image")
echo "Testing on $image"
"$cli/sdkmanager" --install emulator "$image" >/dev/null
# avdmanager and the emulator can use different default config roots on Linux.
export ANDROID_USER_HOME="$RUNNER_TEMP/redux-android"
export ANDROID_EMULATOR_HOME="$ANDROID_USER_HOME"
export ANDROID_AVD_HOME="$ANDROID_USER_HOME/avd"
mkdir -p "$ANDROID_AVD_HOME"
avd="$ANDROID_AVD_HOME/redux.avd"
echo no | "$cli/avdmanager" create avd --force --name redux --package "$image" --device pixel_6 --path "$avd"
test -s "$avd/config.ini"
if [[ ! -s "$ANDROID_AVD_HOME/redux.ini" ]]; then
  printf 'avd.ini.encoding=UTF-8\npath=%s\ntarget=%s\n' "$avd" "$target" >"$ANDROID_AVD_HOME/redux.ini"
fi
emulator -list-avds | grep -Fx redux
if [[ ! -w /dev/kvm ]]; then
  sudo chgrp "$(id -gn)" /dev/kvm
  sudo chmod g+rw /dev/kvm
fi
export ANDROID_SERIAL=emulator-5554
emulator -avd redux -port 5554 -no-window -no-snapshot -noaudio -no-boot-anim \
  -gpu swiftshader -camera-back none -accel on >"$RUNNER_TEMP/avd.log" 2>&1 &
pid=$!
cleanup() {
  if [[ "$?" != 0 ]]; then
    tail -60 "$RUNNER_TEMP/avd.log"
    timeout 5 adb logcat -d -s ScudRaceAP chromium | tail -60 || true
  fi
  kill "$pid" || true
}
trap cleanup EXIT
for attempt in {1..60}; do
  kill -0 "$pid" || exit 1
  if timeout 3 adb get-state 2>/dev/null | grep -Fx device; then break; fi
  sleep 2
done
timeout 10 adb wait-for-device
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
  if [[ "$launch" == cold ]]; then
    adb shell input keyevent KEYCODE_HOME
    sleep 2
  fi
done
adb shell dumpsys webviewupdate | sed -n '1,14p'
# Exercise the actual WebView prompt and Android document picker. This
# disposable emulator never receives a ZIP or any user files.
python3 - <<'PYTHON'
import re
import subprocess
import time
import xml.etree.ElementTree as ET

def adb(*args):
    return subprocess.check_output(["adb", *args], text=True, timeout=20)

def tap(node):
    x1, y1, x2, y2 = map(int, re.findall(r"\d+", node.get("bounds")))
    adb("shell", "input", "tap", str((x1+x2)//2), str((y1+y2)//2))

labels = []
for attempt in range(10):
    # Shell-owned storage is available even before emulated storage mounts.
    # Use a fresh path so a failed dump cannot return a stale screen.
    path = f"/data/local/tmp/redux-{attempt}.xml"
    status = ""
    try:
        status = adb("shell", "uiautomator", "dump", path)
        xml = adb("shell", "cat", path)
        nodes = ET.fromstring(xml).findall(".//node")
    except (subprocess.SubprocessError, ET.ParseError) as error:
        print("UI snapshot unavailable:", error, status)
        time.sleep(2)
        continue
    labels = [(n, (n.get("text", "") or n.get("content-desc", "")).upper()) for n in nodes]
    # A clean Android installation explains immersive mode above the app.
    if any("VIEWING FULL SCREEN" in label for n, label in labels):
        got_it = next((n for n, label in labels if label == "GOT IT"), None)
        if got_it is not None:
            tap(got_it)
            print("Closed Android first-run fullscreen tutorial")
            time.sleep(1)
            continue
    choose = next((n for n, label in labels if "CHOOSE ROM ZIP" in label), None)
    if choose is not None:
        print("Redux WebView: CHOOSE ROM ZIP visible")
        tap(choose)
        break
    if any("UPDATE ANDROID SYSTEM WEBVIEW" in label for n, label in labels):
        print("::warning::Verified orientation. The emulator requires a newer Android System WebView for ROM import.")
        print("Android WebView diagnostic:", [label for n, label in labels if label][:5])
        raise SystemExit(0)
    time.sleep(2)
else:
    raise RuntimeError("ROM prompt not visible: "+str([label for n,label in labels if label][:12]))

for _ in range(12):
    time.sleep(1)
    activity = adb("shell", "dumpsys", "activity", "activities")
    if re.search(r"(topResumedActivity|mResumedActivity).*?(documentsui|ResolverActivity|ChooserActivity)", activity, re.I):
        print("Android document picker opened")
        adb("shell", "input", "keyevent", "KEYCODE_BACK")
        break
else:
    raise RuntimeError("Document picker did not open")
PYTHON
