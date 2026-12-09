package com.myraa.mobile;

import java.util.*;

/**
 * Pressing Start on Android's own screen-share prompt for the user, when they asked FRIDAY by voice to
 * share their screen. Android always shows that prompt (an app cannot skip it); FRIDAY's phone-control
 * switch may press it, but only:
 *  - within a short time after the user's own request (armed by MainActivity, used once),
 *  - on a system prompt that names FRIDAY (so another app's screen recording is never accepted),
 *  - on its Start button, never on anything else.
 */
final class ShareConsent {
  private ShareConsent(){}
  /** How long after the user's request the prompt may be pressed. */
  static final long ARM_MS=15_000;
  /** Packages that show the screen-capture prompt (Android's own system UI, also on Samsung and others). */
  static final Set<String> PROMPT_PACKAGES=new HashSet<>(Arrays.asList("com.android.systemui","android"));
  /** The prompt's Start button on Android 10 to 15, in English, Urdu and Hindi. */
  static final Set<String> START_LABELS=new HashSet<>(Arrays.asList(
    "start now","start","share screen","start sharing","share","start recording",
    "ابھی شروع کریں","شروع کریں","اسکرین شیئر کریں","अभी शुरू करें","शुरू करें","स्क्रीन शेयर करें"));
  private static long armedUntil=0;
  static synchronized void arm(long now){armedUntil=now+ARM_MS;}
  static synchronized boolean armed(long now){return armedUntil>now;}
  /** Takes the single use: true only for the first caller while armed. */
  static synchronized boolean take(long now){if(armedUntil<=now)return false;armedUntil=0;return true;}
  static synchronized void disarm(){armedUntil=0;}

  /** Same as MobileActions.normalize (kept here so this class has no Android dependency). */
  static String norm(String s){return s==null?"":s.trim().toLowerCase(Locale.ROOT).replaceAll("\\s+"," ");}
  static boolean isStart(String label){return START_LABELS.contains(norm(label));}
  /** The prompt is FRIDAY's own: some text on it names the app. */
  static boolean namesApp(Collection<String> texts,String app){
    String want=norm(app);if(want.isEmpty())return false;
    for(String t:texts)if(norm(t).contains(want))return true;
    return false;
  }
}
