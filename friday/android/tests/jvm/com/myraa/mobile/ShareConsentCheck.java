package com.myraa.mobile;

import java.util.*;

/** Checks when FRIDAY may press Start on Android's screen-share prompt for the user. */
public class ShareConsentCheck {
  static int failed = 0;
  static void check(boolean ok, String what) { System.out.println((ok ? "ok   " : "FAIL ") + what); if (!ok) failed++; }
  public static void main(String[] a) {
    check(ShareConsent.isStart("Start now") && ShareConsent.isStart("  START ") && ShareConsent.isStart("Share screen"), "Start buttons on Android 10-15");
    check(ShareConsent.isStart("ابھی شروع کریں") && ShareConsent.isStart("अभी शुरू करें"), "Urdu and Hindi Start buttons");
    check(!ShareConsent.isStart("Cancel") && !ShareConsent.isStart("Don't allow") && !ShareConsent.isStart("Start recording or casting with FRIDAY?"), "never Cancel or the title");
    check(ShareConsent.namesApp(Arrays.asList("Start recording or casting with FRIDAY?", "Start"), "FRIDAY"), "prompt naming FRIDAY");
    check(!ShareConsent.namesApp(Arrays.asList("Start recording or casting with Zoom?", "Start"), "FRIDAY"), "another app's prompt is never pressed");
    check(!ShareConsent.namesApp(Arrays.asList("anything"), ""), "no app name: no press");
    long t = 1_000_000L;
    check(!ShareConsent.armed(t) && !ShareConsent.take(t), "not armed without a request");
    ShareConsent.arm(t);
    check(ShareConsent.armed(t + 1000), "armed after the user's request");
    check(ShareConsent.take(t + 1000) && !ShareConsent.take(t + 1001), "used once only");
    ShareConsent.arm(t);
    check(!ShareConsent.take(t + ShareConsent.ARM_MS + 1), "expires after a short time");
    ShareConsent.arm(t); ShareConsent.disarm();
    check(!ShareConsent.armed(t + 1), "disarmed once Android answered");
    if (failed > 0) { System.out.println(failed + " share-consent checks failed."); System.exit(1); }
    System.out.println("Share-consent checks passed.");
  }
}
