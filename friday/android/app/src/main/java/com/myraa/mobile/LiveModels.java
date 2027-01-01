package com.myraa.mobile;

import java.util.*;

/**
 * The Gemini Live models FRIDAY can use, in the order they are tried when Google refuses one.
 * Which of them a free Google project may use differs: some projects have a quota of 0 for
 * Gemini 3.8 Live but can use the 2.5 native audio model. So a model leaves this list only once
 * Google really refuses it for everyone; a refused model just costs one quick extra try.
 */
final class LiveModels {
  private LiveModels(){}
  /** Free and paid keys; Google's fast default mode starts speaking much sooner than 3.8 Live (no thinkingLevel is sent). */
  static final String DEFAULT="gemini-4-live";
  static final String LIVE_3_8="gemini-3.8-live";
  /** Google lists its earliest shutdown as 31 March 2027. */
  static final String NATIVE_2_5="gemini-2.5-flash-native-audio-preview-12-2025";
  static final List<String> ALL=Collections.unmodifiableList(Arrays.asList(DEFAULT,LIVE_3_8,NATIVE_2_5,"gemini-live-1"));

  /** Models an earlier FRIDAY saved by itself (its default, or after a refusal); they move to DEFAULT once. A typed model stays. */
  static boolean outdated(String saved){return LIVE_3_8.equals(saved)||NATIVE_2_5.equals(saved);}

  /** The model to try after this one was refused. It goes round, so a call can reach every model whichever is saved. */
  static String next(String refused){return ALL.get((ALL.indexOf(refused==null?"":refused.trim())+1)%ALL.size());}
}
