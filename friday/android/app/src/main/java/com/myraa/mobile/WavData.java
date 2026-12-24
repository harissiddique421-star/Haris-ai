package com.myraa.mobile;

/** Reads the sound out of a WAV file held in memory. */
final class WavData {
  private WavData(){}
  /** The samples of a WAV file (what the 3.8 models return); bytes without a WAV header are returned as they are. */
  static byte[] samples(byte[] b){
    if(b.length<12||b[0]!='R'||b[1]!='I'||b[2]!='F'||b[3]!='F'||b[8]!='W'||b[9]!='A')return b;
    for(int at=12;at+8<=b.length;){
      long size=(b[at+4]&255L)|(b[at+5]&255L)<<8|(b[at+6]&255L)<<16|(b[at+7]&255L)<<24;
      if(b[at]=='d'&&b[at+1]=='a'&&b[at+2]=='t'&&b[at+3]=='a')return java.util.Arrays.copyOfRange(b,at+8,(int)Math.min(b.length,at+8+size));
      long next=at+8+size+(size&1);if(next>b.length)break;at=(int)next;
    }
    return new byte[0];
  }
}
