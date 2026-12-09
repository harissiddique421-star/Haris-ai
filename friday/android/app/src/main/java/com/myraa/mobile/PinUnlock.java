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
 * memory for a few seconds only (or, for a pattern lock, draws the saved pattern on Android's pattern grid), never logged, never sent anywhere. After two unlocks that did not work in a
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
  /**
   * A pattern written as the dots in drawing order, numbered like a phone keypad (1 2 3 / 4 5 6 / 7 8 9),
   * for example "14789" for an L. Android needs at least 4 dots, each used once.
   */
  static boolean validPattern(String p){
    if(p==null||!p.matches("[1-9]{4,9}"))return false;
    boolean[] seen=new boolean[10];for(char c:p.toCharArray()){if(seen[c-'0'])return false;seen[c-'0']=true;}
    return true;
  }
  static boolean valid(String code,boolean pattern){return pattern?validPattern(code):validPin(code);}
  /** Centres of the pattern's dots, in order, on a 3x3 grid filling the middle square of the given view bounds. */
  static float[][] patternPoints(char[] code,int left,int top,int right,int bottom){
    float w=right-left,h=bottom-top,size=Math.min(w,h),cell=size/3f,x0=left+(w-size)/2f,y0=top+(h-size)/2f;
    float[][] out=new float[code.length][2];
    for(int i=0;i<code.length;i++){int d=code[i]-'1';out[i][0]=x0+cell*(d%3+0.5f);out[i][1]=y0+cell*(d/3+0.5f);}
    return out;
  }

  private static char[] pin;private static long until=0;private static boolean isPattern;
  static synchronized void arm(String p,boolean pattern,long now){if(!valid(p,pattern))return;pin=p.toCharArray();isPattern=pattern;until=now+ARM_MS;}
  static synchronized boolean pattern(){return isPattern;}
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
