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
  static final String DEFAULT="gemini-3.8-live";
  /** Google lists its earliest shutdown as 31 March 2027. */
  static final String NATIVE_2_5="gemini-2.5-flash-native-audio-preview-12-2025";
  static final List<String> ALL=Collections.unmodifiableList(Arrays.asList(DEFAULT,NATIVE_2_5,"gemini-live-1"));

  /** The model to try after this one was refused. It goes round, so a call can reach every model whichever is saved. */
  static String next(String refused){return ALL.get((ALL.indexOf(refused==null?"":refused.trim())+1)%ALL.size());}
}
