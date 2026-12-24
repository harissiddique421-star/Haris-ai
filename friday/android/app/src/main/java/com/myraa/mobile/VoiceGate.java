package com.myraa.mobile;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/**
 * Voice ID gate for the Live call: microphone audio reaches Gemini only when it is the owner's
 * voice, and the owner's turn ends when the OWNER stops talking, not when the whole room is quiet.
 * Runs on the phone, on its own thread, one check at a time.
 *
 * Speech: Silero VAD (32 ms chunks) plus loudness. Loudness only separates talkers inside a turn:
 * any speech up to 20 dB quieter than the owner's usual level is checked by voiceprint, so the
 * owner is heard from across the room too. Each burst learns its talker's
 * level (70th percentile of its voiced chunks); after the owner has been verified once, the call
 * remembers the owner's level. A chunk counts as the talker still speaking only when the VAD hears
 * speech AND it is within 6 dB of that level, so quieter background talk does not keep a turn open
 * and does not reset the end-of-turn timer.
 *
 * Each burst is held back until its first 1.2 s (SpeakerProfile.CHECK_MS) has been compared with
 * the owner's voiceprint:
 *  - owner: the held audio and the rest of the turn are released (FRIDAY may be interrupted);
 *  - close but under the threshold: one more check on 2 s of the same burst;
 *  - anyone else: replaced by silence. When it was as loud as the owner and only just missed
 *    (overlapping voices), the event is "unclear" so FRIDAY can ask the owner to repeat.
 * While the owner talks the voiceprint is checked again every 1.5 s on the last 1.2 s. If it no
 * longer matches, someone else (as loud as the owner) has taken over: the owner's turn ends there.
 * The turn ends ("end") after the silence time without owner-level speech (600 ms by default),
 * whatever the room does. A burst too short for its first check is checked during that silence, on
 * the same audio, so the check does not add to the wait. If the owner starts, much louder, while
 * another voice's burst is still being held, the held part is dropped and checking starts again
 * from the owner.
 * While someone else talks, a jump of 8 dB (the owner starting close to the phone) starts a new
 * burst at once, and the voiceprint is checked every 2 s, so background voices never keep FRIDAY
 * stuck listening and never lock the owner out.
 *
 * Steady background noise (fan, AC, traffic, hiss) is learnt from the audio the VAD hears as no
 * speech while listening (NoiseReducer). Once there is noise worth removing, each voice check scores
 * both the audio as recorded and a copy with that noise turned down, and keeps the better of the
 * two (the cleaned score a little lowered, see NoiseReducer.PENALTY): the owner is still recognised in loud steady noise, and since the copy only removes noise,
 * other people's voices stay as unlike the owner's as before (measured in VoiceGateCheck).
 *
 * Output is in the same order as the input: owner audio as recorded, everything else as a count
 * of silent samples, so Gemini hears silence (and is told the turn ended) as soon as the owner
 * stops, even while others keep talking.
 */
