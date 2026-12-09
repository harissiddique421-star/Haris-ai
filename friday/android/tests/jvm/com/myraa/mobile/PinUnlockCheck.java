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
    PinUnlock.arm("2580", false, t);
    check(PinUnlock.armed(t + 10), "armed after the voice match");
    char[] p = PinUnlock.take(t + 10);
    check(p != null && new String(p).equals("2580") && PinUnlock.take(t + 11) == null, "the PIN is handed out once");
    PinUnlock.arm("2580", false, t);
    check(PinUnlock.take(t + PinUnlock.ARM_MS + 1) == null && !PinUnlock.armed(t + PinUnlock.ARM_MS + 1), "gone after a few seconds");
    PinUnlock.arm("12", false, t);
    check(!PinUnlock.armed(t + 1), "an invalid PIN never arms");
    check(PinUnlock.digitOf("com.android.systemui:id/key7", "") == 7 && PinUnlock.digitOf(null, "5 JKL") == 5 && PinUnlock.digitOf(null, "0, +") == 0 && PinUnlock.digitOf(null, "2") == 2, "PIN pad keys by id or label");
    check(PinUnlock.digitOf(null, "Emergency call") == -1 && PinUnlock.digitOf(null, "12") == -1 && PinUnlock.digitOf("x:id/key_enter", "Enter") == -1, "other buttons are not digits");
    check(PinUnlock.isEnter("com.android.systemui:id/key_enter", "") && PinUnlock.isEnter(null, "OK") && !PinUnlock.isEnter(null, "Emergency call"), "Enter key");
    check(PinUnlock.padHas(new HashSet<>(Arrays.asList(0,1,2,3,4,5,6,7,8,9)), "2580".toCharArray()) && !PinUnlock.padHas(new HashSet<>(Arrays.asList(2,5,8)), "2580".toCharArray()), "pad must show every digit of the PIN");
    check(PinUnlock.validPattern("14789") && PinUnlock.validPattern("123456789") && PinUnlock.validPattern("1235"), "patterns: 4 to 9 dots");
    check(!PinUnlock.validPattern("123") && !PinUnlock.validPattern("1231") && !PinUnlock.validPattern("1230") && !PinUnlock.validPattern(null), "too short, repeated or 0 refused");
    PinUnlock.arm("14789", true, t);
    check(PinUnlock.armed(t + 1) && PinUnlock.pattern(), "a pattern arms as a pattern");
    PinUnlock.clear();
    PinUnlock.arm("1234", true, t);
    check(PinUnlock.armed(t + 1), "1234 is also a valid pattern");
    PinUnlock.clear();
    float[][] pts = PinUnlock.patternPoints("159".toCharArray(), 0, 100, 300, 400);
    check(pts[0][0] == 50 && pts[0][1] == 150 && pts[1][0] == 150 && pts[1][1] == 250 && pts[2][0] == 250 && pts[2][1] == 350, "dot centres on the grid");
    float[][] wide = PinUnlock.patternPoints("3".toCharArray(), 0, 0, 600, 300);
    check(wide[0][0] == 400 && wide[0][1] == 50, "grid is the middle square of a wide view");
    if (failed > 0) { System.out.println(failed + " PIN unlock checks failed."); System.exit(1); }
    System.out.println("PIN unlock checks passed.");
  }
}
