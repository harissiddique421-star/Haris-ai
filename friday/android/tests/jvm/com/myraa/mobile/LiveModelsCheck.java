package com.myraa.mobile;

import java.util.*;

/** Which Live model FRIDAY tries when Google refuses one (quota of 0 on a free project, or a retired model). */
public final class LiveModelsCheck {
  private static void check(String what,boolean ok){if(!ok)throw new AssertionError(what);System.out.println("ok   "+what);}
  /** The models tried for one call: the saved one, then at most three switches (MAX_FALLBACKS in recovery.ts). */
  private static List<String> call(String saved){List<String> tried=new ArrayList<>();tried.add(saved);for(int i=0;i<3;i++)tried.add(LiveModels.next(tried.get(tried.size()-1)));return tried;}
  public static void main(String[] args){
    check("a free project without Gemini 3.8 Live goes to the 2.5 native audio model next (rc.64 did, rc.66 stopped)",LiveModels.NATIVE_2_5.equals(LiveModels.next("gemini-3.8-live")));
    for(String saved:LiveModels.ALL)check("one call can reach every model from "+saved,new HashSet<>(call(saved)).equals(new HashSet<>(LiveModels.ALL)));
    check("a model typed by the user falls back to the default",LiveModels.DEFAULT.equals(LiveModels.next("my-own-model"))&&LiveModels.DEFAULT.equals(LiveModels.next(null)));
    check("models FRIDAY saved by itself move to the faster one, a typed model stays",LiveModels.outdated("gemini-3.8-live")&&LiveModels.outdated(LiveModels.NATIVE_2_5)&&!LiveModels.outdated("gemini-live-1")&&!LiveModels.outdated("my-own-model")&&!LiveModels.outdated(LiveModels.DEFAULT));
    check("spaces around the name do not matter",LiveModels.NATIVE_2_5.equals(LiveModels.next(" gemini-3.8-live ")));
  }
}