final class VoiceGate {
  static final int CHUNK=SileroVad.CHUNK,RATE=SileroVad.RATE,CHUNK_MS=CHUNK*1000/RATE;
  static final float ON=0.5f,OFF=0.35f;
  private static final int START=2,PRE=10,MIN_SPEECH=8;
  /**
   * After this much silence (96 ms) a burst that has not been checked yet is checked at once, on
   * exactly the audio the end-of-turn check would use, so a short command's voice check runs while
   * the end-of-turn silence is still being timed instead of after it.
   */
  private static final int EARLY=3;
  /**
   * On a phone whose voice check takes longer than the end-of-turn silence, an early check that
   * turns out wasted (the owner goes on talking after a short pause) delays the real one by a whole
   * check, so there the pause must be 256 ms before the early check runs (measured: with 96 ms a
   * 1.1 s command with two small pauses cost two wasted 0.8 s checks, and its turn ended 2.4 s late).
   */
  private static final int EARLY_SLOW=8;
  /** A first check that would only come in the last 256 ms before the end of the turn counts as too late. */
  private static final int LATE=8;
  /** End-of-turn silence for the Live call: default and limits (500 ms is the shortest Google recommends). */
  static final int DEFAULT_END_MS=500,MIN_END_MS=400,MAX_END_MS=1000;
  static int clampEnd(int ms){return Math.max(MIN_END_MS,Math.min(MAX_END_MS,ms));}
  private static final int CHECK=SpeakerProfile.CHECK_MS/CHUNK_MS+PRE,SECOND=2000/CHUNK_MS+PRE;
  private static final int RECHECK_OWNER=1500/CHUNK_MS,RECHECK_OTHER=2000/CHUNK_MS,WINDOW=SpeakerProfile.CHECK_MS/CHUNK_MS+3;
  /** How far under the threshold a first check may be and still get the longer second check. */
  static final double NEAR=0.06;
  /** A rejected burst this close to the threshold, and as loud as the owner, is "unclear" (overlap). */
  static final double UNCLEAR=0.10;
  /**
   * A recheck during the owner's turn this far under the threshold is clearly another voice and ends
   * the turn at once. A weaker miss (the owner pausing, quieter or turning away) ends it only when
   * the next recheck misses too, so the owner is not cut off mid-command by one low score.
   */
  static final double TAKEOVER=0.15;
  /** A rejected voice this close under the threshold is "low" confidence: FRIDAY asks to repeat, runs nothing. */
  static final double LOW=0.08;
  /**
   * Within 20 dB of the owner's level may start a burst (the voiceprint, not loudness, decides who it
   * is: before rc.50 this was 9 dB, so once the owner had spoken close to the phone, the same owner
   * from across the room was never even checked); a turn continues only on speech within 6 dB of its
   * talker's level (quieter voices around count as silence); 8 dB above the background starts a new burst.
   */
  static final double START_LEVEL=0.1,KEEP_TALKER=0.5,JUMP=2.5;

  enum State { LISTENING, SPEECH_DETECTED, VERIFYING_SPEAKER, AUTHORIZED_USER, UNKNOWN_SPEAKER }
  /** True while the gate is behind real time (audio queued): optional re-checks wait, so it catches up. */
  interface Behind { boolean now(); }
  Behind behind=()->false;
  /** Watchdog: an owner turn never stays open longer than this, whatever keeps it open. */
  static final int MAX_TURN_MS=30_000;
  private static final int MAX_TURN=MAX_TURN_MS/CHUNK_MS,TURN_REPORT=10_000/CHUNK_MS;
  /**
   * Why the last owner turn ended, and what happened during it (for the log): how long the owner
   * spoke, how many 32 ms chunks of quieter background speech were ignored (they never reset the
   * end-of-turn timer) and how many chunks at the owner's level reset it.
   */
  String endInfo="";
  /** While an owner turn is open: chunks of the turn, background chunks ignored, timer resets by owner-level speech. */
  private int turnChunks,bgIgnored,resets;
  /** Similarity of 16 kHz speech (floats -1..1) to the owner's voice; NaN when it cannot be computed. */
  interface Scorer { double score(float[] wav); }
  interface Output {
    void owner(short[] pcm);
    void silence(int samples);
    /**
     * owner (allowed: may interrupt FRIDAY), end (the owner's turn ended), unknown (ignored),
     * unclear (overlapping voices, ask the owner to repeat), noise.
     */
    void event(String name,double score);
  }

