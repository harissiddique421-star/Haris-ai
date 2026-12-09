package com.myraa.mobile;

import java.util.*;

/** Checks the voice PIN unlock rules: valid PINs, single use, short life, and reading Android's PIN pad. */
public class PinUnlockCheck {
  static int failed = 0;
  static void check(boolean ok, String what) { System.out.println((ok ? "ok   " : "FAIL ") + what); if (!ok) failed++; }
  public static void main(String[] a) {
    check(PinUnlock.validPin("1234") && PinUnlock.validPin("1234567890123456"), "4 to 16 digit PINs");
    check(!PinUnlock.validPin("123") && !PinUnlock.validPin("12a4") && !PinUnlock.validPin(null) && !PinUnlock.validPin("12345678901234567"), "anything else refused");
    long t = 5_000_000L;
    check(!PinUnlock.armed(t) && PinUnlock.take(t) == null, "nothing without a voice match");
    PinUnlock.arm("2580", t);
    check(PinUnlock.armed(t + 10), "armed after the voice match");
    char[] p = PinUnlock.take(t + 10);
    check(p != null && new String(p).equals("2580") && PinUnlock.take(t + 11) == null, "the PIN is handed out once");
    PinUnlock.arm("2580", t);
    check(PinUnlock.take(t + PinUnlock.ARM_MS + 1) == null && !PinUnlock.armed(t + PinUnlock.ARM_MS + 1), "gone after a few seconds");
    PinUnlock.arm("12", t);
    check(!PinUnlock.armed(t + 1), "an invalid PIN never arms");
    check(PinUnlock.digitOf("com.android.systemui:id/key7", "") == 7 && PinUnlock.digitOf(null, "5 JKL") == 5 && PinUnlock.digitOf(null, "0, +") == 0 && PinUnlock.digitOf(null, "2") == 2, "PIN pad keys by id or label");
    check(PinUnlock.digitOf(null, "Emergency call") == -1 && PinUnlock.digitOf(null, "12") == -1 && PinUnlock.digitOf("x:id/key_enter", "Enter") == -1, "other buttons are not digits");
    check(PinUnlock.isEnter("com.android.systemui:id/key_enter", "") && PinUnlock.isEnter(null, "OK") && !PinUnlock.isEnter(null, "Emergency call"), "Enter key");
    check(PinUnlock.padHas(new HashSet<>(Arrays.asList(0,1,2,3,4,5,6,7,8,9)), "2580".toCharArray()) && !PinUnlock.padHas(new HashSet<>(Arrays.asList(2,5,8)), "2580".toCharArray()), "pad must show every digit of the PIN");
    if (failed > 0) { System.out.println(failed + " PIN unlock checks failed."); System.exit(1); }
    System.out.println("PIN unlock checks passed.");
  }
}
