package com.myraa.mobile;

import java.util.Arrays;

/** Which WhatsApp labels FRIDAY may press for a voice note, and reading the speech model's WAV answer. */
public final class WhatsAppVoiceCheck {
  private static int failures;
  private static void check(boolean ok,String what){System.out.println((ok?"ok   ":"FAIL ")+what);if(!ok)failures++;}
  private static byte[] wav(byte[] sound,boolean extra){
    java.io.ByteArrayOutputStream o=new java.io.ByteArrayOutputStream();
    byte[] list=extra?new byte[]{'L','I','S','T',3,0,0,0,1,2,3,0}:new byte[0];
    o.writeBytes(new byte[]{'R','I','F','F',0,0,0,0,'W','A','V','E','f','m','t',' ',2,0,0,0,1,0});o.writeBytes(list);
    o.writeBytes(new byte[]{'d','a','t','a',(byte)sound.length,0,0,0});o.writeBytes(sound);return o.toByteArray();
  }
  public static void main(String[] a){
    for(String l:new String[]{"Play voice message","Play voice message, 0:12"," play ","PLAY AUDIO"})check(WhatsAppVoice.play(l),"plays \""+l+"\"");
    for(String l:new String[]{"Play video","Pause voice message","Playlist","",null,"Voice message"})check(!WhatsAppVoice.play(l),"does not play \""+l+"\"");
    check(WhatsAppVoice.share("Share")&&WhatsAppVoice.more("More options"),"share and the three dots are found");
    for(String l:new String[]{"Delete","Forward","Report","Share contact","Share location","Send","Block"})check(!WhatsAppVoice.share(l)&&!WhatsAppVoice.more(l),"never presses \""+l+"\"");
    check(WhatsAppVoice.own("Delivered")&&WhatsAppVoice.own("read")&&!WhatsAppVoice.own("Unread")&&!WhatsAppVoice.own("0:12"),"the user's own voice notes are told apart");
    check(WhatsAppVoice.chatOf("Ali Khan","ali  khan","923001234567"),"the right chat by name");
    check(WhatsAppVoice.chatOf("+92 300 1234567","Someone","923001234567"),"the right chat by number");
    check(!WhatsAppVoice.chatOf("Ali Khan Office","Ali Khan","923001234567")&&!WhatsAppVoice.chatOf("","","")&&!WhatsAppVoice.chatOf("12","x","12"),"a similar chat is not the chat");
    byte[] s={1,2,3,4};
    check(Arrays.equals(WavData.samples(wav(s,false)),s),"sound out of a WAV file");
    check(Arrays.equals(WavData.samples(wav(s,true)),s),"other blocks before the sound are skipped");
    check(Arrays.equals(WavData.samples(s),s),"plain sound stays as it is");
    check(WavData.samples(Arrays.copyOf(wav(s,false),20)).length==0,"a cut-off file gives no sound");
    if(failures>0){System.out.println(failures+" failed");System.exit(1);}
  }
}