  private final SileroVad vad;
  private final Scorer scorer;
  private final double threshold;
  private final int silenceChunks;
  /** Score of the current burst computed early (EARLY chunks into a pause), NaN when none. */
  private double early=Double.NaN;
  private boolean earlyTried;
  /** How many chunks of the current burst the last voice check covered (0 = none yet), so the same audio is never checked twice. */
  private int scoredChunks;
  private final short[] pending=new short[CHUNK];private int pendingLen;
  private final float[] floats=new float[CHUNK];
  private final ArrayDeque<short[]> before=new ArrayDeque<>();
  private final ArrayDeque<Double> beforeLevels=new ArrayDeque<>();
  private final List<short[]> burst=new ArrayList<>();
  private final List<Double> burstLevels=new ArrayList<>();
  private final ArrayDeque<short[]> recent=new ArrayDeque<>();
  private final ArrayDeque<Double> recentLevels=new ArrayDeque<>();
  /** Levels of the owner's own speech in this turn (last 3 s), for the end-of-turn decision. */
  private final ArrayDeque<Double> turnLevels=new ArrayDeque<>();
  private static final int TURN_LEVELS=3000/CHUNK_MS;
  private State state=State.LISTENING;
  private int above,silence,sinceCheck,jump,voicedChunks;
  /** Rechecks in a row during the owner's turn that scored under threshold-NEAR (but not clearly another voice). */
  private int weakRechecks;
  /** A held burst's talker level counts as known after this much speech (640 ms); only then can a louder voice cut in. */
  private static final int SETTLED=20;
  private boolean secondDone;
  /** Level of the current burst's talker, and of the owner once verified in this call (0 = not known). */
  private double talkerLevel,ownerLevel;
  // Counters for the diagnostics line.
  int owners,unknowns,checks,lows,cleaned;double lastScore=Double.NaN,bestRejected=Double.NaN;long checkMs;
  /** Learns steady background noise while nobody speaks; voice checks also score a copy without it. */
  final NoiseReducer noise=new NoiseReducer();

  /** silenceMs: how long the owner must be quiet before the turn ends (clamped to 400-1000 ms). */
  VoiceGate(SileroVad vad,Scorer scorer,double threshold,int silenceMs){
    this.vad=vad;this.scorer=scorer;this.threshold=threshold;
    silenceChunks=Math.max(1,(clampEnd(silenceMs)+CHUNK_MS/2)/CHUNK_MS);
  }
  /** The end-of-turn silence actually used, in milliseconds. */
  int endMs(){return silenceChunks*CHUNK_MS;}
  /**
   * Times one voice check on CHECK_MS of silence before the call's first word, so the gate knows from
   * the start whether this phone's checks are slow (see EARLY_SLOW) and the first real check does not
   * also pay for warming up. The result is not used.
   */
  void warmUp(){
    long t=System.nanoTime();
    try{scorer.score(new float[(SpeakerProfile.CHECK_MS/CHUNK_MS+PRE)*CHUNK]);}catch(RuntimeException ignored){}
    checkMs=(System.nanoTime()-t)/1_000_000;
  }
  State state(){return state;}
  double threshold(){return threshold;}
  double ownerLevel(){return ownerLevel;}

  /** Feeds microphone audio (any length); results go to out, in order. */
  void push(short[] pcm,int len,Output out){
    int i=0;
    while(i<len){
      int n=Math.min(CHUNK-pendingLen,len-i);
      System.arraycopy(pcm,i,pending,pendingLen,n);pendingLen+=n;i+=n;
      if(pendingLen==CHUNK){chunk(pending.clone(),out);pendingLen=0;}
    }
  }

