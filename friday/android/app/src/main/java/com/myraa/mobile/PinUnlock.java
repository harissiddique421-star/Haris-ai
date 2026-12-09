package com.myraa.mobile;

import java.util.*;
import java.util.regex.*;

/**
 * Voice-only unlock, which the owner turned on themselves in Settings (behind FRIDAY's pattern lock),
 * knowing the risk: a good recording of their voice could open the phone.
 *
 * When Voice Guardian has just matched "Wake up FRIDAY" in the owner's voice on a locked phone, MainActivity
 * shows Android's lock screen and arms this with the saved PIN (kept encrypted with the Android Keystore).
 * FRIDAY's phone-control switch then presses the PIN keys on Android's own PIN pad, once. The PIN is held in
 * memory for a few seconds only, never logged, never sent anywhere. After two unlocks that did not work in a
 * row the feature turns itself off.
 */
final class PinUnlock {
  private PinUnlock(){}
  static final long ARM_MS=12_000;
  static final int MAX_FAILURES=2;
  static final Set<String> PAD_PACKAGES=new HashSet<>(Arrays.asList("com.android.systemui"));
  private static final Pattern DIGIT_LABEL=Pattern.compile("^([0-9])(?:[\\s,]*[a-z+]*)?$");
  private static final Set<String> ENTER=new HashSet<>(Arrays.asList("enter","ok","done","confirm","go","ٹھیک ہے","दर्ज करें"));

  static boolean validPin(String pin){return pin!=null&&pin.matches("[0-9]{4,16}");}

  private static char[] pin;private static long until=0;
  static synchronized void arm(String p,long now){if(!validPin(p))return;pin=p.toCharArray();until=now+ARM_MS;}
  static synchronized boolean armed(long now){if(until<=now)clear();return pin!=null;}
  /** The PIN, once: the first caller gets it and it is gone from memory afterwards. */
  static synchronized char[] take(long now){if(until<=now||pin==null){clear();return null;}char[] p=pin;pin=null;until=0;return p;}
  static synchronized void clear(){if(pin!=null)Arrays.fill(pin,'\0');pin=null;until=0;}

  static String norm(String s){return s==null?"":s.trim().toLowerCase(Locale.ROOT).replaceAll("\\s+"," ");}
  /** The digit a PIN-pad key types (by its view id "…:id/key5", else its label "5" or "5 JKL"), or -1. */
  static int digitOf(String viewId,String label){
    if(viewId!=null){Matcher m=Pattern.compile(":id/key([0-9])$").matcher(viewId);if(m.find())return m.group(1).charAt(0)-'0';}
    Matcher m=DIGIT_LABEL.matcher(norm(label));
    return m.matches()?m.group(1).charAt(0)-'0':-1;
  }
  static boolean isEnter(String viewId,String label){
    if(viewId!=null&&(viewId.endsWith(":id/key_enter")||viewId.endsWith(":id/pin_ok")))return true;
    return ENTER.contains(norm(label));
  }
  /** True when every digit of the PIN has a key on the screen. */
  static boolean padHas(Set<Integer> keys,char[] p){if(p==null)return false;for(char c:p)if(!keys.contains(c-'0'))return false;return true;}
}