  private void chunk(short[] c,Output out){
    for(int k=0;k<CHUNK;k++)floats[k]=c[k]/32768f;
    float p=vad.process(floats);
    double level=SpeechSegmenter.rms(c);
    switch(state){
      case LISTENING:{
        out.silence(CHUNK);
        if(p<OFF)noise.learn(floats);
        before.add(c);beforeLevels.add(level);if(before.size()>PRE){before.poll();beforeLevels.poll();}
        // Once the owner's level is known, quieter background talk does not start a burst at all.
        boolean candidate=p>=ON&&(ownerLevel==0||level>=ownerLevel*START_LEVEL);
        if(candidate){if(++above>=START)startBurst(before,beforeLevels);}
        else above=0;
        return;
      }
      case SPEECH_DETECTED: case VERIFYING_SPEAKER:{
        // Someone much louder (the owner, close to the phone) starts while another voice's burst is
        // still being held: drop the held part (it was the other voice) and verify from here, so the
        // owner is not judged on the background talker's audio.
        if(p>=ON&&talkerLevel>0&&voicedChunks>=SETTLED&&level>=talkerLevel*JUMP&&(ownerLevel==0||level>=ownerLevel*START_LEVEL)){
          if(++jump>=START){
            burst.add(c);burstLevels.add(level);
            int keep=Math.min(burst.size(),PRE);
            out.silence((burst.size()-keep)*CHUNK);unknowns++;out.event("unknown",Double.NaN);
            ArrayDeque<short[]> pre=new ArrayDeque<>(burst.subList(burst.size()-keep,burst.size()));
            ArrayDeque<Double> preL=new ArrayDeque<>(burstLevels.subList(burst.size()-keep,burst.size()));
            startBurst(pre,preL);return;
          }
          burst.add(c);burstLevels.add(level);silence=0;return;
        }
        jump=0;
        burst.add(c);burstLevels.add(level);
        if(p>=ON){talkerLevel=voicedLevel(burstLevels,burst.size());voicedChunks++;}
        silence=nextSilence(p,level,silence);
        if(silence==0){early=Double.NaN;earlyTried=false;} // the talker went on: an early score no longer covers the burst
        if(silence>=silenceChunks){
          // The burst ended before the first check: a short command, or noise.
          int voiced=burst.size()-silence;
          if(voiced-PRE<MIN_SPEECH){out.silence(burst.size()*CHUNK);out.event("noise",Double.NaN);reset();return;}
          int want=Math.min(burst.size(),voiced+EARLY);
          // Already scored on this audio (an early check, or the regular check when the burst was only just long enough): reuse it.
          double s=!Double.isNaN(early)?early:scoredChunks>=want?lastScore:check(burst,want);
          if(s>=threshold){release(out,s);out.event("end",s);reset();}
          else{out.silence(burst.size()*CHUNK);rejected(out,s);reset();}
          return;
        }
        int need=secondDone?SECOND:CHECK,voicedNow=burst.size()-silence;
        // A pause in a burst whose next check would not come before the turn ends (or only just before):
        // check now, on exactly the audio the end-of-turn check would use, while the silence is timed.
        int earlyAfter=checkMs*2>silenceChunks*CHUNK_MS?EARLY_SLOW:EARLY; // a check longer than half the end-of-turn silence: slow phone
        if(silence>=earlyAfter&&!earlyTried&&!behind.now()&&voicedNow-PRE>=MIN_SPEECH&&burst.size()+silenceChunks-silence<need+LATE){
          earlyTried=true;early=check(burst,voicedNow+EARLY);scoredChunks=voicedNow+EARLY;return;
        }
        // Already scored up to this pause: wait for the end of the turn or for the talker to go on.
        if(!Double.isNaN(early))return;
        if(burst.size()<need)return;
        state=State.VERIFYING_SPEAKER;
        double s=check(burst,burst.size());scoredChunks=burst.size();
        if(s>=threshold){release(out,s);state=State.AUTHORIZED_USER;sinceCheck=0;weakRechecks=0;recentFrom(burst,burstLevels);seedTurn(burstLevels);}
        else if(!secondDone&&s>=threshold-NEAR){secondDone=true;} // keep holding: one longer check
        else{out.silence(burst.size()*CHUNK);rejected(out,s);toUnknown(burst,burstLevels);}
        return;
      }
      case AUTHORIZED_USER:{
        out.owner(c);remember(c,level);turnChunks++;
        if(p>=ON){if(level>=talkerLevel*KEEP_TALKER)resets++;else bgIgnored++;}
        // The owner's level over the last 3 s of their speech (their loud syllables, not the room).
        if(p>=ON&&level>=talkerLevel*KEEP_TALKER){turnLevels.add(level);if(turnLevels.size()>TURN_LEVELS)turnLevels.poll();talkerLevel=Math.max(talkerLevel*0.98,voicedLevel(new ArrayList<>(turnLevels),turnLevels.size()));}
        silence=nextSilence(p,level,silence);
        // The owner stopped (quieter talk around them does not count): the turn ends now.
        if(silence>=silenceChunks){ownerLevel=0.7*ownerLevel+0.3*talkerLevel;endInfo=turnInfo("owner quiet for "+silence*CHUNK_MS+" ms");out.event("end",lastScore);reset();return;}
        // Watchdog: nothing may keep the owner's turn open for ever (speech at the owner's level kept resetting the timer).
        if(turnChunks>=MAX_TURN){endInfo=turnInfo("watchdog: turn open "+MAX_TURN_MS/1000+" s");out.event("end",lastScore);toUnknown(new ArrayList<>(recent),new ArrayList<>(recentLevels));return;}
        if(turnChunks%TURN_REPORT==0)report.add(turnInfo("owner turn still open"));
        if(++sinceCheck>=RECHECK_OWNER&&silence==0&&!behind.now()){
          sinceCheck=0;double s=check(new ArrayList<>(recent),recent.size());
          // Someone as loud as the owner took over: end the owner's turn here. A clearly different voice
          // ends it at once; a weaker miss only when the next recheck misses too (see TAKEOVER).
          if(s>=threshold-NEAR)weakRechecks=0;
          else if(s>=threshold-TAKEOVER&&++weakRechecks<2){}
          else{weakRechecks=0;endInfo=turnInfo(String.format(java.util.Locale.ROOT,"someone else took over (voice %.2f)",s));out.event("end",s);toUnknown(new ArrayList<>(recent),new ArrayList<>(recentLevels));}
        }
        return;
      }
      case UNKNOWN_SPEAKER:{
        out.silence(CHUNK);remember(c,level);silence=nextSilence(p,level,silence);
        if(silence>=silenceChunks){reset();return;}
        // Someone suddenly much louder than the current talker (the owner, close to the phone):
        // start a new burst from here instead of waiting for the room to go quiet.
        if(p>=ON&&level>=talkerLevel*JUMP&&(ownerLevel==0||level>=ownerLevel*START_LEVEL)){
          if(++jump>=START){
            ArrayDeque<short[]> pre=new ArrayDeque<>();ArrayDeque<Double> preL=new ArrayDeque<>();
            List<short[]> r=new ArrayList<>(recent);List<Double> rl=new ArrayList<>(recentLevels);
            for(int i=Math.max(0,r.size()-PRE);i<r.size();i++){pre.add(r.get(i));preL.add(rl.get(i));}
            startBurst(pre,preL);return;
          }
        }else jump=0;
        if(p>=ON)talkerLevel=0.9*talkerLevel+0.1*level;
        // Re-check someone else's talk every 2 s, less often on a phone whose checks are slow (checks use at most
        // about a third of the time), and not while the gate is catching up.
        if(++sinceCheck>=Math.max(RECHECK_OTHER,(int)(3*checkMs/CHUNK_MS))&&silence==0&&!behind.now()){
          sinceCheck=0;double s=check(new ArrayList<>(recent),recent.size());
          if(s>=threshold){
            // The owner is talking over someone else at a similar level: let the owner through from here.
            owners++;out.event("owner",s);learnOwner(new ArrayList<>(recentLevels));
            for(short[] r:recent)out.owner(r);
            state=State.AUTHORIZED_USER;silence=0;seedTurn(new ArrayList<>(recentLevels));
          }
        }
        return;
      }
    }
  }
  private void startBurst(ArrayDeque<short[]> pre,ArrayDeque<Double> preLevels){
    state=State.SPEECH_DETECTED;burst.clear();burstLevels.clear();
    burst.addAll(pre);burstLevels.addAll(preLevels);before.clear();beforeLevels.clear();
    talkerLevel=voicedLevel(burstLevels,burst.size());silence=0;secondDone=false;jump=0;above=0;early=Double.NaN;earlyTried=false;voicedChunks=0;scoredChunks=0;
  }
  private void rejected(Output out,double s){
    unknowns++;
    // As loud as the owner and only just under the threshold: probably the owner with other voices on top.
    boolean unclear=ownerLevel>0&&talkerLevel>=ownerLevel*0.5&&s>=threshold-UNCLEAR;
    // Close under the threshold with no overlap known: low confidence. Nothing is let through, but FRIDAY may
    // ask for the words again instead of staying silent (the owner far away, tired, or speaking very softly).
    boolean low=!unclear&&!Double.isNaN(s)&&s>=threshold-LOW;
    if(low)lows++;
    out.event(unclear?"unclear":low?"low":"unknown",s);
    if(!Double.isNaN(s)&&(Double.isNaN(bestRejected)||s>bestRejected))bestRejected=s;
  }
  private void release(Output out,double s){
    owners++;out.event("owner",s);learnOwner(burstLevels);
    for(short[] b:burst)out.owner(b);
  }
  private void learnOwner(List<Double> levels){
    double l=voicedLevel(levels,levels.size());
    if(l>0)ownerLevel=ownerLevel==0?l:0.7*ownerLevel+0.3*l;
  }
  private void seedTurn(List<Double> levels){
    turnChunks=0;bgIgnored=0;resets=0;
    turnLevels.clear();double l=voicedLevel(levels,levels.size());
    for(int i=Math.max(0,levels.size()-TURN_LEVELS);i<levels.size();i++)if(levels.get(i)>=l*KEEP_TALKER)turnLevels.add(levels.get(i));
    talkerLevel=Math.max(l,voicedLevel(new ArrayList<>(turnLevels),turnLevels.size()));
  }
  private void toUnknown(List<short[]> chunks,List<Double> levels){
    state=State.UNKNOWN_SPEAKER;sinceCheck=0;jump=0;silence=0;
    recent.clear();recentLevels.clear();
    for(int i=Math.max(0,chunks.size()-WINDOW);i<chunks.size();i++){recent.add(chunks.get(i));recentLevels.add(levels.get(i));}
    talkerLevel=voicedLevel(levels,levels.size());
    burst.clear();burstLevels.clear();early=Double.NaN;
  }
  /** Typical level of the loudest talker in the chunks: 70th percentile, ignoring near-silence. */
  static double voicedLevel(List<Double> levels,int n){
    double[] v=new double[n];int k=0;for(int i=0;i<n;i++){double x=levels.get(i);if(x>30)v[k++]=x;}
    if(k==0)return 0;
    v=Arrays.copyOf(v,k);Arrays.sort(v);return v[Math.min(k-1,(int)(k*0.7))];
  }
  /** Log lines waiting to be written (the session writes them): long-open owner turns. */
  final List<String> report=new ArrayList<>();
  private String turnInfo(String why){
    return String.format(java.util.Locale.ROOT,"%s · owner turn %.1f s · %d chunks of quieter background speech ignored · end timer reset %d times by speech at the owner's level (owner level %.0f)",
      why,turnChunks*CHUNK_MS/1000.0,bgIgnored,resets,talkerLevel);
  }
  private double check(List<short[]> chunks,int count){
    float[] wav=new float[count*CHUNK];
    for(int i=0;i<count;i++){short[] c=chunks.get(i);for(int k=0;k<CHUNK;k++)wav[i*CHUNK+k]=c[k]/32768f;}
    long t=System.nanoTime();double s=scorer.score(wav);if(Double.isNaN(s))s=0;
    // In steady noise also score a copy with the learnt noise turned down, and keep the better score.
    // Only when it could change the answer (under the threshold but within reach), so a clear owner or a
    // clear stranger costs one voiceprint, not two: on slow phones one check already takes 1.5-3 s.
    if(noise.active()&&s<threshold&&s>=threshold-NoiseReducer.REACH){double c=scorer.score(noise.clean(wav))-NoiseReducer.PENALTY;if(!Double.isNaN(c)&&c>s){s=c;cleaned++;}}
    checkMs=(System.nanoTime()-t)/1_000_000;checks++;
    lastScore=s;return s;
  }
  private void remember(short[] c,double level){recent.add(c);recentLevels.add(level);while(recent.size()>WINDOW){recent.poll();recentLevels.poll();}}
  private void recentFrom(List<short[]> b,List<Double> l){
    recent.clear();recentLevels.clear();
    for(int i=Math.max(0,b.size()-WINDOW);i<b.size();i++){recent.add(b.get(i));recentLevels.add(l.get(i));}
  }
  /**
   * End-of-turn counter for the current talker: speech from them resets it; silence, or speech
   * more than 9 dB quieter than them (other people further away), counts towards the end.
   */
  private int nextSilence(float p,double level,int silence){
    boolean talker=talkerLevel<=0||level>=talkerLevel*KEEP_TALKER;
    if(p>=ON&&talker)return 0;
    if(p<OFF||!talker||silence>0)return silence+1;
    return silence;
  }
  private void reset(){
    state=State.LISTENING;burst.clear();burstLevels.clear();recent.clear();recentLevels.clear();before.clear();beforeLevels.clear();
    turnLevels.clear();above=0;silence=0;sinceCheck=0;jump=0;weakRechecks=0;secondDone=false;talkerLevel=0;early=Double.NaN;
  }
}
